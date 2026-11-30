import { canonicalRateString } from "@/lib/money";
import "server-only";
import Decimal from "decimal.js";
import { getServerEnv } from "@/server/env";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { getSelectableCurrencyOrThrow, CURRENCY_CATALOG_VERSION } from "@/lib/catalogs";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { AppError } from "@/server/http/api-response";

const inFlightRequests = new Map<string, Promise<NormalizedUpstreamRate>>();
let failureWindowStartMs = 0;
let failureCountInWindow = 0;
let circuitOpenUntilMs = 0;

export interface NormalizedUpstreamRate {
  rate: string;
  observedDate: string;
  provenance: Record<string, unknown>;
}

export function getTodayInTimezone(timezone: string, now = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(now);
}

export function computeObservedLagHours(
  referenceDateYmd: string,
  observedDateYmd: string
): number {
  const [ry = 0, rm = 1, rd = 1] = referenceDateYmd.split("-").map(Number);
  const [oy = 0, om = 1, od = 1] = observedDateYmd.split("-").map(Number);
  const refUtc = Date.UTC(ry, rm - 1, rd);
  const obsUtc = Date.UTC(oy, om - 1, od);
  const diffHours = Math.round((refUtc - obsUtc) / 3_600_000);
  return Math.max(0, diffHours);
}

export function parseFrankfurterV2RatePayload(
  payload: unknown,
  opts: {
    expectedBase: string;
    expectedQuote: string;
    maxAllowedDate: string;
  }
): NormalizedUpstreamRate {
  // Frankfurter v2 `/v2/rates` returns an array of rate items (or object with rates in legacy shapes)
  let record: Record<string, unknown> | null = null;

  if (Array.isArray(payload) && payload.length > 0) {
    const match = payload.find(
      (item) =>
        item &&
        typeof item === "object" &&
        (item as Record<string, unknown>).base === opts.expectedBase &&
        (item as Record<string, unknown>).quote === opts.expectedQuote
    );
    record = (match as Record<string, unknown>) ?? null;
  } else if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    if (obj.base === opts.expectedBase && obj.quote === opts.expectedQuote) {
      record = obj;
    } else if (
      obj.base === opts.expectedBase &&
      obj.rates &&
      typeof obj.rates === "object"
    ) {
      const r = (obj.rates as Record<string, unknown>)[opts.expectedQuote];
      if (r !== undefined) {
        record = {
          date: obj.date,
          base: obj.base,
          quote: opts.expectedQuote,
          rate: r,
          providers: obj.providers,
        };
      }
    }
  }

  if (!record) {
    throw new Error("FX_INVALID_UPSTREAM: pair missing");
  }

  const observedDate =
    typeof record.date === "string" ? record.date.trim() : "";
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(observedDate) ||
    observedDate > opts.maxAllowedDate
  ) {
    throw new Error("FX_INVALID_UPSTREAM: invalid or future date");
  }

  const rawRate = record.rate;
  if (
    (typeof rawRate !== "number" && typeof rawRate !== "string") ||
    rawRate === ""
  ) {
    throw new Error("FX_INVALID_UPSTREAM: missing rate");
  }

  let decRate: Decimal;
  try {
    decRate = new Decimal(String(rawRate));
  } catch {
    throw new Error("FX_INVALID_UPSTREAM: unparseable rate");
  }

  if (!decRate.isFinite() || decRate.lte(0) || decRate.gt("1000000000000")) {
    throw new Error("FX_INVALID_UPSTREAM: non-positive or overflow rate");
  }

  return {
    rate: decRate.toFixed(),
    observedDate,
    provenance: {
      providers: Array.isArray(record.providers)
        ? record.providers.slice(0, 10)
        : [],
      catalog_version: CURRENCY_CATALOG_VERSION,
    },
  };
}

function recordUpstreamFailure(): void {
  const now = Date.now();
  if (now - failureWindowStartMs > 60_000) {
    failureWindowStartMs = now;
    failureCountInWindow = 1;
  } else {
    failureCountInWindow += 1;
  }
  if (failureCountInWindow >= 5) {
    circuitOpenUntilMs = now + 60_000;
  }
}

async function fetchFrankfurterRateCoalesced(params: {
  baseCode: string;
  quoteCode: string;
  requestedDate: string | null;
  maxAllowedDate: string;
}): Promise<NormalizedUpstreamRate> {
  if (Date.now() < circuitOpenUntilMs) {
    throw new Error("FX_CIRCUIT_OPEN");
  }

  const key = `${params.baseCode}:${params.quoteCode}:${params.requestedDate ?? "latest"}`;
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing;
  }

  const promise = (async () => {
    const env = getServerEnv();
    const url = new URL(`${env.fx.baseUrl}/rates`);
    url.searchParams.set("base", params.baseCode);
    url.searchParams.set("quotes", params.quoteCode);
    url.searchParams.set("expand", "providers");
    if (params.requestedDate) {
      url.searchParams.set("date", params.requestedDate);
    }

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        env.fx.requestTimeoutMs
      );
      try {
        const res = await fetch(url.toString(), {
          method: "GET",
          redirect: "error",
          signal: controller.signal,
          cache: "no-store",
        });
        clearTimeout(timeout);
        if (res.status >= 400 && res.status < 500) {
          // Do not retry 4xx / 429
          throw new Error(`FX_UPSTREAM_${res.status}`);
        }
        if (!res.ok) {
          throw new Error(`FX_UPSTREAM_${res.status}`);
        }
        const json = await res.json();
        return parseFrankfurterV2RatePayload(json, {
          expectedBase: params.baseCode,
          expectedQuote: params.quoteCode,
          maxAllowedDate: params.maxAllowedDate,
        });
      } catch (err) {
        clearTimeout(timeout);
        lastErr = err;
        const msg = err instanceof Error ? err.message : "";
        if (msg.startsWith("FX_UPSTREAM_4") || msg.startsWith("FX_INVALID_UPSTREAM")) {
          break;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 150 + Math.random() * 150));
        }
      }
    }
    recordUpstreamFailure();
    throw lastErr ?? new Error("FX_UPSTREAM_FAILED");
  })().finally(() => {
    inFlightRequests.delete(key);
  });

  inFlightRequests.set(key, promise);
  return promise;
}

export async function resolveScopedFxQuoteForSpace(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  foreignCurrency: string;
  expenseDate: string;
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });

  const foreignEntry = getSelectableCurrencyOrThrow(params.foreignCurrency);
  const homeCode = space.home_currency_code;

  const todaySpace = getTodayInTimezone(space.timezone);
  if (params.expenseDate > todaySpace) {
    throw new AppError({
      code: "FUTURE_EXPENSE_DATE",
      message: "Ngày thanh toán thực tế không được nằm ở tương lai theo múi giờ chuyến đi.",
      status: 422,
    });
  }

  // Identity mode needs zero provider calls!
  if (foreignEntry.code === homeCode) {
    return {
      mode: "identity" as const,
      quote_id: null,
      base_code: foreignEntry.code,
      quote_code: homeCode,
      rate: "1",
      observed_date: params.expenseDate,
      provider: null,
      stale_acceptance_required: false,
      observed_lag_hours: 0,
      expires_at: null,
    };
  }

  const env = getServerEnv();
  const pool = getPrivatePgPool();
  const isHistorical = params.expenseDate < todaySpace;
  const requestedDate = isHistorical ? params.expenseDate : null;

  // Check fresh cached snapshot first
  const cachedRes = await pool.query(
    `SELECT id, observed_date, rate::text AS rate, fetched_at, provider
     FROM public.fx_snapshots
     WHERE provider = 'frankfurter_v2'
       AND base_code = $1
       AND quote_code = $2
       AND (
         ($3::date IS NULL AND requested_date IS NULL)
         OR requested_date = $3::date
       )
     ORDER BY fetched_at DESC
     LIMIT 1`,
    [foreignEntry.code, homeCode, requestedDate]
  );

  let snapshotId: string | null = null;
  let observedDate = "";
  let rateStr = "";
  let staleRequired = false;

  const cachedRow = cachedRes.rows[0] as
    | {
        id: string;
        observed_date: Date | string;
        rate: string;
        fetched_at: Date;
        provider: string;
      }
    | undefined;

  const normalizeDateCol = (v: Date | string) =>
    typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10);

  const cacheFresh =
    cachedRow &&
    (isHistorical ||
      Date.now() - new Date(cachedRow.fetched_at).getTime() <=
        env.fx.cacheTtlSeconds * 1000);

  if (cacheFresh && cachedRow) {
    snapshotId = cachedRow.id;
    observedDate = normalizeDateCol(cachedRow.observed_date);
    rateStr = canonicalRateString(String(cachedRow.rate));
  } else {
    try {
      const upstream = await fetchFrankfurterRateCoalesced({
        baseCode: foreignEntry.code,
        quoteCode: homeCode,
        requestedDate,
        maxAllowedDate: params.expenseDate,
      });
      const ins = await pool.query(
        `INSERT INTO public.fx_snapshots (
           provider, base_code, quote_code, requested_date, observed_date, rate, provenance
         ) VALUES ('frankfurter_v2', $1, $2, $3, $4, $5, $6)
         RETURNING id, rate::text AS rate`,
        [
          foreignEntry.code,
          homeCode,
          requestedDate,
          upstream.observedDate,
          upstream.rate,
          JSON.stringify(upstream.provenance),
        ]
      );
      snapshotId = ins.rows[0].id as string;
      observedDate = upstream.observedDate;
      rateStr = canonicalRateString(String(ins.rows[0].rate));
    } catch {
      // Outage fallback: NEVER fabricate a rate; only allow stale cached snapshot if lag <= 7d with explicit user review!
      const fallbackRes = await pool.query(
        `SELECT id, observed_date, rate::text AS rate
         FROM public.fx_snapshots
         WHERE provider = 'frankfurter_v2'
           AND base_code = $1
           AND quote_code = $2
           AND observed_date <= $3::date
         ORDER BY observed_date DESC, fetched_at DESC
         LIMIT 1`,
        [foreignEntry.code, homeCode, params.expenseDate]
      );
      if (fallbackRes.rowCount !== 1) {
        throw new AppError({
          code: "FX_MANUAL_REQUIRED",
          message:
            "Không thể tải tỉ giá tham khảo từ Frankfurter lúc này. Vui lòng nhập tỉ giá hoặc số tiền thực trả.",
          status: 503,
        });
      }
      snapshotId = fallbackRes.rows[0].id as string;
      observedDate = normalizeDateCol(fallbackRes.rows[0].observed_date);
      rateStr = canonicalRateString(String(fallbackRes.rows[0].rate));
      staleRequired = true;
    }
  }

  const lagHours = computeObservedLagHours(params.expenseDate, observedDate);
  if (lagHours > 168) {
    throw new AppError({
      code: "FX_MANUAL_REQUIRED",
      message:
        "Dữ liệu tỉ giá tham khảo cách ngày chi quá 7 ngày. Vui lòng nhập tỉ giá hoặc số tiền thực trả.",
      status: 422,
    });
  }
  if (lagHours > 72) {
    staleRequired = true;
  }

  const grantRes = await pool.query(
    `INSERT INTO private.fx_quote_grants (
       snapshot_id,
       space_id,
       created_by,
       requested_for_expense_date,
       stale_acceptance_required,
       observed_lag_hours,
       expires_at
     ) VALUES ($1, $2, $3, $4, $5, $6, now() + interval '15 minutes')
     RETURNING id, expires_at`,
    [
      snapshotId,
      params.spaceId,
      params.userId,
      params.expenseDate,
      staleRequired,
      lagHours,
    ]
  );

  return {
    mode: "api_quote" as const,
    quote_id: grantRes.rows[0].id as string,
    base_code: foreignEntry.code,
    quote_code: homeCode,
    rate: rateStr,
    observed_date: observedDate,
    provider: "Frankfurter",
    stale_acceptance_required: staleRequired,
    observed_lag_hours: lagHours,
    expires_at: new Date(grantRes.rows[0].expires_at as Date).toISOString(),
  };
}

export async function loadScopedQuoteGrantOrThrow(params: {
  quoteId: string;
  spaceId: string;
}) {
  const pool = getPrivatePgPool();
  const res = await pool.query(
    `SELECT
       g.id AS quote_id,
       g.space_id,
       g.requested_for_expense_date,
       g.stale_acceptance_required,
       g.observed_lag_hours,
       g.expires_at,
       s.base_code,
       s.quote_code,
       s.observed_date,
       s.rate::text AS rate,
       s.provider
     FROM private.fx_quote_grants g
     JOIN public.fx_snapshots s ON s.id = g.snapshot_id
     WHERE g.id = $1 AND g.space_id = $2`,
    [params.quoteId, params.spaceId]
  );

  if (res.rowCount !== 1) {
    throw new AppError({
      code: "FX_QUOTE_INVALID",
      message: "Mã tỉ giá xem trước không thuộc space hiện tại.",
      status: 422,
    });
  }

  const row = res.rows[0];
  const normalizeDateCol = (v: Date | string) =>
    typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10);

  return {
    quoteId: row.quote_id as string,
    spaceId: row.space_id as string,
    baseCode: String(row.base_code).trim(),
    quoteCode: String(row.quote_code).trim(),
    requestedDate: normalizeDateCol(row.requested_for_expense_date),
    observedDate: normalizeDateCol(row.observed_date),
    rate: canonicalRateString(String(row.rate)),
    provider: String(row.provider),
    expiresAt: new Date(row.expires_at as Date),
    observedLagHours: Number(row.observed_lag_hours),
    staleAcceptanceRequired: Boolean(row.stale_acceptance_required),
  };
}
