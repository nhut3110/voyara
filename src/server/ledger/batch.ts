import "server-only";
import { decodeJwt } from "jose";
import { prepareExpenseCreate } from "@/server/ledger/service";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { withPrivateTransaction } from "@/server/db/private-pg";
import { verifyAccessJwt } from "@/server/auth/identity";
import { resolveScopedFxQuoteForSpace } from "@/server/fx/frankfurter";
import { sha256Hex } from "@/server/security/crypto";
import { AppError } from "@/server/http/api-response";
import {
  decimalMinor,
  validateBatchRow,
  type BatchExpenseRow,
} from "@/lib/expense-import";

export async function createExpenseBatch(params: {
  accessToken: string;
  userId: string;
  spaceId: string;
  idempotencyKey: string;
  rows: BatchExpenseRow[];
}) {
  const identity = await verifyAccessJwt(params.accessToken);
  if (identity.sub !== params.userId)
    throw new AppError({
      code: "UNAUTHORIZED",
      message: "Invalid identity",
      status: 401,
    });
  const space = await getAuthorizedSpaceDetail(params);
  if (space.role === "viewer" || space.status !== "active")
    throw new AppError({
      code: "FORBIDDEN",
      message: "Không thể thêm khoản chi vào chuyến đi này.",
      status: 403,
    });
  const quotes = new Map<
    string,
    Awaited<ReturnType<typeof resolveScopedFxQuoteForSpace>>
  >();
  const prepared: Awaited<ReturnType<typeof prepareExpenseCreate>>[] = [];
  for (const [index, row] of params.rows.entries()) {
    try {
      const amountMinor = validateBatchRow(row, space.home_currency_code);
      const mismatch =
        row.stage === "preparation"
          ? row.date >= space.start_date
          : row.stage === "during_trip"
            ? row.date < space.start_date || row.date > space.end_date
            : row.date <= space.end_date;
      if (mismatch && !row.acknowledge_stage_mismatch)
        throw new Error(
          "Confirm the date/stage mismatch / Xác nhận ngày khác giai đoạn đã chọn.",
        );
      let fxInput: Parameters<
        typeof prepareExpenseCreate
      >[0]["input"]["fx_input"];
      if (row.currency === space.home_currency_code)
        fxInput = { mode: "identity" };
      else if (row.home_paid)
        fxInput = {
          mode: "home_paid",
          home_paid_minor: decimalMinor(
            row.home_paid,
            space.home_currency_code,
          ),
        };
      else if (row.rate)
        fxInput = {
          mode: "manual_rate",
          rate_home_per_foreign: row.rate.replace(",", "."),
        };
      else {
        const key = `${row.currency}:${row.date}`;
        let quote = quotes.get(key);
        if (!quote) {
          quote = await resolveScopedFxQuoteForSpace({
            ...params,
            foreignCurrency: row.currency,
            expenseDate: row.date,
          });
          quotes.set(key, quote);
        }
        if (quote.stale_acceptance_required && !row.accept_stale)
          throw new Error(
            "FX quote is stale; enter a rate or confirm stale FX / Tỷ giá cũ: nhập tỷ giá hoặc xác nhận dùng tỷ giá cũ.",
          );
        fxInput = {
          mode: "api_quote",
          quote_id: quote.quote_id,
          accept_stale: row.accept_stale,
        };
      }
      prepared.push(
        await prepareExpenseCreate({
          ...params,
          space,
          idempotencyKey: `batch:${sha256Hex(params.idempotencyKey)}:${index}`,
          rawPayloadForHash: JSON.stringify(row),
          input: {
            title: row.title,
            category_slug: row.category,
            expense_date: row.date,
            expense_stage: row.stage,
            acknowledge_stage_date_mismatch: row.acknowledge_stage_mismatch,
            foreign_currency: row.currency,
            amount_foreign_minor: amountMinor,
            fx_input: fxInput,
            payer: row.payer_name
              ? { kind: "external", name: row.payer_name, member_user_id: null }
              : row.payer,
            note: row.note || null,
          },
        }),
      );
    } catch (error) {
      throw new AppError({
        code: "BATCH_ROW_INVALID",
        message: `Dòng ${index + 1}: ${error instanceof Error ? error.message : "Không hợp lệ"}`,
        status: 422,
        fieldErrors: {
          [`rows.${index}`]: error instanceof Error ? error.message : "Invalid",
        },
      });
    }
  }
  // The verified JWT drives the same database assurance/RLS/RPC checks as a single create.
  return withPrivateTransaction(async (client) => {
    const claims = decodeJwt(params.accessToken);
    await client.query("SELECT set_config('request.jwt.claims',$1,true)", [
      JSON.stringify(claims),
    ]);
    await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [
      params.userId,
    ]);
    await client.query(
      "SELECT set_config('request.jwt.claim.role','authenticated',true)",
    );
    await client.query("SET LOCAL ROLE authenticated");
    const expenses: unknown[] = [];
    for (const [index, args] of prepared.entries()) {
      try {
        const keys = Object.keys(args);
        const sql = `SELECT public.rpc_create_expense(${keys.map((key, i) => `${key} => $${i + 1}`).join(",")}) AS expense`;
        const result = await client.query(sql, Object.values(args));
        expenses.push(result.rows[0].expense);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Batch failed";
        if (/IDEMPOTENCY/.test(message)) throw error;
        throw new AppError({
          code: "BATCH_ROW_INVALID",
          message: `Dòng ${index + 1}: Không lưu được khoản chi. Chưa lưu dòng nào.`,
          status: 422,
          fieldErrors: {
            [`rows.${index}`]:
              "Không lưu được khoản chi. Kiểm tra ngày, quyền truy cập và tỷ giá.",
          },
        });
      }
    }
    return { expenses, count: expenses.length };
  });
}
