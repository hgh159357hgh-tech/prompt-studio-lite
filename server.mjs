import http from 'node:http';
import fs from 'node:fs';
import { mkdir, open, readFile, readdir, rename, stat, unlink, writeFile, copyFile, appendFile } from 'node:fs/promises';
import { createHash, randomUUID, createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import os from 'node:os';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  callChatModel,

  expandPresetSearchQuery,
  extractPngMetadata,
  generateParallel,
  generateStoryline,
  generateStructuredPrompt,
  insertSequenceStep,
  checkManualWardrobe,
  checkDirectorCardTags,
  lookupCharacterWithAI,
  revisePromptWithAI,
  selectSingleImageTags,
  translateWithAI,
  visionTagImage,
} from './lib/ai-client.mjs';
const listDshModels = async () => [];
import { runLocalImageTagger, listLocalTaggers, prepareLocalTaggerConfig } from './lib/local-image-taggers.mjs';
import { normalizeVisionReverse } from './public/image-reverse.js';
import { attestLocalOutput, readAttestedOutput, sealPreview, unsealPreview } from './lib/local-preview.mjs';

const HOME = fileURLToPath(new URL('.', import.meta.url));
const localInstanceKey = root => createHash('sha256').update(process.platform==='win32' ? resolve(root).toLowerCase() : resolve(root)).digest('hex').slice(0,16);
const INSTANCE_KEY = localInstanceKey(HOME);
const DATA_DIR = join(HOME, 'lite-data');
const LIB_DIR = join(DATA_DIR, 'library');
const SAVED_IMAGES_DIR = join(DATA_DIR, 'saved-images');
const PUBLIC_DIR = join(HOME, 'public');
const PORT = Number(process.env.PROMPT_STUDIO_LITE_PORT || 43139);

const FILES = {
  settings: join(DATA_DIR, 'settings.json'),
  memories: join(DATA_DIR, 'prompt-memories.json'),
  workspace: join(DATA_DIR, 'workspace.json'),
  history: join(DATA_DIR, 'history.json'),
  customAssets: join(DATA_DIR, 'custom-assets.json'),
  aiConfig: join(DATA_DIR, 'ai-config.json'),
};

await Promise.all([DATA_DIR, LIB_DIR, SAVED_IMAGES_DIR].map(dir => mkdir(dir, { recursive: true })));
await mkdir(join(DATA_DIR, 'logs'), { recursive: true });

// This machine-local file is set only after the local ComfyUI output root is confirmed.
if (!Object.hasOwn(process.env,'PROMPT_STUDIO_LOCAL_OUTPUT')) {
  try {
    const local = JSON.parse(await readFile(join(DATA_DIR,'.local-preview-root.json'),'utf8'));
    if (local.hostname === os.hostname() && typeof local.path === 'string' &&
        Number.isInteger(local.port) && local.port > 0 && local.port <= 65535) {
      process.env.PROMPT_STUDIO_LOCAL_OUTPUT = local.path;
      process.env.PROMPT_STUDIO_LOCAL_OUTPUT_PORT = String(local.port);
    }
  } catch { /* No root deliberately disables the offline fallback. */ }
}


/* ===== 本地存储加密：密钥绑定本机 + 当前用户，整个目录拷到别处无法解密 ===== */
const STORE_SALT_FILE = join(DATA_DIR, '.store-salt');
let _storeKeyCache = null;
async function storeKey() {
  if (_storeKeyCache) return _storeKeyCache;
  let salt = null;
  try {
    const raw = (await readFile(STORE_SALT_FILE, 'utf8')).trim();
    salt = Buffer.from(raw, 'hex');
    if (salt.length !== 32) salt = null;
  } catch { salt = null; }
  if (!salt) {
    salt = randomBytes(32);
    await writeFile(STORE_SALT_FILE, salt.toString('hex'), 'utf8').catch(() => {});
  }
  const basis = [os.hostname(), String(os.userInfo().username || ''), String(process.env.COMPUTERNAME || '')].join('|');
  _storeKeyCache = scryptSync(basis, salt, 32);
  return _storeKeyCache;
}
function encField(plain) {
  const s = String(plain || '');
  if (!s || s.startsWith('enc:v1:')) return s;
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', _storeKeyCache, iv);
  const body = Buffer.concat([c.update(s, 'utf8'), c.final()]);
  return 'enc:v1:' + Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
function decField(val) {
  const s = String(val || '');
  if (!s.startsWith('enc:v1:')) return s;
  try {
    const raw = Buffer.from(s.slice(7), 'base64');
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const body = raw.subarray(28);
    const d = createDecipheriv('aes-256-gcm', _storeKeyCache, iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString('utf8');
  } catch { return ''; }
}
async function encryptAiConfig(cfg) {
  await storeKey();
  const t = cfg && cfg.text ? cfg.text : {};
  const v = cfg && cfg.vision ? cfg.vision : {};
  return {
    text: Object.assign({}, t, { apiKey: encField(t.apiKey) }),
    vision: Object.assign({}, v, { apiKey: encField(v.apiKey) }),
  };
}
async function decryptAiConfig(cfg) {
  if (!cfg || typeof cfg !== 'object') return cfg;
  try { await storeKey(); } catch { /* ignore */ }
  const t = cfg.text ? cfg.text : {};
  const v = cfg.vision ? cfg.vision : {};
  return Object.assign({}, cfg, {
    text: Object.assign({}, t, { apiKey: decField(t.apiKey) }),
    vision: Object.assign({}, v, { apiKey: decField(v.apiKey) }),
  });
}

/* ===== 文件日志 ===== */
const LOG_DIR = join(DATA_DIR, 'logs');
function logFile() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return join(LOG_DIR, 'server-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '.log');
}
function logLine(level, msg) {
  const line = '[' + new Date().toISOString() + '] ' + level + ' ' + String(msg) + '\n';
  appendFile(logFile(), line, 'utf8').catch(() => {});
  if (level === 'ERROR' || level === 'WARN') {
    try { process.stderr.write(line); } catch { /* ignore */ }
  }
}

/* ===== 本地 API 守卫：挡住任意网页 / 其它进程蹭用 ===== */
const GUARD_EXEMPT = new Set(['/api/health']);
function guardApi(req, res, apiPath) {
  if (GUARD_EXEMPT.has(apiPath)) return false;
  const site = String(req.headers['sec-fetch-site'] || '');
  if (site && site !== 'same-origin' && site !== 'none') {
    json(res, { error: '跨站调用被拒绝' }, 403);
    return true;
  }
  const origin = String(req.headers.origin || '');
  if (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin)) {
    json(res, { error: '跨站来源被拒绝' }, 403);
    return true;
  }
  const marker = String(req.headers['x-prompt-studio'] || '');
  if (marker !== '1' && marker !== 'desktop') {
    json(res, { error: '缺少本地调用标记' }, 403);
    return true;
  }
  return false;
}


const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

const DEFAULT_SETTINGS = {
  theme: 'slate',
  startupPage: 'last',
  lastPage: 'single',
  activeModel: '',
  fontSize: 13,
  seqDock: 'right',
  pinnedWorkflows: [],
  hideImagesByDefault: false,
  lightboxWheelZoom: false,
  syntax: 'sd',
  comfyPort: 8188,
  loraDir: '',
  comfyOutputDir: '',
  comfyInputDir: '',
};

const DEFAULT_MEMORIES = {preferences:[],chats:{}};

const DEFAULT_WORKSPACE = {
  single: {
    idea: '',
    mode: 'pos',
    syntax: 'sd',
    posTags: [],
    negTags: ['lowres', 'bad anatomy', 'extra fingers'],
    note: '',
    charIds: [],
    charOutfits: {},
    charAccessories: {},
    ignoreCloth: false,
    presetIds: [],
    presetScopes: {},
    workflow: '',
    inheritMode: 'struct',
    orient: 'tall',
    seed: '',
    imgUrl: '',
    imgMeta: null,
    imgVisible: false,
    up: {},
    upMeta: {},
    pendingJob: null,
  },
  story: {
    idea: '',
    steps: 0,
    rating: 'sfw',
    dims: ['cam'],
    shotMode: 'auto',
    shotAngle: '',
    target: 'anima',
    complexity: 'medium',
    orient: 'tall',
    cast: 'rand',
    fixScene: false,
    clothStrategy: 'keep',
    scenePoolKey: '',
    ignoreCloth: false,
    clothFromPreset: false,
    clothSpread: 'same',
    inheritMode: 'struct',
    workflow: '',
    tplMode: 'file',
    seed: '',
    charIds: [],
    charOutfits: {},
    charAccessories: {},
    presetIds: [],
    presetScopes: {},
    shared: '',
    items: [],
  },
  para: {
    idea: '',
    count: 4,
    rating: 'sfw',
    dims: ['cam'],
    shotMode: 'auto',
    shotAngle: '',
    target: 'anima',
    complexity: 'medium',
    orient: 'tall',
    cast: 'rand',
    fixScene: false,
    clothStrategy: 'keep',
    scenePoolKey: '',
    ignoreCloth: false,
    clothFromPreset: false,
    clothSpread: 'same',
    inheritMode: 'struct',
    workflow: '',
    tplMode: 'file',
    seed: '',
    charIds: [],
    charOutfits: {},
    charAccessories: {},
    presetIds: [],
    presetScopes: {},
    shared: '',
    items: [],
  },
  structured: {
    mode: 'replace-char',
    lang: 'zh',
    idea: '',
    charIds: [],
    charOutfits: {},
    presetIds: [],
    subjectLock: '',
    outfitProps: '',
    backgroundLighting: '',
    actionCamera: '',
    expressionNegative: '',
    combined: '',
  },
  recipes: [],
  favorites: [],
  savedImages: [],
  saves: [],
  loras: {},
};

const DEFAULT_HISTORY = {
  storyBatches: [],
  paraBatches: [],
  ideaStory: [],
  ideaPara: [],
  starredIdeas: [],
};

const DEFAULT_CUSTOM_ASSETS = {
  characters: [],
  presets: [],
  starredCharIds: [],
  starredPresetIds: [],
  charOverrides: {},
  deletedCharIds: [],
  presetOverrides: {},
  deletedPresetIds: [],
};

let writeQueue = Promise.resolve();
function enqueueWrite(fn) {
  const next = writeQueue.catch(() => {}).then(fn);
  writeQueue = next;
  return next;
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT' && fallback !== undefined) return structuredClone(fallback);
    throw err;
  }
}

async function atomicJson(file, data) {
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await rename(tmp, file);
  } finally {
    await unlink(tmp).catch(() => {});
  }
}

async function ensureSeedFiles() {
  try {
    await stat(FILES.memories);
  } catch {
    await atomicJson(FILES.memories, DEFAULT_MEMORIES);
  }
  try {
    await stat(FILES.settings);
  } catch {
    await atomicJson(FILES.settings, DEFAULT_SETTINGS);
  }
}
await ensureSeedFiles();

let libCache = null;
async function loadBaseLibrary() {
  if (libCache) return libCache;
  const [charsDoc, presetsDoc, tagsDoc] = await Promise.all([
    readJson(join(LIB_DIR, 'characters.json'), null).then(local => local ?? readJson(join(HOME, 'seed', 'characters.json'), { characters: [] })),
    readJson(join(LIB_DIR, 'presets.json'), null).then(local => local ?? readJson(join(HOME, 'seed', 'presets.json'), { presets: [] })),
    readJson(join(HOME, 'seed', 'tags.json'), { categories: [] }),
  ]);
  const gameTagMap = new Map();
  for (const c of charsDoc.characters || []) {
    const gt = String(c.gameTag || '').trim().toLowerCase();
    if (gt && c.game && !gameTagMap.has(gt)) gameTagMap.set(gt, c.game);
  }
  const presets = presetsDoc.presets || [];
  const presetIds = new Set(presets.map(p => p.id));
  libCache = {
    characters: charsDoc.characters || [],
    presets,
    categories: tagsDoc.categories || [],
    gameTagMap,
  };
  return libCache;
}

async function getMergedLibrary() {
  const [base, custom] = await Promise.all([
    loadBaseLibrary(),
    readJson(FILES.customAssets, DEFAULT_CUSTOM_ASSETS),
  ]);
  const starredSet = new Set(custom.starredCharIds || []);
  const starredPresetSet = new Set(custom.starredPresetIds || []);
  const charOverrides = custom.charOverrides || {};
  const deletedCharSet = new Set(custom.deletedCharIds || []);
  const presetOverrides = custom.presetOverrides || {};
  const deletedPresetSet = new Set(custom.deletedPresetIds || []);

  const customChars = (custom.characters || []).map(c => ({ ...c, custom: true, userAdded: true, starred: starredSet.has(c.id) }));
  const customPresets = (custom.presets || []).map(p => ({ ...p, userAdded: true, starred: starredPresetSet.has(p.id) }));
  const baseChars = base.characters
    .filter(c => !deletedCharSet.has(c.id))
    .map(c => {
      const ov = charOverrides[c.id];
      return ov
        ? { ...c, ...ov, id: c.id, custom: true, edited: true, starred: starredSet.has(c.id) }
        : { ...c, starred: starredSet.has(c.id) };
    });
  const basePresets = base.presets
    .filter(p => !deletedPresetSet.has(p.id))
    .map(p => {
      const ov = presetOverrides[p.id];
      return ov
        ? { ...p, ...ov, id: p.id, edited: true, starred: starredPresetSet.has(p.id) }
        : { ...p, starred: starredPresetSet.has(p.id) };
    });
  const characters = [...customChars, ...baseChars];
  const presets = [...customPresets, ...basePresets];
  const totalTags = base.categories.reduce((acc, c) => acc + (c.items?.length || 0), 0);
  return {
    characters,
    presets,
    categories: base.categories,
    starredCharIds: [...starredSet],
    starredPresetIds: [...starredPresetSet],
    builtinChanges: {
      chars: Object.keys(charOverrides).length + deletedCharSet.size,
      presets: Object.keys(presetOverrides).length + deletedPresetSet.size,
    },
    stats: {
      characters: characters.length,
      presets: presets.length,
      tags: totalTags,
      categories: base.categories.length,
    },
  };
}

async function resolveTextRoute(requestedId) {
  const cfg = await loadAiConfigRaw();
  const choice = String(requestedId || '');
  return choice.startsWith('api:') && cfg.text.base ? {...cfg.text,model:choice.slice(4)||cfg.text.model} : cfg.text;
}

async function loadAiConfigRaw() {
  const saved = await readJson(FILES.aiConfig, null);
  return saved ? await decryptAiConfig(saved) : {text:{base:'',model:'',apiKey:''},vision:{base:'',model:'',apiKey:''}};
}

function maskKey(k) {
  const s = String(k || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '••••';
  return s.slice(0, 4) + '••••' + s.slice(-4);
}

function sanitizeAiConfig(cfg) {
  return {
    text: {
      base: cfg?.text?.base || '',
      model: cfg?.text?.model || '',
      hasKey: !!cfg?.text?.apiKey,
      apiKeyMasked: maskKey(cfg?.text?.apiKey),
    },
    vision: {
      base: cfg?.vision?.base || '',
      model: cfg?.vision?.model || '',
      hasKey: !!cfg?.vision?.apiKey,
      apiKeyMasked: maskKey(cfg?.vision?.apiKey),
    },
  };
}

function json(res, value, status = 200) {
  if (status >= 400) logLine('WARN', 'json ' + status + ' ' + String((value && value.error) || '').slice(0, 160));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(value));
}

async function readBody(req, limitBytes = 15 * 1024 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limitBytes) {
      throw Object.assign(new Error('请求体过大'), { status: 413 });
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function enforceLiteSettings(value) {
  if (!value || typeof value!=="object") return value;
  if (Object.hasOwn(value,"rating")) value.rating="sfw";
  if (value.sceneStrategy==="rating-tier") value.sceneStrategy="tier";
  if (Array.isArray(value.scenePools)) value.scenePools=value.scenePools.filter(p=>p!=="private");
  if (value.clothStrategy==="nude") value.clothStrategy="keep";
  if (value.storyBoardMode!==undefined) value.storyBoardMode="director";
  for (const [k,v] of Object.entries(value)) if (!["prompt","tags","text"].includes(k)) enforceLiteSettings(v);
  return value;
}
async function readJsonBody(req) {
  const buf = await readBody(req);
  if (!buf.length) return {};
  try {
    return enforceLiteSettings(JSON.parse(buf.toString('utf8')));
  } catch {
    throw Object.assign(new Error('请求体不是合法 JSON'), { status: 400 });
  }
}

async function sendStatic(res, filePath) {
  try {
    const data = await readFile(filePath);
    const mime = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-store',
    });
    res.end(data);
  } catch (err) {
    if (err.code === 'ENOENT') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    throw err;
  }
}

async function checkComfyHealth(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/system_stats`, { signal: AbortSignal.timeout(700) });
    return r.ok;
  } catch {
    return false;
  }
}

function addPreferenceToMemories(memories, text) {
  const clean = String(text || '').trim().slice(0, 140);
  if (!clean) return null;
  const exists = memories.preferences.find(p => p.text === clean);
  if (exists) {
    exists.enabled = true;
    return exists;
  }
  const entry = {
    id: 'mem_' + createHash('sha1').update(clean).digest('hex').slice(0, 8),
    text: clean,
    enabled: true,
    createdAt: new Date().toISOString(),
  };
  memories.preferences.push(entry);
  if (memories.preferences.length > 40) {
    memories.preferences.splice(0, memories.preferences.length - 40);
  }
  return entry;
}

let desktopClosing = false;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const path = url.pathname;
  const method = req.method || 'GET';
  const _t0 = Date.now();
  if (path.startsWith('/api/')) {
    res.on('finish', () => {
      logLine(res.statusCode >= 400 ? 'WARN' : 'INFO', method + ' ' + path + ' ' + res.statusCode + ' ' + (Date.now() - _t0) + 'ms');
    });
  }

  try {
    if (desktopClosing && path !== '/api/health') {
      return json(res, { error: '正在退出' }, 503);
    }

    // 1. ComfyUI Reverse Proxy (/comfy/* -> 127.0.0.1:comfyPort/*)
    if (path.startsWith('/comfy/')) {
      const settings = await readJson(FILES.settings, DEFAULT_SETTINGS);
      const comfyPort = Number(settings.comfyPort) || 8188;
      const imageView = path === '/comfy/view' && (method === 'GET' || method === 'HEAD');
      const viewParams = new URLSearchParams(url.search);
      const token = imageView ? viewParams.get('localPreview') : null;
      if (token) {
        const site = req.headers['sec-fetch-site'];
        const allowedOrigin = 'http://' + req.headers.host;
        if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(req.headers.host || '') ||
            (site && site !== 'same-origin' && site !== 'none') ||
            (req.headers.origin && req.headers.origin !== allowedOrigin)) {
          return json(res, { error:'图片预览仅限本站' }, 403);
        }
        url.searchParams.delete('localPreview');
      }
      const targetPath = path.slice('/comfy'.length) + (url.search || '');
      const fwdHeaders = { ...req.headers };
      delete fwdHeaders.origin;
      delete fwdHeaders.referer;
      delete fwdHeaders['sec-fetch-site'];
      delete fwdHeaders['sec-fetch-mode'];
      delete fwdHeaders['sec-fetch-dest'];
      fwdHeaders.host = `127.0.0.1:${comfyPort}`;

      const bodyBuf = method === 'GET' || method === 'HEAD' ? null : await readBody(req, 50 * 1024 * 1024);
      const proxyReq = http.request({
        hostname: '127.0.0.1',
        port: comfyPort,
        path: targetPath,
        method,
        headers: fwdHeaders,
      }, proxyRes => {
        clearTimeout(imageTimer);
        res.writeHead(proxyRes.statusCode || 502, {
          ...proxyRes.headers,
          'Cache-Control': 'no-store',
        });
        proxyRes.on('error', () => res.destroy());
        proxyRes.pipe(res);
      });
      const imageTimer = token ? setTimeout(() => proxyReq.destroy(), 2500) : null;
      res.once('close', () => {
        clearTimeout(imageTimer);
        if (!res.writableEnded) proxyReq.destroy();
      });
      proxyReq.on('error', async err => {
        clearTimeout(imageTimer);
        if (res.destroyed) return;
        if (imageView && !res.headersSent) {
          const receipt = await unsealPreview(DATA_DIR, token);
          const original = await readAttestedOutput(comfyPort, receipt, viewParams);
          if (res.destroyed) return;
          const common = { 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
            'Cross-Origin-Resource-Policy':'same-origin' };
          if (original.bytes) {
            res.writeHead(200, { ...common, 'Content-Type':original.type, 'Content-Length':original.bytes.length });
            return res.end(method === 'HEAD' ? undefined : original.bytes);
          }
          res.writeHead(503, { ...common, 'X-Preview-Reason':original.reason });
          return res.end();
        }
        if (!res.headersSent) {
          json(res, { error: `ComfyUI (${comfyPort}) 连接失败：${err.message}` }, 502);
        }
      });
      if (bodyBuf && bodyBuf.length) proxyReq.write(bodyBuf);
      proxyReq.end();
      return;
    }

    // 2. Static files
    if (method === 'GET' || method === 'HEAD') {
      const staticMap = {
        '/': 'index.html',
        '/index.html': 'index.html',
        '/style.css': 'style.css',
        '/app.js': 'app.js',
        '/prompt-studio-lite.png': 'prompt-studio-lite.png',
        '/prompt-studio-lite.ico': 'prompt-studio-lite.ico',
        '/favicon.ico': 'prompt-studio-lite.ico',
        '/brand-prompt-studio.svg': 'brand-prompt-studio.svg',
        '/image-reverse.js': 'image-reverse.js',
        '/comfy.js': 'comfy.js',
        '/lora-presets.js': 'lora-presets.js',
        '/workflow-params.js': 'workflow-params.js',
        '/workflow-params-ui.js': 'workflow-params-ui.js',
        '/frame-render.js': 'frame-render.js',
    '/pose-random.js': 'pose-random.js',
    '/close-focus.js': 'close-focus.js',
        '/frame-render-ui.js': 'frame-render-ui.js',
        '/facets.js': 'facets.js',
        '/strict-presets.js': 'strict-presets.js',
        '/director-shared.js': 'director-shared.js',
        '/expressions.js': 'expressions.js',
        '/preset-scopes.js': 'preset-scopes.js',
      };
      if (staticMap[path]) {
        return await sendStatic(res, join(PUBLIC_DIR, staticMap[path]));
      }
      if (path.startsWith('/saved-images/')) {
        const name = path.slice('/saved-images/'.length);
        if (/^[A-Za-z0-9._-]{3,120}$/.test(name)) {
          return await sendStatic(res, join(SAVED_IMAGES_DIR, name));
        }
      }
    }

    // 3. Health & Desktop control
    if (path.startsWith('/api/') && guardApi(req, res, path)) return;

    if (method === 'POST' && path === '/api/local-preview/register') {
      const { promptId, image } = await readJsonBody(req);
      const settings = await readJson(FILES.settings, DEFAULT_SETTINGS);
      const receipt = await attestLocalOutput(Number(settings.comfyPort) || 8188, promptId);
      if (!receipt || (image && (image.filename !== receipt.filename || (image.subfolder || '') !== receipt.subfolder || image.type !== receipt.type))) return json(res, { token:null });
      try {
        return json(res, { token:await sealPreview(DATA_DIR, receipt) });
      } catch {
        return json(res, { token:null });
      }
    }

    if (method === 'GET' && path === '/api/health') {
      const [settings, aiCfg] = await Promise.all([
        readJson(FILES.settings, DEFAULT_SETTINGS),
        loadAiConfigRaw(),
      ]);
      const comfyOnline = await checkComfyHealth(Number(settings.comfyPort) || 8188);
      return json(res, {
        app: 'Prompt-Studio-Lite',
        instance: INSTANCE_KEY,
        mode: 'local',
        port: PORT,
        cardAssistant: true,
        comfyOnline,
        llmConfigured: !!(aiCfg?.text?.base && (aiCfg?.text?.apiKey || /127\.0\.0\.1|localhost/.test(aiCfg.text.base))),
      });
    }

    if (method === 'POST' && path === '/api/desktop/quit') {
      if (req.headers.origin || req.headers['x-prompt-studio'] !== 'desktop') {
        return json(res, { error: '需要桌面端调用' }, 403);
      }
      desktopClosing = true;
      res.setHeader('Connection', 'close');
      res.once('finish', () => server.close());
      return json(res, { closing: true });
    }

    // 4. Settings & AI Config
    if (path === '/api/settings') {
      if (method === 'GET') {
        const settings = await readJson(FILES.settings, DEFAULT_SETTINGS);
        return json(res, { ...DEFAULT_SETTINGS, ...settings });
      }
      if (method === 'POST') {
        const body = await readJsonBody(req);
        const updated = await enqueueWrite(async () => {
          const cur = await readJson(FILES.settings, DEFAULT_SETTINGS);
          const next = { ...DEFAULT_SETTINGS, ...cur, ...body };
          await atomicJson(FILES.settings, next);
          return next;
        });
        return json(res, updated);
      }
    }

    if (path === '/api/ai/config') {
      if (method === 'GET') {
        const cfg = await loadAiConfigRaw();
        return json(res, sanitizeAiConfig(cfg));
      }
      if (method === 'POST') {
        const body = await readJsonBody(req);
        const saved = await enqueueWrite(async () => {
          const cur = await loadAiConfigRaw();
          const next = {
            text: {
              base: String(body?.text?.base ?? cur?.text?.base ?? '').trim(),
              model: String(body?.text?.model ?? cur?.text?.model ?? '').trim(),
              apiKey: body?.text?.apiKey !== undefined && body.text.apiKey !== ''
                ? String(body.text.apiKey).trim()
                : (body?.text?.clearKey ? '' : (cur?.text?.apiKey || '')),
            },
            vision: {
              base: String(body?.vision?.base ?? cur?.vision?.base ?? '').trim(),
              model: String(body?.vision?.model ?? cur?.vision?.model ?? '').trim(),
              apiKey: body?.vision?.apiKey !== undefined && body.vision.apiKey !== ''
                ? String(body.vision.apiKey).trim()
                : (body?.vision?.clearKey ? '' : (cur?.vision?.apiKey || '')),
            },
          };
          await atomicJson(FILES.aiConfig, await encryptAiConfig(next));
          return next;
        });
        return json(res, sanitizeAiConfig(saved));
      }
    }

    if (method === 'GET' && path === '/api/ai/models') {
      const [cfg, settings] = await Promise.all([
        loadAiConfigRaw(),
        readJson(FILES.settings, DEFAULT_SETTINGS),
      ]);
      const options = [];
      let dshAvailable = false;
      try {
        const dsh = await listDshModels(url.searchParams.get('refresh') === '1');
        dshAvailable = true;
        const seen = new Set();
        const seenLabels = new Set();
        const addDsh = (idVal, label, prov) => {
          if (seen.has(idVal)) return;
          seen.add(idVal);
          let finalLabel = label;
          if (seenLabels.has(finalLabel) && prov) finalLabel = `${label} (${prov})`;
          seenLabels.add(finalLabel);
          options.push({ id: idVal, label: finalLabel, kind: 'dsh' });
        };
        if (dsh.default?.provider && dsh.default?.model) {
          addDsh(`dsh:${dsh.default.provider}/${dsh.default.model}`, `${dsh.default.model}（DSH 默认）`, dsh.default.provider);
        }
        for (const m of dsh.models || []) {
          const spec = m.provider ? `${m.provider}/${m.model}` : m.model;
          const display = m.name || m.model;
          addDsh(`dsh:${spec}`, `DSH · ${display}`, m.provider);
        }
      } catch {
        dshAvailable = false;
      }
      options.push({
        id: 'api',
        label: `直连 API · ${cfg?.text?.model || 'deepseek-chat'}`,
        kind: 'api',
      });
      return json(res, {
        dshAvailable,
        activeModel: settings.activeModel || (dshAvailable && options[0]?.id) || 'api',
        options,
      });
    }

    if (method === 'POST' && path === '/api/ai/test') {
      const body = await readJsonBody(req);
      const cfg = await loadAiConfigRaw();
      const target = body.kind === 'vision' ? cfg.vision : cfg.text;
      const route = body.modelChoice
        ? await resolveTextRoute(body.modelChoice)
        : {
          base: body.base || target.base,
          model: body.model || target.model,
          apiKey: body.apiKey || target.apiKey,
        };
      const result = await callChatModel(route, [{ role: 'user', content: '只回复 OK' }], { maxTokens: 32, timeoutMs: 25000, temperature: 0 });
      return json(res, { ok: true, model: result.model, reply: result.content.trim().slice(0, 60) });
    }

    // 5. Memories (data/prompt-memories.json)
    if (path === '/api/memories') {
      if (method === 'GET') {
        const mem = await readJson(FILES.memories, DEFAULT_MEMORIES);
        return json(res, mem);
      }
      if (method === 'POST') {
        const body = await readJsonBody(req);
        const updated = await enqueueWrite(async () => {
          const mem = await readJson(FILES.memories, DEFAULT_MEMORIES);
          if (body.action === 'add' && body.text) {
            addPreferenceToMemories(mem, body.text);
          } else if (body.action === 'toggle' && body.id) {
            const target = mem.preferences.find(p => p.id === body.id);
            if (target) target.enabled = body.enabled !== undefined ? !!body.enabled : !target.enabled;
          } else if (body.action === 'delete' && body.id) {
            mem.preferences = mem.preferences.filter(p => p.id !== body.id);
          } else if (body.action === 'clear-chat' && body.chatKey) {
            delete mem.chats[body.chatKey];
          }
          await atomicJson(FILES.memories, mem);
          return mem;
        });
        return json(res, updated);
      }
    }

    // 6. Workspace & History
    if (path === '/api/workspace') {
      if (method === 'GET') {
        const ws = await readJson(FILES.workspace, DEFAULT_WORKSPACE);
        return json(res, { ...DEFAULT_WORKSPACE, ...ws });
      }
      if (method === 'POST') {
        const body = await readJsonBody(req);
        const saved = await enqueueWrite(async () => {
          const cur = await readJson(FILES.workspace, DEFAULT_WORKSPACE);
          const { loraWrite, loras, ...fields } = body;
          const acceptLoras = loras && typeof loras === 'object' && !Array.isArray(loras)
            && (loraWrite === true || !Array.isArray(cur.loras?.styleList));
          const next = { ...DEFAULT_WORKSPACE, ...cur, ...fields, ...(acceptLoras ? {loras} : {}) };
          await atomicJson(FILES.workspace, next);
          return next;
        });
        return json(res, saved);
      }
    }

    // A separate endpoint keeps positional clients and older servers from treating
    // an unknown card action as a top-level history merge.
    if (method === 'POST' && path === '/api/history/card') {
      const {kind,batchId,director,cardId,patch} = await readJsonBody(req);
      if (!['story','para'].includes(kind) || batchId == null || typeof director !== 'boolean' ||
          typeof cardId !== 'string' || !cardId.trim() || !patch || typeof patch !== 'object' || Array.isArray(patch)) {
        return json(res,{error:'历史卡片标识或内容无效'},400);
      }
      const fields = ['imgUrl','imgMeta','firstPassResult','up','upMeta','statusText','statusTone','imgVisible',
        'imageHistory','expressionSetting','expressionFollowStrength','expressionFromPool','seedLocked','lockedSeed'];
      if (!Object.keys(patch).length || Object.keys(patch).some(k=>!fields.includes(k))) {
        return json(res,{error:'不支持更新此历史字段'},400);
      }
      const applied = await enqueueWrite(async ()=>{
        const history = await readJson(FILES.history, DEFAULT_HISTORY);
        const matches = (history[kind==='para'?'paraBatches':'storyBatches'] || []).filter(b=>b.id===batchId);
        if (matches.length!==1 || (matches[0].boardType==='director')!==director ||
            (director && kind!=='story') || !Array.isArray(matches[0].items)) return false;
        const cards = matches[0].items.filter(it=>(director ? it?.director?.id : it?.historyCardId)===cardId);
        if (cards.length!==1) return false;
        Object.assign(cards[0],patch);
        await atomicJson(FILES.history,history);
        return true;
      });
      return applied ? json(res,{applied:true}) : json(res,{error:'无法唯一定位历史卡片'},409);
    }

    if (path === '/api/history') {
      if (method === 'GET') {
        const hist = await readJson(FILES.history, DEFAULT_HISTORY);
        return json(res, { ...DEFAULT_HISTORY, ...hist });
      }
      if (method === 'POST') {
        const body = await readJsonBody(req);
        const saved = await enqueueWrite(async () => {
          const cur = await readJson(FILES.history, DEFAULT_HISTORY);
          const next = { ...DEFAULT_HISTORY, ...cur };
          if (body.action === 'push-batch') {
            const key = body.kind === 'para' ? 'paraBatches' : 'storyBatches';
            next[key] = [body.batch, ...(next[key] || [])].slice(0, 30);
          } else if (body.action === 'upsert-director-batch' && body.kind === 'story' &&
              body.batch?.boardType === 'director' && typeof body.batch.id === 'string' &&
              body.batch.id.startsWith('director-') && Array.isArray(body.batch.items) && body.batch.items.length) {
            const current = next.storyBatches || [];
            const idx = current.findIndex(b=>b.id===body.batch.id);
            if (idx >= 0) next.storyBatches = current.map((b,i)=>i===idx ? body.batch : b);
            else next.storyBatches = [body.batch, ...current].slice(0,30);
          } else if (body.action === 'update-batch-item') {
            // Old clients optimistically edit by index. Return the untouched snapshot to undo that edit.
            return next;
          } else if (body.action === 'clear-batches') {
            const key = body.kind === 'para' ? 'paraBatches' : 'storyBatches';
            next[key] = [];
          } else if (body.action === 'push-idea' && body.idea) {
            const key = body.kind === 'para' ? 'ideaPara' : 'ideaStory';
            const idea = String(body.idea).trim();
            if (idea) next[key] = [idea, ...(next[key] || []).filter(x => x !== idea)].slice(0, 20);
          } else if (body.action === 'delete-idea' && body.idea) {
            const key = body.kind === 'para' ? 'ideaPara' : 'ideaStory';
            next[key] = (next[key] || []).filter(x => x !== body.idea);
          } else if (body.action === 'clear-ideas') {
            const key = body.kind === 'para' ? 'ideaPara' : 'ideaStory';
            next[key] = [];
          } else if (body.action === 'toggle-star-idea' && body.idea) {
            const idea = String(body.idea).trim();
            if (idea) {
              const list = Array.isArray(next.starredIdeas) ? next.starredIdeas : [];
              next.starredIdeas = list.includes(idea) ? list.filter(x => x !== idea) : [idea, ...list].slice(0, 200);
            }
          } else {
            Object.assign(next, body);
          }
          await atomicJson(FILES.history, next);
          return next;
        });
        return json(res, saved);
      }
    }

    // 7. Library (characters, presets, tags, custom assets, backup import)
    if (method === 'GET' && path === '/api/library') {
      return json(res, await getMergedLibrary());
    }

    if (method === 'POST' && path === '/api/library/star') {
      const body = await readJsonBody(req);
      const id = String(body.id || '').trim();
      if (!id) return json(res, { error: '缺少角色 id' }, 400);
      const starred = await enqueueWrite(async () => {
        const custom = await readJson(FILES.customAssets, DEFAULT_CUSTOM_ASSETS);
        const set = new Set(custom.starredCharIds || []);
        if (set.has(id)) set.delete(id);
        else set.add(id);
        custom.starredCharIds = [...set];
        await atomicJson(FILES.customAssets, custom);
        return set.has(id);
      });
      return json(res, { ok: true, starred, library: await getMergedLibrary() });
    }

    if (method === 'POST' && path === '/api/library/star-preset') {
      const body = await readJsonBody(req);
      const id = String(body.id || '').trim();
      if (!id) return json(res, { error: '缺少预设 id' }, 400);
      const starred = await enqueueWrite(async () => {
        const custom = await readJson(FILES.customAssets, DEFAULT_CUSTOM_ASSETS);
        const set = new Set(custom.starredPresetIds || []);
        if (set.has(id)) set.delete(id);
        else set.add(id);
        custom.starredPresetIds = [...set];
        await atomicJson(FILES.customAssets, custom);
        return set.has(id);
      });
      return json(res, { ok: true, starred, library: await getMergedLibrary() });
    }

    if (method === 'POST' && path === '/api/library/character') {
      const body = await readJsonBody(req);
      if (!body.name && !body.tag) return json(res, { error: '请填写角色名称或英文 Tag' }, 400);
      const outfits = Array.isArray(body.outfits)
        ? body.outfits
          .map((o, idx) => {
            const tags = String(o?.tags || '').trim();
            const trigger = String(o?.trigger || '').trim();
            const neg = String(o?.neg || '').trim();
            const oLora = String(o?.loraFile || '').trim();
            if (!tags && !trigger) return null;
            const name = String(o?.name || '').trim() || `服装 ${String.fromCharCode(65 + idx)}`;
            return { name, tags, ...(trigger ? { trigger } : {}), ...(neg ? { neg } : {}), ...(oLora ? { loraFile: oLora } : {}) };
          })
          .filter(Boolean)
        : undefined;
      const accessories = Array.isArray(body.accessories)
        ? body.accessories
          .map(a => {
            const tags = String(a?.tags || '').trim();
            const name = String(a?.name || '').trim();
            return (name && tags) ? { name, tags } : null;
          })
          .filter(Boolean)
        : undefined;
      const loraFile = body.loraFile !== undefined ? String(body.loraFile || '').trim() : undefined;
      const loraStrengthNum = Number(body.loraStrength);
      const base = await loadBaseLibrary();
      const result = await enqueueWrite(async () => {
        const custom = await readJson(FILES.customAssets, DEFAULT_CUSTOM_ASSETS);
        custom.charOverrides = custom.charOverrides || {};
        const customIdx = body.id ? custom.characters.findIndex(c => c.id === body.id) : -1;
        const baseChar = (customIdx < 0 && body.id) ? base.characters.find(c => c.id === body.id) : null;
        if (baseChar) {
          const prev = custom.charOverrides[baseChar.id] || {};
          const entry = {
            ...baseChar,
            ...prev,
            id: baseChar.id,
            game: String(body.game || baseChar.game || '自定义').trim() || '自定义',
            gameTag: String(body.gameTag ?? prev.gameTag ?? baseChar.gameTag ?? '').trim(),
            name: String(body.name || body.tag || baseChar.name).trim(),
            tag: String(body.tag || body.name || baseChar.tag).trim(),
            charZh: String(body.charZh || `${body.name || body.tag}（${body.game || baseChar.game || '自定义'}）`).trim(),
            auto: String(body.auto ?? prev.auto ?? baseChar.auto ?? '').trim(),
            ...(outfits !== undefined ? { outfits } : {}),
            ...(accessories !== undefined ? { accessories } : {}),
            ...(loraFile !== undefined ? { loraFile } : {}),
            ...(Number.isFinite(loraStrengthNum) && loraStrengthNum > 0 ? { loraStrength: loraStrengthNum } : {}),
            custom: true,
            edited: true,
          };
          if (Array.isArray(entry.outfits) && !entry.outfits.length) delete entry.outfits;
          if (Array.isArray(entry.accessories) && !entry.accessories.length) delete entry.accessories;
          if (!entry.loraFile) delete entry.loraFile;
          custom.charOverrides[baseChar.id] = entry;
          if (Array.isArray(custom.deletedCharIds)) {
            custom.deletedCharIds = custom.deletedCharIds.filter(x => x !== baseChar.id);
          }
          await atomicJson(FILES.customAssets, custom);
          return entry;
        }
        const existing = customIdx >= 0 ? custom.characters[customIdx] : null;
        const entry = {
          ...(existing || {}),
          id: body.id || ('custom_char_' + randomUUID().slice(0, 8)),
          game: String(body.game || '自定义').trim() || '自定义',
          gameTag: String(body.gameTag || '').trim(),
          name: String(body.name || body.tag).trim(),
          tag: String(body.tag || body.name).trim(),
          charZh: String(body.charZh || `${body.name || body.tag}（${body.game || '自定义'}）`).trim(),
          auto: String(body.auto ?? existing?.auto ?? '').trim(),
          ...(outfits !== undefined ? { outfits } : {}),
          ...(accessories !== undefined ? { accessories } : {}),
          ...(loraFile !== undefined ? { loraFile } : {}),
          ...(Number.isFinite(loraStrengthNum) && loraStrengthNum > 0 ? { loraStrength: loraStrengthNum } : {}),
          custom: true,
          userAdded: true,
        };
        if (Array.isArray(entry.outfits) && !entry.outfits.length) delete entry.outfits;
        if (Array.isArray(entry.accessories) && !entry.accessories.length) delete entry.accessories;
        if (!entry.loraFile) delete entry.loraFile;
        if (customIdx >= 0) custom.characters[customIdx] = entry;
        else custom.characters.unshift(entry);
        await atomicJson(FILES.customAssets, custom);
        return entry;
      });
      return json(res, { character: result, library: await getMergedLibrary() });
    }

    if (method === 'DELETE' && path.startsWith('/api/library/character/')) {
      const id = decodeURIComponent(path.slice('/api/library/character/'.length));
      const base = await loadBaseLibrary();
      await enqueueWrite(async () => {
        const custom = await readJson(FILES.customAssets, DEFAULT_CUSTOM_ASSETS);
        const before = custom.characters.length;
        custom.characters = custom.characters.filter(c => c.id !== id);
        if (custom.charOverrides && id in custom.charOverrides) delete custom.charOverrides[id];
        if (custom.characters.length === before && base.characters.some(c => c.id === id)) {
          custom.deletedCharIds = [...new Set([...(custom.deletedCharIds || []), id])];
        }
        await atomicJson(FILES.customAssets, custom);
      });
      return json(res, { ok: true, library: await getMergedLibrary() });
    }

    if (method === 'POST' && path === '/api/library/preset') {
      const body = await readJsonBody(req);
      if (!body.name) return json(res, { error: '请填写预设名称' }, 400);
      let poseBinding;
      if (Object.hasOwn(body, 'loraBinding')) {
        const file = String(body.loraBinding?.file || '').trim();
        if (/kumi_undersit_anima_v2/i.test(file)) return json(res, { error: '已停用的 Kumi 姿势 LoRA 不能绑定' }, 400);
        const strength = Number(body.loraBinding?.strength);
        if (file && (body.loraBinding.strength == null || String(body.loraBinding.strength).trim() === '' ||
          !Number.isFinite(strength) || strength < 0 || strength > 2 || (strength === 0 && body.loraBinding.kind === 'material')))
          return json(res, { error: '姿势 LoRA 强度范围为 0 到 2，材质强度必须大于 0' }, 400);
        const trigger = Object.hasOwn(body.loraBinding || {}, 'trigger')
          ? String(body.loraBinding.trigger ?? '').trim().slice(0, 500) : undefined;
        const isMaterial = body.loraBinding?.kind === 'material';
        if (isMaterial && !/(?:^|[\\/])gelly_body_v3(?:\.safetensors)?$/i.test(file)) return json(res,{error:'Unknown material preset file'},400);
        poseBinding = file ? {file,strength,...(isMaterial?{kind:'material'}:{}), ...(trigger === undefined ? {} : {trigger}), ...(body.loraBinding?.adultOnly === true ? {adultOnly:true} : {})} : null;
      }
      const bindingFor = previous => {
        const bare = file => String(file || '').split(/[\\/]/).pop().replace(/\.safetensors$/i,'').trim().toLowerCase();
        if (!poseBinding || !previous || bare(previous.file) !== bare(poseBinding.file)) return poseBinding;
        return {...poseBinding,
          ...(!Object.hasOwn(poseBinding,'trigger') && Object.hasOwn(previous,'trigger') ? {trigger:previous.trigger} : {}),
          ...(previous.adultOnly === true ? {adultOnly:true} : {}), ...(previous.kind==='material'?{kind:'material'}:{})};
      };
      const base = await loadBaseLibrary();
      const result = await enqueueWrite(async () => {
        const custom = await readJson(FILES.customAssets, DEFAULT_CUSTOM_ASSETS);
        custom.presetOverrides = custom.presetOverrides || {};
        const customIdx = body.id ? custom.presets.findIndex(p => p.id === body.id) : -1;
        const basePreset = (customIdx < 0 && body.id) ? base.presets.find(p => p.id === body.id) : null;
        if (basePreset) {
          const prev = custom.presetOverrides[basePreset.id] || {};
          const entry = {
            ...basePreset,
            ...prev,
            id: basePreset.id,
            name: String(body.name).trim(),
            desc: String(body.desc ?? prev.desc ?? basePreset.desc ?? '').trim(),
            tags: String(body.tags ?? prev.tags ?? basePreset.tags ?? '').trim(),
            cat: String(body.cat || prev.cat || basePreset.cat || '自定义').trim(),
            ...(poseBinding !== undefined ? {loraBinding:bindingFor(prev.loraBinding ?? basePreset.loraBinding)} : {}),
            edited: true,
          };
          custom.presetOverrides[basePreset.id] = entry;
          if (Array.isArray(custom.deletedPresetIds)) {
            custom.deletedPresetIds = custom.deletedPresetIds.filter(x => x !== basePreset.id);
          }
          await atomicJson(FILES.customAssets, custom);
          return entry;
        }
        const existing = customIdx >= 0 ? custom.presets[customIdx] : null;
        const entry = {
          ...(existing || {}),
          id: body.id || ('custom_preset_' + randomUUID().slice(0, 8)),
          name: String(body.name).trim(),
          desc: String(body.desc || '').trim(),
          tags: String(body.tags || '').trim(),
          cat: String(body.cat || existing?.cat || '自定义').trim(),
          ...(poseBinding !== undefined ? {loraBinding:bindingFor(existing?.loraBinding)} : {}),
          userAdded: true,
        };
        if (customIdx >= 0) custom.presets[customIdx] = entry;
        else custom.presets.unshift(entry);
        await atomicJson(FILES.customAssets, custom);
        return entry;
      });
      return json(res, { preset: result, library: await getMergedLibrary() });
    }

    if (method === 'DELETE' && path.startsWith('/api/library/preset/')) {
      const id = decodeURIComponent(path.slice('/api/library/preset/'.length));
      const base = await loadBaseLibrary();
      await enqueueWrite(async () => {
        const custom = await readJson(FILES.customAssets, DEFAULT_CUSTOM_ASSETS);
        const before = custom.presets.length;
        custom.presets = custom.presets.filter(p => p.id !== id);
        if (custom.presetOverrides && id in custom.presetOverrides) delete custom.presetOverrides[id];
        if (custom.presets.length === before && base.presets.some(p => p.id === id)) {
          custom.deletedPresetIds = [...new Set([...(custom.deletedPresetIds || []), id])];
        }
        await atomicJson(FILES.customAssets, custom);
      });
      return json(res, { ok: true, library: await getMergedLibrary() });
    }

    if (method === 'POST' && path === '/api/library/reset-builtin') {
      const body = await readJsonBody(req);
      const kind = body.kind === 'preset' ? 'preset' : 'char';
      await enqueueWrite(async () => {
        const custom = await readJson(FILES.customAssets, DEFAULT_CUSTOM_ASSETS);
        if (kind === 'preset') {
          custom.presetOverrides = {};
          custom.deletedPresetIds = [];
        } else {
          custom.charOverrides = {};
          custom.deletedCharIds = [];
        }
        await atomicJson(FILES.customAssets, custom);
      });
      return json(res, { ok: true, library: await getMergedLibrary() });
    }

    if (method === 'POST' && path === '/api/import-backup') return json(res,{error:'Full-version backup import is not available in Lite.'},404);

    // 8. AI Generation Endpoints
    if (method === 'POST' && path === '/api/ai/storyline') return json(res,{error:'Automatic story generation is not included in Lite.'},404);

    if (method === 'POST' && path === '/api/ai/parallel') {
      const body = await readJsonBody(req);
      const [route, mem] = await Promise.all([
        resolveTextRoute(body.modelChoice),
        readJson(FILES.memories, DEFAULT_MEMORIES),
      ]);
      const result = await generateParallel(route, body, mem.preferences);
      return json(res, result);
    }

    if (method === 'POST' && path === '/api/ai/director-tags/check') {
      return json(res, checkDirectorCardTags(await readJsonBody(req)));
    }

    if (method === 'POST' && path === '/api/wardrobe/check') {
      const body = await readJsonBody(req);
      try { return json(res, checkManualWardrobe(body)); }
      catch (err) { return json(res, {error:err.message}, 400); }
    }

    if (method === 'POST' && path === '/api/ai/insert-step') {
      const body = await readJsonBody(req);
      const [route, mem] = await Promise.all([
        resolveTextRoute(body.modelChoice),
        readJson(FILES.memories, DEFAULT_MEMORIES),
      ]);
      const result = await insertSequenceStep(route, body, mem.preferences);
      return json(res, result);
    }

    if (method === 'POST' && path === '/api/ai/select-tags') {
      const body = await readJsonBody(req);
      const [route, mem, lib] = await Promise.all([
        resolveTextRoute(body.modelChoice),
        readJson(FILES.memories, DEFAULT_MEMORIES),
        getMergedLibrary(),
      ]);
      const result = await selectSingleImageTags(route, body, lib.categories, mem.preferences);
      return json(res, result);
    }

    if (method === 'POST' && path === '/api/ai/revise') {
      const body = await readJsonBody(req);
      const [route, mem] = await Promise.all([
        resolveTextRoute(body.modelChoice),
        readJson(FILES.memories, DEFAULT_MEMORIES),
      ]);
      const chatKey = String(body.chatKey || 'default');
      const chatHistory = mem.chats[chatKey] || [];
      const result = await revisePromptWithAI(route, body, mem.preferences, chatHistory);
      if (body.assistantMode === true && result.intent==='compose') return json(res,result);

      const savedMemories = await enqueueWrite(async () => {
        const latest = await readJson(FILES.memories, DEFAULT_MEMORIES);
        const newlyAdded = [];
        for (const r of result.remember || []) {
          const entry = addPreferenceToMemories(latest, r);
          if (entry) newlyAdded.push(entry);
        }
        const list = (latest.chats[chatKey] ||= []);
        const now = new Date().toISOString();
        list.push({ role: 'user', text: String(body.instruction || '').slice(0, body.assistantMode === true ? 6000 : 500), createdAt: now });
        list.push({ role: 'assistant', text: result.reply.slice(0, body.assistantMode === true ? 6000 : 400), createdAt: now });
        if (list.length > 20) list.splice(0, list.length - 20);
        await atomicJson(FILES.memories, latest);
        return { preferences: latest.preferences, newlyAdded, chat: list };
      });
      return json(res, { ...result, ...savedMemories });
    }

    if (method === 'POST' && path === '/api/ai/preset-search') {
      const body = await readJsonBody(req);
      const route = await resolveTextRoute(body.modelChoice);
      const keywords = await expandPresetSearchQuery(route, body.query);
      return json(res, { keywords });
    }

    if (method === 'POST' && path === '/api/ai/translate') {
      const body = await readJsonBody(req);
      const route = await resolveTextRoute(body.modelChoice);
      return json(res, await translateWithAI(route, body.text, body.direction));
    }

    if (method === 'POST' && path === '/api/ai/character-lookup') {
      const body = await readJsonBody(req);
      const [route, base] = await Promise.all([
        resolveTextRoute(body.modelChoice),
        loadBaseLibrary(),
      ]);
      return json(res, await lookupCharacterWithAI(route, body.name, base.gameTagMap));
    }

    if (path === '/api/local-taggers' && method === 'GET') return json(res,{models:await listLocalTaggers(DATA_DIR)});
    if (path === '/api/local-taggers' && method === 'POST') {
      const body=await readJsonBody(req);
      const settings=await prepareLocalTaggerConfig(DATA_DIR,body.mode,body.modelDir);
      await atomicJson(join(DATA_DIR,'.local-image-taggers.json'),settings);
      return json(res,{models:await listLocalTaggers(DATA_DIR)});
    }
    if (method === 'POST' && path === '/api/ai/vision-tag') {
      const body = await readJsonBody(req);
      const dataUrl = String(body.imageDataUrl || '');
      let metadata = null;
      if (!body.forceVision && dataUrl.startsWith('data:image/png;base64,')) {
        const b64 = dataUrl.slice('data:image/png;base64,'.length);
        metadata = extractPngMetadata(Buffer.from(b64, 'base64'));
      }
      if (metadata && !body.forceVision) {
        return json(res, { source: 'metadata', metadata, tags: [], summary: '已直接读取图片内嵌生成参数' });
      }
      const taggerMode = body.taggerMode === 'none' && body.localOnly ? 'configured' : (body.taggerMode ?? (body.localOnly ? 'standard' : 'configured'));
      if (taggerMode !== 'configured') {
        const controller = new AbortController();
        const cancelled = () => { if (!res.writableEnded) controller.abort(); };
        res.once('close',cancelled);
        if (res.destroyed) controller.abort();
        let result;
        try { result = await runLocalImageTagger(DATA_DIR, taggerMode, dataUrl, controller.signal); }
        catch (err) { if (controller.signal.aborted) return; throw err; }
        finally { res.removeListener('close',cancelled); }
        if (controller.signal.aborted) return;
        if (result) {
          const clean = normalizeVisionReverse(result,result.model);
          return json(res,{ source:'vision', metadata, model:result.model, tags:clean.positive,
            negative:clean.negative, uncertain:clean.uncertain, summary:clean.summary, taggerApproximate:true });
        }
      }
      if (body.localOnly) throw new Error('\u672a\u914d\u7f6e\u672c\u673a\u89c6\u89c9\u6253\u6807\u6a21\u578b\u3002');
      const cfg = await loadAiConfigRaw();
      const route = cfg.vision?.base ? cfg.vision : cfg.text;
      const visionRes = await visionTagImage(route, dataUrl, body.prompt);
      return json(res, { source: 'vision', metadata, ...visionRes });
    }

    // 9. LoRAs & Image Saving
    if (method === 'GET' && path === '/api/loras/inspect') {
      const settings = await readJson(FILES.settings, DEFAULT_SETTINGS);
      const dir = settings.loraDir || DEFAULT_SETTINGS.loraDir;
      try {
        const files = [];
        const walk = async (cur, rel = '') => {
          const entries = await readdir(cur, { withFileTypes: true });
          for (const e of entries) {
            const nextRel = rel ? `${rel}/${e.name}` : e.name;
            if (e.isDirectory()) await walk(join(cur, e.name), nextRel);
            else if (/\.(safetensors|pt|ckpt)$/i.test(e.name)) files.push(nextRel);
          }
        };
        await walk(dir);
        const items = [];
        for (const rel of files.sort()) {
          const full = join(dir, rel);
          const bare = rel.split(/[\\/]/).pop().replace(/\.(safetensors|pt|ckpt)$/i, '');
          const meta = { outputName: '', title: '', activationText: '', topTags: [] };
          if (/\.safetensors$/i.test(rel)) {
            let fh = null;
            try {
              fh = await open(full, 'r');
              const lenBuf = Buffer.alloc(8);
              await fh.read(lenBuf, 0, 8, 0);
              const hdrLen = Number(lenBuf.readBigUInt64LE(0));
              if (hdrLen > 0 && hdrLen <= 4 * 1024 * 1024) {
                const hdrBuf = Buffer.alloc(hdrLen);
                await fh.read(hdrBuf, 0, hdrLen, 8);
                const hdr = JSON.parse(hdrBuf.toString('utf8'));
                const mm = hdr?.__metadata__ || {};
                meta.outputName = String(mm.ss_output_name || '');
                meta.title = String(mm['modelspec.title'] || mm.modelspec_title || '');
                meta.activationText = String(mm.ss_activation_text || mm.activation_text || '');
                if (mm.ss_tag_frequency) {
                  const tf = JSON.parse(mm.ss_tag_frequency);
                  const counts = new Map();
                  for (const ds of Object.values(tf)) {
                    if (!ds || typeof ds !== 'object') continue;
                    for (const [tag, cnt] of Object.entries(ds)) {
                      counts.set(tag, (counts.get(tag) || 0) + Number(cnt || 0));
                    }
                  }
                  meta.topTags = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t]) => t.trim());
                }
              }
            } catch { /* ignore malformed metadata */ }
            finally { if (fh) await fh.close().catch(() => {}); }
          }
          let sidecarTrigger = '';
          let sidecarName = '';
          const stemPath = full.replace(/\.(safetensors|pt|ckpt)$/i, '');
          for (const ext of ['.json', '.civitai.info']) {
            try {
              const doc = JSON.parse(await readFile(stemPath + ext, 'utf8'));
              const tw = Array.isArray(doc?.trainedWords) ? doc.trainedWords[0] : (doc?.trigger || doc?.activation_text || '');
              if (tw && !sidecarTrigger) sidecarTrigger = String(tw).trim();
              if (doc?.name && !sidecarName) sidecarName = String(doc.name).trim();
            } catch { /* no sidecar */ }
          }
          const zhMatch = /^zh_([a-z0-9]+)_v\d+$/i.exec(bare);
          const inferredTrigger = sidecarTrigger
            || (meta.activationText ? meta.activationText.split(/[,，]/)[0].trim() : '')
            || (zhMatch ? `chr_${zhMatch[1].toLowerCase()}` : '');
          items.push({ file: rel, bare, name: sidecarName || meta.title || '', meta, inferredTrigger });
        }
        return json(res, { ok: true, items });
      } catch (err) {
        return json(res, { ok: false, items: [], error: err.message });
      }
    }

    if (method === 'GET' && path === '/api/loras') {
      const settings = await readJson(FILES.settings, DEFAULT_SETTINGS);
      const dir = settings.loraDir || DEFAULT_SETTINGS.loraDir;
      const port = Number(settings.comfyPort) || 8188;
      const loaderSpecs = await Promise.allSettled(['LoraLoader','LoraLoaderModelOnly'].map(async name => {
        const response = await fetch('http://127.0.0.1:'+port+'/object_info/'+name,{signal:AbortSignal.timeout(1500)});
        if (!response.ok) throw new Error('Loader inventory unavailable');
        const data = await response.json();
        const names = data?.[name]?.input?.required?.lora_name?.[0];
        if (!Array.isArray(names)) throw new Error('Loader inventory unavailable');
        return names.filter(x => typeof x === 'string' && /\.(safetensors|pt|ckpt)$/i.test(x));
      }));
      const mergeNames = values => [...new Map(values.map(x=>[x.replaceAll('\\','/').toLowerCase(),x])).values()].sort();
      const validSpecs = loaderSpecs.filter(r=>r.status==='fulfilled');
      const loadableLoras = validSpecs.length ? mergeNames(validSpecs.flatMap(r=>r.value)) : null;
      try {
        const items = [];
        const walk = async (cur, rel = '') => {
          const entries = await readdir(cur, { withFileTypes: true });
          for (const e of entries) {
            const nextRel = rel ? `${rel}/${e.name}` : e.name;
            if (e.isDirectory()) await walk(join(cur, e.name), nextRel);
            else if (/\.(safetensors|pt|ckpt)$/i.test(e.name)) items.push(nextRel);
          }
        };
        await walk(dir);
        return json(res, { ok:true, loras:mergeNames([...items,...(loadableLoras||[])]), loadableLoras });
      } catch (err) {
        return json(res, loadableLoras == null ? {ok:false,loras:[],loadableLoras,error:err.message} : {ok:true,loras:loadableLoras,loadableLoras});
      }
    }

    if (method === 'POST' && path === '/api/save-image') {
      const body = await readJsonBody(req);
      const settings = await readJson(FILES.settings, DEFAULT_SETTINGS);
      const base = settings.comfyOutputDir || DEFAULT_SETTINGS.comfyOutputDir;
      const filename = String(body.filename || '');
      const subfolder = String(body.subfolder || '');
      if (!filename || filename.includes('..') || subfolder.includes('..')) {
        return json(res, { error: '无效文件名' }, 400);
      }
      const src = resolve(base, subfolder, filename);
      if (!src.startsWith(resolve(base))) return json(res, { error: '路径越界' }, 403);
      const ext = extname(filename) || '.png';
      const outName = `${Date.now()}_${randomUUID().slice(0, 6)}${ext}`;
      await copyFile(src, join(SAVED_IMAGES_DIR, outName));
      return json(res, { ok: true, url: `/saved-images/${outName}`, file: outName });
    }

    return json(res, { error: `未找到接口：${method} ${path}` }, 404);
  } catch (err) {
    const status = err.status || 500;
    return json(res, { error: err.message || String(err) }, status);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Prompt-Studio server listening at http://127.0.0.1:${PORT}`);
});
