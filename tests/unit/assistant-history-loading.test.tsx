// @vitest-environment jsdom
import * as React from "react";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const m = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api-client")>()),
  apiFetch: m.api,
}));
import { AssistantClient } from "@/app/s/[spaceId]/assistant/assistant-client";
import {
  aiConversationOptions,
  type AiConversationBundle,
} from "@/lib/ai-conversation-query";
const status = {
  mode: "inherit" as const,
  available: true,
  unavailable_reason: null,
  source: "platform_default" as const,
  consent_tokens: [],
  model_id: "fixture",
  user_has_consent: true,
};
const conversations = [
  { id: "a", title: "Hội thoại A", created_at: "2026-12-03T00:00:00Z" },
  { id: "b", title: "Hội thoại B", created_at: "2026-12-02T00:00:00Z" },
];
function bundle(text: string): AiConversationBundle {
  return {
    messages: [
      {
        id: text,
        role: "assistant",
        safe_text: text,
        draft_ids: [],
        model_id: "fixture",
        created_at: "2026-12-03T00:00:00Z",
      },
    ],
    drafts: [],
  };
}
const clients: QueryClient[] = [];
function mount(
  extra: Partial<React.ComponentProps<typeof AssistantClient>> = {},
  existing?: QueryClient,
) {
  const client =
    existing ??
    new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return {
    ...render(
      <QueryClientProvider client={client}>
        <AssistantClient
          userId="user"
          spaceId="space"
          homeCurrencyCode="VND"
          role="owner"
          initialStatus={status}
          initialConversations={conversations}
          {...extra}
        />
      </QueryClientProvider>,
    ),
    client,
  };
}
beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  for (const c of clients) c.clear();
  clients.length = 0;
});
describe("Assistant restoration without empty-state flash", () => {
  it("resizes the chat and composer to the mobile keyboard's visual viewport", () => {
    const previous=Object.getOwnPropertyDescriptor(window,"visualViewport");
    const viewport=Object.assign(new EventTarget(),{height:350,scale:1});
    Object.defineProperty(window,"visualViewport",{configurable:true,value:viewport});
    try{
      mount({initialConversations:[]});
      const field=screen.getByRole("textbox",{name:"Nhập nội dung cho trợ lý chi tiêu"});
      expect(field.closest("[data-assistant-shell]")).toHaveStyle({"--assistant-screen-height":"350px"});
      expect(field).toHaveStyle({maxHeight:"70px"});
      act(()=>{viewport.height=844;viewport.dispatchEvent(new Event("resize"));});
      expect(field).toHaveStyle({maxHeight:"160px"});
    }finally{Object.defineProperty(window,"visualViewport",previous??{configurable:true,value:undefined});}
  });

  it("shows a conversation skeleton, never the welcome screen, while initial history is pending", async () => {
    let resolve!: (v: AiConversationBundle) => void;
    m.api.mockReturnValue(
      new Promise<AiConversationBundle>((r) => {
        resolve = r;
      }),
    );
    mount();
    expect(
      screen.getByRole("status", { name: /Đang tải hội thoại/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Hôm nay bạn chi gì?")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gửi tin nhắn" })).toBeDisabled();
    await act(async () => resolve(bundle("Nội dung đã khôi phục")));
    expect(
      await screen.findByText("Nội dung đã khôi phục"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Hôm nay bạn chi gì?")).not.toBeInTheDocument();
    expect(m.api).toHaveBeenCalledTimes(1);
  });
  it("paints server-prefetched messages immediately and does not fetch the same conversation again", async () => {
    mount({
      initialConversation: {
        id: "a",
        data: bundle("Tin nhắn có sẵn"),
        loadedAt: Date.now(),
      },
    });
    expect(screen.getByText("Tin nhắn có sẵn")).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: /Đang tải hội thoại/ }),
    ).not.toBeInTheDocument();
    await act(async () => {});
    expect(m.api).not.toHaveBeenCalled();
  });
  it("restores selected cached conversation on a warm return without showing the wrong chat or fetching again", async () => {
    const client = new QueryClient();
    client.setQueryData(
      aiConversationOptions("user", "space", "b").queryKey,
      bundle("Đang xem hội thoại B"),
    );
    client.setQueryData(["ai-conversation-selection", "user", "space"], {
      id: "b",
    });
    const first = mount({}, client);
    expect(screen.getByText("Đang xem hội thoại B")).toBeInTheDocument();
    await act(async () => {});
    first.unmount();
    mount({}, client);
    expect(screen.getByText("Đang xem hội thoại B")).toBeInTheDocument();
    expect(m.api).not.toHaveBeenCalled();
  });
  it("isolates cached financial messages by account and keeps errors out of the empty state", async () => {
    const client = new QueryClient();
    client.setQueryData(
      aiConversationOptions("different-user", "space", "a").queryKey,
      bundle("Dữ liệu của người khác"),
    );
    m.api.mockRejectedValue(
      new (await import("@/lib/api-client")).ClientApiError({
        code: "FORBIDDEN",
        message: "denied",
        status: 403,
      }),
    );
    mount({}, client);
    expect(
      screen.queryByText("Dữ liệu của người khác"),
    ).not.toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Chưa tải được hội thoại",
    );
    expect(screen.queryByText("Hôm nay bạn chi gì?")).not.toBeInTheDocument();
  });
  it("does not let a slow response from a previous conversation replace the selected conversation", async () => {
    let resolve!: (v: AiConversationBundle) => void;
    m.api.mockImplementation((path: string) =>
      path.endsWith("/a")
        ? new Promise<AiConversationBundle>((r) => {
            resolve = r;
          })
        : Promise.resolve(bundle("Nội dung B")),
    );
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Lịch sử hội thoại" }));
    fireEvent.click(await screen.findByRole("button", { name: /Hội thoại B/ }));
    await screen.findByText("Nội dung B");
    await act(async () => resolve(bundle("Nội dung A đến trễ")));
    await waitFor(() =>
      expect(screen.queryByText("Nội dung A đến trễ")).not.toBeInTheDocument(),
    );
  });
});
