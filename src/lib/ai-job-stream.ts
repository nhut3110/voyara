"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { apiFetch } from "@/lib/api-client";
type JobEvent = { sequence: number; event: Record<string, unknown> };
type Snapshot = {
  status: string;
  next_sequence: number;
  events: JobEvent[];
  topic: string;
};
/** Replays durable events, then follows a private actor-scoped WebSocket. No HTTP polling. */
export function followAiJobAsResponse(
  spaceId: string,
  jobId: string,
  signal?: AbortSignal,
): Response {
  let client: SupabaseClient | undefined,
    closed = false,
    last = 0,
    repairing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pending = new Map<number, Record<string, unknown>>();
  const encoder = new TextEncoder();
  const cleanup = () => {
    closed = true;
    clearTimeout(timer);
    void client?.removeAllChannels();
  };
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const fail = (error: unknown) => {
        if (closed) return;
        cleanup();
        controller.error(error);
      };
      const emit = (event: Record<string, unknown>) => {
        if (closed) return;
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
        );
      };
      const ingest = (entry: JobEvent) => {
        if (
          closed ||
          !Number.isInteger(entry.sequence) ||
          entry.sequence <= last ||
          entry.sequence > 100000 ||
          !entry.event ||
          typeof entry.event.type !== "string"
        )
          return;
        pending.set(entry.sequence, entry.event);
        while (pending.has(last + 1) && !closed) {
          last++;
          const event = pending.get(last)!;
          pending.delete(last);
          emit(event);
          if (event.type === "done" || event.type === "error") {
            cleanup();
            controller.close();
          }
        }
      };
      const snapshot = async () => {
        if (repairing || closed) return;
        repairing = true;
        try {
          for (let page = 0; page < 400 && !closed; page++) {
            const data = await apiFetch<Snapshot>(
              `/api/v1/spaces/${spaceId}/ai/jobs/${jobId}?after=${last}`,
              { signal },
            );
            const before = last;
            for (const entry of data.events) ingest(entry);
            if (closed) break;
            if (!data.events.length && ["completed", "failed", "interrupted"].includes(data.status)) {
              emit({type:"error",code:"AI_REPLAY_CLEARED",message:"Lượt AI đã kết thúc. Kiểm tra lịch sử và khoản chi đã lưu trước khi gửi lại."});
              cleanup();
              controller.close();
              break;
            }
            if (data.next_sequence <= last) break;
            if (before === last)
              throw new Error(
                "Không đọc lại được tiến trình AI. Mở lại hội thoại để tiếp tục theo dõi.",
              );
          }
        } finally {
          repairing = false;
        }
      };
      const abort = () =>
        fail(new Error("Đã ngắt theo dõi; AI vẫn xử lý ở nền."));
      signal?.addEventListener("abort", abort, { once: true });
      timer = setTimeout(
        () =>
          fail(
            new Error(
              "Hết thời gian theo dõi. Mở lại hội thoại để đọc tiến trình và kết quả đã lưu.",
            ),
          ),
        30 * 60 * 1000,
      );
      void (async () => {
        const grant = await apiFetch<{
          url: string;
          publishable_key: string;
          access_token: string;
          user_id: string;
        }>(`/api/v1/spaces/${spaceId}/realtime`, {
          method: "POST",
          body: {},
          signal,
        });
        if (closed) return;
        client = createClient(grant.url, grant.publishable_key, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
        });
        await client.realtime.setAuth(grant.access_token);
        client
          .channel(`voyara-ai:${spaceId}:${grant.user_id}`, {
            config: { private: true },
          })
          .on("broadcast", { event: "ai-job" }, (message) => {
            const payload = message.payload as JobEvent & { job_id?: string };
            if (payload.job_id !== jobId) return;
            if (payload.event?.type === "snapshot_required") {
              void snapshot().catch(fail);
              return;
            }
            ingest(payload);
            if (!closed && pending.size) void snapshot().catch(fail);
          })
          .subscribe((status) => {
            if (status === "SUBSCRIBED") void snapshot().catch(fail);
            else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT")
              emit({ type: "status", status: "retrying" });
          });
        emit({ type: "status", status: "queued" });
        await snapshot();
      })().catch(fail);
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream" },
  });
}
export type AssistantStreamEvent = {
  type: string;
  code?: string;
  safe_to_retry?: boolean;
  text?: string;
  name?: string;
  status?: string;
  message?: string;
  retry_after?: number;
};
export async function consumeAiEvents(
  response: Response,
  onEvent: (event: AssistantStreamEvent) => void,
) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Empty AI response");
  const decoder = new TextDecoder();
  let buffer = "",
    finished = false;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      buffer += decoder.decode(next.value, { stream: true });
      if (buffer.length > 262144)
        throw new Error("AI response exceeded size limit");
      let boundary: number;
      while ((boundary = buffer.indexOf("\n\n")) >= 0) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const line = frame
          .split("\n")
          .find((item) => item.startsWith("data: "));
        if (!line) continue;
        const event = JSON.parse(line.slice(6)) as AssistantStreamEvent;
        onEvent(event);
        if (event.type === "error") throw new Error(event.message || "Lượt AI đã dừng. Kiểm tra hội thoại trước khi gửi lại.");
        if (event.type === "done") finished = true;
      }
    }
    if (!finished)
      throw new Error("Kết nối bị ngắt. Kết quả vẫn được lưu ở hội thoại.");
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
