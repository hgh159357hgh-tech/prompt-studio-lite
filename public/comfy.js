import { sequenceCameraPrompt } from './close-focus.js';
import { describeWorkflow, compatibleModels, customModels, manualModelAllowed, validateWorkflowOverrides, applyWorkflowWrites, summarizeWorkflow } from './workflow-params.js';

import { frameSpecFor, usesExplicitDefaultFrame, applyFramePlan, applyManualUpscaleSize, buildRefineGraph, workflowOutputSize, applyLegacyFrameDirection, prepareRefineSource, upscaleSize, applyFastOutput, buildFastSharpGraph, FAST_SOURCE_PREFIX, standaloneUpscaleSize, buildStandaloneUpscaleGraph } from './frame-render.js';

const COMFY_CTRL = new Set(['fixed', 'increment', 'decrement', 'randomize']);
const specCache = new Map();

export const LORA_STORAGE_KEYS = {
  char: 'pg_lora_cfg_v8',
  styleList: 'pg_style_list_v1',
  styleLora: 'pg_style_lora_v1',
};

export const CHAR_LORAS_DEFAULT = [];

const CURATED_ANIMA_ADDON_FILES = [];
const CURATED_ANIMA_ADDON_ROWS = CURATED_ANIMA_ADDON_FILES.map(({ dir, addedIn, ...row }) => row);
const curatedAnimaPaths = new Map(CURATED_ANIMA_ADDON_FILES.map(({ dir, file }) => [file.toLowerCase(), dir + "\\" + file + ".safetensors"]));
curatedAnimaPaths.set("via_realistic_pussy_anima", "_anima_concept\\VIA_Realistic_Pussy_Anima.safetensors");
const addonKey = file => bareLoraName(file).toLowerCase();
const STANDALONE_NFFA_STYLES = [];
export function isStandaloneNffaStyle(file) { return STANDALONE_NFFA_STYLES.has(addonKey(file)); }
export const ANIMA_ADDON_CATALOG_VERSION = 7;

// One-time migration for stably identified, verified local add-ons.
export function mergeAnimaAddonCatalog(list, charLoras, previousVersion = 0) {
  const next = list.slice();
  const byName = new Map(next.map((r, i) => [addonKey(r?.file), i]));
  for (const { dir, addedIn = 1, ...row } of CURATED_ANIMA_ADDON_FILES) {
    if (addedIn <= previousVersion) continue;
    if (isCharLoraFile(row.file, charLoras)) continue;
    const key = addonKey(row.file);
    if (byName.has(key)) {
      const i = byName.get(key);
      next[i] = { ...next[i], label: row.label };
    } else {
      byName.set(key, next.length);
      next.push({ ...row });
    }
  }
  // Add publisher helpers to existing imports without resetting user controls.
  if (previousVersion < 5) {
    const enriched = new Set(["shsk-v2_anima_lora", "brnsk-v2_anima_lora"]);
    for (const row of CURATED_ANIMA_ADDON_ROWS) {
      const key = addonKey(row.file);
      if (!enriched.has(key) || !byName.has(key)) continue;
      const index = byName.get(key), old = next[index];
      const kept = String(old.trigger || "").split(",").map(t => t.trim()).filter(Boolean);
      const missing = row.trigger.split(",").map(t => t.trim()).filter(t => !kept.some(k => k.toLowerCase() === t.toLowerCase()));
      if (missing.length) next[index] = {...old, trigger:[...kept,...missing].join(", ")};
    }
  }
  // Update the shipped trigger, without replacing any custom wording or strength.
  if (previousVersion < 6) {
    const key = 'breasts squeeze_anima_v1.0';
    const i = byName.get(key);
    const shipped = CURATED_ANIMA_ADDON_ROWS.find(row => addonKey(row.file) === key);
    const old = next[i];
    if (old && shipped && /^(?:breasts squeeze)?$/i.test(String(old.trigger || '').trim()))
      next[i] = {...old, trigger:shipped.trigger};
  }
  return next;
}

function animaStyleLoaderName(file) {
  const text = String(file || '').trim();
  const known = curatedAnimaPaths.get(addonKey(text));
  if (/^_anima_(?:pose|render|scene|concept|quality)[/\\]/i.test(text)) {
    return text.replaceAll('/', '\\') + (/\.safetensors$/i.test(text) ? '' : '.safetensors');
  }
  return known || (bareLoraName(text) + '.safetensors');
}

export const STYLE_LIST_DEFAULT = [];

STYLE_LIST_DEFAULT.push(...CURATED_ANIMA_ADDON_ROWS);

export const BURN_AREAS = Object.freeze({
  face:'脸部', cheek:'脸颊', neck:'颈部',
  shoulder:'肩膀', arm:'整条手臂', 'upper arm':'上臂', forearm:'前臂', 'back of the hand':'手背',
  chest:'胸部', 'upper chest':'上胸', abdomen:'腹部', 'lower abdomen':'小腹', waist:'腰部', back:'后背',
  thigh:'大腿', knee:'膝盖', calf:'小腿',
});
const BURN_AUTO_AREAS = ['forearm', 'shoulder', 'upper arm'];
const BURN_AREA_ALIASES_EN = {'whole arm':'arm', 'entire arm':'arm', 'hand':'back of the hand', 'stomach':'abdomen', 'belly':'abdomen', 'lower belly':'lower abdomen', 'lower back':'waist'};
const BURN_AREA_ALIASES_ZH = {
  脸部:'face',面部:'face',脸上:'face',脸:'face',脸颊:'cheek',颧骨:'cheek',颈部:'neck',脖子:'neck',
  肩膀:'shoulder',肩头:'shoulder',手臂:'arm',整条手臂:'arm',上臂:'upper arm',前臂:'forearm',小臂:'forearm',手背:'back of the hand',
  上胸:'upper chest',胸口:'chest',胸部:'chest',腹部:'abdomen',肚子:'abdomen',小腹:'lower abdomen',下腹:'lower abdomen',下腹部:'lower abdomen',腰部:'waist',腰侧:'waist',腰:'waist',后背:'back',背部:'back',背上:'back',
  大腿:'thigh',膝盖:'knee',小腿:'calf',
};
const burnAreaTerms = keys => [...new Set(keys)].sort((a,b)=>b.length-a.length).map(escapeRegExp).join('|');
const BURN_AREA_EN = burnAreaTerms([...Object.keys(BURN_AREAS), ...Object.keys(BURN_AREA_ALIASES_EN)]);
const BURN_AREA_ZH = burnAreaTerms(Object.keys(BURN_AREA_ALIASES_ZH));
const AUTO_BURN_TAG = new RegExp('^brnsk-v2 on (?:' + burnAreaTerms(Object.keys(BURN_AREAS)) + ')$', 'i');
const BURN_POS_TAG = /\bbrnsk-v2\s+on\s+[^,，;\n]+/i;
export function isBurnSkin(file) {
  return bareLoraName(file).toLowerCase() === 'brnsk-v2_anima_lora';
}
function burnAreaFromIdea(idea) {
  const text = String(idea || '');
  if (!text || /(?:不要|避免|禁止).{0,8}(?:烧伤|烧痕)|\b(?:no|without|avoid)\s+(?:burns?|scars?)\b/i.test(text)) return '';
  const en = text.match(new RegExp('\\b(?:brnsk-v2|burn(?:t|ed|s)?(?:[ _-]+scars?)?|charred skin)\\s+(?:on|around|across|over)\\s+(?:(?:the|his|her|left|right)\\s+)*(' + BURN_AREA_EN + ')\\b', 'i'))?.[1]?.toLowerCase();
  if (en) return BURN_AREA_ALIASES_EN[en] || en;
  const cn = text.match(new RegExp('(' + BURN_AREA_ZH + ')(?:上|处|有|留下|出现|带有|的){0,8}(?:烧伤|烧痕|灼伤|焦痕)'))?.[1]
    || text.match(new RegExp('(?:烧伤|烧痕|灼伤|焦痕)(?:的位置)?[在到于：:\\s]*(?:左|右)?(' + BURN_AREA_ZH + ')'))?.[1];
  return BURN_AREA_ALIASES_ZH[cn] || '';
}
export const BURN_AUTO_MAX = 6;
export function burnManualAreas(row) {
  const raw = Array.isArray(row?.burnAreas) ? row.burnAreas : [row?.burnArea];
  return [...new Set(raw.filter(x => typeof x === 'string' && Object.hasOwn(BURN_AREAS, x)))];
}
export function burnAreaMode(row) {
  return ['auto','manual'].includes(row?.burnMode) ? row.burnMode : burnManualAreas(row).length ? 'manual' : 'auto';
}
export function burnAutoCount(row) {
  const value = Number(row?.burnAutoCount);
  return Number.isInteger(value) && value >= 1 && value <= BURN_AUTO_MAX ? value : 1;
}
function autoBurnAreas(row, positive, seed, anchor = '') {
  const faceOnly = /\b(?:face focus|face close[- ]up|head shot|close[- ]up of (?:the )?face)\b/i.test(String(positive));
  const count = burnAutoCount(row);
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  const one = anchor || (faceOnly ? 'cheek' : BURN_AUTO_AREAS[(h >>> 0) % BURN_AUTO_AREAS.length]);
  if (count === 1) return [one];
  const visible = faceOnly ? ['cheek', 'neck', 'shoulder', 'forearm', 'upper chest', 'back of the hand', 'back'] :
    ['forearm', 'shoulder', 'cheek', 'neck', 'upper chest', 'waist', 'back', 'thigh', 'calf'];
  const picked = [one], pool = visible.filter(k => k !== one &&
    !(one === 'upper arm' && k === 'forearm'));
  while (picked.length < count && pool.length) {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    picked.push(pool.splice((h >>> 0) % pool.length,1)[0]);
  }
  return picked;
}
export function burnStylePromptTags(row, {positive = '', idea = '', seed = 0} = {}) {
  if (!isBurnSkin(row?.file) || row.on === false || (row.strength != null && Number(row.strength) === 0)) return [];
  const trigger = String(row.trigger || '').trim();
  if (BURN_POS_TAG.test(trigger) || BURN_POS_TAG.test(String(positive))) return [trigger].filter(Boolean);
  const explicit = burnAreaFromIdea(idea);
  const selected = burnManualAreas(row);
  const manual = burnAreaMode(row) === 'manual';
  // Manual choices are complete, not a request to fill the remaining slots.
  const areas = manual && selected.length ? selected : autoBurnAreas(row, positive, seed, explicit);
  return [...areas.map(area => 'brnsk-v2 on ' + area), trigger].filter(Boolean);
}

export const GELLY_BODY_FILE = 'gelly_body_v3';
export const GELLY_COLORS = Object.freeze({ red:'红', blue:'蓝', purple:'紫', cyan:'青', green:'绿', pink:'粉', yellow:'黄', orange:'橙', white:'白', black:'黑', gray:'灰' });
const GELLY_PALETTE = ['red','blue','purple','cyan'];
const GELLY_EN = Object.keys(GELLY_COLORS).join('|');
const GELLY_ZH = Object.fromEntries(Object.entries(GELLY_COLORS).map(([en,zh])=>[zh,en]).concat([['橘','orange']]));

export function isGellyBody(file) {
  return bareLoraName(file).toLowerCase() === GELLY_BODY_FILE;
}

export function bodyColorFromIdea(idea) {
  const txt = String(idea || '').toLowerCase();
  const rules = [
    [new RegExp('\\b(' + GELLY_EN + ') (?:gelly )?body\\b', 'gi'), c => c],
    [new RegExp('\\bbody\\s+(?:color\\s+)?(?:is|in|turns|becomes|should be)\\s+(' + GELLY_EN + ')\\b', 'gi'), c => c],
    [/([红蓝紫青绿粉黄橙橘白黑灰])(?:色)?(?:的)?(?:凝胶|半透明)?(?:身体|躯体)/g, c => GELLY_ZH[c]],
    [/(?:身体|躯体)(?:的颜色)?[\s:：]*(?:是|为|用|改成|变成|呈|想要)?\s*([红蓝紫青绿粉黄橙橘白黑灰])(?:色)?(?:的|[，。；、\s]|$)/g, c => GELLY_ZH[c]],
  ];
  let best = null;
  for (const [re, convert] of rules) for (const m of txt.matchAll(re)) {
    const color = convert(m[1]);
    if (color && (!best || m.index > best.at)) best = { color, at: m.index };
  }
  return best?.color || '';
}

export function gellyBodyColor(config, context = {}) {
  if (!context || typeof context !== 'object') context = {};
  const row = (config?.styleList || []).find(r => isGellyBody(r?.file) && r.on !== false && (r.strength == null || Number(r.strength) !== 0));
  if (!row) return '';
  const manual = String(row.bodyColor || '').toLowerCase();
  if (Object.hasOwn(GELLY_COLORS, manual)) return manual;
  const explicit = bodyColorFromIdea(context.idea);
  if (explicit) return explicit;
  let h = 2166136261;
  for (const ch of String(context.key || 'gelly-default')) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return GELLY_PALETTE[(h >>> 0) % GELLY_PALETTE.length];
}

function withoutGellyBodyTags(prompt) {
  const materialTag = new RegExp('^(?:gelly body|(?:' + GELLY_EN + ') (?:gelly )?body)$', 'i');
  return String(prompt || '').split(/[,，\n]/).map(t=>t.trim()).filter(t=>t && !materialTag.test(t)).join(', ');
}

export function withGellyBodyTags(prompt, color) {
  if (!Object.hasOwn(GELLY_COLORS, color)) return prompt;
  return ['gelly body', color + ' body', withoutGellyBodyTags(prompt)].filter(Boolean).join(', ');
}

export const LORA_EXTRA_CATEGORIES = ['style', 'pose', 'detail', 'concept', 'material'];

export function inferStyleCategory(item) {
  if (isGellyBody(item?.file)) return 'material';
  const cat = String(item?.category || '').trim();
  if (LORA_EXTRA_CATEGORIES.includes(cat)) return cat;
  const bare = bareLoraName(item?.file).toLowerCase();
  const hit = STYLE_LIST_DEFAULT.find(d => bareLoraName(d.file).toLowerCase() === bare);
  if (hit?.category) return hit.category;
  if (/pose|poser|slider|armlock|bear_position|jumping/i.test(bare)) return 'pose';
  if (/detail|tweaker|shinyskin|specularskin/i.test(bare)) return 'detail';
  if (/np5\d|pussy|krea2|helper|snofs/i.test(bare)) return 'concept';
  return 'style';
}

export const STYLE_LORA_DEFAULT = Object.freeze({});

const CHAR_LORA_PREFIX_RE = /^(xin_lora|zh_(?:ehm|nnl|ahq|xz|nixia|myr|ch|zhenhong|bohe))_v\d+$/i;

export function bareLoraName(name) {
  return String(name || '').split(/[\\/]/).pop().replace(/\.safetensors$/i, '').trim();
}

export const WAI_LIGHT_WORKFLOW = 'WAI_v17_anime_light_832x1216';
const lightFamilyRe = /illustrious|(?:^|[^a-z])(?:wai|illust|illu|illuu|il\d+)(?:[^a-z]|$)|waiillust|(?:1|i)llust|flanime|quillworks|光辉/i;
const animaFamilyRe = /anima|(?:^|[_. /-])ani(?:[_. /-]|$)/i;
export function knownLoraFamily(file) {
  const name = String(file || '').replaceAll('\\','/');
  if (/^_anima(?:_|\/)/i.test(name)) return 'anima';
  if (/^_illustrious(?:_|\/)/i.test(name)) return 'illustrious';
  if (/krea[-_ ]?2|\bnffa_k2/i.test(name)) return 'krea2';
  if (lightFamilyRe.test(name)) return 'illustrious';
  if (animaFamilyRe.test(name)) return 'anima';
  return '';
}
export function loraRowFamily(row) {
  return knownLoraFamily(row?.file) || (row?.family === 'illustrious' ? 'illustrious' : 'anima');
}
export function workflowLoraFamily(graph, name = '') {
  const files = Object.values(graph || {}).flatMap(n => [n?.inputs?.ckpt_name,n?.inputs?.unet_name,n?.inputs?.model_name]).filter(Boolean);
  const krea = Object.values(graph || {}).some(n => /TextEncodeQwenImageEdit/i.test(n?.class_type || '') || n?.inputs?.type === 'krea2');
  if (krea || files.some(f=>knownLoraFamily(f)==='krea2')) return 'krea2';
  // CheckpointLoaderSimple is used by SDXL too. Do not assume every SDXL is Illustrious.
  if (files.some(f=>knownLoraFamily(f)==='illustrious')) return 'illustrious';
  if (files.some(f=>knownLoraFamily(f)==='anima')) return 'anima';
  return knownLoraFamily(name) || 'anima';
}
function plainLoraLoaderName(file) {
  const name = String(file || '').trim().replaceAll('/', '\\');
  return /\.(?:safetensors|pt|ckpt)$/i.test(name) ? name : name + '.safetensors';
}

export function isMixedCast(cast) {
  return ['1g1b', '1g2b', '2g1b', '1g3b'].includes(cast);
}

function isInvisibleMan(file) {
  return bareLoraName(file).toLowerCase() === 'invisible_man_v1_epoch_8';
}

export function isCharLoraFile(name, charLoras = CHAR_LORAS_DEFAULT) {
  const bare = bareLoraName(name);
  if (!bare) return false;
  if (CHAR_LORA_PREFIX_RE.test(bare)) return true;
  const low = bare.toLowerCase();
  return (charLoras || []).some(c => {
    const f = bareLoraName(c?.file).toLowerCase();
    return f && f === low;
  });
}

function escapeRegExp(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitTriggers(s) {
  return String(s || '').split(/[;|]/).map(x => x.trim()).filter(Boolean);
}

function buildTriggerRegex(trig) {
  const body = escapeRegExp(trig).replace(/\\\(/g, '\\\\?\\(').replace(/\\\)/g, '\\\\?\\)');
  return new RegExp('(^|[\\s,\\(\\[])' + body + '\\s*[:：]?\\s*\\d*\\.?\\d*\\s*($|[\\s,\\)\\]])', 'i');
}

export function loadLoraConfigFromStorage() {
  const clone = (x) => JSON.parse(JSON.stringify(x));
  let charLoras = clone(CHAR_LORAS_DEFAULT);
  let styleList = clone(STYLE_LIST_DEFAULT);
  const styleLora = clone(STYLE_LORA_DEFAULT);
  try {
    if (typeof localStorage !== 'undefined') {
      const cRaw = localStorage.getItem(LORA_STORAGE_KEYS.char);
      if (cRaw) {
        const parsed = JSON.parse(cRaw);
        if (Array.isArray(parsed) && parsed.length) charLoras = parsed;
      }
      const sRaw = localStorage.getItem(LORA_STORAGE_KEYS.styleList);
      if (sRaw) {
        const parsed = JSON.parse(sRaw);
        if (Array.isArray(parsed)) styleList = parsed;
      }
    }
  } catch { /* ignore storage errors */ }
  return { charLoras, styleList, styleLora };
}

export function saveLoraConfigToStorage(cfg) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (Array.isArray(cfg?.charLoras)) localStorage.setItem(LORA_STORAGE_KEYS.char, JSON.stringify(cfg.charLoras));
    if (Array.isArray(cfg?.styleList)) localStorage.setItem(LORA_STORAGE_KEYS.styleList, JSON.stringify(cfg.styleList));
    if (cfg?.styleLora && typeof cfg.styleLora === 'object') localStorage.setItem(LORA_STORAGE_KEYS.styleLora, JSON.stringify(cfg.styleLora));
  } catch { /* ignore */ }
}

const UPSCALE_CANDIDATES = {
  '2k': ['Anima_2K瞬', '清晰度-2K-放大不重绘', '2K放大'],
  '4k': ['Anima_4K放大', '清晰度-4K-放大不重绘', '清晰度-2K-重绘', '4K放大'],
  '4ks': ['Anima_4K精修', '清晰度-4K-重绘', '清晰度-2K-重绘', '4K精修'],
};

export async function comfyJson(path, opt) {
  const res = await fetch('/comfy' + path, opt);
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    const clean = v=>String(v || '').replace(/\s+/g,' ').trim();
    let detail = clean(txt).slice(0,220);
    try {
      const body = JSON.parse(txt);
      const nodes = Object.entries(body?.node_errors || {}).flatMap(([id,node]) => (node?.errors || []).map(issue => {
        const msg = clean(issue?.message);
        const reason = clean(issue?.details).slice(0,220);
        return [clean(node?.class_type || '节点')+' #'+id, msg, reason && reason!==msg ? reason : ''].filter(Boolean).join('：');
      }));
      detail = nodes.slice(0,2).join('；') || clean(body?.error?.details || body?.error?.message || body?.message).slice(0,220) || detail;
    } catch { /* Some endpoints return plain text rather than JSON. */ }
    throw new Error('ComfyUI HTTP '+res.status+(detail?': '+detail:''));
  }
  return await res.json();
}

export async function listComfyWorkflows() {
  try {
    const list = await comfyJson('/userdata?dir=workflows&recurse=true&split=false');
    return (list || []).filter(f => /\.json$/i.test(f)).map(f => f.replace(/\.json$/i, '')).sort();
  } catch {
    return [];
  }
}

async function comfySpec(type) {
  if (specCache.has(type)) return specCache.get(type);
  try {
    const data = await comfyJson('/object_info/' + encodeURIComponent(type));
    const spec = data?.[type] || null;
    if (spec) specCache.set(type, spec);
    return spec;
  } catch {
    return null;
  }
}

function widgetNames(spec) {
  const req = Object.entries(spec?.input?.required || {});
  const opt = Object.entries(spec?.input?.optional || {});
  return [...req, ...opt]
    .filter(([, meta]) => {
      const t = Array.isArray(meta) ? meta[0] : '';
      return Array.isArray(t) || ['INT', 'FLOAT', 'STRING', 'BOOLEAN', 'COMBO'].includes(t);
    })
    .map(([name]) => name);
}

async function uiWorkflowToApi(wf, { honorImageBypass = false } = {}) {
  if (!wf.nodes) return wf;
  const links = new Map((wf.links || []).map(l => [l[0], { from: l[1], slot: l[2] }]));
  const skip = new Set(['Note', 'MarkdownNote', 'Reroute', 'PrimitiveNode']);
  const api = {};
  for (const n of wf.nodes) {
    if (skip.has(n.type)) continue;
    const spec = await comfySpec(n.type);
    if (!spec) continue;
    const inputs = {};
    for (const inp of (n.inputs || [])) {
      if (inp.link == null) continue;
      const l = links.get(inp.link);
      if (l) inputs[inp.name] = [String(l.from), l.slot];
    }
    const names = widgetNames(spec);
    const vals = n.widgets_values || [];
    let vi = 0;
    for (const name of names) {
      if (inputs[name] !== undefined) continue;
      if (vi >= vals.length) break;
      const v = vals[vi++];
      if (/seed|noise_seed/i.test(name) && typeof v === 'number' && typeof vals[vi] === 'string' && COMFY_CTRL.has(vals[vi])) {
        vi++;
      }
      inputs[name] = v;
    }
    api[String(n.id)] = { class_type: n.type, inputs };
    if (Array.isArray(n.widgets_values) && n.widgets_values.some(v => v && typeof v === 'object' && !Array.isArray(v))) {
      api[String(n.id)]._widgets = structuredClone(n.widgets_values);
    }
  }
  if (honorImageBypass) {
    // In the saved 4K fast template, these image-to-image nodes are in bypass mode.
    const skipImages = new Set(wf.nodes.filter(n => n.mode === 4 &&
      ['AnimaTiledRefine','ColorMatchLite','ImageSharpen','ImageScale'].includes(n.type)).map(n => String(n.id)));
    const resolve = (link, seen = new Set()) => {
      if (!Array.isArray(link) || !skipImages.has(link[0])) return link;
      if (seen.has(link[0]) || link[1] !== 0 || !Array.isArray(api[link[0]]?.inputs?.image)) throw new Error('4K 模板有无法识别的跳过连线，未提交');
      seen.add(link[0]);
      return resolve(api[link[0]].inputs.image, seen);
    };
    for (const [id,node] of Object.entries(api)) {
      if (!skipImages.has(id)) for (const [key,value] of Object.entries(node.inputs)) if (Array.isArray(value)) node.inputs[key]=resolve(value);
    }
    for (const id of skipImages) delete api[id];
  }
  return api;
}

export function extractLorasFromWorkflow(wf) {
  const out = [];
  const seen = new Map();
  const push = (file, strength, on, from) => {
    const bare = bareLoraName(file);
    if (!bare) return;
    const key = bare.toLowerCase();
    const numStr = Number.isFinite(Number(strength)) ? Number(strength) : 1;
    if (seen.has(key)) {
      const prev = seen.get(key);
      if (numStr > Number(prev.strength)) {
        prev.strength = numStr;
        prev.on = !!on;
      }
      return;
    }
    const rec = { file: bare, path: String(file), strength: numStr, on: !!on, from };
    seen.set(key, rec);
    out.push(rec);
  };
  const walkValues = (vals, nodeType) => {
    if (!Array.isArray(vals) || !vals.length) return;
    const objs = vals.filter(v => v && typeof v === 'object' && !Array.isArray(v));
    if (objs.length) {
      for (const o of objs) {
        const nm = o.lora || o.name || o.file || o.lora_name;
        if (!nm) continue;
        const st = o.strength != null ? o.strength : (o.strength_model != null ? o.strength_model : 1);
        push(nm, st, o.on !== false, nodeType);
      }
      return;
    }
    if (typeof vals[0] === 'string' && /lora|\.safetensors/i.test(vals[0])) {
      const st = typeof vals[1] === 'number' ? vals[1] : 1;
      push(vals[0], st, Number(st) > 0.001, nodeType);
    }
  };
  if (Array.isArray(wf?.nodes)) {
    for (const n of wf.nodes) {
      const t = String(n?.type || '');
      const title = String(n?.title || '');
      if (!/lora/i.test(t) && !/lora/i.test(title)) continue;
      walkValues(n.widgets_values, t);
      if (Array.isArray(n?.properties?.loras)) walkValues(n.properties.loras, t);
    }
  } else if (wf && typeof wf === 'object') {
    for (const n of Object.values(wf)) {
      if (!n || typeof n !== 'object') continue;
      if (/^LoraLoader/i.test(n.class_type || '') && n.inputs?.lora_name) {
        const st = Number(n.inputs.strength_model ?? 1);
        push(n.inputs.lora_name, st, st > 0.001, n.class_type);
      }
      if (/power\s*lora/i.test(n.class_type || '')) {
        if (Array.isArray(n._widgets)) walkValues(n._widgets, n.class_type);
        for (const [k, slot] of Object.entries(n.inputs || {})) {
          if (/^lora_\d+$/.test(k) && slot?.lora) {
            push(slot.lora, slot.strength ?? 1, slot.on !== false, n.class_type);
          }
        }
      }
    }
  }
  return out;
}

async function loadLatestGenerationGraph() {
  const hist = await comfyJson('/history?max_items=20');
  for (const rec of Object.values(hist || {}).reverse()) {
    const p = rec?.prompt;
    const graph = Array.isArray(p) ? p[2] : p;
    if (graph && Object.values(graph).some(node => /KSampler/i.test(node?.class_type || '')) &&
        !Object.values(graph).some(node => /^(?:anima\/)?ps_(?:refine|acceptance_)/.test(node?.inputs?.filename_prefix||''))) return structuredClone(graph);
  }
  throw new Error('没有找到最近的一采模板，请先选一个已保存的出图工作流');
}

export async function readWorkflowRawOrApi(workflowName) {
  if (!workflowName) {
    return await loadLatestGenerationGraph();
  }
  const raw = await comfyJson('/userdata/' + encodeURIComponent(`workflows/${workflowName}.json`));
  return (raw && raw.nodes) ? raw : (raw?.workflow || raw);
}

export async function loadComfyGraph(workflowName, options) {
  if (!workflowName) {
    return await loadLatestGenerationGraph();
  }
  const raw = await comfyJson('/userdata/' + encodeURIComponent(`workflows/${workflowName}.json`));
  return await uiWorkflowToApi(raw?.workflow || raw, options);
}

function expandPowerLoraNodes(graph) {
  for (const node of Object.values(graph)) {
    if (!node || typeof node !== 'object') continue;
    if (Array.isArray(node._widgets) && /power\s*lora/i.test(node.class_type || '')) {
      let i = 0;
      for (const w of node._widgets) {
        if (!w || typeof w !== 'object' || Array.isArray(w)) continue;
        const nm = w.lora || w.name || w.file || w.lora_name;
        if (!nm) continue;
        i++;
        const slot = {
          on: w.on !== false,
          lora: String(nm),
          strength: Number(w.strength != null ? w.strength : 1),
        };
        if (w.strengthTwo != null) slot.strengthTwo = Number(w.strengthTwo);
        else if (w.strengthClip != null) slot.strengthTwo = Number(w.strengthClip);
        node.inputs = node.inputs || {};
        node.inputs['lora_' + i] = slot;
      }
    }
    if ('_widgets' in node) delete node._widgets;
  }
}

function prependPromptTags(graph, posId, tags) {
  if (!tags.length || !posId || !graph[posId]?.inputs || typeof graph[posId].inputs.text !== 'string') return;
  const cur = graph[posId].inputs.text.trim();
  const missing = tags.filter(t => {
    const re = new RegExp('(^|[\\s,\\(\\[])' + escapeRegExp(t) + '($|[\\s,\\)\\]])', 'i');
    return !re.test(cur);
  });
  if (missing.length) {
    graph[posId].inputs.text = missing.join(', ') + (cur ? ', ' + cur : '');
  }
}

function findClipFallbackLink(graph, posId, negId) {
  const posClip = posId && graph[posId]?.inputs?.clip;
  if (Array.isArray(posClip)) return posClip.slice();
  const negClip = negId && graph[negId]?.inputs?.clip;
  if (Array.isArray(negClip)) return negClip.slice();
  for (const node of Object.values(graph)) {
    if (/CLIPTextEncode/i.test(node?.class_type || '') && Array.isArray(node?.inputs?.clip)) {
      return node.inputs.clip.slice();
    }
  }
  for (const [id, node] of Object.entries(graph)) {
    if (/CLIPLoader/i.test(node?.class_type || '')) return [String(id), 0];
  }
  return null;
}

export const KUMI_POSE_FILE = 'kumi_undersit_anima_v2';
export const KUMI_POSE_TAG = '@kumi undersit';

export function isKumiPose(file) {
  return bareLoraName(file).toLowerCase() === KUMI_POSE_FILE;
}

const KUMI_SHORT_TEMPLATE = ['masterpiece', 'best quality', 'very aesthetic', 'absurdres', 'newest', '1girl', 'solo', KUMI_POSE_TAG];
const KUMI_HAIR_COLOR = /\b(?:black|white|gray|grey|silver|golden|blonde?|brown|red|orange|yellow|green|blue|purple|violet|pink|cyan|aqua|teal|lavender)\b.*\bhair$/;
const KUMI_HAIR_LENGTH = /^(?:very long|long|medium(?: length)?|short|very short) hair$/;
const KUMI_HAIR_TEXTURE = /^(?:straight|wavy|curly) hair$/;
const KUMI_HAIR_LENGTH_TEXTURE = /^(?:very long|long|medium(?: length)?|short|very short) (?:straight|wavy|curly) hair$/;
const KUMI_HAIR_DETAIL = /^(?:blunt bangs|side swept bangs|bangs|twintails|ponytail|braid|bob cut)$/;
const KUMI_EYE_COLOR = /^(?:(?:sky|light|dark|deep|ice|pale|bright|emerald|golden|rose|steel) )?(?:black|white|gray|grey|silver|gold|golden|brown|red|orange|yellow|green|blue|purple|violet|pink|cyan|aqua|teal|amber|hazel) eyes$/;
const KUMI_GLASSES = /^(?:(?:black|white|red|blue|pink|silver|gold|round|rectangular|rimless|thin framed) )?(?:glasses|eyeglasses)$/;
const kumiTagKey = text => String(text || '').trim().replace(/^\(\s*(.*?):\s*[\d.]+\s*\)$/, '$1').replace(/\s+/g, ' ').toLowerCase();

// Preserve garment labels, not sentences or pose instructions.
const KUMI_GARMENT = /\b(?:shirt|t-?shirt|blouse|top|hoodie|sweatshirt|sweater|cardigan|jacket|coat|blazer|vest|dress|skirt|pants|trousers|jeans|shorts|socks|boots|shoes|sneakers|loafers|leggings|tights|stockings|turtleneck|uniform|suit|kimono|yukata|hanfu|robe|cloak|tunic|armor|armour|overalls|jumpsuit|tracksuit|apron|scarf|gloves|hat|belt|tie|bowtie)\b/;
const KUMI_NO_GARMENT = /\b(?:nude|naked|lingerie|panties|underwear|bra|bikini|swimsuit|sheer|transparent|see[ -]through|micro|open|unbuttoned|unzipped|lift(?:ed|ing)?|pull(?:ed|ing)?|remov(?:ed|ing)|exposed|cleavage|nipples?|breasts?|underboob|bottomless|topless|bare|gripping|holding|standing|sitting|wearing|posing|leaning)\b/;
export function kumiGarmentTags(tags) {
  const source = Array.isArray(tags) ? tags : String(tags || '').split(/[,;\r\n\uFF0C]/);
  return [...new Set(source.map(t => kumiTagKey(String(t || '').split('|')[0]))
    .filter(t => t.length <= 60 && /^[a-z][a-z0-9 -]*$/.test(t) && t.split(' ').length <= 6 &&
      !/^(?:on|under|behind|beside|from)\s/.test(t) && KUMI_GARMENT.test(t) && !KUMI_NO_GARMENT.test(t)))];
}

export function simplifyKumiPrompt(raw, explicit = [], identity = [], trustedAppearance = null) {
  const parts = String(raw || '').split(/[,，\n]/).map(kumiTagKey).filter(Boolean);
  // The renderer supplies the selected character's saved tags. Card prose never fills missing appearance fields.
  const appearance = trustedAppearance === null ? parts : String(trustedAppearance)
    .split(/[;\r\n]/).flatMap(seg => seg.split('|')[0].split(/[,\uFF0C]/)).map(kumiTagKey).filter(Boolean);
  const first = re => appearance.find(tag => re.test(tag));
  const hairColor = appearance.find(tag =>
    /^[a-z][a-z -]*$/.test(tag) && tag.split(' ').length <= 4 &&
    !/\b(?:inner|streaked|streaks|gradient|tips|bangs|holding|pulling|touching|grabbing|hands?|behind)\b/.test(tag) &&
    KUMI_HAIR_COLOR.test(tag));
  const length = first(KUMI_HAIR_LENGTH);
  const texture = first(KUMI_HAIR_TEXTURE);
  const hairShape = first(KUMI_HAIR_LENGTH_TEXTURE) ||
    (length && texture ? length.replace(/ hair$/, '') + ' ' + texture : length || texture);
  const glasses = appearance.find(tag => tag.includes(' ') && KUMI_GLASSES.test(tag)) || first(KUMI_GLASSES);
  // Defaults follow the tested example. A selected male subject or explicit adult
  // cue survives without inheriting the random scene, outfit, or action vocabulary.
  const base = [...KUMI_SHORT_TEMPLATE];
  const castTags = trustedAppearance === null ? parts : [...appearance, ...identity.map(kumiTagKey)];
  if (!castTags.some(tag => /^(?:1girl|1woman)$/.test(tag)) && castTags.some(tag => /^(?:1boy|1man)$/.test(tag))) {
    base[5] = '1boy';
  }
  const age = first(/^(?:adult(?: (?:woman|man))?|mature (?:woman|man))$/);
  const id = identity.map(s => String(s || '').trim()).find(s => s.length <= 90 && s && !/[,，\n@]/.test(s));
  const savedFeatures = trustedAppearance === null ? [] : appearance.filter(t =>
    /^(?:colored inner [a-z]+ hair|(?:pale|fair|tan|dark|olive|brown|freckled) skin|freckles|slender|slim|muscular|tall|hair between eyes|hair strands|ahoge)$/.test(t) ||
    /^[a-z][a-z -]{0,35}\b(?:earrings|necklace|bracelet|hair clip|hairpin|headband)$/.test(t));
  const tags = [...base, hairColor, hairShape, first(KUMI_HAIR_DETAIL), first(KUMI_EYE_COLOR), glasses, age, id, ...savedFeatures,
    ...explicit.map(kumiTagKey)];
  const seen = new Set();
  return tags.filter(tag => {
    if (!tag || seen.has(kumiTagKey(tag))) return false;
    seen.add(kumiTagKey(tag));
    return true;
  }).join(', ');
}

function disableEmbeddedLoras(graph) {
  for (const node of Object.values(graph)) {
    if (/^LoraLoader/i.test(node.class_type || '')) {
      if ('strength_model' in (node.inputs || {})) node.inputs.strength_model = 0;
      if ('strength_clip' in (node.inputs || {})) node.inputs.strength_clip = 0;
      if (isKumiPose(node.inputs?.lora_name)) node.inputs.lora_name = animaStyleLoaderName(KUMI_POSE_FILE);
    }
    if (/power\s*lora/i.test(node.class_type || '')) {
      for (const [key, slot] of Object.entries(node.inputs || {})) {
        if (!/^lora_\d+$/.test(key) || !slot?.lora) continue;
        slot.on = false;
        slot.strength = 0;
        if ('strengthTwo' in slot) slot.strengthTwo = 0;
      }
    }
  }
}

// Only these conditioning inputs contribute to output 0. Never search model, image or latent links.
const conditioningInputs = new Map([
  ...['ConditioningSetArea','ConditioningSetAreaPercentage','ConditioningSetAreaStrength',
    'ConditioningSetMask','ConditioningSetTimestepRange','ConditioningZeroOut','ControlNetApply']
    .map(type=>[type,['conditioning']]),
  ['ConditioningCombine',['conditioning_1','conditioning_2']],
  ['ConditioningConcat',['conditioning_to','conditioning_from']],
  ['ConditioningAverage',['conditioning_to','conditioning_from']],
  ['ControlNetApplyAdvanced',['positive']],
]);

function positiveTextNodes(graph, samplers, side = 'positive') {
  // First identify complete paths. An unknown or cyclic branch grants no write access.
  const paths = new Map(), visiting = new Set();
  function trace(link) {
    if (!Array.isArray(link) || link[1] !== 0) return false;
    const id = String(link[0]), node = graph[id];
    if (!node?.inputs || visiting.has(id)) return false;
    if (paths.has(id)) return paths.get(id) !== null;
    const keys = conditioningInputs.get(node.class_type);
    if (!keys) {
      const encoder = /^(?:CLIPTextEncode|CLIPTextEncodeSDXLRefiner|CLIPTextEncodeFlux|CLIPTextEncodeLumina2|CLIPTextEncodeHunyuanDiT)$/.test(node.class_type);
      const valid = encoder && typeof node.inputs.text === 'string';
      paths.set(id, valid ? [] : null);
      return valid;
    }
    visiting.add(id);
    const inputs = keys.filter(k=>trace(node.inputs[k]));
    visiting.delete(id);
    paths.set(id, inputs.length ? inputs : null);
    return inputs.length > 0;
  }
  const roots = samplers.filter(s=>trace(s.inputs?.[side]));
  const shared = new Set();
  for (const [id,node] of Object.entries(graph)) {
    for (const [key,link] of Object.entries(node.inputs || {})) {
      if (!Array.isArray(link) || !paths.get(String(link[0]))) continue;
      if ((key===side && roots.includes(node)) || paths.get(id)?.includes(key)) continue;
      shared.add(String(link[0]));
    }
  }
  // A shared wrapper keeps its entire original upstream path for negative/other consumers.
  for (const id of shared) {
    for (const k of paths.get(id)) shared.add(String(graph[id].inputs[k][0]));
  }
  const copies = new Map(), encoders = new Set();
  let next = 0;
  for (const id of shared) {
    while (graph[String(++next)]) {}
    copies.set(id,String(next));
    graph[next] = structuredClone(graph[id]);
  }
  function redirect(inputs,key) {
    const dst = copies.get(String(inputs[key][0]));
    if (dst) inputs[key] = [dst,0];
  }
  for (const s of roots) redirect(s.inputs,side);
  for (const [id,keys] of paths) {
    if (!keys) continue;
    const dst = copies.get(id) ?? id;
    for (const k of keys) redirect(graph[dst].inputs,k);
    if (!keys.length) encoders.add(dst);
  }
  return [...encoders];
}

export function patchGraphPrompt(api, { positive, negative, seed, orient, loraConfig, activeCharLoras, kumiSolo = false, gellyContext, workflowName }, positiveIds = []) {
  const graph = structuredClone(api);
  expandPowerLoraNodes(graph);
  const family = workflowLoraFamily(graph, workflowName);
  const light = family === 'illustrious';
  const configured = loraConfig || loadLoraConfigFromStorage();
  const familyForFile = f => {
    const key = bareLoraName(f).toLowerCase();
    const row = [...(configured.charLoras || []), ...(configured.styleList || [])].find(r=>bareLoraName(r?.file).toLowerCase()===key);
    return knownLoraFamily(f) || (row ? loraRowFamily(row) : '');
  };
  const wrongFamily = f => {
    const detected = familyForFile(f);
    return Boolean(detected && detected !== family && (light || detected === 'illustrious'));
  };
  kumiSolo = false; // Retired; old callers must not re-enable the loader.
  for (const node of Object.values(graph)) {
    const inputs = node?.inputs;
    if (!inputs) continue;
    if (/^LoraLoader/i.test(node.class_type || '') && (isKumiPose(inputs.lora_name) || isInvisibleMan(inputs.lora_name) || wrongFamily(inputs.lora_name))) {
      inputs.strength_model = 0;
      if ('strength_clip' in inputs) inputs.strength_clip = 0;
    }
    if (/power\s*lora/i.test(node.class_type || '')) {
      for (const slot of Object.values(inputs)) if (slot && (isKumiPose(slot.lora) || isInvisibleMan(slot.lora) || wrongFamily(slot.lora))) {
        slot.on = false; slot.strength = 0;
        if ('strengthTwo' in slot) slot.strengthTwo = 0;
      }
    }
  }
  if (kumiSolo) {
    disableEmbeddedLoras(graph);
    activeCharLoras = [];
  }

  const savedLoraConfig = configured;
  const useInvisibleMan = isMixedCast(loraConfig?.invisibleManCast);
  const styles = (savedLoraConfig.styleList || STYLE_LIST_DEFAULT).filter(row => !isKumiPose(row?.file) && (light ? loraRowFamily(row)==='illustrious' : loraRowFamily(row)!=='illustrious'));
  const baseLoraConfig = { ...savedLoraConfig, styleList:styles.map(row =>
    isInvisibleMan(row?.file) ? {...row, on:useInvisibleMan} : row) };
  activeCharLoras = Array.isArray(activeCharLoras) ? activeCharLoras.filter(row => !isKumiPose(row?.file) && !isInvisibleMan(row?.file) && (light ? familyForFile(row.file)==='illustrious' : familyForFile(row.file)!=='illustrious')) : activeCharLoras;
  const gellyColor = gellyBodyColor(baseLoraConfig, gellyContext);
  const gellyRow = gellyColor ? (baseLoraConfig.styleList || []).find(r => isGellyBody(r?.file) && r.on !== false && (r.strength == null || Number(r.strength) !== 0)) : null;
  const cfgAll = kumiSolo ? { charLoras: [], styleLora: { ...STYLE_LORA_DEFAULT, nffa: 0, turbo: 0 }, styleList: [
    { file: KUMI_POSE_FILE, trigger: "", strength: 1, strengthClip: 1, category: "pose", on: true },
    ...(gellyRow ? [gellyRow] : []),
  ] } : baseLoraConfig;
  const charLoras = (Array.isArray(cfgAll?.charLoras) ? cfgAll.charLoras : CHAR_LORAS_DEFAULT)
    .filter(row => !isInvisibleMan(row?.file) && (light ? loraRowFamily(row)==='illustrious' : loraRowFamily(row)!=='illustrious'));
  const styleList = Array.isArray(cfgAll?.styleList) ? cfgAll.styleList : STYLE_LIST_DEFAULT;

  const samplers = Object.values(graph).filter(n=>/KSampler/i.test(n?.class_type || ''));
  const ksId = Object.keys(graph).find(id => graph[id]===samplers[0]);
  if (!ksId) throw new Error('工作流中找不到 KSampler 节点');
  const ks = graph[ksId];
  const actualSeed = seed && /^\d+$/.test(String(seed).trim())
    ? Number(seed.trim())
    : Math.floor(Math.random() * 1e14);
  if ('seed' in ks.inputs) ks.inputs.seed = actualSeed;
  if ('noise_seed' in ks.inputs) ks.inputs.noise_seed = actualSeed;

  positiveIds.push(...positiveTextNodes(graph,samplers));
  const posId = positiveIds[0];
  const initialClip = graph[posId]?.inputs?.clip;
  const neg = ks.inputs.negative?.[0];
  const negId = typeof graph[neg]?.inputs?.text === 'string' ? neg : null;
  if (posId && typeof graph[posId]?.inputs?.text === 'string') graph[posId].inputs.text = positive ?? '';
  if (negative && negId && graph[negId]?.inputs && typeof graph[negId].inputs.text === 'string') {
    graph[negId].inputs.text = negative;
  }

  for (const node of Object.values(graph)) {
    if (/EmptyLatentImage/i.test(node?.class_type || '') && node.inputs?.width && node.inputs?.height) {
      const w = Number(node.inputs.width);
      const h = Number(node.inputs.height);
      if (orient === 'wide' && h > w) {
        node.inputs.width = h;
        node.inputs.height = w;
      } else if (orient === 'tall' && w > h) {
        node.inputs.width = h;
        node.inputs.height = w;
      }
    }
  }

  const isKrea2 = family === 'krea2' || (!light && Object.values(graph).some(n =>
    /TextEncodeQwenImageEdit/i.test(n?.class_type || '') ||
    n?.inputs?.type === 'krea2' ||
    /krea2/i.test(n?.inputs?.unet_name || '') ||
    /krea2_style_reference/i.test(n?.inputs?.lora_name || '') ||
    Object.values(n?.inputs || {}).some(v => v && typeof v === 'object' && /krea2/i.test(v.lora || ''))
  ));
  const isKrea2LoraFile = f => /krea2/i.test(bareLoraName(f));
  if (kumiSolo && isKrea2) throw new Error("Kumi LoRA 需要 Anima 工作流");
  if (gellyColor && isKrea2 && typeof graph[posId]?.inputs?.text === "string") {
    graph[posId].inputs.text = withoutGellyBodyTags(graph[posId].inputs.text);
  }

  // 1. 先归零工作流内所有自带角色 LoRA（兼容 LoraLoader / LoraLoaderModelOnly / Power Lora Loader）
  for (const node of Object.values(graph)) {
    if (!node || typeof node !== 'object') continue;
    if (/^LoraLoader/i.test(node.class_type || '') && node.inputs) {
      if (isCharLoraFile(node.inputs.lora_name, charLoras)) {
        node.inputs.strength_model = 0;
        if ('strength_clip' in node.inputs) node.inputs.strength_clip = 0;
      }
    }
    if (/power\s*lora/i.test(node.class_type || '') && node.inputs) {
      for (const [k, slot] of Object.entries(node.inputs)) {
        if (!/^lora_\d+$/.test(k) || !slot || !slot.lora) continue;
        if (isCharLoraFile(slot.lora, charLoras)) {
          slot.on = false;
          slot.strength = 0;
          if ('strengthTwo' in slot) slot.strengthTwo = 0;
        }
      }
    }
  }

  // 2. 风格 LoRA（nffa / turbo 固定节点 + 可勾选风格列表）
  if (!isKrea2) {
    const nodeByBare = new Map();
    const powerSlots = new Set();
    for (const [id, node] of Object.entries(graph)) {
      if (!node || typeof node !== 'object') continue;
      if (/^LoraLoader/i.test(node.class_type || '') && node.inputs?.lora_name) {
        const bareLow = bareLoraName(node.inputs.lora_name).toLowerCase();
        nodeByBare.set(bareLow, id);
      }
      if (/power\s*lora/i.test(node.class_type || '') && node.inputs) {
        for (const [k, slot] of Object.entries(node.inputs)) {
          if (!/^lora_\d+$/.test(k) || !slot?.lora) continue;
          const bareLow = bareLoraName(slot.lora).toLowerCase();
          powerSlots.add(bareLow);
          const sCfg = styleList.find(c => c?.file && !isKrea2LoraFile(c.file) && !isCharLoraFile(c.file, charLoras) && bareLoraName(c.file).toLowerCase() === bareLow);
          if (sCfg) {
            if (sCfg.on === false) {
              slot.on = false;
              slot.strength = 0;
            } else {
              slot.on = true;
              slot.strength = Number(sCfg.strength);
              if ('strengthTwo' in slot) slot.strengthTwo = Number(sCfg.strengthClip ?? sCfg.strength);
            }
          }
        }
      }
    }

    for (const sCfg of styleList) {
      if (!sCfg?.file || isKrea2LoraFile(sCfg.file) || isCharLoraFile(sCfg.file, charLoras)) continue;
      const key = bareLoraName(sCfg.file).toLowerCase();
      const id = nodeByBare.get(key);
      if (id && graph[id]?.inputs) {
        if (sCfg.on === false) {
          graph[id].inputs.strength_model = 0;
          if ('strength_clip' in graph[id].inputs) graph[id].inputs.strength_clip = 0;
        } else {
          graph[id].inputs.strength_model = Number(sCfg.strength);
          if ('strength_clip' in graph[id].inputs) graph[id].inputs.strength_clip = Number(sCfg.strengthClip ?? sCfg.strength);
        }
      }
    }

    const enabledStyleList = styleList.filter(c =>
      c && c.on !== false && c.file && !isKrea2LoraFile(c.file) && !isCharLoraFile(c.file, charLoras)
    );
    const missingStyle = enabledStyleList.filter(c => {
      const k = bareLoraName(c.file).toLowerCase();
      return !nodeByBare.has(k) && !powerSlots.has(k);
    });
    let maxId = Object.keys(graph).reduce((m, k) => Math.max(m, Number(k) || 0), 0);
    if (missingStyle.length) {
      let curModel = ks.inputs.model;
      let curClip = findClipFallbackLink(graph, posId, negId);
      for (const c of missingStyle) {
        const nid = String(++maxId);
        const st = Number(c.strength);
        const sc = Number(c.strengthClip ?? c.strength);
        graph[nid] = {
          class_type: 'LoraLoader',
          inputs: {
            model: curModel,
            ...(curClip ? { clip: curClip } : {}),
            lora_name: light ? plainLoraLoaderName(c.file) : animaStyleLoaderName(c.file),
            strength_model: st,
            strength_clip: sc,
          },
        };
        curModel = [nid, 0];
        curClip = [nid, 1];
      }
      ks.inputs.model = curModel;
      if (curClip) {
        if (posId && graph[posId]?.inputs) graph[posId].inputs.clip = curClip;
        if (negId && graph[negId]?.inputs) graph[negId].inputs.clip = curClip;
      }
    }

    const styleTrigs = [...new Set(enabledStyleList.filter(c => !isGellyBody(c.file)).flatMap(c => {
      const trigger = String(c.trigger || '').trim();
      return isBurnSkin(c.file) ? burnStylePromptTags(c, {positive, idea:gellyContext?.burnIdea ?? gellyContext?.idea, seed:actualSeed}) : [trigger];
    }).filter(Boolean))];
    if (gellyColor && enabledStyleList.some(c => isGellyBody(c.file)) && typeof graph[posId]?.inputs?.text === 'string') {
      graph[posId].inputs.text = withGellyBodyTags(graph[posId].inputs.text, gellyColor);
    }
    if (styleTrigs.length) prependPromptTags(graph, posId, styleTrigs);
  } else {
    /* Krea-2 工作流仅同步 Krea-2 专属 LoRA，绝不混入 Anima 画风权重 */
    const nodeByBare = new Map();
    const powerSlots = new Set();
    for (const [id, node] of Object.entries(graph)) {
      if (!node || typeof node !== 'object') continue;
      if (/^LoraLoader/i.test(node.class_type || '') && node.inputs?.lora_name) {
        nodeByBare.set(bareLoraName(node.inputs.lora_name).toLowerCase(), id);
      }
      if (/power\s*lora/i.test(node.class_type || '') && node.inputs) {
        for (const [k, slot] of Object.entries(node.inputs)) {
          if (!/^lora_\d+$/.test(k) || !slot?.lora) continue;
          const bareLow = bareLoraName(slot.lora).toLowerCase();
          powerSlots.add(bareLow);
          const sCfg = styleList.find(c => c?.file && isKrea2LoraFile(c.file) && bareLoraName(c.file).toLowerCase() === bareLow);
          if (sCfg) {
            if (sCfg.on === false) {
              slot.on = false;
              slot.strength = 0;
            } else {
              slot.on = true;
              slot.strength = Number(sCfg.strength);
              if ('strengthTwo' in slot) slot.strengthTwo = Number(sCfg.strengthClip ?? sCfg.strength);
            }
          }
        }
      }
    }
    for (const sCfg of styleList) {
      if (!sCfg?.file || !isKrea2LoraFile(sCfg.file)) continue;
      const id = nodeByBare.get(bareLoraName(sCfg.file).toLowerCase());
      if (id && graph[id]?.inputs) {
        if (sCfg.on === false) {
          graph[id].inputs.strength_model = 0;
          if ('strength_clip' in graph[id].inputs) graph[id].inputs.strength_clip = 0;
        } else {
          graph[id].inputs.strength_model = Number(sCfg.strength);
          if ('strength_clip' in graph[id].inputs) graph[id].inputs.strength_clip = Number(sCfg.strengthClip ?? sCfg.strength);
        }
      }
    }
    const enabledK2 = styleList.filter(c => c && c.on !== false && c.file && isKrea2LoraFile(c.file));
    const missingK2 = enabledK2.filter(c => {
      const k = bareLoraName(c.file).toLowerCase();
      return !nodeByBare.has(k) && !powerSlots.has(k);
    });
    let maxId = Object.keys(graph).reduce((m, k) => Math.max(m, Number(k) || 0), 0);
    if (missingK2.length) {
      let curModel = ks.inputs.model;
      let curClip = findClipFallbackLink(graph, posId, negId);
      for (const c of missingK2) {
        const nid = String(++maxId);
        const st = Number(c.strength);
        const sc = Number(c.strengthClip ?? c.strength);
        graph[nid] = {
          class_type: 'LoraLoader',
          inputs: {
            model: curModel,
            ...(curClip ? { clip: curClip } : {}),
            lora_name: bareLoraName(c.file) + '.safetensors',
            strength_model: st,
            strength_clip: sc,
          },
        };
        curModel = [nid, 0];
        curClip = [nid, 1];
      }
      ks.inputs.model = curModel;
      if (curClip) {
        if (posId && graph[posId]?.inputs) graph[posId].inputs.clip = curClip;
        if (negId && graph[negId]?.inputs) graph[negId].inputs.clip = curClip;
      }
    }
    const k2Trigs = enabledK2.map(c => String(c.trigger || '').trim()).filter(Boolean);
    if (k2Trigs.length) prependPromptTags(graph, posId, k2Trigs);
  }

  // 3. 动态注入命中的角色 LoRA（支持按当前服装切换权重文件；多角色同文件严格去重不重复挂载）
  if (!isKrea2) {
    const promptForMatch = String(graph[posId]?.inputs?.text ?? positive ?? '');
    const exactCharKey = input => String(input || '').trim().replace(/^\((.+):\s*[\d.]+\)$/, '$1').replace(/\\(?=[()])/g, '').replace(/\s+/g, ' ').toLowerCase();
    const exactCharTags = new Set(promptForMatch.split(/[,\n，]/).map(exactCharKey).filter(Boolean));
    const modelCharTriggers = [];
    const seenCharFiles = new Set();
    const claimedTrigs = new Set();
    const hitChars = [];

    if (Array.isArray(activeCharLoras)) {
      for (const ac of activeCharLoras) {
        if (!ac || !ac.file) continue;
        const bareKey = bareLoraName(ac.file).toLowerCase();
        if (!bareKey) continue;
        const matchTrigs = [ac.trigger, ...(ac.altTriggers || [])].flatMap(splitTriggers);
        if (!matchTrigs.some(trig => buildTriggerRegex(trig).test(promptForMatch))) continue;
        const cfgRow = charLoras.find(r => bareLoraName(r?.file).toLowerCase() === bareKey);
        if (!cfgRow) continue;
        for (const t of matchTrigs) claimedTrigs.add(t.toLowerCase());
        if (seenCharFiles.has(bareKey)) continue;
        if (cfgRow.on === false) continue;
        seenCharFiles.add(bareKey);
        hitChars.push({
          file: cfgRow.file,
          strength: cfgRow.strength,
          strengthClip: cfgRow.strengthClip ?? 1,
        });
      }
    }

    for (const c of charLoras) {
      if (!c || c.on === false || !c.file || (!c.trigger && !c.strictIdentity)) continue;
      const bareKey = bareLoraName(c.file).toLowerCase();
      if (!bareKey || seenCharFiles.has(bareKey)) continue;
      const triggers = splitTriggers(c.trigger);
      const aliases = c.strictIdentity && Array.isArray(c.matchTags) ? c.matchTags : [];
      const matches = c.strictIdentity
        ? [...triggers, ...aliases].some(t => exactCharTags.has(exactCharKey(t)) && !claimedTrigs.has(String(t).toLowerCase()))
        : triggers.some(t => !claimedTrigs.has(t.toLowerCase()) && buildTriggerRegex(t).test(promptForMatch));
      if (matches) {
        if (c.strictIdentity && triggers.length && !triggers.some(t => exactCharTags.has(exactCharKey(t)))) modelCharTriggers.push(triggers[0]);
        seenCharFiles.add(bareKey);
        hitChars.push(c);
      }
    }
    if (modelCharTriggers.length && typeof graph[posId]?.inputs?.text === "string") graph[posId].inputs.text = [...new Set(modelCharTriggers), graph[posId].inputs.text].filter(Boolean).join(", ");
    if (hitChars.length) {
      const mul = hitChars.length > 1 ? 0.75 : 1;
      let curModel = ks.inputs.model;
      let curClip = findClipFallbackLink(graph, posId, negId);
      let maxId = Object.keys(graph).reduce((m, k) => Math.max(m, Number(k) || 0), 0);
      for (const cfg of hitChars) {
        const nid = String(++maxId);
        const roleStrength = cfg.strength === "" || cfg.strength == null ? NaN : Number(cfg.strength);
        const sm = Number(((Number.isFinite(roleStrength) ? roleStrength : 0.7) * mul).toFixed(4));
        const sc = Number(((Number(cfg.strengthClip ?? 1)) * mul).toFixed(4));
        graph[nid] = {
          class_type: 'LoraLoader',
          inputs: {
            model: curModel,
            ...(curClip ? { clip: curClip } : {}),
            lora_name: light ? plainLoraLoaderName(cfg.file) : bareLoraName(cfg.file) + '.safetensors',
            strength_model: sm,
            strength_clip: sc,
          },
        };
        curModel = [nid, 0];
        curClip = [nid, 1];
      }
      ks.inputs.model = curModel;
      if (curClip) {
        if (posId && graph[posId]?.inputs) graph[posId].inputs.clip = curClip;
        if (negId && graph[negId]?.inputs) graph[negId].inputs.clip = curClip;
      }
    }
  }

  // Propagate the final prompt (including triggers) only to proven positive text inputs.
  const primary = graph[posId]?.inputs;
  for (const id of positiveIds.slice(1)) {
    const inputs = graph[id].inputs;
    inputs.text = primary.text;
    if (Array.isArray(initialClip) && inputs.clip?.[0] === initialClip[0] && inputs.clip?.[1] === initialClip[1]) {
      inputs.clip = primary.clip;
    }
  }
  return graph;
}

function extractOutputImage(rec) {
  const outputs = rec?.outputs || {};
  const events = Array.isArray(rec?.status?.messages) ? rec.status.messages : [];
  const validTime = e => Number.isFinite(e?.[1]?.timestamp) && e[1].timestamp > 0;
  const success = events.findLast(e => e?.[0] === 'execution_success' && validTime(e));
  const graph=Array.isArray(rec?.prompt)?rec.prompt[2]:rec?.prompt;
  const rawId=Object.keys(graph||{}).find(id=>graph[id]?.class_type==="SaveImage" && graph[id].inputs?.filename_prefix===FAST_SOURCE_PREFIX);
  const raw=rawId ? outputs[rawId]?.images?.[0] : null;
  for (const [nodeId, out] of Object.entries(outputs)) {
    if(nodeId===rawId) continue;
    const img = out?.images?.[0];
    if (img) {
      const qs = new URLSearchParams({
        filename: img.filename,
        subfolder: img.subfolder || '',
        type: img.type || 'output',
      });
      const scale=raw && graph[graph[nodeId]?.inputs?.images?.[0]];
      const dimensions=scale?.class_type==="ImageScale"?{w:scale.inputs.width,h:scale.inputs.height}:null;
      return {
        imageUrl: '/comfy/view?' + qs.toString(),
        meta: {...img, ...(dimensions ? {dimensions, fastSource:{...raw,width:dimensions.w,height:dimensions.h}} : {}), completedAt: (success || events.findLast(e => e?.[0] === 'executed' && String(e?.[1]?.node) === nodeId && validTime(e)))?.[1]?.timestamp ?? null},
      };
    }
  }
  return null;
}

async function attachLocalPreview(promptId, image) {
  if (image.meta.type !== 'output') return image;
  try {
    const response = await fetch('/api/local-preview/register', {
      method:'POST', signal:AbortSignal.timeout(3200),
      headers:{ 'Content-Type':'application/json', 'X-Prompt-Studio':'1' },
      body:JSON.stringify({ promptId, image:{filename:image.meta.filename,subfolder:image.meta.subfolder,type:image.meta.type} }),
    });
    if (response.ok) {
      const { token } = await response.json();
      if (token) return { ...image, imageUrl:image.imageUrl + '&' + new URLSearchParams({ localPreview:token }) };
    }
  } catch { /* Regular ComfyUI preview remains available. */ }
  return image;
}

let queueCachePromise = null;
let queueCacheAt = 0;
async function getComfyQueueSnapshot(signal) {
  const now = Date.now();
  if (!queueCachePromise || now - queueCacheAt > 350) {
    queueCacheAt = now;
    queueCachePromise = comfyJson('/queue', { signal }).catch(() => null);
  }
  return await queueCachePromise;
}

export async function probeQueueState(promptId, signal) {
  if (!promptId) return { state: 'unknown', queuePos: 0 };
  const q = await getComfyQueueSnapshot(signal);
  if (!q) return { state: 'unknown', queuePos: 0 };
  const running = Array.isArray(q.queue_running) ? q.queue_running : [];
  if (running.some(entry => entry?.[1] === promptId)) {
    return { state: 'running', queuePos: 0 };
  }
  const pending = Array.isArray(q.queue_pending)
    ? [...q.queue_pending].sort((a, b) => Number(a?.[0] ?? 0) - Number(b?.[0] ?? 0))
    : [];
  const idx = pending.findIndex(entry => entry?.[1] === promptId);
  if (idx >= 0) {
    return { state: 'queued', queuePos: idx + 1 };
  }
  return { state: 'unknown', queuePos: 0 };
}

function comfyRunError(record) {
  const messages = record?.status?.messages || [];
  if(messages.some(([type])=>type==='execution_interrupted')) return 'ComfyUI 已中断当前任务';
  const event=messages.find(([type])=>type==='execution_error')?.[1];
  if(event?.node_type&&event?.exception_message) return 'ComfyUI 执行失败（'+event.node_type+'）：'+String(event.exception_message).trim().split('\n')[0].slice(0,180);
  return 'ComfyUI 执行失败';
}
export async function inspectComfyJob(promptId) {
  if (!promptId) return { state: 'missing' };
  try {
    const hist = await comfyJson('/history/' + encodeURIComponent(promptId));
    const rec = hist?.[promptId];
    if (rec) {
      if (rec.status?.status_str === 'error') return { state: 'error', error: comfyRunError(rec) };
      const img = extractOutputImage(rec);
      if (img) return { state: 'done', promptId, ...(await attachLocalPreview(promptId, img)) };
      if (rec.status?.completed) return { state: 'error', error: '任务已结束但未返回图片' };
    }
  } catch { /* fallback to queue check */ }
  try {
    const qs = await probeQueueState(promptId);
    if (qs.state === 'running' || qs.state === 'queued') {
      return { state: 'running', running: qs.state === 'running', queuePos: qs.queuePos };
    }
  } catch { /* ignore */ }
  return { state: 'missing' };
}

export async function pollComfyOutput(promptId, signal, timeoutPolls = 240, onProgress = null) {
  let lastKey = '';
  let activePolls = 0;
  let queuedPolls = 0;
  while (activePolls < timeoutPolls && queuedPolls < 1200) {
    if (signal?.aborted) throw new Error('已取消出图');
    await new Promise(r => setTimeout(r, 1200));
    let hist = null;
    try {
      hist = await comfyJson('/history/' + encodeURIComponent(promptId), { signal });
    } catch {
      activePolls++;
      continue;
    }
    const rec = hist?.[promptId];
    if (rec) {
      if (rec.status?.status_str === 'error') throw new Error(comfyRunError(rec));
      const img = extractOutputImage(rec);
      if (img) return { promptId, ...(await attachLocalPreview(promptId, img)) };
      if (rec.status?.completed) break;
    }
    const qs = await probeQueueState(promptId, signal);
    if (qs.state === 'queued') {
      queuedPolls++;
    } else {
      activePolls++;
    }
    if (onProgress && qs.state !== 'unknown') {
      const k = `${qs.state}:${qs.queuePos}`;
      if (k !== lastKey) {
        lastKey = k;
        onProgress(qs);
      }
    }
  }
  throw new Error('ComfyUI 等待超时');
}

export async function workflowModelInventory(graph, wanted = null) {
  const fields = describeWorkflow(graph).fields.filter(f => f.type === 'model' && (!wanted || Object.hasOwn(wanted, f.key)));
  const result = {};
  await Promise.all(fields.map(async f => {
    let allowed = [];
    try {
      const info = (await comfyJson('/object_info/' + encodeURIComponent(f.classType)))?.[f.classType];
      const spec = info?.input?.required?.[f.input] || info?.input?.optional?.[f.input];
      allowed = Array.isArray(spec?.[0]) ? spec[0] : (Array.isArray(spec?.[1]?.options) ? spec[1].options : []);
    } catch { /* keep the original model when choices are unavailable */ }
    result[f.key] = allowed;
  }));
  return result;
}

export async function workflowModelOptions(graph, wanted = null, workflowName = '', inventory = null) {
  const installed = inventory || await workflowModelInventory(graph,wanted);
  return Object.fromEntries(describeWorkflow(graph).fields.filter(f=>f.type==='model'&&(!wanted||Object.hasOwn(wanted,f.key))).map(f=>{
    const list=installed[f.key]||[];
    return [f.key,[...new Set([...compatibleModels(f.value,list),...customModels(workflowName,f).filter(v=>manualModelAllowed(f,v,list))])]];
  }));
}

export async function prepareComfyWorkflow(workflowName, overrides) {
  const baseGraph = await loadComfyGraph(workflowName);
  const writes = overrides ? validateWorkflowOverrides(baseGraph, overrides, await workflowModelOptions(baseGraph, overrides, workflowName)) : [];
  return { workflowName, baseGraph, writes };
}

export function buildComfySubmissionGraph(prepared, options) {
  const positiveIds = [];
  const models = (prepared.writes || []).filter(([,input])=>/^(ckpt|unet|model)_name$/.test(input));
  // Family gating must use the actual checkpoint submitted, not the template name.
  const baseGraph = models.length ? applyWorkflowWrites(structuredClone(prepared.baseGraph),models) : prepared.baseGraph;
  const globalNegative = String(options?.globalNegative ?? readGlobalNegative()).trim();
  const globalPositive = String(options?.globalPositive ?? readGlobalPositive()).trim();
  const originalSamplers = Object.values(baseGraph).filter(node=>/KSampler/i.test(node?.class_type || ''));
  const originalNegativeIds = positiveTextNodes(baseGraph, originalSamplers, 'negative');
  const negativeBefore = originalNegativeIds.map((id,i)=>mergeNegativeText((i===0 && options.negative) || baseGraph[id]?.inputs?.text || '', globalNegative));
  const negativeContext = [globalNegative, options.negative, ...negativeBefore].filter(Boolean).join(', ');
  const initialPositive = stripOpposedPrompt(mergeFixedPositive(options.positive,globalPositive),negativeContext);
  const graph = patchGraphPrompt(baseGraph, {...options, positive:initialPositive, ...(globalNegative ? {negative:''} : {}), workflowName:prepared.workflowName}, positiveIds);
  applyWorkflowWrites(graph, (prepared.writes || []).filter(([,input])=>!/^(ckpt|unet|model)_name$/.test(input)));
  if(options?.closeFocus || options?.cameraCustom || options?.sceneCustom){
    const focus=options.closeFocus;
    const context=focus?{...options,closeFocus:{...focus,identityTerms:[...(focus.identityTerms||[]),...(options.activeCharLoras||[]).flatMap(row=>[row.trigger,...(row.altTriggers||[])])]}}:options;
    for(const id of positiveIds){const entry=graph[id]?.inputs;if(typeof entry?.text==='string')entry.text=sequenceCameraPrompt(entry.text,context);}
  }
  if (globalNegative) {
    const samplers = Object.values(graph).filter(node=>/KSampler/i.test(node?.class_type || ''));
    const negativeIds = positiveTextNodes(graph, samplers, 'negative');
    for (let i=0;i<negativeIds.length;i++) {
      const input = graph[negativeIds[i]]?.inputs;
      if (typeof input?.text !== 'string') continue;
      input.text = mergeNegativeText(i===0 && options.negative || input.text, globalNegative);
    }
  }
  // LoRA triggers and scene helpers can add terms after the initial cleanup.
  const finalSamplers = Object.values(graph).filter(node=>/KSampler/i.test(node?.class_type || ''));
  const finalNegatives = positiveTextNodes(graph, finalSamplers, 'negative').map(id=>graph[id]?.inputs?.text || '');
  const finalNegativeContext = [globalNegative, options.negative, ...finalNegatives].filter(Boolean).join(', ');
  for (const id of positiveIds) {
    const entry=graph[id]?.inputs;
    if (typeof entry?.text==='string') entry.text=stripOpposedPrompt(mergeFixedPositive(entry.text,globalPositive),finalNegativeContext);
  }
  return graph;
}

export function submittedSamplerSeeds(graph) {
  return Object.entries(graph).filter(([, node]) => /^KSampler(?:Advanced)?$/i.test(node?.class_type || ''))
    .map(([nodeId, node]) => ({nodeId, seed:node.inputs?.seed ?? node.inputs?.noise_seed ?? null}))
    .filter(row => Number.isSafeInteger(row.seed) && row.seed >= 0);
}

export async function runComfyPrompt({ workflowName, workflowOverrides, preparedWorkflow, frame, fastOutput, positive, negative, seed, orient, loraConfig, activeCharLoras, kumiSolo, gellyContext, closeFocus, cameraCustom, sceneCustom, signal, onPromptId, onProgress }) {
  const prepared = preparedWorkflow || await prepareComfyWorkflow(workflowName, workflowOverrides);
  const actualWorkflow=prepared.workflowName||workflowName;
  const lightNative=usesExplicitDefaultFrame(actualWorkflow);
  const spec=frameSpecFor(actualWorkflow,frame,orient,fastOutput);
  const direction=frame?.mode==='workflow'?undefined:orient;
  const prompt = buildComfySubmissionGraph(prepared, { positive, negative, globalNegative:readGlobalNegative(), seed, orient:direction, loraConfig, activeCharLoras, kumiSolo, gellyContext, closeFocus, cameraCustom, sceneCustom });
  const plan = spec ? applyFramePlan(prompt, spec) : null;
  if (!spec) applyLegacyFrameDirection(prompt, direction);
  const dimensions = fastOutput && !lightNative ? applyFastOutput(prompt) : plan?.output || workflowOutputSize(prompt);
  if (signal?.aborted) throw new Error('已取消出图');
  const samplerSeeds = submittedSamplerSeeds(prompt);
  const primarySeed = samplerSeeds[0]?.seed ?? null;
  const workflowParams = { name: prepared.workflowName || '', values: summarizeWorkflow(prompt), ...(plan ? { frame: plan } : {}) };
  const queued = await comfyJson('/prompt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
    signal,
  });
  if (!queued.prompt_id) throw new Error('ComfyUI 未返回 prompt_id');
  queueCacheAt = 0;
  const initialQueue = await probeQueueState(queued.prompt_id, signal);
  await onPromptId?.(queued.prompt_id, initialQueue, {primarySeed, samplerSeeds});
  const output = await pollComfyOutput(queued.prompt_id, signal, 240, onProgress);
  return { ...output, meta: { ...output.meta, workflowParams, primarySeed, samplerSeeds, ...(dimensions ? { dimensions } : {}) } };
}

export async function runComfyRefine({ source, signal, onPromptId, onProgress }) {
  if (!source?.promptId) throw new Error('没有可补跑的一采任务');
  if (signal?.aborted) throw new Error('已取消二采');
  const hist = await comfyJson('/history/' + encodeURIComponent(source.promptId), { signal });
  const stored = hist?.[source.promptId]?.prompt;
  const graph = Array.isArray(stored) ? stored[2] : stored;
  if (!graph) throw new Error('ComfyUI 已没有这次一采的任务记录，需重新出图');
  const spec = await comfySpec('AnimaTiledRefine');
  if (!spec) throw new Error('ComfyUI 没有加载 Anima 分块精修节点');
  const prompt = buildRefineGraph(graph, source.meta);
  if (signal?.aborted) throw new Error('已取消二采');
  const queued = await comfyJson('/prompt', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({prompt}), signal,
  });
  if (!queued.prompt_id) throw new Error('ComfyUI 未返回二采任务号');
  queueCacheAt = 0;
  const initialQueue=await probeQueueState(queued.prompt_id,signal);
  await onPromptId?.(queued.prompt_id,initialQueue);
  const result=await pollComfyOutput(queued.prompt_id,signal,480,onProgress);
  return { ...result, meta:{...result.meta, workflowParams:source.meta?.workflowParams, dimensions:source.meta?.dimensions, firstPassPromptId:source.promptId} };
}

function getImageNaturalSize(srcUrl) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 0, h: img.naturalHeight || 0 });
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = srcUrl;
  });
}

export async function upscaleComfyImage({ srcUrl, srcName, srcMeta, mode, statusCb, onPromptId, onProgress, signal }) {
  if (mode === 'clean') {
    const graph=buildFastSharpGraph(srcMeta?.fastSource);
    const {width:tw,height:th}=srcMeta.fastSource;
    const wfName='4× UltraSharp';
    if(signal?.aborted) throw new Error('已取消补清晰');
    const queued=await comfyJson('/prompt',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:graph}),signal});
    if (!queued.prompt_id) throw new Error('补清晰未返回任务号');
    queueCacheAt=0;
    const initialQueue=await probeQueueState(queued.prompt_id,signal);
    await onPromptId?.(queued.prompt_id,{tw,th,wfName},initialQueue);
    const out=await pollComfyOutput(queued.prompt_id,signal,280,onProgress);
    return {...out, meta:{...out.meta, dimensions:{w:tw,h:th}, primarySeed:srcMeta.primarySeed, workflowParams:srcMeta.workflowParams},w:tw,h:th,wfName};
  }
  if (!['2k','4k','4ks'].includes(mode)) throw new Error('未知放大档位');
  const allWfs = await listComfyWorkflows();
  const candidates = UPSCALE_CANDIDATES[mode] || [];
  let wfName = candidates.find(name => allWfs.includes(name));
  if (!wfName) {
    const regex = mode === '2k' ? /2k|放大/i : mode === '4ks' ? /4k.*精|重绘/i : /4k|清晰度/i;
    wfName = allWfs.find(name => regex.test(name));
  }
  if (!wfName) throw new Error(`未在 ComfyUI 工作流中找到 ${mode.toUpperCase()} 放大工作流（如 ${candidates[0]}）`);

  const graph = structuredClone(await loadComfyGraph(wfName, { honorImageBypass: true }));
  const loadId = Object.keys(graph).find(id => /LoadImage/i.test(graph[id]?.class_type || ''));
  if (!loadId) throw new Error(`工作流「${wfName}」中缺少 LoadImage 节点`);

  const sz = await getImageNaturalSize(srcUrl);
  const { w:tw, h:th } = upscaleSize(sz.w, sz.h, mode);
  applyManualUpscaleSize(graph, {w:tw,h:th}, mode);
  if (signal?.aborted) throw new Error('已取消放大');
  const source = await fetch(srcUrl, {signal});
  if (!source.ok) throw new Error('读取原图失败，未提交放大');
  const fd = new FormData();
  fd.append('image', await source.blob(), 'ps_up_' + Date.now() + '.png');
  fd.append('type','input');
  const upload = await fetch('/comfy/upload/image',{method:'POST',body:fd,signal});
  if (!upload.ok) throw new Error('ComfyUI 接收原图失败，未提交放大');
  const uj = await upload.json();
  if (!uj?.name) throw new Error('ComfyUI 未返回原图文件名，未提交放大');
  graph[loadId].inputs.image = (uj.subfolder ? uj.subfolder + '/' : '') + uj.name;

  statusCb?.(`正在用「${wfName}」放大${tw ? ` → ${tw}×${th}` : ''}…`);
  const queued = await comfyJson('/prompt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: graph, client_id: 'ps-up-' + Date.now().toString(36) }),
    signal,
  });
  if (queued.node_errors && Object.keys(queued.node_errors).length) {
    throw new Error('放大节点报错：' + JSON.stringify(queued.node_errors).slice(0, 140));
  }
  if (!queued.prompt_id) throw new Error('放大提交未返回 prompt_id');
  queueCacheAt = 0;
  const initialQueue = await probeQueueState(queued.prompt_id, signal || null);
  await onPromptId?.(queued.prompt_id, { tw, th, wfName }, initialQueue);
  const out = await pollComfyOutput(queued.prompt_id, signal || null, 280, onProgress);
  return { ...out, meta:{...out.meta, dimensions:{w:tw,h:th}}, w: tw, h: th, wfName };
}

export async function upscaleStandaloneImage({blob,source,choice,onStatus}) {
  const {w,h}=standaloneUpscaleSize(source.w,source.h,choice);
  onStatus?.("正在把原图交给本机 ComfyUI…");
  const fd=new FormData();
  fd.append("image",blob,"ps_superres_"+crypto.randomUUID()+".png");
  fd.append("type","input");
  fd.append("subfolder","prompt-studio-upscale");
  const upload=await fetch("/comfy/upload/image",{method:"POST",body:fd,signal:AbortSignal.timeout(60000)});
  if(!upload.ok) throw new Error("ComfyUI 未接收图片，请检查是否在线");
  const file=await upload.json();
  const prompt=buildStandaloneUpscaleGraph(file.name,file.subfolder,source,choice);
  const queued=await comfyJson("/prompt",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt}),signal:AbortSignal.timeout(12000)});
  if(!queued.prompt_id) throw new Error("ComfyUI 没有返回超分任务");
  queueCacheAt=0;
  onStatus?.("已提交超分，等待 ComfyUI…");
  const out=await pollComfyOutput(queued.prompt_id,null,300,q=>{
    onStatus?.(q.state==="queued"?"正在排队 · 前面还有 "+Math.max(0,q.queuePos-1)+" 项":"正在等比超分…");
  });
  return {...out,w,h};
}

export async function cancelQueuedComfyPrompt(promptId) {
  if (typeof promptId !== 'string' || !promptId.trim()) throw new Error('Missing prompt ID');
  const p = promptId.trim();
  const inQueue = async () => {
    const snapshot = await comfyJson('/queue', {cache:'no-store', signal:AbortSignal.timeout(6000)});
    if (!Array.isArray(snapshot?.queue_running) || !Array.isArray(snapshot?.queue_pending)) throw new Error('Invalid queue response');
    if (snapshot.queue_running.some(entry => entry?.[1] === p)) return 'running';
    return snapshot.queue_pending.some(entry => entry?.[1] === p) ? 'queued' : 'missing';
  };
  const before = await inQueue();
  if (before !== 'queued') return before;
  // ComfyUI only deletes pending entries for this exact ID. Never clear or interrupt the queue.
  const removed = await fetch('/comfy/queue', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({delete:[p]}), signal:AbortSignal.timeout(10000),
  });
  if (!removed.ok) throw new Error('ComfyUI HTTP ' + removed.status);
  queueCacheAt = 0;
  queueCachePromise = null;
  const after = await inQueue();
  if (after !== 'missing') return after;
  const history = await comfyJson('/history/' + encodeURIComponent(p), {cache:'no-store', signal:AbortSignal.timeout(6000)});
  return history?.[p] ? 'finished' : 'cancelled';
}

export async function stopComfyQueue() {
  try {
    await comfyJson('/interrupt', { method: 'POST' });
    await comfyJson('/queue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clear: true }),
    });
  } catch { /* ignore */ }
}

export const GLOBAL_NEGATIVE_KEY = 'prompt-studio.global-negative.v1';
export function readGlobalNegative() {
  try { return globalThis.localStorage?.getItem(GLOBAL_NEGATIVE_KEY)?.trim() || ''; } catch { return ''; }
}
const punct = new Set([',', '，', '\n', '\r']);
function negativeTerms(raw) {
  const out=[]; let t='', depth=0, escaped=false;
  for (const c of String(raw || '')) {
    if (escaped) { t+=c; escaped=false; continue; }
    if (c==='\\') { t+=c; escaped=true; continue; }
    if ('([{'.includes(c)) depth++;
    if (')]}'.includes(c)) depth=Math.max(0,depth-1);
    if (depth===0 && punct.has(c)) { if(t.trim())out.push(t.trim()); t=''; } else t+=c;
  }
  if(t.trim())out.push(t.trim());
  return out;
}
export function mergeNegativeText(card='', shared='') {
  if (!String(shared || '').trim()) return card;
  const seen=new Set();
  return [...negativeTerms(card),...negativeTerms(shared)].filter(t=>{const k=t.toLowerCase().replace(/\s+/g,' ');if(seen.has(k))return false;seen.add(k);return true;}).join(', ');
}
export const GLOBAL_POSITIVE_KEY = 'prompt-studio.global-positive.v1';
export function readGlobalPositive() {
  try { return globalThis.localStorage?.getItem(GLOBAL_POSITIVE_KEY)?.trim() || ''; } catch { return ''; }
}
function promptTermKey(text) {
  let s=String(text || '').trim();
  // Handle common weighted tags without treating substring or related phrases as conflicts.
  const weighted=/^\(([^()]+):\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)\)$/;
  const match=s.match(weighted);
  if(match) s=match[1].trim();
  return s.normalize('NFKC').toLowerCase().replace(/[_\s]+/g,' ').trim();
}
export function stripOpposedPrompt(positive='', negative='') {
  const blocked=new Set(negativeTerms(negative).map(promptTermKey).filter(Boolean));
  if (!blocked.size) return positive;
  const terms=negativeTerms(positive);
  const remaining=terms.filter(term=>!blocked.has(promptTermKey(term)));
  return remaining.length===terms.length ? positive : remaining.join(', ');
}
export function mergeFixedPositive(positive='', fixed='') {
  if (!String(fixed || '').trim()) return positive ?? '';
  const seen=new Set(negativeTerms(positive).map(promptTermKey));
  const append=negativeTerms(fixed).filter(term=>{const k=promptTermKey(term);if(!k||seen.has(k))return false;seen.add(k);return true;});
  return append.length ? [String(positive || '').trim().replace(/[,，\s]+$/,''),...append].filter(Boolean).join(', ') : (positive ?? '');
}
export function installGlobalNegative(doc=globalThis.document) {
  installGlobalPositive(doc);
  const dialog=doc?.getElementById('global-negative-dialog');
  if(!dialog || dialog.dataset.installed)return;
  dialog.dataset.installed='1';
  const editor=doc.getElementById('global-negative-text'), err=doc.getElementById('global-negative-error');
  const buttons=[...doc.querySelectorAll('[data-global-negative]')];
  const sync=()=>{
    const enabled=Boolean(readGlobalNegative());
    for(const b of buttons){
      b.classList.toggle('is-active',enabled);
      b.textContent=enabled?'固定负面词 · 已启用':'固定负面词';
      b.title=enabled?'已保存固定负面提示词，点击编辑':'设置固定负面提示词';
    }
  };
  for(const b of buttons)b.addEventListener('click',()=>{editor.value=readGlobalNegative();err.hidden=true;dialog.showModal();editor.focus();});
  doc.getElementById('global-negative-cancel').addEventListener('click',()=>dialog.close());
  doc.getElementById('global-negative-clear').addEventListener('click',()=>{editor.value='';editor.focus();});
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  dialog.querySelector('form').addEventListener('submit',e=>{
    e.preventDefault();
    try { const t=editor.value.trim();if(t)globalThis.localStorage.setItem(GLOBAL_NEGATIVE_KEY,t);else globalThis.localStorage.removeItem(GLOBAL_NEGATIVE_KEY); }
    catch {err.textContent='无法保存负面词，请检查浏览器的本地存储设置。';err.hidden=false;return;}
    sync();dialog.close();
  });
  globalThis.addEventListener?.('storage',e=>{if(e.key===GLOBAL_NEGATIVE_KEY || e.key===null)sync();});
  sync();
}

export function installGlobalPositive(doc=globalThis.document) {
  const dialog=doc?.getElementById('global-positive-dialog');
  if(!dialog || dialog.dataset.installed)return;
  dialog.dataset.installed='1';
  const editor=doc.getElementById('global-positive-text'), err=doc.getElementById('global-positive-error');
  const buttons=[...doc.querySelectorAll('[data-global-positive]')];
  const sync=()=>{
    const enabled=Boolean(readGlobalPositive());
    for(const b of buttons){
      b.classList.toggle('is-active',enabled);
      b.textContent=enabled?'固定正面词 · 已启用':'固定正面词';
      b.title=enabled?'已保存固定正面词，点击编辑':'设置固定正面词';
    }
  };
  for(const b of buttons)b.addEventListener('click',()=>{editor.value=readGlobalPositive();err.hidden=true;dialog.showModal();editor.focus();});
  doc.getElementById('global-positive-cancel').addEventListener('click',()=>dialog.close());
  doc.getElementById('global-positive-clear').addEventListener('click',()=>{editor.value='';editor.focus();});
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  dialog.querySelector('form').addEventListener('submit',e=>{
    e.preventDefault();
    try { const t=editor.value.trim();if(t)globalThis.localStorage.setItem(GLOBAL_POSITIVE_KEY,t);else globalThis.localStorage.removeItem(GLOBAL_POSITIVE_KEY); }
    catch {err.textContent='无法保存固定正面词，请检查浏览器的本地存储设置。';err.hidden=false;return;}
    sync();dialog.close();
  });
  globalThis.addEventListener?.('storage',e=>{if(e.key===GLOBAL_POSITIVE_KEY || e.key===null)sync();});
  sync();
}
