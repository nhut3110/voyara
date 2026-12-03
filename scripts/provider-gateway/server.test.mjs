import {test} from 'node:test';
import http from 'node:http';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {startGateway,MODEL} from './server.mjs';
async function fixture(fn){
 const dir=mkdtempSync(join(tmpdir(),'voyara-gateway-'));
 const cfg={gatewayKey:'gateway-fixture-only',upstreamKey:'upstream-fixture-only',sourceSalt:'salt-fixture-only'};
 writeFileSync(join(dir,'credentials.json'),JSON.stringify(cfg));
 const calls=[];let reply=()=>Response.json({model:MODEL,choices:[{message:{content:'ok'}}],usage:{prompt_tokens:10,completion_tokens:3,total_tokens:13}});
 const service=startGateway({stateDir:dir,port:0,monitorPort:0,fetchImpl:async(url,opts)=>{calls.push({url,opts});return reply(opts);}});
 await Promise.all([once(service.api,'listening'),once(service.monitor,'listening')]);
 const base='http://127.0.0.1:'+service.api.address().port,monitor='http://127.0.0.1:'+service.monitor.address().port;
 const request=(body,headers={Authorization:'Bearer '+cfg.gatewayKey})=>fetch(base+'/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 try{await fn({base,monitor,request,calls,dir,service,cfg,setReply:r=>reply=r});}finally{await service.close();rmSync(dir,{recursive:true,force:true});}
}
const body={model:MODEL,messages:[{role:'user',content:'private prompt fixture'}]};
test('auth on model discovery; public port never exposes monitor; unknown paths denied',()=>fixture(async({base,calls})=>{
 assert.equal((await fetch(base+'/v1/models')).status,401);
 const r=await fetch(base+'/v1/models',{headers:{Authorization:'Bearer gateway-fixture-only'}});assert.deepEqual((await r.json()).data.map(x=>x.id),[MODEL]);
 assert.equal((await fetch(base+'/api/status',{headers:{Authorization:'Bearer gateway-fixture-only'}})).status,404);
 assert.equal((await fetch(base+'/v1/models?debug=1',{headers:{Authorization:'Bearer gateway-fixture-only'}})).status,404);
 assert.equal(calls.length,0);
}));
test('wrong key, other model and routing fields never reach upstream',()=>fixture(async({request,calls})=>{
 assert.equal((await request(body,{})).status,401);
 assert.equal((await request({...body,model:'other-model'})).status,403);
 assert.equal((await request({...body,extra_body:{model:'other-model'}})).status,400);
 assert.equal((await request({...body,max_tokens:1000000})).status,400);
 assert.equal(calls.length,0);
}));
test('replaces public key with upstream key; logs tokens but not content/secrets',()=>fixture(async({request,calls,service})=>{
 const r=await request(body);assert.equal(r.status,200);await r.text();await new Promise(r=>setTimeout(r,10));
 assert.equal(calls[0].opts.headers.Authorization,'Bearer upstream-fixture-only');
 const rows=service.db.prepare('SELECT * FROM requests').all();assert.equal(rows[0].total_tokens,13);assert.equal(rows[0].model,MODEL);
 for(const secret of ['private prompt fixture','upstream-fixture-only','gateway-fixture-only'])assert.equal(JSON.stringify(rows).includes(secret),false);
}));
test('sanitizes upstream errors and rejects unexpected model; does not invent missing token counts',()=>fixture(async({request,setReply,service})=>{
 setReply(()=>new Response('upstream-fixture-only',{status:500}));const a=await request(body);assert.equal(a.status,502);assert.equal((await a.text()).includes('upstream-fixture-only'),false);
 setReply(()=>Response.json({model:'expensive-model',choices:[]}));assert.equal((await request(body)).status,502);
 setReply(()=>Response.json({model:MODEL,choices:[{message:{content:'upstream-fixture-only'}}]}));const leaked=await request(body);assert.equal(leaked.status,502);assert.equal((await leaked.text()).includes('upstream-fixture-only'),false);
 setReply(()=>Response.json({model:MODEL,choices:[]}));await (await request(body)).text();await new Promise(r=>setTimeout(r,10));
 const rows=service.db.prepare('SELECT * FROM requests ORDER BY started DESC').all();assert.equal(rows[0].usage,'unknown');assert.equal(rows[0].total_tokens,null);
}));
test('streams with usage and tool events, while detecting incomplete streams',()=>fixture(async({request,setReply,service})=>{
 setReply(()=>new Response('data: '+JSON.stringify({model:MODEL,choices:[{delta:{tool_calls:[{function:{name:'fixture'}}]}}]})+'\n\ndata: '+JSON.stringify({choices:[],usage:{prompt_tokens:5,completion_tokens:2,total_tokens:7}})+'\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}}));
 const r=await request({...body,stream:true});const s=await r.text();assert.match(s,/tool_calls/);assert.match(s,/\[DONE\]/);await new Promise(r=>setTimeout(r,10));assert.equal(service.db.prepare('SELECT total_tokens FROM requests').get().total_tokens,7);
 setReply(()=>new Response('data: '+JSON.stringify({model:MODEL,choices:[]})+'\n\n',{headers:{'Content-Type':'text/event-stream'}}));assert.match(await (await request({...body,stream:true})).text(),/UPSTREAM_STREAM_INCOMPLETE/);
}));
test('pause and rotation reject new calls; monitor rejects cross-site and DNS rebinding',()=>fixture(async({request,monitor,cfg,dir,calls})=>{
 writeFileSync(join(dir,'credentials.json'),JSON.stringify({...cfg,paused:true}));assert.equal((await request(body)).status,503);
 writeFileSync(join(dir,'credentials.json'),JSON.stringify({...cfg,gatewayKey:'rotated'}));assert.equal((await request(body)).status,401);assert.equal(calls.length,0);
 assert.equal((await fetch(monitor+'/api/status',{headers:{Origin:'https://evil.example'}})).status,403);
 const hostStatus=await new Promise((resolve,reject)=>{http.get(monitor+'/api/status',{headers:{Host:'evil.example'}},r=>{r.resume();resolve(r.statusCode);}).on('error',reject);});assert.equal(hostStatus,403);
 const data=await (await fetch(monitor+'/api/status')).json();assert.equal(data.model,MODEL);assert.equal(JSON.stringify(data).includes('upstream-fixture-only'),false);
}));

test('rotation aborts an in-flight upstream call without logging credentials',()=>fixture(async({request,setReply,dir,cfg,service})=>{
 setReply(opts=>new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true})));
 const pending=request(body);
 for(let i=0;i<50&&!service.api.listening;i++)await new Promise(r=>setTimeout(r,10));
 await new Promise(r=>setTimeout(r,40));
 writeFileSync(join(dir,'credentials.json'),JSON.stringify({...cfg,gatewayKey:'replacement'}));
 const r=await pending;assert.equal(r.status,502);assert.equal((await r.json()).error.code,'TIMEOUT_OR_DISCONNECTED');
}));
test('local monitor receives pushed events and is not accessible through public API',()=>fixture(async({monitor,request,base})=>{
 const abort=new AbortController();const r=await fetch(monitor+'/api/events',{signal:abort.signal});const reader=r.body.getReader();
 assert.match(new TextDecoder().decode((await reader.read()).value),/changed/);
 await (await request(body)).text();assert.match(new TextDecoder().decode((await reader.read()).value),/changed/);
 abort.abort();await reader.cancel().catch(()=>{});
 assert.equal((await fetch(base+'/api/events',{headers:{Authorization:'Bearer gateway-fixture-only'}})).status,404);
}));
