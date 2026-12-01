// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PinConfirmationProvider } from "@/components/providers/pin-confirmation-provider";
import { apiFetch } from "@/lib/api-client";

beforeEach(() => { document.cookie = "voyara_csrf=fixture-csrf; path=/"; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("PIN confirmation request UX", () => {
  it("waits for one six-digit confirmation and retries only the protected request", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ error: { code: "PIN_REQUIRED", message: "Nhập mã PIN 6 số để xác nhận." } }, { status: 403 })).mockResolvedValueOnce(Response.json({ data: { saved: true } }));
    vi.stubGlobal("fetch", fetcher);
    render(<PinConfirmationProvider />);
    const operation = apiFetch("/api/v1/spaces/a/ai/settings", { method: "PUT", body: { mode: "disabled" }, idempotencyKey: "one-operation" });
    const input = await screen.findByLabelText("PIN 6 số");
    expect(screen.getByRole("button", { name: /^Xác nhận$/ })).toBeDisabled();
    fireEvent.change(input, { target: { value: "012345" } });
    fireEvent.click(screen.getByRole("button", { name: /^Xác nhận$/ }));
    await expect(operation).resolves.toEqual({ saved: true });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1]?.[1].headers).toMatchObject({ "X-Voyara-PIN": "012345", "X-CSRF-Token": "fixture-csrf", "Idempotency-Key": "one-operation" });
    expect(fetcher.mock.calls[1]?.[1].body).toBe(fetcher.mock.calls[0]?.[1].body);
    await waitFor(() => expect(screen.queryByLabelText("PIN 6 số")).not.toBeInTheDocument());
  });
  it("cancels without making a second request", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ error: { code: "PIN_REQUIRED", message: "Nhập mã PIN 6 số để xác nhận." } }, { status: 403 }));
    vi.stubGlobal("fetch", fetcher);
    render(<PinConfirmationProvider />);
    const operation = apiFetch("/api/v1/account", { method: "DELETE" }).catch((error: unknown) => error);
    fireEvent.click(await screen.findByRole("button", { name: "Hủy" }));
    await expect(operation).resolves.toMatchObject({ code: "CONFIRMATION_CANCELLED" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("does not replay a request after an unknown server/network failure", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ error: { code: "INTERNAL_ERROR", message: "Thử lại sau" } }, { status: 500 }));
    vi.stubGlobal("fetch", fetcher);
    render(<PinConfirmationProvider />);
    await expect(apiFetch("/api/v1/account", { method: "DELETE" })).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
