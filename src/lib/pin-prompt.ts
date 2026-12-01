"use client";
export type PinPromptRequest = { message: string; setupRequired: boolean; signal?: AbortSignal };
type Handler = (request: PinPromptRequest) => Promise<string | null>;
let handler: Handler | null = null;
export function registerPinPrompt(next: Handler) {
  handler = next;
  return () => { if (handler === next) handler = null; };
}
export function requestConfirmationPin(request: PinPromptRequest): Promise<string | null> {
  if (request.signal?.aborted) return Promise.resolve(null);
  return handler ? handler(request) : Promise.resolve(null);
}
