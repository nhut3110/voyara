// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import * as React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SignInCardClient } from "@/app/sign-in/sign-in-client";
import { MoneyInput } from "@/components/shared/money-input";
import {
  FxConversionFields,
  type FxConversionState,
} from "@/components/shared/fx-conversion-fields";
import { InviteAcceptClient } from "@/app/invites/accept/invite-accept-client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => "/",
}));

describe("UI Components, Accessibility & Security Flows", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders Google-only sign-in card with zero username/password/OTP inputs", () => {
    render(
      <SignInCardClient
        nextPath="/spaces"
        errorCode="oauth_cancelled"
        sessionExpired={true}
      />
    );

    expect(
      screen.getByRole("button", { name: /Tiếp tục với Google/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Phiên đăng nhập đã hết hạn/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Bạn đã hủy đăng nhập Google/i)
    ).toBeInTheDocument();

    // Strictly zero password, email, or username inputs in v1
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(document.querySelector('input[type="email"]')).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("validates MoneyInput on blur, wires aria-invalid/describedby, and formats vi-VN preview", () => {
    function Wrapper() {
      const [val, setVal] = React.useState("");
      return (
        <MoneyInput
          id="test-money"
          label="Số tiền khoản chi"
          currencyCode="CNY"
          required
          value={val}
          onChange={(next) => setVal(next)}
        />
      );
    }

    render(<Wrapper />);
    const input = screen.getByLabelText(/Số tiền khoản chi/i);
    expect(input).toHaveAttribute("inputmode", "decimal");

    // Blur while empty -> required error announced via role="alert" + aria-invalid="true"
    fireEvent.blur(input);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Vui lòng nhập số tiền lớn hơn 0/i
    );

    // Type valid vi-VN decimal "38,50" -> clears error and shows formatted preview
    fireEvent.change(input, { target: { value: "38,50" } });
    expect(input).toHaveAttribute("aria-invalid", "false");
    expect(screen.getByText("38,50 CNY")).toBeInTheDocument();
  });

  it("enforces single-truth FX conversion override and resets cleanly to Frankfurter quote", () => {
    function FxWrapper() {
      const [fx, setFx] = React.useState<FxConversionState>({
        activeSource: "api_quote",
        homePaidRaw: "",
        manualRateRaw: "",
        acceptStale: false,
      });
      return (
        <FxConversionFields
          foreignCurrency="CNY"
          homeCurrency="VND"
          amountForeignMinor="80000"
          quote={{
            quote_id: "q-1",
            mode: "api_quote",
            base_currency: "CNY",
            quote_currency: "VND",
            requested_date: "2026-11-30",
            observed_date: "2026-11-28",
            rate: "3550",
            provider: "Frankfurter",
          }}
          quoteLoading={false}
          quoteError={null}
          onRetryQuote={() => undefined}
          state={fx}
          onStateChange={setFx}
        />
      );
    }

    render(<FxWrapper />);
    expect(
      screen.getByText(/Tham khảo · Frankfurter · dữ liệu 2026-11-28/i)
    ).toBeInTheDocument();

    // Enter manual rate -> switches source to manual_rate and reveals reset button
    const rateInput = screen.getByLabelText(/Tỉ giá · 1 CNY = … VND/i);
    fireEvent.change(rateInput, { target: { value: "3800" } });
    expect(screen.getByText(/Tỉ giá nhập tay/i)).toBeInTheDocument();

    // Enter home_paid -> clears manualRateRaw and switches source to home_paid
    const homeInput = screen.getByLabelText(/Đã trả bằng VND/i);
    fireEvent.change(homeInput, { target: { value: "3.040.000" } });
    expect(screen.getByText(/Suy ra từ tiền thực trả/i)).toBeInTheDocument();
    expect(rateInput).toHaveValue("");

    // Reset button restores Frankfurter API quote
    fireEvent.click(
      screen.getByRole("button", { name: /Dùng tỉ giá mặc định/i })
    );
    expect(
      screen.getByText(/Tham khảo · Frankfurter · dữ liệu 2026-11-28/i)
    ).toBeInTheDocument();
  });

  it("scrubs #token fragment immediately from window.location.hash on /invites/accept mount", async () => {
    window.history.replaceState(
      null,
      "",
      "/invites/accept#token=super_secret_invite_token_987654321"
    );
    expect(window.location.hash).toContain("super_secret_invite_token");

    render(<InviteAcceptClient isAuthenticated={false} />);

    await waitFor(() => {
      expect(window.location.hash).toBe("");
    });

    const btn = await screen.findByRole("button", {
      name: /Tiếp tục với Google/i,
    });
    expect(btn).toBeEnabled();
  });

  it("retains the invite token through StrictMode effect replay before authenticated inspection", async () => {
    document.cookie = "voyara_csrf=strict-mode-csrf; path=/";
    window.history.replaceState(null, "", "/invites/accept#token=strict_mode_invite_token_123456789");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ data: { preview: { space_id: "test-space", space_name: "StrictMode trip", role: "viewer", expires_at: "2026-12-07T00:00:00Z" } } }), { status: 200, headers: { "Content-Type": "application/json" } }));
    render(<React.StrictMode><InviteAcceptClient isAuthenticated /></React.StrictMode>);
    await screen.findByText("StrictMode trip");
    expect(window.location.hash).toBe("");
    const inspected = fetchSpy.mock.calls.filter(([url]) => String(url).includes("invitations/inspect"));
    expect(inspected.length).toBeGreaterThan(0);
    for (const [, options] of inspected) expect(JSON.parse(String(options?.body))).toEqual({ token: "strict_mode_invite_token_123456789" });
  });
});
