"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  aiConversationOptions,
  type AiMessageRow,
  type AiConversationBundle,
  type InitialAiConversation,
} from "@/lib/ai-conversation-query";
import { AssistantHistorySkeleton } from "@/components/shared/assistant-history-skeleton";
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
  CircleAlert,
  ArrowUp,
  RotateCcw,
  PencilLine,
} from "lucide-react";
import {
  followAiJobAsResponse,
  consumeAiEvents,
  type AssistantStreamEvent,
} from "@/lib/ai-job-stream";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  AiDraftCard,
  type AiDraftItem,
} from "@/components/shared/ai-draft-card";
import { useAppLocale } from "@/i18n/client";
import type { AppLocale } from "@/i18n/config";
import {
  apiFetch,
  ClientApiError,
  ensureCsrfToken,
  createClientIdempotencyKey,
} from "@/lib/api-client";
import { userFacingAssistantText } from "@/lib/assistant-display";
import type { ExpenseStage } from "@/lib/money";

type ToolStep = { name: string; status: "running" | "completed" | "error" };

const TOOL_LABELS: Record<AppLocale, Record<string, string>> = {
  vi: {
    commit_expense: "Lưu khoản chi",
    get_space_context: "Đọc thông tin chuyến đi",
    list_categories: "Xem danh mục",
    list_expenses: "Tìm khoản chi",
    get_expense: "Xem khoản chi",
    summarize_spending: "Tổng hợp chi tiêu",
    get_daily_spending: "Thống kê theo ngày",
    get_budget_status: "Kiểm tra ngân sách",
    compare_periods: "So sánh chi tiêu",
    get_fx_quote: "Lấy tỷ giá",
    preview_conversion: "Tính quy đổi",
    propose_expense: "Kiểm tra thông tin khoản chi",
    propose_expense_batch: "Kiểm tra các khoản chi",
    propose_expense_update: "Chuẩn bị sửa khoản chi",
    propose_expense_delete: "Chuẩn bị xóa khoản chi",
    get_draft: "Kiểm tra thông tin còn thiếu",
    list_available_images: "Xem ảnh đã chọn",
    attach_image_to_draft: "Thêm ảnh vào khoản chi",
  },
  en: {
    commit_expense: "Save your expense",
    get_space_context: "Check trip details",
    list_categories: "Check categories",
    list_expenses: "Search expenses",
    get_expense: "Read expense detail",
    summarize_spending: "Summarize spending",
    get_daily_spending: "Analyze daily spend",
    get_budget_status: "Check budget status",
    compare_periods: "Compare date ranges",
    get_fx_quote: "Check the exchange rate",
    preview_conversion: "Check the converted amount",
    propose_expense: "Check expense details",
    propose_expense_batch: "Check your expenses",
    propose_expense_update: "Prepare expense update",
    propose_expense_delete: "Prepare expense removal",
    get_draft: "Check missing details",
    list_available_images: "Check selected photos",
    attach_image_to_draft: "Add photo to expense",
  },
};

const INCOMPLETE_REPLY_PATTERNS = [
  /chưa nhận được câu trả lời hoàn chỉnh/i,
  /chưa xử lý được thông tin này/i,
  /incomplete response/i,
  /could not complete the response/i,
];

function isIncompleteAssistantReply(message: AiMessageRow): boolean {
  if (message.role !== "assistant") return false;
  const trimmed = message.safe_text.trim();
  if (!trimmed && (!message.draft_ids || message.draft_ids.length === 0)) {
    return true;
  }
  return INCOMPLETE_REPLY_PATTERNS.some((re) => re.test(trimmed));
}

function getDisplayAssistantText(
  message: AiMessageRow,
  locale: AppLocale,
): string {
  const trimmed = userFacingAssistantText(
    message.safe_text.trim(),
    locale === "en"
      ? "I could not complete that request. Please try again."
      : "Mình chưa hoàn tất yêu cầu này. Bạn thử lại nhé.",
  );
  if (!trimmed) {
    return locale === "en"
      ? "I didn’t receive a complete response. Please try again."
      : "Mình chưa nhận được câu trả lời hoàn chỉnh. Bạn thử lại nhé.";
  }
  if (locale === "en") {
    if (/chưa nhận được câu trả lời hoàn chỉnh/i.test(trimmed)) {
      return "I didn’t receive a complete response. Please try again.";
    }
    if (/chưa xử lý được thông tin này/i.test(trimmed)) {
      return "I couldn’t process that request yet. Try specifying the title, amount, currency, and date, or retry below.";
    }
  }
  return message.safe_text;
}

function findPrecedingUserPrompt(
  messages: AiMessageRow[],
  fromIndex: number,
): string | null {
  for (let i = fromIndex - 1; i >= 0; i -= 1) {
    const candidate = messages[i];
    if (candidate?.role === "user" && candidate.safe_text.trim()) {
      return candidate.safe_text.trim();
    }
  }
  return null;
}

function ToolSteps({
  steps,
  running = false,
  locale,
}: {
  steps: ToolStep[];
  running?: boolean;
  locale: AppLocale;
}) {
  if (!steps.length) return null;
  const isEn = locale === "en";
  const labels = TOOL_LABELS[locale];
  const currentStep = steps.find((step) => step.status === "running");
  const hasError = steps.some((step) => step.status === "error");
  return (
    <Collapsible
      defaultOpen={running}
      className="w-full min-w-0 border-l border-border pl-2"
    >
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="group min-h-11 h-auto w-full justify-start gap-2 px-3 py-2 text-sm text-muted-foreground"
        >
          <Sparkles className="size-4 shrink-0" aria-hidden="true" />
          <span className="text-left leading-snug">
            {running
              ? currentStep
                ? (labels[currentStep.name] ??
                  (isEn ? "Working on your request" : "Đang xử lý yêu cầu"))
                : isEn
                  ? "Preparing your answer"
                  : "Chuẩn bị kết quả"
              : hasError
                ? isEn
                  ? "Some details need a check"
                  : "Có thông tin cần kiểm tra"
                : isEn
                  ? "Steps completed"
                  : "Đã xử lý xong"}
          </span>
          <ChevronDown
            className="ml-auto size-4 transition-transform group-data-[state=open]:rotate-180"
            aria-hidden="true"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2 px-3 pb-3">
        {steps.map((step, index) => (
          <div
            key={`${step.name}-${index}`}
            className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground"
          >
            {step.status === "running" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : step.status === "error" ? (
              <CircleAlert className="size-4 text-warning-foreground" />
            ) : (
              <Check className="size-4 text-primary" />
            )}
            <span>
              {labels[step.name] ??
                (isEn ? "Process request" : "Xử lý yêu cầu")}
              {step.status === "error"
                ? isEn
                  ? " · Incomplete"
                  : " · Chưa hoàn tất"
                : ""}
            </span>
          </div>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Render common model formatting as text nodes; never interpret provider HTML. */
function ChatText({ text }: { text: string }) {
  return (
    <div className="min-w-0 space-y-2 break-words [overflow-wrap:anywhere]">
      {text.split("\n").map((line, index) => (
        <p key={index} className={line ? "min-h-1" : "h-1"}>
          {line
            .split(/(\*\*[^*]+\*\*)/g)
            .map((part, partIndex) =>
              part.startsWith("**") && part.endsWith("**") ? (
                <strong key={partIndex}>{part.slice(2, -2)}</strong>
              ) : (
                part
              ),
            )}
        </p>
      ))}
    </div>
  );
}

interface AiConversationSummary {
  id: string;
  title: string;
  created_at: string;
}

export function AssistantClient({
  userId,
  initialConversation,
  spaceId,
  homeCurrencyCode,
  role,
  initialStatus,
  initialConversations,
}: {
  userId: string;
  initialConversation?: InitialAiConversation | null;
  spaceId: string;
  homeCurrencyCode: string;
  role: "owner" | "editor" | "viewer";
  initialStatus: {
    mode: "inherit" | "custom" | "disabled";
    available: boolean;
    unavailable_reason: string | null;
    source: "platform_default" | "space_custom" | null;
    consent_tokens?: string[];
    model_id: string | null;
    user_has_consent: boolean;
  };
  initialConversations: AiConversationSummary[];
}) {
  const locale = useAppLocale();
  const isEn = locale === "en";

  const queryClient = useQueryClient();
  const savedSelection = queryClient.getQueryData<{ id: string | null }>([
    "ai-conversation-selection",
    userId,
    spaceId,
  ]);
  const firstId =
    savedSelection &&
    (savedSelection.id === null ||
      initialConversations.some((c) => c.id === savedSelection.id))
      ? savedSelection.id
      : (initialConversations[0]?.id ?? null);
  const cachedFirst = firstId
    ? queryClient.getQueryState<AiConversationBundle>(
        aiConversationOptions(userId, spaceId, firstId).queryKey,
      )
    : undefined;
  const boot =
    initialConversation?.id === firstId ? initialConversation : undefined;
  const seeded =
    boot &&
    (!cachedFirst?.data || (boot.loadedAt ?? 0) > cachedFirst.dataUpdatedAt)
      ? boot.data
      : cachedFirst?.data;
  const [historyError, setHistoryError] = React.useState("");
  const [loadedConversationId, setLoadedConversationId] = React.useState<
    string | null
  >(seeded ? firstId : null);
  const activeConversationRef = React.useRef<string | null>(firstId);
  const [status, setStatus] = React.useState(initialStatus);
  const [conversations, setConversations] =
    React.useState<AiConversationSummary[]>(initialConversations);
  const [activeConvId, setActiveConvId] = React.useState<string | null>(
    firstId,
  );
  const [messages, setMessages] = React.useState<AiMessageRow[]>(
    seeded?.messages ?? [],
  );
  const [drafts, setDrafts] = React.useState<AiDraftItem[]>(
    seeded?.drafts ?? [],
  );
  const [selectedBatchIds, setSelectedBatchIds] = React.useState<Set<string>>(
    new Set(),
  );

  const [input, setInput] = React.useState("");
  const [sending, setSending] = React.useState(!!seeded?.active_job);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const composerRef = React.useRef<HTMLTextAreaElement>(null);
  const resizeComposer=React.useCallback(()=>{
    const field=composerRef.current;if(!field)return;
    const viewport=window.visualViewport;
    const screenHeight=viewport&&viewport.scale===1?viewport.height:window.innerHeight;
    const limit=Math.min(160,Math.max(44,screenHeight-280));
    field.style.maxHeight=`${limit}px`;field.style.height="44px";
    field.style.height=`${Math.min(Math.max(field.scrollHeight,44),limit)}px`;
  },[]);
  React.useLayoutEffect(()=>{resizeComposer();},[input,resizeComposer]);
  const messageAttemptRef = React.useRef<{
    conversationId: string;
    prompt: string;
    key: string;
  } | null>(null);
  const [activeJob, setActiveJob] = React.useState<{
    id: string;
    conversationId: string;
  } | null>(
    seeded?.active_job && firstId
      ? { id: seeded.active_job.id, conversationId: firstId }
      : null,
  );
  const [livePhase, setLivePhase] = React.useState("thinking");
  const [liveText, setLiveText] = React.useState("");
  const [retrying, setRetrying] = React.useState(false);
  const [liveSteps, setLiveSteps] = React.useState<ToolStep[]>([]);
  const [pendingMessage, setPendingMessage] = React.useState("");
  const [liveError, setLiveError] = React.useState("");
  const [committingId, setCommittingId] = React.useState<string | null>(null);

  const feedRef = React.useRef<HTMLDivElement>(null);
  const followBottomRef = React.useRef(true);
  const shellRef=React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(()=>{
    const viewport=window.visualViewport;
    const update=()=>{
      const height=viewport&&viewport.scale===1?viewport.height:window.innerHeight;
      shellRef.current?.style.setProperty("--assistant-screen-height",`${height}px`);
      resizeComposer();
      if(feedRef.current&&followBottomRef.current)feedRef.current.scrollTop=feedRef.current.scrollHeight;
    };
    update();viewport?.addEventListener("resize",update);window.addEventListener("resize",update);
    return()=>{viewport?.removeEventListener("resize",update);window.removeEventListener("resize",update);};
  },[resizeComposer]);
  React.useLayoutEffect(() => {
    const feed = feedRef.current;
    if (feed && followBottomRef.current) feed.scrollTop = feed.scrollHeight;
  }, [messages, liveText, liveSteps, pendingMessage]);
  const applyConversation = React.useCallback(
    (id: string, res: AiConversationBundle) => {
      if (activeConversationRef.current !== id) return;
      setMessages(res.messages ?? []);
      setDrafts(res.drafts ?? []);
      setLoadedConversationId(id);
      setHistoryError("");
      if (res.active_job)
        setActiveJob((old) =>
          old?.id === res.active_job!.id
            ? old
            : { id: res.active_job!.id, conversationId: id },
        );
    },
    [],
  );
  const loadConversation = React.useCallback(
    async (id: string) => {
      const res = await queryClient.fetchQuery({
        ...aiConversationOptions(userId, spaceId, id),
        staleTime: 0,
      });
      applyConversation(id, res);
      return res;
    },
    [queryClient, userId, spaceId, applyConversation],
  );
  const chooseConversation = (id: string | null) => {
    queryClient.setQueryDefaults(
      ["ai-conversation-selection", userId, spaceId],
      { gcTime: 10 * 60 * 1000 },
    );
    queryClient.setQueryData(["ai-conversation-selection", userId, spaceId], {
      id,
    });
    activeConversationRef.current = id;
    setActiveConvId(id);
    setHistoryError("");
    setSelectedBatchIds(new Set());
    const cached = id
      ? queryClient.getQueryData<AiConversationBundle>(
          aiConversationOptions(userId, spaceId, id).queryKey,
        )
      : undefined;
    setMessages(cached?.messages ?? []);
    setDrafts(cached?.drafts ?? []);
    setLoadedConversationId(cached ? id : null);
    followBottomRef.current = true;
  };
  React.useEffect(() => {
    if (!activeConvId) return;
    let cancelled = false;
    const options = aiConversationOptions(userId, spaceId, activeConvId);
    if (
      initialConversation?.id === activeConvId &&
      (!queryClient.getQueryData(options.queryKey) ||
        (initialConversation.loadedAt ?? 0) >
          (queryClient.getQueryState(options.queryKey)?.dataUpdatedAt ?? 0))
    )
      queryClient.setQueryData(options.queryKey, initialConversation.data, {
        updatedAt: initialConversation.loadedAt ?? Date.now(),
      });
    void queryClient
      .fetchQuery(options)
      .then((res) => {
        if (!cancelled) applyConversation(activeConvId, res);
      })
      .catch((error) => {
        if (cancelled || activeConversationRef.current !== activeConvId) return;
        if (
          error instanceof ClientApiError &&
          [401, 403, 404].includes(error.status)
        ) {
          queryClient.removeQueries({ queryKey: options.queryKey });
          setMessages([]);
          setDrafts([]);
          setLoadedConversationId(null);
        }
        setHistoryError(
          isEn
            ? "Couldn't load this conversation."
            : "Chưa tải được hội thoại này.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeConvId,
    spaceId,
    userId,
    queryClient,
    initialConversation,
    applyConversation,
    isEn,
  ]);

  const handleGrantConsent = async () => {
    if (!status.consent_tokens?.length) return;
    try {
      for (const token of status.consent_tokens)
        await apiFetch(
          `/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/consent`,
          {
            method: "POST",
            body: { consent_token: token },
          },
        );
      setStatus(
        await apiFetch(
          `/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/status`,
        ),
      );
      toast.success(
        isEn
          ? "AI provider consent saved."
          : "Đã xác nhận đồng ý gửi hội thoại tới AI provider.",
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Could not save consent."
            : "Không thể lưu đồng ý.",
      );
    }
  };

  const handleStreamEvent = React.useCallback(
    (event: AssistantStreamEvent) => {
      if (event.type === "status" && event.status) {
        setSending(true);
        setLivePhase(event.status);
      }
      if (event.type === "status" && event.status === "retrying") {
        setRetrying(true);
      }
      if (event.type === "reasoning_delta") setLivePhase("thinking");
      if (event.type === "text_delta" && event.text) {
        setRetrying(false);
        setLiveText((prev) => prev + event.text);
      }
      if (event.type === "tool_start") setRetrying(false);
      if (event.type === "tool_start" && event.name) {
        setLiveSteps((prev) => [
          ...prev,
          { name: event.name!, status: "running" },
        ]);
      }
      if (event.type === "tool_end" && event.name) {
        setLiveSteps((prev) => {
          const next = [...prev];
          const index = next.findIndex(
            (step) => step.name === event.name && step.status === "running",
          );
          if (index >= 0) {
            next[index] = {
              ...next[index]!,
              status: event.status === "error" ? "error" : "completed",
            };
          }
          return next;
        });
      }
      if (event.type === "round_end") setLiveText("");
      if (event.type === "error") {
        if (event.safe_to_retry === true) messageAttemptRef.current = null;
        throw new Error(
          event.message ??
            (isEn
              ? "Could not complete this reply."
              : "Không thể hoàn tất lượt trả lời."),
        );
      }
    },
    [isEn],
  );
  React.useEffect(() => {
    if (!activeJob) return;
    const controller = new AbortController();
    let disposed = false;
    void consumeAiEvents(
      followAiJobAsResponse(spaceId, activeJob.id, controller.signal),
      (event) => {
        if (!disposed) handleStreamEvent(event);
      },
    )
      .then(async () => {
        if (disposed) return;
        await loadConversation(activeJob.conversationId);
        messageAttemptRef.current = null;
        setPendingMessage("");
        setLiveText("");
        setLiveSteps([]);
      })
      .catch((error) => {
        if (!disposed)
          setLiveError(
            error instanceof Error
              ? error.message
              : "AI connection interrupted",
          );
      })
      .finally(() => {
        if (!disposed) {
          setSending(false);
          setActiveJob(null);
        }
      });
    return () => {
      disposed = true;
      controller.abort();
    };
  }, [activeJob, spaceId, loadConversation, handleStreamEvent]);

  const handleSendMessage = async (overridePrompt?: string) => {
    const rawPrompt =
      typeof overridePrompt === "string" ? overridePrompt : input;
    const trimmed = rawPrompt.trim();
    if (
      !trimmed ||
      sending ||
      (activeConvId && loadedConversationId !== activeConvId) ||
      historyError
    )
      return;

    followBottomRef.current = true;
    setSending(true);
    setRetrying(false);
    setLivePhase("queued");
    setLiveText("");
    setLiveSteps([]);
    setPendingMessage(trimmed);
    setLiveError("");
    if (typeof overridePrompt !== "string") {
      setInput("");
    }

    let convId = activeConvId;
    try {
      if (!convId) {
        const created = await apiFetch<AiConversationSummary>(
          `/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/conversations`,
          { method: "POST", body: { title: trimmed.slice(0, 60) } },
        );
        convId = created.id;
        queryClient.setQueryData(
          ["ai-conversation-selection", userId, spaceId],
          { id: convId },
        );
        activeConversationRef.current = convId;
        setLoadedConversationId(convId);
        setActiveConvId(convId);
        setConversations((prev) => [created, ...prev]);
      }
      if (
        !messageAttemptRef.current ||
        messageAttemptRef.current.conversationId !== convId ||
        messageAttemptRef.current.prompt !== trimmed
      )
        messageAttemptRef.current = {
          conversationId: convId,
          prompt: trimmed,
          key: createClientIdempotencyKey(),
        };
      const csrf = await ensureCsrfToken();
      const response = await fetch(
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/conversations/${encodeURIComponent(convId)}/messages`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
            "X-CSRF-Token": csrf,
            "Idempotency-Key": messageAttemptRef.current.key,
          },
          body: JSON.stringify({ message: trimmed }),
        },
      );
      if (response.status === 202) {
        const accepted = (await response.json()) as {
          data: { job_id: string };
        };
        setActiveJob({ id: accepted.data.job_id, conversationId: convId });
        return;
      }
      if (!response.ok || !response.body) {
        const payload = (await response.json().catch(() => null)) as {
          error?: { message?: string; retry_after?: number };
        } | null;
        throw new Error(
          payload?.error?.message ??
            (isEn ? "Could not send message." : "Không thể gửi tin nhắn."),
        );
      }
      await consumeAiEvents(response, handleStreamEvent);
      await loadConversation(convId);
      messageAttemptRef.current = null;
      setPendingMessage("");
      setLiveText("");
      setLiveSteps([]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : isEn
            ? "Could not send message."
            : "Không thể gửi tin nhắn.";
      setLiveError(message);
      toast.error(message);
      if (convId) {
        const refreshed = await loadConversation(convId).catch(() => null);
        if (refreshed) {
          setMessages(refreshed.messages ?? []);
          setDrafts(refreshed.drafts ?? []);
          const lastMsg = refreshed.messages?.[refreshed.messages.length - 1];
          if (
            lastMsg?.role === "user" &&
            lastMsg.safe_text.trim() === trimmed
          ) {
            // User message was already persisted in conversation; avoid duplicate bubble
            setPendingMessage("");
          }
        }
      }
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
    },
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
        },
      );
      toast.success(
        isEn ? "Expense saved to ledger!" : "Đã lưu khoản chi vào sổ!",
      );
      if (activeConvId) await loadConversation(activeConvId);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Could not commit draft."
            : "Không thể lưu thẻ nháp.",
      );
    } finally {
      setCommittingId(null);
    }
  };

  const handleCommitBatch = async () => {
    const pendingSelected = drafts.filter(
      (d) => d.status === "pending" && selectedBatchIds.has(d.id),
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
        },
      );
      setSelectedBatchIds(new Set());
      toast.success(
        isEn
          ? `Saved ${pendingSelected.length} expenses at once!`
          : `Đã lưu đồng thời ${pendingSelected.length} khoản chi!`,
      );
      if (activeConvId) await loadConversation(activeConvId);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Batch commit failed. No partial changes were written."
            : "Không thể lưu hàng loạt. Không có khoản nào bị ghi dở dang.",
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
        { method: "DELETE" },
      );
      if (activeConvId) await loadConversation(activeConvId);
    } finally {
      setCommittingId(null);
    }
  };

  if (!status.available) {
    return (
      <Card className="liquid-card border-border bg-card shadow-none">
        <CardContent className="flex flex-col items-start gap-4 p-6">
          <Badge variant="outline">
            {isEn ? "AI Copilot unavailable" : "Trợ lý AI chưa kích hoạt"}
          </Badge>
          <p className="text-base text-foreground">
            {role === "viewer"
              ? isEn
                ? "View-only members cannot use the expense copilot."
                : "Thành viên quyền Chỉ xem (Viewer) không sử dụng trợ lý ghi chi tiêu."
              : status.unavailable_reason === "DEFAULT_AI_UNAVAILABLE"
                ? isEn
                  ? "Default AI is unavailable. Connect a provider in Settings or add expenses manually."
                  : "AI mặc định chưa khả dụng. Kết nối provider trong Cài đặt hoặc nhập chi phí thủ công."
                : isEn
                  ? "AI Copilot is currently disabled or not shared with editors."
                  : "Trợ lý AI hiện đang tắt hoặc chưa được chia sẻ cho thành viên chỉnh sửa."}
          </p>
          <div className="flex flex-wrap gap-3">
            {role !== "viewer" && (
              <Button asChild className="min-h-11 gap-2 rounded-full">
                <Link href={`/s/${encodeURIComponent(spaceId)}/expenses/new`}>
                  <Plus className="size-4" aria-hidden="true" />
                  <span>
                    {isEn ? "Add expense manually" : "Nhập khoản chi thủ công"}
                  </span>
                </Link>
              </Button>
            )}
            {role === "owner" && (
              <Button
                asChild
                variant="outline"
                className="min-h-11 gap-2 rounded-full border-input bg-card"
              >
                <Link
                  href={`/s/${encodeURIComponent(spaceId)}/settings?tab=ai`}
                >
                  <Settings className="size-4" aria-hidden="true" />
                  <span>
                    {isEn
                      ? "Configure AI provider"
                      : "Cấu hình AI Provider riêng"}
                  </span>
                </Link>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    );
  }

  const historyLoading =
    !!activeConvId && loadedConversationId !== activeConvId && !historyError;
  const pendingDrafts = drafts.filter((d) => d.status === "pending");
  const samplePrompts = isEn
    ? [
        "Morning coffee 38 CNY, rate 3,550",
        "Hotpot dinner 420 CNY, card charged 1,490,000 VND",
        "Summarize my top 3 spending categories",
      ]
    : [
        "Cà phê 38 tệ, rate 3.550",
        "Ăn tối lẩu 420 CNY, thẻ trừ 1.490.000 VND",
        "Tóm tắt 3 danh mục tốn nhiều nhất",
      ];

  const lastMessagePrompt =
    pendingMessage ||
    findPrecedingUserPrompt(messages, messages.length) ||
    (messages[messages.length - 1]?.role === "user"
      ? messages[messages.length - 1]!.safe_text.trim()
      : "");

  return (
    <div ref={shellRef} data-assistant-shell className="flex h-[max(9rem,calc(var(--assistant-screen-height,100dvh)-12rem-env(safe-area-inset-bottom,0px)))] min-h-0 w-full min-w-0 flex-col gap-3 lg:h-[calc(var(--assistant-screen-height,100dvh)-8rem)]">
      <div className="flex min-w-0 shrink-0 items-center justify-between gap-2 border-b border-border/60 pb-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-secondary text-primary">
            <Sparkles className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-foreground">
              {isEn ? "Voyara Copilot" : "Trợ lý Voyara"}
            </h1>
            <p className="truncate text-xs text-muted-foreground">
              {isEn
                ? "Log expenses, get quick answers"
                : "Ghi chi phí, trả lời nhanh"}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                disabled={sending}
                aria-label={isEn ? "Chat history" : "Lịch sử hội thoại"}
                className="size-11 rounded-full"
              >
                <History aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent
              side="left"
              className="w-[min(88vw,22rem)] max-w-none"
            >
              <SheetHeader>
                <SheetTitle>
                  {isEn ? "Conversations" : "Hội thoại của bạn"}
                </SheetTitle>
              </SheetHeader>
              <div className="flex min-w-0 flex-col gap-2 overflow-y-auto pt-2">
                {conversations.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    {isEn ? "No conversations yet." : "Chưa có hội thoại nào."}
                  </p>
                )}
                {conversations.map((c) => (
                  <Button
                    key={c.id}
                    variant={activeConvId === c.id ? "secondary" : "ghost"}
                    disabled={sending}
                    onPointerEnter={() =>
                      void queryClient.prefetchQuery(
                        aiConversationOptions(userId, spaceId, c.id),
                      )
                    }
                    onFocus={() =>
                      void queryClient.prefetchQuery(
                        aiConversationOptions(userId, spaceId, c.id),
                      )
                    }
                    onClick={() => {
                      chooseConversation(c.id);
                      setLiveError("");
                      setPendingMessage("");
                      setHistoryOpen(false);
                    }}
                    className="min-h-12 w-full min-w-0 justify-start rounded-2xl px-3 text-left"
                  >
                    <span className="min-w-0 flex-1 truncate">{c.title}</span>
                  </Button>
                ))}
              </div>
            </SheetContent>
          </Sheet>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label={isEn ? "New conversation" : "Hội thoại mới"}
            disabled={sending}
            onClick={() => {
              chooseConversation(null);
              setLiveError("");
              setPendingMessage("");
            }}
            className="size-11 rounded-full"
          >
            <Plus aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
        {!status.user_has_consent && !!status.consent_tokens?.length && (
          <Alert className="bg-info text-info-foreground">
            <ShieldAlert className="size-4" />
            <AlertTitle>
              {isEn
                ? "Confirm before first use"
                : "Xác nhận trước lần sử dụng đầu tiên"}
            </AlertTitle>
            <AlertDescription className="mt-2 flex flex-col gap-3 text-sm">
              <span>
                {isEn ? (
                  <>
                    Messages are sent to the configured AI provider and safety
                    service to process expenses and statistics. Saved connection
                    details stay hidden.
                  </>
                ) : (
                  <>
                    Nội dung tin nhắn được gửi tới nhà cung cấp AI và dịch vụ
                    kiểm tra an toàn đã cấu hình để xử lý khoản chi và thống kê.
                    Thông tin kết nối đã lưu được ẩn.
                  </>
                )}
              </span>
              <Button
                type="button"
                onClick={() => void handleGrantConsent()}
                className="min-h-11 w-fit rounded-full"
              >
                {isEn ? "Agree & start using" : "Đồng ý & bắt đầu sử dụng"}
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {/* Messages Feed */}
        <div
          ref={feedRef}
          onScroll={(e) => {
            const f = e.currentTarget;
            followBottomRef.current =
              f.scrollHeight - f.scrollTop - f.clientHeight < 120;
          }}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-1 [scrollbar-width:thin]"
        >
          <div className="flex min-h-full min-w-0 flex-col gap-5 py-3 sm:px-2 sm:py-4">
            {historyLoading ? (
              <AssistantHistorySkeleton />
            ) : historyError ? (
              <div
                role="alert"
                className="my-auto flex flex-col items-center gap-3 py-10 text-center"
              >
                <CircleAlert className="size-6 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">{historyError}</p>
                <Button
                  variant="outline"
                  onClick={() => {
                    if (activeConvId)
                      void loadConversation(activeConvId).catch(
                        () => undefined,
                      );
                  }}
                >
                  {isEn ? "Retry" : "Thử lại"}
                </Button>
              </div>
            ) : null}
            {!historyLoading &&
            !historyError &&
            messages.length === 0 &&
            !sending &&
            !pendingMessage ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 px-2 py-10 text-center">
                <div className="flex size-16 items-center justify-center rounded-3xl bg-primary/10 text-primary">
                  <Sparkles className="size-8" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-xl font-semibold tracking-tight text-foreground">
                    {isEn ? "What did you spend today?" : "Hôm nay bạn chi gì?"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {isEn
                      ? "Type an expense naturally or ask about your trip budget."
                      : "Ghi chi tiêu tự nhiên hoặc hỏi nhanh về ngân sách chuyến đi."}
                  </p>
                </div>
                <div className="mt-3 grid w-full max-w-md gap-2 text-left">
                  {samplePrompts.map((sample) => (
                    <Button
                      key={sample}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setInput(sample);
                        composerRef.current?.focus();
                      }}
                      className="h-auto min-h-11 max-w-full justify-start whitespace-normal rounded-2xl border-border/70 bg-card px-4 py-3 text-left text-sm font-normal shadow-none transition-colors hover:bg-secondary/50"
                    >
                      {sample}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, idx) => {
                const isIncomplete = isIncompleteAssistantReply(m);
                const retryPrompt = isIncomplete
                  ? findPrecedingUserPrompt(messages, idx)
                  : null;
                const displayText =
                  m.role === "assistant"
                    ? getDisplayAssistantText(m, locale)
                    : m.safe_text;

                return (
                  <div
                    key={m.id}
                    className={`flex min-w-0 gap-3 ${
                      m.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    {m.role !== "user" && (
                      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Sparkles className="size-4" aria-hidden="true" />
                      </div>
                    )}
                    <div
                      className={`flex min-w-0 flex-col gap-3 text-base leading-7 ${
                        m.role === "user"
                          ? "max-w-[85%] rounded-3xl bg-secondary px-4 py-2.5 text-secondary-foreground"
                          : "w-full max-w-[92%] pt-0.5 text-foreground"
                      }`}
                    >
                      {m.tool_trace && (
                        <ToolSteps steps={m.tool_trace} locale={locale} />
                      )}
                      <ChatText text={displayText} />

                      {isIncomplete && (
                        <div className="flex flex-col gap-2.5 rounded-2xl border border-warning/40 bg-warning/15 p-3.5 text-xs leading-relaxed text-foreground">
                          <div className="flex items-start gap-2">
                            <CircleAlert
                              className="mt-0.5 size-4 shrink-0 text-warning-foreground"
                              aria-hidden="true"
                            />
                            <p className="text-muted-foreground">
                              {isEn
                                ? "The AI connection timed out or stopped early. No ledger entries were modified, and your message above is preserved."
                                : "Phản hồi từ AI bị ngắt sớm hoặc quá thời gian chờ. Chưa có khoản chi nào bị thay đổi và yêu cầu phía trên của bạn vẫn được giữ nguyên."}
                            </p>
                          </div>
                          {retryPrompt && (
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={sending || !status.user_has_consent}
                                onClick={() =>
                                  void handleSendMessage(retryPrompt)
                                }
                                className="min-h-11 gap-1.5 rounded-full px-4 text-xs font-semibold"
                              >
                                <RotateCcw
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span>
                                  {isEn ? "Retry request" : "Thử lại ngay"}
                                </span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={sending}
                                onClick={() => setInput(retryPrompt)}
                                className="min-h-11 gap-1.5 rounded-full px-3.5 text-xs"
                              >
                                <PencilLine
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span>
                                  {isEn
                                    ? "Edit in composer"
                                    : "Sửa lại yêu cầu"}
                                </span>
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {pendingMessage && (sending || Boolean(liveError)) && (
              <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-3 text-sm text-primary-foreground shadow-sm [overflow-wrap:anywhere]">
                {pendingMessage}
              </div>
            )}

            {(sending || liveError) && (
              <div
                className="flex min-w-0 flex-col gap-2.5 text-sm"
                aria-live="polite"
              >
                {sending && !liveText && liveSteps.length === 0 && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    {livePhase === "queued"
                      ? isEn
                        ? "Waiting for worker…"
                        : "Đang chờ xử lý…"
                      : retrying
                        ? isEn
                          ? "Reconnecting…"
                          : "Đang kết nối lại…"
                        : isEn
                          ? "Reading your request…"
                          : "Đang xử lý…"}
                  </div>
                )}
                <ToolSteps
                  steps={liveSteps}
                  running={sending}
                  locale={locale}
                />
                {liveText && <ChatText text={liveText} />}
                {liveError && (
                  <div
                    role="alert"
                    className="flex flex-col gap-2.5 rounded-2xl border border-destructive/35 bg-destructive/10 p-3.5 text-xs leading-relaxed text-foreground"
                  >
                    <div className="flex items-start gap-2">
                      <CircleAlert
                        className="mt-0.5 size-4 shrink-0 text-destructive"
                        aria-hidden="true"
                      />
                      <div className="space-y-1">
                        <p className="font-semibold text-destructive">
                          {liveError}
                        </p>
                        <p className="text-muted-foreground">
                          {isEn
                            ? "Your message is still kept safely above. You can retry immediately or edit it before resending."
                            : "Nội dung yêu cầu của bạn vẫn được giữ nguyên. Bạn có thể bấm thử lại ngay hoặc chỉnh sửa lại câu hỏi."}
                        </p>
                      </div>
                    </div>
                    {lastMessagePrompt && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={sending || !status.user_has_consent}
                          onClick={() =>
                            void handleSendMessage(lastMessagePrompt)
                          }
                          className="min-h-11 gap-1.5 rounded-full px-4 text-xs font-semibold"
                        >
                          <RotateCcw className="size-3.5" aria-hidden="true" />
                          <span>{isEn ? "Retry now" : "Thử lại ngay"}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={sending}
                          onClick={() => {
                            setInput(lastMessagePrompt);
                            setPendingMessage("");
                            setLiveError("");
                          }}
                          className="min-h-11 gap-1.5 rounded-full px-3.5 text-xs"
                        >
                          <PencilLine className="size-3.5" aria-hidden="true" />
                          <span>
                            {isEn ? "Edit in composer" : "Sửa lại yêu cầu"}
                          </span>
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Pending Human-Confirmed Drafts */}
          {pendingDrafts.length > 0 && (
            <section className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-foreground">
                  {isEn
                    ? `Drafts awaiting confirmation (${pendingDrafts.length})`
                    : `Thẻ nháp chờ bạn xác nhận (${pendingDrafts.length})`}
                </h2>
                {selectedBatchIds.size > 1 && (
                  <Button
                    type="button"
                    disabled={committingId !== null}
                    onClick={() => void handleCommitBatch()}
                    className="min-h-11 gap-1.5 rounded-full"
                  >
                    <CheckCheck className="size-4" aria-hidden="true" />
                    <span>
                      {isEn
                        ? `Save (${selectedBatchIds.size}) selected`
                        : `Lưu cùng lúc (${selectedBatchIds.size}) khoản đã chọn`}
                    </span>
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
        </div>

        {/* IME-safe Message Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSendMessage();
          }}
          className="z-10 mt-auto flex min-w-0 shrink-0 items-end gap-2 rounded-3xl border border-input/70 bg-card p-1.5 shadow-sm transition-shadow focus-within:ring-2 focus-within:ring-ring/15"
        >
          <Textarea
            ref={composerRef}
            rows={1}
            aria-label={
              isEn
                ? "Message the expense copilot"
                : "Nhập nội dung cho trợ lý chi tiêu"
            }
            disabled={
              !status.user_has_consent ||
              sending ||
              historyLoading ||
              !!historyError
            }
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
            placeholder={
              role === "viewer"
                ? isEn
                  ? "Ask about spending…"
                  : "Hỏi về chi tiêu…"
                : isEn
                  ? "Add an expense…"
                  : "Nhập khoản chi…"
            }
            className="min-h-11 max-h-40 flex-1 resize-none overflow-y-auto rounded-none border-0 bg-transparent px-3 py-3 text-base leading-5 shadow-none hover:border-transparent focus-visible:border-transparent focus-visible:bg-transparent focus-visible:outline-none"
          />
          <Button
            type="submit"
            disabled={
              !status.user_has_consent ||
              sending ||
              historyLoading ||
              !!historyError ||
              !input.trim()
            }
            size="icon"
            aria-label={isEn ? "Send message" : "Gửi tin nhắn"}
            className="size-11 shrink-0 rounded-full"
          >
            {sending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowUp className="size-5" aria-hidden="true" />
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
