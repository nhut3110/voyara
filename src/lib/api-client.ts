export class ClientApiError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly fieldErrors?: Record<string, string>;
  public readonly retryAfter?: number;

  constructor(params: {
    code: string;
    message: string;
    status: number;
    fieldErrors?: Record<string, string>;
    retryAfter?: number;
  }) {
    super(params.message);
    this.code = params.code;
    this.status = params.status;
    this.fieldErrors = params.fieldErrors;
    this.retryAfter = params.retryAfter;
  }
}

function readCookieValue(name: string): string | null {
  if (typeof document === "undefined") return null;
  const parts = document.cookie.split(";").map((c) => c.trim());
  for (const part of parts) {
    if (part.startsWith(`${name}=`)) {
      return decodeURIComponent(part.slice(name.length + 1));
    }
  }
  return null;
}

let cachedPreAuthCsrf: string | null = null;

export async function ensureCsrfToken(): Promise<string> {
  const fromSessionCookie =
    readCookieValue("__Host-voyara_csrf") || readCookieValue("voyara_csrf");
  if (fromSessionCookie) return fromSessionCookie;

  if (cachedPreAuthCsrf) return cachedPreAuthCsrf;

  const res = await fetch("/api/v1/auth/csrf", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });
  const json = (await res.json()) as { data?: { csrf_token?: string } };
  const token = json?.data?.csrf_token || "";
  cachedPreAuthCsrf = token;
  return token;
}

export function createClientIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function apiFetch<T = unknown>(
  path: string,
  options?: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    idempotencyKey?: string;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  }
): Promise<T> {
  const method = options?.method ?? "GET";
  const headers: Record<string, string> = {
    ...(options?.headers ?? {}),
  };

  let requestBody: BodyInit | undefined;
  if (options?.body !== undefined) {
    if (options.body instanceof FormData) {
      requestBody = options.body;
    } else {
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(options.body);
    }
  }

  if (method !== "GET") {
    const csrf = await ensureCsrfToken();
    if (csrf) {
      headers["X-CSRF-Token"] = csrf;
    }
  }

  if (options?.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }

  const res = await fetch(path, {
    method,
    headers,
    body: requestBody,
    credentials: "same-origin",
    cache: "no-store",
    signal: options?.signal,
  });

  const retryAfterHeader = res.headers.get("Retry-After");
  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const errObj = (payload as {
      error?: {
        code?: string;
        message?: string;
        field_errors?: Record<string, string>;
        retry_after?: number;
      };
    })?.error;

    if (method !== "GET" && ["PIN_REQUIRED", "PIN_INVALID", "PIN_SETUP_REQUIRED"].includes(errObj?.code ?? "") && typeof window !== "undefined") {
      const { requestConfirmationPin } = await import("@/lib/pin-prompt");
      const pin = await requestConfirmationPin({
        message: errObj?.message ?? "Nhập mã PIN 6 số để xác nhận.",
        setupRequired: errObj?.code === "PIN_SETUP_REQUIRED",
        signal: options?.signal,
      });
      if (pin && !options?.signal?.aborted) {
        // Only PIN errors raised BEFORE mutation are retried, never network/unknown failures.
        return apiFetch<T>(path, { ...options, headers: { ...options?.headers, "X-Voyara-PIN": pin } });
      }
      throw new ClientApiError({ code: "CONFIRMATION_CANCELLED", message: "Đã hủy thao tác.", status: 403 });
    }

    throw new ClientApiError({
      code: errObj?.code || "HTTP_ERROR",
      message:
        errObj?.message ||
        "Không thể hoàn tất yêu cầu. Vui lòng kiểm tra kết nối và thử lại.",
      status: res.status,
      fieldErrors: errObj?.field_errors,
      retryAfter:
        errObj?.retry_after ??
        (retryAfterHeader ? Number(retryAfterHeader) : undefined),
    });
  }

  if (typeof window !== "undefined" && method !== "GET") {
    const isSignOut = path === "/api/v1/auth/sign-out" || path === "/api/v1/auth/sign-out-all";
    const affectsTrips = path === "/api/v1/spaces" ||
      /^\/api\/v1\/(?:invitations|ownership-transfers)(?:\/|$)/.test(path) ||
      /^\/api\/v1\/spaces\/[^/]+(?:$|\/(?:expenses|archive|unarchive|restore|leave|members|ownership-transfers)(?:\/|$))/.test(path);
    const spaceMatch = path.match(/^\/api\/v1\/spaces\/([^/?]+)(?:\/([^/?]+))?/);
    const cacheChange = spaceMatch && !["realtime", "fx", "attachments", "page-data", "expense-previews"].includes(spaceMatch[2] ?? "");
    if (cacheChange) {
      const spaceId = decodeURIComponent(spaceMatch[1]!);
      const providerRemoved = /\/ai\/providers$/.test(path) && (options?.body as { action?: string } | undefined)?.action === "delete";
      window.dispatchEvent(new CustomEvent("voyara:space-cache-changed", { detail: { spaceId, providerRemoved } }));
      if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel("voyara-cache");
        channel.postMessage({ type: "space-changed", spaceId, providerRemoved });
        channel.close();
      }
    }
    if (isSignOut || affectsTrips) {
      const event = isSignOut ? "session-ended" : "trips-changed";
      window.dispatchEvent(new Event(`voyara:${event}`));
      if (typeof BroadcastChannel !== "undefined") {
        const channel = new BroadcastChannel("voyara-cache");
        channel.postMessage(event);
        channel.close();
      }
    }
  }
  return ((payload as { data: T })?.data ?? payload) as T;
}
