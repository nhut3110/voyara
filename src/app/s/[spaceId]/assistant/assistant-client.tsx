"use client";

import * as React from "react";
import Link from "next/link";
import {
  Sparkles,
  Plus,
  ShieldAlert,
  CheckCheck,
  Loader2,
  Settings,
  History,
  Check,
  ChevronDown,
  Wrench,
  CircleAlert,
  ArrowUp,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AiDraftCard, type AiDraftItem } from "@/components/shared/ai-draft-card";
import {
  apiFetch,
  ensureCsrfToken,
  createClientIdempotencyKey,
} from "@/lib/api-client";
import type { ExpenseStage } from "@/lib/money";

interface AiMessageRow {
  id: string;
  role: "user" | "assistant" | "system_notice";
  safe_text: string;
  draft_ids: string[];
  model_id: string | null;
  created_at: string;
  tool_trace?: ToolStep[];
}

type ToolStep = { name: string; status: "running" | "completed" | "error" };
const TOOL_LABELS: Record<string, string> = { commit_expense: "Lưu thay đổi vào sổ", get_space_context: "Đọc thông tin chuyến đi", list_categories: "Xem danh mục", list_expenses: "Tìm khoản chi", get_expense: "Xem khoản chi", summarize_spending: "Tổng hợp chi tiêu", get_daily_spending: "Thống kê theo ngày", get_budget_status: "Kiểm tra ngân sách", compare_periods: "So sánh chi tiêu", get_fx_quote: "Lấy tỷ giá", preview_conversion: "Tính quy đổi", propose_expense: "Tạo nháp khoản chi", propose_expense_batch: "Tạo các khoản chi nháp", propose_expense_update: "Chuẩn bị sửa khoản chi", propose_expense_delete: "Chuẩn bị xóa khoản chi", get_draft: "Kiểm tra bản nháp", list_available_images: "Xem ảnh đã chọn", attach_image_to_draft: "Gắn ảnh vào bản nháp" };

function ToolSteps({ steps, running = false }: { steps: ToolStep[]; running?: boolean }) {
  if (!steps.length) return null;
  return <Collapsible defaultOpen={running} className="w-full min-w-0 rounded-xl border border-border bg-muted/40"><CollapsibleTrigger asChild><Button type="button" variant="ghost" className="group min-h-11 w-full justify-start gap-2 px-3 text-xs text-muted-foreground"><Wrench className="size-4" aria-hidden="true" /><span>{running ? "Đang xử lý" : `Đã thực hiện ${steps.length} bước`}</span><ChevronDown className="ml-auto size-4 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" /></Button></CollapsibleTrigger><CollapsibleContent className="space-y-2 px-3 pb-3">{steps.map((step, index) => <div key={`${step.name}-${index}`} className="flex items-center gap-2 text-xs text-muted-foreground">{step.status === "running" ? <Loader2 className="size-4 animate-spin" /> : step.status === "error" ? <CircleAlert className="size-4" /> : <Check className="size-4" />}<span>{TOOL_LABELS[step.name] ?? "Xử lý yêu cầu"}{step.status === "error" ? " · Chưa hoàn tất" : ""}</span></div>)}</CollapsibleContent></Collapsible>;
}

/** Render common model formatting as text nodes; never interpret provider HTML. */
function ChatText({ text }: { text: string }) {
  return <div className="min-w-0 space-y-2 break-words [overflow-wrap:anywhere]">{text.split("\n").map((line, index) => <p key={index} className={line ? "min-h-1" : "h-1"}>{line.split(/(\*\*[^*]+\*\*)/g).map((part, partIndex) => part.startsWith("**") && part.endsWith("**") ? <strong key={partIndex}>{part.slice(2, -2)}</strong> : part)}</p>)}</div>;
}

interface AiConversationSummary {
  id: string;
  title: string;
  created_at: string;
}

export function AssistantClient({
  spaceId,
  homeCurrencyCode,
  role,
  initialStatus,
  initialConversations,
}: {
  spaceId: string;
  homeCurrencyCode: string;
  role: "owner" | "editor" | "viewer";
  initialStatus: {
    mode: "inherit" | "custom" | "disabled";
    available: boolean;
    unavailable_reason: string | null;
    source: "platform_default" | "space_custom" | null;
    provider_origin: string | null;
    model_id: string | null;
    user_has_consent: boolean;
  };
  initialConversations: AiConversationSummary[];
}) {
  const [status, setStatus] = React.useState(initialStatus);
  const [conversations, setConversations] =
    React.useState<AiConversationSummary[]>(initialConversations);
  const [activeConvId, setActiveConvId] = React.useState<string | null>(
    initialConversations[0]?.id ?? null
  );
  const [messages, setMessages] = React.useState<AiMessageRow[]>([]);
  const [drafts, setDrafts] = React.useState<AiDraftItem[]>([]);
  const [selectedBatchIds, setSelectedBatchIds] = React.useState<Set<string>>(
    new Set()
  );

  const [input, setInput] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [liveText, setLiveText] = React.useState("");
  const [retrying, setRetrying] = React.useState(false);
  const [liveSteps, setLiveSteps] = React.useState<ToolStep[]>([]);
  const [pendingMessage, setPendingMessage] = React.useState("");
  const [liveError, setLiveError] = React.useState("");
  const [committingId, setCommittingId] = React.useState<string | null>(null);

  // Load selected conversation messages & drafts
  const loadConversation = React.useCallback(
    async (convId: string) => {
      try {
        const res = await apiFetch<{
          messages: AiMessageRow[];
          drafts: AiDraftItem[];
        }>(
          `/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/conversations/${encodeURIComponent(convId)}`
        );
        setMessages(res.messages ?? []);
        setDrafts(res.drafts ?? []);
      } catch {
        // Ignore if empty
      }
    },
    [spaceId]
  );

  React.useEffect(() => {
    if (!activeConvId) return;
    let cancelled = false;
    void apiFetch<{
      messages: AiMessageRow[];
      drafts: AiDraftItem[];
    }>(
      `/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/conversations/${encodeURIComponent(activeConvId)}`
    )
      .then((res) => {
        if (!cancelled) {
          setMessages(res.messages ?? []);
          setDrafts(res.drafts ?? []);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [activeConvId, spaceId]);

  const handleGrantConsent = async () => {
    if (!status.provider_origin) return;
    try {
      await apiFetch(`/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/consent`, {
        method: "POST",
        body: { provider_origin: status.provider_origin },
      });
      setStatus((prev) => ({ ...prev, user_has_consent: true }));
      toast.success("Đã xác nhận đồng ý gửi hội thoại tới AI provider.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu đồng ý.");
    }
  };

  const handleSendMessage = async () => {
    const trimmed = input.trim();
    if (!trimmed || sending) return;

    setSending(true); setRetrying(false); setLiveText(""); setLiveSteps([]); setPendingMessage(trimmed); setLiveError(""); setInput("");
    let convId = activeConvId;
    try {
      if (!convId) {
        const created = await apiFetch<AiConversationSummary>(`/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/conversations`, { method: "POST", body: { title: trimmed.slice(0, 60) } });
        convId = created.id; setActiveConvId(convId); setConversations(prev => [created, ...prev]);
      }
      const csrf = await ensureCsrfToken();
      const response = await fetch(`/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/conversations/${encodeURIComponent(convId)}/messages`, {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", "Accept": "text/event-stream", "X-CSRF-Token": csrf, "Idempotency-Key": createClientIdempotencyKey() },
        body: JSON.stringify({ message: trimmed }),
      });
      if (!response.ok || !response.body) {
        const payload = await response.json().catch(() => null) as { error?: { message?: string; retry_after?: number } } | null;
        throw new Error(payload?.error?.message ?? "Không thể gửi tin nhắn.");
      }
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = "", finished = false;
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        buffer += decoder.decode(value, { stream: true });
        if (buffer.length > 262144) throw new Error("Phản hồi quá lớn.");
        let boundary: number;
        while ((boundary = buffer.indexOf("\n\n")) >= 0) {
          const frame = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
          const line = frame.split("\n").find(item => item.startsWith("data: ")); if (!line) continue;
          const event = JSON.parse(line.slice(6)) as { type: string; text?: string; name?: string; status?: string; message?: string; retry_after?: number };
          if (event.type === "status" && event.status === "retrying") setRetrying(true);
          if (event.type === "text_delta" && event.text) { setRetrying(false); setLiveText(prev => prev + event.text); }
          if (event.type === "tool_start") setRetrying(false);
          if (event.type === "tool_start" && event.name) setLiveSteps(prev => [...prev, { name: event.name!, status: "running" }]);
          if (event.type === "tool_end" && event.name) setLiveSteps(prev => { const next = [...prev]; const index = next.findIndex(step => step.name === event.name && step.status === "running"); if (index >= 0) next[index] = { ...next[index]!, status: event.status === "error" ? "error" : "completed" }; return next; });
          if (event.type === "round_end") setLiveText("");
          if (event.type === "error") { throw new Error(event.message ?? "Không thể hoàn tất lượt trả lời."); }
          if (event.type === "done") finished = true;
        }
      }
      if (!finished) throw new Error("Kết nối đã gián đoạn. Hãy mở lại hội thoại để kiểm tra kết quả.");
      await loadConversation(convId);
      setPendingMessage(""); setLiveText(""); setLiveSteps([]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Không thể gửi tin nhắn.";
      setLiveError(message); toast.error(message);
      if (convId) await loadConversation(convId);
    } finally { setSending(false); }
  };

  const handleCommitSingle = async (
    draft: AiDraftItem,
    opts: {
      overrideStage?: ExpenseStage;
      acknowledgeStageMismatch?: boolean;
      acceptStaleFx?: boolean;
    }
  ) => {
    setCommittingId(draft.id);
    try {
      await apiFetch(
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/drafts/${encodeURIComponent(draft.id)}/commit`,
        {
          method: "POST",
          idempotencyKey: createClientIdempotencyKey(),
          body: {
            expected_draft_version: draft.version,
            override_stage: opts.overrideStage,
            acknowledge_stage_mismatch: opts.acknowledgeStageMismatch,
            accept_stale_fx: opts.acceptStaleFx,
          },
        }
      );
      toast.success("Đã lưu khoản chi vào sổ!");
      if (activeConvId) await loadConversation(activeConvId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu thẻ nháp.");
    } finally {
      setCommittingId(null);
    }
  };

  const handleCommitBatch = async () => {
    const pendingSelected = drafts.filter(
      (d) => d.status === "pending" && selectedBatchIds.has(d.id)
    );
    if (pendingSelected.length === 0) return;

    setCommittingId("batch");
    try {
      await apiFetch(
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/drafts/commit-batch`,
        {
          method: "POST",
          idempotencyKey: createClientIdempotencyKey(),
          body: {
            items: pendingSelected.slice(0, 10).map((d) => ({
              draft_id: d.id,
              expected_draft_version: d.version,
              acknowledge_stage_mismatch: true,
              accept_stale_fx: true,
            })),
          },
        }
      );
      setSelectedBatchIds(new Set());
      toast.success(`Đã lưu đồng thời ${pendingSelected.length} khoản chi!`);
      if (activeConvId) await loadConversation(activeConvId);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Không thể lưu hàng loạt. Không có khoản nào bị ghi dở dang."
      );
    } finally {
      setCommittingId(null);
    }
  };

  const handleDiscardDraft = async (draftId: string) => {
    setCommittingId(draftId);
    try {
      await apiFetch(
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/drafts/${encodeURIComponent(draftId)}`,
        { method: "DELETE" }
      );
      if (activeConvId) await loadConversation(activeConvId);
    } finally {
      setCommittingId(null);
    }
  };

  if (!status.available) {
    return (
      <Card className="border-border bg-card shadow-none">
        <CardContent className="flex flex-col items-start gap-4 p-6">
          <Badge variant="outline">Trợ lý AI chưa kích hoạt</Badge>
          <p className="text-base text-foreground">
            {role === "viewer"
              ? "Thành viên quyền Chỉ xem (Viewer) không sử dụng trợ lý ghi chi tiêu."
              : status.unavailable_reason === "DEFAULT_AI_UNAVAILABLE"
                ? "AI miễn phí mặc định của hệ thống hiện đang tắt. Chủ sở hữu chuyến đi có thể kết nối AI Provider riêng (OpenAI / Gemini / OpenRouter / Groq) hoặc bạn có thể nhập khoản chi thủ công."
                : "Trợ lý AI hiện đang tắt hoặc chưa được chia sẻ cho thành viên chỉnh sửa."}
          </p>
          <div className="flex flex-wrap gap-3">
            {role !== "viewer" && (
              <Button asChild className="min-h-11 gap-2">
                <Link href={`/s/${encodeURIComponent(spaceId)}/expenses/new`}>
                  <Plus className="size-4" aria-hidden="true" />
                  <span>Nhập khoản chi thủ công</span>
                </Link>
              </Button>
            )}
            {role === "owner" && (
              <Button
                asChild
                variant="outline"
                className="min-h-11 gap-2 border-input bg-card"
              >
                <Link href={`/s/${encodeURIComponent(spaceId)}/settings`}>
                  <Settings className="size-4" aria-hidden="true" />
                  <span>Cấu hình AI Provider riêng</span>
                </Link>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    );
  }

  const pendingDrafts = drafts.filter((d) => d.status === "pending");

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 sm:gap-5">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3"><div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground"><Sparkles className="size-5" aria-hidden="true" /></div><div className="min-w-0"><p className="truncate text-base font-semibold">Trợ lý Voyara</p><p className="truncate text-xs text-muted-foreground">Đồng hành cùng chuyến đi của bạn</p></div></div>
        <div className="flex shrink-0 items-center gap-1">
          <Sheet open={historyOpen} onOpenChange={setHistoryOpen}><SheetTrigger asChild><Button variant="ghost" size="icon" aria-label="Lịch sử hội thoại"><History aria-hidden="true" /></Button></SheetTrigger>
            <SheetContent side="left" className="w-[min(88vw,22rem)] max-w-none"><SheetHeader><SheetTitle>Hội thoại của bạn</SheetTitle></SheetHeader><div className="flex min-w-0 flex-col gap-2 overflow-y-auto">{conversations.length === 0 && <p className="text-sm text-muted-foreground">Chưa có hội thoại nào.</p>}{conversations.map(c => <Button key={c.id} variant={activeConvId === c.id ? "secondary" : "ghost"} disabled={sending} onClick={() => { setActiveConvId(c.id); setLiveError(""); setPendingMessage(""); setHistoryOpen(false); }} className="min-h-12 w-full min-w-0 justify-start px-3 text-left"><span className="min-w-0 flex-1 truncate">{c.title}</span></Button>)}</div></SheetContent></Sheet>
          <Button type="button" variant="secondary" size="icon" aria-label="Hội thoại mới" disabled={sending} onClick={() => { setActiveConvId(null); setMessages([]); setDrafts([]); setLiveError(""); setPendingMessage(""); }}><Plus aria-hidden="true" /></Button>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        {!status.user_has_consent && status.provider_origin && (
          <Alert className="bg-info text-info-foreground">
            <ShieldAlert className="size-4" />
            <AlertTitle>Xác nhận trước lần sử dụng đầu tiên</AlertTitle>
            <AlertDescription className="mt-2 flex flex-col gap-3 text-sm">
              <span>
                Nội dung tin nhắn bạn gửi trong khung Trợ lý sẽ được truyền tới endpoint{" "}
                <strong>{status.provider_origin}</strong> để phân tích khoản chi hoặc câu hỏi thống kê. Khóa API và dữ liệu nhạy cảm luôn được ẩn trên máy chủ.
              </span>
              <Button
                type="button"
                onClick={() => void handleGrantConsent()}
                className="min-h-11 w-fit"
              >
                Đồng ý &amp; bắt đầu sử dụng
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {/* Messages Feed */}
        <div className="min-w-0">
          <div className="flex min-h-[min(42dvh,22rem)] min-w-0 flex-col gap-6 px-1 py-4 sm:px-2 sm:py-6">
            {messages.length === 0 && !sending ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 px-2 py-10 text-center">
                <div className="flex size-16 items-center justify-center rounded-3xl bg-primary/10 text-primary"><Sparkles className="size-8" aria-hidden="true" /></div>
                <div className="space-y-1"><p className="text-xl font-semibold tracking-tight">Hôm nay bạn cần gì?</p><p className="text-sm text-muted-foreground">Ghi chi tiêu hoặc khám phá chuyến đi của bạn.</p></div>
                <div className="mt-3 flex max-w-lg flex-wrap justify-center gap-2">
                  {[
                    "Cà phê 38 tệ, rate 3.550",
                    "Ăn tối lẩu 420 CNY, thẻ trừ 1.490.000 VND",
                    "Tóm tắt 3 danh mục tốn nhiều nhất",
                  ].map((sample) => (
                    <Button
                      key={sample}
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setInput(sample)}
                      className="h-auto min-h-11 max-w-full whitespace-normal rounded-2xl border border-border bg-card px-4 py-2 text-left text-xs shadow-none"
                    >
                      {sample}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={`flex min-w-0 gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                  {m.role !== "user" && <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Sparkles className="size-4" aria-hidden="true" /></div>}
                  <div className={`flex min-w-0 flex-col gap-3 text-sm leading-7 ${m.role === "user" ? "max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-3 text-primary-foreground" : "w-full max-w-[92%] pt-1 text-foreground"}`}>
                    {m.tool_trace && <ToolSteps steps={m.tool_trace} />}
                    <ChatText text={m.safe_text} />
                  </div>
                </div>
              ))
            )}
            {pendingMessage && sending && <div className="ml-auto max-w-[90%] rounded-2xl bg-primary p-3 text-sm text-primary-foreground [overflow-wrap:anywhere]">{pendingMessage}</div>}
            {(sending || liveError) && <div className="flex min-w-0 flex-col gap-2 text-sm" aria-live="polite">
              {sending && !liveText && <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden="true" />{retrying ? "Đang kết nối lại…" : "Đang xử lý…"}</div>}
              <ToolSteps steps={liveSteps} running={sending} />
              {liveText && <ChatText text={liveText} />}
              {liveError && <p role="alert" className="text-destructive">{liveError}</p>}
            </div>}
          </div>
        </div>

        {/* Pending Human-Confirmed Drafts */}
        {pendingDrafts.length > 0 && (
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">
                Thẻ nháp chờ bạn xác nhận ({pendingDrafts.length})
              </h2>
              {selectedBatchIds.size > 1 && (
                <Button
                  type="button"
                  disabled={committingId !== null}
                  onClick={() => void handleCommitBatch()}
                  className="min-h-11 gap-1.5"
                >
                  <CheckCheck className="size-4" aria-hidden="true" />
                  <span>Lưu cùng lúc ({selectedBatchIds.size}) khoản đã chọn</span>
                </Button>
              )}
            </div>

            {drafts.map((d) => (
              <AiDraftCard
                key={d.id}
                draft={d}
                homeCurrencyCode={homeCurrencyCode}
                selectedForBatch={selectedBatchIds.has(d.id)}
                onToggleSelectBatch={
                  pendingDrafts.length > 1
                    ? (checked) => {
                        setSelectedBatchIds((prev) => {
                          const next = new Set(prev);
                          if (checked) next.add(d.id);
                          else next.delete(d.id);
                          return next;
                        });
                      }
                    : undefined
                }
                busy={committingId === d.id || committingId === "batch"}
                onConfirmCommit={(opts) => handleCommitSingle(d, opts)}
                onDiscard={() => handleDiscardDraft(d.id)}
              />
            ))}
          </section>
        )}

        {/* IME-safe Message Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSendMessage();
          }}
          className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-10 flex min-w-0 flex-col gap-1 rounded-3xl border border-border bg-card p-3 shadow-md lg:bottom-4"
        >
          <Textarea
            aria-label="Nhập nội dung cho trợ lý chi tiêu"
            disabled={!status.user_has_consent || sending}
            value={input}
            maxLength={4000}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void handleSendMessage();
              }
            }}
            placeholder="Ví dụ: Cà phê sáng 38 tệ, rate 3.550..."
            className="min-h-14 max-h-40 resize-y border-0 bg-transparent px-1 py-2 text-base shadow-none focus-visible:outline-none"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">
              AI có thể mắc lỗi · hãy kiểm tra khoản chi
            </span>
            <Button
              type="submit"
              disabled={
                !status.user_has_consent ||
                sending ||
                !input.trim()
              }
              size="icon"
              aria-label="Gửi tin nhắn"
              className="size-11 shrink-0 rounded-2xl"
            >
              {sending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowUp className="size-5" aria-hidden="true" />
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
