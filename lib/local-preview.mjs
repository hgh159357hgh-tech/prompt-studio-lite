import { execFile } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { lstat, open, readFile, realpath, writeFile } from 'node:fs/promises';
import { extname, isAbsolute, join, parse, resolve, sep } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const maxBytes = 32 * 1024 * 1024;
const types = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const normalize = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const windows = process.platform === 'win32';
const receiptContext = Buffer.from('prompt-studio-local-preview-v1');
let signingKey;

function previewKey(dataDir) {
  signingKey ??= (async () => {
    const path = join(dataDir, '.local-preview-key');
    try {
      await writeFile(path, randomBytes(32), { flag:'wx', mode:0o600 });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    const value = await readFile(path);
    if (value.length !== 32) throw new Error('Invalid local preview key');
    return value;
  })().catch(error => {
    signingKey = null;
    throw error;
  });
  return signingKey;
}

export async function sealPreview(dataDir, receipt) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', await previewKey(dataDir), iv);
  cipher.setAAD(receiptContext);
  const bytes = Buffer.concat([cipher.update(JSON.stringify(receipt)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64url');
}

export async function unsealPreview(dataDir, token) {
  if (!token || !/^[a-z0-9_-]{40,4096}$/i.test(token)) return null;
  try {
    const box = Buffer.from(token, 'base64url');
    const key = await readFile(join(dataDir, '.local-preview-key'));
    const cipher = createDecipheriv('aes-256-gcm', key, box.subarray(0, 12));
    cipher.setAAD(receiptContext);
    cipher.setAuthTag(box.subarray(12, 28));
    return JSON.parse(Buffer.concat([cipher.update(box.subarray(28)), cipher.final()]).toString('utf8'));
  } catch {
    return null;
  }
}
const windowsCheck = Buffer.from(`
  $ErrorActionPreference = 'Stop'
  foreach ($entry in (ConvertFrom-Json -InputObject $env:PS_LOCAL_PREVIEW_PARTS)) {
    if ([System.IO.File]::GetAttributes([string]$entry) -band [System.IO.FileAttributes]::ReparsePoint) { exit 1 }
  }
`, 'utf16le').toString('base64');

function imagePath(img) {
  if (img?.type !== 'output' || typeof img.filename !== 'string' ||
      (img.subfolder != null && typeof img.subfolder !== 'string')) return null;
  const folders = img.subfolder ? img.subfolder.split(/[\\/]/) : [];
  const segments = [...folders, img.filename];
  if (segments.length > 16 || segments.some(s => !s || s.length > 180 ||
    /[\\/:*?"<>|\x00-\x1f]|[. ]$|^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(s))) return null;
  if (!Object.hasOwn(types, extname(img.filename).toLowerCase())) return null;
  return segments;
}

function rasterType(file, bytes) {
  const type = types[extname(file).toLowerCase()];
  if (type === 'image/png' && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return type;
  if (type === 'image/jpeg' && bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return type;
  if (type === 'image/webp' && bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.toString('ascii', 8, 12) === 'WEBP') return type;
  return null;
}

function authorizedRoot(port) {
  const path = process.env.PROMPT_STUDIO_LOCAL_OUTPUT;
  if (!path || !isAbsolute(path) || Number(process.env.PROMPT_STUDIO_LOCAL_OUTPUT_PORT || 8188) !== port) return null;
  if (windows && !/^[a-z]:[\\/]/i.test(path)) return null;
  const root = resolve(path);
  return root === parse(root).root ? null : root;
}

async function readOriginal(root, segments) {
  const path = join(root, ...segments);
  const drive = parse(path).root;
  const prefix = [drive];
  for (const segment of path.slice(drive.length).split(sep)) prefix.push(join(prefix.at(-1), segment));
  for (const directory of prefix.slice(0, -1)) {
    if (!(await lstat(directory)).isDirectory()) return null;
  }
  const before = await lstat(path);
  if (!before.isFile() || before.nlink !== 1 || before.size < 12 || before.size > maxBytes) return null;
  if (windows) {
    await run(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', windowsCheck],
      { timeout: 1500, windowsHide: true, env: { ...process.env, PS_LOCAL_PREVIEW_PARTS: JSON.stringify(prefix) } });
  }
  if (normalize(await realpath(path)) !== normalize(path)) return null;
  const file = await open(path, 'r');
  try {
    const info = await file.stat();
    if (!info.isFile() || info.nlink !== 1 || info.dev !== before.dev || info.ino !== before.ino ||
        info.size !== before.size) return null;
    const bytes = Buffer.alloc(info.size);
    if ((await file.read(bytes, 0, bytes.length, 0)).bytesRead !== bytes.length) return null;
    const after = await lstat(path);
    if (!after.isFile() || after.nlink !== 1 || after.ino !== info.ino || after.dev !== info.dev ||
        after.size !== info.size || after.mtimeMs !== info.mtimeMs ||
        normalize(await realpath(path)) !== normalize(path)) return null;
    const type = rasterType(path, bytes);
    return type ? { bytes, type } : null;
  } finally {
    await file.close();
  }
}

function query(img) {
  return new URLSearchParams({ filename:img.filename, subfolder:img.subfolder || '', type:img.type });
}

// Record provenance only after the live loopback service confirms its output
// root and serves exactly the same bytes as the file beneath that root.
export async function attestLocalOutput(port, promptId) {
  const root = authorizedRoot(port);
  if (!root || typeof promptId !== 'string' ||
      !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(promptId)) return null;
  const signal = AbortSignal.timeout(2200);
  const fetchLocal = path => fetch('http://127.0.0.1:' + port + path, { signal, redirect:'error' });
  try {
    const [stats, history] = await Promise.all([fetchLocal('/system_stats'), fetchLocal('/history/' + promptId)]);
    if (!stats.ok || !history.ok) return null;
    const argv = (await stats.json())?.system?.argv;
    const outputFlag = Array.isArray(argv) ? argv.lastIndexOf('--output-directory') : -1;
    const liveRoot = outputFlag >= 0 ? argv[outputFlag + 1] : null;
    if (!liveRoot || !isAbsolute(liveRoot) || normalize(liveRoot) !== normalize(root)) return null;
    const record = (await history.json())?.[promptId];
    const img = Object.values(record?.outputs || {}).find(out => out?.images?.[0])?.images[0];
    const segments = imagePath(img);
    if (!segments || (record.status?.status_str && record.status.status_str !== 'success')) return null;
    const original = await readOriginal(root, segments);
    if (!original) return null;
    const online = await fetchLocal('/view?' + query(img));
    if (!online.ok) return null;
    const reader = online.body.getReader();
    const hasher = createHash('sha256');
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > original.bytes.length) {
        void reader.cancel().catch(() => {});
        return null;
      }
      hasher.update(value);
    }
    const hash = digest(original.bytes);
    if (total !== original.bytes.length || hasher.digest('hex') !== hash) return null;
    return { purpose:'local-output-preview-v1', port, root:digest(normalize(root)),
      filename:img.filename, subfolder:img.subfolder || '', type:'output', bytes:total, hash };
  } catch {
    return null;
  }
}

export async function readAttestedOutput(port, receipt, params) {
  if (receipt?.purpose !== 'local-output-preview-v1' || receipt.port !== port ||
      [...params].some(([k]) => !['filename','subfolder','type','localPreview'].includes(k)) ||
      [...query(receipt)].some(([k,v]) => (params.get(k) || '') !== v || params.getAll(k).length > 1)) {
    return { reason:'unknown-origin' };
  }
  const root = authorizedRoot(port);
  if (!root || receipt.root !== digest(normalize(root))) return { reason:'directory-unset' };
  const segments = imagePath(receipt);
  if (!segments) return { reason:'unknown-origin' };
  try {
    const copy = await readOriginal(root, segments);
    if (copy && copy.bytes.length === receipt.bytes && digest(copy.bytes) === receipt.hash) return copy;
  } catch { /* Missing or outside the authorized root. */ }
  return { reason:'original-unavailable' };
}
