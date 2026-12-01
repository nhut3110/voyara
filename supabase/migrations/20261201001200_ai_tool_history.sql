-- A turn may use more tools than the former fixed 18-entry history limit.
ALTER TABLE public.ai_messages DROP CONSTRAINT IF EXISTS ai_messages_tool_trace_array;
ALTER TABLE public.ai_messages ADD CONSTRAINT ai_messages_tool_trace_array CHECK (jsonb_typeof(tool_trace) = 'array');
