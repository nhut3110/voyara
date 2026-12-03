import {describe,it,expect,vi} from 'vitest';
vi.mock('@/server/env',()=>({getServerEnv:()=>({cursorSigningKey:Buffer.alloc(32,7),aiDefault:{configVersion:'v1'}})}));
import {aiConsentToken,publicAiStatus,publicSavedAiSettings} from '@/server/ai/provider-privacy';
import type {ResolvedSpaceAiRuntime} from '@/server/ai/settings';
const actor={userId:'owner',spaceId:'space'};
const status={mode:'custom',available:true,source:'space_custom',providerOrigin:'https://secret.example',baseUrl:'https://secret.example/private/v1',modelId:'model',settingsVersion:1,userHasConsent:false,requiredConsentOrigins:['https://secret.example','https://safety.example']} as ResolvedSpaceAiRuntime;
describe('Write-only provider endpoint wire contract',()=>{
 it('serializes only opaque actor/space/config-bound consent tokens, with no origin/path',()=>{
  const data=publicAiStatus(status,actor),wire=JSON.stringify(data);expect(data.consent_tokens).toHaveLength(2);
  expect(wire).not.toMatch(/secret\.example|safety\.example|private\/v1|provider_origin|base_url/);
  const token=aiConsentToken(actor,status,status.providerOrigin!);expect(token).toMatch(/^[a-f0-9]{64}$/);
  for(const next of [{userId:'other',spaceId:'space'},{userId:'owner',spaceId:'other'}])expect(aiConsentToken(next,status,status.providerOrigin!)).not.toBe(token);
  expect(aiConsentToken(actor,{...status,settingsVersion:2},status.providerOrigin!)).not.toBe(token);
 });
 it('does not return saved endpoints even if DB result has unexpected sensitive fields',()=>{
  const wire=JSON.stringify(publicSavedAiSettings({mode:'custom',base_url:status.baseUrl,api_key:'fixture-key',selected_model_id:'secret.example/model',version:1},status.baseUrl!));
  expect(wire).not.toMatch(/secret\.example|private\/v1|fixture-key|api_key|base_url/);
 });
});
