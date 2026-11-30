import net from 'node:net';
import { spawn } from 'node:child_process';
const https = process.argv.includes('--https');
const port = Number(process.env.VOYARA_DEV_PORT || 3100);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('VOYARA_DEV_PORT must be an integer between 1024 and 65535');
const origin = `${https ? 'https' : 'http'}://localhost:${port}`;
const probe = net.createServer();
await new Promise((resolve, reject) => {
  probe.once('error', reject);
  probe.listen(port, '127.0.0.1', () => probe.close(resolve));
}).catch(() => {
  console.error(`Cổng ${port} đang được dùng. Dừng đúng server cũ hoặc chọn VOYARA_DEV_PORT và allowlist callback tương ứng; không tự chuyển cổng.`);
  process.exit(1);
});
console.log(`Voyara local: ${origin}\nGoogle/Supabase phải allowlist chính xác: ${origin}/auth/callback`);
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', '--hostname', 'localhost', '--port', String(port), ...(https ? ['--experimental-https'] : [])], {
  stdio: 'inherit',
  env: { ...process.env, APP_ENV: 'development', NEXT_PUBLIC_APP_ENV: 'development', APP_ORIGIN: origin },
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 0));
