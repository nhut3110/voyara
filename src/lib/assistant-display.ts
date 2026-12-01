/** Technical model output is not a user-facing answer or an execution receipt. */
export function hasTechnicalAssistantPayload(text: string) {
  return /```|(?:^|\n)\s*[\[{]\s*(?:["\[{]|$)|["'][a-zA-Z_][a-zA-Z0-9_]*["']\s*:|\b(?:tool_calls?|function_call|propose_expense(?:_batch|_update|_delete)?|get_space_context|amount_foreign_minor|quote_grant_id|rawPayload|request_id)\b/i.test(
    text,
  );
}
export function userFacingAssistantText(text: string, fallback: string) {
  return hasTechnicalAssistantPayload(text) ? fallback : text;
}

export function hasUnverifiedWriteReceipt(text:string){return /^(?:(?:mình|tôi)\s+)?đã\s+(?:lưu|thêm|xóa|sửa|cập nhật)|^(?:I(?:'ve| have)?\s+)?(?:saved|added|deleted|updated)\b/i.test(text.trim());}
