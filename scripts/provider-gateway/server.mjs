import http from 'node:http';
import {createHash, createHmac, timingSafeEqual, randomUUID} from 'node:crypto';
import {readFileSync, mkdirSync, chmodSync, existsSync} from 'node:fs';
import {resolve, join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
export const MODEL='wkm-ai/gpt-6-luna';
const FIELDS=new Set(['model','messages','stream','stream_options','temperature','top_p','max_tokens','max_completion_tokens','tools','tool_choice','parallel_tool_calls','reasoning_effort','response_format','stop','presence_penalty','frequency_penalty','seed']);
const equal=(a,b)=>timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest());
const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=1e9?v:null;
export function startGateway({stateDir=resolve('.provider-gateway'),port=20129,monitorPort=20130,upstream='http://127.0.0.1:20128/v1',fetchImpl=fetch}={}) {
  mkdirSync(stateDir,{recursive:true,mode:0o700});chmodSync(stateDir,0o700);
  const configPath=join(stateDir,'credentials.json');
  const config=()=>JSON.parse(readFileSync(configPath,'utf8'));
  config();
  const db=new DatabaseSync(join(stateDir,'usage.sqlite'));
  chmodSync(join(stateDir,'usage.sqlite'),0o600);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY,started INTEGER NOT NULL,path TEXT NOT NULL,model TEXT,status INTEGER,duration_ms INTEGER,prompt_tokens INTEGER,completion_tokens INTEGER,total_tokens INTEGER,usage TEXT,error TEXT,source TEXT);
    CREATE INDEX IF NOT EXISTS requests_started ON requests(started);`);
  const prune=()=>{db.prepare('DELETE FROM requests WHERE started<?').run(Date.now()-3*86400000);db.exec('DELETE FROM requests WHERE id IN (SELECT id FROM requests ORDER BY started DESC LIMIT -1 OFFSET 20000)');};
  prune();
  const janitor=setInterval(prune,60000);janitor.unref();
  const subscribers=new Set();
  const notify=()=>{for(const res of subscribers)if(!res.destroyed)res.write('data: {"type":"changed"}\n\n');};
  let active=0,bucketAt=Date.now(),accepted=0,all=0;
  const running=new Set();let lastKey=config().gatewayKey,lastPaused=!!config().paused;
  const revoker=setInterval(()=>{try{const c=config();if(c.paused||c.gatewayKey!==lastKey)for(const controller of running)controller.abort();if(c.gatewayKey!==lastKey||!!c.paused!==lastPaused)notify();lastKey=c.gatewayKey;lastPaused=!!c.paused;}catch{for(const controller of running)controller.abort();}},500);revoker.unref();
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
  const send=(res,status,obj)=>{if(res.destroyed||res.writableEnded)return;res.writeHead(status,{...headers,'Content-Type':'application/json'});res.end(JSON.stringify(obj));};
  const api=http.createServer(async(req,res)=>{
    const started=Date.now(),id=randomUUID();let model=null,usage=null,error=null,logged=false,source=null;
    const c=config();
    const path=req.url==='/v1/models'?'models':req.url==='/v1/chat/completions'?'chat':'blocked';
    // Never retain raw URLs, user agents, prompts, authorization headers or provider errors.
    const ip=String(req.headers['cf-connecting-ip']||req.socket.remoteAddress||'');
    source=createHmac('sha256',c.sourceSalt).update(ip).digest('hex').slice(0,12);
    const log=()=>{if(logged)return;logged=true;if(all>600&&error==='GATEWAY_RATE_LIMIT')return;try{db.prepare('INSERT INTO requests VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id,started,path,model,res.statusCode,Date.now()-started,usage?.prompt_tokens??null,usage?.completion_tokens??null,usage?.total_tokens??null,usage?'reported':'unknown',error,source);notify();}catch{console.error('GATEWAY_USAGE_WRITE_FAILED');}};
    res.on('finish',log);res.on('close',()=>{if(!res.writableFinished){error||='CLIENT_DISCONNECTED';res.statusCode=499;}log();});
    const fail=(status,code)=>{error=code;send(res,status,{error:{code,message:code},request_id:id});};
    if(Date.now()-bucketAt>=60000){bucketAt=Date.now();accepted=0;all=0;}
    if(++all>600){fail(429,'GATEWAY_RATE_LIMIT');return;}
    const authorization=req.headers.authorization||'';
    if(!equal(authorization,`Bearer ${c.gatewayKey}`)){fail(401,'UNAUTHORIZED');return;}
    if(c.paused){fail(503,'GATEWAY_PAUSED');return;}
    if(req.method==='GET'&&path==='models'){
      model=MODEL;send(res,200,{object:'list',data:[{id:MODEL,object:'model',owned_by:'local'}]});return;
    }
    if(req.method!=='POST'||path!=='chat'){fail(404,'NOT_FOUND');return;}
    if(!String(req.headers['content-type']||'').toLowerCase().startsWith('application/json')){fail(415,'JSON_REQUIRED');return;}
    if(active>=3||accepted>=60){fail(429,'GATEWAY_RATE_LIMIT');return;}
    let body,bytes=0;
    try{const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>524288){fail(413,'BODY_TOO_LARGE');req.resume();return;}chunks.push(chunk);}body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail(400,'INVALID_JSON');return;}
    if(!body||typeof body!=='object'||Array.isArray(body)){fail(400,'INVALID_REQUEST');return;}
    if(body.model!==MODEL){model='blocked';fail(403,'MODEL_NOT_ALLOWED');return;}
    model=MODEL;
    if(Object.keys(body).some(k=>!FIELDS.has(k))){fail(400,'UNSUPPORTED_FIELD');return;}
    if(!Array.isArray(body.messages)||!body.messages.length||body.messages.length>200||body.messages.some(m=>!m||!['system','developer','user','assistant','tool'].includes(m.role))){fail(400,'INVALID_MESSAGES');return;}
    if(body.stream!==undefined&&typeof body.stream!=='boolean'){fail(400,'INVALID_STREAM');return;}
    for(const field of ['max_tokens','max_completion_tokens'])if(body[field]!==undefined&&(!Number.isInteger(body[field])||body[field]<1||body[field]>8192)){fail(400,'INVALID_TOKEN_LIMIT');return;}
    if(body.max_tokens===undefined&&body.max_completion_tokens===undefined)body.max_tokens=4096;
    if(body.stream)body.stream_options={include_usage:true};
    accepted++;active++;notify();
    const abort=new AbortController();running.add(abort);
    const timer=setTimeout(()=>abort.abort(),240000);
    const disconnect=()=>{if(!res.writableFinished)abort.abort();};res.on('close',disconnect);
    const captureUsage=u=>{if(!u||typeof u!=='object')return;const prompt=count(u.prompt_tokens??u.input_tokens),completion=count(u.completion_tokens??u.output_tokens);const total=count(u.total_tokens)??(prompt!==null&&completion!==null?prompt+completion:null);if(total!==null)usage={prompt_tokens:prompt,completion_tokens:completion,total_tokens:total};};
    const sanitize=data=>{
      if(!data||typeof data!=='object'||data.error)throw new Error('UPSTREAM_RESPONSE_INVALID');
      const wire=JSON.stringify(data);if([c.upstreamKey,c.gatewayKey,upstream].some(v=>v&&wire.includes(v)))throw new Error('UPSTREAM_RESPONSE_INVALID');
      if(data.model&&![MODEL,'gpt-6-luna'].includes(data.model))throw new Error('UPSTREAM_MODEL_MISMATCH');
      captureUsage(data.usage);
      // Allow only standard completion envelope; never forward debug/routing metadata.
      return Object.fromEntries(['id','object','created','model','choices','usage'].filter(k=>Object.hasOwn(data,k)).map(k=>[k,k==='model'?MODEL:k==='id'?`chatcmpl-${id}`:data[k]]));
    };
    try{
      const r=await fetchImpl(`${upstream}/chat/completions`,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','Authorization':`Bearer ${c.upstreamKey}`},body:JSON.stringify(body),signal:abort.signal});
      if(!r.ok){await r.body?.cancel();fail(502,'UPSTREAM_REJECTED');return;}
      if(!body.stream){
        const raw=await readBounded(r.body,2*1024*1024);const data=sanitize(JSON.parse(raw));send(res,200,data);
      }else{
        const type=r.headers.get('content-type')||'';
        if(!type.includes('text/event-stream'))throw new Error('UPSTREAM_RESPONSE_INVALID');
        let buffer='',complete=false;const decoder=new TextDecoder();
        const write=async text=>{if(res.destroyed)throw new Error('CLIENT_DISCONNECTED');if(!res.headersSent)res.writeHead(200,{...headers,'Content-Type':'text/event-stream','X-Accel-Buffering':'no'});if(!res.write(text))await once(res,'drain',{signal:abort.signal});};
        for await(const chunk of r.body){
          buffer+=decoder.decode(chunk,{stream:true}).replace(/\r/g,'');
          if(buffer.length>262144)throw new Error('UPSTREAM_FRAME_TOO_LARGE');
          let end;
          while((end=buffer.indexOf('\n\n'))>=0){
            const frame=buffer.slice(0,end);buffer=buffer.slice(end+2);
            const data=frame.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');
            if(!data)continue;
            if(data==='[DONE]'){complete=true;await write('data: [DONE]\n\n');continue;}
            if(complete)throw new Error('UPSTREAM_RESPONSE_INVALID');
            await write(`data: ${JSON.stringify(sanitize(JSON.parse(data)))}\n\n`);
          }
        }
        if(!complete)throw new Error('UPSTREAM_STREAM_INCOMPLETE');
        res.end();
      }
    }catch(e){
      error=abort.signal.aborted?'TIMEOUT_OR_DISCONNECTED':(['UPSTREAM_MODEL_MISMATCH','UPSTREAM_STREAM_INCOMPLETE'].includes(e?.message)?e.message:'UPSTREAM_FAILED');
      if(res.headersSent){if(!res.destroyed)res.end(`data: ${JSON.stringify({error:{code:error,message:'Provider request interrupted'}})}\n\n`);}
      else fail(502,error);
    }finally{clearTimeout(timer);running.delete(abort);active--;res.off('close',disconnect);}
  });
  api.requestTimeout=30000;api.headersTimeout=10000;api.maxHeadersCount=32;
  const monitor=http.createServer((req,res)=>{
    const host=req.headers.host;
    if(![`127.0.0.1:${monitor.address()?.port}`,`localhost:${monitor.address()?.port}`].includes(host)||req.method!=='GET'||(req.headers.origin&&!['http://'+host].includes(req.headers.origin))){send(res,403,{error:'LOCAL_ONLY'});return;}
    const c=config();
    if(req.url==='/api/events'){
      if(subscribers.size>=8){send(res,429,{error:'MONITOR_CONNECTION_LIMIT'});return;}
      res.writeHead(200,{...headers,'Content-Type':'text/event-stream'});res.write('data: {"type":"changed"}\n\n');subscribers.add(res);
      const keepalive=setInterval(()=>{if(!res.destroyed)res.write(': alive\n\n');},20000);keepalive.unref();
      res.on('close',()=>{subscribers.delete(res);clearInterval(keepalive);});return;
    }
    if(req.url==='/api/status'){
      const rows=db.prepare('SELECT * FROM requests ORDER BY started DESC LIMIT 150').all();
      const totals=db.prepare(`SELECT count(*) requests,sum(CASE WHEN status>=400 OR error IS NOT NULL THEN 1 ELSE 0 END) errors,sum(CASE WHEN path='chat' AND status<400 AND error IS NULL AND usage='unknown' THEN 1 ELSE 0 END) unknown_usage,coalesce(sum(prompt_tokens),0) prompt_tokens,coalesce(sum(completion_tokens),0) completion_tokens,coalesce(sum(total_tokens),0) total_tokens FROM requests WHERE started>?`).get(Date.now()-86400000);
      const hourly=db.prepare('SELECT CAST(started/3600000 AS INTEGER)*3600000 hour,count(*) requests,coalesce(sum(total_tokens),0) tokens FROM requests WHERE started>? GROUP BY hour ORDER BY hour').all(Date.now()-86400000);
      send(res,200,{model:MODEL,paused:!!c.paused,active,public_url:c.publicUrl||null,totals,hourly,rows,retention_days:3});return;
    }
    if(req.url==='/'||req.url==='/monitor.js'||req.url==='/monitor.css'){
      const file=req.url==='/'?'index.html':req.url.slice(1);const target=join(stateDir,'ui',file);
      if(!existsSync(target)){send(res,503,{error:'BUILD_MONITOR_FIRST'});return;}
      res.writeHead(200,{...headers,'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',
        'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});res.end(readFileSync(target));return;
    }
    send(res,404,{error:'NOT_FOUND'});
  });
  api.listen(port,'127.0.0.1');monitor.listen(monitorPort,'127.0.0.1');
  return {api,monitor,db,close:async()=>{clearInterval(janitor);clearInterval(revoker);for(const res of subscribers)res.end();for(const controller of running)controller.abort();await Promise.all([new Promise(r=>api.close(r)),new Promise(r=>monitor.close(r))]);db.close();}};
}
async function readBounded(body,max){let size=0;const chunks=[];for await(const chunk of body){size+=chunk.length;if(size>max)throw new Error('UPSTREAM_TOO_LARGE');chunks.push(chunk);}return Buffer.concat(chunks).toString('utf8');}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename)){
  const service=startGateway();console.log('Gateway: 127.0.0.1:20129; local monitor: http://127.0.0.1:20130');
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{void service.close().then(()=>process.exit());});
}
