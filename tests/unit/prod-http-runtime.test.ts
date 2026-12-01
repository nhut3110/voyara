import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";

const PORT = 3499;
const BASE = `http://127.0.0.1:${PORT}`;

describe("Production Next.js HTTP Runtime, Security Headers, Brand Assets & Dev Gallery 404", () => {
  let serverProc: ChildProcess | null = null;

  beforeAll(async () => {
    serverProc = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "127.0.0.1"],
      {
        cwd: process.cwd(),
        env: { ...process.env, NODE_ENV: "production" },
        stdio: "pipe",
      }
    );

    // Wait until server responds on /
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      try {
        const r = await fetch(`${BASE}/`);
        if (r.status > 0) break;
      } catch {
        await new Promise((res) => setTimeout(res, 200));
      }
    }
  }, 20_000);

  afterAll(() => {
    if (serverProc && !serverProc.killed) {
      serverProc.kill("SIGTERM");
    }
  });

  it("DS-02: returns HTTP 404 for /dev/design-system in production runtime", async () => {
    const res = await fetch(`${BASE}/dev/design-system`, { redirect: "manual" });
    expect(res.status).toBe(404);
  });

  it("renders public landing page with Vietnamese lang, exact 1376x768 OG metadata, and strict CSP/security headers", async () => {
    const res = await fetch(`${BASE}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toContain(
      "frame-ancestors 'none'"
    );
    const csp = res.headers.get("content-security-policy")!;
    expect(csp.split(";").find(part => part.trim().startsWith("script-src"))).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
    const nonce = csp.match(/'nonce-([^']+)'/)?.[1];
    expect(nonce).toBeTruthy();

    const html = await res.text();
    expect(html).toContain(`nonce="${nonce}"`);
    // Theme initialization is an inline provider script too, not a Next.js
    // framework script. It must receive the request nonce under strict CSP.
    for (const script of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (!script[1]?.includes("src=") && script[2]?.trim()) {
        expect(script[1]).toContain(`nonce="${nonce}"`);
      }
    }
    expect(html).toContain('lang="vi"');
    expect(html).toContain("Voyara — Quản lý chi tiêu du lịch");
    expect(html).toContain("/og/voyara-og.png");
    expect(html).toContain("1376");
    expect(html).toContain("768");
  });

  it("serves canonical brand logo SVG and untouched master OG PNG byte-for-byte", async () => {
    const [logoRes, ogRes] = await Promise.all([
      fetch(`${BASE}/brand/voyara-logo.svg`),
      fetch(`${BASE}/og/voyara-og.png`),
    ]);

    expect(logoRes.status).toBe(200);
    expect(logoRes.headers.get("content-type")).toContain("image/svg+xml");

    expect(ogRes.status).toBe(200);
    expect(ogRes.headers.get("content-type")).toContain("image/png");
    const ogBuf = Buffer.from(await ogRes.arrayBuffer());
    const sha = crypto.createHash("sha256").update(ogBuf).digest("hex");
    expect(sha).toBe(
      "61283ee0c819be85121820740fc05a57a852c792f6d5f501648c78a054dead61"
    );
  });

  it("enforces Referrer-Policy: no-referrer and noindex on /invites/accept", async () => {
    const res = await fetch(`${BASE}/invites/accept`);
    expect(res.status).toBe(200);
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    const html = await res.text();
    expect(html).toContain("noindex");
  });

  it("redirects unauthenticated private space requests to /sign-in without leaking tenant data", async () => {
    const res = await fetch(
      `${BASE}/s/00000000-0000-4000-8000-000000000001/overview`,
      { redirect: "manual" }
    );
    expect([307, 308]).toContain(res.status);
    expect(res.headers.get("location")).toContain("/sign-in?next=");
  });

  it("rejects unauthenticated cached space data requests without exposing contents", async () => {
    const res = await fetch(`${BASE}/api/v1/spaces/00000000-0000-4000-8000-000000000001/page-data?section=overview`);
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const text = await res.text();
    expect(text).not.toContain("recentExpenses");
  });

  it("rejects non-enabled OAuth providers with HTTP 404 PROVIDER_NOT_ENABLED", async () => {
    const csrfRes = await fetch(`${BASE}/api/v1/auth/csrf`);
    const csrfCookie = csrfRes.headers.get("set-cookie") ?? "";
    const csrfJson = (await csrfRes.json()) as { data: { csrf_token: string } };

    const res = await fetch(`${BASE}/api/v1/auth/providers/github/start`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: BASE,
        "X-CSRF-Token": csrfJson.data.csrf_token,
        Cookie: csrfCookie.split(";")[0] ?? "",
      },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("PROVIDER_NOT_ENABLED");
  });
});
