import "server-only";
import type { KeyRing } from "@/server/security/crypto";
/** Dedicated delegated-job encryption; never share the login/session root with compute. */
export function getAiJobKeyRing(): KeyRing {
  const activeVersion=process.env.AI_JOB_ACTIVE_KEY_VERSION?.trim();
  const raw=JSON.parse(process.env.AI_JOB_KEYS_JSON ?? '{}') as Record<string,string>;
  if (!activeVersion || !raw[activeVersion]) throw new Error('AI_JOB_KEYS_NOT_CONFIGURED');
  const keys=Object.fromEntries(Object.entries(raw).map(([v,k])=>{const bytes=Buffer.from(k,'base64');if(bytes.length!==32)throw new Error('AI_JOB_KEYS_INVALID');return [v,bytes];}));
  return {activeVersion,keys};
}
