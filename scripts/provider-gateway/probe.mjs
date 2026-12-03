import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {MODEL} from './server.mjs';
const log=readFileSync('.provider-gateway/tunnel.log','utf8');
const urls=[...log.matchAll(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/g)];
if(!urls.length)throw new Error('Tunnel URL not ready');
const origin=urls.at(-1)[0];
execFileSync(process.execPath,['scripts/provider-gateway/cli.mjs','set-url',origin]);
const c=JSON.parse(readFileSync('.provider-gateway/credentials.json','utf8'));
const auth={Authorization:'Bearer '+c.gatewayKey};
const get=async(path,headers={})=>fetch(origin+path,{headers,signal:AbortSignal.timeout(30000)});
const post=async(body)=>fetch(origin+'/v1/chat/completions',{method:'POST',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(180000)});
const models=await get('/v1/models',auth);const data=await models.json();console.log(JSON.stringify({public_models_status:models.status,models:data.data?.map(x=>x.id)}));
console.log(JSON.stringify({missing_key:(await get('/v1/models')).status,monitor_public:(await get('/api/status',auth)).status}));
const denied=await post({model:'expensive-unapproved-model',messages:[{role:'user',content:'OK'}]});console.log(JSON.stringify({other_model:denied.status}));await denied.body?.cancel();
for(const stream of [false,true]){
 const at=Date.now();const r=await post({model:MODEL,messages:[{role:'user',content:'Reply with OK only.'}],max_tokens:64,stream});const text=await r.text();
 const events=stream?text.split('\n').filter(l=>l.startsWith('data: {')).map(l=>JSON.parse(l.slice(6))):[];
 const json=stream?null:JSON.parse(text);
 console.log(JSON.stringify({stream,status:r.status,milliseconds:Date.now()-at,finished:stream?text.includes('[DONE]'):!!json?.choices,usage:stream?events.find(e=>e.usage)?.usage:json?.usage,error_code:stream?events.find(e=>e.error)?.error?.code:json?.error?.code}));
}
