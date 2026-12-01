import "server-only";
import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { constantTimeEqualStrings } from "@/server/security/crypto";
import { getServerEnv } from "@/server/env";

export class AppError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly fieldErrors?: Record<string, string>;
  public readonly retryAfterSeconds?: number;
  public readonly extra?: Record<string, unknown>;

  constructor(params: {
    code: string;
    message: string;
    status: number;
    fieldErrors?: Record<string, string>;
    retryAfterSeconds?: number;
    extra?: Record<string, unknown>;
  }) {
    super(params.message);
    this.code = params.code;
    this.status = params.status;
    this.fieldErrors = params.fieldErrors;
    this.retryAfterSeconds = params.retryAfterSeconds;
    this.extra = params.extra;
  }
}

export function createRequestId(): string {
  return crypto.randomUUID();
}

export function jsonSuccess<T>(
  data: T,
  options?: {
    status?: number;
    requestId?: string;
    headers?: Record<string, string>;
  }
): NextResponse {
  const requestId = options?.requestId ?? createRequestId();
  return NextResponse.json(
    { data, request_id: requestId },
    {
      status: options?.status ?? 200,
      headers: {
        "Cache-Control": "private, no-store",
        ...options?.headers,
      },
    }
  );
}

const KNOWN_ERROR_MAP: Record<string, { status: number; message: string }> = {
  UNAUTHORIZED: {
    status: 401,
    message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.",
  },
  MFA_CHALLENGE_REQUIRED: {
    status: 403,
    message: "Tài khoản yêu cầu xác thực hai lớp (TOTP) trước khi tiếp tục.",
  },
  REAUTH_REQUIRED: {
    status: 403,
    message:
      "Thao tác nhạy cảm yêu cầu xác thực lại với Google trong vòng 5 phút gần nhất.",
  },
  FORBIDDEN: {
    status: 403,
    message: "Bạn không có quyền thực hiện thao tác này trong space hiện tại.",
  },
  CSRF_INVALID: {
    status: 403,
    message: "Mã bảo vệ phiên (CSRF/Origin) không hợp lệ. Vui lòng tải lại trang.",
  },
  SPACE_ARCHIVED_READ_ONLY: {
    status: 403,
    message: "Space đang ở chế độ lưu trữ (chỉ đọc). Chủ sở hữu cần mở lại trước khi chỉnh sửa.",
  },
  NOT_FOUND: {
    status: 404,
    message: "Không tìm thấy dữ liệu hoặc bạn không có quyền truy cập.",
  },
  PROVIDER_NOT_ENABLED: {
    status: 404,
    message: "Phương thức xác thực này không được bật trong phiên bản hiện tại.",
  },
  SPACE_QUOTA_EXCEEDED: {
    status: 409,
    message:
      "Bạn đã sở hữu tối đa 10 space chưa xóa (tính cả space lưu trữ). Hãy xóa mềm hoặc chuyển quyền trước.",
  },
  VERSION_CONFLICT: {
    status: 409,
    message:
      "Dữ liệu vừa được cập nhật bởi phiên khác. Vui lòng xem bản mới nhất trước khi lưu lại.",
  },
  IDEMPOTENCY_PAYLOAD_MISMATCH: {
    status: 409,
    message: "Khóa chống gửi trùng (Idempotency-Key) đã được dùng cho nội dung khác.",
  },
  ALREADY_SPACE_MEMBER: {
    status: 409,
    message: "Bạn đã là thành viên của space này.",
  },
  SPACE_MEMBER_CAPACITY_REACHED: {
    status: 409,
    message: "Space đã đạt giới hạn 20 thành viên và lời mời đang chờ.",
  },
  HOME_CURRENCY_FROZEN: {
    status: 409,
    message: "Tiền tệ gốc (Home currency) đã cố định sau khoản chi đầu tiên.",
  },
  MEDIA_FILE_TOO_LARGE: {
    status: 413,
    message: "Ảnh tải lên vượt giới hạn 3 MiB sau nén. Vui lòng chọn ảnh nhỏ hơn.",
  },
  PAYLOAD_TOO_LARGE: {
    status: 413,
    message: "Dữ liệu gửi lên vượt quá giới hạn kích thước cho phép.",
  },
  FX_INPUT_CONFLICT: {
    status: 422,
    message: "Nguồn quy đổi tỉ giá không hợp lệ hoặc bị xung đột.",
  },
  FX_QUOTE_REQUIRED: {
    status: 422,
    message: "Cần lấy tỉ giá tham khảo hoặc nhập tỉ giá / số tiền thực trả.",
  },
  FX_QUOTE_EXPIRED: {
    status: 422,
    message: "Tỉ giá xem trước đã hết hạn sau 15 phút. Vui lòng cập nhật lại tỉ giá.",
  },
  FX_STALE_CONFIRMATION_REQUIRED: {
    status: 422,
    message: "Tỉ giá tham khảo cách ngày chi quá 72 giờ. Vui lòng xác nhận dùng tỉ giá cũ hoặc nhập tay.",
  },
  FX_MANUAL_REQUIRED: {
    status: 422,
    message: "Không có dữ liệu tỉ giá đủ mới (quá 7 ngày). Vui lòng nhập tỉ giá hoặc số tiền thực trả.",
  },
  STAGE_DATE_MISMATCH_CONFIRMATION_REQUIRED: {
    status: 422,
    message:
      "Giai đoạn khoản chi nằm ngoài khoảng ngày dự kiến của lịch trình. Vui lòng xác nhận để tiếp tục lưu.",
  },
  FUTURE_EXPENSE_DATE: {
    status: 422,
    message: "Ngày thanh toán thực tế không được nằm ở tương lai theo múi giờ chuyến đi.",
  },
  PAYER_INPUT_CONFLICT: {
    status: 422,
    message: "Thông tin người chi không hợp lệ.",
  },
  PAYER_INVALID_MEMBER: {
    status: 422,
    message: "Thành viên được chọn làm người chi không thuộc space hiện tại.",
  },
  NOTE_TOO_LONG: {
    status: 422,
    message: "Ghi chú không được vượt quá 2.000 ký tự.",
  },
  MEDIA_UNSUPPORTED_FORMAT: {
    status: 422,
    message: "Định dạng ảnh không hợp lệ. Chỉ chấp nhận JPEG, PNG hoặc WebP.",
  },
  INVITATION_INVALID: {
    status: 422,
    message: "Liên kết mời không hợp lệ, đã được sử dụng hoặc đã hết hạn.",
  },
  AI_ENDPOINT_NOT_ALLOWED: {
    status: 422,
    message: "Địa chỉ AI provider không nằm trong danh sách endpoint được phê duyệt.",
  },
  AI_FREE_COOLDOWN: {
    status: 429,
    message: "Bạn vừa gửi yêu cầu AI miễn phí. Vui lòng chờ đủ 5 giây giữa các lượt.",
  },
  RATE_LIMITED: {
    status: 429,
    message: "Quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau ít giây.",
  },
};

export function jsonError(
  err: unknown,
  requestId = createRequestId()
): NextResponse {
  if (err instanceof AppError) {
    const headers: Record<string, string> = {
      "Cache-Control": "private, no-store",
    };
    if (err.retryAfterSeconds !== undefined) {
      headers["Retry-After"] = String(Math.max(1, Math.ceil(err.retryAfterSeconds)));
    }
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.fieldErrors ? { field_errors: err.fieldErrors } : {}),
          ...(err.retryAfterSeconds !== undefined
            ? { retry_after: err.retryAfterSeconds }
            : {}),
          ...err.extra,
        },
        request_id: requestId,
      },
      { status: err.status, headers }
    );
  }

  const rawMsg = err instanceof Error ? err.message : String(err);
  for (const [knownCode, def] of Object.entries(KNOWN_ERROR_MAP)) {
    if (rawMsg.includes(knownCode)) {
      return NextResponse.json(
        {
          error: {
            code: knownCode,
            message: def.message,
          },
          request_id: requestId,
        },
        {
          status: def.status,
          headers: { "Cache-Control": "private, no-store" },
        }
      );
    }
  }

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "Đã xảy ra lỗi xử lý trên máy chủ. Vui lòng thử lại.",
      },
      request_id: requestId,
    },
    {
      status: 500,
      headers: { "Cache-Control": "private, no-store" },
    }
  );
}

export function verifyExactOrigin(request: NextRequest): void {
  const env = getServerEnv();
  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    throw new AppError({
      code: "CSRF_INVALID",
      message: "Thiếu Origin header cho yêu cầu thay đổi dữ liệu.",
      status: 403,
    });
  }
  let reqOrigin: string;
  try {
    reqOrigin = new URL(originHeader).origin;
  } catch {
    throw new AppError({
      code: "CSRF_INVALID",
      message: "Origin không hợp lệ.",
      status: 403,
    });
  }

  // In local development, allow matching exact host header when running http://localhost:3000 vs https://localhost:3000
  const allowedOrigins = new Set([env.appOrigin]);
  if (env.appEnv === "development" || env.appEnv === "test") {
    const host = request.headers.get("host");
    if (host && (host.startsWith("localhost:") || host.startsWith("127.0.0.1:"))) {
      allowedOrigins.add(`http://${host}`);
      allowedOrigins.add(`https://${host}`);
    }
  }

  if (!allowedOrigins.has(reqOrigin)) {
    throw new AppError({
      code: "CSRF_INVALID",
      message: "Origin không khớp cấu hình ứng dụng.",
      status: 403,
    });
  }
}

export function verifyCsrfHeader(
  request: NextRequest,
  expectedCsrfHash: string,
  hashFn: (token: string) => string
): void {
  verifyExactOrigin(request);
  const csrfToken = request.headers.get("x-csrf-token")?.trim();
  if (!csrfToken) {
    throw new AppError({
      code: "CSRF_INVALID",
      message: "Thiếu mã bảo vệ phiên X-CSRF-Token.",
      status: 403,
    });
  }
  const actualHash = hashFn(csrfToken);
  if (!constantTimeEqualStrings(actualHash, expectedCsrfHash)) {
    throw new AppError({
      code: "CSRF_INVALID",
      message: "Mã X-CSRF-Token không khớp phiên hiện tại.",
      status: 403,
    });
  }
}

export function requireIdempotencyKey(request: NextRequest): string {
  const key = request.headers.get("idempotency-key")?.trim();
  if (!key || key.length < 8 || key.length > 128) {
    throw new AppError({
      code: "IDEMPOTENCY_KEY_REQUIRED",
      message: "Thiếu hoặc sai định dạng header Idempotency-Key.",
      status: 400,
    });
  }
  return key;
}

export async function readBoundedJsonBody<T = unknown>(
  request: NextRequest,
  maxBytes = 65_536
): Promise<{ parsed: T; rawBody: string }> {
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > maxBytes) {
    throw new AppError({
      code: "PAYLOAD_TOO_LARGE",
      message: "Kích thước nội dung vượt quá giới hạn cho phép.",
      status: 413,
    });
  }
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxBytes) {
          await reader.cancel();
          throw new AppError({ code: "PAYLOAD_TOO_LARGE", message: "Kích thước nội dung vượt quá giới hạn cho phép.", status: 413 });
        }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
  }
  const text = Buffer.concat(chunks).toString("utf8");
  try {
    return { parsed: JSON.parse(text) as T, rawBody: text };
  } catch {
    throw new AppError({
      code: "INVALID_JSON",
      message: "Dữ liệu JSON không hợp lệ.",
      status: 400,
    });
  }
}
