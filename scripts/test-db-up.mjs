import { execFileSync } from 'node:child_process';
let existing;
try { existing = JSON.parse(execFileSync('docker', ['inspect', 'voyara-local-test-pg'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0]; } catch { /* No legacy fixture container. */ }
if (existing) {
  const bindings = existing.HostConfig?.PortBindings?.['5432/tcp'] || [];
  const safe = existing.Config?.Image === 'postgres:15-alpine' && existing.Config?.Env?.includes('POSTGRES_DB=voyara_test') && bindings.some(binding => binding.HostIp === '127.0.0.1' && binding.HostPort === '55439');
  if (!safe) throw new Error('Existing fixture container does not match Voyara test isolation configuration; refusing to touch it.');
  if (!existing.State?.Running) execFileSync('docker', ['start', 'voyara-local-test-pg'], { stdio: 'inherit' });
  console.log('Using isolated fixture container voyara-local-test-pg at 127.0.0.1:55439/voyara_test.');
} else execFileSync('docker', ['compose', '-f', 'compose.test.yml', 'up', '-d', '--wait'], { stdio: 'inherit' });
