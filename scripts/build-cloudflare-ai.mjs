import {build} from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import standaloneCode from 'ajv/dist/standalone/index.js';
const output = '.ai-worker';
fs.mkdirSync(output,{recursive:true});
const contract = JSON.parse(fs.readFileSync('docs/contracts/ai-tools.json','utf8'));
const ajv = new Ajv({allErrors:true,strict:false,coerceTypes:false,allowUnionTypes:true,code:{source:true,esm:true}});
addFormats(ajv);
const exports = {};
contract.forEach((entry,i)=>{const id=`tool${i}`;ajv.addSchema(entry.function.parameters,id);exports[id]=id;});
fs.writeFileSync(`${output}/validators.mjs`,standaloneCode(ajv,exports));
fs.writeFileSync(`${output}/validators-map.mjs`, `import * as validators from './validators.mjs';\nexport const VALIDATORS = new Map(${JSON.stringify(contract.map((e,i)=>[e.function.name,`tool${i}`]))}.map(([name,id])=>[name,validators[id]]));`);
const raw = fs.readFileSync('docs/prompts/system.md','utf8');
const prompt = [raw.includes('---')?raw.slice(raw.indexOf('---')+3).trim():raw.trim(),...['expense','ledger'].map(name=>fs.readFileSync(`docs/prompts/skills/${name}.md`,'utf8'))].join('\n\n');
fs.writeFileSync(`${output}/prompt.mjs`,`export function loadCanonicalSystemPrompt(){return ${JSON.stringify(prompt)};}`);
const http = fs.readFileSync('src/server/http/api-response.ts','utf8');
fs.writeFileSync(`${output}/http.ts`, 'import crypto from "node:crypto";\n'+http.slice(http.indexOf('export class AppError'),http.indexOf('export function jsonSuccess')));
const aliases = {
  '@/server/db/private-pg':'deploy/cloudflare/database.ts',
  '@/server/http/api-response':`${output}/http.ts`,
  '@/server/integrations/google-sheets/schedule':'deploy/cloudflare/sheets.ts',
  'server-only':'tests/shims/server-only.ts',
};
await build({entryPoints:['deploy/cloudflare/entry.mjs'],outfile:`${output}/cloudflare.mjs`,bundle:true,platform:'node',target:'es2022',format:'esm',banner:{js:'import { createRequire } from "node:module"; const require = createRequire("/");'},minify:true,conditions:['workerd'],external:['node:*','cloudflare:*'],alias:Object.fromEntries(Object.entries(aliases).map(([k,v])=>[k,path.resolve(v)])),plugins:[{name:'worker-adapters',setup(b){b.onLoad({filter:/node_modules\/pg\/lib\/stream\.js$/},()=>({contents:fs.readFileSync('deploy/cloudflare/pg-stream.cjs','utf8'),loader:'js'}));b.onLoad({filter:/src\/server\/ai\/(system-prompt|tool-validators-runtime|provider-fetch)\.ts$/},args=>{const name=path.basename(args.path);const source=name==='system-prompt.ts'?`${output}/prompt.mjs`:name==='tool-validators-runtime.ts'?`${output}/validators-map.mjs`:'deploy/cloudflare/provider-fetch.ts';return {contents:fs.readFileSync(source,'utf8'),resolveDir:path.dirname(path.resolve(source)),loader:name==='provider-fetch.ts'?'ts':'js'};});}}],logLevel:'warning'});
console.log('Cloudflare AI bundle built with static prompt and precompiled tool validators.');
