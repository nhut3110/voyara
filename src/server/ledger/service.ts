import "server-only";
import { createUserSupabaseClient } from "@/server/db/supabase";
import { getServerEnv } from "@/server/env";
import {
  sha256Hex,
  signOpaqueCursor,
  verifyOpaqueCursor,
} from "@/server/security/crypto";
import {
  canonicalRateString,
  resolveExpenseConversion,
  recalculateOnEdit,
  type ExpenseStage,
  type FxInputPayload,
  type FxMode,
} from "@/lib/money";
import {
  buildPayerKey,
  normalizeExpenseNote,
  validatePayerInput,
  type PayerInputWire,
} from "@/lib/payer-and-note";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { loadScopedQuoteGrantOrThrow } from "@/server/fx/frankfurter";
import { AppError } from "@/server/http/api-response";

export interface ExpenseDto {
  id: string;
  space_id: string;
  category_slug: string;
  title: string;
  note: string | null;
  expense_date: string;
  expense_stage: ExpenseStage;
  stage_date_mismatch_acknowledged: boolean;
  payer_kind: "member" | "external";
  payer_user_id: string | null;
  payer_name: string | null;
  payer_display_name_snapshot: string;
  payer_key: string;
  created_by: string;
  can_edit: boolean;
  foreign_currency_code: string;
  foreign_currency_scale: number;
  home_currency_code: string;
  home_currency_scale: number;
  amount_foreign_minor: string;
  amount_home_minor: string;
  fx_mode: FxMode;
  rate_home_per_foreign: string;
  fx_observed_date: string | null;
  fx_provider: string | null;
  attachment_id: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ExpenseFilterParams {
  dateFrom?: string | null;
  dateTo?: string | null;
  categorySlugs?: string[];
  payerKeys?: string[];
  currencyCodes?: string[];
  fxModes?: FxMode[];
  creatorIds?: string[];
  expenseStages?: ExpenseStage[] | null;
  query?: string | null;
  limit?: number;
  cursor?: string | null;
}

export function computeFilterFingerprint(filters: ExpenseFilterParams): string {
  const canonical = {
    dateFrom: filters.dateFrom ?? null,
    dateTo: filters.dateTo ?? null,
    categorySlugs: [...(filters.categorySlugs ?? [])].sort(),
    payerKeys: [...(filters.payerKeys ?? [])].sort(),
    currencyCodes: [...(filters.currencyCodes ?? [])].map((c) => c.toUpperCase()).sort(),
    fxModes: [...(filters.fxModes ?? [])].sort(),
    creatorIds: [...(filters.creatorIds ?? [])].sort(),
    expenseStages: filters.expenseStages
      ? [...filters.expenseStages].sort()
      : null,
    query: filters.query?.trim().toLowerCase() ?? null,
  };
  return sha256Hex(JSON.stringify(canonical)).slice(0, 24);
}

function mapRawExpenseRow(
  row: Record<string, unknown>,
  actorUserId: string,
  effectiveRole: "owner" | "editor" | "viewer"
): ExpenseDto {
  const spaceId = String(row.space_id);
  const payerKind = row.payer_kind as "member" | "external";
  const payerUserId = (row.payer_user_id as string | null) ?? null;
  const payerNorm = (row.payer_name_normalized as string | null) ?? null;
  const createdBy = String(row.created_by);

  return {
    id: String(row.id),
    space_id: spaceId,
    category_slug: String(row.category_slug),
    title: String(row.title),
    note: (row.note as string | null) ?? null,
    expense_date: String(row.expense_date),
    expense_stage: row.expense_stage as ExpenseStage,
    stage_date_mismatch_acknowledged: Boolean(
      row.stage_date_mismatch_acknowledged
    ),
    payer_kind: payerKind,
    payer_user_id: payerUserId,
    payer_name: (row.payer_name as string | null) ?? null,
    payer_display_name_snapshot: String(row.payer_display_name_snapshot),
    payer_key: buildPayerKey({
      spaceId,
      payerKind,
      payerUserId,
      payerNameNormalized: payerNorm,
    }),
    created_by: createdBy,
    can_edit:
      effectiveRole === "owner" ||
      (effectiveRole === "editor" && createdBy === actorUserId),
    foreign_currency_code: String(row.foreign_currency_code).trim(),
    foreign_currency_scale: Number(row.foreign_currency_scale),
    home_currency_code: String(row.home_currency_code).trim(),
    home_currency_scale: Number(row.home_currency_scale),
    amount_foreign_minor: String(row.amount_foreign_minor),
    amount_home_minor: String(row.amount_home_minor),
    fx_mode: row.fx_mode as FxMode,
    rate_home_per_foreign: canonicalRateString(String(row.rate_home_per_foreign)),
    fx_observed_date: (row.fx_observed_date as string | null) ?? null,
    fx_provider: (row.fx_provider as string | null) ?? null,
    attachment_id: (row.attachment_id as string | null) ?? null,
    version: Number(row.version),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export async function listExpensesForSpace(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  filters: ExpenseFilterParams;
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });

  const env = getServerEnv();
  const limit = Math.min(Math.max(params.filters.limit ?? 30, 1), 100);
  const filterHash = computeFilterFingerprint(params.filters);

  let cursorPayload: { lastExpenseDate: string; lastId: string } | null = null;
  if (params.filters.cursor) {
    cursorPayload = verifyOpaqueCursor(
      env.cursorSigningKey,
      params.filters.cursor,
      params.spaceId,
      filterHash
    );
  }

  if (
    params.filters.expenseStages !== undefined &&
    params.filters.expenseStages !== null
  ) {
    if (params.filters.expenseStages.length === 0) {
      throw new AppError({
        code: "INVALID_STAGE_FILTER",
        message: "Bộ lọc giai đoạn không được rỗng.",
        status: 422,
      });
    }
  }

  const supabase = createUserSupabaseClient(params.accessToken);
  let qb = supabase
    .from("expenses")
    .select("*")
    .eq("space_id", params.spaceId)
    .is("deleted_at", null)
    .order("expense_date", { ascending: false })
    .order("id", { ascending: false });

  if (params.filters.dateFrom) {
    qb = qb.gte("expense_date", params.filters.dateFrom);
  }
  if (params.filters.dateTo) {
    qb = qb.lte("expense_date", params.filters.dateTo);
  }
  if (params.filters.categorySlugs && params.filters.categorySlugs.length > 0) {
    qb = qb.in("category_slug", params.filters.categorySlugs);
  }
  if (params.filters.currencyCodes && params.filters.currencyCodes.length > 0) {
    qb = qb.in(
      "foreign_currency_code",
      params.filters.currencyCodes.map((c) => c.toUpperCase())
    );
  }
  if (params.filters.fxModes && params.filters.fxModes.length > 0) {
    qb = qb.in("fx_mode", params.filters.fxModes);
  }
  if (params.filters.creatorIds && params.filters.creatorIds.length > 0) {
    qb = qb.in("created_by", params.filters.creatorIds);
  }
  if (params.filters.expenseStages && params.filters.expenseStages.length > 0) {
    qb = qb.in("expense_stage", params.filters.expenseStages);
  }

  const { data: rows, error } = await qb.limit(1000);
  if (error) {
    throw new Error(error.message);
  }

  let mapped = (rows ?? []).map((r) =>
    mapRawExpenseRow(r as Record<string, unknown>, params.userId, space.role)
  );

  // Filter by payer_keys and search query cleanly with exact reconciliation
  if (params.filters.payerKeys && params.filters.payerKeys.length > 0) {
    const allowedPayers = new Set(params.filters.payerKeys);
    mapped = mapped.filter((e) => allowedPayers.has(e.payer_key));
  }

  if (params.filters.query?.trim()) {
    const q = params.filters.query.normalize("NFKC").trim().toLowerCase();
    mapped = mapped.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        (e.note?.toLowerCase().includes(q) ?? false) ||
        e.category_slug.toLowerCase().includes(q) ||
        e.payer_display_name_snapshot.toLowerCase().includes(q)
    );
  }

  if (cursorPayload) {
    mapped = mapped.filter(
      (e) =>
        e.expense_date < cursorPayload.lastExpenseDate ||
        (e.expense_date === cursorPayload.lastExpenseDate &&
          e.id < cursorPayload.lastId)
    );
  }

  const hasMore = mapped.length > limit;
  const pageItems = mapped.slice(0, limit);
  const lastItem = pageItems[pageItems.length - 1];

  const nextCursor =
    hasMore && lastItem
      ? signOpaqueCursor(env.cursorSigningKey, {
          spaceId: params.spaceId,
          filterHash,
          lastExpenseDate: lastItem.expense_date,
          lastId: lastItem.id,
        })
      : null;

  return {
    items: pageItems,
    next_cursor: nextCursor,
    filter_fingerprint: filterHash,
    as_of: new Date().toISOString(),
  };
}

export async function getExpenseDetailForSpace(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  expenseId: string;
}): Promise<ExpenseDto> {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });

  const supabase = createUserSupabaseClient(params.accessToken);
  const { data: row, error } = await supabase
    .from("expenses")
    .select("*")
    .eq("space_id", params.spaceId)
    .eq("id", params.expenseId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !row) {
    throw new AppError({
      code: "NOT_FOUND",
      message: "Không tìm thấy khoản chi trong space hiện tại.",
      status: 404,
    });
  }

  return mapRawExpenseRow(
    row as Record<string, unknown>,
    params.userId,
    space.role
  );
}

export function mapWireFxInput(wire: {
  mode: FxMode;
  home_paid_minor?: string | null;
  rate_home_per_foreign?: string | null;
  quote_id?: string | null;
  accept_stale?: boolean;
}): FxInputPayload {
  const hasHome =
    wire.home_paid_minor !== undefined && wire.home_paid_minor !== null;
  const hasRate =
    wire.rate_home_per_foreign !== undefined &&
    wire.rate_home_per_foreign !== null;
  const hasQuote = wire.quote_id !== undefined && wire.quote_id !== null;

  if ((hasHome && hasRate) || (hasHome && hasQuote) || (hasRate && hasQuote)) {
    throw new Error("FX_INPUT_CONFLICT");
  }

  if (wire.mode === "identity") {
    if (hasHome || hasRate || hasQuote) throw new Error("FX_INPUT_CONFLICT");
    return { mode: "identity" };
  }
  if (wire.mode === "home_paid") {
    if (!hasHome) throw new Error("FX_INPUT_CONFLICT");
    return { mode: "home_paid", homePaidMinor: wire.home_paid_minor! };
  }
  if (wire.mode === "manual_rate") {
    if (!hasRate) throw new Error("FX_INPUT_CONFLICT");
    return {
      mode: "manual_rate",
      rateHomePerForeign: wire.rate_home_per_foreign!,
    };
  }
  if (wire.mode === "api_quote") {
    if (!hasQuote) throw new Error("FX_QUOTE_REQUIRED");
    return {
      mode: "api_quote",
      quoteId: wire.quote_id!,
      acceptStale: Boolean(wire.accept_stale),
    };
  }
  throw new Error("FX_INPUT_CONFLICT");
}

export async function previewExpenseForSpace(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  foreignCurrency: string;
  amountForeignMinor: string;
  expenseDate: string;
  fxInputWire: {
    mode: FxMode;
    home_paid_minor?: string | null;
    rate_home_per_foreign?: string | null;
    quote_id?: string | null;
    accept_stale?: boolean;
  };
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });

  if (space.role === "viewer") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Thành viên quyền Xem không thể tạo khoản chi.",
      status: 403,
    });
  }

  const fxInput = mapWireFxInput(params.fxInputWire);
  const quoteGrant =
    fxInput.mode === "api_quote"
      ? await loadScopedQuoteGrantOrThrow({
          quoteId: fxInput.quoteId,
          spaceId: params.spaceId,
        })
      : undefined;

  const resolved = resolveExpenseConversion({
    foreignCurrency: params.foreignCurrency,
    homeCurrency: space.home_currency_code,
    amountForeignMinor: params.amountForeignMinor,
    fxInput,
    quoteGrant,
    expectedSpaceId: params.spaceId,
    expenseDate: params.expenseDate,
  });

  return resolved;
}

export async function prepareExpenseCreate(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  idempotencyKey: string;
  rawPayloadForHash: string;
  space?: Awaited<ReturnType<typeof getAuthorizedSpaceDetail>>;
  input: {
    title: string;
    category_slug: string;
    expense_date: string;
    expense_stage: ExpenseStage;
    acknowledge_stage_date_mismatch?: boolean;
    payer?: PayerInputWire | null;
    foreign_currency: string;
    amount_foreign_minor: string;
    fx_input: {
      mode: FxMode;
      home_paid_minor?: string | null;
      rate_home_per_foreign?: string | null;
      quote_id?: string | null;
      accept_stale?: boolean;
    };
    attachment_id?: string | null;
    note?: string | null;
  };
}) {
  const space = params.space ?? await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });

  if (space.role === "viewer") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Thành viên quyền Xem không thể tạo khoản chi.",
      status: 403,
    });
  }

  const memberNameMap = new Map(
    space.members.map((m) => [m.user_id, m.display_name])
  );
  const validatedPayer = validatePayerInput({
    payer: params.input.payer ?? null,
    actorUserId: params.userId,
    activeMemberNamesById: memberNameMap,
    spaceId: params.spaceId,
  });
  const normalizedNote = normalizeExpenseNote(params.input.note);

  const fxInput = mapWireFxInput(params.input.fx_input);
  const quoteGrant =
    fxInput.mode === "api_quote"
      ? await loadScopedQuoteGrantOrThrow({
          quoteId: fxInput.quoteId,
          spaceId: params.spaceId,
        })
      : undefined;

  const resolvedMoney = resolveExpenseConversion({
    foreignCurrency: params.input.foreign_currency,
    homeCurrency: space.home_currency_code,
    amountForeignMinor: params.input.amount_foreign_minor,
    fxInput,
    quoteGrant,
    expectedSpaceId: params.spaceId,
    expenseDate: params.input.expense_date,
  });

  return {
    p_idempotency_key: params.idempotencyKey,
    p_payload_hash: sha256Hex(params.rawPayloadForHash),
    p_space_id: params.spaceId,
    p_category_slug: params.input.category_slug,
    p_title: params.input.title,
    p_note: normalizedNote,
    p_expense_date: params.input.expense_date,
    p_expense_stage: params.input.expense_stage,
    p_acknowledge_stage_mismatch: Boolean(
      params.input.acknowledge_stage_date_mismatch
    ),
    p_payer_kind: validatedPayer.payerKind,
    p_payer_user_id: validatedPayer.payerUserId,
    p_payer_name: validatedPayer.payerName,
    p_payer_name_normalized: validatedPayer.payerNameNormalized,
    p_foreign_currency_code: resolvedMoney.foreignCurrency,
    p_amount_foreign_minor: resolvedMoney.amountForeignMinor,
    p_amount_home_minor: resolvedMoney.amountHomeMinor,
    p_fx_mode: resolvedMoney.fxMode,
    p_rate_home_per_foreign: resolvedMoney.rateHomePerForeign,
    p_quote_grant_id: fxInput.mode === "api_quote" ? fxInput.quoteId : null,
    p_accept_stale:
      fxInput.mode === "api_quote" ? Boolean(fxInput.acceptStale) : false,
    p_attachment_id: params.input.attachment_id ?? null,
  };
}

export async function createExpenseInSpace(params: Parameters<typeof prepareExpenseCreate>[0]) {
  const args = await prepareExpenseCreate(params);
  const supabase = createUserSupabaseClient(params.accessToken);
  const { data, error } = await supabase.rpc("rpc_create_expense", args);
  if (error) throw new Error(error.message);
  return data;
}

export async function updateExpenseInSpace(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  expenseId: string;
  input: {
    expected_version: number;
    title?: string;
    category_slug?: string;
    note?: string | null;
    expense_date?: string;
    expense_stage?: ExpenseStage;
    acknowledge_stage_date_mismatch?: boolean;
    payer?: PayerInputWire | null;
    foreign_currency?: string;
    amount_foreign_minor?: string;
    fx_input?: {
      mode: FxMode;
      home_paid_minor?: string | null;
      rate_home_per_foreign?: string | null;
      quote_id?: string | null;
      accept_stale?: boolean;
    };
    attachment_id?: string | null;
  };
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  const existing = await getExpenseDetailForSpace({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
    expenseId: params.expenseId,
  });

  if (!existing.can_edit) {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Bạn chỉ có thể chỉnh sửa khoản chi do chính mình tạo.",
      status: 403,
    });
  }

  const updateNote = params.input.note !== undefined;
  const normalizedNote = updateNote
    ? normalizeExpenseNote(params.input.note)
    : null;

  const updatePayer = params.input.payer !== undefined;
  const memberNameMap = new Map(
    space.members.map((m) => [m.user_id, m.display_name])
  );
  const validatedPayer = updatePayer
    ? validatePayerInput({
        payer: params.input.payer,
        actorUserId: params.userId,
        activeMemberNamesById: memberNameMap,
        spaceId: params.spaceId,
      })
    : null;

  const currencyChanged =
    params.input.foreign_currency !== undefined &&
    params.input.foreign_currency.toUpperCase() !==
      existing.foreign_currency_code;
  const amountChanged = params.input.amount_foreign_minor !== undefined;
  const fxProvided = params.input.fx_input !== undefined;
  const updateMoney = currencyChanged || amountChanged || fxProvided;

  let nextForeignCode = existing.foreign_currency_code;
  let nextAmountForeign = existing.amount_foreign_minor;
  let nextAmountHome = existing.amount_home_minor;
  let nextFxMode = existing.fx_mode;
  let nextRate = existing.rate_home_per_foreign;
  let quoteGrantId: string | null = null;
  let acceptStale = false;

  if (updateMoney) {
    nextForeignCode = (
      params.input.foreign_currency ?? existing.foreign_currency_code
    ).toUpperCase();
    nextAmountForeign =
      params.input.amount_foreign_minor ?? existing.amount_foreign_minor;

    if (currencyChanged && !fxProvided && nextForeignCode !== space.home_currency_code) {
      throw new AppError({
        code: "FX_QUOTE_REQUIRED",
        message: "Đổi tiền tệ khoản chi yêu cầu xác nhận lại nguồn tỉ giá.",
        status: 422,
      });
    }

    const mappedFx = fxProvided
      ? mapWireFxInput(params.input.fx_input!)
      : nextForeignCode === space.home_currency_code
        ? ({ mode: "identity" } as const)
        : undefined;

    if (mappedFx?.mode === "api_quote") {
      quoteGrantId = mappedFx.quoteId;
      acceptStale = Boolean(mappedFx.acceptStale);
    }

    const quoteGrant = quoteGrantId
      ? await loadScopedQuoteGrantOrThrow({
          quoteId: quoteGrantId,
          spaceId: params.spaceId,
        })
      : undefined;

    if (currencyChanged) {
      const resolved = resolveExpenseConversion({
        foreignCurrency: nextForeignCode,
        homeCurrency: space.home_currency_code,
        amountForeignMinor: nextAmountForeign,
        fxInput: mappedFx!,
        quoteGrant,
        expectedSpaceId: params.spaceId,
        expenseDate: params.input.expense_date ?? existing.expense_date,
      });
      nextAmountHome = resolved.amountHomeMinor;
      nextFxMode = resolved.fxMode;
      nextRate = resolved.rateHomePerForeign;
    } else {
      const recalc = recalculateOnEdit({
        existing: {
          foreignCurrency: existing.foreign_currency_code,
          homeCurrency: existing.home_currency_code,
          amountForeignMinor: existing.amount_foreign_minor,
          amountHomeMinor: existing.amount_home_minor,
          fxMode: existing.fx_mode,
          rateHomePerForeign: existing.rate_home_per_foreign,
          expenseDate: existing.expense_date,
          expenseStage: existing.expense_stage,
        },
        patch: {
          expenseDate: params.input.expense_date,
          amountForeignMinor: params.input.amount_foreign_minor,
          fxInput: mappedFx,
        },
        quoteGrant,
        expectedSpaceId: params.spaceId,
      });
      nextAmountForeign = recalc.amountForeignMinor;
      nextAmountHome = recalc.amountHomeMinor;
      nextFxMode = recalc.fxMode;
      nextRate = recalc.rateHomePerForeign;
    }
  }

  const supabase = createUserSupabaseClient(params.accessToken);
  const { data, error } = await supabase.rpc("rpc_update_expense", {
    p_space_id: params.spaceId,
    p_expense_id: params.expenseId,
    p_expected_version: params.input.expected_version,
    p_title: params.input.title ?? null,
    p_category_slug: params.input.category_slug ?? null,
    p_update_note: updateNote,
    p_note: normalizedNote,
    p_expense_date: params.input.expense_date ?? null,
    p_expense_stage: params.input.expense_stage ?? null,
    p_acknowledge_stage_mismatch: Boolean(
      params.input.acknowledge_stage_date_mismatch
    ),
    p_update_payer: updatePayer,
    p_payer_kind: validatedPayer?.payerKind ?? null,
    p_payer_user_id: validatedPayer?.payerUserId ?? null,
    p_payer_name: validatedPayer?.payerName ?? null,
    p_payer_name_normalized: validatedPayer?.payerNameNormalized ?? null,
    p_update_money: updateMoney,
    p_foreign_currency_code: updateMoney ? nextForeignCode : null,
    p_amount_foreign_minor: updateMoney ? nextAmountForeign : null,
    p_amount_home_minor: updateMoney ? nextAmountHome : null,
    p_fx_mode: updateMoney ? nextFxMode : null,
    p_rate_home_per_foreign: updateMoney ? nextRate : null,
    p_quote_grant_id: quoteGrantId,
    p_accept_stale: acceptStale,
    p_update_attachment: params.input.attachment_id !== undefined,
    p_attachment_id: params.input.attachment_id ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }
  return data;
}

export async function deleteExpenseInSpace(params: {
  accessToken: string;
  spaceId: string;
  expenseId: string;
  expectedVersion: number;
}) {
  const supabase = createUserSupabaseClient(params.accessToken);
  const { data, error } = await supabase.rpc("rpc_delete_expense", {
    p_space_id: params.spaceId,
    p_expense_id: params.expenseId,
    p_expected_version: params.expectedVersion,
  });
  if (error) {
    throw new Error(error.message);
  }
  return data;
}
