"use client";

import * as React from "react";
import Link from "next/link";
import {
  Send,
  Sparkles,
  Plus,
  ShieldAlert,
  Clock,
  CheckCheck,
  Loader2,
  Settings,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AiDraftCard, type AiDraftItem } from "@/components/shared/ai-draft-card";
import {
  apiFetch,
  ClientApiError,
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
  const [committingId, setCommittingId] = React.useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = React.useState(0);

  // Countdown timer for 5s free tier admission cooldown
  React.useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const t = setInterval(() => {
      setCooldownSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [cooldownSeconds]);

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
    if (!trimmed || sending || cooldownSeconds > 0) return;

    setSending(true);
    try {
      let convId = activeConvId;
      if (!convId) {
        const created = await apiFetch<AiConversationSummary>(
          `/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/conversations`,
          {
            method: "POST",
            body: { title: trimmed.slice(0, 60) },
          }
        );
        convId = created.id;
        setActiveConvId(convId);
        setConversations((prev) => [created, ...prev]);
      }

      const turn = await apiFetch<{
        message: AiMessageRow;
        drafts: AiDraftItem[];
      }>(
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/conversations/${encodeURIComponent(convId)}/messages`,
        {
          method: "POST",
          idempotencyKey: createClientIdempotencyKey(),
          body: { message: trimmed },
        }
      );

      setInput("");
      await loadConversation(convId);
      if (status.source === "platform_default") {
        setCooldownSeconds(5);
      }
      if (turn.drafts?.length > 0) {
        toast.message("Trợ lý đã tạo thẻ nháp. Kiểm tra và bấm Lưu khoản chi nhé!");
      }
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 429) {
        setCooldownSeconds(err.retryAfter ?? 5);
      }
      toast.error(err instanceof Error ? err.message : "Không thể gửi tin nhắn.");
    } finally {
      setSending(false);
    }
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
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Private Conversations Sidebar */}
      <div className="flex flex-col gap-3 lg:col-span-4">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3.5">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-foreground">
              {status.source === "platform_default"
                ? "AI Mặc định · Free (5s/lượt)"
                : "Provider riêng của Space"}
            </span>
            <span className="truncate text-xs text-muted-foreground">
              Model: {status.model_id}
            </span>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setActiveConvId(null);
              setMessages([]);
              setDrafts([]);
            }}
            className="min-h-11 gap-1"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Mới</span>
          </Button>
        </div>

        <div className="flex flex-col gap-1.5">
          {conversations.map((c) => (
            <Button
              key={c.id}
              type="button"
              variant={activeConvId === c.id ? "secondary" : "outline"}
              onClick={() => setActiveConvId(c.id)}
              className="min-h-12 w-full flex-col items-start justify-center gap-0.5 border-border px-3.5 py-2.5 text-left"
            >
              <span className="w-full truncate text-sm font-semibold text-foreground">
                {c.title}
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                Hội thoại riêng của bạn
              </span>
            </Button>
          ))}
        </div>
      </div>

      {/* Chat & Draft Workspace */}
      <div className="flex flex-col gap-4 lg:col-span-8">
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
        <Card className="border-border bg-card shadow-none">
          <CardContent className="flex min-h-80 flex-col gap-4 p-5">
            {messages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center">
                <Sparkles className="size-7 text-primary" aria-hidden="true" />
                <p className="text-base font-medium text-foreground">
                  Thử nhập nhanh bằng tiếng Việt tự nhiên
                </p>
                <div className="flex flex-wrap justify-center gap-2">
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
                      className="min-h-11 text-xs"
                    >
                      {sample}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col gap-1 rounded-2xl p-4 text-sm leading-relaxed ${
                    m.role === "user"
                      ? "ml-auto max-w-[85%] bg-primary text-primary-foreground"
                      : "mr-auto max-w-[92%] border border-border bg-background text-foreground"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.safe_text}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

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
          className="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-4"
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
            className="min-h-24 text-base"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">
              {cooldownSeconds > 0 ? (
                <span className="inline-flex items-center gap-1 font-medium text-warning-foreground">
                  <Clock className="size-3.5" aria-hidden="true" />
                  Vui lòng chờ {cooldownSeconds}s trước lượt miễn phí tiếp theo
                </span>
              ) : (
                "Nhấn Enter để gửi, Shift + Enter để xuống dòng"
              )}
            </span>
            <Button
              type="submit"
              disabled={
                !status.user_has_consent ||
                sending ||
                cooldownSeconds > 0 ||
                !input.trim()
              }
              className="min-h-11 gap-2 px-5"
            >
              {sending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
              <span>Gửi</span>
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
