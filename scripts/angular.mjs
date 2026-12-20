import { spawnSync } from 'node:child_process';
import { loadEnvFile } from 'node:process';
import { buildWorker } from './pwa-build.js';

try { loadEnvFile('.env.local'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const [command, ...args] = process.argv.slice(2);
const clientId = process.env['GOOGLE_DRIVE_CLIENT_ID'] ?? process.env['VITE_GOOGLE_DRIVE_CLIENT_ID'] ?? '';
const define = command === 'build' || command === 'serve'
  ? ['--define', `GOOGLE_DRIVE_CLIENT_ID=${JSON.stringify(clientId)}`] : [];
const result = spawnSync(process.execPath, [
  'node_modules/@angular/cli/bin/ng.js', command,
  ...define, ...args
], {
  stdio: 'inherit',
  // Use the built-in cache backend to avoid the native LMDB binding on Node 26.
  env: { ...process.env, NG_BUILD_CACHE_STORE: process.env['NG_BUILD_CACHE_STORE'] ?? 'sqlite' }
});

if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
if (command === 'build') await buildWorker('dist');
