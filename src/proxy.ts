import { NextRequest, NextResponse } from "next/server";
import { realtimeConnectSources } from "@/lib/realtime-origin";

// Next.js applies this nonce to framework scripts using the request CSP header.
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const development = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com https://apis.google.com`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data: https://lh3.googleusercontent.com https://ssl.gstatic.com",
    "font-src 'self'",
    `connect-src 'self' https://challenges.cloudflare.com https://www.googleapis.com https://content.googleapis.com ${realtimeConnectSources(process.env.SUPABASE_URL).join(" ")}`,
    "frame-src https://challenges.cloudflare.com https://docs.google.com",
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self' https://accounts.google.com",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|brand/|og/|fonts/|favicon.ico).*)"],
};
