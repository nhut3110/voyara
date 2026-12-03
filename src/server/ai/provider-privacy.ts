import "server-only";
import {createHmac} from "node:crypto";
import {getServerEnv} from "@/server/env";
import type {ResolvedSpaceAiRuntime} from "./settings";
import {containsProtectedAiValue,providerPrivateValues} from "./sensitive-values";

export function aiConsentToken(actor:{userId:string;spaceId:string},status:ResolvedSpaceAiRuntime,origin:string) {
 const env=getServerEnv();
 return createHmac('sha256',env.cursorSigningKey).update(JSON.stringify(['ai-consent-v2',actor.userId,actor.spaceId,status.settingsVersion,env.aiDefault.configVersion,origin])).digest('hex');
}
export function publicAiStatus(status:ResolvedSpaceAiRuntime,actor:{userId:string;spaceId:string}) {
 return {mode:status.mode,available:status.available,unavailable_reason:status.unavailableReason,source:status.source,
   model_id:status.modelId&&status.baseUrl?hiddenProviderMetadata(status.modelId,status.baseUrl):status.modelId,
   user_has_consent:status.userHasConsent,consent_tokens:(status.requiredConsentOrigins??[]).map(origin=>aiConsentToken(actor,status,origin))};
}
export function hiddenProviderMetadata(value:string,baseUrl:string) {
 return containsProtectedAiValue(value,providerPrivateValues(baseUrl))?'[Đã ẩn]':value;
}
export function publicSavedAiSettings(saved:Record<string,unknown>,baseUrl:string) {
 return {mode:saved.mode,provider_registry_id:typeof saved.provider_registry_id==='string'?hiddenProviderMetadata(saved.provider_registry_id,baseUrl):null,
 selected_model_id:typeof saved.selected_model_id==='string'?hiddenProviderMetadata(saved.selected_model_id,baseUrl):null,
 allow_editors:saved.allow_editors,daily_turn_limit:saved.daily_turn_limit,last_tested_at:saved.last_tested_at,key_present:saved.key_present,version:saved.version};
}
