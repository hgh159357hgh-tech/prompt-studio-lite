import { closeSync, mkdirSync, openSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const port = process.env.PROMPT_STUDIO_LITE_PORT || '43139';
const localUrl = `http://127.0.0.1:${port}`;
const rootDir = fileURLToPath(new URL('./', import.meta.url));
const logDir = join(rootDir, 'lite-data', 'logs');
const localInstanceKey = root => createHash('sha256').update(process.platform==='win32' ? resolve(root).toLowerCase() : resolve(root)).digest('hex').slice(0,16);
const instance = localInstanceKey(rootDir);

async function checkPort() {
  let response;
  try { response=await fetch(localUrl+'/api/health',{ signal:AbortSignal.timeout(900) }); }
  catch(e) { return e.cause?.code==='ECONNREFUSED'?'closed':'occupied'; }
  if(!response.ok) return 'occupied';
  try {
    const info=await response.json();
    return info.app==='Prompt-Studio-Lite'&&info.instance===instance?'ours':'occupied';
  } catch { return 'occupied'; }
}
const initial=await checkPort();
if(initial==='occupied') {
  console.error('Port '+port+' is already in use by another copy or service. Close it, or set PROMPT_STUDIO_LITE_PORT to an unused port.');
  process.exit(1);
}
if(initial!=='ours') {
  mkdirSync(logDir, { recursive: true });
  const outFd = openSync(join(logDir, 'node-stdout.log'), 'a');
  const errFd = openSync(join(logDir, 'node-stderr.log'), 'a');
  try {
    const child = spawn(process.execPath, [fileURLToPath(new URL('./server.mjs', import.meta.url))], {
      detached: true,
      stdio: ['ignore', outFd, errFd],
      windowsHide: true,
      env: { ...process.env, PROMPT_STUDIO_LITE_PORT: port },
    });
    child.unref();
  } finally {
    closeSync(outFd);
    closeSync(errFd);
  }
  for (let attempts = 0; attempts < 25; attempts++) {
    await delay(200);
    if ((await checkPort())==='ours') break;
  }
  if ((await checkPort())!=='ours') {
    console.error(`Prompt Studio Lite could not start on port ${port}.`);
    process.exit(1);
  }
}

if (!process.argv.includes('--no-browser')) {
  spawn('cmd.exe', ['/d', '/c', 'start', '""', localUrl], { stdio: 'ignore', windowsHide: true }).unref();
}
