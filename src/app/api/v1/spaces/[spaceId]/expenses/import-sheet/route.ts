import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { issueOwnerGoogleSheetsPickerToken } from "@/server/integrations/google-sheets/service";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";
export const runtime = "nodejs";
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> },
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
      requireRecentReauth: true,
    });
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 2048);
    const result = z
      .object({ spreadsheetId: z.string().regex(/^[a-zA-Z0-9_-]{10,160}$/) })
      .strict()
      .safeParse(parsed);
    if (!result.success)
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Bảng tính không hợp lệ.",
        status: 422,
      });
    const grant = await issueOwnerGoogleSheetsPickerToken({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
    });
    const response = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${result.data.spreadsheetId}/values/A1%3AK27?valueRenderOption=FORMATTED_VALUE`,
      {
        headers: { Authorization: `Bearer ${grant.picker_access_token}` },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!response.ok)
      throw new AppError({
        code: "SHEET_READ_FAILED",
        message:
          "Không đọc được bảng tính. Chọn bảng được cấp quyền và đúng mẫu Voyara.",
        status: 422,
      });
    const reader = response.body?.getReader();
    if (!reader) throw new Error("EMPTY_RESPONSE");
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 262144) {
        await reader.cancel();
        throw new AppError({
          code: "IMPORT_TOO_LARGE",
          message: "Bảng tính quá lớn.",
          status: 413,
        });
      }
      chunks.push(next.value);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
      values?: unknown[][];
    };
    return jsonSuccess({ grid: body.values ?? [] }, { requestId });
  } catch (error) {
    return jsonError(error, requestId);
  }
}
