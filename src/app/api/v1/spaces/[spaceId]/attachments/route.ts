import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { uploadAndProcessSpaceAttachment } from "@/server/media/service";
import { SERVER_UPLOAD_MAX_BYTES } from "@/server/media/processor";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId } = await context.params;

    const contentLength = Number(request.headers.get("content-length") || "0");
    if (contentLength > SERVER_UPLOAD_MAX_BYTES + 131_072) {
      throw new AppError({
        code: "MEDIA_FILE_TOO_LARGE",
        message: "Yêu cầu tải ảnh vượt quá giới hạn 3 MiB.",
        status: 413,
      });
    }

    const formData = await request.formData();
    const fileEntry = formData.get("file");
    const purposeRaw = String(formData.get("purpose") || "expense_memory");

    if (!(fileEntry instanceof File)) {
      throw new AppError({
        code: "MEDIA_EMPTY_FILE",
        message: "Chưa chọn tệp ảnh để tải lên.",
        status: 400,
      });
    }
    if (purposeRaw !== "expense_memory" && purposeRaw !== "space_cover") {
      throw new AppError({
        code: "VALIDATION_ERROR",
        message: "Mục đích ảnh không hợp lệ.",
        status: 422,
      });
    }

    const arrayBuf = await fileEntry.arrayBuffer();
    const attachment = await uploadAndProcessSpaceAttachment({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      purpose: purposeRaw,
      rawBytes: Buffer.from(arrayBuf),
      declaredMime: fileEntry.type,
    });

    return jsonSuccess({ attachment }, { status: 201, requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
