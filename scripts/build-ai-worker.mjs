import {build} from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
fs.mkdirSync('.ai-worker',{recursive:true});
await build({entryPoints:['src/server/ai/jobs/worker-entry.ts'],outfile:'.ai-worker/worker.cjs',bundle:true,platform:'node',target:'node22',format:'cjs',packages:'external',alias:{'@':path.resolve('src'),'server-only':path.resolve('tests/shims/server-only.ts')},logLevel:'warning'});
console.log('AI worker bundled. Start: npm run ai:worker');
