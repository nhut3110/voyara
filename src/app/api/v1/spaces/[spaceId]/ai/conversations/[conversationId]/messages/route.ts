import { requireAiAdmission } from "@/server/ai/admission";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { enqueueAiJob } from "@/server/ai/jobs/service";
import { runBoundedAiChatTurn } from "@/server/ai/assistant";
import {
  AppError,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
  requireIdempotencyKey,
} from "@/server/http/api-response";

const messageSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  selected_attachment_ids: z.array(z.string().uuid()).max(10).optional(),
});

export async function POST(
  request: NextRequest,
  context: {
    params: Promise<{ spaceId: string; conversationId: string }>;
  },
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const idempotencyKey = requireIdempotencyKey(request);
    const { spaceId, conversationId } = await context.params;
    const { parsed, rawBody } = await readBoundedJsonBody(request, 8192);
    const body = messageSchema.parse(parsed);
    await requireAiAdmission(session.userId);
    const turn = {
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      conversationId,
      idempotencyKey,
      rawPayloadForHash: rawBody,
      userMessage: body.message,
      selectedAttachmentIds: body.selected_attachment_ids,
    };
    if (process.env.AI_BACKGROUND_JOBS_ENABLED === "true")
      return jsonSuccess(await enqueueAiJob(turn), { status: 202 });
    if (!request.headers.get("accept")?.includes("text/event-stream")) {
      return jsonSuccess(await runBoundedAiChatTurn(turn));
    }
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let open = true;
        const send = (event: unknown) => {
          if (!open) return;
          try {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
            );
          } catch {
            open = false;
          }
        };
        void runBoundedAiChatTurn({ ...turn, onEvent: send })
          .then((result) => send({ type: "done", result }))
          .catch((error) =>
            send({
              type: "error",
              code: error instanceof AppError ? error.code : "AI_TURN_FAILED",
              safe_to_retry: error instanceof AppError && error.extra?.safe_to_retry === true,
              message:
                error instanceof AppError
                  ? error.message
                  : "Không thể hoàn tất lượt trả lời. Vui lòng thử lại.",
              retry_after:
                error instanceof AppError ? error.retryAfterSeconds : undefined,
            }),
          )
          .finally(() => {
            if (open) {
              try {
                controller.close();
              } catch {
                /* disconnected */
              }
            }
          });
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "private, no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}

export const maxDuration = 240;
