// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import * as React from "react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AppI18nProvider } from "@/i18n/client";
import enMessages from "@/i18n/messages/en.json";
import viMessages from "@/i18n/messages/vi.json";
import { ExpenseForm } from "@/features/expenses/components/expense-form";
import { TripsHeader } from "@/components/shared/trips-header";
import { AssistantClient } from "@/app/s/[spaceId]/assistant/assistant-client";

const apiFetchMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => "/s/space-1/overview",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({
    theme: "dark",
    resolvedTheme: "dark",
    setTheme: vi.fn(),
  }),
}));

vi.mock("@/lib/api-client", () => ({
  apiFetch: (...args: unknown[]) => apiFetchMock(...args),
  ensureCsrfToken: vi.fn(async () => "csrf-token"),
  createClientIdempotencyKey: () => "idem-key-1",
  ClientApiError: class ClientApiError extends Error {
    code = "ERROR";
  },
}));

const VIETNAMESE_DIACRITIC_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/;

describe("Reviewer QA Priorities: EN Purity, Empty MoneyInput UX, Compact Header & Copilot Retry", () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
  });

  it("renders ExpenseForm in English with zero Vietnamese text and zero premature empty-amount errors", async () => {
    apiFetchMock.mockResolvedValue({
      rate_decimal: "3550",
      provider: "frankfurter",
      rate_date: "2026-11-30",
      fetched_at: "2026-11-30T10:00:00.000Z",
      stale: false,
    });

    const { container } = render(
      <AppI18nProvider locale="en" messages={enMessages}>
        <ExpenseForm
          space={{
            id: "space-1",
            name: "Tokyo Autumn",
            start_date: "2026-11-28",
            end_date: "2026-12-05",
            timezone: "Asia/Tokyo",
            home_currency_code: "USD",
            home_currency_scale: 2,
            default_currency_code: "JPY",
            trip_currencies: ["JPY", "USD"],
            members: [
              {
                user_id: "user-1",
                display_name: "Alex",
              },
            ],
          }}
          actorUserId="user-1"
          todayInSpaceTimezone="2026-11-30"
        />
      </AppI18nProvider>
    );

    // Wait for FX quote preview to settle
    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalled();
    });

    // Priority 1: Zero Vietnamese diacritics anywhere in English mode
    expect(container.textContent ?? "").not.toMatch(VIETNAMESE_DIACRITIC_RE);

    // Priority 2: No red error alert on initial open OR on focus/blur of empty amount input
    expect(screen.queryByRole("alert")).toBeNull();
    const amountInput = screen.getByLabelText(/Amount/i);
    fireEvent.focus(amountInput);
    fireEvent.blur(amountInput);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the mobile navbar branded and reserves the trip title for overview", () => {
    const { container } = render(
      <AppI18nProvider locale="en" messages={enMessages}>
        <TripsHeader displayName="Voyara User" />
      </AppI18nProvider>
    );

    expect(screen.queryByText("Kiểm thử hành trình mùa thu Nhật Bản")).toBeNull();
    expect(screen.getByText("Voyara")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Account menu/i })).toBeInTheDocument();

    // The English navbar contains no mixed Vietnamese.
    const strippedText = (container.textContent ?? "").replace(
      "Kiểm thử hành trình mùa thu Nhật Bản",
      ""
    );
    expect(strippedText).not.toMatch(VIETNAMESE_DIACRITIC_RE);
  });

  it("renders inline Retry and Edit actions for incomplete Copilot replies while preserving user prompt", async () => {
    apiFetchMock.mockResolvedValue({
      messages: [
        {
          id: "m-user-1",
          role: "user",
          safe_text: "Morning coffee 38 CNY, rate 3550",
          draft_ids: [],
          model_id: null,
          created_at: "2026-12-01T02:00:00.000Z",
        },
        {
          id: "m-ai-1",
          role: "assistant",
          safe_text: "Mình chưa nhận được câu trả lời hoàn chỉnh. Bạn thử lại nhé.",
          draft_ids: [],
          model_id: "gpt-4o-mini",
          created_at: "2026-12-01T02:00:05.000Z",
        },
      ],
      drafts: [],
    });

    const { container, unmount } = render(
      <AppI18nProvider locale="en" messages={enMessages}>
        <QueryClientProvider client={new QueryClient()}>
        <AssistantClient userId="fixture-user"
          spaceId="space-1"
          homeCurrencyCode="USD"
          role="owner"
          initialStatus={{
            mode: "inherit",
            available: true,
            unavailable_reason: null,
            source: "platform_default",
            consent_tokens: [],
            model_id: "gpt-4o-mini",
            user_has_consent: true,
          }}
          initialConversations={[
            {
              id: "conv-1",
              title: "Morning coffee",
              created_at: "2026-12-01T02:00:00.000Z",
            },
          ]}
        />
        </QueryClientProvider>
      </AppI18nProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Retry request/i })
      ).toBeInTheDocument();
    });

    // Preserves user message visibly and translates fallback cleanly in EN
    expect(
      screen.getByText("Morning coffee 38 CNY, rate 3550")
    ).toBeInTheDocument();
    expect(
      screen.getByText(/I didn’t receive a complete response/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Edit in composer/i })
    ).toBeInTheDocument();
    expect(container.textContent ?? "").not.toMatch(VIETNAMESE_DIACRITIC_RE);

    unmount();

    // Also verify Vietnamese mode renders Vietnamese inline retry
    render(
      <AppI18nProvider locale="vi" messages={viMessages}>
        <QueryClientProvider client={new QueryClient()}>
        <AssistantClient userId="fixture-user"
          spaceId="space-1"
          homeCurrencyCode="VND"
          role="owner"
          initialStatus={{
            mode: "inherit",
            available: true,
            unavailable_reason: null,
            source: "platform_default",
            consent_tokens: [],
            model_id: "gpt-4o-mini",
            user_has_consent: true,
          }}
          initialConversations={[
            {
              id: "conv-1",
              title: "Cà phê sáng",
              created_at: "2026-12-01T02:00:00.000Z",
            },
          ]}
        />
        </QueryClientProvider>
      </AppI18nProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Thử lại ngay/i })
      ).toBeInTheDocument();
    });
  });
});
