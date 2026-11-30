import "server-only";
import type pg from "pg";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { resolveScopedFxQuoteForSpace, loadScopedQuoteGrantOrThrow } from "@/server/fx/frankfurter";
import { extractClaimsFromAccessJwt } from "@/server/auth/identity";
import { sha256Hex } from "@/server/security/crypto";
import {
  resolveExpenseConversion,
  type ExpenseStage,
  type FxInputPayload,
  type FxMode,
} from "@/lib/money";
import {
  normalizeExpenseNote,
  validatePayerInput,
  type PayerInputWire,
} from "@/lib/payer-and-note";
import { normalizeProposalDraftFields } from "@/server/ai/proposal-normalizer";
import { AppError } from "@/server/http/api-response";

export interface BatchDraftCommitItemInput {
  draft_id: string;
  expected_draft_version: number;
  accept_stale_fx?: boolean;
  acknowledge_stage_mismatch?: boolean;
  override_stage?: ExpenseStage;
}

export async function getActorAiDraft(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  draftId: string;
}) {
  await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  const pool = getPrivatePgPool();
  const res = await pool.query(
    `SELECT id, draft_kind, target_expense_id, target_expected_version, proposal_json,
            missing_fields, attachment_id, status, version, committed_expense_id, created_at
     FROM private.ai_drafts
     WHERE id = $1
       AND space_id = $2
       AND actor_user_id = $3
       AND expires_at > now()`,
    [params.draftId, params.spaceId, params.userId]
  );
  if (res.rowCount !== 1) {
    throw new AppError({
      code: "NOT_FOUND",
      message: "Thẻ nháp không tồn tại hoặc đã hết hạn.",
      status: 404,
    });
  }
  return res.rows[0];
}

export async function patchActorAiDraft(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  draftId: string;
  expectedVersion: number;
  patch: {
    title?: string;
    category_slug?: string;
    expense_date?: string;
    expense_stage?: ExpenseStage;
    foreign_currency?: string;
    amount_foreign_major?: string;
    home_paid_major?: string | null;
    manual_rate?: string | null;
    payer?: PayerInputWire | null;
    note?: string | null;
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
      message: "Thành viên quyền Xem không thể chỉnh sửa thẻ nháp.",
      status: 403,
    });
  }

  const pool = getPrivatePgPool();
  const res = await pool.query(
    `SELECT * FROM private.ai_drafts
     WHERE id = $1 AND space_id = $2 AND actor_user_id = $3 AND expires_at > now()`,
    [params.draftId, params.spaceId, params.userId]
  );
  if (res.rowCount !== 1) {
    throw new AppError({
      code: "NOT_FOUND",
      message: "Thẻ nháp không tồn tại hoặc đã hết hạn.",
      status: 404,
    });
  }
  const draft = res.rows[0];
  if (draft.status !== "pending") {
    throw new AppError({
      code: "DRAFT_NOT_PENDING",
      message: "Chỉ có thể chỉnh sửa thẻ nháp đang chờ xác nhận.",
      status: 409,
    });
  }
  if (Number(draft.version) !== params.expectedVersion) {
    throw new AppError({
      code: "VERSION_CONFLICT",
      message: "Thẻ nháp vừa được cập nhật. Vui lòng tải lại.",
      status: 409,
    });
  }

  const existingProposal = draft.proposal_json as Record<string, unknown>;
  const nextCurrency = (
    params.patch.foreign_currency ??
    String(existingProposal.foreignCurrency ?? space.default_currency_code)
  )
    .trim()
    .toUpperCase();

  const normalized = normalizeProposalDraftFields({
    spaceHomeCurrency: space.home_currency_code,
    proposal: {
      title: params.patch.title ?? String(existingProposal.title ?? ""),
      category_slug:
        params.patch.category_slug ??
        String(existingProposal.categorySlug ?? "other"),
      expense_date:
        params.patch.expense_date ??
        String(existingProposal.expenseDate ?? ""),
      expense_stage:
        params.patch.expense_stage ??
        ((existingProposal.expenseStage as ExpenseStage | null) ?? null),
      foreign_currency: nextCurrency,
      amount_foreign: params.patch.amount_foreign_major ?? "0",
      home_paid:
        params.patch.home_paid_major !== undefined
          ? params.patch.home_paid_major ?? null
          : null,
      manual_rate:
        params.patch.manual_rate !== undefined
          ? params.patch.manual_rate ?? null
          : null,
      payer:
        params.patch.payer !== undefined
          ? params.patch.payer ?? null
          : ((existingProposal.payer as PayerInputWire | null) ?? null),
      note:
        params.patch.note !== undefined
          ? params.patch.note ?? null
          : ((existingProposal.note as string | null) ?? null),
      evidence: "",
    },
  });

  const mergedProposal = {
    ...existingProposal,
    title: normalized.title,
    categorySlug: normalized.categorySlug,
    expenseDate: normalized.expenseDate,
    expenseStage:
      params.patch.expense_stage ??
      normalized.expenseStage ??
      (existingProposal.expenseStage as ExpenseStage | null),
    foreignCurrency: normalized.foreignCurrency,
    amountForeignMinor:
      params.patch.amount_foreign_major !== undefined
        ? normalized.amountForeignMinor
        : (existingProposal.amountForeignMinor as string | null),
    fxMode:
      params.patch.home_paid_major !== undefined ||
      params.patch.manual_rate !== undefined ||
      params.patch.foreign_currency !== undefined
        ? normalized.fxMode
        : (existingProposal.fxMode as FxMode),
    homePaidMinor:
      params.patch.home_paid_major !== undefined
        ? normalized.homePaidMinor
        : (existingProposal.homePaidMinor as string | null),
    manualRate:
      params.patch.manual_rate !== undefined
        ? normalized.manualRate
        : (existingProposal.manualRate as string | null),
    payer:
      params.patch.payer !== undefined
        ? params.patch.payer
        : ((existingProposal.payer as PayerInputWire | null) ?? null),
    note: normalized.note,
    missingFields: normalized.missingFields.filter((f: string) => {
      if (
        (f === "amount_foreign_major" || f === "amount_foreign") &&
        params.patch.amount_foreign_major === undefined &&
        existingProposal.amountForeignMinor
      ) {
        return false;
      }
      if (
        f === "expense_stage" &&
        (params.patch.expense_stage || existingProposal.expenseStage)
      ) {
        return false;
      }
      return true;
    }),
  };

  const up = await pool.query(
    `UPDATE private.ai_drafts
       SET proposal_json = $2,
           missing_fields = $3,
           version = version + 1,
           updated_at = now()
     WHERE id = $1
     RETURNING id, draft_kind, target_expense_id, target_expected_version, proposal_json,
               missing_fields, attachment_id, status, version`,
    [
      params.draftId,
      JSON.stringify(mergedProposal),
      mergedProposal.missingFields,
    ]
  );

  return up.rows[0];
}

export async function discardActorAiDraft(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  draftId: string;
}) {
  await getActorAiDraft(params);
  const pool = getPrivatePgPool();
  const up = await pool.query(
    `UPDATE private.ai_drafts
       SET status = 'discarded',
           version = version + 1,
           updated_at = now()
     WHERE id = $1 AND space_id = $2 AND actor_user_id = $3
     RETURNING id, status, version`,
    [params.draftId, params.spaceId, params.userId]
  );
  return up.rows[0];
}

export async function commitBatchAiDraftsInTransaction(params: {
  pgPool: pg.Pool;
  jwtClaims: {
    sub: string;
    sessionId: string | null;
    aal: "aal1" | "aal2";
    iat: number | null;
  };
  spaceId: string;
  homeCurrencyCode: string;
  activeMemberNamesById: Map<string, string>;
  batchIdempotencyKey: string;
  items: BatchDraftCommitItemInput[];
  preResolvedQuotesByDraftId?: Map<string, string>;
}) {
  if (params.items.length < 1 || params.items.length > 10) {
    throw new AppError({
      code: "INVALID_BATCH_SIZE",
      message: "Chỉ có thể xác nhận từ 1 đến 10 thẻ nháp trong một lần.",
      status: 422,
    });
  }

  const client = await params.pgPool.connect();
  try {
    await client.query("BEGIN");

    // Lock all requested drafts in deterministic UUID order to prevent deadlocks
    const orderedIds = [...new Set(params.items.map((i) => i.draft_id))].sort();
    if (orderedIds.length !== params.items.length) {
      throw new AppError({
        code: "DUPLICATE_DRAFT_ID",
        message: "Danh sách thẻ nháp có ID bị trùng lặp.",
        status: 422,
      });
    }

    const draftsRes = await client.query(
      `SELECT *
       FROM private.ai_drafts
       WHERE space_id = $1
         AND actor_user_id = $2
         AND id = ANY($3::uuid[])
         AND expires_at > now()
       ORDER BY id ASC
       FOR UPDATE`,
      [params.spaceId, params.jwtClaims.sub, orderedIds]
    );

    const draftById = new Map<string, Record<string, unknown>>();
    for (const row of draftsRes.rows) {
      draftById.set(String(row.id), row as Record<string, unknown>);
    }

    // Validate all drafts upfront BEFORE mutating any ledger rows
    type PreparedOp =
      | {
          kind: "delete";
          draftId: string;
          targetExpenseId: string;
          targetExpectedVersion: number;
        }
      | {
          kind: "create";
          draftId: string;
          itemIdempotencyKey: string;
          payloadHash: string;
          categorySlug: string;
          title: string;
          note: string | null;
          expenseDate: string;
          expenseStage: ExpenseStage;
          ackStageMismatch: boolean;
          payerKind: "member" | "external";
          payerUserId: string | null;
          payerName: string | null;
          payerNameNormalized: string | null;
          foreignCurrency: string;
          amountForeignMinor: string;
          amountHomeMinor: string;
          fxMode: FxMode;
          rateHomePerForeign: string;
          quoteGrantId: string | null;
          acceptStale: boolean;
          attachmentId: string | null;
        }
      | {
          kind: "update";
          draftId: string;
          targetExpenseId: string;
          targetExpectedVersion: number;
          categorySlug: string;
          title: string;
          note: string | null;
          expenseDate: string;
          expenseStage: ExpenseStage;
          ackStageMismatch: boolean;
          payerKind: "member" | "external";
          payerUserId: string | null;
          payerName: string | null;
          payerNameNormalized: string | null;
          foreignCurrency: string;
          amountForeignMinor: string;
          amountHomeMinor: string;
          fxMode: FxMode;
          rateHomePerForeign: string;
          quoteGrantId: string | null;
          acceptStale: boolean;
        };

    const preparedOps: PreparedOp[] = [];

    for (const item of params.items) {
      const draft = draftById.get(item.draft_id);
      if (!draft) {
        throw new AppError({
          code: "NOT_FOUND",
          message: `Thẻ nháp ${item.draft_id} không tồn tại hoặc đã hết hạn.`,
          status: 404,
        });
      }
      if (draft.status !== "pending") {
        throw new AppError({
          code: "DRAFT_NOT_PENDING",
          message: "Một thẻ nháp trong danh sách không còn ở trạng thái chờ xác nhận.",
          status: 409,
        });
      }
      if (Number(draft.version) !== item.expected_draft_version) {
        throw new AppError({
          code: "VERSION_CONFLICT",
          message: "Phiên bản thẻ nháp đã thay đổi. Toàn bộ đợt xác nhận được giữ nguyên để bạn kiểm tra lại.",
          status: 409,
        });
      }

      const kind = draft.draft_kind as "create" | "update" | "delete";
      if (kind === "delete") {
        preparedOps.push({
          kind: "delete",
          draftId: item.draft_id,
          targetExpenseId: String(draft.target_expense_id),
          targetExpectedVersion: Number(draft.target_expected_version),
        });
        continue;
      }

      const proposal = draft.proposal_json as {
        title: string;
        categorySlug: string;
        expenseDate: string;
        expenseStage: ExpenseStage | null;
        foreignCurrency: string;
        amountForeignMinor: string | null;
        fxMode: FxMode;
        homePaidMinor: string | null;
        manualRate: string | null;
        payer: PayerInputWire | null;
        note: string | null;
        missingFields?: string[];
      };

      const effectiveStage = item.override_stage ?? proposal.expenseStage;
      if (!effectiveStage || !proposal.amountForeignMinor) {
        throw new AppError({
          code: "DRAFT_INCOMPLETE",
          message: "Một thẻ nháp còn thiếu số tiền hoặc giai đoạn chuyến đi.",
          status: 422,
        });
      }

      if ((proposal.missingFields ?? []).includes("fx_source_conflict")) {
        throw new AppError({
          code: "FX_INPUT_CONFLICT",
          message: "Một thẻ nháp có xung đột nguồn tỉ giá.",
          status: 422,
        });
      }

      const validatedPayer = validatePayerInput({
        payer: proposal.payer ?? null,
        actorUserId: params.jwtClaims.sub,
        activeMemberNamesById: params.activeMemberNamesById,
        spaceId: params.spaceId,
      });
      const normalizedNote = normalizeExpenseNote(proposal.note);

      const quoteId =
        proposal.fxMode === "api_quote"
          ? params.preResolvedQuotesByDraftId?.get(item.draft_id) ?? null
          : null;

      const fxInput: FxInputPayload =
        proposal.fxMode === "identity"
          ? { mode: "identity" }
          : proposal.fxMode === "home_paid"
            ? { mode: "home_paid", homePaidMinor: proposal.homePaidMinor ?? "" }
            : proposal.fxMode === "manual_rate"
              ? {
                  mode: "manual_rate",
                  rateHomePerForeign: proposal.manualRate ?? "",
                }
              : {
                  mode: "api_quote",
                  quoteId: quoteId ?? "",
                  acceptStale: Boolean(item.accept_stale_fx),
                };

      const quoteGrant =
        fxInput.mode === "api_quote"
          ? await loadScopedQuoteGrantOrThrow({
              quoteId: fxInput.quoteId,
              spaceId: params.spaceId,
            })
          : undefined;

      const resolvedMoney = resolveExpenseConversion({
        foreignCurrency: proposal.foreignCurrency,
        homeCurrency: params.homeCurrencyCode,
        amountForeignMinor: proposal.amountForeignMinor,
        fxInput,
        quoteGrant,
        expectedSpaceId: params.spaceId,
        expenseDate: proposal.expenseDate,
      });

      if (kind === "create") {
        const itemIdem = `${params.batchIdempotencyKey}:${item.draft_id}`.slice(
          0,
          120
        );
        preparedOps.push({
          kind: "create",
          draftId: item.draft_id,
          itemIdempotencyKey: itemIdem,
          payloadHash: sha256Hex(
            `batch_commit:${item.draft_id}:${item.expected_draft_version}`
          ),
          categorySlug: proposal.categorySlug,
          title: proposal.title,
          note: normalizedNote,
          expenseDate: proposal.expenseDate,
          expenseStage: effectiveStage,
          ackStageMismatch: Boolean(item.acknowledge_stage_mismatch),
          payerKind: validatedPayer.payerKind,
          payerUserId: validatedPayer.payerUserId,
          payerName: validatedPayer.payerName,
          payerNameNormalized: validatedPayer.payerNameNormalized,
          foreignCurrency: resolvedMoney.foreignCurrency,
          amountForeignMinor: resolvedMoney.amountForeignMinor,
          amountHomeMinor: resolvedMoney.amountHomeMinor,
          fxMode: resolvedMoney.fxMode,
          rateHomePerForeign: resolvedMoney.rateHomePerForeign,
          quoteGrantId: quoteId,
          acceptStale: Boolean(item.accept_stale_fx),
          attachmentId: (draft.attachment_id as string | null) ?? null,
        });
      } else {
        preparedOps.push({
          kind: "update",
          draftId: item.draft_id,
          targetExpenseId: String(draft.target_expense_id),
          targetExpectedVersion: Number(draft.target_expected_version),
          categorySlug: proposal.categorySlug,
          title: proposal.title,
          note: normalizedNote,
          expenseDate: proposal.expenseDate,
          expenseStage: effectiveStage,
          ackStageMismatch: Boolean(item.acknowledge_stage_mismatch),
          payerKind: validatedPayer.payerKind,
          payerUserId: validatedPayer.payerUserId,
          payerName: validatedPayer.payerName,
          payerNameNormalized: validatedPayer.payerNameNormalized,
          foreignCurrency: resolvedMoney.foreignCurrency,
          amountForeignMinor: resolvedMoney.amountForeignMinor,
          amountHomeMinor: resolvedMoney.amountHomeMinor,
          fxMode: resolvedMoney.fxMode,
          rateHomePerForeign: resolvedMoney.rateHomePerForeign,
          quoteGrantId: quoteId,
          acceptStale: Boolean(item.accept_stale_fx),
        });
      }
    }

    // Switch into authenticated role with verified JWT claims so all RLS & RPC session/MFA checks execute identically!
    const claimsJson = JSON.stringify({
      sub: params.jwtClaims.sub,
      role: "authenticated",
      session_id: params.jwtClaims.sessionId,
      aal: params.jwtClaims.aal,
      iat: params.jwtClaims.iat ?? Math.floor(Date.now() / 1000),
    });
    await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
      claimsJson,
    ]);
    await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [
      params.jwtClaims.sub,
    ]);
    await client.query(
      `SELECT set_config('request.jwt.claim.role', 'authenticated', true)`
    );
    await client.query(`SET LOCAL ROLE authenticated`);

    const committedResults: Array<{
      draft_id: string;
      kind: "create" | "update" | "delete";
      expense_id: string;
    }> = [];

    for (const op of preparedOps) {
      if (op.kind === "delete") {
        await client.query(
          `SELECT public.rpc_delete_expense($1, $2, $3)`,
          [params.spaceId, op.targetExpenseId, op.targetExpectedVersion]
        );
        committedResults.push({
          draft_id: op.draftId,
          kind: "delete",
          expense_id: op.targetExpenseId,
        });
      } else if (op.kind === "create") {
        const res = await client.query(
          `SELECT public.rpc_create_expense(
             $1::text, $2::text, $3::uuid, $4::text, $5::text, $6::text, $7::date, $8::text, $9::boolean,
             $10::text, $11::uuid, $12::text, $13::text, $14::char(3), $15::numeric, $16::numeric,
             $17::text, $18::numeric, $19::uuid, $20::boolean, $21::uuid
           ) AS data`,
          [
            op.itemIdempotencyKey,
            op.payloadHash,
            params.spaceId,
            op.categorySlug,
            op.title,
            op.note,
            op.expenseDate,
            op.expenseStage,
            op.ackStageMismatch,
            op.payerKind,
            op.payerUserId,
            op.payerName,
            op.payerNameNormalized,
            op.foreignCurrency,
            op.amountForeignMinor,
            op.amountHomeMinor,
            op.fxMode,
            op.rateHomePerForeign,
            op.quoteGrantId,
            op.acceptStale,
            op.attachmentId,
          ]
        );
        const createdId = String(res.rows[0].data.id);
        committedResults.push({
          draft_id: op.draftId,
          kind: "create",
          expense_id: createdId,
        });
      } else {
        await client.query(
          `SELECT public.rpc_update_expense(
             $1::uuid, $2::uuid, $3::integer, $4::text, $5::text, true, $6::text, $7::date, $8::text, $9::boolean,
             true, $10::text, $11::uuid, $12::text, $13::text,
             true, $14::char(3), $15::numeric, $16::numeric, $17::text, $18::numeric, $19::uuid, $20::boolean,
             false, NULL::uuid
           ) AS data`,
          [
            params.spaceId,
            op.targetExpenseId,
            op.targetExpectedVersion,
            op.title,
            op.categorySlug,
            op.note,
            op.expenseDate,
            op.expenseStage,
            op.ackStageMismatch,
            op.payerKind,
            op.payerUserId,
            op.payerName,
            op.payerNameNormalized,
            op.foreignCurrency,
            op.amountForeignMinor,
            op.amountHomeMinor,
            op.fxMode,
            op.rateHomePerForeign,
            op.quoteGrantId,
            op.acceptStale,
          ]
        );
        committedResults.push({
          draft_id: op.draftId,
          kind: "update",
          expense_id: op.targetExpenseId,
        });
      }
    }

    await client.query(`RESET ROLE`);

    for (const r of committedResults) {
      await client.query(
        `UPDATE private.ai_drafts
           SET status = 'committed',
               committed_expense_id = CASE WHEN $2 = 'delete' THEN NULL ELSE $3::uuid END,
               updated_at = now()
         WHERE id = $1`,
        [r.draft_id, r.kind, r.expense_id]
      );
    }

    await client.query("COMMIT");
    return { results: committedResults };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function commitBatchAiDrafts(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  batchIdempotencyKey: string;
  items: BatchDraftCommitItemInput[];
}) {
  const space = await getAuthorizedSpaceDetail({
    accessToken: params.accessToken,
    userId: params.userId,
    spaceId: params.spaceId,
  });
  if (space.role === "viewer") {
    throw new AppError({
      code: "FORBIDDEN",
      message: "Thành viên quyền Xem không thể lưu khoản chi.",
      status: 403,
    });
  }

  const pool = getPrivatePgPool();
  // Pre-resolve any api_quote grants needed before entering the DB lock transaction
  const draftRows = await pool.query(
    `SELECT id, proposal_json FROM private.ai_drafts
     WHERE space_id = $1 AND actor_user_id = $2 AND id = ANY($3::uuid[])`,
    [params.spaceId, params.userId, params.items.map((i) => i.draft_id)]
  );
  const preResolvedQuotesByDraftId = new Map<string, string>();
  for (const row of draftRows.rows) {
    const p = row.proposal_json as {
      fxMode?: string;
      foreignCurrency?: string;
      expenseDate?: string;
    };
    if (p?.fxMode === "api_quote" && p.foreignCurrency && p.expenseDate) {
      const q = await resolveScopedFxQuoteForSpace({
        accessToken: params.accessToken,
        userId: params.userId,
        spaceId: params.spaceId,
        foreignCurrency: p.foreignCurrency,
        expenseDate: p.expenseDate,
      });
      if (q.quote_id) {
        preResolvedQuotesByDraftId.set(String(row.id), q.quote_id);
      }
    }
  }

  const claims = extractClaimsFromAccessJwt(params.accessToken);
  const activeMemberNamesById = new Map(
    space.members.map((m) => [m.user_id, m.display_name])
  );

  return commitBatchAiDraftsInTransaction({
    pgPool: pool,
    jwtClaims: {
      sub: claims.sub,
      sessionId: claims.sessionId,
      aal: claims.aal,
      iat: claims.issuedAtEpochSec,
    },
    spaceId: params.spaceId,
    homeCurrencyCode: space.home_currency_code,
    activeMemberNamesById,
    batchIdempotencyKey: params.batchIdempotencyKey,
    items: params.items,
    preResolvedQuotesByDraftId,
  });
}
