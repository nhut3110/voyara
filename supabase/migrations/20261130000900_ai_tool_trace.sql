-- Only bounded, non-sensitive tool names and states; existing ai_messages RLS remains in force.
ALTER TABLE public.ai_messages ADD COLUMN IF NOT EXISTS tool_trace jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.ai_messages DROP CONSTRAINT IF EXISTS ai_messages_tool_trace_array;
ALTER TABLE public.ai_messages ADD CONSTRAINT ai_messages_tool_trace_array CHECK (jsonb_typeof(tool_trace) = 'array' AND jsonb_array_length(tool_trace) <= 8);
