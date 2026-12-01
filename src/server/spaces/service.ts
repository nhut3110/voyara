import "server-only";
import { getPrivatePgPool } from "@/server/db/private-pg";
import Decimal from "decimal.js";
import { createUserSupabaseClient } from "@/server/db/supabase";
import { sha256Hex } from "@/server/security/crypto";
import { AppError } from "@/server/http/api-response";

export interface SpaceSummaryDto {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  start_date: string;
  end_date: string;
  timezone: string;
  home_currency_code: string;
  home_currency_scale: number;
  default_currency_code: string;
  budget_home_minor: string | null;
  status: "active" | "archived";
  cover_attachment_id: string | null;
  ledger_started_at: string | null;
  version: number;
  role: "owner" | "editor" | "viewer";
  total_spent_home_minor: string;
  expense_count: number;
  member_count: number;
  trip_currencies: string[];
  destinations: Array<{ country_code: string; city_label: string | null }>;
}

/** Creation only needs capacity, not cards, joins or expense rows. RLS remains active. */
export async function getOwnedSpaceQuota(params: { accessToken: string; userId: string }) {
  const supabase = createUserSupabaseClient(params.accessToken);
  const { count, error } = await supabase
    .from("spaces")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", params.userId)
    .is("deleted_at", null);
  if (error) throw new Error(error.message);
  return { ownedCount: count ?? 0, ownedLimit: 10 };
}

export async function listSpacesForUser(params: {
  accessToken: string;
  userId: string;
}): Promise<{
  owned: SpaceSummaryDto[];
  shared: SpaceSummaryDto[];
  ownedCount: number;
  ownedLimit: 10;
}> {
  const supabase = createUserSupabaseClient(params.accessToken);
  const { data: spaces, error } = await supabase
    .from("spaces")
    .select(
      `
      id,
      owner_id,
      name,
      description,
      start_date,
      end_date,
      timezone,
      home_currency_code,
      home_currency_scale,
      default_currency_code,
      budget_home_minor,
      status,
      cover_attachment_id,
      ledger_started_at,
      version,
      space_currencies ( currency_code, is_trip_currency ),
      space_destinations ( country_code, city_label, sort_order ),
      space_members ( user_id, role, removed_at )
    `
    )
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  const spaceIds = (spaces ?? []).map((s) => s.id as string);
  const totalsBySpace = new Map<string, { sum: Decimal; count: number }>();

  if (spaceIds.length > 0) {
    const { data: expRows } = await supabase
      .from("expenses")
      .select("space_id, amount_home_minor")
      .in("space_id", spaceIds)
      .is("deleted_at", null);

    for (const row of expRows ?? []) {
      const sid = row.space_id as string;
      const cur = totalsBySpace.get(sid) ?? { sum: new Decimal(0), count: 0 };
      cur.sum = cur.sum.plus(new Decimal(String(row.amount_home_minor)));
      cur.count += 1;
      totalsBySpace.set(sid, cur);
    }
  }

  const owned: SpaceSummaryDto[] = [];
  const shared: SpaceSummaryDto[] = [];

  for (const raw of spaces ?? []) {
    const members = ((raw.space_members as Array<{
      user_id: string;
      role: "editor" | "viewer";
      removed_at: string | null;
    }>) ?? []).filter((m) => m.removed_at === null);

    const myMember = members.find((m) => m.user_id === params.userId);
    if (!myMember) continue;

    const effectiveRole: "owner" | "editor" | "viewer" =
      raw.owner_id === params.userId ? "owner" : myMember.role;

    const tripCurrencies = (
      (raw.space_currencies as Array<{
        currency_code: string;
        is_trip_currency: boolean;
      }>) ?? []
    )
      .filter((c) => c.is_trip_currency)
      .map((c) => c.currency_code.trim());

    const destinations = (
      (raw.space_destinations as Array<{
        country_code: string;
        city_label: string | null;
        sort_order: number;
      }>) ?? []
    )
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((d) => ({
        country_code: d.country_code.trim(),
        city_label: d.city_label,
      }));

    const totals = totalsBySpace.get(raw.id as string) ?? {
      sum: new Decimal(0),
      count: 0,
    };

    const dto: SpaceSummaryDto = {
      id: raw.id as string,
      owner_id: raw.owner_id as string,
      name: raw.name as string,
      description: (raw.description as string | null) ?? null,
      start_date: raw.start_date as string,
      end_date: raw.end_date as string,
      timezone: raw.timezone as string,
      home_currency_code: String(raw.home_currency_code).trim(),
      home_currency_scale: Number(raw.home_currency_scale),
      default_currency_code: String(raw.default_currency_code).trim(),
      budget_home_minor:
        raw.budget_home_minor !== null && raw.budget_home_minor !== undefined
          ? String(raw.budget_home_minor)
          : null,
      status: raw.status as "active" | "archived",
      cover_attachment_id: (raw.cover_attachment_id as string | null) ?? null,
      ledger_started_at: (raw.ledger_started_at as string | null) ?? null,
      version: Number(raw.version),
      role: effectiveRole,
      total_spent_home_minor: totals.sum.toFixed(0),
      expense_count: totals.count,
      member_count: members.length,
      trip_currencies: tripCurrencies,
      destinations,
    };

    if (effectiveRole === "owner") {
      owned.push(dto);
    } else {
      shared.push(dto);
    }
  }

  return {
    owned,
    shared,
    ownedCount: owned.length,
    ownedLimit: 10,
  };
}

export async function getAuthorizedSpaceDetail(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
}): Promise<
  SpaceSummaryDto & {
    members: Array<{
      user_id: string;
      display_name: string;
      role: "owner" | "editor" | "viewer";
      joined_at: string;
    }>;
    used_currencies: string[];
  }
> {
  const supabase = createUserSupabaseClient(params.accessToken);
  const { data: raw, error } = await supabase
    .from("spaces")
    .select(
      `
      id,
      owner_id,
      name,
      description,
      start_date,
      end_date,
      timezone,
      home_currency_code,
      home_currency_scale,
      default_currency_code,
      budget_home_minor,
      status,
      cover_attachment_id,
      ledger_started_at,
      version,
      space_currencies ( currency_code, is_trip_currency, used_in_ledger ),
      space_destinations ( country_code, city_label, sort_order ),
      space_members ( user_id, role, joined_at, removed_at )
    `
    )
    .eq("id", params.spaceId)
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !raw) {
    throw new AppError({
      code: "NOT_FOUND",
      message: "Không tìm thấy space hoặc bạn không có quyền truy cập.",
      status: 404,
    });
  }

  const activeMembersRaw = (
    (raw.space_members as Array<{
      user_id: string;
      role: "editor" | "viewer";
      joined_at: string;
      removed_at: string | null;
    }>) ?? []
  ).filter((m) => m.removed_at === null);

  const myMember = activeMembersRaw.find((m) => m.user_id === params.userId);
  if (!myMember) {
    throw new AppError({
      code: "NOT_FOUND",
      message: "Không tìm thấy space hoặc bạn không có quyền truy cập.",
      status: 404,
    });
  }

  const memberIds = activeMembersRaw.map((m) => m.user_id);
  const { data: profileRows } = await supabase
    .from("profiles")
    .select("user_id, display_name")
    .in("user_id", memberIds);

  const nameByUserId = new Map<string, string>(
    (profileRows ?? []).map((p) => [
      p.user_id as string,
      p.display_name as string,
    ])
  );

  const { data: expRows } = await supabase
    .from("expenses")
    .select("amount_home_minor")
    .eq("space_id", params.spaceId)
    .is("deleted_at", null);

  let totalSpent = new Decimal(0);
  for (const r of expRows ?? []) {
    totalSpent = totalSpent.plus(new Decimal(String(r.amount_home_minor)));
  }

  const currencies = (raw.space_currencies as Array<{
    currency_code: string;
    is_trip_currency: boolean;
    used_in_ledger: boolean;
  }>) ?? [];

  const effectiveRole: "owner" | "editor" | "viewer" =
    raw.owner_id === params.userId ? "owner" : myMember.role;

  return {
    id: raw.id as string,
    owner_id: raw.owner_id as string,
    name: raw.name as string,
    description: (raw.description as string | null) ?? null,
    start_date: raw.start_date as string,
    end_date: raw.end_date as string,
    timezone: raw.timezone as string,
    home_currency_code: String(raw.home_currency_code).trim(),
    home_currency_scale: Number(raw.home_currency_scale),
    default_currency_code: String(raw.default_currency_code).trim(),
    budget_home_minor:
      raw.budget_home_minor !== null && raw.budget_home_minor !== undefined
        ? String(raw.budget_home_minor)
        : null,
    status: raw.status as "active" | "archived",
    cover_attachment_id: (raw.cover_attachment_id as string | null) ?? null,
    ledger_started_at: (raw.ledger_started_at as string | null) ?? null,
    version: Number(raw.version),
    role: effectiveRole,
    total_spent_home_minor: totalSpent.toFixed(0),
    expense_count: (expRows ?? []).length,
    member_count: activeMembersRaw.length,
    trip_currencies: currencies
      .filter((c) => c.is_trip_currency)
      .map((c) => c.currency_code.trim()),
    used_currencies: currencies
      .filter((c) => c.used_in_ledger)
      .map((c) => c.currency_code.trim()),
    destinations: (
      (raw.space_destinations as Array<{
        country_code: string;
        city_label: string | null;
        sort_order: number;
      }>) ?? []
    )
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((d) => ({
        country_code: d.country_code.trim(),
        city_label: d.city_label,
      })),
    members: activeMembersRaw.map((m) => ({
      user_id: m.user_id,
      display_name: nameByUserId.get(m.user_id) ?? "Thành viên",
      role: m.user_id === raw.owner_id ? "owner" : m.role,
      joined_at: m.joined_at,
    })),
  };
}

export async function createSpaceForUser(params: {
  accessToken: string;
  idempotencyKey: string;
  rawPayloadForHash: string;
  input: {
    name: string;
    description?: string | null;
    start_date: string;
    end_date: string;
    timezone: string;
    home_currency_code: string;
    trip_currency_codes: string[];
    default_currency_code: string;
    budget_home_minor?: string | null;
    destinations?: Array<{ country_code: string; city_label?: string | null }>;
  };
}) {
  const supabase = createUserSupabaseClient(params.accessToken);
  const payloadHash = sha256Hex(params.rawPayloadForHash);
  const { data, error } = await supabase.rpc("rpc_create_space", {
    p_idempotency_key: params.idempotencyKey,
    p_payload_hash: payloadHash,
    p_name: params.input.name,
    p_description: params.input.description ?? null,
    p_start_date: params.input.start_date,
    p_end_date: params.input.end_date,
    p_timezone: params.input.timezone,
    p_home_currency_code: params.input.home_currency_code.toUpperCase(),
    p_trip_currency_codes: params.input.trip_currency_codes.map((c) =>
      c.toUpperCase()
    ),
    p_default_currency_code: params.input.default_currency_code.toUpperCase(),
    p_budget_home_minor: params.input.budget_home_minor ?? null,
    p_destinations: params.input.destinations ?? [],
  });

  if (error) {
    throw new Error(error.message);
  }
  return data;
}

/** Canonical userId must come from the verified BFF session. Deleted spaces are not member-readable. */
export async function listRestorableSpacesForOwner(userId: string) {
  const result = await getPrivatePgPool().query(`SELECT id, name, deleted_at + interval '30 days' AS restore_until
    FROM public.spaces WHERE owner_id=$1 AND deleted_at>now()-interval '30 days'
    ORDER BY deleted_at DESC LIMIT 50`, [userId]);
  return result.rows.map(row => ({ id: String(row.id), name: String(row.name), restore_until: new Date(row.restore_until).toISOString() }));
}
