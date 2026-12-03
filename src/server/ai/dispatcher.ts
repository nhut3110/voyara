import { assertGroundedNewAiProposal } from "./evidence-check";
import { READ_ONLY_AI_TOOL_NAMES } from "./tool-validator";
import "server-only";
import { CATEGORIES } from "@/lib/catalogs";
import { parseMajorInputToMinor, resolveExpenseConversion, type ExpenseStage } from "@/lib/money";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import {
  getExpenseDetailForSpace,
  listExpensesForSpace,
} from "@/server/ledger/service";
import { getSpaceAnalyticsReport } from "@/server/analytics/service";
import { compareTwoPeriodsFromExpenses } from "@/server/analytics/calculator";
import {
  getTodayInTimezone,
  loadScopedQuoteGrantOrThrow,
  resolveScopedFxQuoteForSpace,
} from "@/server/fx/frankfurter";
import { ToolArgumentsError, validateAiToolCall } from "@/server/ai/tool-validator";
import {
  normalizeProposalDraftFields,
  type RawAiExpenseProposal,
} from "@/server/ai/proposal-normalizer";
import { getPrivatePgPool } from "@/server/db/private-pg";
import { createUserSupabaseClient } from "@/server/db/supabase";
import { createRequestId } from "@/server/http/api-response";

export interface BoundToolActorContext {
  accessToken: string;
  userId: string;
  spaceId: string;
  conversationId: string;
  selectedAttachmentIds: readonly string[];
  createdDraftIds: string[];
  userMessage?: string;
}

export interface ToolEnvelope {
  ok: boolean;
  data?: Record<string, unknown>;
  error?: {
    code: string;
    safe_message: string;
    retryable: boolean;
  };
  request_id: string;
}

/**
 * Executes one of the 19 allowlisted AI tools after full schema validation and
 * fresh live membership + role authorization on EVERY call (mid-turn revocation safe).
 */
export async function dispatchBoundAiTool(
  ctx: BoundToolActorContext,
  rawName: string,
  rawArgs: unknown
): Promise<ToolEnvelope> {
  const requestId = createRequestId();
  try {
    const { toolName, args } = validateAiToolCall(rawName, rawArgs);

    // Re-authorize live active membership & role on EVERY tool call!
    const space = await getAuthorizedSpaceDetail({
      accessToken: ctx.accessToken,
      userId: ctx.userId,
      spaceId: ctx.spaceId,
    });

    if (space.role === "viewer" && !READ_ONLY_AI_TOOL_NAMES.has(toolName)) {
      return {
        ok: false,
        error: {
          code: "FORBIDDEN",
          safe_message: "Quyền Xem không được phép dùng công cụ trợ lý.",
          retryable: false,
        },
        request_id: requestId,
      };
    }

    const pool = getPrivatePgPool();
    const todaySpace = getTodayInTimezone(space.timezone);

    switch (toolName) {
      case "get_space_context": {
        return {
          ok: true,
          data: {
            space_id: space.id,
            name: space.name,
            start_date: space.start_date,
            end_date: space.end_date,
            timezone: space.timezone,
            today_in_space_timezone: todaySpace,
            home_currency_code: space.home_currency_code,
            trip_currencies: space.trip_currencies,
            default_trip_currency: space.default_currency_code,
            budget_home_minor: space.budget_home_minor,
            actor_role: space.role,
            members: space.members.map((m) => ({
              member_user_id: m.user_id,
              display_name: m.display_name,
              role: m.role,
            })),
            stage_defaults: {
              preparation: space.home_currency_code,
              during_trip: space.default_currency_code,
              after_trip: space.home_currency_code,
            },
          },
          request_id: requestId,
        };
      }

      case "list_categories": {
        return {
          ok: true,
          data: {
            categories: CATEGORIES.map((c) => ({
              slug: c.slug,
              label_vi: c.label_vi,
              label_en: c.label_en,
              group: c.group,
              aliases: c.aliases,
            })),
          },
          request_id: requestId,
        };
      }

      case "list_expenses": {
        const stages = args.expense_stages as ExpenseStage[] | null;
        if (Array.isArray(stages) && stages.length === 0) {
          throw new Error("INVALID_STAGE_FILTER");
        }
        const res = await listExpensesForSpace({
          accessToken: ctx.accessToken,
          userId: ctx.userId,
          spaceId: ctx.spaceId,
          filters: {
            dateFrom: (args.date_from as string | null) ?? null,
            dateTo: (args.date_to as string | null) ?? null,
            categorySlugs: (args.category_slugs as string[]) ?? [],
            payerKeys: (args.payer_keys as string[]) ?? [],
            currencyCodes: (args.currency_codes as string[]) ?? [],
            expenseStages: stages,
            query: (args.query as string | null) ?? null,
            limit: Math.min(Number(args.limit ?? 20), 50),
            cursor: (args.cursor as string | null) ?? null,
          },
        });
        return {
          ok: true,
          data: {
            items: res.items.map((e) => ({
              id: e.id,
              title: e.title,
              category_slug: e.category_slug,
              expense_date: e.expense_date,
              expense_stage: e.expense_stage,
              foreign_currency: e.foreign_currency_code,
              amount_foreign_minor: e.amount_foreign_minor,
              home_currency: e.home_currency_code,
              amount_home_minor: e.amount_home_minor,
              fx_mode: e.fx_mode,
              payer_key: e.payer_key,
              payer_display_name: e.payer_display_name_snapshot,
              note: e.note ? e.note.slice(0, 300) : null,
              version: e.version,
            })),
            next_cursor: res.next_cursor,
            truncated: res.next_cursor !== null,
          },
          request_id: requestId,
        };
      }

      case "get_expense": {
        const e = await getExpenseDetailForSpace({
          accessToken: ctx.accessToken,
          userId: ctx.userId,
          spaceId: ctx.spaceId,
          expenseId: String(args.expense_id),
        });
        return {
          ok: true,
          data: { expense: e as unknown as Record<string, unknown> },
          request_id: requestId,
        };
      }

      case "summarize_spending": {
        const stages = args.expense_stages as ExpenseStage[] | null;
        const report = await getSpaceAnalyticsReport({
          accessToken: ctx.accessToken,
          userId: ctx.userId,
          spaceId: ctx.spaceId,
          filters: {
            dateFrom: (args.date_from as string | null) ?? null,
            dateTo: (args.date_to as string | null) ?? null,
            categorySlugs: (args.category_slugs as string[]) ?? [],
            payerKeys: (args.payer_keys as string[]) ?? [],
            currencyCodes: (args.currency_codes as string[]) ?? [],
            expenseStages: stages,
          },
        });
        return {
          ok: true,
          data: {
            home_currency: space.home_currency_code,
            filtered_total_home_minor: report.filtered.totalHomeMinor,
            filtered_count: report.filtered.expenseCount,
            by_category: report.byCategory.slice(0, 10),
            by_payer: report.byPayer.slice(0, 10),
            by_currency: report.byCurrency,
          },
          request_id: requestId,
        };
      }

      case "get_daily_spending": {
        const stages = args.expense_stages as ExpenseStage[] | null;
        const report = await getSpaceAnalyticsReport({
          accessToken: ctx.accessToken,
          userId: ctx.userId,
          spaceId: ctx.spaceId,
          filters: {
            dateFrom: String(args.date_from),
            dateTo: String(args.date_to),
            expenseStages: stages,
          },
        });
        return {
          ok: true,
          data: {
            home_currency: space.home_currency_code,
            daily: report.dailyTripSeries,
          },
          request_id: requestId,
        };
      }

      case "get_budget_status": {
        const report = await getSpaceAnalyticsReport({
          accessToken: ctx.accessToken,
          userId: ctx.userId,
          spaceId: ctx.spaceId,
          filters: {},
        });
        return {
          ok: true,
          data: {
            home_currency: space.home_currency_code,
            whole_space: report.wholeSpace,
            budget: report.budget,
          },
          request_id: requestId,
        };
      }

      case "compare_periods": {
        const all = await listExpensesForSpace({
          accessToken: ctx.accessToken,
          userId: ctx.userId,
          spaceId: ctx.spaceId,
          filters: { limit: 100 },
        });
        const cmp = compareTwoPeriodsFromExpenses({
          expenses: all.items,
          firstFrom: String(args.first_from),
          firstTo: String(args.first_to),
          secondFrom: String(args.second_from),
          secondTo: String(args.second_to),
          expenseStages: (args.expense_stages as ExpenseStage[] | null) ?? null,
        });
        return {
          ok: true,
          data: {
            home_currency: space.home_currency_code,
            comparison: cmp,
          },
          request_id: requestId,
        };
      }

      case "get_fx_quote": {
        const quote = await resolveScopedFxQuoteForSpace({
          accessToken: ctx.accessToken,
          userId: ctx.userId,
          spaceId: ctx.spaceId,
          foreignCurrency: String(args.foreign_currency),
          expenseDate: String(args.expense_date),
        });
        return {
          ok: true,
          data: { quote },
          request_id: requestId,
        };
      }

      case "preview_conversion": {
        const fCode = String(args.foreign_currency).toUpperCase();
        const fMinor = parseMajorInputToMinor(
          String(args.amount_foreign),
          fCode
        );
        const hp = args.home_paid as string | null;
        const mr = args.manual_rate as string | null;
        const qid = args.quote_id as string | null;

        if (hp && mr) {
          throw new Error("FX_INPUT_CONFLICT");
        }

        const fxInput =
          fCode === space.home_currency_code
            ? ({ mode: "identity" } as const)
            : hp
              ? ({
                  mode: "home_paid",
                  homePaidMinor: parseMajorInputToMinor(
                    hp,
                    space.home_currency_code
                  ),
                } as const)
              : mr
                ? ({ mode: "manual_rate", rateHomePerForeign: mr } as const)
                : qid
                  ? ({ mode: "api_quote", quoteId: qid } as const)
                  : null;

        if (!fxInput) {
          throw new Error("FX_QUOTE_REQUIRED");
        }
        const grant =
          fxInput.mode === "api_quote"
            ? await loadScopedQuoteGrantOrThrow({
                quoteId: fxInput.quoteId,
                spaceId: ctx.spaceId,
              })
            : undefined;

        const preview = resolveExpenseConversion({
          foreignCurrency: fCode,
          homeCurrency: space.home_currency_code,
          amountForeignMinor: fMinor,
          fxInput,
          quoteGrant: grant,
          expectedSpaceId: ctx.spaceId,
        });

        return {
          ok: true,
          data: { preview: preview as unknown as Record<string, unknown> },
          request_id: requestId,
        };
      }

      case "propose_expense": {
        if (space.status !== "active") {
          throw new Error("SPACE_ARCHIVED_READ_ONLY");
        }
        const normalized = normalizeProposalDraftFields({
          spaceHomeCurrency: space.home_currency_code,
          proposal: args as unknown as RawAiExpenseProposal,
        });
        assertGroundedNewAiProposal(ctx.userMessage ?? "", normalized, space.home_currency_scale);
        const ins = await pool.query(
          `INSERT INTO private.ai_drafts (
             space_id, actor_user_id, conversation_id, draft_kind, proposal_json, missing_fields
           ) VALUES ($1, $2, $3, 'create', $4, $5)
           RETURNING id, version, expires_at`,
          [
            ctx.spaceId,
            ctx.userId,
            ctx.conversationId,
            JSON.stringify(normalized),
            normalized.missingFields,
          ]
        );
        const draftId = ins.rows[0].id as string;
        ctx.createdDraftIds.push(draftId);
        return {
          ok: true,
          data: {
            draft_id: draftId,
            status:
              normalized.missingFields.length > 0
                ? "needs_clarification"
                : "proposal_ready",
            note_not_committed:
              "Đây là thẻ nháp riêng tư, CHƯA lưu vào sổ chi tiêu cho tới khi người dùng bấm Xác nhận.",
            draft: normalized,
            version: Number(ins.rows[0].version),
          },
          request_id: requestId,
        };
      }

      case "propose_expense_batch": {
        if (space.status !== "active") {
          throw new Error("SPACE_ARCHIVED_READ_ONLY");
        }
        const items = args.items as RawAiExpenseProposal[];
        const normalizedItems = items.slice(0,10).map(item=>normalizeProposalDraftFields({spaceHomeCurrency:space.home_currency_code,proposal:item}));
        for (const item of normalizedItems) assertGroundedNewAiProposal(ctx.userMessage ?? "",item,space.home_currency_scale);
        const created = [];
        for (const normalized of normalizedItems) {
          const ins = await pool.query(
            `INSERT INTO private.ai_drafts (
               space_id, actor_user_id, conversation_id, draft_kind, proposal_json, missing_fields
             ) VALUES ($1, $2, $3, 'create', $4, $5)
             RETURNING id, version`,
            [
              ctx.spaceId,
              ctx.userId,
              ctx.conversationId,
              JSON.stringify(normalized),
              normalized.missingFields,
            ]
          );
          const draftId = ins.rows[0].id as string;
          ctx.createdDraftIds.push(draftId);
          created.push({
            draft_id: draftId,
            version: Number(ins.rows[0].version),
            draft: normalized,
          });
        }
        return {
          ok: true,
          data: { drafts: created, count: created.length },
          request_id: requestId,
        };
      }

      case "get_draft": {
        const res = await pool.query(
          `SELECT id, draft_kind, target_expense_id, target_expected_version, proposal_json, missing_fields, attachment_id, status, version
           FROM private.ai_drafts
           WHERE id = $1 AND space_id = $2 AND actor_user_id = $3 AND expires_at > now()`,
          [String(args.draft_id), ctx.spaceId, ctx.userId]
        );
        if (res.rowCount !== 1) throw new Error("NOT_FOUND");
        return {
          ok: true,
          data: { draft: res.rows[0] },
          request_id: requestId,
        };
      }

      case "update_draft": {
        const normalized = normalizeProposalDraftFields({
          spaceHomeCurrency: space.home_currency_code,
          proposal: args.expense as unknown as RawAiExpenseProposal,
        });
        const up = await pool.query(
          `UPDATE private.ai_drafts
             SET proposal_json = $4,
                 missing_fields = $5,
                 version = version + 1,
                 updated_at = now()
           WHERE id = $1
             AND space_id = $2
             AND actor_user_id = $3
             AND version = $6
             AND status = 'pending'
           RETURNING id, version`,
          [
            String(args.draft_id),
            ctx.spaceId,
            ctx.userId,
            JSON.stringify(normalized),
            normalized.missingFields,
            Number(args.expected_version),
          ]
        );
        if (up.rowCount !== 1) throw new Error("VERSION_CONFLICT");
        return {
          ok: true,
          data: {
            draft_id: up.rows[0].id,
            version: Number(up.rows[0].version),
            draft: normalized,
          },
          request_id: requestId,
        };
      }

      case "propose_expense_update": {
        const target = await getExpenseDetailForSpace({
          accessToken: ctx.accessToken,
          userId: ctx.userId,
          spaceId: ctx.spaceId,
          expenseId: String(args.expense_id),
        });
        if (!target.can_edit) throw new Error("FORBIDDEN");

        const normalized = normalizeProposalDraftFields({
          spaceHomeCurrency: space.home_currency_code,
          proposal: args.replacement as unknown as RawAiExpenseProposal,
        });
        const ins = await pool.query(
          `INSERT INTO private.ai_drafts (
             space_id, actor_user_id, conversation_id, draft_kind,
             target_expense_id, target_expected_version, proposal_json, missing_fields
           ) VALUES ($1, $2, $3, 'update', $4, $5, $6, $7)
           RETURNING id, version`,
          [
            ctx.spaceId,
            ctx.userId,
            ctx.conversationId,
            target.id,
            Number(args.expected_version),
            JSON.stringify(normalized),
            normalized.missingFields,
          ]
        );
        const draftId = ins.rows[0].id as string;
        ctx.createdDraftIds.push(draftId);
        return {
          ok: true,
          data: {
            draft_id: draftId,
            draft_kind: "update",
            target_expense_id: target.id,
            draft: normalized,
          },
          request_id: requestId,
        };
      }

      case "propose_expense_delete": {
        const target = await getExpenseDetailForSpace({
          accessToken: ctx.accessToken,
          userId: ctx.userId,
          spaceId: ctx.spaceId,
          expenseId: String(args.expense_id),
        });
        if (!target.can_edit) throw new Error("FORBIDDEN");

        const proposal = {
          title: target.title,
          expenseDate: target.expense_date,
          amountHomeMinorPreview: target.amount_home_minor,
          evidence: String(args.evidence).slice(0, 1000),
        };
        const ins = await pool.query(
          `INSERT INTO private.ai_drafts (
             space_id, actor_user_id, conversation_id, draft_kind,
             target_expense_id, target_expected_version, proposal_json
           ) VALUES ($1, $2, $3, 'delete', $4, $5, $6)
           RETURNING id, version`,
          [
            ctx.spaceId,
            ctx.userId,
            ctx.conversationId,
            target.id,
            Number(args.expected_version),
            JSON.stringify(proposal),
          ]
        );
        const draftId = ins.rows[0].id as string;
        ctx.createdDraftIds.push(draftId);
        return {
          ok: true,
          data: {
            draft_id: draftId,
            draft_kind: "delete",
            target_expense_id: target.id,
            version: Number(ins.rows[0].version),
          },
          request_id: requestId,
        };
      }

      case "discard_draft": {
        const up = await pool.query(
          `UPDATE private.ai_drafts
             SET status = 'discarded', version = version + 1, updated_at = now()
           WHERE id = $1 AND space_id = $2 AND actor_user_id = $3 AND version = $4
           RETURNING id`,
          [
            String(args.draft_id),
            ctx.spaceId,
            ctx.userId,
            Number(args.expected_version),
          ]
        );
        if (up.rowCount !== 1) throw new Error("NOT_FOUND");
        return {
          ok: true,
          data: { discarded: true, draft_id: String(args.draft_id) },
          request_id: requestId,
        };
      }

      case "list_available_images": {
        if (ctx.selectedAttachmentIds.length === 0) {
          return {
            ok: true,
            data: { images: [] },
            request_id: requestId,
          };
        }
        const supabase = createUserSupabaseClient(ctx.accessToken);
        const { data: rows } = await supabase
          .from("attachments")
          .select("id, width, height, created_at")
          .eq("space_id", ctx.spaceId)
          .in("id", [...ctx.selectedAttachmentIds])
          .eq("purpose", "expense_memory")
          .eq("state", "ready")
          .is("expense_id", null)
          .is("deleted_at", null);

        return {
          ok: true,
          data: { images: rows ?? [] },
          request_id: requestId,
        };
      }

      case "attach_image_to_draft": {
        const attId = String(args.attachment_id);
        if (!ctx.selectedAttachmentIds.includes(attId)) {
          throw new Error("ATTACHMENT_NOT_SELECTED_FOR_CONVERSATION");
        }
        const supabase = createUserSupabaseClient(ctx.accessToken);
        const { data: att } = await supabase
          .from("attachments")
          .select("id")
          .eq("space_id", ctx.spaceId)
          .eq("id", attId)
          .eq("purpose", "expense_memory")
          .eq("state", "ready")
          .is("expense_id", null)
          .is("deleted_at", null)
          .maybeSingle();

        if (!att) throw new Error("INVALID_ATTACHMENT");

        const up = await pool.query(
          `UPDATE private.ai_drafts
             SET attachment_id = $4, version = version + 1, updated_at = now()
           WHERE id = $1 AND space_id = $2 AND actor_user_id = $3 AND version = $5 AND status = 'pending'
           RETURNING id, version`,
          [
            String(args.draft_id),
            ctx.spaceId,
            ctx.userId,
            attId,
            Number(args.expected_version),
          ]
        );
        if (up.rowCount !== 1) throw new Error("VERSION_CONFLICT");
        return {
          ok: true,
          data: { draft_id: up.rows[0].id, attachment_id: attId },
          request_id: requestId,
        };
      }

      default:
        throw new Error("UNKNOWN_TOOL");
    }
  } catch (err) {
    const code =
      err instanceof Error
        ? err.message.split(":")[0]?.trim() || "TOOL_EXECUTION_ERROR"
        : "TOOL_EXECUTION_ERROR";
    return {
      ok: false,
      error: {
        code: /^[A-Z][A-Z0-9_]{0,63}$/.test(code) ? code : "TOOL_EXECUTION_ERROR",
        safe_message: err instanceof ToolArgumentsError ? `Đối số sai schema; sửa và gọi lại: ${JSON.stringify(err.issues)}` : "Không thể thực thi yêu cầu công cụ trong ngữ cảnh hiện tại.",
        retryable: err instanceof ToolArgumentsError,
      },
      request_id: requestId,
    };
  }
}
