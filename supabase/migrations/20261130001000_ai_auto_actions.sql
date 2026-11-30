-- Owners opt in to automatic execution per space.
ALTER TABLE public.space_ai_settings
  ADD COLUMN IF NOT EXISTS auto_execute boolean NOT NULL DEFAULT false;
ALTER TABLE public.ai_messages DROP CONSTRAINT IF EXISTS ai_messages_tool_trace_array;
ALTER TABLE public.ai_messages ADD CONSTRAINT ai_messages_tool_trace_array CHECK (jsonb_typeof(tool_trace) = 'array' AND jsonb_array_length(tool_trace) <= 18);
