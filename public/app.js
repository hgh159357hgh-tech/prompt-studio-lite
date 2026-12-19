import { getOrTagImage, mountTagHistory, classifyReferenceTags, REFERENCE_GROUPS, normalizeVisionReverse, readEmbeddedReverse, singlePromptKeys, singleTermKey, reconcileSingleDraft, planReferenceImport, validReferenceGroup } from './image-reverse.js';
import {
  listComfyWorkflows, runComfyPrompt, runComfyRefine, upscaleComfyImage, stopComfyQueue, cancelQueuedComfyPrompt, pollComfyOutput, inspectComfyJob,
  CHAR_LORAS_DEFAULT, STYLE_LIST_DEFAULT, STYLE_LORA_DEFAULT, LORA_EXTRA_CATEGORIES,
  ANIMA_ADDON_CATALOG_VERSION, mergeAnimaAddonCatalog, isStandaloneNffaStyle, isKumiPose, simplifyKumiPrompt, kumiGarmentTags,
  isGellyBody, GELLY_COLORS, gellyBodyColor, withGellyBodyTags, isMixedCast, isBurnSkin, BURN_AREAS, BURN_AUTO_MAX, burnManualAreas, burnAreaMode, burnAutoCount,
  WAI_LIGHT_WORKFLOW, knownLoraFamily, loraRowFamily, workflowLoraFamily, workflowModelInventory,
  bareLoraName, isCharLoraFile, inferStyleCategory, loadLoraConfigFromStorage, saveLoraConfigToStorage,
  readWorkflowRawOrApi, extractLorasFromWorkflow, loadComfyGraph, workflowModelOptions, prepareComfyWorkflow, buildComfySubmissionGraph,
} from './comfy.js';
import { upscaleStandaloneImage } from './comfy.js';
import { EXPRESSION_POOL, EXPRESSION_MODES, EXPRESSION_OPTIONS, expressionOption, inferExpression, expressionSubjectCount, hasExplicitExpression, validateExpressionSuggestion, EXPRESSION_GROUPS, searchExpressionPresets, FOLLOW_EXPRESSION_LEVELS, followExpressionLevel, applyFollowExpressionLevel } from './expressions.js';
import { STRICT_AXES, analyzeStrictPresets, strictKey, strictSplit, strictCastTag, accessoryOwner, accessoryBindings } from './strict-presets.js';
import { sharedTerms, mergeDirectorTerms, uniqueDirectorTags, directorAxis } from './director-shared.js';
import { PRESET_SCOPE_BY_HEADING, PRESET_SCOPE_LABEL, projectPresetScope, projectSelectedPresets, applyScopedPromptTags } from './preset-scopes.js';
import { computePresetFacetStats, PRESET_BROWSE_HEADINGS, PRESET_LORA_HEADING, presetBrowseMeta, presetHasLoraBinding, buildPresetShelf } from './facets.js';
import { captureLoraPreset, applyLoraPreset, activeLoraPresetId } from './lora-presets.js';
import { fieldSignature } from './workflow-params.js';
import { installWorkflowParamPanel, syncWorkflowParamButtons, getWorkflowOverrides } from './workflow-params-ui.js';

import { installFrameControls, fastModeFor, installStandaloneUpscale } from './frame-render-ui.js';
import { upscaleSize } from './frame-render.js';
import { installGlobalNegative } from './comfy.js';
installGlobalNegative();
import { randomPoseProfile, randomPoseRating } from './pose-random.js';
import { closeFocusChoices, normalizeLocalIdea, normalizeCloseFocus, sequenceCameraPrompt, closeFocusCaption, adultAnatomyFocusAllowed } from './close-focus.js';

let syncRenderFrameControls = () => { };
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TAG_GROUPS = [
  { id: 'all', name: '全部', cats: null },
  { id: 'quality', name: '画质与画师', cats: ['style', 'artist', 'negative'] },
  { id: 'person', name: '人物外貌', cats: ['base', 'body', 'hair', 'face'] },
  { id: 'outfit', name: '服饰与道具', cats: ['clothing', 'accessory', 'props', 'actwear'] },
  { id: 'pose', name: '动作与神态', cats: ['pose', 'posture', 'expression'] },
  { id: 'scene', name: '场景与光影', cats: ['environment', 'scenery', 'weather', 'lighting', 'effects'] },
  { id: 'camera', name: '构图与镜头', cats: ['composition', 'camera', 'text'] },
  { id: 'mature', name: '风格进阶', cats: ['dark', 'sensual', 'explicit'] },
];

const EXTRA_PHRASES = [
  ['front view', '正面视角'], ['from front', '正面视角'], ['from behind', '背影视角'], ['from side', '侧面视角'],
  ['low angle shot', '低角度仰拍'], ['low angle from below', '低机位仰拍'], ['low angle', '低角度'],
  ['high angle shot', '高角度俯拍'], ['high angle looking down', '高角度俯视'], ['high angle', '高角度'],
  ['over the shoulder', '过肩视角'], ['looking back over shoulder', '回眸看向镜头'], ['looking back', '回头看'],
  ['looking up at camera', '抬头看镜头'], ['looking at viewer', '看向镜头'], ['looking down', '低头看'],
  ['leaning against', '倚靠在'], ['leaning forward', '身体前倾'], ['sitting on sand', '坐在沙滩上'],
  ['sitting casually', '随性坐姿'], ['side-back view', '侧背影视角'], ['three-quarter view', '四分之三侧面'],
  ['shallow depth of field', '浅景深虚化'], ['depth of field', '景深虚化'], ['soft smile', '浅笑'],
  ['gentle smile', '温柔微笑'], ['rim lighting', '轮廓光'], ['soft lighting', '柔光'],
  ['cinematic lighting', '电影级光影'], ['close-up', '近景特写'], ['medium shot', '半身中景'],
  ['wide shot', '远景构图'], ['full body', '全身'], ['upper body', '上半身'],
  ['wooden beach railing', '木质海边栏杆'], ['wooden railing', '木质栏杆'], ['beach railing', '海边栏杆'], ['one hand on', '单手搭在'],
  ['wooden', '木质'], ['metal', '金属'], ['glass', '玻璃'], ['stone', '石质'], ['warm', '温暖'], ['cool', '清冷'],
  ['wind lifting', '微风吹起'], ['blowing in the wind', '随风飘动'], ['barefoot', '赤脚'],
  ['wet sand', '湿润沙滩'], ['waves', '海浪'], ['seashells', '贝壳'], ['tights', '连裤袜'],
  // 动作池里已有的成人道具；这里只补卡片中文显示，不改变抽样或标签原文。
  ['double dildo', '双头假阳具'], ['anal beads', '肛珠'], ['spreader bar', '分腿杆'],
  ['fucking machine', '自动抽插机'], ['vibrator remote', '振动棒遥控器'],
  ['rope harness', '绳缚绑带'], ['shibari', '绳缚'], ['handcuffs', '手铐'],
  ['blindfold', '眼罩'], ['suction cup', '吸盘'], ['candle wax', '蜡油'],
  ['ice cube', '冰块'], ['leash', '牵引绳'],
  // 分级服装与自动遮挡新增词，供结果卡片翻译；生成仍使用英文标签。
  ['heart-shaped pasties', '心形乳贴'], ['star-shaped pasties', '星形乳贴'], ['pasties', '乳贴'],
  ['bandaid on nipples', '胸部创可贴'], ['two bandaids on nipples', '胸部两片创可贴'],
  ['bandaid covering crotch', '下身创可贴遮挡'], ['nipple tape', '胸贴胶带'],
  ['covered nipples', '胸部已遮挡'], ['covered crotch', '下身已遮挡'],
  ['body sticker covering crotch', '下身贴片遮挡'], ['opaque body stickers', '不透明身体贴片'],
  ['ribbon across chest covering nipples', '胸前丝带遮挡'], ['ribbon around hips covering crotch', '腰间丝带遮挡'],
  ['silk ribbon around hips', '腰间丝带'], ['body chain', '身体链'], ['arm cuffs', '腕饰'],
  ['sheer robe', '薄纱睡袍'], ['sheer silk robe', '半透明丝质睡袍'],
  ['transparent nightgown', '透明睡衣'], ['mesh bodysuit', '网纱连体衣'],
  ['lace bodysuit', '蕾丝连体衣'], ['see-through bodysuit', '透明连体衣'],
  ['leather harness', '皮质束带'], ['crotchless pantyhose', '开裆连裤袜'],
  ['stockings only', '仅穿丝袜'], ['fishnet stockings', '渔网丝袜'], ['black stockings', '黑色丝袜'],
  ['thighhigh boots', '过膝长靴'], ['highleg swimsuit', '高叉泳衣'],
  ['micro bikini', '微型比基尼'], ['micro bikini bottom', '微型比基尼下装'],
  ['open beach shirt', '敞开海滩衬衫'], ['sheer beach wrap', '薄纱沙滩披巾'],
  ['open satin blouse', '敞开缎面衬衫'], ['open blazer', '敞开西装外套'],
  ['open cardigan', '敞开针织开衫'], ['open front', '前襟敞开'],
  ['bare breasts', '胸部裸露'], ['no bra', '未穿胸罩'], ['no panties', '未穿内裤'],
  ['dense opaque steam covering chest', '浓厚蒸汽遮住胸部'],
  ['dense opaque steam covering crotch', '浓厚蒸汽遮住下身'],
  ['long hair covering breasts', '长发遮住胸部'],
];

const STOP_WORDS = { the: '', a: '', an: '', at: '在', on: '在', in: '在', by: '靠', with: '带', and: '与', to: '向', of: '的', her: '她', his: '他', from: '从' };

const state = {
  page: 'single',
  settings: null,
  aiConfig: null,
  aiModels: [],
  workspace: null,
  memories: { preferences: [], chats: {} },
  history: { storyBatches: [], paraBatches: [], ideaStory: [], ideaPara: [], starredIdeas: [] },
  library: { characters: [], presets: [], categories: [], stats: {} },
  zhMap: new Map(),
  zhMatchers: [],
  charById: new Map(),
  presetById: new Map(),
  reviseTargetIdx: -1,
  comfyRunning: false,
  activeAborts: new Set(),
  workflows: [],
  pickerContext: null,
  pickerSeries: 'ALL',
  assetsSub: 'chars',
  assetSeries: 'ALL',
  assetSeriesOpen: true,
  presetFilter: { showR18: true, kind: 'ALL', theme: 'ALL', people: 'ALL', scene: 'ALL', aiKeywords: [] },
  pickerPresetFilter: { showR18: true, kind: 'ALL', theme: 'ALL', people: 'ALL', scene: 'ALL', aiKeywords: [] },
  singleGroup: 'quality',
  singleCat: 'style',
  singleScopeTouched: false,
  singleCatPinned: false,
  singleTagLimit: 180,
  singleTargetMode: 'pos',
  singleViewMode: 'pos',
  lightboxMeta: null,
  lightboxPayload: null,
  cardOutfitPreview: {},
  gapDraft: null,
  gapAbort: null,
  gapReqSeq: 0,
};

const ICON_EDIT_SVG = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.6 2.4a1.4 1.4 0 0 1 2 2L5.3 12.7 2 13.6l.9-3.3 8.7-7.9Z"/></svg>';
const ICON_DEL_SVG = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.8 4.2h10.4M6 2.2h4M4.3 4.2l.7 9a1 1 0 0 0 1 .9h4a1 1 0 0 0 1-.9l.7-9M6.7 7v4.2M9.3 7v4.2"/></svg>';

let noticeTimer = null;
function toast(msg, isError = false) {
  const el = $('#notice');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('error', !!isError);
  el.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { el.hidden = true; }, isError ? 4200 : 2400);
}

function readTaggerDataUrl(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('图片读取失败。'));
    reader.readAsDataURL(file);
  });
}


async function runTimedImageTagger(status, mode, signal, isCurrent, action) {
  signal.throwIfAborted();
  if (mode !== 'fine' || !isCurrent()) return action();
  const started = performance.now();
  let last = -1;
  let id;
  const stop = () => clearInterval(id);
  const update = () => {
    if (signal.aborted || !isCurrent()) return stop();
    const sec = Math.floor((performance.now() - started) / 1000);
    if (sec === last) return;
    last = sec;
    status.textContent = 'PixAI 精细打标中 · 已用 ' + sec + ' 秒…';
  };
  update();
  id = setInterval(update, 200);
  signal.addEventListener('abort', stop, { once: true });
  try { return await action(); }
  finally {
    stop();
    signal.removeEventListener('abort', stop);
  }
}

function imageTaggerLabel(model) {
  if (model === 'wd-vit-tagger-v3') return 'WD 快速';
  if (model === 'wd-eva02-large-tagger-v3') return 'WD 大版';
  if (model === 'pixai-tagger-v1.0') return 'PixAI 精细';
  return '视觉识别';
}

async function api(url, opt = {}) {
  const { headers: optHeaders, ...rest } = opt;
  const res = await fetch(url, {
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      'x-prompt-studio': '1',
      ...(optHeaders || {}),
    },
  });
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text }; }
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

async function copyText(text, label = '已复制到剪贴板') {
  const clean = String(text || '').trim();
  if (!clean) return toast('没有可复制的内容', true);
  try {
    await navigator.clipboard.writeText(clean);
    toast(label);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = clean;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast(label);
  }
}

let wsSaveTimer = null;
let wsSaving = Promise.resolve();
let loraSaveRevision = 0;
let loraSavedRevision = 0;
function scheduleWorkspaceSave(immediate = false) {
  clearTimeout(wsSaveTimer);
  const run = async () => {
    document.documentElement.dataset.desktopSave = 'saving';
    try {
      const revision = loraSaveRevision;
      const payload = { ...state.workspace };
      // Non-LoRA actions must not write the LoRA snapshot from an older open page.
      if (revision === loraSavedRevision) delete payload.loras;
      else payload.loraWrite = true;
      await api('/api/workspace', { method: 'POST', body: JSON.stringify(payload) });
      loraSavedRevision = revision;
      document.documentElement.dataset.desktopSave = 'saved';
    } catch {
      document.documentElement.dataset.desktopSave = 'failed';
    }
  };
  if (immediate) {
    wsSaving = wsSaving.then(run);
    return wsSaving;
  }
  wsSaveTimer = setTimeout(() => { wsSaving = wsSaving.then(run); }, 350);
  return wsSaving;
}

window.prepareDesktopQuit = () => {
  scheduleWorkspaceSave(true);
  return true;
};

function currentModelChoice() {
  return $('#ai-model-picker')?.value || state.settings?.activeModel || '';
}

function currentSeqBucket() {
  return state.page === 'para' ? state.workspace.para : state.workspace.story;
}
// A view over the existing independent cards, never the random batch or its history.
function sequenceResultBucket() {
  if (!manualMode()) return currentSeqBucket();
  const b = state.workspace.para;
  return {
    ...b, batchId: null, shared: '', idea: '', directorShared: null,
    get items() { return manualRows().map(row => row.result || null); }
  };
}

function buildIndexes() {
  state.zhMap = new Map();
  for (const [en, zh] of EXTRA_PHRASES) state.zhMap.set(norm(en), zh);
  for (const cat of state.library.categories || []) {
    for (const item of cat.items || []) {
      if (item.en && item.zh) state.zhMap.set(norm(item.en), item.zh);
    }
  }
  for (const c of state.library.characters || []) {
    if (c.tag && (c.charZh || c.name)) {
      const k = norm(c.tag);
      if (k && !state.zhMap.has(k)) state.zhMap.set(k, c.charZh || c.name);
    }
    for (const seg of String(c.auto || '').split(';')) {
      const i = seg.indexOf('|');
      if (i > 0) {
        const en = norm(seg.slice(0, i));
        const zh = seg.slice(i + 1).trim();
        if (en && zh && !state.zhMap.has(en)) state.zhMap.set(en, zh);
      }
    }
  }
  const libPhrases = [...state.zhMap.entries()]
    .filter(([k]) => k.includes(' ') && k.length >= 4 && k.length <= 36)
    .sort((a, b) => b[0].length - a[0].length);
  const merged = new Map([...libPhrases, ...EXTRA_PHRASES.map(([en, zh]) => [norm(en), zh])]);
  const phrases = [...merged.entries()].sort((a, b) => b[0].length - a[0].length);
  state.zhMatchers = phrases.map(([en, zh]) => ({
    re: new RegExp('(^|[\\s,，;；])' + en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[\\s,，;；.])', 'gi'),
    zh,
  }));

  state.charById = new Map((state.library.characters || []).map(c => [c.id, c]));
  state.presetById = new Map((state.library.presets || []).map(p => [p.id, p]));
  const st = state.library.stats || {};
  $('#lib-summary').textContent = `${st.tags || 0} 标签 · ${st.characters || 0} 角色 · ${st.presets || 0} 预设`;
  $('#cnt-chars').textContent = String(st.characters || 0);
  $('#cnt-presets').textContent = String(st.presets || 0);
}

// 紧跟在 gym / school / pool 后面（不跨逗号/分号/句号/换行）的服装或建筑词，不按地点翻译
const APPAREL_AFTER = /^(?:[^\S\n]|-)*(?:uniform|clothes|clothing|outfit|shirt|shorts|suit|wear|bag|shoe|shoes|sock|socks|closet|locker|building)\b/i;
const APPAREL_CTX_WORD = /^(?:gym|school|pool)$/i;

function translateToZh(raw) {
  const src = String(raw || '').trim();
  if (!src) return '';
  const cjk = (src.match(/[\u4e00-\u9fa5]/g) || []).length;
  if (cjk / Math.max(1, src.replace(/\s/g, '').length) > 0.25) return src;

  const candidates = [];
  for (const m of state.zhMatchers) {
    m.re.lastIndex = 0;
    let hit;
    while ((hit = m.re.exec(src)) !== null) {
      const preLen = (hit[1] || '').length;
      const start = hit.index + preLen;
      const end = hit.index + hit[0].length;
      if (end <= start) { m.re.lastIndex = hit.index + 1; continue; }
      const matchedText = src.slice(start, end);
      if (APPAREL_CTX_WORD.test(matchedText) && APPAREL_AFTER.test(src.slice(end, end + 40))) continue;
      candidates.push([start, end, m.zh]);
    }
  }

  candidates.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]) || a[0] - b[0]);
  const accepted = [];
  const overlaps = (s, e) => accepted.some(([as, ae]) => s < ae && e > as);
  for (const span of candidates) {
    if (!overlaps(span[0], span[1])) accepted.push(span);
  }

  const wordRe = /\b[a-zA-Z][a-zA-Z\-']{0,24}\b/g;
  let wm;
  while ((wm = wordRe.exec(src)) !== null) {
    const start = wm.index;
    const end = start + wm[0].length;
    if (overlaps(start, end)) continue;
    const word = wm[0];
    if (APPAREL_CTX_WORD.test(word) && APPAREL_AFTER.test(src.slice(end, end + 40))) continue;
    const k = norm(word);
    if (k in STOP_WORDS) accepted.push([start, end, STOP_WORDS[k]]);
    else if (state.zhMap.has(k)) accepted.push([start, end, state.zhMap.get(k)]);
  }

  accepted.sort((a, b) => a[0] - b[0]);
  let out = '';
  let pos = 0;
  for (const [start, end, zh] of accepted) {
    if (start < pos) continue;
    out += src.slice(pos, start) + zh;
    pos = end;
  }
  out += src.slice(pos);
  return out.replace(/\s*,\s*/g, '，').replace(/\s+/g, ' ').trim();
}

function refreshRevisedPreview(item, updated) {
  if (typeof item.previewSummary !== 'string') return;
  const desc = String(updated.diff || '').trim();
  if (!desc && !(Array.isArray(updated.tags) && updated.tags.length)) return;
  if (desc) item.previewSummary = desc;
  else {
    delete item.previewSummary;
    item.scene = '';
    item.diff = '';
  }
}

function buildCardSubtitle(item) {
  if (item.director && item.summary) return item.summary;
  if (typeof item.previewSummary === 'string') {
    const s = item.previewSummary.trim();
    const clean = s.replace(/(?:[，；]\s*|^)配词未写明具体动作[。.]?\s*$/u, '');
    return clean && clean !== s ? clean + '。' : clean;
  }
  const scene = String(item.scene || '').trim();
  const rawDiff = String(item.diff || '').trim();
  let sub = scene || translateToZh(rawDiff);
  if (!sub && item.tags?.length) {
    sub = item.tags.slice(0, 4).map(t => state.zhMap.get(norm(t)) || t).join('、');
  }
  if (sub.length > 36) {
    const parts = sub.split(/[，,；;。]/).filter(Boolean);
    let acc = '';
    for (const p of parts) {
      const next = acc ? acc + '，' + p : p;
      if (next.length > 36) break;
      acc = next;
    }
    sub = acc || parts[0] || sub.slice(0, 36);
  }
  return sub;
}

function applyTheme(theme) {
  const val = theme || 'slate';
  document.documentElement.dataset.theme = val;
  const sel = $('#theme-picker');
  if (sel && sel.value !== val) sel.value = val;
}

function setSeg(sel, val) {
  $$(sel + ' button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.val === val)));
}


function syncStoryBoardSwitch() {
  const btn = $('#seq-blank-board');
  if (!btn) return;
  const ws = state.workspace;
  btn.hidden = true;
  const label = !ws?.storyOtherBoard ? '新建空白分镜' :
    (ws.story?.storyBoardCreatedBlank ? '返回上一组' : '回到新分镜');
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.classList.toggle('active-board', Boolean(ws?.storyOtherBoard && ws.story?.storyBoardCreatedBlank));
}

let historyWrite = Promise.resolve();
function archiveDirectorStory(b) {
  if (!b?.storyBoardCreatedBlank || !b.items?.length) return Promise.resolve(true);
  b.batchId ||= 'director-' + crypto.randomUUID();
  b.directorCreatedAt ||= new Date().toISOString();
  const batch = {
    id: b.batchId, createdAt: b.directorCreatedAt, boardType: 'director',
    idea: b.items[0]?.beat || '导演台分镜', shared: b.shared || '',
    genLabel: '导演台', steps: b.steps, storyDrafts: structuredClone(b.storyDrafts || []),
    directorShared: structuredClone(b.directorShared || {}),
    items: structuredClone(b.items).map(({ pendingJob, presetPoseLoraChecking, ...item }) => item),
  };
  const body = JSON.stringify({ action: 'upsert-director-batch', kind: 'story', batch });
  historyWrite = historyWrite.catch(() => { }).then(async () => {
    try {
      const h = await api('/api/history', { method: 'POST', body });
      state.history = h;
      if (state.page === 'story' || state.page === 'para') updateBatchCount();
      return true;
    } catch {
      toast('历史批次暂未写入，当前分镜仍保存在工作区；下次打开历史会重试', true);
      return false;
    }
  });
  return historyWrite;
}
function syncDirectorNewButton() {
  const btn = $('#seq-director-new');
  if (!btn) return;
  const story = state.workspace?.story;
  const on = state.page === 'story' && story?.storyBoardCreatedBlank;
  const undo = on && !story.items?.length && !!state.workspace.storyDirectorUndo;
  btn.hidden = !on;
  btn.textContent = undo ? '↶ 撤回' : '＋ 新故事';
  btn.title = undo ? '回到上一组，不改历史批次' : '按步数新建一组空镜头；旧分镜保留在历史批次';
}
async function startOrUndoDirectorStory() {
  const ws = state.workspace, b = ws?.story;
  if (state.page !== 'story' || !b?.storyBoardCreatedBlank) return;
  if (!b.items?.length && ws.storyDirectorUndo) {
    ws.story = ws.storyDirectorUndo;
    delete ws.storyDirectorUndo;
  } else {
    if (b.items?.length && !(await archiveDirectorStory(b))) return;
    if (ws.story !== b || state.page !== 'story') return;
    const { items, shared, idea, genLabel, batchId, storyDrafts, directorCreatedAt, directorShared, ...settings } = b;
    const count = Number($('#seq-count').value) || 3;
    const next = { ...structuredClone(settings), items: [], shared: '', idea: '', genLabel: '', batchId: null, steps: count, storyDrafts: [] };
    setStoryDraftCount(next, count);
    ws.storyDirectorUndo = b;
    ws.story = next;
  }
  if (state.gapDraft?.kind === 'story') { state.gapAbort?.abort(); state.gapDraft = null; }
  switchPage('story');
  await scheduleWorkspaceSave(true);
}

function switchStoryBoard() {
  if (state.page !== 'story' || !state.workspace?.story) return;
  const ws = state.workspace;
  const previous = ws.story;
  previous.idea = $('#seq-idea')?.value ?? previous.idea ?? '';
  if (previous.storyBoardCreatedBlank) void archiveDirectorStory(previous);
  if (!ws.storyOtherBoard) {
    const { items, shared, idea, genLabel, batchId, storyDrafts, storyBoardCreatedBlank, ...settings } = previous;
    const chosen = Number($('#seq-count').value) || 3;
    const next = {
      ...structuredClone(settings), items: [], shared: '', idea: '', genLabel: '',
      batchId: null, steps: chosen, storyDrafts: [], storyBoardCreatedBlank: true
    };
    setStoryDraftCount(next, chosen);
    ws.storyOtherBoard = previous;
    ws.story = next;
  } else {
    ws.story = ws.storyOtherBoard;
    ws.storyOtherBoard = previous;
  }
  if (state.gapDraft?.kind === 'story') {
    state.gapAbort?.abort();
    state.gapDraft = null;
  }
  switchPage('story');
  scheduleWorkspaceSave();
}

function switchPage(page) {
  directorBatch?.abort();
  const valid = ['single', 'story', 'para', 'assets', 'tools', 'saved'].includes(page) ? page : 'single';
  state.page = valid;
  $$('.main-nav button').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.dataset.page === valid));
  });
  const isSeq = valid === 'story' || valid === 'para';
  $('#page-single').hidden = valid !== 'single';
  $('#page-sequence').hidden = !isSeq;
  $('#page-assets').hidden = valid !== 'assets';
  $('#page-tools').hidden = valid !== 'tools';
  $('#page-saved').hidden = valid !== 'saved';

  if (valid === 'single') {
    renderSinglePage();
  } else if (isSeq) {
    $('#page-sequence').dataset.mode = valid;
    syncStoryBoardSwitch();
    syncDirectorNewButton();
    const isPara = valid === 'para';
    $('#seq-title').textContent = isPara ? '🎨 平行场景变体台' : '🎬 故事线分镜台';
    $('#seq-subtitle').textContent = isPara
      ? '围绕同一场景一次生成多组姿态、构图与机位变体，共享角色与长期偏好。'
      : '写一句想拍的故事，AI 按剧情节奏拆成连贯分镜，角色与长期偏好全程锁定。';
    $('#seq-count-label').textContent = isPara ? '变体数' : '步数';
    $('#seq-generate').textContent = isPara ? '生成变体' : '生成分镜';
    $('#seq-idea').placeholder = isPara
      ? '一个核心场景，例如：少女站在黄昏海边礁石上，海风吹起长发…'
      : '想拍什么故事？例如：雨夜从走廊推门走进霓虹房间，转身望向窗外…';
    const items = currentSeqBucket().items || [];
    state.reviseTargetIdx = items.length ? 0 : -1;
    renderSeqWorkspace();
  } else if (valid === 'assets') {
    renderAssetsPage();
  } else if (valid === 'saved') {
    renderAssetsSaved();
  }

  if (state.settings && state.settings.lastPage !== valid) {
    state.settings.lastPage = valid;
    void api('/api/settings', { method: 'POST', body: JSON.stringify({ lastPage: valid }) }).catch(() => { });
  }
}

/* ==================== Series Pills Helper (图二同款) ==================== */
function getSeriesCounts() {
  const chars = state.library.characters || [];
  let starredCount = 0;
  let loraCount = 0;
  const counts = new Map();
  for (const c of chars) {
    if (c.starred) starredCount++;
    if (c.loraFile || c.game === '自训 LoRA') loraCount++;
    const g = c.game || '自定义';
    counts.set(g, (counts.get(g) || 0) + 1);
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return { total: chars.length, starredCount, loraCount, sorted };
}

function renderSeriesPillsHtml(activeSeries) {
  const { total, starredCount, loraCount, sorted } = getSeriesCounts();
  const pills = [
    { val: 'STAR', label: `★ 星标 ${starredCount}` },
    ...(loraCount ? [{ val: 'LORA', label: `⚡ 全部 LoRA ${loraCount}` }] : []),
    { val: 'ALL', label: `全部 ${total}` },
    ...sorted.map(([g, n]) => ({ val: g, label: `${g} ${n}` })),
  ];
  return pills.map(p =>
    `<button type="button" class="series-pill" data-series="${esc(p.val)}" aria-pressed="${String(activeSeries === p.val)}">${esc(p.label)}</button>`
  ).join('');
}

function filterCharacters(chars, series, query, customOnly = false) {
  const q = norm(query);
  return chars.filter(c => {
    if (customOnly && !c.custom) return false;
    if (series === 'STAR' && !c.starred) return false;
    if (series === 'LORA' && !c.loraFile && c.game !== '自训 LoRA') return false;
    if (series !== 'ALL' && series !== 'STAR' && series !== 'LORA' && (c.game || '自定义') !== series) return false;
    if (q && !`${c.name} ${c.tag} ${c.game} ${c.loraFile || ''} ${c.auto}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

/* ==================== 1. ✨ 单图生成工作台 ==================== */
function normalizeTagEntries(list) {
  return (list || []).map(item => typeof item === 'string'
    ? { en: item, weight: 1 }
    : { en: String(item.en || '').trim(), weight: Number(item.weight) || 1, ...(validReferenceGroup(item.refGroup) ? {refGroup:item.refGroup} : {}) }
  ).filter(x => x.en);
}

function formatTagWithSyntax(entry, syntax) {
  const en = entry.en;
  const w = Number(entry.weight) || 1;
  if (Math.abs(w - 1) < 0.05 || syntax === 'plain') return en;
  if (syntax === 'nai') {
    const steps = Math.max(1, Math.round(Math.abs(w - 1) / 0.1));
    const open = w > 1 ? '{'.repeat(steps) : '['.repeat(steps);
    const close = w > 1 ? '}'.repeat(steps) : ']'.repeat(steps);
    return open + en + close;
  }
  return `(${en}:${w.toFixed(1)})`;
}

function getActiveOutfit(c, bucket = null) {
  const outfits = Array.isArray(c?.outfits) ? c.outfits.filter(o => o && (o.tags || o.trigger)) : [];
  if (!outfits.length) return null;
  const rawIdx = bucket
    ? Number(bucket?.charOutfits?.[c.id] ?? state.cardOutfitPreview[c.id] ?? 0)
    : Number(state.cardOutfitPreview[c.id] ?? 0);
  const idx = (((Number.isFinite(rawIdx) ? Math.floor(rawIdx) : 0) % outfits.length) + outfits.length) % outfits.length;
  return { idx, total: outfits.length, outfit: outfits[idx] };
}

function setCharOutfitIndex(charId, idx, target = 'preview') {
  if (target === 'single') {
    const s = state.workspace.single;
    s.charOutfits = { ...(s.charOutfits || {}), [charId]: idx };
  } else if (target === 'seq' || target === 'story' || target === 'para') {
    const b = currentSeqBucket();
    const next = { ...(b.charOutfits || {}), [charId]: idx };
    syncSeqField('charOutfits', next);
  }
  state.cardOutfitPreview[charId] = idx;
}

function isAccessoryOn(c, bucket, accIdx) {
  const list = bucket?.charAccessories?.[c?.id];
  return Array.isArray(list) && list.includes(Number(accIdx));
}

function toggleCharAccessory(charId, accIdx, target = 'single') {
  const idxNum = Number(accIdx);
  const bucket = target === 'single' ? state.workspace.single : currentSeqBucket();
  const prev = Array.isArray(bucket?.charAccessories?.[charId]) ? bucket.charAccessories[charId] : [];
  const nextArr = prev.includes(idxNum) ? prev.filter(x => x !== idxNum) : [...prev, idxNum];
  const nextMap = { ...(bucket?.charAccessories || {}), [charId]: nextArr };
  if (target === 'single') state.workspace.single.charAccessories = nextMap;
  else syncSeqField('charAccessories', nextMap);
  return nextArr.includes(idxNum);
}

function cycleCharOutfit(charId, target = 'preview') {
  const c = state.charById.get(charId);
  const outfits = Array.isArray(c?.outfits) ? c.outfits.filter(o => o && (o.tags || o.trigger)) : [];
  if (!outfits.length) return null;
  const bucket = target === 'single'
    ? state.workspace.single
    : ((target === 'seq' || target === 'story' || target === 'para') ? currentSeqBucket() : null);
  const cur = getActiveOutfit(c, bucket);
  const nextIdx = ((cur?.idx || 0) + 1) % outfits.length;
  setCharOutfitIndex(charId, nextIdx, target);

  if (target === 'single' && bucket) {
    const nextOutfit = outfits[nextIdx];
    const nextPosSet = new Set(String(nextOutfit.tags || '').split(/[,;]/).map(s => norm(s.split('|')[0])).filter(Boolean));
    const otherPosSet = new Set();
    const nextNegSet = new Set(String(nextOutfit.neg || '').split(/[,;]/).map(s => norm(s.split('|')[0])).filter(Boolean));
    const otherNegSet = new Set();
    outfits.forEach((o, oi) => {
      if (oi === nextIdx) return;
      if (o.trigger) {
        const tk = norm(o.trigger.split('|')[0]);
        if (tk && tk !== norm(String(nextOutfit.trigger || '').split('|')[0]) && !nextPosSet.has(tk)) otherPosSet.add(tk);
      }
      for (const seg of String(o.tags || '').split(/[,;]/)) {
        const k = norm(seg.split('|')[0]);
        if (k && !nextPosSet.has(k)) otherPosSet.add(k);
      }
      for (const seg of String(o.neg || '').split(/[,;]/)) {
        const k = norm(seg.split('|')[0]);
        if (k && !nextNegSet.has(k)) otherNegSet.add(k);
      }
    });
    if (otherPosSet.size && Array.isArray(bucket.posTags)) {
      bucket.posTags = normalizeTagEntries(bucket.posTags).filter(e => !otherPosSet.has(norm(e.en)));
    }
    if (otherNegSet.size && Array.isArray(bucket.negTags)) {
      bucket.negTags = normalizeTagEntries(bucket.negTags).filter(e => !otherNegSet.has(norm(e.en)));
    }
  }
  return { idx: nextIdx, outfit: outfits[nextIdx], total: outfits.length };
}

function buildActiveCharLoras(bucket) {
  const out = [];
  for (const id of (bucket?.charIds || [])) {
    const c = state.charById.get(id);
    if (!c) continue;
    const act = getActiveOutfit(c, bucket);
    const file = String(act?.outfit?.loraFile || c.loraFile || '').trim();
    if (!file) continue;
    const trigger = String(act?.outfit?.trigger || c.tag || '').trim();
    const altTriggers = [...new Set([c.tag, ...(Array.isArray(c.outfits) ? c.outfits.map(o => o?.trigger) : [])].map(x => String(x || '').trim()).filter(Boolean))];
    out.push({ file, trigger, altTriggers });
  }
  return out;
}

function singlePromptText(isNeg = false) {
  const s = state.workspace.single;
  const syntax = s.syntax || 'sd';
  const list = normalizeTagEntries(isNeg ? s.negTags : s.posTags);
  const parts = [];
  const actors = [];
  const projected = !isNeg ? projectSelectedPresets(s.presetIds, s.presetScopes, state.presetById, state.library.categories || []) : null;
  if (!isNeg) {
    for (const id of s.charIds || []) {
      const c = state.charById.get(id);
      const active = getActiveOutfit(c, s);
      const activeTag = String(active?.outfit?.trigger || c?.tag || '').trim();
      if (activeTag) parts.push(activeTag);
      const profileStart = parts.length;
      const delimiter = s.charIds.length > 1 ? /[;；\r\n]+/ : ';';
      for (const seg of String(c?.auto || '').split(delimiter)) {
        const en = seg.split('|')[0].trim();
        if (en) parts.push(en);
      }
      if (!s.ignoreCloth && active?.outfit?.tags) {
        for (const seg of String(active.outfit.tags).split(/[,;]/)) {
          const en = seg.split('|')[0].trim();
          if (en) parts.push(en);
        }
      }
      const accs = Array.isArray(c?.accessories) ? c.accessories : [];
      const selectionStart = parts.length;
      accs.forEach((acc, ai) => {
        if (acc?.tags && isAccessoryOn(c, s, ai)) {
          for (const seg of String(acc.tags).split(s.charIds.length > 1 ? /[,;；\r\n]+/ : /[,;]/)) {
            const en = seg.split('|')[0].trim();
            if (en) parts.push(en);
          }
        }
      });
      if (c && s.charIds.length > 1) {
        actors.push(accessoryOwner(c, activeTag, parts.slice(profileStart, selectionStart), parts.slice(selectionStart)));
      }
    }
    for (const p of projected.presets) {
      for (const seg of String(p?.tags || '').split(';')) {
        const en = seg.split('|')[0].trim();
        if (en) parts.push(en);
      }
    }
  } else if (!s.ignoreCloth) {
    for (const id of s.charIds || []) {
      const c = state.charById.get(id);
      const active = getActiveOutfit(c, s);
      if (active?.outfit?.neg) {
        for (const seg of String(active.outfit.neg).split(/[,;]/)) {
          const en = seg.split('|')[0].trim();
          if (en) parts.push(en);
        }
      }
    }
  }
  const seen = new Set(parts.map(norm));
  for (const entry of list) {
    const k = norm(entry.en);
    if (seen.has(k)) continue;
    seen.add(k);
    parts.push(formatTagWithSyntax(entry, syntax));
  }
  if (!isNeg && s.note?.trim() && !projected.presets.some(p => p.presetScope === 'pose')) parts.push(s.note.trim());
  if (isNeg) return parts.join(', ');
  const positive = applyScopedPromptTags(parts, projected.presets, state.library.categories || []);
  const ownership = actors.length > 1 && accessoryBindings(actors);
  return (ownership ? ownership.bind(positive, s.charIds, '', positive.includes(s.note?.trim()) ? s.note : '') : positive).join(', ');
}

function selectedPresetsOrThrow(bucket) {
  const result = projectSelectedPresets(bucket.presetIds, bucket.presetScopes, state.presetById, state.library.categories || []);
  if (result.errors.length) throw new Error(result.errors.join('；'));
  return result.presets;
}

function scopeForNewPreset(pf) {
  return pf.onlyByHead?.[pf.shelfHead] ? PRESET_SCOPE_BY_HEADING[pf.shelfHead] || '' : '';
}

function getSeqPresetApplyMode(bucket) {
  return ['per-card', 'by-group'].includes(bucket?.presetApplyMode) ? bucket.presetApplyMode : 'stack';
}

function syncSeqPresetApplyHint(bucket = currentSeqBucket()) {
  const switcher = $('#seq-preset-apply-mode');
  const hint = $('#seq-preset-apply-hint');
  const summary = $('#seq-preset-apply-summary');
  const edit = $('#seq-edit-preset-groups');
  switcher?.querySelectorAll('button[data-val]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.val === getSeqPresetApplyMode(bucket)));
  });
  if (!hint) return;
  const mode = getSeqPresetApplyMode(bucket);
  if (summary) summary.hidden = mode === 'stack';
  if (edit) edit.hidden = mode !== 'by-group';
  if (mode === 'stack') return;
  const count = (bucket.presetIds || []).length;
  const targetCount = state.page === 'para' ? Number(bucket.count) || 4 : Number(bucket.steps) || 0;
  if (mode === 'by-group') {
    const groups = bucket.presetGroups || {};
    const rows = Object.entries(groups).filter(([card, entries]) => Number(card) > 0 && Array.isArray(entries) && entries.some(e => (bucket.presetIds || []).includes(e.id)));
    const active = targetCount ? rows.filter(([card]) => Number(card) <= targetCount).length : rows.length;
    hint.textContent = `${active} 张已配置${targetCount && rows.length > active ? `，${rows.length - active} 张超出当前张数` : ''}`;
    return;
  }
  if (!count) {
    hint.textContent = '未选预设（选后按张依次分配）';
  } else if (!targetCount) {
    hint.textContent = `${count} 条按选择顺序分配；自动张数按实际生成数量，多余预设不用`;
  } else if (count < targetCount) {
    hint.textContent = `${count} 条预设 → ${targetCount} 张；后 ${targetCount - count} 张正常发挥`;
  } else if (count > targetCount) {
    hint.textContent = `${count} 条预设 → ${targetCount} 张；只用前 ${targetCount} 条，后 ${count - targetCount} 条暂不使用`;
  } else {
    hint.textContent = `${count} 条预设 → ${targetCount} 张；按选择顺序一张一条`;
  }
}

let presetGroupDraft = null;
const PRESET_GROUP_SCOPES = ['', 'pose', 'scene', 'clothing', 'camera'];
function selectedPresetGroups(bucket) {
  const ids = new Set(bucket.presetIds || []);
  const out = {};
  for (const [card, entries] of Object.entries(bucket.presetGroups || {})) {
    if (!/^\d+$/.test(card) || Number(card) < 1 || !Array.isArray(entries)) continue;
    out[card] = entries.filter(e => ids.has(e?.id) && PRESET_GROUP_SCOPES.includes(e?.scope || ''))
      .map(e => ({ id: e.id, scope: e.scope || '' }));
  }
  return out;
}
function buildPresetGroupsForRequest(bucket) {
  const warnings = [];
  const groups = Object.entries(selectedPresetGroups(bucket)).sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([card, entries]) => ({
      card: Number(card), presets: entries.map(({ id, scope }) => {
        const original = state.presetById.get(id);
        if (!original) return null;
        const projected = projectPresetScope(original, scope, state.library.categories || []);
        if (projected.error) {
          warnings.push(`第 ${card} 张「${original.name}」${PRESET_SCOPE_LABEL[scope] || ''}不可用，已跳过`);
          return null;
        }
        return { ...projected.preset, originalName: original.name };
      }).filter(Boolean)
    }));
  return { groups, warnings };
}
function renderPresetGroupsEditor() {
  const bucket = currentSeqBucket();
  const ids = bucket.presetIds || [];
  const targetCount = state.page === 'para' ? Number(bucket.count) || 4 : Number(bucket.steps) || 0;
  $('#preset-groups-help').textContent = `从当前已选的 ${ids.length} 条预设中分配。每张可放多条；同维度冲突时，本张后加入的生效。${targetCount ? `当前 ${targetCount} 张，超出张数的组暂不使用。` : '自动张数按实际生成卡片生效。'}取消选择的预设不会进入请求。`;
  const cards = Object.keys(presetGroupDraft || {}).map(Number).filter(n => n > 0).sort((a, b) => a - b);
  $('#preset-groups-list').innerHTML = cards.length ? cards.map(card => {
    const entries = presetGroupDraft[card] || [];
    const rows = entries.map((entry, idx) => {
      const preset = state.presetById.get(entry.id);
      const scope = entry.scope || '';
      const check = scope && preset ? projectPresetScope(preset, scope, state.library.categories || []) : null;
      return `<div class="preset-group-row" data-card="${card}" data-row="${idx}">
        <select data-group-preset aria-label="第 ${card} 张第 ${idx + 1} 条预设">${ids.map(id => `<option value="${esc(id)}"${id === entry.id ? ' selected' : ''}>${esc(state.presetById.get(id)?.name || id)}</option>`).join('')}</select>
        <select data-group-scope aria-label="第 ${card} 张第 ${idx + 1} 条应用范围">${PRESET_GROUP_SCOPES.map(key => `<option value="${key}"${scope === key ? ' selected' : ''}>${key ? PRESET_SCOPE_LABEL[key] : '整条'}</option>`).join('')}</select>
        <button type="button" class="mini" data-group-remove-row="${idx}" aria-label="移除第 ${card} 张第 ${idx + 1} 条预设">×</button>
        ${check?.error ? `<small class="preset-group-warning">${esc(check.error)}</small>` : ''}
      </div>`;
    }).join('');
    return `<section class="preset-group-card" data-group-card="${card}">
      <div class="preset-group-head"><h3>第 ${card} 张</h3><div class="head-actions"><button type="button" class="mini" data-group-add-row="${card}"${ids.length ? '' : ' disabled'}>＋ 加预设</button><button type="button" class="mini" data-group-remove-card="${card}">移除组</button></div></div>
      ${rows || '<div class="preset-group-empty">未配置预设，这张按普通逻辑生成。</div>'}
    </section>`;
  }).join('') : '<div class="preset-group-empty">还没有分组。输入卡号并添加，卡号之间可以留空。</div>';
  const unavailable = cards.flatMap(card => presetGroupDraft[card] || []).filter(entry => {
    const preset = state.presetById.get(entry.id);
    return preset && entry.scope && projectPresetScope(preset, entry.scope, state.library.categories || []).error;
  }).length;
  $('#preset-groups-status').textContent = !ids.length ? '先在主界面选择预设，再编辑分组。' : unavailable ? `${unavailable} 条范围已不可用，生成时跳过，其他组照常。` : '分组只影响新生成的卡片；已锁卡保持原样。';
}
function openPresetGroupsEditor() {
  presetGroupDraft = selectedPresetGroups(currentSeqBucket());
  renderPresetGroupsEditor();
  $('#modal-preset-groups').showModal();
}

function setSelectedPreset(bucket, id, scope, selected) {
  const next = new Set(bucket.presetIds || []);
  const scopes = { ...(bucket.presetScopes || {}) };
  if (selected) {
    next.add(id);
    if (scope) scopes[id] = scope;
    else delete scopes[id];
  } else {
    next.delete(id);
    delete scopes[id];
  }
  return { ids: [...next], scopes };
}

function warnSameScope(bucket, id, scope) {
  if (!scope || getSeqPresetApplyMode(bucket) === 'per-card') return;
  const other = (bucket.presetIds || []).find(existing => existing !== id && bucket.presetScopes?.[existing] === scope);
  if (other) toast(`已有${PRESET_SCOPE_LABEL[scope]}预设；两条会同时叠加，请留意是否冲突`);
}

// Preview edits live only in this single-image workspace. Reconcile both sides
// on every rebuild so a hidden edit cannot return after its source changes.
let singlePreview = null;
function singlePreviewTexts() {
  const owner = state.workspace.single;
  if (singlePreview?.owner !== owner) singlePreview = { owner };
  for (const side of ['pos', 'neg']) {
    const source = singlePromptText(side === 'neg');
    const prior = singlePreview[side];
    // Clear is an explicit empty editor value, even when attachments or a note
    // still contribute automatic text. A changed source can populate it again.
    const markers = owner.previewCleared;
    const cleared = markers && Object.hasOwn(markers, side) && markers[side] === source;
    if (cleared) {
      singlePreview[side] = { source, text: '', cleared: true };
    } else {
      if (markers && Object.hasOwn(markers, side)) delete markers[side];
      if (prior?.source !== source || prior?.cleared) {
        singlePreview[side] = { source, text: prior && !prior.cleared ? reconcileSingleDraft(prior.source, prior.text, source) : source };
      }
    }
  }
  return singlePreview;
}

function refreshSinglePreview() {
  $('#sg-preview-text').value = singlePreviewTexts()[state.singleViewMode].text;
}

function renderSinglePage() {
  const s = state.workspace.single;
  s.posTags = normalizeTagEntries(s.posTags);
  s.negTags = normalizeTagEntries(s.negTags);
  $('#sg-idea').value = s.idea || '';
  $('#sg-note').value = s.note || '';
  $('#sg-syntax').value = s.syntax || 'sd';
  $('#sg-seed').value = s.seed || '';
  if ($('#sg-ignore-cloth')) $('#sg-ignore-cloth').checked = !!s.ignoreCloth;
  if (s.workflow) $('#sg-workflow').value = s.workflow;
  setSeg('#sg-target-mode', state.singleTargetMode);
  setSeg('#sg-view-mode', state.singleViewMode);
  setSeg('#sg-orient', s.orient || 'tall');
  syncRenderFrameControls();

  // Attachments
  const charChips = (s.charIds || []).map(id => {
    const c = state.charById.get(id);
    if (!c) return '';
    const act = getActiveOutfit(c, s);
    const outfitBtn = act && act.total > 1 && !s.ignoreCloth
      ? `<button type="button" class="chip-outfit-btn" data-sg-cycle-outfit="${esc(id)}" title="点击切换下一套（替换旧服装）：${esc(act.outfit.tags || act.outfit.trigger || '')}">${esc(act.outfit.name)}</button>`
      : '';
    const accBtns = (Array.isArray(c.accessories) ? c.accessories : []).map((acc, ai) => {
      const on = isAccessoryOn(c, s, ai);
      return `<button type="button" class="chip-acc-btn${on ? ' on' : ''}" data-sg-toggle-acc="${esc(id)}" data-acc-idx="${ai}" title="独立配件开关：${esc(acc.tags)}">${on ? '✓' : '+'} ${esc(acc.name)}</button>`;
    }).join('');
    return `<span class="chip">🧝 ${esc(c.name)}${outfitBtn}${accBtns} <button type="button" data-sg-rm-char="${esc(id)}">×</button></span>`;
  });
  const presetChips = (s.presetIds || []).map(id => {
    const p = state.presetById.get(id);
    const scope = s.presetScopes?.[id];
    const error = scope && p ? projectPresetScope(p, scope, state.library.categories || []).error : '';
    return p ? `<span class="chip preset-chip" title="${esc(error || p.desc)}">📚 ${esc(p.name)}${scope ? ` <small>${error ? '⚠️ ' : ''}${esc(PRESET_SCOPE_LABEL[scope] || '')}</small>` : ''}${p.loraBinding?.file ? ' <small title="单图目前只用动作词，不加载此预设的姿势 LoRA">LoRA 仅分镜</small>' : ''} <button type="button" data-sg-rm-preset="${esc(id)}">×</button></span>` : '';
  });
  $('#sg-attach-chips').innerHTML = [...charChips, ...presetChips].join('');

  // Browse defaults stay the same. Typing before explicitly choosing a scope searches all categories.
  const q = tagQueryKey($('#sg-tag-search').value);
  const groupId = q && !state.singleScopeTouched ? 'all' : state.singleGroup;
  $('#sg-group-tabs').innerHTML = TAG_GROUPS.map(g =>
    '<button type="button" data-sg-group="' + g.id + '" aria-pressed="' + String(groupId === g.id) + '">' + esc(g.name) + '</button>'
  ).join('');
  const grp = TAG_GROUPS.find(g => g.id === groupId) || TAG_GROUPS[0];
  const cats = (state.library.categories || []).filter(c => !grp.cats || grp.cats.includes(c.id));
  if (cats.length && !cats.some(c => c.id === state.singleCat)) {
    state.singleCat = cats[0].id;
    state.singleCatPinned = false;
  }
  const catId = q && !state.singleCatPinned ? '' : state.singleCat;
  const pills = cats.map(c =>
    '<button type="button" data-sg-cat="' + esc(c.id) + '" aria-pressed="' + String(catId === c.id) + '">' + esc(c.name) + ' <span class="num">' + (c.items?.length || 0) + '</span></button>'
  );
  if (q) pills.unshift('<button type="button" data-sg-cat="" aria-pressed="' + String(!catId) + '">全部分类</button>');
  $('#sg-subcat-pills').innerHTML = pills.join('');

  const posSet = new Set(s.posTags.map(x => norm(x.en)));
  const negSet = new Set(s.negTags.map(x => norm(x.en)));
  const poolItems = searchLibraryTags(cats, q, { category: catId });
  const limit = state.singleTagLimit;
  let html = poolItems.slice(0, limit).map(it => {
    const k = norm(it.en);
    const cls = posSet.has(k) ? ' on' : negSet.has(k) ? ' on-neg' : '';
    return '<button type="button" class="tag-btn' + cls + '" data-sg-tag="' + esc(it.en) + '">' + esc(it.zh || it.en) + ' <small>' + esc(it.en) + '</small></button>';
  }).join('') || '<p class="muted small">没有匹配的标签</p>';
  if (poolItems.length > limit) html += '<button type="button" class="mini" data-sg-tag-more>加载更多（' + (poolItems.length - limit) + '）</button>';
  $('#sg-tag-pool').innerHTML = html;

  // Selected chips & preview
  $('#sg-pos-cnt').textContent = String(s.posTags.length);
  $('#sg-neg-cnt').textContent = String(s.negTags.length);
  const showingNeg = state.singleViewMode === 'neg';
  const activeList = showingNeg ? s.negTags : s.posTags;
  $('#sg-selected-chips').innerHTML = activeList.length
    ? activeList.map((entry, idx) => {
      const zh = state.zhMap.get(norm(entry.en));
      const wTxt = Math.abs((entry.weight || 1) - 1) >= 0.05 ? ` ${Number(entry.weight).toFixed(1)}` : '';
      return `<span class="sel-chip${showingNeg ? ' neg' : ''}" title="${esc(entry.en)}">
        <span>${esc(zh || entry.en)}${wTxt}</span>
        <button type="button" data-sg-w="${idx}" data-delta="-0.1" title="降权重">−</button>
        <button type="button" data-sg-w="${idx}" data-delta="0.1" title="升权重">＋</button>
        <button type="button" data-sg-del="${idx}" title="移除">×</button>
      </span>`;
    }).join('')
    : `<span class="muted small">点击左侧分类词条，或点上方「🤖 AI 配词」自动填词</span>`;

  refreshSinglePreview();
  renderSingleResult();
}

function formatElapsed(ms) {
  const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}m${s % 60}s` : `${s}s`;
}

let timerTickerId = null;
function ensureTimerTicker() {
  if (timerTickerId) return;
  timerTickerId = setInterval(() => {
    const els = $$('[data-timer-start]');
    if (!els.length) {
      clearInterval(timerTickerId);
      timerTickerId = null;
      return;
    }
    const now = Date.now();
    for (const el of els) {
      el.textContent = formatElapsed(now - Number(el.dataset.timerStart));
    }
  }, 500);
}

function statusCompletedAt(owner) {
  if (!owner?.statusText || owner.pendingJob || (owner.statusTone && owner.statusTone !== 'done')) return null;
  const upscale = owner.statusText.match(/^(2K|4KS|4K) 放大完成/);
  return upscale ? owner.upMeta?.[upscale[1].toLowerCase()]?.completedAt : owner.imgMeta?.completedAt;
}
const completionClock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const completionDate = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
function renderStatusHtml(text, tone = '', timerStart = 0, completedAt = null, actionHtml = '') {
  if (!text && !timerStart) return '';
  const cls = tone ? ` ${tone}` : '';
  const timer = timerStart
    ? ` <span class="status-timer-num" data-timer-start="${timerStart}">${formatElapsed(Date.now() - timerStart)}</span>`
    : '';
  const date = Number.isFinite(completedAt) && completedAt > 0 ? new Date(completedAt) : null;
  let completion = '';
  if (date && Number.isFinite(date.getTime())) {
    const clock = completionClock.format(date);
    const full = completionDate.format(date) + ' ' + clock;
    const shown = date.toDateString() === new Date().toDateString() ? clock : full;
    completion = ` <time datetime="${date.toISOString()}" title="${esc(full)}">· 完成于 ${esc(shown)}</time>`;
  }
  return `<p class="step-status${cls}"><span>${esc(text || '')}</span>${timer}${completion}${actionHtml}</p>`;
}

function formatQueueLabel(prefix, qs) {
  if (qs?.queuePos > 1) return `${prefix}（第 ${qs.queuePos} 位）…`;
  if (qs?.queuePos === 1) return `${prefix}（下一位）…`;
  return `${prefix}…`;
}

function applyComfyQueueStatus(owner, qs, activeLabel, queuedPrefix) {
  if (!owner?.pendingJob) return;
  if (qs?.state === 'running') {
    if (!owner.pendingJob.activeStartedAt) owner.pendingJob.activeStartedAt = Date.now();
    owner.pendingJob.queued = false;
    owner.pendingJob.label = activeLabel;
    owner.statusTone = 'running';
    owner.statusText = activeLabel;
  } else {
    owner.pendingJob.queued = true;
    owner.pendingJob.activeStartedAt = 0;
    owner.statusTone = 'queued';
    owner.statusText = formatQueueLabel(queuedPrefix, qs);
    owner.pendingJob.label = owner.statusText;
  }
}

function openCenterDialog({ title = '确认操作', message = '', sub = '', okText = '确认', danger = true, withInput = false, placeholder = '', defaultValue = '' } = {}) {
  const dlg = $('#modal-confirm');
  if (!dlg) {
    const fallbackText = sub ? `${message}\n${sub}` : message;
    return Promise.resolve(withInput ? prompt(fallbackText, defaultValue) : confirm(fallbackText));
  }
  $('#confirm-title').textContent = title;
  $('#confirm-message').textContent = message;
  const subEl = $('#confirm-sub');
  if (sub) {
    subEl.textContent = sub;
    subEl.hidden = false;
  } else {
    subEl.textContent = '';
    subEl.hidden = true;
  }
  const inputEl = $('#confirm-input');
  if (inputEl) {
    inputEl.hidden = !withInput;
    inputEl.value = withInput ? String(defaultValue || '') : '';
    inputEl.placeholder = placeholder || '';
  }
  const okBtn = $('#confirm-ok');
  okBtn.textContent = okText;
  okBtn.className = danger ? 'danger-stop-btn' : 'primary';

  return new Promise(resolve => {
    let settled = false;
    const finish = (accepted) => {
      if (settled) return;
      settled = true;
      okBtn.removeEventListener('click', onOk);
      $('#confirm-cancel')?.removeEventListener('click', onCancel);
      inputEl?.removeEventListener('keydown', onKey);
      dlg.removeEventListener('close', onClose);
      const val = withInput ? (accepted ? (inputEl?.value ?? '') : null) : Boolean(accepted);
      if (dlg.open) dlg.close();
      resolve(val);
    };
    const onOk = () => finish(true);
    const onCancel = () => finish(false);
    const onClose = () => finish(false);
    const onKey = (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } };
    okBtn.addEventListener('click', onOk);
    $('#confirm-cancel')?.addEventListener('click', onCancel);
    inputEl?.addEventListener('keydown', onKey);
    dlg.addEventListener('close', onClose);
    dlg.showModal();
    if (withInput && inputEl) {
      setTimeout(() => { inputEl.focus(); inputEl.select(); }, 20);
    }
  });
}

function uiConfirm(opts = {}) {
  return openCenterDialog({ ...opts, withInput: false });
}

function uiPrompt(opts = {}) {
  return openCenterDialog({ danger: false, okText: '确定', ...opts, withInput: true });
}

function isImageSaved(url) {
  if (!url) return false;
  return (state.workspace?.savedImages || []).some(x => x.url === url);
}

function toggleImageBookmark(payload) {
  if (!payload?.url) return false;
  state.workspace.savedImages = state.workspace.savedImages || [];
  const idx = state.workspace.savedImages.findIndex(x => x.url === payload.url);
  let added = false;
  if (idx >= 0) {
    state.workspace.savedImages.splice(idx, 1);
    toast('已取消图片收藏');
  } else {
    state.workspace.savedImages.unshift({
      id: 'img_' + Date.now(),
      url: payload.url,
      meta: payload.meta || null,
      title: payload.title || 'ComfyUI 出图',
      prompt: payload.prompt || '',
      createdAt: new Date().toISOString(),
    });
    if (state.workspace.savedImages.length > 200) state.workspace.savedImages.length = 200;
    added = true;
    toast('已收藏原图路径（不占双倍硬盘）');
  }
  scheduleWorkspaceSave();
  syncLightboxFavBtn();
  if (state.page === 'single') renderSingleResult();
  else if (state.page === 'story' || state.page === 'para') renderSeqCards();
  else if (state.page === 'saved') renderAssetsSaved();
  return added;
}

function renderThumbGridHtml({ imgUrl, imgMeta, up = {}, upMeta = {}, titlePrefix = '', idx = -1, isSingle = false }) {
  const specs = [['firstpass', '一采原图'], ['clean', '清晰图'], ['2k', '2K'], ['4k', '4K'], ['4ks', '4K精']];
  const attrUrl = isSingle ? 'data-sg-zoom' : 'data-zoom-url';
  const attrTitle = isSingle ? 'data-sg-title' : 'data-zoom-title';
  const attrMode = isSingle ? 'data-sg-mode' : 'data-zoom-mode';
  const idxAttr = isSingle ? '' : ` data-idx="${idx}"`;
  const upsHtml = specs.filter(([k]) => up[k]).map(([k, label]) => `
    <div class="thumb-item" ${attrUrl}="${esc(up[k])}" ${attrTitle}="${esc(titlePrefix)} · ${label}" ${attrMode}="${k}"${idxAttr}>
      <img src="${esc(up[k])}" alt="${label}放大预览" loading="lazy" decoding="async">
      <span class="thumb-tag">${label}</span>
    </div>`).join('');
  return `<div class="thumb-grid">
    <div class="thumb-item" ${attrUrl}="${esc(imgUrl)}" ${attrTitle}="${esc(titlePrefix)} · 原图" ${attrMode}="orig"${idxAttr}>
      <img src="${esc(imgUrl)}" alt="原图预览" loading="lazy" decoding="async">
    </div>
    ${upsHtml}
  </div>`;
}

function fastCleanButton(owner, attrs, disabled) {
  if (!owner.imgMeta?.fastSource) return '';
  const done = owner.up?.clean;
  return '<button type="button" class="mini up-btn' + (done ? ' done' : '') + '" ' + attrs +
    ' title="' + (done ? '查看这张图的清晰版' : '对这张图做 UltraSharp 超分，不重新生成') + '"' + (disabled ? ' disabled' : '') + '>' + (done ? '清晰图' : '补清晰') + '</button>';
}
const upscaleJobLabel = mode => mode === 'clean' ? '补清晰' : String(mode).toUpperCase() + ' 放大';
const upscaleHintLabels = { '2k': '2K 放大', '4k': '4K 放大', '4ks': '4K 精修' };
function upscaleSizeHint(mode, dimensions) {
  try {
    if (dimensions) { const t = upscaleSize(dimensions.w, dimensions.h, mode); return upscaleHintLabels[mode] + ' · ' + t.w + '×' + t.h; }
  } catch { /* execution validates source dimensions */ }
  return '';
}
function upscaleHintAttrs(mode, meta, srcUrl) {
  const hint = upscaleSizeHint(mode, meta?.dimensions);
  return 'title="' + esc(hint || upscaleHintLabels[mode]) + '"' + (!hint && srcUrl ? ' data-up-size-src="' + esc(srcUrl) + '"' : '');
}
const upscaleHoverSizes = new Map();
function updateUpscaleHoverSize(event) {
  const btn = event.target.closest?.('button[data-up-size-src]');
  if (!btn) return;
  const src = btn.dataset.upSizeSrc;
  if (!src) return;
  if (!upscaleHoverSizes.has(src)) {
    if (upscaleHoverSizes.size >= 40) upscaleHoverSizes.delete(upscaleHoverSizes.keys().next().value);
    const img = new Image();
    upscaleHoverSizes.set(src, new Promise(resolve => {
      img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => { upscaleHoverSizes.delete(src); resolve(null); };
      img.src = src;
    }));
  }
  upscaleHoverSizes.get(src).then(d => {
    if (!btn.isConnected || btn.dataset.upSizeSrc !== src) return;
    const hint = upscaleSizeHint(btn.dataset.up || btn.dataset.sgUp, d);
    if (hint) { btn.title = hint; delete btn.dataset.upSizeSrc; }
  });
}

function canRetryRefine(owner) {
  return Boolean(owner?.firstPassResult?.promptId && !owner?.up?.firstpass && !owner.pendingJob);
}
function applyRefinedOwner(owner, out, source) {
  owner.pendingJob = null;
  owner.up = { ...owner.up, firstpass: source.imageUrl };
  owner.upMeta = { ...owner.upMeta, firstpass: source.meta };
  owner.imgUrl = out.imageUrl; owner.imgMeta = { ...source.meta, ...out.meta, completedAt: out.meta?.completedAt ?? null };
  owner.statusTone = 'done'; owner.statusText = '二采完成 · 已保留一采原图';
}
async function refineExistingResult(owner, source, ctl, render) {
  const startedAt = Date.now();
  owner.statusTone = 'queued'; owner.statusText = '一采已保存，正在提交二采…';
  owner.pendingJob = { promptId: '', mode: 'refine', startedAt, activeStartedAt: 0, queued: true, label: owner.statusText };
  render(); await scheduleWorkspaceSave(true);
  try {
    const out = await runComfyRefine({
      source, signal: ctl.signal,
      onPromptId: async (promptId, queue) => {
        owner.pendingJob = { promptId, mode: 'refine', startedAt, activeStartedAt: 0, queued: true, label: '正在排队二采…' };
        applyComfyQueueStatus(owner, queue, '正在二采精修…', '正在排队二采');
        render(); await scheduleWorkspaceSave(true);
      },
      onProgress: queue => { applyComfyQueueStatus(owner, queue, '正在二采精修…', '正在排队二采'); render(); },
    });
    applyRefinedOwner(owner, out, source);
  } catch (err) {
    owner.pendingJob = null;
    owner.statusTone = 'err';
    owner.statusText = (ctl.signal.aborted ? '二采已取消' : '二采未完成：' + err.message) + ' · 一采图已保留';
  }
  render(); scheduleWorkspaceSave();
}
async function retryOwnerRefine(owner, render, onDone) {
  if (!canRetryRefine(owner)) return;
  const ctl = new AbortController();
  state.activeAborts.add(ctl);
  if (owner === state.workspace.single) $('#sg-stop-comfy').hidden = false;
  else $('#seq-stop-comfy').hidden = false;
  try { await refineExistingResult(owner, owner.firstPassResult, ctl, render); onDone?.(); }
  finally {
    state.activeAborts.delete(ctl);
    if (owner === state.workspace.single) $('#sg-stop-comfy').hidden = true;
    else syncSeqStopBtn();
  }
}


function liteSingleRows(owner) {
  const rows = Array.isArray(owner.imageHistory) ? owner.imageHistory.filter(x=>x?.url) : [];
  const last = rows.find(x=>x.url===owner.imgUrl);
  return [...new Map([...rows, ...(owner.imgUrl && !last ? [{url:owner.imgUrl,title:'\u5355\u56fe',meta:owner.imgMeta}] : [])]
    .reverse().map((x,i,all)=>[x.url,all.find(row=>row.url===x.url)])).values()];
}
function liteSingleOutputPrompt(row) {
  return Array.isArray(row?.promptSnapshot?.positive) ? row.promptSnapshot.positive.join('\n') : '';
}
function liteRecordSingle(owner,out,title,submitted) {
  if (!out?.imageUrl) return;
  const rows=liteSingleRows(owner).filter(x=>x.url!==out.imageUrl).reverse();
  rows.push({url:out.imageUrl,title,meta:out.meta,at:out.meta?.completedAt||Date.now(),promptSnapshot:out.promptSnapshot||submitted});
  owner.imageHistory=rows.slice(-80);
}
function openSingleHistory() {
  const dlg=$('#sg-lite-history'), body=$('#sg-lite-history-list');
  const slides=liteSingleRows(state.workspace.single).map(x=>({...x,prompt:liteSingleOutputPrompt(x)}));
  body.replaceChildren();
  if (!slides.length) body.textContent='\u6682\u65e0\u5355\u56fe\u8bb0\u5f55';
  slides.forEach((row,index)=>{
    const b=document.createElement('button'); b.type='button';b.className='hist-thumb';
    const img=document.createElement('img');img.src=row.url;img.alt=row.title;img.loading='lazy';b.append(img);
    b.addEventListener('click',()=>openGalleryLightbox(slides,index));
    body.append(b);
  });
  dlg.showModal();
}

function renderSingleResult() {
  const s = state.workspace.single;
  const area = $('#sg-result-area');
  const stEl = $('#sg-status');
  if (stEl) {
    if (s.pendingJob?.startedAt) {
      const pj = s.pendingJob;
      const timerStart = pj.queued ? 0 : (pj.activeStartedAt || pj.startedAt);
      stEl.innerHTML = renderStatusHtml(s.statusText || '正在生成单图…', s.statusTone || (pj.queued ? 'queued' : 'running'), timerStart);
      if (timerStart) ensureTimerTicker();
    } else if (s.statusText) {
      stEl.innerHTML = renderStatusHtml(s.statusText, s.statusTone || (/失败/.test(s.statusText) ? 'err' : 'done'), 0, statusCompletedAt(s));
    } else {
      stEl.innerHTML = '';
    }
  }
  if (!s.imgUrl) {
    area.hidden = true;
    area.innerHTML = '';
    return;
  }
  area.hidden = false;
  const visible = s.imgVisible === true;
  const up = s.up || {};
  const saved = isImageSaved(s.imgUrl);
  area.innerHTML = `
    <div class="thumb-controls">
      <button type="button" class="mini" id="sg-toggle-img">${visible ? '🙈 隐藏' : '🖼 预览'}</button>
      ${fastCleanButton(s, `data-sg-up="clean"`, s.pendingJob)}
      <button type="button" class="mini up-btn${up['2k'] ? ' done' : ''}" data-sg-up="2k" ${upscaleHintAttrs('2k', s.imgMeta, s.imgUrl)}>⤢2K</button>
      <button type="button" class="mini up-btn${up['4k'] ? ' done' : ''}" data-sg-up="4k" ${upscaleHintAttrs('4k', s.imgMeta, s.imgUrl)}>⤢4K</button>
      <button type="button" class="mini up-btn${up['4ks'] ? ' done' : ''}" data-sg-up="4ks" ${upscaleHintAttrs('4ks', s.imgMeta, s.imgUrl)}>⤢4K精</button>
      <button type="button" class="mini star-btn${saved ? ' on' : ''}" id="sg-fav-img">${saved ? '★ 已收藏' : '☆ 收藏图片'}</button>
    </div>
    ${visible ? renderThumbGridHtml({ imgUrl: s.imgUrl, imgMeta: s.imgMeta, up, upMeta: s.upMeta || {}, titlePrefix: '单图', isSingle: true }) : ''}`;
}

/* ==================== 2. Storyline & Parallel Workspace ==================== */
function setAiDrawerOpen(open, skipRender = false) {
  const shell = $('#page-sequence');
  if (!shell) return;
  if (open && reviseTarget === null) {
    const items = sequenceResultBucket().items || [];
    if (!items[state.reviseTargetIdx]) state.reviseTargetIdx = items.findIndex(Boolean);
  }
  shell.classList.toggle('drawer-collapsed', !open);
  const btn = $('#seq-ai-panel-toggle');
  if (btn) {
    btn.setAttribute('aria-pressed', String(open));
    btn.classList.toggle('primary', open);
    btn.textContent = open ? '✕ 关闭 AI 微调' : '✎ AI 微调面板';
  }
  if (!skipRender) {
    renderSeqCards();
    renderReviseDrawer();
  }
}

/* 提交前的硬校验：全年龄/不限 不允许 无着装 */
function enforceClothRating(b) {
  let v = getSeqClothStrategy(b);
  const rk = b?.rating || 'sfw';
  if (v === 'nude' && rk === 'sfw') {
    v = 'keep';
    if ($('#seq-cloth-strategy')) $('#seq-cloth-strategy').value = 'keep';
    try { syncSeqField('clothStrategy', 'keep'); } catch (e) { }
  }
  return v;
}

function getSeqClothStrategy(b) {
  const raw = String(b?.clothStrategy || '').trim();
  if (raw === 'keep' || raw === 'idea' || raw === 'scene' || raw === 'random' || raw === 'nude') return raw;
  /* 兼容旧数据：preset/free 都归到 random（随机搭配） */
  if (raw === 'preset' || raw === 'free') return 'random';
  if (b?.clothFromPreset) return 'random';
  if (b?.ignoreCloth) return 'random';
  return 'keep';
}

function applySeqClothStrategy(strategy) {
  let mode = String(strategy || '').trim();
  if (mode === 'preset' || mode === 'free') mode = 'random';
  if (!['keep', 'idea', 'scene', 'random', 'nude'].includes(mode)) mode = 'keep';
  syncSeqField('clothStrategy', mode);
  /* nude / random / scene 都意味着不用角色原服装 */
  syncSeqField('ignoreCloth', !['keep', 'idea'].includes(mode));
  syncSeqField('clothFromPreset', mode === 'random');
  return mode;
}

function syncClothControls() {
  let strategy = $('#seq-cloth-strategy')?.value || 'keep';
  /* 无着装仅 PG13 及以上：全年龄档自动退回保留原装 */
  if (strategy === 'nude') {
    const rk = document.querySelector('#seq-rating button[aria-pressed="true"]')?.dataset.val
      || state.workspace?.single?.rating || 'sfw';
    if (rk === 'sfw') {
      strategy = 'keep';
      if ($('#seq-cloth-strategy')) $('#seq-cloth-strategy').value = 'keep';
      /* 同步回 state，否则请求体仍按旧值提交 */
      try { syncSeqField('clothStrategy', 'keep'); } catch (e) { /* 初始化早期无 state */ }
      if (typeof applySeqClothStrategy === 'function') {
        try { applySeqClothStrategy('keep'); } catch (e) { }
      }
    }
  }
  const isScene = strategy === 'scene';
  const isPreset = strategy === 'random';
  const sel = $('#seq-cloth-spread');
  const wrap = $('#seq-cloth-spread-wrap');
  if (sel) sel.disabled = !isPreset;
  if (wrap) {
    wrap.hidden = !isPreset;
    wrap.classList.toggle('is-disabled', !isPreset);
  }
}


// Saved workspaces may still contain retired emphasis flags. Read without migrating them.
function activeSeqDims(b) {
  return (Array.isArray(b?.dims) ? b.dims : ['cam']).filter(k => k === 'cam');
}

function getSeqShotMode(b) {
  const raw = String(b?.shotMode || '').trim();
  const legacy = new Map([['close', 'cu'], ['medium', 'ub'], ['wide', 'fb']]);
  if (legacy.has(raw)) return legacy.get(raw);
  if (['auto', 'xcu', 'ecu', 'cu', 'ub', 'cw', 'fb', 'custom', 'off'].includes(raw)) return raw;
  return activeSeqDims(b).includes('cam') ? 'auto' : 'off';
}

function getSeqShotScope(b) {
  const scope = String(b?.shotScope ?? '');
  if (scope === 'all' || (!scope && ['close', 'medium', 'wide'].includes(b?.shotMode))) return 'all';
  const count = Number($('#seq-count')?.value) || (state.page === 'para' ? 4 : 8);
  return /^[1-9]\d*$/.test(scope) && Number(scope) <= count ? scope : '1';
}

function closeFocusBucketKey(mode) {
  return mode === 'ecu' ? 'ordinaryCloseFocus' : 'closeFocus';
}
function cardFocusOptions(frame, rating) {
  return [['random', frame === 'ecu' ? '跟随 Idea' : '随机对象'], ...closeFocusChoices(rating).map(x => [x.key, x.label]), ['custom', '自定义']];
}
function cardFocusPayload(row, rating) {
  const frame = row?.frame;
  if (!['xcu', 'ecu'].includes(frame)) return {};
  const closeFocus = normalizeCloseFocus(row[closeFocusBucketKey(frame)], rating);
  return { closeFocus, ...(frame === 'ecu' ? { ordinaryCloseFocus: closeFocus } : {}) };
}
function sceneCardFrameOptions(allow = () => true) {
  return Array.from($('#seq-shot-mode').options).filter(o => o.value !== 'auto' && allow(o)).map(o => [o.value, o.text]);
}
function syncShotControls(b = currentSeqBucket()) {
  const mode = $('#seq-shot-mode')?.value || 'auto';
  const off = mode === 'off';
  const angleWrap = $('#seq-shot-angle-wrap');
  const angle = $('#seq-shot-angle');
  if (angle) angle.disabled = off || isDirector(b);
  if (angleWrap) {
    angleWrap.hidden = off;
    angleWrap.classList.toggle('is-disabled', off);
  }

  const scope = $('#seq-shot-scope');
  const scoped = mode !== 'auto' && !off;
  if (scope) {
    scope.closest('label').hidden = !scoped;
    scope.disabled = !scoped || isDirector(b);
    if (scoped) {
      const count = Number($('#seq-count')?.value) || (state.page === 'para' ? 4 : 8);
      const options = Array.from({ length: count }, (_, i) => new Option('第 ' + (i + 1) + ' 张', String(i + 1)));
      scope.replaceChildren(...options, new Option('全部', 'all'));
      scope.value = getSeqShotScope(b);
    }
  }
  $('#seq-shot-focus-tip').hidden = mode !== 'ecu' || isDirector(b);
  for (const [id, show, value] of [
    ['shot-custom', mode === 'custom', b.shotCustom],
    ['angle-custom', !off && angle?.value === 'custom', b.angleCustom],
  ]) {
    const field = $('#seq-' + id);
    $('#seq-' + id + '-wrap').hidden = !show || isDirector(b);
    if (document.activeElement !== field) field.value = normalizeLocalIdea(value);
  }
  $('#seq-close-focus-text-wrap').hidden = true;
  const focusWrap = $('#seq-close-focus-wrap');
  if (focusWrap) {
    const show = ['ecu', 'xcu'].includes(mode) && !isDirector(b);
    focusWrap.hidden = !show;
    if (show) {
      const saved = normalizeCloseFocus(b[closeFocusBucketKey(mode)], b.rating);
      const selector = $('#seq-close-focus'), field = $('#seq-close-focus-text');
      selector.replaceChildren(new Option(mode === 'ecu' ? '跟随灵感' : '随机对象', 'random'), ...closeFocusChoices(b.rating).map(x => new Option(x.label, x.key)), new Option('自定义…', 'custom'));
      selector.value = saved.mode;
      $('#seq-close-focus-text-wrap').hidden = saved.mode !== 'custom';
      if (document.activeElement !== field) field.value = saved.text;
    }
  }
}

/* 场景策略固定使用既有存储键，显示名不参与配置。 */
const SCENE_POLICY_NOTE = Object.freeze({
  idea: '让配词根据 Idea 决定地点，不另外抽取。',
  specified: '只用 Idea 或已选预设里指定的地点；没指定就不补。',
  real: '没指定地点时，从现实地点里抽取。',
  tier: '没指定地点时，多抽日常地点，偶尔选社交场所。',
  'rating-tier': '未指定地点时，按当前分级抽取场景。',
  all: '没指定地点时，从下方选中的池抽；不勾就用全部。',
  custom: '输入想要的地点，不从场景池随机抽取。',
});
const LEGACY_REAL_SCENE_POOLS = Object.freeze(["realDaily","realSocial"]);
function migrateLegacyRealScene(row) {
  if (row?.sceneStrategy !== "real") return row;
  row.sceneStrategy = "all";
  row.scenePools = [...LEGACY_REAL_SCENE_POOLS];
  return row;
}
function getSeqSceneStrategy(b) {
  const raw = String(b?.sceneStrategy || '').trim();
  if (raw === 'real') return 'all';
  if (['idea', 'specified', 'custom', 'tier', 'rating-tier', 'all'].includes(raw)) return raw;
  /* 兼容旧数据 */
  if (b?.randomScene) return 'all';
  return 'idea';
}

function getSeqScenePools() {
  const boxes = $$('.seq-scene-pool');
  const picked = boxes.filter(x => x.checked).map(x => x.value);
  return picked.length ? picked : ['realDaily', 'realSocial', 'fantasy', 'beyond', 'private'];
}

function syncScenePoolSummary() {
  const sumEl = $('#seq-scene-pools-summary');
  if (!sumEl) return;
  const boxes = $$('.seq-scene-pool');
  const checked = boxes.filter(x => x.checked);
  const names = checked.map(box => box.nextElementSibling?.textContent?.trim() || box.value);
  sumEl.textContent = !checked.length || checked.length === boxes.length ? `全部 ${boxes.length} 池` : names.join("、");
  sumEl.title = !checked.length ? "未勾选，使用全部场景池" : names.join("、");
}

function setScenePoolsExpanded(open, persist = false) {
  const btn = $('#seq-scene-pools-toggle');
  const body = $('#seq-scene-pools-body');
  const expanded = !!open;
  if (btn) btn.setAttribute('aria-expanded', String(expanded));
  if (body) body.hidden = !expanded;
  if (persist) {
    try { localStorage.setItem('ps.scenePoolsOpen', expanded ? '1' : '0'); } catch { }
  }
}

/* 人数组合跟着年龄档位走：全年龄只给同性组合，R18 才开放异性多 P */
const CAST_ALL = ['rand', 'free', 'solo', '1g1b', '2g', '2g1b', '1g2b', '1g3b', '3g'];

function readSeqRating() {
  return document.querySelector('#seq-rating button[aria-pressed="true"]')?.dataset.val
    || state.workspace?.single?.rating || 'sfw';
}

function syncInvisibleManControl() {
  const b = currentSeqBucket();
  const checkbox = $('#seq-invisible-man');
  const visible = !isDirector(b) && isMixedCast(b.cast);
  checkbox.parentElement.hidden = !visible;
  checkbox.checked = visible && b.invisibleMan === true;
}

function syncCastOptions() {
  if (isDirector(currentSeqBucket())) return syncInvisibleManControl();
  const sel = $('#seq-cast');
  if (!sel) return;
  const rk = readSeqRating();
  const opts = Array.from(sel.querySelectorAll('option'));
  let firstVisible = null;
  for (const o of opts) {
    const allow = String(o.dataset.ratings || CAST_ALL.join(' ')).split(/\s+/);
    const ok = allow.includes(rk);
    o.hidden = !ok;
    o.disabled = !ok;
    if (ok && !firstVisible) firstVisible = o;
  }
  /* 当前值不被允许 → 回退到「仅角色本体」或第一个可用项 */
  const cur = sel.querySelector('option[value="' + sel.value + '"]');
  if (cur && (cur.hidden || cur.disabled)) {
    const fallback = sel.querySelector('option[value="solo"]');
    const pick = (fallback && !fallback.hidden) ? fallback : firstVisible;
    if (pick) {
      sel.value = pick.value;
      try { syncSeqField('cast', pick.value); } catch (e) { }
    }
  }
  syncInvisibleManControl();
}

function syncSceneControls() {
  const bucket = currentSeqBucket();
  const strategy = $('#seq-scene-strategy')?.value || 'idea';
  const wrap = $('#seq-scene-pools-wrap');
  const showPools = strategy === 'all';
  if (wrap) wrap.hidden = !showPools;
  syncScenePoolSummary();
  const directing = isDirector(bucket);
  // 隐藏无效控制，但保留选中的偏好。
  const fixWrap = $('#seq-fix-scene-wrap');
  const fixBox = $('#seq-fix-scene');
  const editor = $('#seq-scene-custom-wrap'), field = $('#seq-scene-custom');
  if (editor && field) {
    editor.hidden = strategy !== 'custom' || isDirector(bucket);
    if (document.activeElement !== field) field.value = normalizeLocalIdea(bucket.sceneCustomText);
  }
  const fixable = !directing && ['real', 'tier', 'rating-tier', 'all'].includes(strategy);
  if (fixWrap) { fixWrap.hidden = !fixable; fixWrap.classList.toggle('is-disabled', !fixable); }
  if (fixBox) fixBox.disabled = !fixable;
}

function renderSeqWorkspace() {
  $('#seq-cards .card-expression[open]')?.removeAttribute('open');
  const b = currentSeqBucket();
  const directing = isDirector(b);
  $('#director-shot-tip').hidden = !directing;
  for (const el of $$('#seq-shot-mode,#seq-scene-strategy,.seq-scene-pool,#seq-cloth-strategy,#seq-cast')) {
    el.disabled = directing;
  }
  $('#seq-idea-box').hidden = directing;
  $('#director-progress').hidden = !directing;
  if (directing) {
    $('#seq-title').textContent = '🎬 故事线导演台';
    $('#seq-subtitle').textContent = '按镜号填写内容，地点与换装承接上一镜。';
    $('#seq-generate').textContent = '生成全部分镜';
    $('#director-progress').textContent = '只生成已填写镜头的提示词，不自动出图';
  }
  $('#seq-idea').value = b.idea || '';
  syncIdeaSaveButton();
  $('#seq-target').value = b.target || 'anima';
  $('#seq-count').value = String(b.steps ?? b.count ?? (state.page === 'para' ? 4 : 0));
  const clothStrategy = directing ? 'keep' : getSeqClothStrategy(b);
  if ($('#seq-cloth-strategy')) $('#seq-cloth-strategy').value = clothStrategy;
  $('#seq-cloth-spread').value = b.clothSpread || 'same';
  syncExpressionControls(b);
  syncSeqPresetApplyHint(b);
  if (!directing) migrateLegacyRealScene(b);
  if ($('#seq-scene-strategy')) $('#seq-scene-strategy').value = directing ? 'specified' : getSeqSceneStrategy(b);
  if ($('#seq-fix-scene')) $('#seq-fix-scene').checked = !!b.fixScene;
  const pickedPools = Array.isArray(b.scenePools) && b.scenePools.length ? b.scenePools : [];
  document.querySelectorAll('.seq-scene-pool').forEach(x => { x.checked = pickedPools.includes(x.value); });
  /* 默认：故事线勾固定场景，平行场景不勾（首次进入且用户未设过时） */
  if (!directing && b.fixScene === undefined && b.sceneStrategy === undefined) {
    const wantFix = state.page !== 'para';
    if ($('#seq-fix-scene')) $('#seq-fix-scene').checked = wantFix;
    syncSeqField('fixScene', wantFix);
  }
  syncSceneControls();
  if (b.workflow) $('#seq-workflow').value = b.workflow;
  syncWorkflowPinButtons();

  setSeg('#seq-rating', b.rating || 'sfw');
  if ($('#seq-cast')) $('#seq-cast').value = directing ? 'free' : b.cast || 'rand';
  syncCastOptions();
  setSeg('#seq-complexity', b.complexity || 'medium');
  setSeg('#seq-orient', b.orient || 'tall');
  syncRenderFrameControls();

  if ($('#seq-shot-mode')) $('#seq-shot-mode').value = getSeqShotMode(b);
  if ($('#seq-shot-angle')) $('#seq-shot-angle').value = b.shotAngle || '';
  syncShotControls();

  renderSeqAttachments();
  syncClothControls();
  renderRecipes();
  renderSeqCards();
  renderMemoriesUI();
  renderReviseDrawer();
  updateBatchCount();
}

function parallelCharMode(b) {
  return b?.charApplyMode === 'stack' ? 'stack' : 'per-card';
}
function parallelCharPrefs(kind, b) {
  return kind === 'para' ? { charPerVariant: parallelCharMode(b) !== 'stack' } : {};
}
function renderSeqAttachments() {
  const b = currentSeqBucket();
  const charApplyRow = $('#seq-char-apply-row');
  if (charApplyRow) {
    charApplyRow.hidden = state.page !== 'para' || manualMode();
    charApplyRow.style.display = charApplyRow.hidden ? 'none' : '';
    charApplyRow.querySelectorAll('button[data-val]').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.val === parallelCharMode(b))));
  }
  syncSeqPresetApplyHint(b);
  $('#seq-char-chips').innerHTML = (b.charIds || []).map(id => {
    const c = state.charById.get(id);
    if (!c) return '';
    const act = getActiveOutfit(c, b);
    const outfitBtn = act && act.total > 1
      ? `<button type="button" class="chip-outfit-btn" data-seq-cycle-outfit="${esc(id)}" title="点击切换下一套：${esc(act.outfit.tags || act.outfit.trigger || '')}">${esc(act.outfit.name)}</button>`
      : '';
    const accBtns = (Array.isArray(c.accessories) ? c.accessories : []).map((acc, ai) => {
      const on = isAccessoryOn(c, b, ai);
      return `<button type="button" class="chip-acc-btn${on ? ' on' : ''}" data-seq-toggle-acc="${esc(id)}" data-acc-idx="${ai}" title="独立配件开关：${esc(acc.tags)}">${on ? '✓' : '+'} ${esc(acc.name)}</button>`;
    }).join('');
    return `<span class="chip" title="${esc(c.tag)}">🧝 ${esc(c.name)}${outfitBtn}${accBtns} <button type="button" data-rm-char="${esc(id)}">×</button></span>`;
  }).join('');

  const strictButton = $('#seq-strict-preset');
  const strictStatus = $('#seq-strict-preset-status');
  const strictOptions = $('#seq-strict-preset-options');
  if (strictButton && strictStatus && strictOptions) {
    const active = b.strictPreset === true;
    strictButton.setAttribute('aria-pressed', String(active));
    const presets = (b.presetIds || []).filter(id => !b.presetScopes?.[id]).map(id => state.presetById.get(id)).filter(Boolean);
    strictStatus.hidden = !active || !presets.length;
    strictButton.title = active && !presets.length ? '已开启；选预设后生效，未选时正常出图' : '严格按照预设';
    const report = active && presets.length ? analyzeStrictPresets(presets, state.library?.categories || [], b.strictPresetOverrides || {}, !!b.charIds?.length) : null;
    strictOptions.hidden = getSeqPresetApplyMode(b) === 'by-group' || !report?.rows.length;
    const names = report ? Object.keys(report.locked).map(k => STRICT_AXES[k]) : [];
    const c = report?.conflicts[0];
    strictStatus.textContent = getSeqPresetApplyMode(b) === 'by-group' ? '按组分配：各卡只按本卡分组锁定' : getSeqPresetApplyMode(b) === 'per-card' ? '逐张分配：各卡只按自己的预设锁定' : c ? STRICT_AXES[c.axis] + '冲突：' + c.names.join(' / ') :
      (names.length ? '已锁：' + names.join('、') : '请选预设或确认锁定项');
    $('#seq-strict-preset-axes').innerHTML = report ? report.rows.map(row => {
      const opts = Object.keys(row.grouped).filter(axis => axis !== 'identity' || !b.charIds?.length).map(axis =>
        '<label><input type="checkbox" data-strict-id="' + esc(row.id) + '" data-strict-axis="' + esc(axis) + '"' +
        (row.suggested.includes(axis) ? ' checked' : '') + '>' + esc(STRICT_AXES[axis]) + '</label>').join('');
      return '<fieldset><legend>' + esc(row.name) + '</legend>' + (opts || '没有可识别的锁定项') +
        (row.unknown.length ? '<small>待确认 ' + row.unknown.length + ' 个词，不自动锁</small>' : '') + '</fieldset>';
    }).join('') : '';
  }
  $('#seq-preset-chips').innerHTML = (b.presetIds || []).map(id => {
    const p = state.presetById.get(id);
    if (!p) return '';
    const scope = b.presetScopes?.[id];
    const error = scope ? projectPresetScope(p, scope, state.library.categories || []).error : '';
    const order = getSeqPresetApplyMode(b) === 'per-card' ? `<small>第 ${(b.presetIds || []).indexOf(id) + 1} 张</small> ` : '';
    return `<span class="chip preset-chip" title="${esc(error || p.desc)}">${order}📚 ${esc(p.name)}${scope ? ` <small>${error ? '⚠️ ' : ''}${esc(PRESET_SCOPE_LABEL[scope] || '')}</small>` : ''} <button type="button" data-rm-preset="${esc(id)}">×</button></span>`;
  }).join('');
  const presetToggle = $('#seq-preset-selection-toggle');
  const presetCount = $('#seq-preset-chips').childElementCount;
  presetToggle.hidden = presetCount < 2;
  if (presetToggle.hidden) presetToggle.setAttribute('aria-expanded', 'false');
  $('#seq-preset-selection-count').textContent = '已选 ' + presetCount + ' 个预设';
  if (isDirector(b)) refreshDirectorDraftStatus(b);
}

function renderRecipes() {
  const list = state.workspace.recipes || [];
  const row = $('#seq-recipe-row');
  row.hidden = !list.length;
  if (!list.length) return;
  $('#seq-recipe-select').innerHTML = list.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('');
}

function updateBatchCount() {
  const list = state.page === 'para' ? state.history.paraBatches : state.history.storyBatches;
  $('#seq-hist-count').textContent = String((list || []).length);
}

function sequenceTagParts(raw) {
  const value = String(raw || '');
  const out = [], groups = [];
  let start = 0, escaped = false;
  const pair = { ')': '(', ']': '[', '}': '{', '>': '<' };
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (escaped) { escaped = false; continue; }
    if (c === '\\') { escaped = true; continue; }
    if ('([{<'.includes(c)) groups.push(c);
    else if (pair[c] && groups.at(-1) === pair[c]) groups.pop();
    else if (!groups.length && (c === ',' || c === '\uff0c' || c === '\n' || c === '\r')) {
      const tag = value.slice(start, i).trim(); if (tag) out.push(tag);
      start = i + 1;
    }
  }
  const tail = value.slice(start).trim(); if (tail) out.push(tail);
  return out;
}

function sequenceUniqueTags(chunks, inherited = new Set()) {
  const seen = new Set(inherited);
  return chunks.flatMap(sequenceTagParts).filter(tag => {
    const key = norm(tag);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function sequencePromptNote(item, shared = '') {
  const raw = typeof item?.note === 'string' ? item.note.trim() : '';
  // Sequence notes are generated render instructions, never a translation or chat transcript.
  // Do not touch explicit tags, role presets or single-image user text.
  if (!raw || /\p{Script=Han}/u.test(raw)) return '';
  const key = s => s.trim().toLowerCase().replaceAll('_', ' ').replace(/[.。]+$/u, '').replace(/\s+/g, ' ');
  const seen = new Set(sequenceTagParts([shared, ...(item.tags || [])].join(', ')).map(key));
  const parts = sequenceTagParts(raw);
  const extra = parts.filter(p => !seen.has(key(p)));
  if (item.format === 'krea2' && extra.length) return raw;
  return parts.length === extra.length ? raw : extra.join(', ');
}
function stepCombinedPrompt(item, shared) {
  if (!item) return '';
  if (item.dialogueCardId) shared = '';
  let note = sequencePromptNote(item, shared);
  const manual = item.wearReview?.manual;
  if (manual?.length) {
    item = { ...item, tags: [...(item.tags || []), ...manual] };
    if (item.format === 'krea2' && note) note = [note, ...manual].join(', ');
  }
  if (item.format === 'krea2' && note && !item.parallelDuoInteraction) {
    return [shared, note].filter(Boolean).join('\n\n');
  }
  if (item.format === 'krea2' && !note) return [shared, ...(item.tags || [])].filter(Boolean).join(', ');
  const tags = sequenceUniqueTags([shared, ...(item.tags || [])]);
  return [...tags, note].filter(Boolean).join(', ');
}

function gellyRenderContext(bucket = {}, item = null) {
  const roleIds = item?.charIds?.length ? item.charIds : (bucket.charIds || []);
  const roleKey = Array.isArray(roleIds) ? roleIds.map(String).sort().join('|') : '';
  const roleMark = item ? (String(item.charTag || item.characterTag || '') || roleKey) : roleKey;
  return { idea: bucket.idea || '', burnIdea: item?.director?.hint || item?.idea || bucket.idea || '', key: [bucket.batchId || 'single', roleMark, bucket.batchId ? '' : (bucket.idea || '')].join('::') };
}

function kumiCardBodyColor(bucket, item) {
  if (bucket?.target === 'krea2' || /krea[ _-]?2/i.test(bucket?.workflow || '')) return '';
  return gellyBodyColor(loraStateForItem(item), gellyRenderContext(bucket, item));
}

/* 无着装档要真的把裸体标签注入进 Kumi 卡。
   原因：Kumi 卡走 simplifyKumiPrompt 白名单重建，白名单里没有任何裸体描述，
   选了无着装也只剩「1girl, solo, @kumi undersit」+ 发色瞳色 → 模型画成穿衣服的。
   这里补回来的是一套与 r18p 档一致的裸体标签（对齐 ai-client.mjs:2769 的写法）。 */
const KUMI_NUDE_TAGS = ['(nude:1.35)', 'completely nude', 'no clothes', 'bare breasts', 'nipples', 'pussy'];
/* 角色 auto 字段里若带未成年标记（danbooru 标签位，不是中文译名），不注入裸体标签。 */
const KUMI_MINOR_TAG_RE = /^(?:15141414854654651)$/i;
function kumiSubjectIsMinor(subject) {
  const auto = String(subject && subject.auto || '');
  return auto.split(/[;\r\n]/).some(seg => {
    const tag = String(seg.split('|')[0] || '').trim().toLowerCase();
    return KUMI_MINOR_TAG_RE.test(tag);
  });
}

const baseImageSelection = new WeakMap();
const offlineProofAttempts = new Set();
let offlineProofQueue = Promise.resolve();
// Give already-rendered local cards a receipt while ComfyUI can still prove the source.
function registerKnownLocalPreviews(bucket, kind) {
  if (!bucket) return;
  const limit = 20;
  let scheduled = 0;
  for (const [index, item] of (bucket.items || []).entries()) {
    for (const entry of (item?.imageHistory || []).slice(-6).reverse()) {
      const original = String(entry?.url || '');
      const promptId = entry?.promptId;
      if (!/^\/comfy\/view\?/.test(original) || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(promptId || '')) continue;
      const p = new URLSearchParams(original.slice('/comfy/view?'.length));
      if (p.has('localPreview') || p.get('type') !== 'output' || !p.get('filename') ||
        [...p.keys()].some(key => !['filename', 'subfolder', 'type'].includes(key))) continue;
      const key = promptId + '|' + original;
      if (offlineProofAttempts.has(key) || offlineProofAttempts.size >= 480) continue;
      offlineProofAttempts.add(key);
      const image = { filename: p.get('filename'), subfolder: p.get('subfolder') || '', type: 'output' };
      const historyRef = historyCardRef(kind, bucket, item);
      offlineProofQueue = offlineProofQueue.then(async () => {
        if (bucket.items?.[index] !== item || entry.url !== original) return;
        const r = await api('/api/local-preview/register', { method: 'POST', body: JSON.stringify({ promptId, image }) });
        if (!r?.token || bucket.items?.[index] !== item || entry.url !== original) return;
        p.set('localPreview', r.token);
        const now = '/comfy/view?' + p.toString();
        entry.url = now;
        if (item.imgUrl === original) item.imgUrl = now;
        if (item.firstPassResult?.imageUrl === original) item.firstPassResult.imageUrl = now;
        if (state.page === kind && currentSeqBucket() === bucket) {
          for (const el of $$('.base-history-frame[data-zoom-url]')) {
            if (el.dataset.zoomUrl === original) el.dataset.zoomUrl = now;
          }
        }
        scheduleWorkspaceSave();
        syncBatchItemToHistory(historyRef);
      }).catch(() => { });
      if (++scheduled >= limit) return;
    }
  }
}

const validImageSeed = seed => Number.isSafeInteger(seed) && seed >= 0 ? seed : null;
const seedForCard = (item, globalSeed) => item?.seedLocked && validImageSeed(item.lockedSeed) != null
  ? String(item.lockedSeed) : globalSeed;
function baseImageHistory(item) {
  const records = Array.isArray(item?.imageHistory) ? item.imageHistory.filter(row => row?.url) : [];
  const legacy = item?.firstPassResult?.imageUrl || item?.imgUrl;
  if (legacy && !records.some(row => row.url === legacy)) {
    const meta = item?.firstPassResult?.meta || item?.imgMeta || null;
    records.push({
      url: legacy, meta, seed: validImageSeed(meta?.primarySeed), at: meta?.completedAt || null,
      promptId: item?.firstPassResult?.promptId || null
    });
  }
  return records;
}
function recordBaseImage(item, out, seed = out?.meta?.primarySeed, expression = null) {
  if (!out?.imageUrl) return;
  const records = baseImageHistory(item);
  const entry = {
    url: out.imageUrl, meta: out.meta || null, seed: validImageSeed(seed),
    at: out.meta?.completedAt || Date.now(), promptId: out.promptId || null,
    ...(expression ? { expression: { label: expression.label || '', tags: [...(expression.tags || [])] } } : {})
  };
  const existing = records.findIndex(row => (entry.promptId && row.promptId === entry.promptId) || row.url === entry.url);
  if (existing >= 0) records[existing] = { ...records[existing], ...entry };
  else records.push(entry);
  item.imageHistory = records;
  baseImageSelection.set(item, records.length - 1);
  if (item.seedLocked && item.lockedSeed == null && entry.seed != null) item.lockedSeed = entry.seed;
}
function latestBaseSeed(item) {
  const records = baseImageHistory(item);
  return validImageSeed(records.at(-1)?.seed);
}
function seedLockIcon(locked) {
  return `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5"/>${locked ? '<path d="M5 7V5a3 3 0 0 1 6 0v2"/>' : '<path d="M5 7V5a3 3 0 0 1 6 0"/>'}</svg>`;
}
function baseHistoryFrameSize(item, records) {
  const source = [records.at(-1)?.meta, item?.firstPassResult?.meta, item?.imgMeta]
    .map(meta => meta?.dimensions || meta)
    .find(dims => {
      const w = Number(dims?.w ?? dims?.width);
      const h = Number(dims?.h ?? dims?.height);
      return w > 0 && h > 0 && Number.isFinite(w / h);
    });
  const ratio = source ? Number(source.w ?? source.width) / Number(source.h ?? source.height) : 2 / 3;
  const contentWidth = Math.min(280, 220 * ratio);
  const contentHeight = Math.min(220, 280 / ratio);
  return { width: Number((contentWidth + 2).toFixed(2)), height: Number((contentHeight + 2).toFixed(2)) };
}

async function historyPreviewMessage(source) {
  try {
    const url = new URL(source, location.href);
    if (url.origin !== location.origin && /^https?:$/.test(url.protocol)) return '远程图片暂时无法连接';
    if (url.origin !== location.origin || url.pathname !== '/comfy/view') return '图片无法加载';
    const response = await fetch(url, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(5000) });
    const reason = response.headers.get('X-Preview-Reason');
    if (reason === 'directory-unset') return '本机 ComfyUI 离线，原图目录未授权';
    if (reason === 'unknown-origin') return '本机 ComfyUI 离线，这张历史图的来源未验证';
    if (reason === 'original-unavailable') return '本机原图已移动、变更或超出授权目录';
  } catch { /* Keep navigation usable when the preview service is unavailable. */ }
  return '图片无法加载';
}

// Expression is a reversible render-time layer. Stored cards and shared text stay intact.
function expressionChoice(value) {
  return value === 'scene' || Object.hasOwn(EXPRESSION_POOL, value) ? value : 'keep';
}

function cardExpressionSetting(item) {
  const [mode, strength] = String(item?.expressionSetting || '').split(':');
  return { mode: expressionChoice(mode), strength: strength === 'strong' ? 'strong' : 'subtle' };
}
function snapshotExpressionDefaults(bucket) {
  return {
    expressionMode: bucket.expressionMode ?? 'scene', expressionStrength: bucket.expressionStrength,
    expressionRandom: (isDirector(bucket) ? bucket.directorExpressionRandom : bucket.expressionRandom) === true
  };
}
function seedCardExpression(item, defaults, context = {}) {
  const mode = expressionChoice(defaults.expressionMode);
  const idea = String(item.idea || context.idea || '').trim();
  const next = { ...item, ...(idea ? {expressionIdea:idea} : {}) };
  const locked = faceLockedByPose(item);
  const random = defaults.expressionRandom && !locked && !duoExpressionActors(item);
  const originalTags = sequenceTagParts([context.shared, ...(item.tags || [])].filter(Boolean).join(', '));
  if (random && (mode === 'keep' || mode === 'scene') && !item.strictPresetLocks?.expression &&
      !faceAlreadySet([idea,item.diff,item.note].filter(Boolean).join('。'),originalTags)) {
    const option = EXPRESSION_OPTIONS[Math.floor(Math.random() * EXPRESSION_OPTIONS.length)];
    return { ...next, expressionSetting: option.id, expressionFromPool: true };
  }
  if (mode === 'scene') return { ...next, expressionSetting: locked ? 'keep' : 'scene' };
  if (mode !== 'keep') {
    return { ...next, expressionSetting: expressionOption(mode, defaults.expressionStrength).id };
  }
  return { ...next, expressionSetting: 'keep' };
}
function expressionImageCaption(record) {
  if (!record) return '';
  if (!record.expression) return '本图表情：未记录';
  return '本图表情：' + (record.expression.label || '未额外指定');
}
function renderExpressionMatches(query, selected) {
  const matches = searchExpressionPresets(query, selected);
  if (!matches.length) return '<small class="muted">没有匹配的表情</small>';
  return Object.entries(EXPRESSION_GROUPS).map(([category, label]) => {
    const group = matches.filter(item => item.category === category);
    if (!group.length) return '';
    return `<div class="expression-result-group"><small class="muted">${label}</small>
      ${group.map(({ id, label }) => `<button type="button" class="mini" data-expression-preset="${id}" aria-pressed="${id === selected}">${esc(label)}</button>`).join('')}
    </div>`;
  }).join('');
}
function expressionPanel(value, key, expression = {}, follow = 'auto') {
  follow = followExpressionLevel(follow);
  const [mode, strength] = value.split(':');
  const option = expressionOption(mode, strength);
  const label = option ? EXPRESSION_POOL[mode].label + (EXPRESSION_POOL[mode].levels.strong ? ' · ' + (option.strength === 'strong' ? '明显' : '含蓄') : '')
    : EXPRESSION_MODES.find(([id]) => id === mode)?.[1] || '保留原表情';
  const followTag = mode === 'scene' && follow !== 'auto' && !expression.singleLevel ? ' · ' + (follow === 'strong' ? '明显' : '含蓄') : '';
  const seg = (title, field, entries, selected) =>
    `<div class="expr-field"><span class="expr-label">${esc(title)}</span><div class="expr-seg" role="group" aria-label="${esc(title)}">${entries.map(([id, name]) =>
      `<button type="button" data-expression-btn="${field}" data-expression-val="${esc(id)}" aria-pressed="${String(id === selected)}">${esc(name)}</button>`
    ).join('')
    }</div></div>`;
  return `<details class="card-expression" name="shot-expression" data-expression-key="${esc(key)}" data-expression-value="${esc(value)}" data-expression-follow="${follow}">
    <summary class="mini"><span class="expr-sum-k">表情</span><span class="expr-sum-v">${esc(label)}${esc(followTag)}</span></summary>
    <div class="card-expression-panel">
      <div class="expr-toolbar">
        <div class="expr-controls">
          ${seg('下次出图', 'mode', [['scene', '跟随画面'], ['manual', '手动'], ['keep', '保留原表情']], option ? 'manual' : mode)}
          ${mode === 'scene' ? seg('跟随幅度', 'follow', FOLLOW_EXPRESSION_LEVELS, follow) : ''}
          ${option && EXPRESSION_POOL[mode].levels.strong ? seg('幅度', 'strength', [['subtle', '含蓄'], ['strong', '明显']], option.strength) : ''}
        </div>
        <button type="button" class="mini expr-apply-all" data-apply-expression-all aria-label="把本卡表情应用到当前批次全部镜头">应用到全部</button>
      </div>
      ${expression.skipped ? '<small class="muted expr-note">多人镜头沿用提示词</small>' : ''}
      ${option ? `<div class="expression-search">
        <label class="expr-search-field"><span class="expr-label">找表情</span><input type="search" data-expression-search placeholder="中文或英文，回车选首项" autocomplete="off"></label>
        <div class="expr-matches" data-expression-matches aria-live="polite">${renderExpressionMatches('', mode)}</div>
      </div>` : ''}
    </div>
  </details>`;
}
function renderCardExpression(item, idx, expression) {
  const { mode, strength } = cardExpressionSetting(item);
  const value = expressionOption(mode, strength)?.id || mode;
  const records = baseImageHistory(item);
  const index = Math.max(0, Math.min(records.length - 1, baseImageSelection.get(item) ?? records.length - 1));
  const record = records[index];
  const caption = expressionImageCaption(record);
  return `<div class="card-expression-row">
    ${expressionPanel(value, 'card:' + idx, expression, item.expressionFollowStrength)}
    ${caption ? `<small class="muted expression-result" title="${esc(record.expression?.tags?.join(', ') || '')}">${esc(caption)}</small>` : ''}
  </div>`;
}
function syncExpressionControls(bucket) {
  const mode = expressionChoice(bucket?.expressionMode ?? 'scene');
  const select = $('#seq-expression');
  if (!select.options.length) select.replaceChildren(...EXPRESSION_MODES.map(([id, label]) => new Option(label, id)));
  select.value = mode;
  $('#seq-expression-strength').value = expressionOption(mode, bucket?.expressionStrength)?.strength || 'subtle';
  $('#seq-expression-strength-wrap').hidden = !EXPRESSION_POOL[mode]?.levels.strong;
  const random = $('#seq-expression-random');
  random.checked = snapshotExpressionDefaults(bucket).expressionRandom;
  random.disabled = mode !== 'keep' && mode !== 'scene';
}
const EXPRESSION_TAG = /^(?:expressionless|neutral expression|blank expression|serious expression|surprised(?: expression)?|angry(?: expression)?|sad(?: expression)?|happy(?: expression)?|smil(?:e|ing)|light smile|faint smile|subtle smile|gentle smile|wide smile|grin(?:ning)?|frown(?:ing)?|scowl(?:ing)?|pout(?:ing)?|laughing|open[- ]mouth laugh|gasping|crying|teary eyes|(?:slightly )?parted lips|pressed lips|clenched teeth|(?:slightly |deeply )?furrowed brow(?:s)?|(?:slightly )?raised eyebrows|wide eyes|raised cheeks|slightly raised mouth corners|half[- ]lidded eyes)$/i;
function isExpressionTag(tag) {
  return EXPRESSION_TAG.test(tag.trim()
    .replace(/^\(\s*(.*?)\s*:\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)\s*\)$/, '$1')
    .replaceAll('_', ' '));
}
function faceLockedByPose(item) {
  if (item?.suppressRandomExpression === true) return true;
  const preset = item?.presetPoseLora;
  const bound = ['ready','loaded'].includes(item?.presetPoseLoraStatus) && preset?.file ? preset : item?.poseLora;
  return !!bound?.file && bound.on !== false && Number.isFinite(Number(bound.strength)) && Number(bound.strength) !== 0 &&
    !/slider|amplitude|magnitude|幅度|滑块/i.test([bound.file,bound.label].join(' '));
}
const autoFaceTerms = new Set(EXPRESSION_OPTIONS.flatMap(option=>option.tags.map(t=>t.toLowerCase())));
function faceAlreadySet(text, parts = []) {
  const s = [text,...parts].filter(Boolean).join('。');
  return parts.some(t=>isExpressionTag(t) || autoFaceTerms.has(t.toLowerCase().replaceAll('_',' '))) ||
    hasExplicitExpression(s) ||
    /\b(?:open mouth|eyes (?:open|closed)|open eyes|half[- ]closed eyes|smiles?|smiling|frowns?|blushing|blush(?:es)?|pout(?:s|ing)?|closed lips|looks? (?:at|away|up|down))\b|眼神|睁着眼|闭着眼|咬唇|脸红|嘴角上扬/u.test(s.toLowerCase());
}
function duoExpressionActors(item) {
  const duo = item?.parallelDuoCast;
  return Array.isArray(duo) && duo.length === 2 && duo[0]?.slot === 'A' && duo[1]?.slot === 'B' ? duo : null;
}
function duoPositionLabel(actor,i) {
  const subject = ['man', 'woman'].includes(actor.subject) ? actor.subject : 'girl';
  return subject + ' ' + actor.slot + ' on the ' + (i ? 'right' : 'left');
}
function duoActionLines(text) {
  const out={A:[],B:[],unassigned:[]};
  for (const part of String(text||'').split(/[;；。\n]|[,，](?=\s*[AB](?:[:：]|\s))/u).map(t=>t.trim()).filter(Boolean)) {
    const match=part.match(/^(?:(?:girl|woman|man)\s+)?([AB])(?:\s+on the (?:left|right))?(?:\s*[:：]\s*|\s+)(.+)$/iu);
    if (match) out[match[1].toUpperCase()].push(match[2]);
    else out.unassigned.push(part);
  }
  return out;
}
function applyDuoFollowExpression(raw,item,bucket,hint) {
  const actors=duoExpressionActors(item);
  if (!actors) return {text:raw,skipped:true};
  const globalTags=sequenceTagParts([item.dialogueCardId?'':bucket?.shared,...(item.tags||[])].filter(Boolean).join(', '));
  const authored=duoActionLines(hint);
  if (faceAlreadySet(authored.unassigned.join('。'),globalTags)) return {text:raw};
  const evidence=[duoActionLines(item.note),duoActionLines(item.diff),duoActionLines(item.summary)];
  const structured=item.parallelDuoInteraction;
  const byActor=[];
  let text=raw;
  for(const [i,actor] of actors.entries()){
    const slot=actor.slot, other=i?'A':'B';
    const phrases=[...authored[slot],...(structured ?
      [structured['zh'+slot],structured['en'+slot]] : evidence.flatMap(x=>x[slot]))].filter(Boolean);
    if (!phrases.length || faceAlreadySet(phrases.join('。'),actor.traits || [])) continue;
    // A reaction cue on the far side of a reference to the other actor is not proof of this actor's expression.
    const otherSlot=new RegExp('\\b'+other+'\\b','u');
    const boundary=/\b(?:watch(?:es|ing)?|while|when|as|who)\b|看着|旁边的人|对方(?:正|在)/iu;
    const own=phrases.map(phrase=>phrase.split(otherSlot,1)[0].split(boundary,1)[0]).join('。');
    const option=applyFollowExpressionLevel(inferExpression(own),item.expressionFollowStrength);
    if (!option) continue;
    const anchor=duoPositionLabel(actor,i);
    const at=text.lastIndexOf(anchor);
    if (at<0) continue;
    const end=at+anchor.length;
    text=text.slice(0,end)+' (facial expression: '+option.tags.join(' and ')+')'+text.slice(end);
    byActor.push({slot, label:option.label, tags:option.tags});
  }
  if (!byActor.length) return {text:raw};
  return {text, followed:true, tags:byActor.map(x=>x.slot+': '+x.tags.join(' / ')),
    label:'跟随画面 · '+byActor.map(x=>x.slot+'：'+x.label).join('；')};
}
function applySequenceExpression(raw, item, bucket) {
  const { mode, strength } = cardExpressionSetting(item);
  if (!raw || mode === 'keep') return { text: raw };
  const parts = sequenceTagParts(raw);
  const prose = item?.format === 'krea2' || bucket?.target === 'krea2';
  const fromPool = item?.expressionFromPool === true;
  const automatic = mode === 'scene' || fromPool;
  if (automatic && (faceLockedByPose(item) || item.strictPresetLocks?.expression)) return {text:raw};
  const hint = item.director?.hint || item.idea || item.expressionIdea || '';
  const source = [hint, item.beat, item.name, item.summary, item.diff, sequencePromptNote(item, item.dialogueCardId ? '' : bucket?.shared)].filter(Boolean).join('。');
  const evidence = [source, ...parts].join('。');
  const count = expressionSubjectCount(parts, item);
  if (count >= 2 || duoExpressionActors(item)) {
    return mode === 'scene' ? applyDuoFollowExpression(raw,item,bucket,hint) : { text: raw, skipped: true };
  }
  if (automatic) {
    if (faceAlreadySet(source,parts)) return { text: raw };
    if (count !== 1) return { text: raw };
  }
  const suggestion = mode === 'scene' ? validateExpressionSuggestion(item.director?.expressionSuggestion, hint, item.charIds || []) : null;
  const proposed = suggestion && count === 1 ? expressionOption(suggestion.id, suggestion.strength) : null;
  const option = mode === 'scene' ? applyFollowExpressionLevel(proposed || inferExpression(evidence), item.expressionFollowStrength) : expressionOption(mode, strength);
  if (!option) return { text: raw };
  // Leave explicit mouth, eye and gaze instructions in place.
  const faceSource = hint + ' ' + raw;
  const mouth = /张嘴|闭嘴|嘴唇紧闭|\b(?:open mouth|closed mouth|mouth (?:open|closed))\b/iu.test(faceSource);
  const eyes = /闭眼|睁眼|眯眼|视线|目光|\b(?:closed eyes|eyes closed|looking (?:at|away|up|down)|gaze)\b/iu.test(faceSource);
  if (automatic && (mouth || eyes || (fromPool && /\b(smile|frown|laugh|crying|expressionless)\b|微笑|皱眉|哭泣|面无表情/iu.test(source)))) return { text: raw };
  const tags = option.tags.filter(t => !(mouth && /mouth|lips|teeth|laugh|smile/i.test(t)) &&
    !(eyes && /eyes|eyelids|brows|gaze/i.test(t)));
  if (!tags.length) return { text: raw };
  const text = prose ? raw + '\n\n' + 'Facial expression only: ' + tags.join(', ') + '.'
    : sequenceUniqueTags([...parts.filter(t => automatic || !isExpressionTag(t)), ...tags]).join(', ');
  return { text, tags, followed:mode === 'scene', singleLevel: !EXPRESSION_POOL[option.mode].levels.strong, label: (mode === 'scene' ? '跟随画面 · ' : fromPool ? '随机 · ' : '') + option.label };
}
function cameraPromptOptions(item, expression, bucket) {
  if (!item.closeFocus || item.closeFocus.framing === 'close') return item;
  const manual = expression.tags?.length && !item.expressionFromPool && !['keep', 'scene'].includes(cardExpressionSetting(item).mode);
  const cast = item.director ? item : bucket;
  const identityTerms = (cast?.charIds || []).flatMap(id => {
    const actor = state.charById.get(id);
    return actor ? [getActiveOutfit(actor, cast)?.outfit?.trigger, actor.tag].filter(Boolean) : [];
  });
  const presetClothes = item.strictPresetLocks?.clothing || item.assignedPresetScope === 'clothing' || item.assignedPresetEntries?.some(p => p.scope === 'clothing');
  return { ...item, closeFocus: { ...item.closeFocus, identityTerms, outfitTerms: presetClothes ? [] : sequenceTagParts(bucket?.shared), ...(manual && item.closeFocus.group === 'eyes' ? { keepEyeExpression: true } : {}) } };
}
function effectiveSeqPrompt(item, bucket, idx) {
  const expression = applySequenceExpression(sequenceDraftFramedPrompt(item, bucket, idx), item, bucket);
  return sequenceCameraPrompt(expression.text, cameraPromptOptions(item, expression, bucket));
}

function parallelDuoPrompt(base, duo) {
  const identity = t => String(t || "").trim().replace(/\\([()])/g, "$1").toLowerCase();
  const triggers = new Set(duo.map(c => identity(c.trigger)).filter(Boolean));
  const remainder = sequenceTagParts(base).filter(t => !triggers.has(identity(t))).join(", ");
  const seen = new Set();
  const actors = duo.map((actor, i) => {
    const token = identity(actor.trigger);
    const trigger = token && !seen.has(token) ? actor.trigger : "";
    if (token) seen.add(token);
    const position = duoPositionLabel(actor,i);
    return [trigger, position + (actor.traits?.length ? " with " + actor.traits.join(" and ") : "")].filter(Boolean).join(", ");
  });
  return [remainder, ...actors].filter(Boolean).join(", ");
}
function sequenceDraftFramedPrompt(item, bucket, idx) {
  if (item.director) {
    const manual = localCardTags(item.director);
    const local = [...manual, ...sequenceTagParts(stepCombinedPrompt(item, ''))];
    const axis = tag => directorAxis(tag, state.library.categories);
    const selectedFrame = manual.find(tag => axis(tag) === 'frame');
    const selectedAngle = manual.find(tag => axis(tag) === 'angle');
    const viewItem = manual.length ? {
      ...item, director: {
        ...item.director,
        frame: item.director.frame || selectedFrame, angle: item.director.angle || selectedAngle,
        poseLocked: item.director.poseLocked || manual.some(tag => axis(tag) === 'pose'),
        clothesLocked: item.director.clothesLocked || manual.some(tag => axis(tag) === 'clothing'),
      }
    } : item;
    const terms = mergeDirectorTerms(local, item.dialogueCardId ? [] : directorPrefix(bucket).terms, viewItem, state.library.categories);
    return withGellyBodyTags(terms.join(', '), kumiCardBodyColor(bucket, item));
  }
  const base = baseEffectiveSeqPrompt(item, bucket, idx);
  const duo = item.parallelDuoCast;
  const draft = Array.isArray(duo) && duo.length === 2 ? parallelDuoPrompt(base, duo) : base;
  return pinStoryDraftAngle(draft, item?.storyDraftAngle, item?.format === 'krea2' || bucket?.target === 'krea2');
}
function baseEffectiveSeqPrompt(item, bucket, idx) {
  const color = kumiCardBodyColor(bucket, item);
  if (item?.scopedPresetPoseLocked) return withGellyBodyTags(stepCombinedPrompt({ ...item, note: '' }, bucket.shared), color);
  if (item?.strictPresetAngles) return withGellyBodyTags(stepCombinedPrompt({ ...item, note: '' }, bucket.shared), color);
  if (item?.presetPoseLocked) {
    // Also correct cards saved before this preset started pinning rear view.
    const raw = stepCombinedPrompt({ ...item, note: '' }, bucket.shared);
    const cameraAngle = /^(?:from (?:front|side|above|below|behind)|(?:very )?(?:high|low|dutch) angle|(?:overhead|bird'?s[ -]eye|worm'?s[ -]eye|top[ -]down|bottom[ -]up)(?: (?:view|shot))?|three[ -]quarter view|eye level|front view|side view|back view|rear view|profile)$/i;
    const kept = raw.split(/[,\uff0c\n]/).map(x => x.trim()).filter(t =>
      t && !cameraAngle.test(t.replace(/^\(\s*(.+?):\s*[\d.]+\s*\)$/, '$1')));
    return withGellyBodyTags([...kept, 'from behind'].join(', '), color);
  }
  if (!isKumiPose(item?.poseLora?.file)) return withGellyBodyTags(stepCombinedPrompt(item, bucket.shared), color);
  const characters = (bucket.charIds || []).map(id => state.charById.get(id)).filter(Boolean);
  const subject = characters.find(c => c.id === item.kumiSubjectId) ||
    characters[bucket === state.workspace?.para && characters.length ? idx % characters.length : 0];
  const identities = subject?.tag ? [subject.tag] : [];
  const context = [bucket.shared, ...(item.tags || [])].filter(Boolean).join(', ');
  const core = simplifyKumiPrompt(context, kumiExplicitCardFraming(bucket, idx), identities, subject?.auto || '');
  const strategy = getSeqClothStrategy(bucket);
  const sameStrategy = !item.kumiOutfitStrategy || item.kumiOutfitStrategy === strategy;
  const savedOutfit = strategy === 'keep' && subject ? getActiveOutfit(subject, bucket)?.outfit?.tags : '';
  const garments = strategy === 'nude' ? [] : kumiGarmentTags(sameStrategy ? item.tags || [] : []);
  if (!garments.length && strategy === 'keep') garments.push(...kumiGarmentTags(savedOutfit));
  /* 无着装档必须真的无着装：strategy==='nude' 时不再补任何兜底衣物，
     否则选了无着装反而被硬塞 fully clothed / casual clothes（2026-12-11 修） */
  /* nude 档：白名单已经把裸体描述洗掉了，这里补回来；未成年标记的角色不补。 */
  const nudeBlock = strategy === 'nude' && !kumiSubjectIsMinor(subject) ? [...KUMI_NUDE_TAGS] : [];
  const covered = strategy === 'nude' ? [] : [...garments, 'fully clothed'];
  return withGellyBodyTags([core, ...nudeBlock, ...covered].join(', '), color);
}

function renderThumbArea(item, idx) {
  if (!item.imgUrl) return '';
  const visible = item.imgVisible === true;
  const saved = isImageSaved(item.imgUrl);
  const titlePrefix = item.beat || item.name || `第 ${idx + 1} 步`;
  const records = baseImageHistory(item);
  const frameSize = baseHistoryFrameSize(item, records);
  const selected = Math.max(0, Math.min(records.length - 1, baseImageSelection.get(item) ?? records.length - 1));
  const shown = records[selected];
  const seedLabel = shown?.seed == null ? '种子未知' : `种子 ${shown.seed}`;
  const prior = selected > 0;
  const next = selected < records.length - 1;
  const historyArrows = records.length > 1;
  const navArrow = (dir, disabled, label, glyph) => `<button type="button" class="base-history-arrow" data-history-step="${dir}" data-idx="${idx}" aria-label="${label}" ${disabled ? 'disabled' : ''}>${glyph}</button>`;
  const original = shown ? `<div class="base-history-strip">
      ${historyArrows ? navArrow(-1, !prior, '\u4e0a\u4e00\u5f20\u57fa\u7840\u56fe', '\u2039') : ''}
      <div class="thumb-item base-history-frame" style="--base-history-width:${frameSize.width}px;--base-history-height:${frameSize.height}px" data-zoom-url="${esc(shown.url)}" data-zoom-title="${esc(titlePrefix)} · 基础图 ${selected + 1}/${records.length}" data-zoom-mode="orig" data-history-index="${selected}" data-idx="${idx}">
      <img src="${esc(shown.url)}" alt="基础图 ${selected + 1}/${records.length}" loading="lazy" decoding="async">
      <span class="base-history-missing" hidden>这张旧图的引用已失效，可继续切换其他图</span>
    </div>
      ${historyArrows ? navArrow(1, !next, '\u4e0b\u4e00\u5f20\u57fa\u7840\u56fe', '\u203a') : ''}
    </div>` : '';
  const up = selected === records.length - 1 ? item.up || {} : {};
  const upHtml = Object.entries({ firstpass: '一采原图', clean: '清晰图', '2k': '2K', '4k': '4K', '4ks': '4K精' }).filter(([key]) => up[key]).map(([key, label]) =>
    `<div class="thumb-item" data-zoom-url="${esc(up[key])}" data-zoom-title="${esc(titlePrefix)} · ${label}" data-zoom-mode="${key}" data-idx="${idx}"><img src="${esc(up[key])}" alt="${label}放大预览" loading="lazy" decoding="async"><span class="thumb-tag">${label}</span></div>`).join('');
  return `<div class="step-thumb-wrap">
    <div class="thumb-controls">
      <button type="button" class="mini" data-act="toggle-img" data-idx="${idx}">${visible ? '🙈 隐藏' : '🖼 预览'}</button>
      <button type="button" class="mini star-btn${saved ? ' on' : ''}" data-act="fav-img" data-idx="${idx}">${saved ? '★ 已收藏' : '☆ 收藏图片'}</button>
    </div>
    ${visible ? `<div class="thumb-grid">${original}${upHtml}</div><small class="base-history-label">基础图 ${selected + 1} / ${records.length} · ${seedLabel}${selected < records.length - 1 ? ' · 超分和卡片收藏仍针对最新图' : ''}</small>` : ''}
  </div>`;
}

function renderCardLoraChip(item, bucket) {
  const presetBinding = item?.presetPoseLora;
  const presetName = presetBinding?.file ? String(presetBinding.label || bareLoraName(presetBinding.file)).split(/\s+·\s+/)[0] : '';
  const presetStatus = item?.presetPoseLoraStatus;
  const presetChip = presetName ? `<span class="tag-chip delta card-lora-chip" title="${esc(item?.presetPoseLoraMessage || (presetStatus === 'loaded' ? '预设姿势 LoRA 已提交到工作流' : ['pending', 'ready'].includes(presetStatus) ? '出图前将核对文件和工作流' : '未加载 LoRA，只使用动作提示词'))}">${presetStatus === 'loaded' ? 'LoRA · ' : ['pending', 'ready'].includes(presetStatus) ? '待核对 LoRA · ' : 'LoRA 未加载 · '}${esc(presetName)}</span>` : '';
  const binding = item?.poseLora;
  const file = String(binding?.file || '').trim();
  const shortLabel = String(binding?.label || '').trim().split(/\s+·\s+/)[0];
  const name = file && (shortLabel || bareLoraName(file));
  const color = bucket ? kumiCardBodyColor(bucket, item) : '';
  const poseChip = name ? `<span class="tag-chip delta card-lora-chip" title="本卡绑定的 LoRA：${esc(file)}">${binding?.random === true ? '随机 LoRA' : 'LoRA'} · ${esc(name)}</span>` : '';
  const materialChip = color ? `<span class="tag-chip delta card-lora-chip" title="凝胶身体的颜色随本批角色保持">LoRA · 半透明凝胶身体 · ${esc(GELLY_COLORS[color])}色</span>` : '';
  return presetChip + (presetBinding ? '' : poseChip) + materialChip;
}

const cardRenderControllers = new WeakMap();
const cancellingCardJobs = new WeakSet();
const cancelledCardQueue = Symbol('cancelledCardQueue');

function renderCardQueueCancel(item, idx) {
  const job = item.pendingJob;
  if (job?.mode !== 'render' || !job.queued || !job.promptId) return '';
  return `<button type="button" class="card-queue-cancel" data-act="cancel-queued-render" data-idx="${idx}" aria-label="\u53d6\u6d88\u672c\u5f20\u56fe\u6392\u961f" title="\u53d6\u6d88\u672c\u5f20\u56fe\u6392\u961f"${cancellingCardJobs.has(job) ? ' disabled' : ''}>\u00d7</button>`;
}

async function cancelCardQueuedRender(item) {
  const job = item?.pendingJob;
  if (job?.mode !== 'render' || !job.queued || !job.promptId || cancellingCardJobs.has(job)) return;
  cancellingCardJobs.add(job);
  renderSeqCards();
  try {
    const result = await cancelQueuedComfyPrompt(job.promptId);
    if (item.pendingJob !== job) return;
    if (result === 'cancelled') {
      cardRenderControllers.get(item)?.abort(cancelledCardQueue);
      item.pendingJob = null;
      if (item.presetPoseLoraStatus === 'loaded') item.presetPoseLoraStatus = 'ready';
      item.statusTone = 'queued';
      item.statusText = '\u5df2\u53d6\u6d88\u6392\u961f';
      scheduleWorkspaceSave();
    } else if (result === 'running') {
      applyComfyQueueStatus(item, { state: 'running' }, '\u6b63\u5728\u751f\u6210\u56fe\u7247\u2026', '\u6b63\u5728\u6392\u961f\u51fa\u56fe');
      toast('\u8fd9\u5f20\u5df2\u5f00\u59cb\u51fa\u56fe\uff0c\u672a\u4e2d\u65ad');
    } else if (result === 'queued') {
      toast('\u672a\u53d6\u6d88\uff0c\u8fd9\u5f20\u4ecd\u5728\u6392\u961f', true);
    } else {
      toast('\u8fd9\u5f20\u5df2\u4e0d\u5728\u6392\u961f\u4e2d\uff0c\u6b63\u5728\u6838\u5bf9\u7ed3\u679c');
    }
  } catch {
    if (item.pendingJob === job) toast('\u672a\u80fd\u786e\u8ba4\u53d6\u6d88\uff0c\u8bf7\u7a0d\u540e\u518d\u8bd5', true);
  } finally {
    cancellingCardJobs.delete(job);
    if (currentSeqBucket()?.items?.includes(item)) renderSeqCards();
  }
}


const STORY_DRAFT_ANGLES = Object.freeze({
  '': '沿用整组', 'from front': '正面', 'from side': '侧面', 'from below': '仰拍',
  'from above': '俯拍', 'from behind': '背面', 'from directly above': '正上方俯视',
});
function storyDraftRows(bucket) {
  if (!Array.isArray(bucket.storyDrafts)) bucket.storyDrafts = [];
  return bucket.storyDrafts;
}
function makeStoryDraft(at, fromCount = false) {
  return { id: crypto.randomUUID(), at, fromCount, hint: '', angle: '' };
}
function draftGapIndex(draft, items) {
  return Math.max(0, Math.min(items.length, Number(draft.at) || 0));
}
function setStoryDraftCount(bucket, count) {
  const items = bucket.items || [];
  const rows = storyDraftRows(bucket);
  const manual = rows.filter(d => !d.fromCount).length;
  const target = Math.max(0, count - items.length - manual);
  const bulk = rows.filter(d => d.fromCount);
  while (bulk.length < target) {
    const d = makeStoryDraft(items.length, true);
    bulk.push(d); rows.push(d);
  }
  bulk.forEach((d, i) => { d.hidden = i >= target; });
}
function pinStoryDraftAngle(text, angle, prose) {
  if (!angle || !Object.hasOwn(STORY_DRAFT_ANGLES, angle) || !text) return text;
  const angleTags = /^(?:from (?:directly )?(?:front|side|below|above|behind)|(?:very )?(?:high|low|dutch) angle|(?:overhead|bird'?s[ -]eye|worm'?s[ -]eye|top[ -]down|bottom[ -]up)(?: (?:view|shot))?|three[ -]quarter view|eye level|front view|side view|back view|rear view|profile)$/i;
  if (prose) return 'Camera angle: ' + angle + '.\n\n' + text;
  return [...sequenceTagParts(text).filter(t => !angleTags.test(t.replace(/^\(\s*(.+?):\s*[\d.]+\s*\)$/, '$1'))), angle].join(', ');
}
function isDirector(b) {
  return state.page === 'story' && Boolean(b);
}
function shotNumberAt(b, gap, draft = null) {
  if (!isDirector(b)) return gap + 1;
  const rows = storyDraftRows(b).filter(d => !d.hidden);
  const draftIndex = draft ? rows.indexOf(draft) : rows.length;
  return gap + 1 + rows.filter((d, i) => {
    const at = draftGapIndex(d, b.items);
    return at < gap || (at === gap && i < draftIndex);
  }).length;
}
function moveAcrossDraft(b, idx, direction) {
  const up = direction === 'up';
  const rows = storyDraftRows(b);
  const adjacent = rows.filter(d => !d.hidden && draftGapIndex(d, b.items) === (up ? idx : idx + 1));
  const draft = up ? adjacent.at(-1) : adjacent[0];
  if (!draft) return false;
  draft.at = up ? idx + 1 : idx;
  rows.sort((a, z) => a.at - z.at);
  return true;
}
function directorPrefix(b) {
  const config = b.directorShared || {};
  const { presets, errors } = projectSelectedPresets(config.presetIds, config.presetScopes, state.presetById, state.library.categories);
  for (const id of config.presetIds || []) if (!state.presetById.has(id)) errors.push('共享预设已失效，请移除');
  const tags = uniqueDirectorTags([...sequenceTagParts(b.shared), ...(config.tags || [])]);
  return { presets, errors, tags, terms: sharedTerms(presets, tags, state.library.categories) };
}

function renderDirectorPrefix(b) {
  const on = isDirector(b);
  $('#seq-shared-card').classList.toggle('director-shared', on);
  $('#director-shared-preset').hidden = $('#director-shared-tag').hidden = !on;
  $('#seq-shared-help').textContent = on ? '本镜明确内容优先' : (b.items?.some(x => x.closeFocus && x.closeFocus.framing !== 'close') ? '共享前缀按镜头取用，极特写只保留相关特征' : '每张都带上：画风锚 + 角色外观');
  const box = $('#director-shared-chips');
  box.hidden = true;
  if (!on) return;
  const config = b.directorShared || {};
  const chip = (attr, value, label) => '<span class="chip">' + esc(label) + '<button type="button" ' + attr + '="' + esc(value) + '" aria-label="移除' + esc(label) + '">×</button></span>';
  const list = (config.presetIds || []).map(id => {
    const name = state.presetById.get(id)?.name || '失效预设';
    return chip('data-shared-preset-remove', id, [name, PRESET_SCOPE_LABEL[config.presetScopes?.[id]]].filter(Boolean).join(' · '));
  });
  for (const t of config.tags || []) list.push(chip('data-shared-tag-remove', t, [state.zhMap.get(norm(t)), t].filter(Boolean).join(' · ')));
  for (const msg of directorPrefix(b).errors) list.push('<span class="failed">' + esc(msg) + '</span>');
  const html = list.join('');
  if (box.innerHTML !== html) box.innerHTML = html;
  box.hidden = !list.length;
}

function tagQueryKey(text) {
  return String(text ?? '').normalize('NFKC').trim().toLowerCase()
    .replace(/[_‐‑‒–—-]+/g, ' ').replace(/\s+/g, ' ');
}

function searchLibraryTags(categories, query, { category = '', group = null } = {}) {
  const q = tagQueryKey(query), bits = q ? q.split(' ') : [];
  const selected = category || '';
  const matches = new Map();
  for (const cat of categories || []) {
    if ((selected && cat.id !== selected) || (group && !group.includes(cat.id))) continue;
    for (const it of cat.items || []) {
      const en = tagQueryKey(it.en), zh = tagQueryKey(it.zh);
      if (!en) continue;
      let rank = 0;
      if (q) {
        const both = en + ' ' + zh;
        if (!bits.every(bit => both.includes(bit))) continue;
        rank = (en === q || zh === q) ? 0
          : (en.startsWith(q) || zh.startsWith(q)) ? 1
            : (en.includes(q) || zh.includes(q)) ? 2 : 3;
      }
      const prev = matches.get(en);
      if (!prev || rank < prev.rank || (rank === prev.rank && !prev.item.zh && it.zh)) matches.set(en, { rank, item: it });
    }
  }
  return [...matches.values()].sort((a, b) => a.rank - b.rank).map(v => v.item);
}

function renderDirectorTagPicker(config, q) {
  const ctx = state.pickerContext;
  const cats = state.library.categories || [];
  const searching = Boolean(tagQueryKey(q));
  const groups = TAG_GROUPS.filter(g => !g.cats || cats.some(c => g.cats.includes(c.id)));
  const groupId = searching && !ctx.tagGroupPicked ? 'all' : ctx.tagGroup;
  const group = groups.find(g => g.id === groupId) || groups[0];
  const available = cats.filter(c => !group.cats || group.cats.includes(c.id));
  const category = searching && !ctx.tagCategoryPicked ? '' : (available.some(c => c.id === ctx.tagCategory) ? ctx.tagCategory : '');
  const pill = (key, id, label, on) => '<button type="button" data-' + key + '="' + esc(id) + '" aria-pressed="' + on + '">' + label + '</button>';
  const groupHTML = groups.map(g => pill('director-tag-group', g.id, esc(g.name), group.id === g.id)).join('');
  // Under All, surface only categories without a parent so none become unreachable.
  const show = group.cats ? available : cats.filter(c => !groups.some(g => g.cats?.includes(c.id)));
  const categoryHTML = show.length ? [pill('director-tag-sub', '', '全部子类', !category), ...show.map(c => pill('director-tag-sub', c.id, esc(c.name) + ' <span class="num">' + (c.items?.length || 0) + '</span>', category === c.id))].join('') : '';
  for (const [id, markup] of [['#director-tag-groups', groupHTML], ['#director-tag-categories', categoryHTML]]) {
    const node = $(id);
    if (node.dataset.markup !== markup) {
      const focused = node.contains(document.activeElement) ? document.activeElement.dataset : null;
      node.innerHTML = markup;
      node.dataset.markup = markup;
      if (focused) [...node.children].find(el => Object.keys(focused).every(key => el.dataset[key] === focused[key]))?.focus({ preventScroll: true });
    }
  }
  const keys = new Set((config.tags || []).map(strictKey));
  const matches = searchLibraryTags(available, q, { category });
  const limit = state.pickerContext.limit || 180;
  $('#picker-stat').textContent = '已选 ' + keys.size + ' 个 · 匹配 ' + matches.length + ' 个';
  $('#picker-list').innerHTML = (matches.length ? matches.slice(0, limit).map(it => {
    const on = keys.has(strictKey(it.en));
    const label = it.zh && it.zh !== it.en ? it.zh : '';
    const full = label ? label + ' / ' + it.en : it.en;
    return '<button type="button" class="tag-btn' + (on ? ' on' : '') + '" data-shared-pick="' + esc(it.en) + '" aria-pressed="' + on + '" title="' + esc(full) + '" aria-label="' + esc(full) + '"><span class="director-tag-label">' + esc(label || it.en) + '</span>' + (label ? '<small>' + esc(it.en) + '</small>' : '') + '</button>';
  }).join('') : '<p class="muted small">没有匹配的标签</p>') +
    (matches.length > limit ? '<button type="button" class="mini" data-shared-more>加载更多（' + (matches.length - limit) + '）</button>' : '');
}

function directorInputs(b, draft, gap, hint) {
  const prefix = directorPrefix(b);
  if (prefix.errors.length) throw new Error(prefix.errors.join('；'));
  const presets = directorPresets(b, draft, gap);
  const usable = [...presets, ...prefix.presets].some(p => strictSplit(p.tags).some(t => !strictCastTag(t)));
  const cardTags = localCardTags(draft);
  return { presets, sharedPresets: prefix.presets, sharedTags: prefix.tags, cardTags, ready: !!hint || usable || cardTags.length > 0 };
}
function refreshDirectorDraftStatus(b) {
  const drafts = new Map(storyDraftRows(b).map(d => [d.id, d]));
  $$('#seq-cards [data-story-draft]').forEach(card => {
    const draft = drafts.get(card.dataset.storyDraft);
    const badge = card.querySelector('[data-draft-status]');
    if (draft && badge) badge.textContent = draft.error || directorDraftStatus(b, draft);
  });
}
function directorDraftStatus(b, draft) {
  try {
    return directorInputs(b, draft, draftGapIndex(draft, b.items), draft.hint?.trim()).ready ? '' : '待填写';
  } catch (err) { return err.message; }
}

function directorPresets(b, draft, gap) {
  const card = shotNumberAt(b, gap, draft);
  const mode = getSeqPresetApplyMode(b);
  let group;
  if (mode === 'by-group') {
    const groupRow = selectedPresetGroups(b)[card] || [];
    group = groupRow.flatMap(({ id, scope }) => selectedPresetsOrThrow({ presetIds: [id], presetScopes: { [id]: scope } }));
  } else if (mode === 'per-card') {
    group = selectedPresetsOrThrow({ ...b, presetIds: (b.presetIds || []).slice(card - 1, card) });
  } else {
    group = selectedPresetsOrThrow(b);
  }
  return [...group, ...selectedPresetsOrThrow(draft || {})];
}
function localCardTags(config) {
  return Array.isArray(config?.cardTags) ? config.cardTags : [];
}
function localCardTagButton(attributes, config) {
  const n = localCardTags(config).length;
  return '<button type="button" class="mini" ' + attributes + '>＋ 本卡标签' + (n ? ' · ' + n : '') + '</button>';
}
function renderStoryDraftCard(d, n) {
  const bucket = currentSeqBucket();
  const directing = isDirector(bucket);
  const focus = directing ? cardFocusPayload(d, bucket.rating).closeFocus : null;
  const renderOptions = (entries, value) => entries.map(([id, name]) => '<option value="' + esc(id) + '"' + (id === value ? ' selected' : '') + '>' + esc(name) + '</option>').join('');
  const options = (sel, value) => '<option value="">未指定</option>' +
    Array.from($(sel).options).filter(o => o.value && !['auto', 'off', 'xcu', 'custom'].includes(o.value))
      .map(o => '<option value="' + o.value + '"' + (value === o.value ? ' selected' : '') + '>' + o.text + '</option>').join('');
  const chips = (d.presetIds || []).map(id => {
    const label = [state.presetById.get(id)?.name || '已失效', PRESET_SCOPE_LABEL[d.presetScopes?.[id]]].filter(Boolean).join(' · ');
    return '<span class="chip">' + esc(label) + '<button type="button" data-draft-remove-preset="' + esc(id) + '" aria-label="移除' + esc(label) + '">×</button></span>';
  }).join('');
  const cast = (d.charIds || []).map(id => {
    const name = state.charById.get(id)?.name || '已失效';
    return '<span class="chip">' + esc(name) + '<button type="button" data-draft-remove-cast="' + esc(id) + '" aria-label="移除' + esc(name) + '" title="仅从本镜移除">×</button></span>';
  });
  const status = d.error || (directing ? directorDraftStatus(currentSeqBucket(), d) : '');
  const badge = directing ? '<span data-draft-status class="' + (d.error ? 'failed' : '') + '">' + esc(status) + '</span>' : '';
  const fieldCtrl = (label, body) => '<div class="draft-ctrl"><span class="manual-ctrl-label">' + esc(label) + '</span>' + body + '</div>';
  return '<article class="gap-draft-card story-empty-card' + (directing ? ' director-draft' : '') + '" data-story-draft="' + esc(d.id) + '">'
    + '<div class="gap-draft-head"><strong>草稿镜头 ' + n + '</strong>' + badge + '<button type="button" class="mini" data-story-draft-delete title="移除草稿" aria-label="移除草稿">×</button></div>'
    + '<div class="gap-draft-bar story-draft-fields"><input data-story-draft-hint type="text" aria-label="这一镜的内容" placeholder="这一镜发生什么？" value="' + esc(d.hint || '') + '">'
    + (directing ?
      fieldCtrl('景别', '<select data-story-draft-frame>' + renderOptions([['', '未指定'], ...sceneCardFrameOptions(o => !['custom', 'off'].includes(o.value))], d.frame || '') + '</select>') +
      fieldCtrl('角度', '<select data-story-draft-angle>' + options('#seq-shot-angle', d.angle) + '</select>') +
      (focus ? fieldCtrl('特写对象', (focus.mode === 'custom'
        ? '<div class="manual-custom-pill"><input type="text" maxlength="96" aria-label="自定义特写对象" placeholder="自定义对象" data-story-draft-focus-text value="' + esc(focus.text) + '"><select aria-label="特写对象" data-story-draft-focus>' + renderOptions(cardFocusOptions(d.frame, bucket.rating), focus.mode) + '</select></div>'
        : '<select aria-label="特写对象" data-story-draft-focus>' + renderOptions(cardFocusOptions(d.frame, bucket.rating), focus.mode) + '</select>')) : '') +
      '</div><div class="gap-draft-bar"><button type="button" class="mini" data-draft-cast>＋ 出场人物</button>' +
      (cast.length ? cast.join('') + '<button type="button" class="mini" data-draft-cast-clear>恢复继承</button>' : '<small class="muted">继承整组</small>') +
      '<button type="button" class="mini" data-story-draft-preset>＋ 单镜预设</button>' + chips
      : fieldCtrl('机位', '<select data-story-draft-angle aria-label="这一镜的机位">' + Object.entries(STORY_DRAFT_ANGLES).map(([key, label]) => '<option value="' + key + '"' + (key === d.angle ? ' selected' : '') + '>' + label + '</option>').join('') + '</select>'))
  + (directing ? localCardTagButton('data-draft-card-tags', d) + expressionPanel(directorExpression(currentSeqBucket(), d), 'draft:' + d.id, {}, d.expressionFollowStrength) : '')
    + '<button type="button" class="mini" data-story-draft-preview>生成这镜的提示词</button></div></article>';
}

let expandedSequencePrompts = new WeakSet();
const tagFoldMetrics = new WeakMap();
let linkedTagRows = undefined;
let tagFoldDrag = null;
const suppressTagFoldClick = new WeakSet();
const observedTagFlows = new Set();
let tagFoldFrame = 0;
const tagFoldObserver = new ResizeObserver(entries => {
  for (const entry of entries) measureTagFold(entry.target);
});
function renderTagFold(item, tags) {
  if (!tags) return '';
  const expanded = expandedSequencePrompts.has(item);
  return '<div class="seq-tag-fold" data-tag-fold data-expanded="' + expanded + '"><div class="seq-tag-window"><div class="tag-flow">' + tags + '</div></div>'
    + '<button type="button" class="mini seq-prompt-toggle" aria-expanded="' + expanded + '" title="点击展开本卡；上下拖动同步本页（方向键调行数，Home 收起，End 展开）" hidden>' + (expanded ? '收起标签' : '展开全部标签') + '</button></div>';
}
function measureTagFold(flow) {
  if (!flow.isConnected || flow.getClientRects().length === 0) return;
  const fold = flow.closest('[data-tag-fold]');
  const rows = [];
  const origin = flow.getBoundingClientRect().top;
  for (const child of flow.children) {
    const r = child.getBoundingClientRect();
    if (!r.height || !r.width) continue;
    const top = r.top - origin;
    const last = rows.at(-1);
    if (last && Math.abs(last.top - top) < 1) last.bottom = Math.max(last.bottom, r.bottom - origin);
    else rows.push({ top, bottom: r.bottom - origin });
  }
  tagFoldMetrics.set(flow, rows);
  paintTagFold(flow);
}
function tagFoldLocalItem(fold) {
  const card = fold.closest('.step-card');
  return card ? sequenceResultBucket().items[Number(card.dataset.idx)] : state.gapDraft?.item;
}
function paintTagFold(flow) {
  if (!flow.isConnected || !flow.getClientRects().length) return;
  const rows = tagFoldMetrics.get(flow) || [];
  const fold = flow.closest('[data-tag-fold]');
  const item = tagFoldLocalItem(fold);
  const local = Boolean(item && expandedSequencePrompts.has(item));
  const defaults = linkedTagRows === undefined;
  const count = defaults ? (rows.length > 3 ? 2 : Infinity) : linkedTagRows;
  const mayClip = rows.length > count;
  const collapsed = mayClip && !local;
  const handle = fold.querySelector('.seq-prompt-toggle');
  fold.dataset.hasMore = String(collapsed);
  fold.dataset.expanded = String(!collapsed && (mayClip || rows.length > 3));
  if (collapsed) {
    const next = rows[count];
    fold.style.setProperty('--tag-fold-height', (count === 0 ? 0 : next.top + (next.bottom - next.top) * .58) + 'px');
    fold.style.setProperty('--tag-fold-fade', next.top + 'px');
  }
  handle.hidden = !(rows.length > 3 || mayClip || tagFoldDrag?.handle === handle);
  handle.setAttribute('aria-expanded', String(!collapsed));
  const label = local && mayClip ? '收起标签' : collapsed ? '展开全部标签' : '标签已展开';
  if (handle.textContent !== label) handle.textContent = label;
}
function setLinkedTagRows(value) {
  if (linkedTagRows === value && tagFoldDrag?.moved) return;
  linkedTagRows = value;
  expandedSequencePrompts = new WeakSet();
  for (const flow of observedTagFlows) paintTagFold(flow);
}
function maxLinkedTagRows() {
  return Math.max(1, ...[...observedTagFlows].filter(flow => flow.getClientRects().length)
    .map(flow => tagFoldMetrics.get(flow)?.length || 0));
}
function wireTagFoldDrag() {
  const shell = $('#page-sequence');
  shell.addEventListener('pointerdown', e => {
    const handle = e.target.closest('.seq-prompt-toggle');
    if (!handle || !e.isPrimary || e.button !== 0) return;
    const fold = handle.closest('[data-tag-fold]'), flow = fold.querySelector('.tag-flow');
    const heights = tagFoldMetrics.get(flow) || [];
    const full = fold.dataset.expanded === 'true';
    const max = maxLinkedTagRows();
    const base = full ? (linkedTagRows === Infinity ? max : heights.length)
      : linkedTagRows === undefined ? 2 : linkedTagRows;
    const step = Math.max(18, heights[1]?.[0] - heights[0]?.[0] || 30);
    tagFoldDrag = { handle, id: e.pointerId, y: e.clientY, base, step, max, moved: false };
    handle.setPointerCapture(e.pointerId);
  });
  shell.addEventListener('pointermove', e => {
    const drag = tagFoldDrag;
    if (!drag || drag.id !== e.pointerId) return;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dy) < 7) return;
    const steps = Math.sign(dy) * Math.max(1, Math.round(Math.abs(dy) / drag.step));
    const rows = Math.max(0, drag.base + steps);
    setLinkedTagRows(rows >= drag.max ? Infinity : rows);
    drag.moved = true;
  });
  function finish(e) {
    const drag = tagFoldDrag;
    if (!drag || drag.id !== e.pointerId) return;
    tagFoldDrag = null;
    if (drag.moved) {
      suppressTagFoldClick.add(drag.handle);
      setTimeout(() => suppressTagFoldClick.delete(drag.handle), 100);
      for (const flow of observedTagFlows) paintTagFold(flow);
    }
  }
  shell.addEventListener('pointerup', finish);
  shell.addEventListener('pointercancel', finish);
  shell.addEventListener('lostpointercapture', finish);
  shell.addEventListener('keydown', e => {
    if (!e.target.matches('.seq-prompt-toggle') || !['Home', 'End', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const max = maxLinkedTagRows(), cur = linkedTagRows === Infinity ? max : linkedTagRows ?? 2;
    const rows = e.key === 'Home' ? 0 : e.key === 'End' ? max : cur + (e.key === 'ArrowUp' ? -1 : 1);
    setLinkedTagRows(rows >= max ? Infinity : Math.max(0, rows));
  });
}
function syncTagFolds() {
  if (tagFoldFrame) return;
  tagFoldFrame = requestAnimationFrame(() => {
    tagFoldFrame = 0;
    for (const node of observedTagFlows) if (!node.isConnected) {
      tagFoldObserver.unobserve(node);
      observedTagFlows.delete(node);
    }
    for (const flow of $$('[data-tag-fold] > .seq-tag-window > .tag-flow')) if (!observedTagFlows.has(flow)) {
      observedTagFlows.add(flow);
      tagFoldObserver.observe(flow);
      measureTagFold(flow);
    }
  });
}


/* Independent parallel cards reuse the UI picker and image worker. Ordinary batches keep
   their existing workspace, card indexes, history, and generation path. */
let manualComposeBusy = false, manualImageBatch = null;
const manualComposeIds = new Set();
const manualImageIds = new Set();
let manualBoardStatus = '';
const MANUAL_RENDER_FIELDS = ['locked', 'imgUrl', 'imgMeta', 'imgVisible', 'imageHistory', 'seedLocked', 'lockedSeed', 'up', 'upMeta', 'firstPassResult', 'statusText', 'statusTone'];

function manualRows(create = false) {
  if (!state.workspace) return [];
  if (create && !Array.isArray(state.workspace.paraManualRows)) state.workspace.paraManualRows = [];
  return state.workspace.paraManualRows || [];
}
function manualMode() {
  return state.page === 'para' && state.workspace?.paraManualOpen === true;
}
function manualRowById(id) { return manualRows().find(row => row.id === id); }
function newManualRow() { return { id: crypto.randomUUID(), revision: 0, hint: '', frame: '', angle: '', presetIds: [], presetScopes: {} }; }
function manualHasInput(row) {
  return Boolean(row.hint?.trim() || row.presetIds?.length || localCardTags(row).length ||
    ((row.frame === 'custom' ? row.shotCustom?.trim() : row.frame && row.frame !== 'off')) ||
    (row.frame !== 'off' && (row.angle === 'custom' ? row.angleCustom?.trim() : row.angle)) ||
    row.cast || (row.sceneStrategy === 'custom' ? row.sceneCustomText?.trim() : row.sceneStrategy && row.sceneStrategy !== 'idea') ||
    (row.clothStrategy && row.clothStrategy !== 'keep') || (row.expressionMode && row.expressionMode !== 'keep') || row.expressionRandom);
}
function manualFresh(row) { return !!row.result && row.resultRevision === row.revision; }
function manualBusy(row) { return manualComposeIds.has(row.id) || manualImageIds.has(row.id) || !!row.result?.pendingJob; }
function manualChanged(row) {
  row.revision++;
  delete row.error;
  scheduleWorkspaceSave();
}
function manualReadyRows(mode) {
  return manualRows().filter(row => !manualBusy(row) && (mode === 'compose'
    ? !row.result?.locked && manualHasInput(row) && !manualFresh(row)
    : manualFresh(row) && row.renderedRevision !== row.resultRevision));
}

function manualSceneOptions(row, rating = 'sfw') {
  const shotMode = row.frame || '';
  const shotAngle = shotMode === 'off' ? '' : row.angle || '';
  const legacyReal = row.sceneStrategy === 'real';
  const sceneStrategy = legacyReal ? 'all' : row.sceneStrategy || 'idea';
  const clothStrategy = rating === 'sfw' && row.clothStrategy === 'nude' ? 'keep' : row.clothStrategy || 'keep';
  const castOptions = typeof document === 'undefined' ? null : $('#seq-cast')?.options;
  const castOption = castOptions && Array.from(castOptions).find(o => o.value === row.cast);
  const cast = castOption?.dataset?.ratings && !castOption.dataset.ratings.split(/\s+/).includes(rating) ? 'solo' : row.cast || '';
  return {
    frame: shotMode, angle: shotAngle, shotMode, shotAngle,
    ...(shotMode === 'custom' ? { shotCustom: normalizeLocalIdea(row.shotCustom) } : {}),
    ...(shotAngle === 'custom' ? { angleCustom: normalizeLocalIdea(row.angleCustom) } : {}),
    ...cardFocusPayload(row, rating),
    cast, sceneStrategy, sceneCustomText: sceneStrategy === 'custom' ? normalizeLocalIdea(row.sceneCustomText) : '',
    scenePools: sceneStrategy === 'all' ? (legacyReal ? [...LEGACY_REAL_SCENE_POOLS] : row.scenePools?.length ? row.scenePools : $('.seq-scene-pool').map(x => x.value)) : [],
    clothStrategy, expressionMode: row.expressionMode || '', expressionStrength: row.expressionStrength || 'subtle',
    expressionFollowStrength: row.expressionFollowStrength || 'auto',
    expressionRandom: row.expressionRandom === true && ['', 'scene', 'keep'].includes(row.expressionMode || '')
  };
}
function manualStyleControls(row, rating) {
  const cfg = manualSceneOptions(row, rating);
  const pairs = (selector, allow = () => true) => Array.from($(selector)?.options || []).filter(allow).map(o => [o.value, o.text]);
  const field = (label, key, entries, value, editorKey = '', text = '') => {
    const hint = key === 'sceneStrategy' ? ' title="' + esc(SCENE_POLICY_NOTE[value] || SCENE_POLICY_NOTE.idea) + '"' : '';
    const select = '<select aria-label="' + esc(label) + '" data-manual-field="' + key + '"' + hint + '>' + entries.map(([id, name]) =>
      '<option value="' + esc(id) + '"' + (id === value ? ' selected' : '') + '>' + esc(name) + '</option>').join('') + '</select>';
    if (editorKey && value === 'custom') return '<div class="manual-ctrl manual-ctrl-custom"><span class="manual-ctrl-label">' + esc(label) + '</span><div class="manual-custom-pill"><input type="text" maxlength="96" aria-label="' + esc('自定义' + label) + '" data-manual-field="' + editorKey + '" placeholder="自定义" value="' + esc(text || '') + '">' + select + '</div></div>';
    return '<div class="manual-ctrl"><span class="manual-ctrl-label">' + esc(label) + '</span>' + select + '</div>';
  };
  const pairsWithDefault = (selector, filter) => [['', '跟随 Idea'], ...pairs(selector, filter)];
  const expr = cfg.expressionMode || '';
  const check = (key, value, label, checked) => '<label class="manual-check"><input type="checkbox" data-manual-field="' + key + '" value="' + esc(value) + '"' + (checked ? ' checked' : '') + '><span>' + esc(label) + '</span></label>';
  return '<div class="manual-card-controls">'
    + field('景别', 'frame', [['', '跟随 Idea'], ...sceneCardFrameOptions()], cfg.shotMode, 'shotCustom', row.shotCustom)
    + (cfg.shotMode !== 'off' ? field('角度', 'angle', pairs('#seq-shot-angle'), cfg.shotAngle, 'angleCustom', row.angleCustom) : '')
    + (cfg.closeFocus ? field('特写对象', 'closeFocusMode', cardFocusOptions(cfg.shotMode, rating), cfg.closeFocus.mode, 'focusText', cfg.closeFocus.text) : '')
    + field('阵容', 'cast', pairsWithDefault('#seq-cast', o => !o.dataset.ratings || o.dataset.ratings.split(/\s+/).includes(rating)).map(([id, label]) => [id, ({ rand: '随机', free: '不限制', solo: '仅角色本体', '1g1b': '男女双人', '2g': '双女', '3g': '三女', '1g2b': '一女两男', '2g1b': '两女一男', '1g3b': '一女三男' })[id] || label]), cfg.cast)
    + field('场景', 'sceneStrategy', pairs('#seq-scene-strategy'), cfg.sceneStrategy, 'sceneCustomText', row.sceneCustomText)
    + field('服装', 'clothStrategy', pairs('#seq-cloth-strategy', o => rating !== 'sfw' || o.value !== 'nude').map(([id, label]) => [id, id === 'keep' ? '保留原装' : id === 'nude' ? '无着装' : label]), cfg.clothStrategy)
    + field('表情', 'expressionMode', [['', '跟随 Idea'], ...EXPRESSION_MODES, ['random', '表情池随机']], cfg.expressionRandom ? 'random' : expr)
    + (EXPRESSION_POOL[expr]?.levels.strong ? field('表情幅度', 'expressionStrength', pairs('#seq-expression-strength'), cfg.expressionStrength) : '')
    + (expr === 'scene' ? field('跟随幅度', 'expressionFollowStrength', FOLLOW_EXPRESSION_LEVELS, cfg.expressionFollowStrength) : '')
    + (cfg.sceneStrategy === 'all' ? '<fieldset class="manual-scene-pools"><legend>本卡随机场景池</legend>' + $$('.seq-scene-pool').map(x => check('scenePool', x.value, x.nextElementSibling?.textContent || x.value, cfg.scenePools.includes(x.value))).join('') + '</fieldset>' : '')
    + '</div>';
}

function cardNoteForDisplay(item, shared = '') {
  return sequencePromptNote(item, item.dialogueCardId ? '' : shared) || (item.noteDisplay ? '仅显示 · ' + item.noteDisplay : '');
}

function wearReviewHtml(item, index, disabled) {
  const review = item?.wearReview;
  if (!review) return '';
  const manual = review.manual?.join(', ');
  const label = manual ? '服装手填 · ' + manual : review.kept ? '服装部分保留' : review.filtered || review.inputFiltered ? '服装词已过滤' : '服装未确认';
  const notice = review.filtered || review.inputFiltered ? ' · 已按当前规则过滤不适用的服装词' : '';
  const action = index == null ? 'data-manual-act="wear"' : 'data-act="wear" data-idx="' + index + '"';
  const info = manual || review.kept ? '点击补充本卡服装词' : '本卡未添加已确认的服装词，可点击手填或直接出图';
  return '<small class="muted"><button type="button" class="mini" ' + action + ' title="' + info + '"' + (disabled ? ' disabled' : '') + '>' + esc(label) + '</button>' +
    (review.source ? ' · 原文「' + esc(review.source) + '」' : '') + notice + '</small>';
}

async function editUnconfirmedWear(item, bucket, row = null) {
  const review = item?.wearReview;
  const rating = bucket.rating || 'sfw';
  const valid = () => review && item.wearReview === review && !item.pendingJob && rating === (bucket.rating || 'sfw') &&
    (row ? manualRowById(row.id) === row && row.result === item && manualFresh(row) && !manualBusy(row) :
      currentSeqBucket() === bucket && bucket.items.includes(item));
  if (!valid()) return;
  const text = await uiPrompt({
    title: '本卡服装', message: review.source ? '原文「' + review.source + '」' : '服装未确认',
    sub: review.kept ? '已保留可用服装词。可补充英文服装词，留空不补充。' : '只提交可用的英文服装词。留空不添加服装，仍可直接出图。', placeholder: '多件服装用逗号分隔',
    defaultValue: review.rawInput ?? review.manual.join(', '), okText: '保存'
  });
  if (text === null || !valid()) return;
  try {
    const { tags, filtered } = await api('/api/wardrobe/check', { method: 'POST', body: JSON.stringify({ text, rating }) });
    if (!valid()) return;
    item.wearReview = { ...review, manual: tags, inputFiltered: filtered, rawInput: filtered ? text : undefined };
    if (row) { delete row.renderedRevision; renderManualBoard(); }
    else renderSeqCards();
    scheduleWorkspaceSave();
  } catch (err) { toast(err.message, true); }
}

function renderManualBoard() {
  const page = $('#page-sequence'), button = $('#para-manual-toggle'), board = $('#para-manual-board'), grid = $('#para-manual-grid');
  if (!page || !button || !board || !grid) return;
  const show = manualMode();
  page.dataset.manualPara = String(show);
  const stop = $('#seq-stop-comfy'), dock = show ? $('#para-manual-cta') : $('#seq-regular-cta');
  if (stop && dock && stop.parentElement !== dock) dock.append(stop);
  syncSeqStopBtn();
  for (const option of $$('#seq-complexity button')) option.disabled = show;
  $('#seq-complexity-manual-note').hidden = !show;
  if (show) $('#seq-complexity').setAttribute('aria-describedby', 'seq-complexity-manual-note');
  else $('#seq-complexity').removeAttribute('aria-describedby');
  button.hidden = state.page !== 'para';
  button.setAttribute('aria-pressed', String(show));
  button.textContent = show ? '返回随机变体' : '手动建卡';
  board.hidden = !show;
  if (!show) return;
  const active = document.activeElement;
  const activeId = active?.closest?.('[data-manual-row]')?.dataset.manualRow;
  const activeField = active?.dataset?.manualField;
  const caret = activeField && active.selectionStart != null ? [active.selectionStart, active.selectionEnd] : null;
  if (reviseTarget !== null) renderReviseDrawer();
  if (activePsSelect && grid.contains(activePsSelect.wrap)) closeThemedSelect();
  const openExprKey = grid.querySelector('details.card-expression[open]')?.dataset.expressionKey;
  const resultBucket = sequenceResultBucket();
  grid.innerHTML = manualRows().map((row, i) => {
    migrateLegacyRealScene(row);
    const result = row.result, busy = manualBusy(row);
    const presetNames = (row.presetIds || []).map(id => state.presetById.get(id)?.name || '预设已失效');
    const status = manualComposeIds.has(row.id) ? '正在配词…' : result?.pendingJob?.label || row.error ||
      (manualImageIds.has(row.id) ? '等待出图…' : (result && !manualFresh(row) ? '内容已改，原图仍保留' : result?.statusText || (result ? '已配词' : '')));
    const head = '<div class="step-head"><strong>卡片 ' + (i + 1) + '</strong><div class="manual-card-actions">'
      + '<button type="button" class="mini" data-manual-act="up" aria-label="上移卡片"' + (i === 0 ? ' disabled' : '') + '>↑</button>'
      + '<button type="button" class="mini" data-manual-act="down" aria-label="下移卡片"' + (i === manualRows().length - 1 ? ' disabled' : '') + '>↓</button>'
      + '<button type="button" class="mini" data-manual-act="delete" aria-label="移除卡片"' + (busy ? ' disabled' : '') + '>×</button></div></div>';
    const editor = (actions = '') => '<textarea rows="1" class="manual-card-text" data-manual-field="hint" aria-label="卡片 ' + (i + 1) + ' 的 Idea" placeholder="只写这张想画什么，例如：咖啡馆窗边喝咖啡">' + esc(row.hint || '') + '</textarea>'
      + manualStyleControls(row, state.workspace.para.rating)
      + '<footer class="manual-card-footer' + (actions ? ' has-result-tools' : '') + '"><div class="manual-card-fields manual-card-presets"><button type="button" class="mini" data-manual-act="preset">本卡预设' + (presetNames.length ? ' · ' + presetNames.length : '') + '</button>'
      + (presetNames.length ? '<small class="muted">' + esc(presetNames.join('、')) + '</small>' : '') + localCardTagButton('data-manual-act="tags"', row)
      + '</div><div class="manual-card-actions"><button type="button" class="mini" data-manual-act="compose"' + (busy || !manualHasInput(row) ? ' disabled' : '') + '>' + (result ? '重配本卡' : '配词') + '</button>' + actions + '</div></footer>'
      + (status && (!result || result.pendingJob?.label !== status && status !== result.statusText) ? '<small role="status" class="muted manual-card-state">' + esc(status) + '</small>' : '');
    return result ? renderSequenceResultCard(result, i, resultBucket, { manualRow: row, editor, number: i + 1 })
      : '<article class="step-card manual-board-card" data-manual-row="' + esc(row.id) + '">' + head + editor() + '</article>';
  }).join('') || '<p class="muted">点「＋ 加一张」开始，不会覆盖原来的随机卡片。</p>';
  grid.querySelectorAll('select:not([data-ps-enhanced])').forEach(enhanceThemedSelect);
  if (openExprKey) {
    const exprPanel = [...grid.querySelectorAll('.card-expression')].find(el => el.dataset.expressionKey === openExprKey);
    if (exprPanel) exprPanel.open = true;
  }
  if (activeId && activeField) {
    const field = grid.querySelector('[data-manual-row="' + CSS.escape(activeId) + '"] [data-manual-field="' + CSS.escape(activeField) + '"]');
    if (field) { field.focus({ preventScroll: true }); if (caret) field.setSelectionRange(...caret); }
  }
  syncTagFolds();
  if (resultBucket.items.some(it => it?.pendingJob?.startedAt && !it.pendingJob.queued)) ensureTimerTicker();
  syncManualActions();
  syncSeqStopBtn();
}
function syncManualActions() {
  if (!manualMode()) return;
  $('#para-manual-compose').disabled = manualComposeBusy || !manualReadyRows('compose').length;
  $('#para-manual-render').disabled = !!manualImageBatch || state.comfyRunning || !manualReadyRows('render').length;
  $('#para-manual-status').textContent = manualBoardStatus;
}
function manualRecipe(row, b) {
  const characters = (b.charIds || []).map(id => state.charById.get(id)).filter(Boolean);
  return {
    kind: 'para', director: true, independent: true, hint: String(row.hint || '').trim(),
    target: b.target, rating: b.rating, modelChoice: currentModelChoice(), ...manualSceneOptions(row, b.rating),
    presets: selectedPresetsOrThrow(row), cardTags: localCardTags(row), characters,
    charOutfits: structuredClone(b.charOutfits || {}), charAccessories: structuredClone(b.charAccessories || {}), explicitCast: !!characters.length,
  };
}
async function composeManualCards(ids) {
  if (manualComposeBusy) return;
  const b = state.workspace.para;
  const jobs = [];
  for (const id of ids) {
    const row = manualRowById(id);
    if (!row || !manualHasInput(row) || manualBusy(row)) continue;
    try { jobs.push({ id, revision: row.revision, request: structuredClone(manualRecipe(row, b)) }); }
    catch (err) { row.error = err.message; }
  }
  if (!jobs.length) { renderManualBoard(); return; }
  manualComposeBusy = true;
  for (const job of jobs) manualComposeIds.add(job.id);
  let completed = 0, failed = 0;
  try {
    for (const job of jobs) {
      const row = manualRowById(job.id);
      if (!row || row.revision !== job.revision) continue;
      manualBoardStatus = '正在配词 · ' + (completed + failed + 1) + ' / ' + jobs.length;
      renderManualBoard();
      try {
        const res = await api('/api/ai/insert-step', { method: 'POST', body: JSON.stringify(job.request) });
        const current = manualRowById(job.id);
        if (current !== row || current.revision !== job.revision) continue;
        if (!res?.item?.director || (!res.item.tags?.length && !localCardTags(res.item.director).length)) throw Error('本卡没有返回可用提示词');
        const retained = Object.fromEntries(MANUAL_RENDER_FIELDS.filter(k => current.result?.[k] !== undefined).map(k => [k, current.result[k]]));
        current.result = { ...res.item, ...retained, poseLora: res.item.poseLora ?? null, director: { ...res.item.director, id: job.id } };
        current.resultRevision = job.revision;
        delete current.renderedRevision;
        delete current.error;
        completed++;
      } catch (err) {
        const current = manualRowById(job.id);
        if (current?.revision === job.revision) { current.error = '配词失败：' + err.message; failed++; }
      } finally {
        manualComposeIds.delete(job.id);
        scheduleWorkspaceSave();
      }
    }
    manualBoardStatus = '已配词 ' + completed + ' 张' + (failed ? '，' + failed + ' 张失败，可单独重试' : '');
  } finally {
    for (const job of jobs) manualComposeIds.delete(job.id);
    manualComposeBusy = false;
    renderManualBoard();
  }
}
async function renderManualCards(ids) {
  if (manualImageBatch || state.comfyRunning) return;
  const b = state.workspace.para;
  const jobs = ids.map(id => manualRowById(id)).filter(row => row && manualFresh(row) && !manualBusy(row))
    .map(row => ({ id: row.id, revision: row.revision, item: row.result, activeCharLoras: structuredClone(buildActiveCharLoras(row.result)) }));
  if (!jobs.length) return;
  const settings = structuredClone({
    rating: b.rating, idea: '', target: b.target, workflow: b.workflow, renderFrame: b.renderFrame, orient: b.orient,
    manualLoraSnapshot: getLoraState()
  });
  const overrides = structuredClone(getWorkflowOverrides(settings.workflow) || {});
  const fastOutput = fastModeFor('seq');
  const ctl = manualImageBatch = new AbortController();
  state.activeAborts.add(ctl);
  for (const j of jobs) manualImageIds.add(j.id);
  let completed = 0, failed = 0;
  try {
    const prepared = await prepareComfyWorkflow(settings.workflow, overrides);
    prepared.renderOptions = { frame: settings.renderFrame, fastOutput };
    for (const j of jobs) {
      if (ctl.signal.aborted) break;
      const row = manualRowById(j.id);
      if (!row || row.result !== j.item || row.revision !== j.revision) continue;
      manualBoardStatus = '正在出图 · ' + (completed + failed + 1) + ' / ' + jobs.length;
      renderManualBoard();
      const previousImage = j.item.imgUrl;
      await runSingleComfy(0, ctl, 'para', prepared, { ...settings, manualActiveCharLoras: j.activeCharLoras, items: [j.item] });
      if (j.item.statusTone === 'done' && j.item.imgUrl && j.item.imgUrl !== previousImage) { row.renderedRevision = j.revision; completed++; }
      else if (j.item.statusTone === 'err') failed++;
      manualImageIds.delete(j.id);
      await scheduleWorkspaceSave(true);
    }
    manualBoardStatus = ctl.signal.aborted ? '已停止；已完成的卡保留' : '已出图 ' + completed + ' 张' + (failed ? '，' + failed + ' 张失败，可单独重试' : '');
  } catch (err) {
    manualBoardStatus = '出图未开始：' + err.message;
    toast(manualBoardStatus, true);
  } finally {
    for (const j of jobs) manualImageIds.delete(j.id);
    state.activeAborts.delete(ctl);
    manualImageBatch = null;
    syncSeqStopBtn();
    renderManualBoard();
  }
}
function wireManualBoard() {
  $('#para-manual-toggle')?.addEventListener('click', () => {
    state.workspace.paraManualOpen = !state.workspace.paraManualOpen;
    if (manualMode() && !manualRows(true).length) manualRows().push(newManualRow());
    state.reviseTargetIdx = sequenceResultBucket().items.findIndex(Boolean);
    renderSeqCards();
    renderReviseDrawer();
    scheduleWorkspaceSave();
  });
  $('#para-manual-add')?.addEventListener('click', () => {
    const row = newManualRow(); manualRows(true).push(row); scheduleWorkspaceSave(); renderManualBoard();
    $('#para-manual-grid [data-manual-row="' + row.id + '"] textarea')?.focus();
  });
  $('#para-manual-compose')?.addEventListener('click', () => void composeManualCards(manualReadyRows('compose').map(row => row.id)));
  $('#para-manual-render')?.addEventListener('click', () => void renderManualCards(manualReadyRows('render').map(row => row.id)));
  const grid = $('#para-manual-grid');
  grid?.addEventListener('input', e => {
    const field = e.target.dataset.manualField;
    if (!['hint', 'shotCustom', 'angleCustom', 'sceneCustomText', 'focusText'].includes(field)) return;
    const row = manualRowById(e.target.closest('[data-manual-row]')?.dataset.manualRow);
    if (!row) return;
    if (field === 'focusText') row[closeFocusBucketKey(row.frame)] = { mode: 'custom', text: e.target.value };
    else row[field] = e.target.value;
    manualChanged(row);
    const card = e.target.closest('[data-manual-row]');
    card.querySelector('[data-manual-act="compose"]').disabled = manualBusy(row) || !manualHasInput(row);
    const render = card.querySelector('.card-render-main');
    if (render) render.disabled = manualBusy(row) || !manualFresh(row);
    if (row.result && !manualBusy(row)) {
      let status = card.querySelector('.manual-card-state');
      if (!status) { status = document.createElement('small'); status.className = 'muted manual-card-state'; status.setAttribute('role', 'status'); card.querySelector('.manual-card-footer')?.after(status); }
      status.textContent = '内容已改，原图仍保留';
    }
    syncManualActions();
  });
  grid?.addEventListener('change', e => {
    const key = e.target.dataset.manualField;
    if (!['frame', 'angle', 'closeFocusMode', 'cast', 'sceneStrategy', 'scenePool', 'clothStrategy', 'expressionMode', 'expressionStrength', 'expressionFollowStrength', 'expressionRandom'].includes(key)) return;
    const row = manualRowById(e.target.closest('[data-manual-row]')?.dataset.manualRow);
    if (!row) return;
    if (key === 'closeFocusMode') { const f = closeFocusBucketKey(row.frame); row[f] = { mode: e.target.value, text: row[f]?.text || '' }; }
    else if (key === 'scenePool') { const picked = [...e.target.closest('fieldset').querySelectorAll('input:checked')].map(x => x.value); row.scenePools = picked; }
    else if (key === 'expressionMode') { row.expressionRandom = e.target.value === 'random'; row.expressionMode = row.expressionRandom ? '' : e.target.value; }
    else if (key === 'expressionRandom') row[key] = e.target.checked;
    else row[key] = e.target.value;
    manualChanged(row); renderManualBoard();
    if (e.target.value === 'custom') {
      const customField = { frame: 'shotCustom', angle: 'angleCustom', closeFocusMode: 'focusText', sceneStrategy: 'sceneCustomText' }[key];
      if (customField) grid.querySelector('[data-manual-row="' + CSS.escape(row.id) + '"] [data-manual-field="' + customField + '"]')?.focus();
    } else {
      const nextEl = grid.querySelector('[data-manual-row="' + CSS.escape(row.id) + '"] [data-manual-field="' + key + '"]');
      (nextEl?.closest('.ps-select')?.querySelector('.ps-select-trig') || nextEl)?.focus({ preventScroll: true });
    }
  });
  grid?.addEventListener('click', async e => {
    const act = e.target.closest('[data-manual-act]')?.dataset.manualAct;
    const row = manualRowById(e.target.closest('[data-manual-row]')?.dataset.manualRow);
    if (!row || !act) return;
    if (act === 'wear') return void editUnconfirmedWear(row.result, state.workspace.para, row);
    if (act === 'compose') return void composeManualCards([row.id]);
    if (act === 'preset') return openPicker('manual-card', 'preset', row);
    if (act === 'tags' && !manualBusy(row)) return openPicker('manual-card', 'card-tag', row);
    if (act === 'delete' && !manualBusy(row)) {
      const remove = () => { const i = manualRows().indexOf(row); if (i >= 0 && !manualBusy(row)) manualRows().splice(i, 1); scheduleWorkspaceSave(); renderManualBoard(); };
      if (row.result?.imgUrl || row.hint.trim() || row.presetIds?.length || localCardTags(row).length) {
        const ok = await uiConfirm({ title: '移除手动卡', message: '确认移除这张手动卡？', sub: '本卡草稿和工作板里的图记录将移除，ComfyUI 文件不会删除。', okText: '移除', danger: true });
        if (!ok) return;
      }
      remove(); return;
    }
    if (act === 'up' || act === 'down') {
      const rows = manualRows(), i = rows.indexOf(row), j = i + (act === 'up' ? -1 : 1);
      if (j >= 0 && j < rows.length) { [rows[i], rows[j]] = [rows[j], rows[i]]; }
    }
    scheduleWorkspaceSave(); renderManualBoard();
  });
}

function renderSequenceResultCard(item, idx, b, { manualRow = null, editor = null, number = idx + 1 } = {}) {
  const drawerOpen = !$('#page-sequence')?.classList.contains('drawer-collapsed');
  const sharedSet = new Set(sequenceTagParts(item.dialogueCardId ? '' : b.shared).map(norm));
  const favSet = new Set((state.workspace.favorites || []).map(f => f.text));
  const kumiCard = isKumiPose(item.poseLora?.file);
  const baseText = sequenceDraftFramedPrompt(item, b, idx);
  const expression = applySequenceExpression(baseText, item, b);
  const fullText = sequenceCameraPrompt(expression.text, cameraPromptOptions(item, expression, b));
  const cameraLabel = closeFocusCaption(item, fullText);
  const title = cameraLabel ? cameraLabel.title : kumiCard ? "Kumi · 仰视坐姿" : (item.beat || item.name || `第 ${idx + 1} 步`);
  const description = cameraLabel ? cameraLabel.subtitle : kumiCard ? "旧 LoRA 卡已停用，改用自定义里的纯提示词预设" : buildCardSubtitle(item);
  const actor = item.parallelDuoCast?.map(c => c.slot + ' ' + c.name).join(' / ') || item.assignedCharacterName;
  const sub = actor && !description.includes(actor) ? [actor, description].filter(Boolean).join(' · ') : description;
  const extraTags = kumiCard || item.presetPoseLocked || item.storyDraftAngle ? [baseText] : (item.tags || []);
  const shownTags = item.director ? sequenceUniqueTags([fullText]) : item.closeFocus || item.cameraCustom ? sequenceUniqueTags([fullText], sharedSet) : sequenceUniqueTags(extraTags, sharedSet).filter(t => !expression.tags || cardExpressionSetting(item).mode === 'scene' || !isExpressionTag(t));
  const tagsHtml = shownTags.map(t => {
    const zh = state.zhMap.get(norm(t));
    return `<span class="tag-chip delta" title="${esc(zh || t)}">${esc(t)}${zh ? `<small>${esc(zh)}</small>` : ''}</span>`;
  }).join('');
  const loraChip = renderCardLoraChip(item, b);
  const isFav = favSet.has(fullText);
  const isActive = drawerOpen && state.reviseTargetIdx === idx;
  const up = item.up || {};
  const isBusy = !!item.pendingJob || !!(manualRow && manualBusy(manualRow));
  const manualEditBlocked = !!(manualRow && (isBusy || !manualFresh(manualRow)));
  const mayRender = !isBusy && (!manualRow || manualFresh(manualRow));
  const rowAttrs = manualRow ? ' data-manual-row="' + esc(manualRow.id) + '"' : '';

  const shotNumber = number;
  const directorId = item.director?.id ? ` data-director-id="${esc(item.director.id)}"` : '';
  const note = !kumiCard && !item.closeFocus && cardNoteForDisplay(item, b.shared);
  const lowerTools = Boolean(manualRow || (isDirector(b) && item.director));
  const actions = `<div class="step-actions">
      ${fastCleanButton(item, `data-up="clean" data-idx="${idx}"`, isBusy)}
          <button type="button" class="mini up-btn${up['2k'] ? ' done' : ''}" data-up="2k" data-idx="${idx}" ${upscaleHintAttrs('2k', item.imgMeta, item.imgUrl)}${isBusy ? ' disabled' : ''}>⤢2K</button>
          <button type="button" class="mini up-btn${up['4k'] ? ' done' : ''}" data-up="4k" data-idx="${idx}" ${upscaleHintAttrs('4k', item.imgMeta, item.imgUrl)}${isBusy ? ' disabled' : ''}>⤢4K</button>
          <button type="button" class="mini up-btn${up['4ks'] ? ' done' : ''}" data-up="4ks" data-idx="${idx}" ${upscaleHintAttrs('4ks', item.imgMeta, item.imgUrl)}${isBusy ? ' disabled' : ''}>⤢4K精</button>
          ${isDirector(b) && item.director ? localCardTagButton('data-director-item-tags="' + idx + '"' + (isBusy ? ' disabled' : ''), item.director) : ''}
          <button type="button" class="mini${isActive ? ' primary' : ''}" data-act="revise" data-idx="${idx}"${manualEditBlocked ? ' disabled' : ''} aria-pressed="${isActive}" title="${isActive ? '再次点击关闭 AI 微调面板' : '打开 AI 微调面板修改这一步'}">✎ AI微调</button>
          <span class="card-render-split"><button type="button" class="mini card-render-main" data-act="comfy" data-idx="${idx}"${!mayRender ? ' disabled title="本卡正在处理或需要重新配词"' : ''}>↻ 出图</button><button type="button" class="mini card-seed-lock${item.seedLocked ? ' on' : ''}" data-act="seed-lock" data-idx="${idx}" aria-pressed="${Boolean(item.seedLocked)}" aria-label="${item.seedLocked ? '解锁种子' : '锁定种子'}" title="${item.seedLocked ? (item.lockedSeed == null ? '解锁种子 · 等待首次成功出图记录种子' : `解锁种子 · 当前 ${item.lockedSeed}`) : '锁定种子'}">${seedLockIcon(Boolean(item.seedLocked))}</button></span>
          <button type="button" class="mini" data-act="copy" data-idx="${idx}">复制</button>
          <button type="button" class="mini" data-act="reroll" data-idx="${idx}"${manualEditBlocked ? ' disabled' : ''}>🎲</button>
          <button type="button" class="mini" data-act="fav" data-idx="${idx}">${isFav ? '⭐' : '☆'}</button>
          <button type="button" class="mini" data-act="lock" data-idx="${idx}">${item.locked ? '🔒' : '🔓'}</button>
          ${(state.page === 'story' || manualRow) ? `<button type="button" class="mini" data-act="up" data-idx="${idx}">↑</button><button type="button" class="mini" data-act="down" data-idx="${idx}">↓</button>` : ''}
          <button type="button" class="mini" data-act="del" data-idx="${idx}">✕</button>
        </div>`;
  return `<article${rowAttrs}${directorId} class="step-card${manualRow ? ' manual-board-card' : ''}${item.locked ? ' locked' : ''}${isActive ? ' active-target' : ''}" data-idx="${idx}">
      <div class="step-head">
        <div class="step-title-wrap">
          <span class="step-no">${shotNumber}</span>
          <span class="step-title">${esc(title)}</span>
        </div>
        ${lowerTools ? '' : actions}
      </div>
      ${editor ? editor(actions) : lowerTools ? '<div class="director-result-tools">' + actions + '</div>' : ''}
      ${item.presetAssignmentMode === 'per-card' ? `<small class="step-preset-assignment">${item.assignedPresetName ? `预设：${esc(item.assignedPresetName)}${item.assignedPresetScope ? `（${esc(PRESET_SCOPE_LABEL[item.assignedPresetScope] || '')}）` : ''}` : '普通生成 · 未分配预设'}</small>` : ''}
      ${item.presetAssignmentMode === 'by-group' ? `<small class="step-preset-assignment">${item.assignedPresetEntries?.length ? `本卡预设：${item.assignedPresetEntries.map(entry => `${esc(entry.name)}（${esc(PRESET_SCOPE_LABEL[entry.scope] || '整条')}）`).join('、')}` : '普通生成 · 本卡未配置分组'}</small>` : ''}
      ${wearReviewHtml(item, idx, isBusy || !!(manualRow && !manualFresh(manualRow)))}
      ${item.presetGroupConflict ? `<small class="preset-group-warning">${esc(item.presetGroupConflict)}</small>` : ''}
      ${sub ? `<p class="step-sub">${esc(sub)}</p>` : ''}
      ${renderTagFold(item, tagsHtml + loraChip)}
      ${isDirector(b) ? renderCardExpression(item, idx, expression) : ''}
      ${expression.label ? `<small class="muted expression-result" title="${esc(expression.tags?.join(' · ') || '')}">下次出图表情：${esc(expression.label)}</small>` : ''}
      ${note ? `<div class="step-note">${esc(note)}</div>` : ''}
        ${item.closeFocus?.notice ? `<small class="muted">${esc(item.closeFocus.notice)}</small>` : ''}
      ${item.sceneCustom ? `<small class="muted" title="${esc(item.sceneCustom.terms?.join(' · ') || '')}">自定义场景：${esc(item.sceneCustom.label)}${item.sceneCustom.notice ? ` · ${esc(item.sceneCustom.notice)}` : ''}</small>` : ''}
      ${item.cameraCustom ? `<small class="muted">${[item.cameraCustom.label ? `景别：${esc(item.cameraCustom.label)}` : '', item.cameraCustom.angleLabel ? `角度：${esc(item.cameraCustom.angleLabel)}` : ''].filter(Boolean).join(' · ')}</small>` : ''}
      ${item.shotConflict ? `<div class="shot-conflict-warn"><span class="shot-conflict-msg">⚠ ${esc(item.shotConflict)}</span>${item.shotUndo?.restore?.length ? `<button type="button" class="mini shot-undo-btn" data-act="undo-shot" data-idx="${idx}" title="撤回自动移除，将 ${esc(item.shotUndo.restore.join(' / '))} 加回本卡标签">撤销</button>` : ''}</div>` : ''}
      ${item.pendingJob?.startedAt
      ? renderStatusHtml(item.statusText || '正在出图…', item.statusTone || (item.pendingJob.queued ? 'queued' : 'running'), item.pendingJob.queued ? 0 : (item.pendingJob.activeStartedAt || item.pendingJob.startedAt), null, renderCardQueueCancel(item, idx))
      : (item.statusText ? renderStatusHtml(item.statusText, item.statusTone || (/失败/.test(item.statusText) ? 'err' : 'done'), 0, statusCompletedAt(item)) : '')}
      ${renderThumbArea(item, idx)}
    </article>`;

}

function renderSeqCards() {
  syncRevisionIndex();
  renderManualBoard();
  if ($('#modal-lightbox')?.open) syncLightboxNavigation();
  if (manualMode()) return;
  const b = currentSeqBucket();
  const items = b.items || [];
  const sharedCard = $('#seq-shared-card');
  const stream = $('#seq-cards');
  syncTagFolds();

  if (!items.length && state.page === 'para') {
    sharedCard.hidden = true;
    stream.innerHTML = `<div class="empty-stage">
      <strong>${state.page === 'para' ? '还没有平行变体' : '还没有分镜步骤'}</strong>
      <p>${state.page === 'para' ? '在左侧选好角色与叠加预设，输入一个场景描述后点「生成变体」。' : '在左侧选好角色与叠加预设，写一句故事灵感后点「生成分镜」。'}</p>
    </div>`;
    return;
  }

  sharedCard.hidden = !items.length && !isDirector(b);
  renderDirectorPrefix(b);
  if ($('#seq-shared-text').value !== (b.shared || '')) $('#seq-shared-text').value = b.shared || '';
  $('#seq-gen-badge').textContent = b.genLabel || '';
  const focusSharedNote = $('#seq-close-focus-shared-note');
  if (focusSharedNote) focusSharedNote.hidden = !items.some(item => item.closeFocus && item.closeFocus.framing !== 'close');
  const kind = state.page === 'para' ? 'para' : 'story';
  registerKnownLocalPreviews(b, kind);
  const renderGapSlot = (gapIdx, plusLabel, plusTitle) => {
    const d = state.gapDraft;
    if (d && d.kind === kind && d.gapIndex === gapIdx) {
      const whereTxt = isDirector(b) ? '第 ' + (gapIdx + draftNumber) + ' 镜' : kind === 'para'
        ? '末尾加一张'
        : (gapIdx === 0 ? '开头补段' : gapIdx >= items.length ? '结尾补段' : `第 ${gapIdx} → ${gapIdx + 1} 步之间`);
      if (d.status === 'input') {
        return `<div class="gap-draft-card is-input" data-gap-draft>
          <div class="gap-draft-head">
            <span class="gap-draft-badge">自定补段 · ${esc(whereTxt)}</span>
            <span class="muted small">写一句想补的画面（动作 / 视角 / 细节），按回车或点生成预览</span>
          </div>
          <div class="gap-draft-bar">
            <input type="text" id="gap-draft-input" value="${esc(d.hint || '')}" placeholder="例如：发现鞋带松了，蹲在路边系鞋带 / 换成低机位仰拍…">
            <button type="button" class="primary mini" data-gap-run="1">生成预览</button>
            <button type="button" class="mini" data-gap-cancel="1">✕ 取消</button>
          </div>
        </div>`;
      }
      if (d.status === 'loading') {
        return `<div class="gap-draft-card is-loading" data-gap-draft>
          <div class="gap-draft-head">
            <span class="gap-draft-badge">✨ AI 构思中…</span>
            <span class="muted small">${d.hint ? `按「${esc(d.hint)}」生成「${esc(whereTxt)}」…` : `正在结合上下文自动构思「${esc(whereTxt)}」…`}</span>
            <button type="button" class="mini" data-gap-cancel="1" style="margin-left:auto">✕ 取消</button>
          </div>
        </div>`;
      }
      if (d.status === 'err') {
        return `<div class="gap-draft-card is-err" data-gap-draft>
          <div class="gap-draft-head">
            <span class="gap-draft-badge">补段失败</span>
            <span class="muted small">${esc(d.error || '生成失败')}</span>
          </div>
          <div class="gap-draft-bar">
            <input type="text" id="gap-draft-input" value="${esc(d.hint || '')}" placeholder="写下想补的画面或留空让 AI 重试…">
            <button type="button" class="primary mini" data-gap-run="1">↻ 重试</button>
            <button type="button" class="mini" data-gap-cancel="1">✕ 关闭</button>
          </div>
        </div>`;
      }
      if (d.item) {
        const it = d.item;
        const dTitle = it.beat || it.name || '草稿预览';
        const dSub = buildCardSubtitle(it);
        const previewTags = it.director ? [effectiveSeqPrompt(it, b, gapIdx)] : it.tags || [];
        const dTagsHtml = sequenceUniqueTags(previewTags, new Set(sequenceTagParts(b.shared).map(norm))).map(t => {
          const zh = state.zhMap.get(norm(t));
          return `<span class="tag-chip delta" title="${esc(zh || t)}">${esc(t)}${zh ? `<small>${esc(zh)}</small>` : ''}</span>`;
        }).join('');
        return `<div class="gap-draft-card is-preview" data-gap-draft>
          <div class="gap-draft-head">
            <span class="gap-draft-badge">草稿预览 · ${esc(whereTxt)}</span>
            <strong class="step-title">${esc(dTitle)}</strong>
            ${d.model ? `<span class="badge">${esc(d.model)}</span>` : ''}
          </div>
          ${dSub ? `<p class="step-sub">${esc(dSub)}</p>` : ''}
          ${renderTagFold(it, dTagsHtml + renderCardLoraChip(it, b))}
          ${cardNoteForDisplay(it) ? `<div class="step-note">${esc(cardNoteForDisplay(it))}</div>` : ''}
          ${it.shotConflict ? `<div class="shot-conflict-warn">⚠ ${esc(it.shotConflict)}</div>` : ''}
          <div class="gap-draft-bar">
            <input type="text" id="gap-draft-input" value="${esc(d.hint || '')}" placeholder="不满意？写下修改方向点「↻ 重写」，或点「🎲 换一版」…">
            <button type="button" class="primary mini" data-gap-accept="1">✓ 确定保留</button>
            <button type="button" class="mini" data-gap-run="1">↻ 重写</button>
            <button type="button" class="mini" data-gap-reroll="1">🎲 换一版</button>
            <button type="button" class="mini" data-gap-cancel="1">✕ 不要了</button>
          </div>
        </div>`;
      }
    }
    return `<div class="seq-gap-row">
      <div class="seq-gap-btns">
        <button type="button" class="gap-btn" data-gap-open="${gapIdx}" title="${esc(plusTitle)}">${esc(plusLabel)}</button>
        ${isDirector(b) ? '' : `<button type="button" class="gap-btn ai" data-gap-ai="${gapIdx}" title="让 AI 结合上下文自动构思补一帧">✨ AI补</button>`}
      </div>
    </div>`;
  };

  const parts = [];
  let cardSlotOpen = false;
  const endCardSlot = () => {
    if (!cardSlotOpen) return;
    parts.push('</div>');
    cardSlotOpen = false;
  };
  const appendGapSlot = (idx, label, title) => {
    if (state.gapDraft?.kind === kind && state.gapDraft.gapIndex === idx) endCardSlot();
    parts.push(renderGapSlot(idx, label, title));
  };
  let draftNumber = 0;
  const storyGap = (idx, label, title) => {
    const rows = storyDraftRows(b).filter(d => !d.hidden && draftGapIndex(d, items) === idx);
    const transient = state.gapDraft;
    for (const d of rows) {
      endCardSlot();
      ++draftNumber;
      if (transient?.kind === 'story' && transient.gapIndex === idx && transient.storyDraftId === d.id) {
        appendGapSlot(idx, label, title);
      } else {
        if (draftNumber > 1 || idx > 0) parts.push('<div class="seq-gap-row"><button type="button" class="gap-btn" data-add-before-draft="' + esc(d.id) + '">＋ 插入一镜</button></div>');
        parts.push(renderStoryDraftCard(d, isDirector(b) ? idx + draftNumber : draftNumber));
      }
    }
    if (!rows.some(d => d.id === transient?.storyDraftId)) appendGapSlot(idx, label, title);
  };
  if (kind === 'story' && items.length) {
    storyGap(0, '＋ 前面补段', '添加开场草稿');
  }
  items.forEach((item, idx) => {
    endCardSlot();
    parts.push('<div class="seq-card-slot">');
    cardSlotOpen = true;
    if (item.dialogueBlank) {
      parts.push(`<article class="step-card" data-idx="${idx}"><div class="step-head"><strong>卡片 ${idx + 1}</strong><div class="card-actions"><button type="button" class="mini" data-act="revise" data-idx="${idx}">✎ AI 对话</button><button type="button" class="mini" data-act="del" data-idx="${idx}" aria-label="移除空白卡">×</button></div></div></article>`);
    } else parts.push(renderSequenceResultCard(item, idx, b, { number: idx + 1 + (isDirector(b) ? draftNumber : 0) }));

    if (kind === 'story' && idx < items.length - 1) {
      storyGap(idx + 1, '＋ 补一段', '插入一张草稿');
    }
  });
  if (kind === 'story') {
    storyGap(items.length, items.length ? '＋ 后面补段' : '＋ 加一镜', '添加一张草稿');
  } else {
    appendGapSlot(items.length, '＋ 加一张', '写一句要在末尾追加的场景画面');
  }
  endCardSlot();

  if (activePsSelect && stream.contains(activePsSelect.wrap)) closeThemedSelect();
  const openExpression = stream.querySelector('details.card-expression[open]')?.dataset.expressionKey;
  stream.innerHTML = '<div class="seq-card-grid">' + parts.join('') + '</div>';
  stream.querySelectorAll('select:not([data-ps-enhanced])').forEach(enhanceThemedSelect);
  if (openExpression) {
    const panel = [...stream.querySelectorAll('.card-expression')].find(el => el.dataset.expressionKey === openExpression);
    if (panel) panel.open = true;
  }
  if (items.some(it => it.pendingJob?.startedAt && !it.pendingJob.queued)) ensureTimerTicker();
  syncSeqStopBtn();
}

function syncSeqStopBtn() {
  const stopBtn = $('#seq-stop-comfy');
  if (!stopBtn) return;
  const b = currentSeqBucket();
  const hasPending = (b?.items || []).some(it => !!it?.pendingJob);
  const manual = manualMode();
  const manualPending = manual && (manualImageBatch || manualRows().some(row => row.result?.pendingJob));
  const active = Boolean(state.comfyRunning || hasPending || manualPending);
  stopBtn.disabled = manual && !active;
  stopBtn.hidden = !active;
}

function syncIdeaSaveButton() {
  const btn = $('#seq-idea-save');
  if (!btn) return;
  const idea = $('#seq-idea')?.value?.trim() || '';
  const starred = Boolean(idea && (state.history?.starredIdeas || []).includes(idea));
  btn.textContent = starred ? '★' : '☆';
  btn.classList.toggle('on', starred);
  btn.title = starred ? '已收藏，点击取消收藏' : '收藏这条灵感到置顶列表';
}

function renderIdeaPopover() {
  const pop = $('#seq-idea-pop');
  if (!pop) return;
  const key = state.page === 'para' ? 'ideaPara' : 'ideaStory';
  const hist = state.history?.[key] || [];
  const starred = state.history?.starredIdeas || [];
  const starSet = new Set(starred);

  const starRows = starred.length
    ? starred.map(t => `
      <div class="pop-item">
        <button type="button" class="pop-pick" data-idea-pick="${esc(t)}" title="${esc(t)}">${esc(t)}</button>
        <button type="button" class="pop-act on" data-idea-star="${esc(t)}" title="取消收藏">★</button>
      </div>`).join('')
    : '<div class="muted small pop-empty">点输入框或历史记录旁的 ☆ 即可置顶收藏</div>';

  const histRows = hist.length
    ? hist.map(t => {
      const isStar = starSet.has(t);
      return `
        <div class="pop-item">
          <button type="button" class="pop-pick" data-idea-pick="${esc(t)}" title="${esc(t)}">${esc(t)}</button>
          <button type="button" class="pop-act${isStar ? ' on' : ''}" data-idea-star="${esc(t)}" title="${isStar ? '取消收藏' : '收藏'}">${isStar ? '★' : '☆'}</button>
          <button type="button" class="pop-act del" data-idea-del="${esc(t)}" title="删除这条历史">✕</button>
        </div>`;
    }).join('')
    : '<div class="muted small pop-empty">暂无最近输入历史</div>';

  pop.innerHTML = `
    <div class="pop-sec-head"><span>★ 已收藏灵感 (${starred.length})</span></div>
    ${starRows}
    <div class="pop-sec-head">
      <span>🕒 最近输入历史 (${hist.length})</span>
      ${hist.length ? '<button type="button" class="pop-clear" data-idea-clear-hist>清空历史</button>' : ''}
    </div>
    ${histRows}`;
}

// History is a snapshot. Positions can change independently on the live board.
function historyCardRef(kind, owner, item) {
  if (!owner?.batchId || !item) return null;
  const director = kind === 'story' && owner.storyBoardCreatedBlank === true;
  const idOf = it => director ? it?.director?.id : it?.historyCardId;
  const cardId = idOf(item);
  if (typeof cardId !== 'string' || !cardId.trim()) return null;
  return { kind, owner, batchId: owner.batchId, item, director, cardId, idOf };
}

function syncBatchItemToHistory(ref) {
  if (!ref) return;
  const { kind, owner, batchId, item, director, cardId, idOf } = ref;
  const key = kind === 'para' ? 'paraBatches' : 'storyBatches';
  const live = () => owner.batchId === batchId && idOf(item) === cardId &&
    owner.items?.includes(item) && owner.items.filter(it => idOf(it) === cardId).length === 1;
  if (!live()) return;
  const patch = {
    imgUrl: item.imgUrl || '',
    imgMeta: item.imgMeta || null,
    firstPassResult: item.firstPassResult || null,
    up: item.up ? { ...item.up } : {},
    upMeta: item.upMeta ? { ...item.upMeta } : {},
    statusText: item.statusText || '',
    statusTone: item.statusTone || '',
    imgVisible: Boolean(item.imgVisible),
    imageHistory: item.imageHistory || [],
    expressionSetting: item.expressionSetting || 'keep',
    ...(item.expressionFollowStrength ? { expressionFollowStrength: item.expressionFollowStrength } : {}),
    expressionFromPool: item.expressionFromPool === true,
    seedLocked: Boolean(item.seedLocked),
    lockedSeed: validImageSeed(item.lockedSeed),
  };
  const body = JSON.stringify({ kind, batchId, director, cardId, patch });
  historyWrite = historyWrite.catch(() => { }).then(async () => {
    if (!live()) return;
    const findCard = () => {
      const batches = (state.history?.[key] || []).filter(b => b.id === batchId);
      if (batches.length !== 1 || (batches[0].boardType === 'director') !== director) return;
      const matches = batches[0].items?.filter(it => idOf(it) === cardId);
      if (matches?.length === 1) return matches[0];
    };
    // Insertions into an existing workspace do not own a slot in the original batch.
    if (!findCard()) return;
    const saved = await api('/api/history/card', { method: 'POST', body });
    const local = findCard();
    if (saved?.applied && local) Object.assign(local, JSON.parse(body).patch);
  }).catch(() => toast('历史未同步，当前卡仍保留在工作区。请确认服务与页面版本一致。', true));
}

let directorBatch = null;
function directorExpression(b, draft) {
  return draft?.expressionSetting || seedCardExpression({}, { ...snapshotExpressionDefaults(b), expressionRandom: false }).expressionSetting;
}
async function translateDirectorDraft(b, draft, gap, hint, signal) {
  const { presets, sharedPresets, sharedTags, cardTags, ready } = directorInputs(b, draft, gap, hint);
  if (!ready) throw new Error('请填写这一镜的内容或选择预设');
  const manual = !!draft?.charIds?.length;
  const characters = (manual ? draft.charIds : b.charIds || []).map(id => state.charById.get(id)).filter(Boolean);
  if (manual && characters.length !== draft.charIds.length) throw new Error('所选角色已不可用，请重新选角');
  const expressionState = draft?.expressionSetting ? { expressionSetting: draft.expressionSetting } :
    seedCardExpression({}, snapshotExpressionDefaults(b));
  const res = await api('/api/ai/insert-step', {
    method: 'POST', signal, body: JSON.stringify({
      director: true, kind: 'story', hint, modelChoice: currentModelChoice(), target: b.target, rating: b.rating,
      frame: draft?.frame || '', angle: draft?.angle || '', ...cardFocusPayload(draft, b.rating),
      presets, sharedPresets, sharedTags, cardTags, characters, explicitCast: manual,
      charOutfits: Object.fromEntries(characters.map(c => [c.id, b.charOutfits?.[c.id] ?? 0])),
      charAccessories: b.charAccessories, continuity: b.items[gap - 1]?.continuity,
    })
  });
  if (!res.item?.director) throw new Error('当前服务尚未加载导演台，请重载服务后重试');
  res.item.director.id = draft?.id || crypto.randomUUID();
  Object.assign(res.item, expressionState);
  if (draft?.expressionFollowStrength) res.item.expressionFollowStrength = draft.expressionFollowStrength;
  return res;
}

function retainSequenceStep(b, d) {
  const insertAt = Math.max(0, Math.min(b.items.length, d.gapIndex));
  if (d.kind === 'story') {
    const rows = storyDraftRows(b);
    const pos = rows.findIndex(row => row.id === d.storyDraftId);
    rows.forEach((row, i) => {
      if (row.at > insertAt || (row.at === insertAt && (pos < 0 || i > pos))) row.at++;
    });
    if (pos >= 0) rows.splice(pos, 1);
  }
  const item = { ...d.item, locked: false };
  if (!b.storyBoardCreatedBlank) item.historyCardId = crypto.randomUUID();
  b.items.splice(insertAt, 0, item.director || item.expressionSetting ? item : seedCardExpression(item, snapshotExpressionDefaults(b)));
  if (b.storyBoardCreatedBlank) { void archiveDirectorStory(b); syncDirectorNewButton(); }
  if (state.reviseTargetIdx >= insertAt) state.reviseTargetIdx++;
  scheduleWorkspaceSave();
  return insertAt;
}

async function generateDirectorDrafts(b) {
  if (directorBatch) return;
  if (state.gapDraft?.kind === 'story') return toast('请先保留或关闭当前单镜预览');
  const rows = storyDraftRows(b).filter(d => !d.hidden).sort((a, z) => draftGapIndex(a, b.items) - draftGapIndex(z, b.items));
  const pending = rows.filter(d => directorDraftStatus(b, d) !== '待填写');
  const status = $('#director-progress');
  if (!pending.length) {
    status.textContent = rows.length ? '请填写镜头内容或选择预设' : '已全部生成';
    return;
  }
  const ctl = directorBatch = new AbortController();
  const button = $('#seq-generate');
  button.disabled = true;
  $('#seq-count').disabled = true;
  $('#seq-cards').inert = true;
  try {
    for (const draft of pending) {
      const gap = draftGapIndex(draft, b.items);
      const number = shotNumberAt(b, gap, draft);
      delete draft.error;
      status.textContent = '正在生成第 ' + number + ' 镜提示词…';
      try {
        const res = await translateDirectorDraft(b, draft, gap, (draft.hint || '').trim(), ctl.signal);
        if (ctl.signal.aborted || b !== currentSeqBucket()) return;
        retainSequenceStep(b, { kind: 'story', gapIndex: gap, storyDraftId: draft.id, item: res.item });
        renderSeqCards();
        renderReviseDrawer();
      } catch (err) {
        if (ctl.signal.aborted) return;
        draft.error = err.message;
        status.textContent = '第 ' + number + ' 镜失败，点击生成全部分镜可从这里继续';
        renderSeqCards();
        return;
      }
    }
    const blanks = rows.length - pending.length;
    status.textContent = '已生成 ' + pending.length + ' 镜提示词' + (blanks ? '，还有 ' + blanks + ' 镜待填写' : '');
  } finally {
    directorBatch = null;
    button.disabled = false;
    $('#seq-count').disabled = false;
    $('#seq-cards').inert = false;
  }
}

async function handleGenerateSequence() {
  const b = currentSeqBucket();
  if (isDirector(b)) return generateDirectorDrafts(b);
  const kind = state.page === 'para' ? 'para' : 'story';
  if (state.gapDraft?.kind === kind) {
    state.gapAbort?.abort();
    state.gapDraft = null;
  }
  const idea = $('#seq-idea').value.trim();
  /* 不写 idea 也允许生成：池子的作用就是填空。
     以前这里硬拦「请先输入灵感或场景描述」，等于把池子最有价值的用法挡在门外。
     idea 为空时由后端 detectIdea 全部走 legacy 分支，姿态 / 服装 / 场景 / 机位全部由池子填。 */
  b.idea = idea;
  const expressions = snapshotExpressionDefaults(b);
  const btn = $('#seq-generate');
  const prevText = btn.textContent;
  btn.disabled = true;
  btn.textContent = '生成中…';

  try {
    const characters = (b.charIds || []).map(id => state.charById.get(id)).filter(Boolean);
    const presetApplyMode = getSeqPresetApplyMode(b);
    const presets = presetApplyMode === 'by-group' ? [] : selectedPresetsOrThrow(b);
    const groupProjection = presetApplyMode === 'by-group' ? buildPresetGroupsForRequest(b) : { groups: [], warnings: [] };
    const presetGroups = groupProjection.groups;
    if (groupProjection.warnings.length) toast(`${groupProjection.warnings[0]}${groupProjection.warnings.length > 1 ? `等 ${groupProjection.warnings.length} 条` : ''}`, true);
    const endpoint = kind === 'para' ? '/api/ai/parallel' : '/api/ai/storyline';
    const payload = {
      idea,
      ...expressions,
      modelChoice: currentModelChoice(),
      ...parallelCharPrefs(kind, b),
      steps: kind === 'story' ? Number($('#seq-count').value) : undefined,
      count: kind === 'para' ? Number($('#seq-count').value) || 4 : undefined,
      rating: b.rating,
      dims: activeSeqDims(b),
      shotMode: getSeqShotMode(b),
      ...(['xcu', 'ecu'].includes(getSeqShotMode(b)) ? { closeFocus: normalizeCloseFocus(b[closeFocusBucketKey(getSeqShotMode(b))], b.rating) } : {}),
      shotScope: getSeqShotScope(b),
      shotAngle: getSeqShotMode(b) === 'off' ? '' : String(b.shotAngle || ''),
      shotCustom: getSeqShotMode(b) === 'custom' ? normalizeLocalIdea(b.shotCustom) : '',
      angleCustom: getSeqShotMode(b) !== 'off' && b.shotAngle === 'custom' ? normalizeLocalIdea(b.angleCustom) : '',
      target: b.target,
      complexity: b.complexity,
      orient: b.orient,
      cast: b.cast,
      sceneStrategy: $('#seq-scene-strategy')?.value || 'idea',
      sceneCustomText: $('#seq-scene-strategy')?.value === 'custom' ? normalizeLocalIdea(b.sceneCustomText) : '',
      fixScene: !!$('#seq-fix-scene')?.checked,
      scenePools: getSeqScenePools(),
      randomScene: !['idea', 'specified', 'custom'].includes($('#seq-scene-strategy')?.value || 'idea'),
      clothStrategy: enforceClothRating(b),
      scenePoolKey: enforceClothRating(b) === 'scene' ? String(b.scenePoolKey || '') : undefined,
      ignoreCloth: !['keep', 'idea'].includes(enforceClothRating(b)),
      clothFromPreset: enforceClothRating(b) === 'random',
      clothSpread: b.clothSpread,
      characters,
      charOutfits: b.charOutfits || {},
      charAccessories: b.charAccessories || {},
      presets,
      presetApplyMode,
      presetGroups,
      presetNames: (b.presetIds || []).map(id => state.presetById.get(id)?.name || ''),
      ...(b.strictPreset === true && (presets.length || presetGroups.length) ? { strictPreset: true, strictPresetOverrides: b.strictPresetOverrides || {} } : {}),
      /* 生成分镜时也要把 LoRA 配置传给后端 —— 后端靠它读「勾了哪些姿势 LoRA」，
         按顺序分配到每张卡（N 个 LoRA 就 N 张卡各一个），并注入对应触发词。
         不传的话 readPoseLoras 永远是空，三张卡 poseLora 全 null，触发词也不会有。 */
      loraConfig: getLoraState(),
    };
    const res = await api(endpoint, { method: 'POST', body: JSON.stringify(payload) });
    b.shared = res.shared || '';
    const newItems = (kind === 'para' ? res.items : res.steps) || [];
    const lockedMap = new Map((b.items || []).map((it, idx) => it.locked && !it.dialogueCardId ? [idx, it] : null).filter(Boolean));
    const dialogueCards = kind === 'para' ? (b.items || []).filter(it => it.dialogueCardId) : [];
    b.items = newItems.map((it, idx) => {
      const card = lockedMap.get(idx) || seedCardExpression(it, expressions, {idea,shared:res.shared});
      card.historyCardId = crypto.randomUUID();
      return card;
    });
    b.items.push(...dialogueCards);
    b.genLabel = res.mode === 'llm' ? `AI · ${res.model}` : '本地模板生成';
    const batchId = Date.now();
    b.batchId = batchId;
    const batch = {
      id: batchId, createdAt: new Date().toISOString(), idea, shared: b.shared,
      items: structuredClone(b.items), genLabel: b.genLabel
    };
    historyWrite = historyWrite.catch(() => { }).then(async () => {
      state.history = await api('/api/history', {
        method: 'POST', body: JSON.stringify({ action: 'push-batch', kind, batch }),
      });
      updateBatchCount();
    }).catch(() => toast('历史批次暂未写入，当前卡仍保留在工作区。', true));
    if (res.fallbackReason) toast(`所选 AI 暂不可用，已切换本地模板（${res.fallbackReason}）`, true);
    else toast(`已用 ${res.model} 生成 ${b.items.length} 条`);

    state.reviseTargetIdx = b.items.length ? 0 : -1;
    renderSeqCards();
    renderReviseDrawer();
    await scheduleWorkspaceSave(true);

    await historyWrite;

    await api('/api/history', {
      method: 'POST',
      body: JSON.stringify({ action: 'push-idea', kind, idea }),
    }).then(h => { state.history = h; }).catch(() => { });
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = prevText;
  }
}

function kumiExplicitCardFraming(b, idx) {
  const chosen = getSeqShotMode(b);
  const matchesScope = getSeqShotScope(b) === 'all' || Number(getSeqShotScope(b)) === idx + 1;
  const tags = [];
  const size = { ecu: 'extreme close-up', cu: 'close-up', ub: 'upper body', cw: 'cowboy shot', fb: 'full body' }[chosen];
  if (size && matchesScope) tags.push(size);
  if (chosen !== 'off' && (chosen === 'auto' || matchesScope) && b.shotAngle && b.shotAngle !== 'custom') tags.push(b.shotAngle);
  const idea = String(b.idea || '');
  const intended = [
    [/正面|正拍|\bfrom front\b/i, 'from front'], [/侧面|侧拍|\bfrom side\b/i, 'from side'],
    [/背面|背拍|\bfrom behind\b/i, 'from behind'], [/仰拍|正下方|\bfrom below\b/i, 'from below'],
    [/俯拍|\bfrom above\b/i, 'from above'], [/大特写|extreme close[- ]up/i, 'extreme close-up'],
    [/(?<!大)特写|(?<!extreme )\bclose[- ]up\b/i, 'close-up'], [/全身|\bfull body\b/i, 'full body'],
    [/半身|\bupper body\b/i, 'upper body'], [/七分身|\bcowboy shot\b/i, 'cowboy shot'],
  ];
  for (const [re, val] of intended) if (re.test(idea)) tags.push(val);
  return [...new Set(tags)];
}

function legacyPoseStack(item, config) {
  if (!item || item.poseLora !== undefined || item.presetPoseLora?.file || item.presetPoseLocked || item.scopedPresetPoseLocked) return null;
  const names = new Map();
  for (const row of config?.styleList || []) {
    if (row?.category !== 'pose' || row.on === false || (row.strength != null && Number(row.strength) === 0)) continue;
    const file = bareLoraName(row.file);
    if (file) names.set(file.toLowerCase(), String(row.label || file));
  }
  if (names.size < 2) return null;
  return { key: JSON.stringify([...names.keys()].sort()), names: [...names.values()] };
}

async function confirmLegacyPoseStacks(stacks, count = 1) {
  if ($('#modal-confirm')?.open) { toast('请先关闭当前弹窗，再试一次。', true); return false; }
  const names = [...new Set(stacks.flatMap(stack => stack.names))];
  return uiConfirm({
    title: '多个姿势 LoRA 将叠加',
    message: count === 1 ? '有一张卡没有单独指定姿势，将使用当前勾选的多个姿势 LoRA。' : `有 ${count} 张卡没有单独指定姿势，将使用当前勾选的多个姿势 LoRA。`,
    sub: `${names.join('、')}。要只用一个，取消后去 LoRA 设置取消其他姿势勾选。`,
    okText: '继续叠加', danger: false,
  });
}

async function runSingleComfy(idx, batchAbort = null, targetKind = null, preparedWorkflow = null, targetBucket = null, approvedPoseStacks = null) {
  const kind = targetKind || (state.page === 'para' ? 'para' : 'story');
  const b = targetBucket || (kind === 'para' ? state.workspace.para : state.workspace.story);
  const item = b.items?.[idx];
  if (!item || item.dialogueBlank) return;
  const historyRef = historyCardRef(kind, b, item);
  if (item.closeFocus?.adultAnatomy && !adultAnatomyFocusAllowed(b.rating, (b.charIds || []).map(id => state.charById.get(id)), b.idea)) {
    if (!batchAbort) toast('该极特写对象仅适用于成人角色和成人档位。', true);
    return;
  }
  if (item.pendingJob || item.presetPoseLoraChecking) {
    if (!batchAbort) toast('当前卡片正在出图或排队中');
    return;
  }

  const renderOptions = preparedWorkflow?.renderOptions || { frame: b.renderFrame, fastOutput: fastModeFor('seq') };
  const kumiSolo = false;
  if (isKumiPose(item.poseLora?.file)) {
    toast('\u65e7 Kumi LoRA \u5361\u5df2\u505c\u7528\uff0c\u8bf7\u9009\u81ea\u5b9a\u4e49\u91cc\u7684\u7eaf\u63d0\u793a\u8bcd\u9884\u8bbe\u540e\u91cd\u65b0\u751f\u6210\u5361\u7247');
    return;
  }
  // Use the same snapshot for the displayed warning and the eventual submission.
  const legacyConfig = item.poseLora === undefined && !item.presetPoseLora?.file ? loraStateForItem(item, b) : null;
  const poseStack = legacyPoseStack(item, legacyConfig);
  if (poseStack && !approvedPoseStacks?.has(poseStack.key)) {
    if (!await confirmLegacyPoseStacks([poseStack])) { batchAbort?.abort(); return; }
    if (batchAbort?.signal.aborted || b.items?.[idx] !== item || item.pendingJob || item.presetPoseLoraChecking) return;
    approvedPoseStacks?.add(poseStack.key);
  }
  const cardSeed = seedForCard(item, undefined);
  const renderCast = item.director || ((item.parallelCharacterStack || item.assignedCharacterName) && item.charIds?.length) ? item : b;
  const activeCharLoras = b.manualActiveCharLoras || buildActiveCharLoras(renderCast);
  const expression = applySequenceExpression(sequenceDraftFramedPrompt(item, b, idx), item, b);
  const camera = cameraPromptOptions(item, expression, b);
  const submittedExpression = { label: expression.label || '', tags: expression.tags || [] };
  let checkedWorkflow = preparedWorkflow;
  const binding = submissionPoseBinding(item);
  if (item.presetPoseLora?.file) {
    item.presetPoseLoraChecking = true;
    let failure = '';
    try {
      const local = await api('/api/loras');
      const configured = (getLoraState().styleList || []).find(row => row?.category === 'pose' && bareLoraName(row.file).toLowerCase() === bareLoraName(binding.file).toLowerCase());
      if (!configured) {
        failure = '姿势 LoRA 已从配置中移除';
      } else if (binding.adultOnly && !['r18', 'r18p'].includes(b.rating)) {
        failure = '\u8fd9\u4e2a\u59ff\u52bf LoRA \u53ea\u5728\u6210\u4eba\u6863\u4f7f\u7528';
      } else if (!local.ok || !(local.loadableLoras ?? local.loras ?? []).some(file => bareLoraName(file).toLowerCase() === bareLoraName(binding.file).toLowerCase())) {
        failure = '本机找不到绑定的 LoRA 文件';
      } else {
        binding.trigger = String(configured.trigger || '');
        checkedWorkflow ||= await prepareComfyWorkflow(b.workflow, getWorkflowOverrides(b.workflow));
        const config = loraStateForItem({ ...item, presetPoseLora: binding, presetPoseLoraStatus: 'pending' }, b);
        const graph = buildComfySubmissionGraph(checkedWorkflow, {
          positive: expression.text, closeFocus: camera.closeFocus, cameraCustom: camera.cameraCustom, sceneCustom: camera.sceneCustom, negative: item.neg || 'lowres, bad anatomy, extra fingers',
          seed: cardSeed, orient: b.orient, loraConfig: config,
          activeCharLoras, gellyContext: gellyRenderContext(b, item),
        });
        const want = bareLoraName(binding.file).toLowerCase();
        const strength = Number(binding.strength);
        const active = Object.values(graph).some(node => {
          if (/^LoraLoader/i.test(node?.class_type || '') && bareLoraName(node.inputs?.lora_name).toLowerCase() === want) {
            return Math.abs(Number(node.inputs?.strength_model) - strength) < 0.001;
          }
          if (/power\s*lora/i.test(node?.class_type || '')) return Object.values(node.inputs || {}).some(slot =>
            slot?.on && bareLoraName(slot.lora).toLowerCase() === want && Math.abs(Number(slot.strength) - strength) < 0.001);
          return false;
        });
        if (!active) failure = '当前工作流未挂入该 LoRA，可能与模型不兼容';
      }
    } catch (err) { failure = `工作流或文件核对失败：${err.message}`; }
    item.presetPoseLoraChecking = false;
    item.presetPoseLoraStatus = failure ? 'unavailable' : 'ready';
    if (failure) {
      item.presetPoseLoraMessage = `${failure}；本卡只按动作词出图`;
      toast(item.presetPoseLoraMessage, true);
    }
    renderSeqCards();
  }
  const ctl = new AbortController();
  const forwardBatchAbort = () => ctl.abort(batchAbort.signal.reason);
  if (batchAbort?.signal.aborted) return;
  batchAbort?.signal.addEventListener('abort', forwardBatchAbort, { once: true });
  cardRenderControllers.set(item, ctl);
  state.activeAborts.add(ctl);
  const startedAt = Date.now();
  item.statusText = '正在提交排队…';
  item.statusTone = 'queued';
  item.pendingJob = { promptId: '', mode: 'render', startedAt, activeStartedAt: 0, queued: true, label: item.statusText };
  renderSeqCards();
  try {
    const out = await runComfyPrompt({
      workflowName: checkedWorkflow?.workflowName ?? b.workflow,
      preparedWorkflow: checkedWorkflow,
      ...renderOptions,
      workflowOverrides: checkedWorkflow ? null : getWorkflowOverrides(b.workflow),
      kumiSolo,
      gellyContext: gellyRenderContext(b, item),
      positive: sequenceCameraPrompt(expression.text, camera),
      closeFocus: camera.closeFocus,
      cameraCustom: camera.cameraCustom,
      sceneCustom: camera.sceneCustom,
      negative: item.neg || 'lowres, bad anatomy, extra fingers',
      seed: cardSeed,
      orient: b.orient,
      /* 姿势 LoRA 按卡片生效：这张卡绑了哪个就只挂哪个，其余姿势类 LoRA 全部剔除。
         否则 styleList 里所有勾选的姿势 LoRA 会被挂到每一张图上，三张图姿态全被锁死。
         item.poseLora 为空（没勾 / 超出数量）时，行为与改动前完全一致。 */
      loraConfig: legacyConfig || loraStateForItem({ ...item, presetPoseLora: binding }, b),
      activeCharLoras,
      signal: ctl.signal,
      onPromptId: async (promptId, initialQueue, submission) => {
        if (item.presetPoseLoraStatus === 'ready') item.presetPoseLoraStatus = 'loaded';
        item.pendingJob = { promptId, mode: 'render', expression: submittedExpression, primarySeed: validImageSeed(submission?.primarySeed), startedAt, activeStartedAt: 0, queued: true, label: '正在排队出图…' };
        applyComfyQueueStatus(item, initialQueue, '正在生成图片…', '正在排队出图');
        renderSeqCards();
        await scheduleWorkspaceSave(true);
      },
      onProgress: qs => {
        if (ctl.signal.reason === cancelledCardQueue) return;
        applyComfyQueueStatus(item, qs, '正在生成图片…', '正在排队出图');
        renderSeqCards();
      },
    });
    if (ctl.signal.reason === cancelledCardQueue) return;
    const elapsed = formatElapsed(Date.now() - (item.pendingJob?.activeStartedAt || startedAt));
    const vis = !state.settings?.hideImagesByDefault;
    recordBaseImage(item, out, out.meta?.primarySeed, submittedExpression);
    item.pendingJob = null;
    item.imgUrl = out.imageUrl;
    item.imgMeta = out.meta;
    item.imgVisible = vis;
    item.up = {}; item.upMeta = {};
    item.firstPassResult = null;
    item.statusTone = 'done';
    item.statusText = vis ? `出图完成（用时 ${elapsed}）` : `出图完成（用时 ${elapsed} · 默认隐藏，点「🖼 预览」查看）`;
    renderSeqCards();
    if (item.firstPassResult) await refineExistingResult(item, item.firstPassResult, ctl, renderSeqCards);
    scheduleWorkspaceSave();
    syncBatchItemToHistory(historyRef);
  } catch (err) {
    if (ctl.signal.reason === cancelledCardQueue) return;
    item.pendingJob = null;
    item.statusTone = 'err';
    item.statusText = '出图失败：' + err.message;
    renderSeqCards();
    scheduleWorkspaceSave();
    toast(err.message, true);
  } finally {
    batchAbort?.signal.removeEventListener('abort', forwardBatchAbort);
    if (cardRenderControllers.get(item) === ctl) cardRenderControllers.delete(item);
    state.activeAborts.delete(ctl);
    syncSeqStopBtn();
  }
}

async function runSingleUpscale(idx, mode, b = sequenceResultBucket()) {
  const kind = state.page === 'para' ? 'para' : 'story';
  const item = b.items?.[idx];
  const historyRef = historyCardRef(kind, b, item);
  if (!item?.imgUrl) return toast('请先出图生成原图后再放大', true);
  if (item.pendingJob) return toast('当前卡片正在出图或排队中');
  if (mode === 'clean' && item.up?.clean) return openLightbox(item.up.clean, '清晰图', item.upMeta?.clean, '', { bucket: b, item });

  const ctl = new AbortController();
  state.activeAborts.add(ctl);
  const startedAt = Date.now();
  item.statusTone = 'queued';
  item.statusText = `正在准备 ${upscaleJobLabel(mode)}…`;
  item.pendingJob = { promptId: '', mode, startedAt, activeStartedAt: 0, queued: true, label: item.statusText };
  renderSeqCards();
  let upActiveLabel = `正在 ${upscaleJobLabel(mode)}…`;
  const upQueuedPrefix = `正在排队 ${upscaleJobLabel(mode)}`;
  try {
    const out = await upscaleComfyImage({
      srcUrl: item.imgUrl,
      srcMeta: item.imgMeta,
      srcName: item.imgMeta?.filename || 'input.png',
      mode,
      signal: ctl.signal,
      statusCb: msg => {
        item.statusText = msg;
        if (item.pendingJob) item.pendingJob.label = msg;
        renderSeqCards();
      },
      onPromptId: async (promptId, dims, initialQueue) => {
        upActiveLabel = `正在 ${upscaleJobLabel(mode)}${dims?.tw ? ` → ${dims.tw}×${dims.th}` : ''}…`;
        item.pendingJob = { promptId, mode, startedAt, activeStartedAt: 0, queued: true, label: upActiveLabel, dims };
        applyComfyQueueStatus(item, initialQueue, upActiveLabel, upQueuedPrefix);
        renderSeqCards();
        await scheduleWorkspaceSave(true);
      },
      onProgress: qs => {
        applyComfyQueueStatus(item, qs, upActiveLabel, upQueuedPrefix);
        renderSeqCards();
      },
    });
    const elapsed = formatElapsed(Date.now() - (item.pendingJob?.activeStartedAt || startedAt));
    item.pendingJob = null;
    item.up = item.up || {};
    item.up[mode] = out.imageUrl;
    item.upMeta = item.upMeta || {};
    item.upMeta[mode] = out.meta;
    item.statusTone = 'done';
    item.statusText = `${upscaleJobLabel(mode)}完成（${out.w || '?'}×${out.h || '?'} · 用时 ${elapsed}）`;
    renderSeqCards();
    scheduleWorkspaceSave();
    syncBatchItemToHistory(historyRef);
    toast(`${upscaleJobLabel(mode)}完成`);
  } catch (err) {
    item.pendingJob = null;
    item.statusTone = 'err';
    item.statusText = '放大失败：' + err.message;
    renderSeqCards();
    scheduleWorkspaceSave();
    toast(err.message, true);
  } finally {
    state.activeAborts.delete(ctl);
    syncSeqStopBtn();
  }
}

async function runBatchComfy() {
  const kind = state.page === 'para' ? 'para' : 'story';
  const b = currentSeqBucket();
  if (!b.items?.some(it => it && !it.dialogueBlank) || state.comfyRunning) return;
  state.comfyRunning = true;
  const batchAbort = new AbortController();
  state.activeAborts.add(batchAbort);
  $('#seq-stop-comfy').hidden = false;
  $('#seq-batch-comfy').disabled = true;
  try {
    const overlaps = b.items.flatMap(item => {
      if (!item || item.dialogueBlank || item.pendingJob || item.presetPoseLoraChecking || item.poseLora !== undefined || item.presetPoseLora?.file) return [];
      const stack = legacyPoseStack(item, loraStateForItem(item, b));
      return stack ? [stack] : [];
    });
    if (overlaps.length && !await confirmLegacyPoseStacks(overlaps, overlaps.length)) return;
    if (batchAbort.signal.aborted) return;
    const approvedPoseStacks = new Set(overlaps.map(stack => stack.key));
    const renderOptions = { frame: structuredClone(b.renderFrame || null), fastOutput: fastModeFor('seq') };
    const preparedWorkflow = await prepareComfyWorkflow(b.workflow, getWorkflowOverrides(b.workflow));
    preparedWorkflow.renderOptions = renderOptions;
    for (let i = 0; i < b.items.length; i++) {
      if (batchAbort.signal.aborted) break;
      await runSingleComfy(i, batchAbort, kind, preparedWorkflow, b, approvedPoseStacks);
    }
    if (!batchAbort.signal.aborted) toast('批量出图已结束');
  } catch (err) {
    if (!batchAbort.signal.aborted) toast(err.message, true);
  } finally {
    state.activeAborts.delete(batchAbort);
    state.comfyRunning = false;
    $('#seq-stop-comfy').hidden = true;
    syncSeqStopBtn();
    $('#seq-batch-comfy').disabled = false;
  }
}

const lbState = { zoom: 1, fitW: 0, fitH: 0, dragging: false, moved: false, startX: 0, startY: 0, scrollL: 0, scrollT: 0 };

function syncLightboxFavBtn() {
  const btn = $('#lb-fav-img');
  if (!btn || !state.lightboxPayload) return;
  const ephemeral = String(state.lightboxPayload.url || '').startsWith('blob:');
  btn.hidden = ephemeral;
  if (ephemeral) return;
  const saved = isImageSaved(state.lightboxPayload.url);
  btn.textContent = saved ? '★ 已收藏' : '☆ 收藏图片';
  btn.classList.toggle('on', saved);
}

function applyLightboxZoom(nextZoom, clientX = null, clientY = null) {
  const stage = $('#lb-stage');
  const img = $('#lb-img');
  if (!stage || !img || !img.naturalWidth) return;
  const sw = Math.max(200, stage.clientWidth - 16);
  const sh = Math.max(200, stage.clientHeight - 16);
  const fitRatio = Math.min(sw / img.naturalWidth, sh / img.naturalHeight);
  lbState.fitW = img.naturalWidth * fitRatio;
  lbState.fitH = img.naturalHeight * fitRatio;

  const prevZoom = lbState.zoom;
  const clamped = Math.max(0.5, Math.min(4.0, Number(nextZoom) || 1));
  const isFit = Math.abs(clamped - 1) < 0.04;
  lbState.zoom = isFit ? 1 : clamped;

  let relX = 0.5;
  let relY = 0.5;
  if (clientX != null && clientY != null && prevZoom > 0) {
    const imgRect = img.getBoundingClientRect();
    if (imgRect.width > 0 && imgRect.height > 0) {
      relX = Math.max(0, Math.min(1, (clientX - imgRect.left) / imgRect.width));
      relY = Math.max(0, Math.min(1, (clientY - imgRect.top) / imgRect.height));
    }
  }

  stage.classList.toggle('zoomed', lbState.zoom > 1.02);
  if (isFit) {
    img.style.width = '';
    img.style.height = '';
    stage.scrollLeft = 0;
    stage.scrollTop = 0;
    $('#lb-zoom-badge').textContent = '适配';
    const wzCb = $('#lb-wheel-zoom');
    if (wzCb) wzCb.checked = Boolean(state.settings?.lightboxWheelZoom);
  } else {
    const targetW = Math.round(lbState.fitW * lbState.zoom);
    const targetH = Math.round(lbState.fitH * lbState.zoom);
    img.style.width = targetW + 'px';
    img.style.height = targetH + 'px';
    $('#lb-zoom-badge').textContent = `${Math.round(lbState.zoom * 100)}%`;
    const sRect = stage.getBoundingClientRect();
    const anchorX = clientX != null ? clientX - sRect.left : stage.clientWidth / 2;
    const anchorY = clientY != null ? clientY - sRect.top : stage.clientHeight / 2;
    stage.scrollLeft = Math.max(0, relX * targetW - anchorX);
    stage.scrollTop = Math.max(0, relY * targetH - anchorY);
  }
}

let lbSequence = null;
let lbGallery = null;
let historyBatchGalleries = [];

function nearbyLightboxCard(direction) {
  const items = lbSequence?.bucket.items ?? [];
  const current = items.indexOf(lbSequence?.item);
  if (current < 0) return null;
  for (let idx = current + direction; idx >= 0 && idx < items.length; idx += direction) {
    const item = items[idx];
    const history = baseImageHistory(item);
    if (history.length) return { item, idx, record: history.at(-1) };
  }
  return null;
}

function lightboxVersions() {
  const records = lbSequence ? baseImageHistory(lbSequence.item) : [];
  const index = records.findIndex(row => row.url === state.lightboxPayload?.url);
  return { records, index };
}


function syncLightboxNavigation() {
  if (lbGallery) {
    const items = lbGallery.items || [];
    const index = lbGallery.index;
    const nav = items.length > 1;
    const fromBatch = lbGallery.kind === 'batch';
    $('#lb-nav-scope').hidden = true;
    $('#lb-history-count').hidden = true;
    for (const [id,delta] of [['#lb-card-prev',-1],['#lb-card-next',1]]) {
      const btn = $(id);
      btn.hidden = !nav;
      btn.disabled = !nav || !items[index + delta];
      btn.title = delta < 0 ? '切换到上一张（←）' : '切换到下一张（→）';
      btn.setAttribute('aria-label', btn.title);
    }
    const cardCount = $('#lb-card-count');
    cardCount.hidden = !nav;
    if (nav) cardCount.textContent = (fromBatch ? '批次 ' : '对比 ') + `${index + 1} / ${items.length} · ←/→ 切换`;
    return;
  }
  const items = lbSequence?.bucket.items ?? [];
  const current = items.indexOf(lbSequence?.item);
  const cardNav = current >= 0 && items.length > 1;
  const { records, index } = lightboxVersions();
  const historyAvailable = current >= 0 && records.length > 1;
  const historyMode = lbSequence?.navMode === 'history';
  const historyNav = historyMode && historyAvailable && index >= 0;
  $('#lb-nav-scope').hidden = !cardNav && !historyAvailable;
  $('#lb-mode-history').disabled = !historyAvailable;
  $('#lb-mode-cards').disabled = !cardNav;
  $('#lb-mode-history').setAttribute('aria-pressed', String(historyMode));
  $('#lb-mode-cards').setAttribute('aria-pressed', String(!historyMode));
  const nav = historyMode ? historyNav : cardNav;
  for (const [id, delta] of [['#lb-card-prev', -1], ['#lb-card-next', 1]]) {
    const btn = $(id);
    btn.hidden = !nav;
    btn.disabled = !nav || (historyMode ? !records[index + delta] : !nearbyLightboxCard(delta));
    btn.title = (delta < 0 ? '上一张' : '下一张') + (historyMode ? '本卡历史图' : '卡片最新图');
    btn.setAttribute('aria-label', btn.title);
  }
  const cardCount = $('#lb-card-count');
  cardCount.hidden = !cardNav || historyMode;
  if (cardNav && !historyMode) cardCount.textContent = `卡片 ${current + 1} / ${items.length}`;
  const historyCount = $('#lb-history-count');
  historyCount.hidden = !historyNav;
  if (historyNav) historyCount.textContent = `历史 ${index + 1} / ${records.length}`;
}

function litePreviewBrowserUrl(raw) {
  try {
    const u=new URL(raw,location.href);
    if(u.origin!==location.origin || u.protocol!=="http:" || u.hostname!=="127.0.0.1" || u.username || u.password || u.hash) return "";
    if(/^\/saved-images\/[A-Za-z0-9._-]{3,120}\.(?:png|jpe?g|webp|gif|avif)$/i.test(u.pathname) && !u.search)return u.href;
    if(u.pathname!=="/comfy/view")return "";
    const allowed=new Set(["filename","subfolder","type","localPreview"]);
    for(const k of u.searchParams.keys())if(!allowed.has(k)||u.searchParams.getAll(k).length!==1)return "";
    const file=u.searchParams.get("filename")||"", sub=u.searchParams.get("subfolder")||"", type=u.searchParams.get("type")||"output";
    if(!/\.(?:png|jpe?g|webp|gif|avif)$/i.test(file)||/[\\/:<>"|?*\x00-\x1f]/u.test(file)||/^[. ]|[. ]$/u.test(file))return "";
    if(sub&&(sub.split("/").some(v=>!v||/^[. ]|[. ]$|[\\:<>"|?*\x00-\x1f]/u.test(v))))return "";
    if(!["output","temp","input"].includes(type))return "";
    return u.href;
  } catch{return "";}
}
function showLightboxImage(url, title, meta, prompt, keepView = false) {
  const img = $('#lb-img');
  const stage = $('#lb-stage');
  const missing = $('#lb-history-missing');
  const view = keepView ? { zoom: lbState.zoom, x: stage.scrollLeft, y: stage.scrollTop } : { zoom: 1, x: 0, y: 0 };
  $('#lb-title').textContent = title || '\u56fe\u7247\u9884\u89c8';
  $('#lb-dim').textContent = '\u52a0\u8f7d\u5c3a\u5bf8\u2026';
  $('#lb-open-tab').href = url;
  state.lightboxMeta = meta;
  const current = { url, meta, title: title || 'ComfyUI \u51fa\u56fe', prompt: prompt || '' };
  state.lightboxPayload = current;
  syncLightboxFavBtn();
  syncLightboxNavigation();

  if (!keepView) {
    lbState.zoom = 1;
    img.style.width = '';
    img.style.height = '';
    stage.classList.remove('zoomed', 'panning');
    $('#lb-zoom-badge').textContent = '\u9002\u914d';
  }
  missing.hidden = true;
  img.hidden = false;
  const wzCb = $('#lb-wheel-zoom');
  if (wzCb) wzCb.checked = Boolean(state.settings?.lightboxWheelZoom);
  const loaded = () => {
    if (state.lightboxPayload !== current || !img.naturalWidth) return;
    $('#lb-dim').textContent = `${img.naturalWidth} \u00d7 ${img.naturalHeight}`;
    applyLightboxZoom(view.zoom);
    if (view.zoom > 1.02) {
      stage.scrollLeft = view.x;
      stage.scrollTop = view.y;
    }
  };
  img.onload = loaded;
  img.onerror = () => {
    if (state.lightboxPayload !== current) return;
    $('#lb-dim').textContent = '\u56fe\u7247\u65e0\u6cd5\u52a0\u8f7d';
    img.hidden = true;
    missing.textContent = '图片无法加载';
    missing.hidden = false;
    void historyPreviewMessage(url).then(message => {
      if (state.lightboxPayload === current && img.hidden) missing.textContent = message;
    });
  };
  img.src = url;
  if (img.complete && img.naturalWidth) requestAnimationFrame(loaded);
}

function openLightbox(url, title, meta = null, prompt = '', sequence = null) {
  lbGallery = null;
  const history = sequence?.item ? baseImageHistory(sequence.item) : [];
  const navMode = history.length > 1 && history.some(row => row.url === url) ? 'history' : 'cards';
  lbSequence = sequence?.item ? { ...sequence, changedHistory: false, navMode } : null;
  const dlg = $('#modal-lightbox');
  showLightboxImage(url, title, meta, prompt);
  dlg.showModal();
}

function openGalleryLightbox(items, startIndex = 0, kind = "gallery") {
  const list = Array.isArray(items) ? items.filter(it => it && it.url) : [];
  if (!list.length) return;
  lbSequence = null;
  const idx = Math.max(0, Math.min(list.length - 1, Number(startIndex) || 0));
  lbGallery = { items: list, index: idx, kind };
  const slide = list[idx];
  const dlg = $('#modal-lightbox');
  showLightboxImage(slide.url, slide.title || '图片预览', slide.meta || null, slide.prompt || '');
  dlg.showModal();
  if (kind === 'batch') {
    const stage=$('#lb-stage');
    stage.tabIndex=-1;
    stage.focus({preventScroll:true});
  }
}

function stepLightboxGallery(delta) {
  if (!lbGallery) return;
  const next = lbGallery.index + delta;
  const slide = lbGallery.items?.[next];
  if (!slide) return;
  lbGallery.index = next;
  showLightboxImage(slide.url, slide.title || '图片预览', slide.meta || null, slide.prompt || '', true);
}

function showLightboxCardRecord(item, idx, record, records) {
  const title = item.beat || item.name || `\u7b2c ${idx + 1} \u6b65`;
  const index = records.findIndex(row => row.url === record.url);
  showLightboxImage(record.url, `${title} \u00b7 \u57fa\u7840\u56fe ${index + 1}/${records.length}`, record.meta || null, stepCombinedPrompt(item, lbSequence.bucket.shared), true);
  $('#lb-title').textContent += ' · ' + expressionImageCaption(record);
}

function stepLightboxCard(direction) {
  const target = nearbyLightboxCard(direction);
  if (!target) return;
  lbSequence.item = target.item;
  showLightboxCardRecord(target.item, target.idx, target.record, baseImageHistory(target.item));
}

function stepLightboxHistory(delta) {
  const { records, index } = lightboxVersions();
  const record = index >= 0 ? records[index + delta] : null;
  if (!record) return;
  const item = lbSequence.item;
  baseImageSelection.set(item, index + delta);
  lbSequence.changedHistory = true;
  showLightboxCardRecord(item, lbSequence.bucket.items.indexOf(item), record, records);
}

/* ==================== AI Revise & Memories ==================== */
function renderMemoriesUI() {
  const list = state.memories?.preferences || [];
  const enabledCount = list.filter(m => m.enabled !== false).length;
  $('#mem-count').textContent = String(enabledCount);
  $('#cnt-mems').textContent = String(list.length);

  const pills = $('#seq-memory-pills');
  if (pills) {
    pills.innerHTML = list.length
      ? list.map(m => `<button type="button" class="mem-toggle${m.enabled !== false ? ' on' : ''}" data-mem-toggle="${esc(m.id)}">${m.enabled !== false ? '✓' : '○'} ${esc(m.text)}</button>`).join('')
      : '<span class="muted small">暂无长期记忆，点击「＋ 记一条」或在对话中自然表达要求。</span>';
  }
}

// Indexes are display positions. Bind a revision to the actual result and its owning board.
let reviseTarget = null;
function revisionTargetAt(idx) {
  return {
    owner: currentSeqBucket(), page: state.page, row: manualMode() ? manualRows()[idx] : null,
    item: sequenceResultBucket().items?.[idx]
  };
}
function revisionIndex(target, selectionOnly = false) {
  if (!target || state.workspace[target.page] !== target.owner) return -1;
  if (target.row) return selectionOnly || !target.item || target.row.result === target.item ? manualRows().indexOf(target.row) : -1;
  return target.item ? target.owner.items?.indexOf(target.item) ?? -1 : -1;
}
function selectRevision(idx) {
  reviseTarget = revisionTargetAt(idx);
  state.reviseTargetIdx = idx;
}
function syncRevisionIndex() {
  if (reviseTarget === null) return;
  const idx = reviseTarget.page === state.page && !!reviseTarget.row === manualMode()
    ? revisionIndex(reviseTarget, true) : -1;
  state.reviseTargetIdx = idx;
  if (idx < 0) reviseTarget = false; // Require a new choice; never fall through to a neighbour.
}
function sequenceChatKey(item, idx) {
  return item?.dialogueCardId ? 'para_dialogue_' + item.dialogueCardId : item?.director?.id ? 'director_' + item.director.id : `${state.page}_${idx}`;
}
function cardAssistantChatKey(item, row, idx) {
  if (row) return 'director_' + row.id;
  if (item?.dialogueCardId || item?.director?.id) return sequenceChatKey(item, idx);
  return item?.historyCardId ? 'card_assistant_' + item.historyCardId : sequenceChatKey(item, idx);
}
function renderReviseDrawer() {
  const b = sequenceResultBucket();
  const items = b.items || [];
  syncRevisionIndex();
  let idx = state.reviseTargetIdx;
  if (reviseTarget === null && !items[idx]) state.reviseTargetIdx = idx = items.findIndex(Boolean);
  if (idx >= 0 && !$('#page-sequence').classList.contains('drawer-collapsed')) selectRevision(idx);
  const item = idx >= 0 ? items[idx] : null;
  const manual = manualMode();
  const rows = manual ? manualRows() : [];
  const row = rows[idx];
  const composing = Boolean(item?.dialogueBlank || (row && !manualFresh(row)));
  const canAdd = state.page === 'para' && !manual;
  const pillsEl = $('#revise-step-pills');
  const desc = $('#revise-target-desc');
  if (pillsEl) {
    const numbered = (manual ? rows : items).map((entry, i) => {
      if (!entry) return '';
      const it = manual ? entry.result : entry;
      const number = manual ? i + 1 : shotNumberAt(b, i);
      const title = it?.beat || it?.name || (manual || it?.dialogueBlank ? '空白卡' : `第 ${number} 步`);
      return `<button type="button" class="revise-step-btn${i === idx ? ' active' : ''}" data-revise-step="${i}" aria-pressed="${i === idx}" title="第 ${number} 张：${esc(title)}">${number}${it?.locked ? '🔒' : ''}</button>`;
    }).join('');
    const add = canAdd ? '<button type="button" class="revise-step-btn revise-step-add" data-revise-add aria-label="添加空白卡片" title="在变体台添加空白卡片">＋</button>' : '';
    pillsEl.innerHTML = numbered + add || '<span class="badge">暂无卡片</span>';
  }
  const form = $('#revise-chat-form');
  if (form) form.dataset.pendingCard = String(composing);
  const input = $('#revise-input');
  if (input) input.placeholder = composing ? '聊聊这张想画什么，或问我一个问题' : '问问这张卡，或告诉我你想改哪里…';
  const send = $('#revise-send');
  if (send && !seqReviseBusy) {
    send.disabled = !row && !item;
    send.textContent = '发送';
  }
  if (composing) {
    desc.textContent = `第 ${idx + 1} 张卡还没配词。直接说你想画什么，只生成这一张。`;
  } else if (!item && canAdd) {
    desc.textContent = '点上方「＋」新增一张空白卡，或者选一张卡继续对话。';
  } else if (!item) {
    desc.textContent = items.some(Boolean) ? '请重新选择要微调的卡片。' : '先生成分镜或变体，再点上方序号或卡片「✎ AI微调」开始局部修改。';
  } else {
    desc.textContent = `正在对话 · 第 ${shotNumberAt(b, idx)} 张：${item.beat || item.name || '当前卡片'}`;
  }
  const chatKey = cardAssistantChatKey(item, row, idx);
  const seedText = item?.dialogueSeed || row?.dialogueSeed;
  const first = seedText ? [{ role: 'user', text: seedText }, { role: 'assistant', text: '已为这张卡配好提示词。你可以继续微调，或在卡片上点「出图」。' }] : [];
  const msgs = [...first, ...((item || row) && state.memories?.chats?.[chatKey] || [])];
  const outgoing = (row || item) ? seqReviseOutgoing.get(row || item) : null;
  if (outgoing) {
    msgs.push({ role: 'user', text: outgoing.text });
    msgs.push(outgoing.failed
      ? { role: 'assistant', text: '这次没成功，可以重试。', retry: true }
      : { role: 'assistant', text: 'AI 正在思考…', pending: true });
  }
  const feed = $('#revise-chat-feed');
  feed.innerHTML = msgs.length
    ? msgs.map(m => `<div class="chat-msg ${m.role === 'user' ? 'user' : 'assistant'}"${m.pending ? ' role="status"' : ''}>${esc(m.text)}${m.retry ? ' <button type="button" class="mini" data-revise-retry>重试</button>' : ''}</div>`).join('')
    : composing ? '<p class="muted small">这是一张空白卡，还没有提示词。</p>' : '<p class="muted small">还没有微调记录。可以直接输入修改要求，或点下方快捷指令。</p>';
  feed.scrollTop = feed.scrollHeight;
}

let seqReviseBusy = false;
const seqReviseOutgoing = new WeakMap();
function addDialogueBlankCard() {
  if (state.page !== 'para' || manualMode()) return;
  const b = currentSeqBucket();
  const items = b.items ||= [];
  const id = crypto.randomUUID();
  const item = { dialogueCardId: id, dialogueBlank: true, historyCardId: id };
  items.push(item);
  $('#revise-input').value = '';
  const idx = items.length - 1;
  selectRevision(idx);
  renderSeqCards();
  renderReviseDrawer();
  scheduleWorkspaceSave();
  $(`#seq-cards .step-card[data-idx="${idx}"]`)?.scrollIntoView({ block: 'nearest' });
  $('#revise-input')?.focus();
  return item;
}
async function composeDialogueCard(row, instruction) {
  if (manualComposeBusy || manualBusy(row)) { toast('等当前配词结束后再试', true); return false; }
  if (row.result?.locked) { toast('请先解锁本卡', true); return false; }
  row.hint = instruction;
  manualChanged(row);
  await composeManualCards([row.id]);
  if (manualRowById(row.id) !== row || !manualFresh(row) || row.hint !== instruction) return false;
  row.dialogueSeed = instruction;
  scheduleWorkspaceSave();
  toast('已生成本卡提示词');
  return true;
}
async function composeParallelDialogue(target, instruction) {
  const b = target.owner, item = target.item;
  const savedIds = [...(b.charIds || [])];
  const characters = savedIds.map(id => state.charById.get(id)).filter(Boolean);
  const request = {
    kind: 'para', director: true, independent: true, hint: instruction,
    target: b.target, rating: b.rating, complexity: b.complexity, modelChoice: currentModelChoice(),
    characters, explicitCast: characters.length > 0, cast: b.cast,
    charOutfits: structuredClone(b.charOutfits || {}), charAccessories: structuredClone(b.charAccessories || {}),
    clothStrategy: b.clothStrategy || 'keep'
  };
  const res = await api('/api/ai/insert-step', { method: 'POST', body: JSON.stringify(request) });
  if (revisionIndex(target) < 0 || !item.dialogueBlank) return false;
  if (!res?.item?.director || !res.item.tags?.length) throw Error('本卡没有返回可用提示词');
  Object.assign(item, res.item, {
    dialogueSeed: instruction, dialogueBlank: false, poseLora: res.item.poseLora ?? null,
    charIds: res.item.charIds || characters.map(c => c.id), charOutfits: request.charOutfits, charAccessories: request.charAccessories,
    director: { ...res.item.director, id: item.dialogueCardId }
  });
  renderSeqCards();
  scheduleWorkspaceSave();
  toast('已生成本卡提示词');
  return true;
}
async function submitSeqRevise(instruction) {
  const b = sequenceResultBucket();
  syncRevisionIndex();
  const target = reviseTarget;
  const idx = state.reviseTargetIdx;
  if (seqReviseBusy) return false;
  if (!target || idx < 0) { toast('请先选择卡片或点「＋」', true); return false; }
  const row = manualMode() ? manualRows()[idx] : null;
  const dialogueBlank = !row && target.item?.dialogueBlank;
  const firstCompose = dialogueBlank || (row && !manualFresh(row));
  if (!firstCompose && (!b.items?.[idx] || target.item !== b.items[idx])) return false;
  if (row && manualBusy(row)) { toast('请等本卡当前任务结束', true); return false; }
  const btn = $('#revise-send');
  seqReviseBusy = true;
  btn.disabled = true;
  btn.textContent = '思考中…';
  try {
    const cur = b.items[idx];
    const chatKey = cardAssistantChatKey(cur, row, idx);
    const rowRevision = row?.revision;
    const current = !firstCompose && cur ? {
      title: cur.beat || cur.name, summary: cur.summary || cur.scene,
      tags: cur.tags, note: sequencePromptNote(cur, cur.dialogueCardId ? '' : b.shared), neg: cur.neg, effectivePrompt: effectiveSeqPrompt(cur, b, idx), noteGuidance: 'Only additional English visual detail that is missing from tags. Never restate identity, outfit or tag lists; translation and explanation belong in the chat reply.'
    } : {};
    const res = await api('/api/ai/revise', {
      method: 'POST',
      body: JSON.stringify({
        assistantMode: true, blank: !!firstCompose,
        scope: target.page, chatKey, instruction, modelChoice: currentModelChoice(),
        shared: firstCompose || cur?.dialogueCardId ? '' : b.shared, current
      })
    });
    if (revisionIndex(target) < 0 || (row && (row.revision !== rowRevision || manualBusy(row)))) return false;
    if (res.chat) (state.memories.chats ||= {})[chatKey] = res.chat;
    if (res.intent === 'answer') return true;
    if (res.intent === 'compose' && firstCompose) return await (dialogueBlank
      ? composeParallelDialogue(target, instruction) : composeDialogueCard(row, instruction));
    if (res.intent !== 'edit' || firstCompose || !res.updated) throw Error('这次没有改动卡片，请确认软件已重新打开后再试');
    if (row) delete row.renderedRevision;
    const upd = res.updated || {};
    if (upd.title) {
      if (target.page === 'story') cur.beat = upd.title;
      else if (row || cur.dialogueCardId) cur.beat = upd.title;
      else cur.name = upd.title;
    }
    refreshRevisedPreview(cur, upd);
    if (upd.diff) cur.diff = upd.diff;
    if (Array.isArray(upd.tags) && upd.tags.length) cur.tags = upd.tags;
    if (typeof upd.note === 'string') {
      if (!upd.note.trim() || !/\p{Script=Han}/u.test(upd.note)) cur.note = sequencePromptNote({ ...cur, note: upd.note }, cur.dialogueCardId ? '' : b.shared);
    }
    if (typeof upd.neg === 'string') cur.neg = upd.neg;

    if (res.preferences) state.memories.preferences = res.preferences;
    if (res.chat) (state.memories.chats ||= {})[chatKey] = res.chat;
    if (res.newlyAdded?.length) toast(`已记住新偏好：${res.newlyAdded.map(x => x.text).join('；')}`);
    else toast('已完成局部微调');

    renderSeqCards();
    renderMemoriesUI();
    renderReviseDrawer();
    scheduleWorkspaceSave();
    return true;
  } catch (err) {
    toast(err.message, true);
    return false;
  } finally {
    seqReviseBusy = false;
    renderReviseDrawer();
  }
}

function wireSeqReviseComposer() {
  const form = $('#revise-chat-form');
  const input = $('#revise-input');
  let composing = false;
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; });
  input.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || composing || e.keyCode === 229) return;
    e.preventDefault();
    if (!e.repeat && !seqReviseBusy) form.requestSubmit();
  });
  $('#revise-chat-feed').addEventListener('click', e => {
    if (!e.target.closest('[data-revise-retry]') || seqReviseBusy) return;
    syncRevisionIndex();
    const key = reviseTarget && (reviseTarget.row || reviseTarget.item);
    const failed = key && seqReviseOutgoing.get(key);
    if (!failed?.failed) return;
    // Preserve anything the user has already started typing.
    if (!input.value.trim()) {
      input.value = failed.text;
      form.requestSubmit();
    }
    input.focus();
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const txt = input.value.trim();
    if (!txt || seqReviseBusy || composing) return;
    syncRevisionIndex();
    const key = reviseTarget && (reviseTarget.row || reviseTarget.item);
    if (!key) return toast('请先选择卡片或点「＋」', true);
    const outgoing = { text: txt, failed: false };
    seqReviseOutgoing.set(key, outgoing);
    input.value = '';
    renderReviseDrawer();
    try {
      if (await submitSeqRevise(txt)) seqReviseOutgoing.delete(key);
      else outgoing.failed = true;
    } catch (err) {
      outgoing.failed = true;
      toast(err.message, true);
    } finally {
      renderReviseDrawer();
    }
  });
}

/* ==================== 3. Assets & Tools ==================== */
function renderAssetsPage() {
  if (!['chars', 'presets', 'memories'].includes(state.assetsSub)) state.assetsSub = 'chars';
  $$('.assets-nav button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.sub === state.assetsSub)));
  ['chars', 'presets', 'memories'].forEach(k => { $(`#sub-${k}`).hidden = state.assetsSub !== k; });
  if (state.assetsSub === 'chars') renderAssetsChars();
  else if (state.assetsSub === 'presets') renderAssetsPresets();
  else if (state.assetsSub === 'memories') renderAssetsMemories();
}

const assetFamilyLabels = { anima: 'Anima', illustrious: '光辉', krea2: 'Krea 2', universal: '通用', unknown: '底模未识别' };
const assetFamilyChoices = { all: '全部底模', ...assetFamilyLabels };

function assetFamilySelector(host, id, render) {
  if (!host) return null;
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('select');
    el.id = id;
    el.className = 'mini';
    el.setAttribute('aria-label', '按 LoRA 底模筛选');
    el.title = '只筛选列表，不改变已选内容或当前工作流';
    el.innerHTML = Object.entries(assetFamilyChoices).map(([key, label]) => '<option value="' + key + '">' + label + '</option>').join('');
    el.addEventListener('change', render);
    host.prepend(el);
  }
  return el;
}

function assetModelResolver() {
  const normFile = f => bareLoraName(f).toLowerCase();
  const cfg = getLoraState();
  const byFile = new Map();
  for (const r of [...(cfg.charLoras || []), ...(cfg.styleList || [])]) {
    const key = normFile(r?.file);
    if (key && Object.hasOwn(assetFamilyLabels, r?.family) && !['universal', 'unknown'].includes(r.family)) {
      const families = byFile.get(key) || new Set();
      families.add(r.family);
      byFile.set(key, families);
    }
  }
  const original = new Set([...CHAR_LORAS_DEFAULT, ...STYLE_LIST_DEFAULT].map(r => normFile(r.file)));
  return (file, declared) => {
    if (!String(file || '').trim()) return 'universal';
    const known = knownLoraFamily(file);
    if (known) return known;
    if (['anima', 'illustrious', 'krea2'].includes(declared)) return declared;
    const matches = byFile.get(normFile(file));
    if (matches?.size === 1) return [...matches][0];
    return !matches && original.has(normFile(file)) ? 'anima' : 'unknown';
  };
}

function characterModelFamilies(c, act, resolve) {
  const active = act?.outfit;
  const current = active?.loraFile ? resolve(active.loraFile, active.loraFamily || active.family) : resolve(c.loraFile, c.loraFamily || c.family);
  const others = new Set((c.outfits || []).map(o => o?.loraFile ? resolve(o.loraFile, o.loraFamily || o.family) : resolve(c.loraFile, c.loraFamily || c.family)));
  others.add(resolve(c.loraFile, c.loraFamily || c.family));
  others.delete(current);
  return { current, others: [...others] };
}
function presetModelFamilies(p, resolve) {
  return { current: resolve(p.loraBinding?.file, p.loraBinding?.family || p.loraBinding?.loraFamily), others: [] };
}
function assetFamilyFilter(row, want) {
  return !want || want === 'all' || row.current === want || row.others.includes(want);
}
function assetFamilyBadges(row) {
  const caption = row.current === 'universal' ? '纯提示词，不绑定 LoRA' : '当前服装或预设绑定的 LoRA 底模';
  const others = row.others.length ? '<small class="preset-scope-badge" title="切换服装或形态后可能使用的其他底模">其他服装：' + row.others.map(f => assetFamilyLabels[f]).join(' / ') + '</small>' : '';
  return '<small class="preset-scope-badge" title="' + caption + '">' + assetFamilyLabels[row.current] + '</small>' + others;
}

function renderAssetsChars() {
  const labelMap = { ALL: '全部', STAR: '★ 星标', LORA: '⚡ 全部 LoRA' };
  $('#asset-series-now').textContent = labelMap[state.assetSeries] || state.assetSeries;
  const pillsBox = $('#asset-series-pills');
  pillsBox.hidden = !state.assetSeriesOpen;
  if (state.assetSeriesOpen) pillsBox.innerHTML = renderSeriesPillsHtml(state.assetSeries);
  const resetBtn = $('#btn-reset-chars');
  if (resetBtn) resetBtn.hidden = !(state.library?.builtinChanges?.chars > 0);

  const family = assetFamilySelector(document.querySelector('#sub-chars .sub-head .head-actions'), 'asset-char-family', renderAssetsChars)?.value;
  const resolveModel = assetModelResolver();
  const filtered = filterCharacters(
    state.library.characters || [],
    state.assetSeries,
    $('#asset-char-search').value,
    $('#asset-char-custom-only').checked
  ).filter(c => assetFamilyFilter(characterModelFamilies(c, getActiveOutfit(c), resolveModel), family));
  $('#asset-char-grid').innerHTML = filtered.slice(0, 120).map(c => {
    const act = getActiveOutfit(c);
    const activeTag = act?.outfit?.trigger || c.tag;
    const outfitPill = act && act.total > 1
      ? `<button type="button" class="outfit-pill" data-cycle-card-outfit="${esc(c.id)}" title="点击切换服装/形态预览（${act.idx + 1}/${act.total}）">${esc(act.outfit.name)} ${act.idx + 1}/${act.total}</button>`
      : '';
    const autoPreview = c.auto ? c.auto.split(';').slice(0, 5).map(s => s.split('|')[0].trim()).filter(Boolean).join(', ') : '';
    return `
    <div class="asset-card">
      <div class="asset-card-head">
        <div class="asset-card-title">
          <strong>${esc(c.name)}</strong>
          <span class="badge">${esc(c.game)}</span>
          ${assetFamilyBadges(characterModelFamilies(c, act, resolveModel))}
        </div>
        <div class="head-actions">
          ${outfitPill}
          <button type="button" class="star-btn${c.starred ? ' on' : ''}" data-star-char="${esc(c.id)}" title="星标收藏">${c.starred ? '★' : '☆'}</button>
          <button type="button" class="icon-mini-btn" data-edit-char="${esc(c.id)}" title="编辑角色">${ICON_EDIT_SVG}</button>
          <button type="button" class="icon-mini-btn danger" data-del-char="${esc(c.id)}" title="删除角色">${ICON_DEL_SVG}</button>
        </div>
      </div>
      <div class="asset-card-tags">${esc(activeTag)}${c.loraFile ? ` · LoRA: ${esc(c.loraFile)}` : ''}</div>
      ${autoPreview ? `<div class="asset-card-tags">特征：${esc(autoPreview)}</div>` : ''}
      ${act?.outfit?.tags ? `<div class="asset-card-tags">${esc(act.outfit.name)}：${esc(act.outfit.tags)}</div>` : ''}
      <div class="asset-card-actions">
        <button type="button" class="mini" data-add-char-to="single" data-id="${esc(c.id)}">＋ 单图</button>
        <button type="button" class="mini" data-add-char-to="story" data-id="${esc(c.id)}">＋ 故事线</button>
        <button type="button" class="mini" data-add-char-to="para" data-id="${esc(c.id)}">＋ 平行</button>
      </div>
    </div>`;
  }).join('') || '<p class="muted">没有匹配的角色</p>';
}

function renderPresetShelfControls(container, pf, onChange, query) {
  const modelFilter = container.id === 'asset-preset-facets' ? $('#asset-preset-family')?.value : $('#picker-lora-family')?.value;
  const resolveModel = assetModelResolver();
  const all = (state.library.presets || []).filter(p => assetFamilyFilter(presetModelFamilies(p, resolveModel), modelFilter));
  const catalogue = state.library.categories || [];
  const shelf = buildPresetShelf(all, catalogue, { ...pf, query, extraKeywords: pf.aiKeywords });
  // A shelf can include a series or title match without any extractable terms.
  const only = scopeForNewPreset(pf);
  const matches = only ? shelf.matches.filter(p => !projectPresetScope(p, only, catalogue).error) : shelf.matches;
  const stats = computePresetFacetStats(all, pf.showR18);
  const head = pf.shelfHead || '';
  const scope = pf.shelfScope || '';
  const series = pf.shelfSeries || '';
  const orderedSeries = [...shelf.seriesCounts].sort(([a], [b]) => a.localeCompare(b, 'zh-Hans-CN'));
  if (series && !shelf.seriesCounts.has(series)) orderedSeries.unshift([series, 0]);
  const advancedActive = ['kind', 'theme', 'people', 'scene'].some(k => pf[k] && pf[k] !== 'ALL');
  const rows = [
    { key: 'kind', label: '内容', list: stats.kinds }, { key: 'theme', label: '题材', list: stats.themes },
    { key: 'people', label: '人数', list: stats.peoples }, { key: 'scene', label: '场景', list: stats.scenes },
  ].filter(r => r.list.length);
  const chip = (key, value, label, on, disabled = false) => `<button type="button" class="facet-pill" data-fkey="${esc(key)}" data-fval="${esc(value)}" aria-pressed="${String(on)}"${disabled ? ' disabled title="还没有绑定 LoRA 的预设"' : ''}>${esc(label)}</button>`;
  const scopeLabel = PRESET_SCOPE_BY_HEADING[head] ? PRESET_SCOPE_LABEL[PRESET_SCOPE_BY_HEADING[head]] : '';
  container.innerHTML = `
    <div class="preset-shelf-headings" role="group" aria-label="按主类浏览">
      ${chip('shelfHead', '', '全部 · ' + shelf.total, !head)}
      ${[...PRESET_BROWSE_HEADINGS, PRESET_LORA_HEADING].map(k => chip('shelfHead', k, k + ' · ' + shelf.counts[k], head === k)).join('')}
      ${scopeLabel ? `<label class="switch-row compact preset-scope-switch" title="只影响之后新选的预设；已选预设保持原用法"><input type="checkbox" data-preset-scope-toggle${pf.onlyByHead?.[head] ? ' checked' : ''}><span>${esc(scopeLabel)}</span></label>` : ''}
    </div>
    <div class="preset-shelf-tools">
      <select class="preset-shelf-series" aria-label="筛选原系列">
        <option value="">所有系列</option>
        ${orderedSeries.map(([k, n]) => `<option value="${esc(k)}"${series === k ? ' selected' : ''}>${esc(k)} · ${n}</option>`).join('')}
      </select>
      ${chip('shelfScope', 'custom', '自定义 · ' + shelf.scopeCounts.custom, scope === 'custom')}
      ${chip('shelfScope', 'star', '★ 星标 · ' + shelf.scopeCounts.star, scope === 'star')}
      ${head || scope || series || advancedActive ? '<button type="button" class="facet-pill" data-preset-filter-clear>清除筛选</button>' : ''}
    </div>
    <details class="preset-shelf-advanced"${pf.shelfDetails || advancedActive ? ' open' : ''}>
      <summary>${advancedActive ? '更多筛选（已启用）' : '更多筛选'}</summary>
      ${rows.map(r => `<div class="facet-row"><span class="facet-label">${r.label}</span><div class="facet-pills">
         ${chip(r.key, 'ALL', '全部', !pf[r.key] || pf[r.key] === 'ALL')}
         ${r.list.map(([k, n]) => chip(r.key, k, k + ' ' + n, pf[r.key] === k)).join('')}
         </div></div>`).join('')}
    </details>
    <span class="muted small preset-shelf-count">匹配 ${matches.length} 条${only ? ' · 已隐藏无法提取的预设' : head && head !== '组合' && head !== PRESET_LORA_HEADING ? ' · 包含带这一内容的组合预设' : ''}</span>`;
  container.onclick = e => {
    if (e.target.closest('[data-preset-filter-clear]')) {
      Object.assign(pf, { shelfHead: '', shelfScope: '', shelfSeries: '', kind: 'ALL', theme: 'ALL', people: 'ALL', scene: 'ALL', shelfLimit: 120 });
      onChange();
      return;
    }
    const btn = e.target.closest('[data-fkey]');
    if (!btn || btn.disabled) return;
    const key = btn.dataset.fkey;
    const val = btn.dataset.fval;
    pf[key] = key === 'shelfScope' && pf[key] === val ? '' : val;
    if (key === 'shelfScope') pf.shelfSeries = '';
    pf.shelfLimit = 120;
    onChange();
  };
  container.onchange = e => {
    if (e.target.matches('[data-preset-scope-toggle]')) {
      pf.onlyByHead = { ...(pf.onlyByHead || {}), [pf.shelfHead]: e.target.checked };
      onChange();
      return;
    }
    if (!e.target.matches('.preset-shelf-series')) return;
    pf.shelfSeries = e.target.value;
    pf.shelfLimit = 120;
    onChange();
  };
  const details = container.querySelector('details');
  details.ontoggle = () => { if (details.isConnected) pf.shelfDetails = details.open; };
  return matches;
}

function presetBrowseBadges(p) {
  const meta = presetBrowseMeta(p, state.library.categories || []);
  const shown = [...meta.content].filter(k => k !== meta.main);
  return `<span class="preset-card-badges">
    <span class="badge preset-main-badge">${esc(meta.main)}</span>
    ${shown.map(k => `<span class="badge">${esc(k)}</span>`).join('')}
    ${p.userAdded ? '<span class="badge">自定义</span>' : ''}
    ${presetHasLoraBinding(p) ? (p.loraBinding.kind === 'material' ? '<span class="badge">材质 LoRA</span>' : '<span class="badge">已绑 LoRA</span>') : ''}
  </span>`;
}

function presetLoadMoreHtml(total, limit) {
  return total > limit ? `<button type="button" class="mini preset-load-more" data-preset-load-more>再显示 ${Math.min(120, total - limit)} 条 · 已显示 ${limit}/${total}</button>` : '';
}

function applyFontSize(px) {
  const size = Math.max(12, Math.min(18, Number(px) || 13));
  document.documentElement.style.setProperty('--ui-fs', `${size}px`);
  const sel = $('#font-size-picker');
  if (sel && sel.value !== String(size)) sel.value = String(size);
}

function applySeqDock(dock) {
  const valid = ['left', 'top', 'right', 'bottom'].includes(dock) ? dock : 'right';
  const shell = $('#page-sequence');
  if (shell) shell.dataset.dock = valid;
  $$('#seq-dock-btns button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.dock === valid)));
}

const SHARED_SEQ_KEYS = ['rating', 'target', 'complexity', 'orient', 'dims', 'shotMode', 'shotScope', 'shotAngle', 'shotCustom', 'angleCustom', 'cast', 'expressionMode', 'expressionStrength', 'expressionRandom', 'clothStrategy', 'sceneStrategy', 'sceneCustomText', 'scenePools', 'scenePoolKey', 'clothSpread', 'fixScene', 'randomScene', 'ignoreCloth', 'clothFromPreset', 'workflow', 'charIds', 'charOutfits', 'charAccessories', 'presetIds', 'presetScopes', 'presetApplyMode', 'presetGroups', 'strictPreset', 'strictPresetOverrides'];
function syncSeqField(key, value) {
  if (!state.workspace?.story || !state.workspace?.para) return;
  const clone = Array.isArray(value) ? [...value] : (value && typeof value === 'object' ? { ...value } : value);
  state.workspace.story[key] = clone;
  state.workspace.para[key] = Array.isArray(value) ? [...value] : (value && typeof value === 'object' ? { ...value } : value);
}

function renderAssetsPresets() {
  assetFamilySelector(document.querySelector('#sub-presets .sub-head .head-actions'), 'asset-preset-family', () => {
    state.presetFilter.shelfLimit = 120;
    renderAssetsPresets();
  });
  const resolveModel = assetModelResolver();
  const pf = state.presetFilter;
  pf.showR18 = $('#asset-preset-r18').checked;
  const filtered = renderPresetShelfControls($('#asset-preset-facets'), pf, renderAssetsPresets, $('#asset-preset-search').value);
  const resetBtn = $('#btn-reset-presets');
  if (resetBtn) resetBtn.hidden = !(state.library?.builtinChanges?.presets > 0);
  const limit = pf.shelfLimit || 120;
  $('#asset-preset-grid').innerHTML = (filtered.slice(0, limit).map(p => `
    <div class="asset-card">
      <div class="asset-card-head">
        <div class="asset-card-title">
          <strong>${esc(p.name)}</strong>
          ${presetBrowseBadges(p)}
          ${assetFamilyBadges(presetModelFamilies(p, resolveModel))}
          ${['single', 'story', 'para'].filter(k => state.workspace?.[k]?.presetIds?.includes(p.id)).map(k => `<small class="preset-scope-badge">${{ single: '单图', story: '故事线', para: '平行' }[k]}：${esc(PRESET_SCOPE_LABEL[state.workspace[k].presetScopes?.[p.id]] || '完整')}</small>`).join('')}
        </div>
        <div class="head-actions">
          <button type="button" class="star-btn${p.starred ? ' on' : ''}" data-star-preset="${esc(p.id)}" title="星标收藏">${p.starred ? '★' : '☆'}</button>
          <button type="button" class="icon-mini-btn" data-edit-preset="${esc(p.id)}" title="编辑预设">${ICON_EDIT_SVG}</button>
          <button type="button" class="icon-mini-btn danger" data-del-preset="${esc(p.id)}" title="删除预设">${ICON_DEL_SVG}</button>
        </div>
      </div>
      ${p.desc ? `<p class="muted small">${esc(p.desc)}</p>` : ''}
      <div class="asset-card-tags">${esc(p.tags.split(';').slice(0, 8).join(', '))}</div>
      <div class="asset-card-actions">
        <button type="button" class="mini" data-add-preset-to="single" data-id="${esc(p.id)}">＋ 单图</button>
        <button type="button" class="mini" data-add-preset-to="story" data-id="${esc(p.id)}">＋ 故事线</button>
        <button type="button" class="mini" data-add-preset-to="para" data-id="${esc(p.id)}">＋ 平行</button>
      </div>
    </div>`).join('') || '<p class="muted">没有匹配的预设</p>') + presetLoadMoreHtml(filtered.length, limit);
}

function renderAssetsMemories() {
  const list = state.memories?.preferences || [];
  $('#mem-manage-list').innerHTML = list.map(m => `
    <div class="mem-row">
      <label class="switch-row"><input type="checkbox" data-mem-toggle="${esc(m.id)}" ${m.enabled !== false ? 'checked' : ''}><span>${esc(m.text)}</span></label>
      <button type="button" class="mini danger-outline" data-mem-del="${esc(m.id)}">删除</button>
    </div>`).join('') || '<p class="muted">暂无长期偏好记忆</p>';
}

function renderAssetsSaved() {
  const favs = state.workspace.favorites || [];
  const savedImgs = state.workspace.savedImages || [];
  if ($('#cnt-saved-imgs')) $('#cnt-saved-imgs').textContent = String(savedImgs.length);
  if ($('#cnt-saved-favs')) $('#cnt-saved-favs').textContent = String(favs.length);
  if ($('#btn-export-saved')) {
    $('#btn-export-saved').disabled = !favs.length && !savedImgs.length;
  }
  if ($('#saved-images-grid')) {
    $('#saved-images-grid').innerHTML = savedImgs.map((im, idx) => `
      <div class="saved-img-card">
        <div class="saved-img-thumb" data-saved-zoom="${idx}" title="点击进入全高大图预览">
          <img src="${esc(im.url)}" alt="${esc(im.title || '收藏图片')}" loading="lazy" decoding="async">
        </div>
        <strong class="small" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(im.title || 'ComfyUI 出图')}</strong>
        <div class="head-actions">
          ${im.prompt ? `<button type="button" class="mini" data-saved-copy="${idx}">复制提示词</button>` : ''}
          <button type="button" class="mini danger-outline" data-saved-del="${idx}">取消收藏</button>
        </div>
      </div>`).join('') || `
      <div class="saved-empty">
        <div class="saved-empty-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"></rect><circle cx="8.5" cy="9.5" r="1.5"></circle><path d="m21 15-4.5-4.5a1.5 1.5 0 0 0-2.1 0L7 18"></path></svg>
        </div>
        <strong>还没有收藏的图片</strong>
        <p>在「单图生成」「故事线」或「平行场景」出图后，点击图片旁的「☆ 收藏图片」即可收录原图链接（不占用双份磁盘空间）。</p>
        <div class="saved-empty-actions">
          <button type="button" class="mini" data-go-page="single">前往单图生成</button>
        </div>
      </div>`;
  }
  $('#fav-manage-list').innerHTML = favs.map((f, idx) => `
    <div class="fav-row">
      <div style="min-width:0;flex:1">
        <strong>${esc(f.title || '收藏提示词')}</strong>
        <p class="muted small" style="overflow-wrap:anywhere">${esc(f.text)}</p>
      </div>
      <div class="head-actions">
        <button type="button" class="mini" data-fav-copy="${idx}">复制</button>
        <button type="button" class="mini danger-outline" data-fav-del="${idx}">删除</button>
      </div>
    </div>`).join('') || `
    <div class="saved-empty">
      <div class="saved-empty-ico" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21 12 16l-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>
      </div>
      <strong>还没有收藏的提示词</strong>
      <p>在「故事线」或「平行场景」卡片中点击 ☆ 按钮，即可把满意的提示词组合收藏到这里随时复用。</p>
      <div class="saved-empty-actions">
        <button type="button" class="mini" data-go-page="para">前往平行场景</button>
        <button type="button" class="mini" data-go-page="story">前往故事线</button>
      </div>
    </div>`;
}

/* ==================== Pickers ==================== */
function openPicker(target, kind, draft = null) {
  state.pickerContext = { target, kind, draft };
  const dlg = $('#modal-picker');
  if (draft && kind === 'preset') {
    const original = state.pickerPresetFilter;
    state.pickerPresetFilter = structuredClone(original);
    dlg.addEventListener('close', () => { state.pickerPresetFilter = original; }, { once: true });
  }
  const family = assetFamilySelector($('#picker-head-actions'), 'picker-lora-family', () => {
    state.pickerPresetFilter.shelfLimit = 120;
    renderPickerList();
  });
  if (family) {
    family.style.display = kind === 'char' || kind === 'preset' ? '' : 'none';
    family.value = 'all';
  }
  const quickCreate = $('#picker-quick-create');
  quickCreate.hidden = kind !== 'char' && kind !== 'preset';
  quickCreate.textContent = kind === 'char' ? '＋ 新增角色' : '＋ 新增预设';
  const seriesBox = $('#picker-series-pills');
  const presetFacetsBox = $('#picker-preset-facets');
  const aiCharBtn = $('#picker-ai-char');
  const aiSearchBtn = $('#picker-ai-search');
  const r18Wrap = $('#picker-r18-wrap');
  const tagPicker = kind === 'shared-tag' || kind === 'card-tag';
  $('#director-tag-nav').hidden = !tagPicker;
  $('#picker-list').classList.toggle('director-tags', tagPicker);
  if (tagPicker) {
    const cats = state.library.categories || [];
    const first = TAG_GROUPS.find(g => g.cats?.some(id => cats.some(c => c.id === id)));
    Object.assign(state.pickerContext, { tagGroup: first?.id || 'all', tagCategory: cats.find(c => first?.cats.includes(c.id))?.id || '' });
  }
  $('#picker-search').value = '';
  $('#picker-search').placeholder = tagPicker ? '搜索标签（中文释义 / English）…' : '输入关键词搜索…';
  $('#picker-list').scrollTop = 0;
  state.pickerPresetFilter.aiKeywords = [];
  state.pickerPresetFilter.shelfLimit = 120;
  if (kind === 'char') {
    $('#picker-title').textContent = '连选角色（按系列胶囊筛选，支持星标）';
    seriesBox.hidden = false;
    presetFacetsBox.hidden = true;
    aiCharBtn.hidden = !!draft;
    if (draft) $('#picker-title').textContent = '本镜出场人物 · 未选择时继承整组候选';
    aiSearchBtn.hidden = true;
    r18Wrap.hidden = true;
  } else if (kind === 'preset') {
    $('#picker-title').textContent = target === 'shared' ? '选择共享预设' : '叠加预设（多维标签筛选 · 可连续多选）';
    seriesBox.hidden = true;
    presetFacetsBox.hidden = false;
    aiCharBtn.hidden = true;
    aiSearchBtn.hidden = false;
    r18Wrap.hidden = false;
  } else {
    $('#picker-title').textContent = kind === 'shared-tag' ? '选择共享标签' : kind === 'card-tag' ? '选择标签 · 仅本卡' : '选择画师（点击加入共享前缀）';
    seriesBox.hidden = true;
    presetFacetsBox.hidden = true;
    aiCharBtn.hidden = true;
    aiSearchBtn.hidden = true;
    r18Wrap.hidden = true;
  }
  renderPickerList();
  dlg.showModal();
}

function renderPickerList() {
  const ctx = state.pickerContext;
  if (!ctx) return;
  const q = norm($('#picker-search').value);
  const bucket = ctx.draft || (ctx.target === 'single' ? state.workspace.single : currentSeqBucket());
  const listEl = $('#picker-list');
  const family = $('#picker-lora-family')?.value;
  const resolveModel = assetModelResolver();
  if (ctx.kind === 'shared-tag' || ctx.kind === 'card-tag') return renderDirectorTagPicker(ctx.kind === 'card-tag' ? { tags: localCardTags(ctx.draft) } : bucket, q);

  if (ctx.kind === 'char') {
    $('#picker-series-pills').innerHTML = renderSeriesPillsHtml(state.pickerSeries);
    const selected = new Set(bucket.charIds || []);
    const matched = filterCharacters(state.library.characters || [], state.pickerSeries, q, false).filter(c => assetFamilyFilter(characterModelFamilies(c, getActiveOutfit(c, bucket), resolveModel), family));
    $('#picker-stat').textContent = `已选 ${selected.size} 个 · 当前系列匹配 ${matched.length} 个`;
    listEl.innerHTML = matched.slice(0, 120).map(c => {
      const act = getActiveOutfit(c, bucket);
      const activeTag = act?.outfit?.trigger || c.tag;
      const outfitPill = !ctx.draft && act && act.total > 1
        ? `<button type="button" class="outfit-pill" data-cycle-card-outfit="${esc(c.id)}" title="点击切换服装/形态（${act.idx + 1}/${act.total}）">${esc(act.outfit.name)}</button>`
        : '';
      return `
      <div class="picker-item${selected.has(c.id) ? ' selected' : ''}" data-pick-id="${esc(c.id)}" style="cursor:pointer">
        <div class="block-head" style="width:100%">
          <strong>${esc(c.name)}</strong>
          <div class="head-actions">
            ${outfitPill}
            <button type="button" class="star-btn${c.starred ? ' on' : ''}" data-star-char="${esc(c.id)}" title="星标">${c.starred ? '★' : '☆'}</button>
            <button type="button" class="icon-mini-btn" data-edit-char="${esc(c.id)}" title="编辑角色">${ICON_EDIT_SVG}</button>
            <button type="button" class="icon-mini-btn danger" data-del-char="${esc(c.id)}" title="删除角色">${ICON_DEL_SVG}</button>
          </div>
        </div>
        <small>${assetFamilyBadges(characterModelFamilies(c, act, resolveModel))} ${esc(c.game)} · ${esc(activeTag)}${act?.outfit?.tags ? ` · ${esc(act.outfit.tags)}` : ''}</small>
      </div>`;
    }).join('');
  } else if (ctx.kind === 'preset') {
    const pf = state.pickerPresetFilter;
    pf.showR18 = $('#picker-preset-r18').checked;
    const matched = renderPresetShelfControls($('#picker-preset-facets'), pf, renderPickerList, q);
    const selected = new Set(bucket.presetIds || []);
    const limit = pf.shelfLimit || 120;
    $('#picker-stat').textContent = `已叠加 ${selected.size} 个 · 匹配 ${matched.length} 个`;
    listEl.innerHTML = (matched.slice(0, limit).map(p => `
      <div class="picker-item${selected.has(p.id) ? ' selected' : ''}" data-pick-id="${esc(p.id)}" style="cursor:pointer">
        <div class="block-head" style="width:100%">
          <strong>${esc(p.name)}</strong>
          ${bucket.presetScopes?.[p.id] ? `<small class="preset-scope-badge">${esc(PRESET_SCOPE_LABEL[bucket.presetScopes[p.id]] || '')}</small>` : ''}
          <div class="head-actions">
            <button type="button" class="star-btn${p.starred ? ' on' : ''}" data-star-preset="${esc(p.id)}" title="星标">${p.starred ? '★' : '☆'}</button>
            <button type="button" class="icon-mini-btn" data-edit-preset="${esc(p.id)}" title="编辑预设">${ICON_EDIT_SVG}</button>
            <button type="button" class="icon-mini-btn danger" data-del-preset="${esc(p.id)}" title="删除预设">${ICON_DEL_SVG}</button>
          </div>
        </div>
        ${presetBrowseBadges(p)} ${assetFamilyBadges(presetModelFamilies(p, resolveModel))}
        <small>${esc(p.desc || p.tags)}</small>
      </div>`).join('') || '<p class="muted">没有匹配的预设</p>') + presetLoadMoreHtml(matched.length, limit);
  } else {
    const artistCat = (state.library.categories || []).find(c => c.id === 'artist');
    const items = (artistCat?.items || []).filter(a => !q || `${a.en} ${a.zh}`.toLowerCase().includes(q));
    $('#picker-stat').textContent = `共 ${items.length} 位画师`;
    listEl.innerHTML = items.slice(0, 120).map(a => `
      <button type="button" class="picker-item" data-pick-artist="${esc(a.en)}">
        <strong>${esc(a.en)}</strong>
        <small>${esc(a.zh || '画师标签')}</small>
      </button>`).join('');
  }
}

/* ==================== ComfyUI & Models ==================== */
let activeWfPickerTarget = null;

function syncWorkflowPinButtons() {
  syncWorkflowParamButtons();
  const pinned = new Set(state.settings?.pinnedWorkflows || []);
  for (const [sel, trig] of [[$('#seq-workflow'), $('#seq-wf-trigger')], [$('#sg-workflow'), $('#sg-wf-trigger')]]) {
    if (!sel || !trig) continue;
    const val = sel.value || '';
    const isPin = Boolean(val && pinned.has(val));
    const lblEl = trig.querySelector('.wf-trigger-label');
    const txt = val ? `${isPin ? '★ ' : ''}${val}` : '最近一次运行模板';
    if (lblEl) lblEl.textContent = txt;
    trig.title = txt;
  }
  const pop = $('#wf-picker-pop');
  if (pop && !pop.hidden && activeWfPickerTarget) {
    renderWorkflowPickerPop(activeWfPickerTarget);
  }
}

const HIDDEN_WORKFLOWS_KEY = 'prompt-studio-hidden-workflows-v1';
let hiddenWorkflowSet;
function hiddenWorkflows() {
  if (!hiddenWorkflowSet) {
    try { hiddenWorkflowSet = new Set(JSON.parse(localStorage.getItem(HIDDEN_WORKFLOWS_KEY) || '[]')); }
    catch { hiddenWorkflowSet = new Set(); }
  }
  return hiddenWorkflowSet;
}
function workflowDisplayName(wf) {
  return wf === WAI_LIGHT_WORKFLOW ? 'WAI v17 · 光辉轻量版' : wf;
}
function setWorkflowHidden(wf, hidden) {
  if (!(state.workflows || []).includes(wf)) return;
  const set = hiddenWorkflows();
  if (hidden) set.add(wf); else set.delete(wf);
  try { localStorage.setItem(HIDDEN_WORKFLOWS_KEY, JSON.stringify([...set])); }
  catch { toast('本次已更新列表，但未能记住隐藏设置', true); }
  populateWorkflowSelects();
}

function renderWorkflowPickerPop(selEl) {
  const pop = $('#wf-picker-pop');
  if (!pop || !selEl) return;
  const all = state.workflows || [];
  const hidden = all.filter(w => hiddenWorkflows().has(w));
  const wfs = all.filter(w => !hiddenWorkflows().has(w));
  const wasExpanded = pop.querySelector("details")?.open === true;
  const pinned = (state.settings?.pinnedWorkflows || []).filter(w => wfs.includes(w));
  const pinnedSet = new Set(pinned);
  const rest = wfs.filter(w => !pinnedSet.has(w));
  const curVal = selEl.value || '';

  const rowHtml = (wf, isPin) => `
    <div class="wf-pop-row${curVal === wf ? ' active' : ''}">
      <button type="button" class="wf-pop-pick" data-wf-pick="${esc(wf)}" role="option" aria-selected="${curVal === wf}">${esc(workflowDisplayName(wf))}</button>
      <button type="button" class="wf-pop-star${isPin ? ' on' : ''}" data-wf-pin="${esc(wf)}" title="${isPin ? '取消置顶' : '置顶此工作流'}">${isPin ? '★' : '☆'}</button>
      <button type="button" class="wf-pop-star wf-pop-hide" data-wf-hide="${esc(wf)}" aria-label="从列表隐藏 ${esc(wf)}" title="从列表隐藏，不删除文件">×</button>
    </div>`;

  let html = `
    <div class="wf-pop-row${curVal === '' ? ' active' : ''}">
      <button type="button" class="wf-pop-pick" data-wf-pick="" role="option" aria-selected="${curVal === ''}">最近一次运行模板</button>
    </div>`;
  if (pinned.length) {
    html += `<div class="wf-pop-group">★ 已置顶工作流</div>` + pinned.map(w => rowHtml(w, true)).join('');
  }
  if (rest.length) {
    html += `<div class="wf-pop-group">全部工作流</div>` + rest.map(w => rowHtml(w, false)).join('');
  }
  if (!all.length) {
    html += '<div class="wf-pop-group">未检测到工作流（请先确认 ComfyUI 已启动）</div>';
  }
  if (hidden.length) {
    html += '<details class="wf-pop-hidden"' + (wasExpanded ? ' open' : '') + '><summary>已隐藏 ' + hidden.length + ' 项 · 可恢复</summary>' +
      hidden.map(w => '<div class="wf-pop-row"><span class="wf-pop-pick">' + esc(workflowDisplayName(w)) + '</span><button type="button" class="mini" data-wf-restore="' + esc(w) + '">恢复</button></div>').join('') + '</details>';
  }
  pop.innerHTML = html;
}

function closeWorkflowPicker() {
  const pop = $('#wf-picker-pop');
  if (pop) pop.hidden = true;
  for (const trig of [$('#seq-wf-trigger'), $('#sg-wf-trigger')]) {
    trig?.setAttribute('aria-expanded', 'false');
  }
  activeWfPickerTarget = null;
}

function openWorkflowPicker(trigEl, selEl) {
  const pop = $('#wf-picker-pop');
  if (!pop || !trigEl || !selEl) return;
  closeThemedSelect?.();
  const wasSame = !pop.hidden && activeWfPickerTarget === selEl;
  closeWorkflowPicker();
  if (wasSame) return;

  activeWfPickerTarget = selEl;
  trigEl.setAttribute('aria-expanded', 'true');
  renderWorkflowPickerPop(selEl);
  pop.hidden = false;

  const rect = trigEl.getBoundingClientRect();
  const width = Math.max(rect.width, 300);
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 10));
  pop.style.width = `${width}px`;
  pop.style.left = `${left}px`;
  const popH = Math.min(pop.scrollHeight || 360, Math.round(window.innerHeight * 0.64), 400);
  const spaceBelow = window.innerHeight - rect.bottom - 10;
  if (spaceBelow >= popH || spaceBelow >= rect.top) {
    pop.style.top = `${Math.round(rect.bottom + 4)}px`;
    pop.style.bottom = 'auto';
  } else {
    pop.style.top = 'auto';
    pop.style.bottom = `${Math.round(window.innerHeight - rect.top + 4)}px`;
  }
}

function populateWorkflowSelects(wfs = state.workflows || []) {
  state.workflows = wfs;
  const pinned = state.settings?.pinnedWorkflows || [];
  const pinnedSet = new Set(pinned);
  const visible = wfs.filter(w => !hiddenWorkflows().has(w));
  const pinnedList = pinned.filter(w => visible.includes(w));
  const restList = visible.filter(w => !pinnedSet.has(w));
  const opts = '<option value="">最近一次运行模板</option>'
    + (pinnedList.length ? `<optgroup label="★ 已置顶工作流">${pinnedList.map(w => `<option value="${esc(w)}">★ ${esc(workflowDisplayName(w))}</option>`).join('')}</optgroup>` : '')
    + (restList.length ? `<optgroup label="全部工作流">${restList.map(w => `<option value="${esc(w)}">${esc(workflowDisplayName(w))}</option>`).join('')}</optgroup>` : '');

  for (const [sel, savedVal] of [[$('#seq-workflow'), currentSeqBucket().workflow], [$('#sg-workflow'), state.workspace.single.workflow]]) {
    if (!sel) continue;
    const cur = savedVal || sel.value;
    sel.innerHTML = opts + (cur && wfs.includes(cur) && hiddenWorkflows().has(cur) ? '<option value="' + esc(cur) + '">' + esc(workflowDisplayName(cur)) + '</option>' : '');
    if (cur && wfs.includes(cur)) sel.value = cur;
  }
  syncWorkflowPinButtons();
}

async function toggleWorkflowPin(wfOrSel) {
  const wf = typeof wfOrSel === 'string' ? wfOrSel : wfOrSel?.value;
  if (!wf) return toast('请先选择一个具体的工作流', true);
  const cur = Array.isArray(state.settings?.pinnedWorkflows) ? [...state.settings.pinnedWorkflows] : [];
  const exists = cur.includes(wf);
  const next = exists ? cur.filter(x => x !== wf) : [wf, ...cur];
  state.settings.pinnedWorkflows = next;
  populateWorkflowSelects(state.workflows);
  await api('/api/settings', { method: 'POST', body: JSON.stringify({ pinnedWorkflows: next }) }).catch(() => { });
  toast(exists ? `已取消置顶「${wf}」` : `已置顶工作流「${wf}」`);
}

async function refreshHealthAndComfy() {
  const pills = [$('#comfy-status-pill'), $('#sg-comfy-pill')].filter(Boolean);
  try {
    const health = await api('/api/health');
    if (health.comfyOnline) {
      pills.forEach(p => { p.dataset.state = 'ok'; p.textContent = 'ComfyUI 在线'; });
      const wfs = await listComfyWorkflows();
      populateWorkflowSelects(wfs);
    } else {
      pills.forEach(p => { p.dataset.state = 'off'; p.textContent = 'ComfyUI 未启动'; });
    }
  } catch {
    pills.forEach(p => { p.dataset.state = 'bad'; p.textContent = '服务异常'; });
  }
}

function updateLiteAiSetupState() {
  const cfg=state.aiConfig?.text;
  const saved=Boolean(cfg?.base?.trim() && cfg?.model?.trim());
  $$("[data-lite-ai-status]").forEach(el=>{el.textContent=saved?"已保存":"未配置";});
  $$("[data-lite-ai-setup]").forEach(el=>{el.dataset.setupState=saved?"saved":"missing";el.title=saved?"配置已保存，可打开设置测试接口":"填写接口地址和模型名称";});
}
async function loadAiModels() {
  try {
    const data = await api('/api/ai/models');
    state.aiModels = (data.options || []).map(m=>m.id==="api" ? {...m,label:state.aiConfig?.text?.model?.trim() || "出词接口（未配置）"} : m);
    const sel = $('#ai-model-picker');
    sel.innerHTML = state.aiModels.map(m => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join('');
    const target = state.settings?.activeModel || data.activeModel;
    if (state.aiModels.some(m => m.id === target)) sel.value = target;
  } catch { /* ignore */ }
}

/* ==================== Splitters ==================== */
function initSplitters() {
  const shell = $('#page-sequence');
  $$('.splitter').forEach(sp => {
    sp.addEventListener('pointerdown', e => {
      const side = sp.dataset.split;
      sp.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
      sp.setPointerCapture(e.pointerId);
      const rect = shell.getBoundingClientRect();
      const onMove = ev => {
        if (side === 'left') {
          const dock = shell.dataset.dock || 'right';
          const w = dock === 'right'
            ? Math.max(250, Math.min(440, rect.right - ev.clientX))
            : Math.max(250, Math.min(440, ev.clientX - rect.left));
          shell.style.setProperty('--left-w', `${Math.round(w)}px`);
        } else {
          const w = Math.max(260, Math.min(460, rect.right - ev.clientX));
          shell.style.setProperty('--right-w', `${Math.round(w)}px`);
        }
      };
      const onUp = () => {
        sp.classList.remove('dragging');
        document.body.style.cursor = '';
        sp.removeEventListener('pointermove', onMove);
        sp.removeEventListener('pointerup', onUp);
      };
      sp.addEventListener('pointermove', onMove);
      sp.addEventListener('pointerup', onUp);
    });
  });
}

/* ==================== Custom Themed Selects ==================== */
let activePsSelect = null;

function splitSelectLabel(raw) {
  const text = String(raw || '').trim();
  const m = text.match(/^(.*?)\s*[（(]([^（）()]+)[）)]\s*$/);
  if (!m || !m[1].trim()) return { main: text, sub: '' };
  return { main: m[1].trim(), sub: m[2].trim() };
}

function renderSelectCopyHtml(raw) {
  const { main, sub } = splitSelectLabel(raw);
  return `<span class="ps-sel-copy"><span class="ps-sel-main">${esc(main)}</span>${sub ? `<span class="ps-sel-sub">${esc(sub)}</span>` : ''}</span>`;
}

function closeThemedSelect(restoreFocus = false) {
  const pop = $('#ps-select-pop');
  if (pop) {
    pop.hidden = true;
    pop.innerHTML = '';
  }
  if (activePsSelect) {
    activePsSelect.wrap?.classList.remove('is-open');
    activePsSelect.trig?.setAttribute('aria-expanded', 'false');
    if (restoreFocus) activePsSelect.trig?.focus();
    activePsSelect = null;
  }
}

function renderThemedSelectPop(ctx) {
  const pop = $('#ps-select-pop');
  if (!pop || !ctx) return;
  const { sel } = ctx;
  const curVal = sel.value;
  const buildOptBtn = (opt) => {
    if (opt.hidden) return '';
    const selected = opt.value === curVal;
    return `<button type="button" class="ps-select-opt" role="option" data-val="${esc(opt.value)}" aria-selected="${selected ? 'true' : 'false'}"${opt.disabled ? ' disabled' : ''}>${renderSelectCopyHtml(opt.textContent)}${selected ? '<span class="ps-opt-check" aria-hidden="true">✓</span>' : ''}</button>`;
  };
  const parts = [];
  for (const child of Array.from(sel.children)) {
    if (child.tagName === 'OPTGROUP') {
      const inner = Array.from(child.children).map(buildOptBtn).join('');
      if (inner) {
        if (child.label) parts.push(`<div class="ps-select-group">${esc(child.label)}</div>`);
        parts.push(inner);
      }
    } else if (child.tagName === 'OPTION') {
      parts.push(buildOptBtn(child));
    }
  }
  pop.innerHTML = parts.join('');
}

function positionThemedSelectPop(ctx) {
  const pop = $('#ps-select-pop');
  if (!pop || !ctx) return;
  const anchor = ctx.wrap.closest('.manual-custom-pill') || (ctx.sel.classList.contains('combo-main-select') && ctx.wrap.closest('.scene-strategy-combo')) || ctx.wrap;
  const rect = anchor.getBoundingClientRect();
  const minW = ctx.wrap.classList.contains('is-sub-chip') ? 112 : 120;
  const width = Math.max(Math.round(rect.width), minW);
  const left = Math.max(8, Math.min(Math.round(rect.left), window.innerWidth - width - 8));
  pop.style.width = `${width}px`;
  pop.style.left = `${left}px`;
  const popH = Math.min(pop.scrollHeight || 280, Math.round(window.innerHeight * 0.62), 340);
  const spaceBelow = window.innerHeight - rect.bottom - 10;
  if (spaceBelow >= popH || spaceBelow >= rect.top) {
    pop.style.top = `${Math.round(rect.bottom + 4)}px`;
    pop.style.bottom = 'auto';
  } else {
    pop.style.top = 'auto';
    pop.style.bottom = `${Math.round(window.innerHeight - rect.top + 4)}px`;
  }
}

function openThemedSelect(ctx) {
  const pop = $('#ps-select-pop');
  if (!pop || !ctx || ctx.sel.disabled) return;
  closeWorkflowPicker();
  const sameOpen = !pop.hidden && activePsSelect === ctx;
  closeThemedSelect();
  if (sameOpen) return;

  activePsSelect = ctx;
  ctx.wrap.classList.add('is-open');
  ctx.trig.setAttribute('aria-expanded', 'true');
  renderThemedSelectPop(ctx);
  pop.hidden = false;
  positionThemedSelectPop(ctx);
  const selBtn = pop.querySelector('.ps-select-opt[aria-selected="true"]');
  if (selBtn) selBtn.scrollIntoView({ block: 'nearest' });
}

function enhanceThemedSelect(sel) {
  if (!sel || sel.dataset.psEnhanced) return;
  if (sel.hidden || sel.closest('dialog') || sel.classList.contains('ps-no-enhance')) return;
  sel.dataset.psEnhanced = '1';

  const wrap = document.createElement('div');
  wrap.className = 'ps-select';
  if (sel.classList.contains('combo-main-select')) wrap.classList.add('is-combo-main');
  if (sel.closest('.combo-sub-chip')) wrap.classList.add('is-sub-chip');

  const trig = document.createElement('button');
  trig.type = 'button';
  trig.className = 'ps-select-trig';
  trig.setAttribute('aria-haspopup', 'listbox');
  trig.setAttribute('aria-expanded', 'false');
  if (sel.getAttribute('aria-label')) trig.setAttribute('aria-label', sel.getAttribute('aria-label'));
  trig.innerHTML = '<span class="ps-sel-copy"></span><span class="ps-select-caret" aria-hidden="true"><svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5L6 7.5L9 4.5"/></svg></span>';

  const inlineEditor = sel.dataset.inlineEditor ? document.getElementById(sel.dataset.inlineEditor) : null;
  sel.parentNode.insertBefore(wrap, sel);
  if (inlineEditor) wrap.append(inlineEditor);
  wrap.append(trig, sel);
  sel.classList.add('ps-native-select');
  sel.tabIndex = -1;

  const ctx = { sel, wrap, trig };
  inlineEditor?.addEventListener('focusin', () => closeThemedSelect());
  inlineEditor?.addEventListener('keydown', e => {
    if (e.altKey && e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      trig.focus();
      openThemedSelect(ctx);
    }
  });

  const sync = () => {
    const opt = sel.selectedOptions?.[0] || sel.options[sel.selectedIndex] || sel.options[0];
    const copyEl = trig.querySelector('.ps-sel-copy');
    if (copyEl) copyEl.outerHTML = renderSelectCopyHtml(opt ? opt.textContent : '');
    trig.disabled = !!sel.disabled;
    wrap.classList.toggle('is-disabled', !!sel.disabled);
    if (sel.disabled && activePsSelect === ctx) closeThemedSelect();
    if (activePsSelect === ctx) {
      renderThemedSelectPop(ctx);
      positionThemedSelectPop(ctx);
    }
  };

  /* 同步脚本里直接改写 .value / .selectedIndex / .disabled 的场景 */
  const valDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  if (valDesc) {
    Object.defineProperty(sel, 'value', {
      configurable: true,
      get() { return valDesc.get.call(sel); },
      set(v) { valDesc.set.call(sel, v); sync(); },
    });
  }
  const idxDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
  if (idxDesc) {
    Object.defineProperty(sel, 'selectedIndex', {
      configurable: true,
      get() { return idxDesc.get.call(sel); },
      set(v) { idxDesc.set.call(sel, v); sync(); },
    });
  }
  const disDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'disabled');
  if (disDesc) {
    Object.defineProperty(sel, 'disabled', {
      configurable: true,
      get() { return disDesc.get.call(sel); },
      set(v) { disDesc.set.call(sel, v); sync(); },
    });
  }

  new MutationObserver(sync).observe(sel, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['hidden', 'disabled', 'selected', 'label'],
  });
  sel.addEventListener('change', sync);

  trig.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    openThemedSelect(ctx);
  });
  trig.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openThemedSelect(ctx);
    }
  });

  sync();
}

function initThemedSelects() {
  $$('select').forEach(enhanceThemedSelect);
  const pop = $('#ps-select-pop');
  if (!pop || pop.dataset.wired) return;
  pop.dataset.wired = '1';

  pop.addEventListener('click', e => {
    e.stopPropagation();
    const btn = e.target.closest('.ps-select-opt');
    if (!btn || btn.disabled || !activePsSelect) return;
    const { sel } = activePsSelect;
    const nextVal = btn.dataset.val ?? '';
    const changed = sel.value !== nextVal;
    sel.value = nextVal;
    closeThemedSelect(true);
    if (changed) sel.dispatchEvent(new Event('change', { bubbles: true }));
  });

  document.addEventListener('click', e => {
    if (!pop.hidden && !e.target.closest('#ps-select-pop, .ps-select')) {
      closeThemedSelect();
    }
  });
  document.addEventListener('keydown', e => {
    if (pop.hidden || !activePsSelect) return;
    const opts = Array.from(pop.querySelectorAll('.ps-select-opt:not(:disabled)'));
    if (e.key === 'Escape') {
      e.preventDefault();
      closeThemedSelect(true);
      return;
    }
    if (!opts.length) return;
    const curIdx = opts.findIndex(o => o.classList.contains('is-focused') || o.getAttribute('aria-selected') === 'true');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      opts.forEach(o => o.classList.remove('is-focused'));
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      const next = opts[(curIdx + delta + opts.length) % opts.length];
      next.classList.add('is-focused');
      next.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      const hit = pop.querySelector('.ps-select-opt.is-focused:not(:disabled)');
      if (hit) {
        e.preventDefault();
        hit.click();
      }
    }
  });
  window.addEventListener('resize', () => closeThemedSelect());
  document.addEventListener('scroll', e => {
    if (!pop.hidden && e.target !== pop && !pop.contains(e.target)) {
      closeThemedSelect();
    }
  }, true);
}

/* ==================== Event Wiring ==================== */
function wireEvents() {
  $("#lb-open-tab")?.addEventListener("click",e=>{
    const bridge=window.chrome?.webview;
    if (!bridge?.postMessage) return;
    e.preventDefault();
    const url=litePreviewBrowserUrl(state.lightboxPayload?.url);
    if (!url) return toast("这张临时图不能在浏览器打开，可以在这里预览。",true);
    bridge.postMessage("lite-preview:"+url);
  });
  document.addEventListener('click', e => {
    const panel = $('#seq-cards .card-expression[open], #para-manual-grid .card-expression[open]');
    if (panel && !e.target.closest('.card-expression')) panel.open = false;
  });
  $('#seq-cards').addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const panel = e.target.closest('.card-expression[open]');
    if (!panel) return;
    e.preventDefault();
    e.stopPropagation();
    panel.open = false;
    panel.querySelector('summary').focus();
  });
  document.addEventListener('pointerover', updateUpscaleHoverSize);
  document.addEventListener('focusin', updateUpscaleHoverSize);
  initThemedSelects();
  $$('.main-nav button').forEach(btn => btn.addEventListener('click', () => switchPage(btn.dataset.page)));
  $('#theme-picker').addEventListener('change', e => {
    applyTheme(e.target.value);
    if (state.settings) state.settings.theme = e.target.value;
    void api('/api/settings', { method: 'POST', body: JSON.stringify({ theme: e.target.value }) });
  });
  $('#font-size-picker').addEventListener('change', e => {
    const px = Number(e.target.value) || 13;
    applyFontSize(px);
    if (state.settings) state.settings.fontSize = px;
    void api('/api/settings', { method: 'POST', body: JSON.stringify({ fontSize: px }) });
  });
  $$('#seq-dock-btns button').forEach(btn => btn.addEventListener('click', () => {
    const dock = btn.dataset.dock;
    applySeqDock(dock);
    if (state.settings) state.settings.seqDock = dock;
    void api('/api/settings', { method: 'POST', body: JSON.stringify({ seqDock: dock }) });
  }));
  $('#ai-model-picker').addEventListener('change', e => {
    if (state.settings) state.settings.activeModel = e.target.value;
    void api('/api/settings', { method: 'POST', body: JSON.stringify({ activeModel: e.target.value }) });
    const label = e.target.selectedOptions?.[0]?.textContent || e.target.value;
    toast(`已切换 AI：${label}`);
  });
  $('#btn-memory-quick').addEventListener('click', () => {
    $('#modal-settings')?.close();
    state.assetsSub = 'memories';
    switchPage('assets');
  });

  $$('[data-close-dialog]').forEach(btn => btn.addEventListener('click', () => btn.closest('dialog')?.close()));
  const wireBackdropClose = (dlg) => {
    if (!dlg) return;
    let downOutside = false;
    const isOutside = (e) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    dlg.addEventListener('pointerdown', e => {
      downOutside = e.target === dlg && isOutside(e);
    });
    dlg.addEventListener('click', e => {
      if (!e.detail || e.target !== dlg) { downOutside = false; return; }
      if (downOutside && isOutside(e)) dlg.close();
      downOutside = false;
    });
  };
  ['#modal-picker', '#modal-history', '#modal-settings', '#modal-char-ai', '#modal-confirm'].forEach(sel => wireBackdropClose($(sel)));
  $('#modal-lightbox').addEventListener('click', e => {
    if (e.target === $('#modal-lightbox')) {
      $('#modal-lightbox').close();
    } else if (e.target === $('#lb-stage')) {
      if (lbState.moved) { lbState.moved = false; return; }
      $('#modal-lightbox').close();
    }
  });
  $('#lb-wheel-zoom')?.addEventListener('change', async e => {
    const enabled = !!e.target.checked;
    state.settings = state.settings || {};
    state.settings.lightboxWheelZoom = enabled;
    await api('/api/settings', { method: 'POST', body: JSON.stringify({ lightboxWheelZoom: enabled }) }).catch(() => { });
  });

  const stepInLightbox = delta => {
    if (lbGallery) stepLightboxGallery(delta);
    else if (lbSequence?.navMode === 'history') stepLightboxHistory(delta);
    else stepLightboxCard(delta);
  };
  const setLightboxMode = mode => {
    if (!lbSequence || mode === lbSequence.navMode) return;
    const { records, index } = lightboxVersions();
    if (mode === 'history' ? records.length < 2 : lbSequence.bucket.items.length < 2) return;
    lbSequence.navMode = mode;
    if ((mode === 'cards' || index < 0) && records.length && index !== records.length - 1) {
      showLightboxCardRecord(lbSequence.item, lbSequence.bucket.items.indexOf(lbSequence.item), records.at(-1), records);
    } else syncLightboxNavigation();
  };
  $('#lb-mode-history').addEventListener('click', () => setLightboxMode('history'));
  $('#lb-mode-cards').addEventListener('click', () => setLightboxMode('cards'));
  $('#lb-card-prev').addEventListener('click', () => stepInLightbox(-1));
  $('#lb-card-next').addEventListener('click', () => stepInLightbox(1));
  document.addEventListener('keydown', e => {
    if (!$('#modal-lightbox').open || (!lbSequence && !lbGallery) || e.altKey || e.ctrlKey || e.metaKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    if (lbGallery?.kind === 'batch' && e.target?.closest?.('input, textarea, select, [contenteditable], button:not(#lb-card-prev):not(#lb-card-next), a, [role=slider], [role=spinbutton]')) return;
    e.preventDefault();
    stepInLightbox(e.key === 'ArrowLeft' ? -1 : 1);
  });
  $('#modal-lightbox').addEventListener('close', () => {
    const previous = lbSequence;
    lbSequence = null;
    lbGallery = null;
    if (previous?.changedHistory && currentSeqBucket() === previous.bucket) renderSeqCards();
  });
  $('#lb-zoom-in')?.addEventListener('click', () => applyLightboxZoom(lbState.zoom * 1.25));
  $('#lb-zoom-out')?.addEventListener('click', () => applyLightboxZoom(lbState.zoom / 1.25));
  $('#lb-zoom-reset').addEventListener('click', () => applyLightboxZoom(1));
  $('#lb-stage').addEventListener('wheel', e => {
    if (!state.settings?.lightboxWheelZoom) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    applyLightboxZoom(lbState.zoom * factor, e.clientX, e.clientY);
  }, { passive: false });
  $('#lb-stage').addEventListener('pointerdown', e => {
    if (e.button !== 0 || lbState.zoom <= 1.02) {
      lbState.moved = false;
      return;
    }
    const stage = $('#lb-stage');
    lbState.dragging = true;
    lbState.moved = false;
    lbState.startX = e.clientX;
    lbState.startY = e.clientY;
    lbState.scrollL = stage.scrollLeft;
    lbState.scrollT = stage.scrollTop;
  });
  window.addEventListener('pointermove', e => {
    if (!lbState.dragging) return;
    const dx = e.clientX - lbState.startX;
    const dy = e.clientY - lbState.startY;
    const stage = $('#lb-stage');
    if (!lbState.moved && Math.hypot(dx, dy) > 5) {
      lbState.moved = true;
      stage?.classList.add('panning');
    }
    if (lbState.moved && stage) {
      stage.scrollLeft = lbState.scrollL - dx;
      stage.scrollTop = lbState.scrollT - dy;
    }
  });
  const endLbDrag = () => {
    if (!lbState.dragging) return;
    lbState.dragging = false;
    $('#lb-stage')?.classList.remove('panning');
    setTimeout(() => { lbState.moved = false; }, 0);
  };
  window.addEventListener('pointerup', endLbDrag);
  window.addEventListener('pointercancel', endLbDrag);
  $('#lb-img').addEventListener('click', e => {
    if (lbState.moved) { lbState.moved = false; return; }
    applyLightboxZoom(Math.abs(lbState.zoom - 1) > 0.05 ? 1 : 2, e.clientX, e.clientY);
  });
  $('#lb-fav-img').addEventListener('click', () => {
    if (state.lightboxPayload) toggleImageBookmark(state.lightboxPayload);
  });

  // Global character & preset star toggle
  document.body.addEventListener('click', async e => {
    const starBtn = e.target.closest('[data-star-char]');
    if (starBtn) {
      e.stopPropagation();
      try {
        const res = await api('/api/library/star', { method: 'POST', body: JSON.stringify({ id: starBtn.dataset.starChar }) });
        state.library = res.library;
        buildIndexes();
        if (state.page === 'assets' && state.assetsSub === 'chars') renderAssetsChars();
        if ($('#modal-picker').open) renderPickerList();
      } catch (err) { toast(err.message, true); }
      return;
    }
    const starPreset = e.target.closest('[data-star-preset]');
    if (starPreset) {
      e.stopPropagation();
      try {
        const res = await api('/api/library/star-preset', { method: 'POST', body: JSON.stringify({ id: starPreset.dataset.starPreset }) });
        state.library = res.library;
        buildIndexes();
        if (state.page === 'assets' && state.assetsSub === 'presets') renderAssetsPresets();
        if ($('#modal-picker').open) renderPickerList();
      } catch (err) { toast(err.message, true); }
      return;
    }
    const outfitBtn = e.target.closest('[data-cycle-card-outfit]');
    if (outfitBtn) {
      e.stopPropagation();
      const id = outfitBtn.dataset.cycleCardOutfit;
      const inPicker = !!outfitBtn.closest('#modal-picker') && state.pickerContext?.kind === 'char';
      const target = inPicker ? state.pickerContext.target : 'preview';
      const res = cycleCharOutfit(id, target);
      if (!res) return;
      if (inPicker) {
        renderPickerList();
        if (target === 'single') renderSinglePage();
        else renderSeqAttachments();
        scheduleWorkspaceSave();
      } else {
        renderAssetsChars();
      }
      toast(`已切换服装：${res.outfit.name}`);
      return;
    }
    const editCharBtn = e.target.closest('[data-edit-char]');
    if (editCharBtn) {
      e.stopPropagation();
      const ch = state.charById.get(editCharBtn.dataset.editChar);
      if (ch) openCharEditDialog(ch);
      return;
    }
    const delCharBtn = e.target.closest('[data-del-char]');
    if (delCharBtn) {
      e.stopPropagation();
      const id = delCharBtn.dataset.delChar;
      const ch = state.charById.get(id);
      const ok = await uiConfirm({
        title: '删除角色',
        message: `确认删除角色「${ch?.name || id}」？`,
        sub: ch?.userAdded ? '删除后不可直接撤销（需重新添加）。' : '内置角色可在右上角「恢复内置」还原。',
        okText: '确认删除',
        danger: true,
      });
      if (!ok) return;
      try {
        const res = await api('/api/library/character/' + encodeURIComponent(id), { method: 'DELETE' });
        state.library = res.library;
        for (const k of ['single', 'story', 'para']) {
          if (state.workspace?.[k]?.charIds?.includes(id)) {
            state.workspace[k].charIds = state.workspace[k].charIds.filter(x => x !== id);
          }
        }
        buildIndexes();
        renderAssetsChars();
        if ($('#modal-picker').open) renderPickerList();
        if (state.page === 'single') renderSinglePage();
        else if (state.page === 'story' || state.page === 'para') renderSeqAttachments();
        scheduleWorkspaceSave();
        toast('已删除角色');
      } catch (err) { toast(err.message, true); }
      return;
    }
    const editPresetBtn = e.target.closest('[data-edit-preset]');
    if (editPresetBtn) {
      e.stopPropagation();
      const p = state.presetById.get(editPresetBtn.dataset.editPreset);
      if (p) openPresetEditDialog(p);
      return;
    }
    const delPresetBtn = e.target.closest('[data-del-preset]');
    if (delPresetBtn) {
      e.stopPropagation();
      const id = delPresetBtn.dataset.delPreset;
      const p = state.presetById.get(id);
      const ok = await uiConfirm({
        title: '删除预设',
        message: `确认删除预设「${p?.name || id}」？`,
        sub: p?.userAdded ? '删除后不可直接撤销（需重新添加）。' : '内置预设可在右上角「恢复内置」还原。',
        okText: '确认删除',
        danger: true,
      });
      if (!ok) return;
      try {
        const res = await api('/api/library/preset/' + encodeURIComponent(id), { method: 'DELETE' });
        state.library = res.library;
        for (const k of ['single', 'story', 'para']) {
          if (state.workspace?.[k]?.presetIds?.includes(id)) {
            state.workspace[k].presetIds = state.workspace[k].presetIds.filter(x => x !== id);
            if (state.workspace[k].presetScopes) delete state.workspace[k].presetScopes[id];
          }
        }
        buildIndexes();
        renderAssetsPresets();
        if ($('#modal-picker').open) renderPickerList();
        if (state.page === 'single') renderSinglePage();
        else if (state.page === 'story' || state.page === 'para') renderSeqAttachments();
        scheduleWorkspaceSave();
        toast('已删除预设');
      } catch (err) { toast(err.message, true); }
    }
  });

  // ---- Single Image Page ----
  $('#sg-pick-char').addEventListener('click', () => openPicker('single', 'char'));
  $('#sg-pick-preset').addEventListener('click', () => openPicker('single', 'preset'));
  $('#sg-ignore-cloth')?.addEventListener('change', e => {
    state.workspace.single.ignoreCloth = e.target.checked;
    renderSinglePage();
    scheduleWorkspaceSave();
  });
  $('#sg-idea').addEventListener('input', e => { state.workspace.single.idea = e.target.value; scheduleWorkspaceSave(); });
  $('#sg-idea-clear').addEventListener('click', () => { state.workspace.single.idea = ''; renderSinglePage(); scheduleWorkspaceSave(); });
  $('#sg-preview-text').addEventListener('input', e => {
    const preview = singlePreview?.owner === state.workspace.single ? singlePreview : singlePreviewTexts();
    const owner = state.workspace.single;
    const side = state.singleViewMode;
    if (owner.previewCleared && Object.hasOwn(owner.previewCleared, side)) {
      delete owner.previewCleared[side];
      preview[side].cleared = false;
      scheduleWorkspaceSave();
    }
    preview[side].text = e.target.value;
  });
  $('#sg-note').addEventListener('input', e => { state.workspace.single.note = e.target.value; refreshSinglePreview(); scheduleWorkspaceSave(); });
  $('#sg-syntax').addEventListener('change', e => { state.workspace.single.syntax = e.target.value; renderSinglePage(); scheduleWorkspaceSave(); });
  $('#sg-workflow').addEventListener('change', e => { state.workspace.single.workflow = e.target.value; syncWorkflowPinButtons(); syncRenderFrameControls(); scheduleWorkspaceSave(); });
  $('#sg-wf-trigger').addEventListener('click', e => { e.stopPropagation(); openWorkflowPicker($('#sg-wf-trigger'), $('#sg-workflow')); });
  $('#sg-seed').addEventListener('input', e => { state.workspace.single.seed = e.target.value; scheduleWorkspaceSave(); });
  $$('#sg-orient button').forEach(btn => btn.addEventListener('click', () => {
    state.workspace.single.orient = btn.dataset.val;
    setSeg('#sg-orient', btn.dataset.val);
    scheduleWorkspaceSave();
  }));
  $$('#sg-target-mode button').forEach(btn => btn.addEventListener('click', () => {
    state.singleTargetMode = btn.dataset.val;
    setSeg('#sg-target-mode', btn.dataset.val);
  }));
  $$('#sg-view-mode button').forEach(btn => btn.addEventListener('click', () => {
    state.singleViewMode = btn.dataset.val;
    renderSinglePage();
  }));
  $('#sg-group-tabs').addEventListener('click', e => {
    const btn = e.target.closest('[data-sg-group]');
    if (!btn) return;
    state.singleGroup = btn.dataset.sgGroup;
    state.singleScopeTouched = true;
    state.singleCatPinned = false;
    state.singleTagLimit = 180;
    renderSinglePage();
  });
  $('#sg-subcat-pills').addEventListener('click', e => {
    const btn = e.target.closest('[data-sg-cat]');
    if (!btn) return;
    if (btn.dataset.sgCat) state.singleCat = btn.dataset.sgCat;
    state.singleScopeTouched = true;
    state.singleCatPinned = Boolean(btn.dataset.sgCat);
    state.singleTagLimit = 180;
    renderSinglePage();
  });
  $('#sg-tag-search').addEventListener('input', () => { state.singleTagLimit = 180; renderSinglePage(); });
  $('#sg-tag-pool').addEventListener('click', e => {
    if (e.target.closest('[data-sg-tag-more]')) { state.singleTagLimit += 180; renderSinglePage(); return; }
    const btn = e.target.closest('[data-sg-tag]');
    if (!btn) return;
    const en = btn.dataset.sgTag;
    const s = state.workspace.single;
    const isNeg = state.singleTargetMode === 'neg';
    const key = isNeg ? 'negTags' : 'posTags';
    s[key] = normalizeTagEntries(s[key]);
    const idx = s[key].findIndex(x => norm(x.en) === norm(en));
    if (idx >= 0) s[key].splice(idx, 1);
    else s[key].push({ en, weight: e.shiftKey ? 1.2 : 1 });
    state.singleViewMode = state.singleTargetMode;
    renderSinglePage();
    scheduleWorkspaceSave();
  });
  $('#sg-selected-chips').addEventListener('click', e => {
    const s = state.workspace.single;
    const key = state.singleViewMode === 'neg' ? 'negTags' : 'posTags';
    const wBtn = e.target.closest('[data-sg-w]');
    if (wBtn) {
      const idx = Number(wBtn.dataset.sgW);
      const entry = s[key]?.[idx];
      if (!entry) return;
      entry.weight = Math.max(0.5, Math.min(1.6, Number(((entry.weight || 1) + Number(wBtn.dataset.delta)).toFixed(1))));
      renderSinglePage();
      scheduleWorkspaceSave();
      return;
    }
    const delBtn = e.target.closest('[data-sg-del]');
    if (delBtn) {
      s[key].splice(Number(delBtn.dataset.sgDel), 1);
      renderSinglePage();
      scheduleWorkspaceSave();
    }
  });
  $('#sg-attach-chips').addEventListener('click', e => {
    const aBtn = e.target.closest('[data-sg-toggle-acc]');
    if (aBtn) {
      const on = toggleCharAccessory(aBtn.dataset.sgToggleAcc, aBtn.dataset.accIdx, 'single');
      renderSinglePage();
      scheduleWorkspaceSave();
      toast(on ? '已开启配件' : '已关闭配件');
      return;
    }
    const oBtn = e.target.closest('[data-sg-cycle-outfit]');
    if (oBtn) {
      const res = cycleCharOutfit(oBtn.dataset.sgCycleOutfit, 'single');
      if (res) {
        renderSinglePage();
        scheduleWorkspaceSave();
        toast(`已切换服装：${res.outfit.name}`);
      }
      return;
    }
    const cBtn = e.target.closest('[data-sg-rm-char]');
    if (cBtn) {
      state.workspace.single.charIds = (state.workspace.single.charIds || []).filter(x => x !== cBtn.dataset.sgRmChar);
      renderSinglePage();
      scheduleWorkspaceSave();
    }
    const pBtn = e.target.closest('[data-sg-rm-preset]');
    if (pBtn) {
      const next = setSelectedPreset(state.workspace.single, pBtn.dataset.sgRmPreset, '', false);
      Object.assign(state.workspace.single, { presetIds: next.ids, presetScopes: next.scopes });
      renderSinglePage();
      scheduleWorkspaceSave();
    }
  });
  const referencePanel = $('#sg-ref');
  const referenceDrop = $('#sg-ref-drop');
  const referenceResults = $('#sg-ref-results');
  const referenceGroups = $('#sg-ref-groups');
  const referenceStatus = $('#sg-ref-status');
  const referenceApply = $('#sg-ref-apply');
  const referenceReplace = $('#sg-ref-replace');
  const referenceVision = $('#sg-ref-vision');
  const referenceMode = $('#sg-ref-mode');
  const referenceAll = $('#sg-ref-all');
  const setupTagger = $('#lite-local-tagger');
  const setupChoice = $('#lite-tagger-choice');
  const setupPath = $('#lite-tagger-path');
  const setupMessage = $('#lite-tagger-message');
  const setupSave = $('#lite-tagger-save'), setupUnlink = $('#lite-tagger-unlink');
  let installedTaggers = [], referenceEmbedded = false;
  function updateTaggerModels(models) {
    installedTaggers = Array.isArray(models)?models:[];
    const prev = referenceMode.value;
    referenceMode.replaceChildren(...installedTaggers.filter(m=>m.ready).map(m=>new Option(m.label,m.id)));
    if([...referenceMode.options].some(o=>o.value===prev)) referenceMode.value=prev;
    referenceMode.hidden = !referenceMode.options.length;
    $('#sg-local-tagger-status').textContent=referenceMode.hidden?'本机未配置打标器；仍可读取 PNG 原提示词。':'当前只显示本机可用档位。';
    referenceVision.hidden = referenceMode.hidden || !referenceEmbedded || !referenceFile;
  }
  async function refreshLocalTaggers() {
    try { const v=await api('/api/local-taggers'); updateTaggerModels(v.models); }
    catch { updateTaggerModels([]); }
  }
  function fillTaggerSetup() {
    const entry=installedTaggers.find(x=>x.id===setupChoice.value);
    setupPath.value=entry?.modelDir||'';
    const link=$('#lite-tagger-download');
    link.hidden=!entry; if(entry) link.href=entry.url;
    setupSave.disabled=!entry; setupUnlink.disabled=!entry?.modelDir;
    setupMessage.textContent=entry?.ready?'此档位已配置，可在参考图里选择。':entry?.missing?.length?'缺少 '+entry.missing.join('、'):'未配置。';
  }
  $$('[data-local-tagger-setup]').forEach(btn=>btn.addEventListener('click',async()=>{
    await refreshLocalTaggers();
    setupChoice.replaceChildren(...installedTaggers.map(m=>new Option(m.label,m.id)));
    if(referenceMode.value) setupChoice.value=referenceMode.value;
    fillTaggerSetup();
    if(!setupTagger.open) setupTagger.showModal();
  }));
  setupChoice.addEventListener('change',fillTaggerSetup);
  async function saveTaggerSetup(remove=false) {
    const dir=setupPath.value.trim();
    if(!remove&&!dir){setupMessage.textContent='先粘贴本机模型文件夹的完整路径。';return}
    setupChoice.disabled=setupPath.disabled=setupSave.disabled=setupUnlink.disabled=true;
    setupMessage.textContent='正在检查本机文件和 Python 环境…';
    try {
      const data=await api('/api/local-taggers',{method:'POST',body:JSON.stringify({mode:setupChoice.value,modelDir:remove?'':dir})});
      updateTaggerModels(data.models);fillTaggerSetup();
    } catch(err) { setupMessage.textContent=err.message; }
    finally { setupChoice.disabled=setupPath.disabled=false; setupSave.disabled=!setupChoice.value; setupUnlink.disabled=!installedTaggers.find(x=>x.id===setupChoice.value)?.modelDir; }
  }
  setupSave.addEventListener('click',()=>saveTaggerSetup());
  setupUnlink.addEventListener('click',()=>saveTaggerSetup(true));
  void refreshLocalTaggers();

  let referenceFile, referenceAbort, referenceRequest = 0, referenceTerms = [];
  const referenceSelected = new Set();
  function paintReferenceSelection() {
    for (const button of referenceGroups.querySelectorAll('[data-ref-index]')) {
      button.setAttribute('aria-pressed', String(referenceSelected.has(Number(button.dataset.refIndex))));
    }
    for (const section of referenceGroups.querySelectorAll('.ref-item-group')) {
      const indices = [...section.querySelectorAll('[data-ref-index]')].map(x=>Number(x.dataset.refIndex));
      const count = indices.filter(i=>referenceSelected.has(i)).length;
      const check = section.querySelector('input');
      check.checked = count === indices.length;
      check.indeterminate = count > 0 && count < indices.length;
      section.querySelector('.ref-count').textContent = count + ' / ' + indices.length;
    }
    const count = referenceSelected.size, total = referenceTerms.length;
    $('#sg-ref-count').textContent = '已选 ' + count + ' / ' + total;
    referenceAll.setAttribute('aria-pressed', String(total > 0 && count===total));
    referenceAll.dataset.partial = String(count > 0 && count < total);
    referenceAll.disabled = !total;
    referenceApply.disabled = !count;
    referenceReplace.disabled = !count;
    referenceApply.textContent = count ? '添加 ' + count + ' 个标签' : '添加所选标签';
  }
  function toggleReferenceSet(indices) {
    const clear = indices.every(i=>referenceSelected.has(i));
    indices.forEach(i=>clear ? referenceSelected.delete(i) : referenceSelected.add(i));
    paintReferenceSelection();
  }
  referenceAll.addEventListener('click', () => toggleReferenceSet(referenceTerms.map((_,i)=>i)));
  function clearReferenceResults() {
    referenceEmbedded = false;
    referenceVision.hidden = true;
    referenceResults.hidden = true;
    referenceGroups.replaceChildren();
    $('#sg-ref-rating').hidden = true;
    referenceApply.disabled = true;
    referenceReplace.disabled = true;
    referenceTerms = [];
    referenceSelected.clear();
  }
  function showReferenceResult(res,cached=false) {
    const embedded = referenceEmbedded = res.source === 'metadata';
    const data = embedded ? readEmbeddedReverse(res.metadata) : normalizeVisionReverse(res, res.model);
    const groups = classifyReferenceTags(data.positive, state.library.categories || [], k => state.zhMap.get(k));
    const classification = $('#sg-ref-rating');
    classification.textContent = groups.rating.length ? '图片分级（不加入提示词）：' + groups.rating.map(item => item.zh + ' · ' + item.tag).join(' / ') : '';
    classification.hidden = !groups.rating.length;
    referenceGroups.innerHTML = Object.entries(groups).filter(([axis,items])=>axis !== 'rating' && items.length).map(([axis, items]) => {
      const indices = items.map(item => referenceTerms.push({tag:item.tag,group:axis})-1);
      return '<div class="ref-item-group"><details class="ref-group"><summary>' +
        esc(REFERENCE_GROUPS[axis]) + '<small class="ref-count"></small></summary><div class="ref-tags">' +
        items.map((item,i) => '<button type="button" class="ref-pill" data-ref-index="' + indices[i] + '" title="' + esc(item.tag) + '">' +
          esc(item.zh ? item.zh + ' · ' + item.tag : item.tag) + '<span class="ref-x" aria-hidden="true">×</span></button>').join('') +
        '</div></details><label class="ref-group-check" title="全选或取消本组"><input type="checkbox" data-ref-group aria-label="' +
        esc('全选本组：' + REFERENCE_GROUPS[axis]) + '"></label></div>';
    }).join('');
    referenceVision.hidden = !embedded || !referenceFile || referenceMode.hidden;
    $('#sg-ref-select-top').hidden = !referenceTerms.length;
    paintReferenceSelection();
    referenceResults.hidden = !referenceTerms.length && !embedded && !groups.rating.length;
    referenceStatus.textContent = (cached ? '历史结果 · ' : '') + (embedded ? '来源：图片原提示词' : '来源：' + imageTaggerLabel(res.model) + '（估计）') +
      (referenceTerms.length ? '。勾选你想借用的标签。' : '。这张图没有读到可选标签。');
  }
  mountTagHistory($('#sg-tag-history'), result => {
    ++referenceRequest;
    referenceAbort?.abort();
    referenceAbort = undefined;
    referenceMode.disabled = false;
    referenceFile = null;
    clearReferenceResults();
    showReferenceResult(result,true);
  }, imageTaggerLabel);
  async function loadSingleReference(file, forceVision = false) {
    if (!file) return;
    const request = ++referenceRequest;
    referenceAbort?.abort();
    const controller = new AbortController();
    referenceAbort = controller;
    referenceMode.disabled = false;
    clearReferenceResults();
    referenceFile = null;
    if (!file.type.startsWith('image/')) { referenceStatus.textContent = '请选择图片文件。'; return; }
    if (file.size > 10 * 1024 * 1024) { referenceStatus.textContent = '图片超过 10 MB，请缩小后再试。'; return; }
    referenceFile = file;
    const taggerMode = referenceMode.value || 'none';
    referenceMode.disabled = true;
    referenceStatus.textContent = '正在读取参考图…';
    try {
      const {result,cached} = await getOrTagImage(file,taggerMode,forceVision,controller.signal,async () => {
        const imageDataUrl = await readTaggerDataUrl(file);
        controller.signal.throwIfAborted();

        return runTimedImageTagger(referenceStatus, taggerMode, controller.signal, () => request === referenceRequest,
          () => api('/api/ai/vision-tag',{method:'POST',signal:controller.signal,body:JSON.stringify({imageDataUrl,forceVision,localOnly:true,taggerMode})}));
      });
      if (request === referenceRequest) showReferenceResult(result,cached);
    } catch (err) {
      if (request === referenceRequest && !controller.signal.aborted) referenceStatus.textContent = '打标失败：' + err.message;
    } finally {
      if (request === referenceRequest) { referenceMode.disabled = false; referenceAbort = undefined; }
    }
  }
  referenceDrop.addEventListener('click', () => $('#sg-ref-file').click());
  $('#sg-ref-file').addEventListener('change', e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    loadSingleReference(file);
  });
  referenceDrop.addEventListener('dragover', e => { e.preventDefault(); referenceDrop.classList.add('dragging'); });
  referenceDrop.addEventListener('dragleave', () => referenceDrop.classList.remove('dragging'));
  referenceDrop.addEventListener('drop', e => {
    e.preventDefault(); referenceDrop.classList.remove('dragging'); loadSingleReference(e.dataTransfer?.files?.[0]);
  });
  document.addEventListener('paste', e => {
    if (!referencePanel.open || $('#page-single').hidden || document.querySelector('dialog[open]') ||
        e.target.closest?.('input, textarea, [contenteditable]')) return;
    const file = Array.from(e.clipboardData?.files || []).find(x=>x.type.startsWith('image/'));
    if (!file) return;
    e.preventDefault();
    loadSingleReference(file);
  });
  referenceVision.addEventListener('click', () => loadSingleReference(referenceFile, true));
  referenceGroups.addEventListener('click', e => {
    const chip = e.target.closest('[data-ref-index]');
    if (chip) toggleReferenceSet([Number(chip.dataset.refIndex)]);
  });
  referenceGroups.addEventListener('change', e => {
    if (!e.target.matches('[data-ref-group]')) return;
    toggleReferenceSet([...e.target.closest('.ref-item-group').querySelectorAll('[data-ref-index]')].map(b=>Number(b.dataset.refIndex)));
  });
  function applyReferenceSelection(replace) {
    const picks = referenceTerms.filter((_,i)=>referenceSelected.has(i));
    if (!picks.length) return;
    const single = state.workspace.single;
    const preview = singlePreviewTexts().pos;
    const current = normalizeTagEntries(single.posTags);
    const plan = planReferenceImport(current,picks,{replace,source:preview.source,text:preview.text,compose:entries=>{
      const original = single.posTags;
      try { single.posTags = entries; return singlePromptText(false); }
      finally { single.posTags = original; }
    }});
    if (plan.added || plan.removed) {
      single.posTags = plan.entries;
      state.singleViewMode = 'pos';
      renderSinglePage();
      scheduleWorkspaceSave();
    }
    paintReferenceSelection();
    if (plan.removed) {
      referenceStatus.textContent = '已移除 ' + plan.removed + ' 个旧参考词' +
        (plan.added ? '，加入 ' + plan.added + ' 个新词。' : '，保留已存在的所选词。');
    } else if (plan.added) {
      referenceStatus.textContent = '已加入 ' + plan.added + ' 个标签。' + (replace ? ' 本次没有可替换的旧参考词。' : '');
    } else {
      referenceStatus.textContent = plan.rejected ? '所选新词被当前限定预设覆盖，未改动旧词。' : '所选标签已在提示词里。';
    }
    if (plan.rejected && (plan.added || plan.removed)) referenceStatus.textContent += ' 部分标签被当前限定预设覆盖。';
  }
  referenceApply.addEventListener('click', () => applyReferenceSelection(false));
  referenceReplace.addEventListener('click', () => applyReferenceSelection(true));
  $('#sg-copy-prompt').addEventListener('click', () => copyText($('#sg-preview-text').value));
  $('#sg-clear-tags').addEventListener('click', () => {
    const side = state.singleViewMode;
    const owner = state.workspace.single;
    owner[side === 'neg' ? 'negTags' : 'posTags'] = [];
    owner.previewCleared = { ...owner.previewCleared, [side]: singlePromptText(side === 'neg') };
    renderSinglePage();
    scheduleWorkspaceSave();
  });
  $('#sg-ai-pick').addEventListener('click', async () => {
    const s = state.workspace.single;
    const idea = $('#sg-idea').value.trim();
    if (!idea) return toast('请先输入单图画面描述', true);
    const btn = $('#sg-ai-pick');
    btn.disabled = true;
    btn.textContent = '配词中…';
    try {
      const characters = (s.charIds || []).map(id => state.charById.get(id)).filter(Boolean);
      const presets = selectedPresetsOrThrow(s);
      const res = await api('/api/ai/select-tags', {
        method: 'POST',
        body: JSON.stringify({
          idea,
          modelChoice: currentModelChoice(),
          characters,
          ignoreCloth: !!s.ignoreCloth,
          charOutfits: s.charOutfits || {},
          charAccessories: s.charAccessories || {},
          presets,
        }),
      });
      if (s !== state.workspace.single) return;
      singlePreviewTexts();
      const mergeAiTags = (list, words, draft) => {
        const old = normalizeTagEntries(list);
        const seen = new Set([...old.map(t=>singleTermKey(t.en)), ...singlePromptKeys(draft.text)]);
        return [...old, ...words.filter(word => {
          const k=singleTermKey(word);
          if (!k || seen.has(k)) return false;
          seen.add(k); return true;
        }).map(en=>({ en, weight: 1 }))];
      };
      s.posTags = mergeAiTags(s.posTags, applyScopedPromptTags(res.positive || [], presets, state.library.categories || []), singlePreview.pos);
      if (res.negative?.length) s.negTags = mergeAiTags(s.negTags, res.negative, singlePreview.neg);
      if (!s.note?.trim() && !presets.some(p => p.presetScope === 'pose')) s.note = res.note || '';
      state.singleViewMode = 'pos';
      renderSinglePage();
      scheduleWorkspaceSave();
      toast(`${res.model}：${res.reply}`);
    } catch (err) {
      toast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '🤖 AI 配词';
    }
  });
  $('#sg-hist-btn').addEventListener('click', openSingleHistory);
  $('#sg-render-btn').addEventListener('click', async () => {
    const s = state.workspace.single;
    try { selectedPresetsOrThrow(s); } catch (err) { return toast(err.message, true); }
    const preview = singlePreviewTexts();
    const positive = preview.pos.text.trim();
    const negative = preview.neg.text.trim() || 'lowres, bad anatomy, extra fingers';
    if (!positive) return toast('请先选词或用 AI 配词', true);
    const btn = $('#sg-render-btn');
    if (s.pendingJob) return toast('当前单图正在出图或排队中');
    const ctl = new AbortController();
    state.activeAborts.add(ctl);
    const startedAt = Date.now();
    btn.disabled = true;
    $('#sg-stop-comfy').hidden = false;
    s.statusTone = 'queued';
    s.statusText = '正在提交单图到 ComfyUI…';
    s.pendingJob = { promptId: '', mode: 'render', startedAt, activeStartedAt: 0, queued: true, label: s.statusText };
    renderSingleResult();
    const historyTitle = s.idea?.trim() || '\u5355\u56fe';
    const submitted = {positive:[positive],negative:[negative]};
    const renderOptions = { frame: s.renderFrame, fastOutput: fastModeFor('single') };
    try {
      const out = await runComfyPrompt({
        workflowName: s.workflow,
        ...renderOptions,
        workflowOverrides: getWorkflowOverrides(s.workflow),
        positive,
        gellyContext: gellyRenderContext(s),
        negative,
        seed: s.seed,
        orient: s.orient,
        loraConfig: getLoraState(),
        activeCharLoras: buildActiveCharLoras(s),
        signal: ctl.signal,
        onPromptId: async (promptId, initialQueue) => {
          s.pendingJob = { promptId, mode: 'render', startedAt, activeStartedAt: 0, queued: true, label: '正在生成单图…' };
          applyComfyQueueStatus(s, initialQueue, '正在生成单图…', '正在排队生成单图');
          renderSingleResult();
          await scheduleWorkspaceSave(true);
        },
        onProgress: qs => {
          applyComfyQueueStatus(s, qs, '正在生成单图…', '正在排队生成单图');
          renderSingleResult();
        },
      });
      const elapsed = formatElapsed(Date.now() - (s.pendingJob?.activeStartedAt || startedAt));
      const vis = !state.settings?.hideImagesByDefault;
      s.pendingJob = null;
      liteRecordSingle(s,out,historyTitle,submitted);
      s.imgUrl = out.imageUrl;
      s.imgMeta = out.meta;
      s.imgVisible = vis;
      s.firstPassResult = null;
      s.up = {};
      s.upMeta = {};
      s.statusTone = 'done';
      s.statusText = vis ? `单图生成完成（用时 ${elapsed}）` : `单图生成完成（用时 ${elapsed} · 默认隐藏，点「🖼 预览」查看）`;
      renderSingleResult();
      if (s.firstPassResult) await refineExistingResult(s, s.firstPassResult, ctl, renderSingleResult);
      scheduleWorkspaceSave();
    } catch (err) {
      s.pendingJob = null;
      s.statusTone = 'err';
      s.statusText = '出图失败：' + err.message;
      renderSingleResult();
      scheduleWorkspaceSave();
      toast(err.message, true);
    } finally {
      state.activeAborts.delete(ctl);
      btn.disabled = false;
      $('#sg-stop-comfy').hidden = true;
    }
  });
  $('#sg-stop-comfy').addEventListener('click', () => {
    for (const c of state.activeAborts) c.abort();
    state.activeAborts.clear();
    stopComfyQueue();
    toast('已发送急停指令');
  });
  $('#sg-result-area').addEventListener('click', async e => {
    const s = state.workspace.single;
    if (e.target.closest('#sg-retry-refine')) return retryOwnerRefine(s, renderSingleResult);
    const zoom = e.target.closest('[data-sg-zoom]');
    if (zoom) {
      const mode = zoom.dataset.sgMode;
      const meta = (mode && mode !== 'orig') ? (s.upMeta?.[mode] || s.imgMeta) : s.imgMeta;
      return openLightbox(zoom.dataset.sgZoom, zoom.dataset.sgTitle, meta, liteSingleOutputPrompt(liteSingleRows(s).find(row=>row.url===s.imgUrl)));
    }
    if (e.target.id === 'sg-toggle-img') {
      s.imgVisible = s.imgVisible !== true;
      renderSingleResult();
      scheduleWorkspaceSave();
      return;
    }
    if (e.target.id === 'sg-fav-img' && s.imgUrl) {
      toggleImageBookmark({ url: s.imgUrl, meta: s.imgMeta, title: s.idea || '单图生成', prompt: liteSingleOutputPrompt(liteSingleRows(s).find(row=>row.url===s.imgUrl)) });
      return;
    }
    const upBtn = e.target.closest('[data-sg-up]');
    if (upBtn && s.imgUrl) {
      if (s.pendingJob) return toast('当前单图正在出图或排队中');
      const mode = upBtn.dataset.sgUp;
      if (mode === 'clean' && s.up?.clean) return openLightbox(s.up.clean, '清晰图', s.upMeta?.clean, liteSingleOutputPrompt(liteSingleRows(s).find(row=>row.url===s.imgUrl)));
      const ctl = new AbortController();
      state.activeAborts.add(ctl);
      const startedAt = Date.now();
      s.statusTone = 'queued';
      s.statusText = `正在准备 ${upscaleJobLabel(mode)}…`;
      s.pendingJob = { promptId: '', mode, startedAt, activeStartedAt: 0, queued: true, label: s.statusText };
      renderSingleResult();
      if (mode === 'clean') $('#sg-stop-comfy').hidden = false;
      let sgUpActiveLabel = `正在 ${upscaleJobLabel(mode)}…`;
      const sgUpQueuedPrefix = `正在排队 ${upscaleJobLabel(mode)}`;
      try {
        const out = await upscaleComfyImage({
          srcUrl: s.imgUrl,
          srcMeta: s.imgMeta,
          srcName: s.imgMeta?.filename || 'input.png',
          mode,
          signal: ctl.signal,
          statusCb: msg => {
            s.statusText = msg;
            if (s.pendingJob) s.pendingJob.label = msg;
            renderSingleResult();
          },
          onPromptId: async (promptId, dims, initialQueue) => {
            sgUpActiveLabel = `正在 ${upscaleJobLabel(mode)}${dims?.tw ? ` → ${dims.tw}×${dims.th}` : ''}…`;
            s.pendingJob = { promptId, mode, startedAt, activeStartedAt: 0, queued: true, label: sgUpActiveLabel, dims };
            applyComfyQueueStatus(s, initialQueue, sgUpActiveLabel, sgUpQueuedPrefix);
            renderSingleResult();
            await scheduleWorkspaceSave(true);
          },
          onProgress: qs => {
            applyComfyQueueStatus(s, qs, sgUpActiveLabel, sgUpQueuedPrefix);
            renderSingleResult();
          },
        });
        const elapsed = formatElapsed(Date.now() - (s.pendingJob?.activeStartedAt || startedAt));
        s.pendingJob = null;
        s.up = s.up || {};
        s.up[mode] = out.imageUrl;
        s.upMeta = s.upMeta || {};
        s.upMeta[mode] = out.meta;
        s.statusTone = 'done';
        s.statusText = `${upscaleJobLabel(mode)}完成（${out.w || '?'}×${out.h || '?'} · 用时 ${elapsed}）`;
        renderSingleResult();
        scheduleWorkspaceSave();
      } catch (err) {
        s.pendingJob = null;
        s.statusTone = 'err';
        s.statusText = '放大失败：' + err.message;
        renderSingleResult();
        scheduleWorkspaceSave();
        toast(err.message, true);
      } finally {
        state.activeAborts.delete(ctl);
        if (mode === 'clean') $('#sg-stop-comfy').hidden = true;
      }
    }
  });

  // ---- Sequence (Storyline & Parallel · 共同参数双向同步) ----
  const bindSeg = (sel, key) => {
    $$(sel + ' button').forEach(btn => btn.addEventListener('click', () => {
      syncSeqField(key, btn.dataset.val);
      setSeg(sel, btn.dataset.val);
      scheduleWorkspaceSave();
    }));
  };
  bindSeg('#seq-rating', 'rating');
  /* 档位一变就重算服装：PG13 无着装 → 切全年龄 必须跳回保留原装 */
  const __ratingWrap = $('#seq-rating');
  if (__ratingWrap && !__ratingWrap.dataset.clothHooked) {
    __ratingWrap.dataset.clothHooked = '1';
    __ratingWrap.addEventListener('click', () => setTimeout(() => { syncClothControls(); syncCastOptions(); syncShotControls(); }, 0));
    /* 键盘/程序化切换也覆盖 */
    __ratingWrap.addEventListener('change', () => setTimeout(() => { syncClothControls(); syncCastOptions(); syncShotControls(); }, 0));
  }
  bindSeg('#seq-complexity', 'complexity');
  bindSeg('#seq-orient', 'orient');

  $('#seq-target').addEventListener('change', e => { syncSeqField('target', e.target.value); scheduleWorkspaceSave(); });
  $('#seq-count').addEventListener('change', e => {
    const val = Number(e.target.value);
    if (state.page === 'para') currentSeqBucket().count = val;
    else {
      currentSeqBucket().steps = val;
      setStoryDraftCount(currentSeqBucket(), val);
      renderSeqCards();
    }
    const bucket = currentSeqBucket();
    syncShotControls(bucket);
    syncSeqPresetApplyHint(bucket);
    scheduleWorkspaceSave();
  });
  $('#seq-cast').addEventListener('change', e => {
    syncSeqField('cast', e.target.value);
    syncInvisibleManControl();
    scheduleWorkspaceSave();
  });
  $('#seq-invisible-man').addEventListener('change', e => {
    syncSeqField('invisibleMan', e.target.checked);
    scheduleWorkspaceSave();
  });
  $('#seq-cloth-strategy')?.addEventListener('change', e => {
    applySeqClothStrategy(e.target.value);
    syncClothControls();
    scheduleWorkspaceSave();
  });
  $('#seq-expression-random').addEventListener('change', e => {
    const b = currentSeqBucket();
    if (isDirector(b)) b.directorExpressionRandom = e.target.checked;
    else syncSeqField('expressionRandom', e.target.checked);
    scheduleWorkspaceSave();
  });
  for (const [selector, field] of [['#seq-expression', 'expressionMode'], ['#seq-expression-strength', 'expressionStrength']]) {
    $(selector).addEventListener('change', e => {
      syncSeqField(field, e.target.value);
      syncExpressionControls(currentSeqBucket());
      scheduleWorkspaceSave();
    });
  }
  $('#seq-cloth-spread').addEventListener('change', e => { syncSeqField('clothSpread', e.target.value); scheduleWorkspaceSave(); });
  $('#seq-scene-strategy')?.addEventListener('change', e => {
    syncSeqField('sceneStrategy', e.target.value);
    syncSceneControls();
    if (e.target.value === 'custom') $('#seq-scene-custom')?.focus();
    scheduleWorkspaceSave();
  });
  $('#seq-scene-custom')?.addEventListener('input', e => {
    syncSeqField('sceneCustomText', normalizeLocalIdea(e.target.value));
    scheduleWorkspaceSave();
  });
  $('#seq-fix-scene')?.addEventListener('change', e => {
    syncSeqField('fixScene', !!e.target.checked);
    scheduleWorkspaceSave();
  });
  $('#seq-scene-pools-toggle')?.addEventListener('click', () => {
    const cur = $('#seq-scene-pools-toggle')?.getAttribute('aria-expanded') === 'true';
    setScenePoolsExpanded(!cur, true);
  });
  try {
    setScenePoolsExpanded(localStorage.getItem('ps.scenePoolsOpen') === '1', false);
  } catch {
    setScenePoolsExpanded(false, false);
  }
  $$('.seq-scene-pool').forEach(box => box.addEventListener('change', () => {
    syncSeqField('scenePools', getSeqScenePools());
    syncScenePoolSummary();
    scheduleWorkspaceSave();
  }));
  $('#seq-workflow').addEventListener('change', e => { syncSeqField('workflow', e.target.value); syncWorkflowPinButtons(); syncRenderFrameControls(); scheduleWorkspaceSave(); });
  $('#seq-wf-trigger').addEventListener('click', e => { e.stopPropagation(); openWorkflowPicker($('#seq-wf-trigger'), $('#seq-workflow')); });
  $('#wf-picker-pop').addEventListener('click', e => {
    e.stopPropagation();
    const hide = e.target.closest('[data-wf-hide]');
    const restore = e.target.closest('[data-wf-restore]');
    if (hide || restore) {
      setWorkflowHidden(hide?.dataset.wfHide || restore.dataset.wfRestore, !!hide);
      return;
    }
    const starBtn = e.target.closest('[data-wf-pin]');
    if (starBtn) {
      void toggleWorkflowPin(starBtn.dataset.wfPin);
      return;
    }
    const pickBtn = e.target.closest('[data-wf-pick]');
    if (pickBtn && activeWfPickerTarget) {
      activeWfPickerTarget.value = pickBtn.dataset.wfPick;
      activeWfPickerTarget.dispatchEvent(new Event('change'));
      closeWorkflowPicker();
    }
  });
  document.addEventListener('click', e => {
    if (!$('#wf-picker-pop')?.hidden && !e.target.closest('#wf-picker-pop, #seq-wf-trigger, #sg-wf-trigger')) {
      closeWorkflowPicker();
    }
  });
  window.addEventListener('resize', closeWorkflowPicker);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('#wf-picker-pop')?.hidden) closeWorkflowPicker();
  });
  $('#seq-wf-reload').addEventListener('click', refreshHealthAndComfy);

  const collectSeqDims = () => {
    const list = [];
    const sm = $('#seq-shot-mode')?.value || 'auto';
    if (sm !== 'off') list.push('cam');
    return list;
  };
  $('#seq-shot-mode')?.addEventListener('change', e => {
    const bucket = currentSeqBucket();
    const oldScope = getSeqShotScope(bucket);
    const hadFrame = !['auto', 'off'].includes(getSeqShotMode(bucket));
    syncSeqField('shotMode', e.target.value);
    syncSeqField('shotScope', hadFrame ? oldScope : '1');
    syncSeqField('dims', collectSeqDims());
    syncShotControls();
    if (e.target.value === 'custom') $('#seq-shot-custom')?.focus();
    scheduleWorkspaceSave();
  });
  $('#seq-close-focus')?.addEventListener('change', e => {
    const b = currentSeqBucket();
    const key = closeFocusBucketKey(getSeqShotMode(b));
    syncSeqField(key, { ...normalizeCloseFocus(b[key], b.rating), mode: e.target.value });
    syncShotControls(b);
    if (e.target.value === 'custom') $('#seq-close-focus-text')?.focus();
    scheduleWorkspaceSave();
  });
  $('#seq-close-focus-text')?.addEventListener('input', e => {
    const b = currentSeqBucket();
    syncSeqField(closeFocusBucketKey(getSeqShotMode(b)), { mode: 'custom', text: normalizeLocalIdea(e.target.value) });
    scheduleWorkspaceSave();
  });
  $('#seq-shot-scope')?.addEventListener('change', e => {
    syncSeqField('shotScope', e.target.value);
    scheduleWorkspaceSave();
  });
  $('#seq-shot-angle')?.addEventListener('change', e => {
    syncSeqField('shotAngle', String(e.target.value || ''));
    syncShotControls();
    if (e.target.value === 'custom') $('#seq-angle-custom')?.focus();
    scheduleWorkspaceSave();
  });

  for (const [id, key] of [['shot-custom', 'shotCustom'], ['angle-custom', 'angleCustom']]) {
    $('#seq-' + id)?.addEventListener('input', e => {
      syncSeqField(key, normalizeLocalIdea(e.target.value));
      scheduleWorkspaceSave();
    });
  }
  $('#seq-pick-char').addEventListener('click', () => openPicker('seq', 'char'));
  $('#seq-pick-preset').addEventListener('click', () => openPicker('seq', 'preset'));
  $('#seq-char-apply-mode')?.addEventListener('click', e => {
    const button = e.target.closest('button[data-val]');
    if (state.page !== 'para' || manualMode() || !button || !['stack', 'per-card'].includes(button.dataset.val)) return;
    currentSeqBucket().charApplyMode = button.dataset.val;
    renderSeqAttachments();
    scheduleWorkspaceSave();
  });
  $('#seq-preset-apply-mode')?.addEventListener('click', e => {
    const button = e.target.closest('button[data-val]');
    if (!button) return;
    syncSeqField('presetApplyMode', button.dataset.val);
    renderSeqAttachments();
    renderSeqCards();
    scheduleWorkspaceSave();
  });
  $('#seq-edit-preset-groups').addEventListener('click', openPresetGroupsEditor);
  $('#preset-group-add-card').addEventListener('click', () => {
    const n = Number($('#preset-group-card-number').value);
    if (!Number.isInteger(n) || n < 1 || n > 99) return $('#preset-groups-status').textContent = '卡号须为 1～99。';
    if (Object.hasOwn(presetGroupDraft, n)) return $('#preset-groups-status').textContent = `第 ${n} 张已有分组。`;
    presetGroupDraft[n] = [];
    renderPresetGroupsEditor();
  });
  $('#preset-groups-list').addEventListener('click', e => {
    const add = e.target.closest('[data-group-add-row]');
    const removeRow = e.target.closest('[data-group-remove-row]');
    const removeCard = e.target.closest('[data-group-remove-card]');
    if (add) {
      const ids = currentSeqBucket().presetIds || [];
      const used = new Set(presetGroupDraft[add.dataset.groupAddRow].map(entry => entry.id));
      const id = ids.find(candidate => !used.has(candidate)) || ids[0];
      if (!id) return;
      presetGroupDraft[add.dataset.groupAddRow].push({ id, scope: currentSeqBucket().presetScopes?.[id] || '' });
    } else if (removeRow) {
      const row = removeRow.closest('.preset-group-row');
      presetGroupDraft[row.dataset.card].splice(Number(row.dataset.row), 1);
    } else if (removeCard) {
      delete presetGroupDraft[removeCard.dataset.groupRemoveCard];
    } else return;
    renderPresetGroupsEditor();
  });
  $('#preset-groups-list').addEventListener('change', e => {
    const row = e.target.closest('.preset-group-row');
    if (!row) return;
    const entry = presetGroupDraft[row.dataset.card][Number(row.dataset.row)];
    if (e.target.matches('[data-group-preset]')) {
      entry.id = e.target.value;
      entry.scope = currentSeqBucket().presetScopes?.[entry.id] || '';
    } else if (e.target.matches('[data-group-scope]')) entry.scope = e.target.value;
    renderPresetGroupsEditor();
  });
  $('#preset-groups-save').addEventListener('click', () => {
    syncSeqField('presetGroups', structuredClone(presetGroupDraft));
    $('#modal-preset-groups').close();
    renderSeqAttachments();
    scheduleWorkspaceSave();
  });
  $('#director-tag-nav').addEventListener('click', e => {
    const ctx = state.pickerContext;
    const group = e.target.closest('[data-director-tag-group]');
    const category = e.target.closest('[data-director-tag-sub]');
    if (!ctx || (!group && !category)) return;
    if (group) Object.assign(ctx, { tagGroup: group.dataset.directorTagGroup, tagCategory: '', tagGroupPicked: true, tagCategoryPicked: false });
    else {
      if (group === null && tagQueryKey($('#picker-search').value) && !ctx.tagGroupPicked) ctx.tagGroup = 'all';
      Object.assign(ctx, { tagCategory: category.dataset.directorTagSub, tagGroupPicked: true, tagCategoryPicked: true });
    }
    ctx.limit = 180;
    renderPickerList();
    $('#picker-list').scrollTop = 0;
  });
  $('#picker-search').addEventListener('input', () => {
    if (['shared-tag', 'card-tag'].includes(state.pickerContext?.kind)) {
      state.pickerContext.limit = 180;
      $('#picker-list').scrollTop = 0;
    }
    if (state.pickerContext?.kind === 'preset') Object.assign(state.pickerPresetFilter, { aiKeywords: [], shelfLimit: 120 });
    renderPickerList();
  });
  $('#picker-preset-r18').addEventListener('change', () => { state.pickerPresetFilter.shelfLimit = 120; renderPickerList(); });
  $('#picker-ai-search').addEventListener('click', async () => {
    const q = $('#picker-search').value.trim();
    if (!q) return toast('请先输入想找的画面或元素描述', true);
    const btn = $('#picker-ai-search');
    btn.disabled = true;
    btn.textContent = '搜词中…';
    try {
      const res = await api('/api/ai/preset-search', { method: 'POST', body: JSON.stringify({ query: q, modelChoice: currentModelChoice() }) });
      Object.assign(state.pickerPresetFilter, { aiKeywords: res.keywords || [], shelfLimit: 120 });
      renderPickerList();
      toast(`AI 扩展关键词：${(res.keywords || []).slice(0, 4).join(', ')}`);
    } catch (err) { toast(err.message, true); }
    finally { btn.disabled = false; btn.textContent = '✨ AI 搜'; }
  });
  $('#picker-series-pills').addEventListener('click', e => {
    const btn = e.target.closest('[data-series]');
    if (!btn) return;
    state.pickerSeries = btn.dataset.series;
    renderPickerList();
  });
  $('#picker-list').addEventListener('click', async e => {
    const ctx = state.pickerContext;
    if (ctx?.kind === 'card-tag') {
      const tag = e.target.closest('[data-shared-pick]')?.dataset.sharedPick;
      if (!tag) {
        if (e.target.closest('[data-shared-more]')) { ctx.limit = (ctx.limit || 180) + 180; renderPickerList(); }
        return;
      }
      const cfg = ctx.draft;
      const current = localCardTags(cfg);
      const key = strictKey(tag);
      if (current.some(t => strictKey(t) === key)) cfg.cardTags = current.filter(t => strictKey(t) !== key);
      else {
        try {
          const b = currentSeqBucket();
          const { tags } = await api('/api/ai/director-tags/check', { method: 'POST', body: JSON.stringify({ tags: [tag], rating: b.rating }) });
          if (state.pickerContext !== ctx || !$('#modal-picker').open || currentSeqBucket() !== b) return;
          if (!tags?.length) { toast('当前分级无法加入这条标签', true); return; }
          cfg.cardTags = uniqueDirectorTags([...localCardTags(cfg), ...tags]);
        } catch (err) { toast(err.message, true); return; }
      }
      if (ctx.target === 'manual-card') manualChanged(cfg);
      else scheduleWorkspaceSave();
      renderSeqCards();
      renderPickerList();
      return;
    }
    if (ctx?.kind === 'shared-tag') {
      const tag = e.target.closest('[data-shared-pick]')?.dataset.sharedPick;
      if (tag) {
        const selected = ctx.draft.tags || [];
        const add = !selected.some(t => strictKey(t) === strictKey(tag));
        ctx.draft.tags = add ? [...selected, tag] : selected.filter(t => strictKey(t) !== strictKey(tag));
        const button = e.target.closest('[data-shared-pick]');
        button.classList.toggle('on', add);
        button.setAttribute('aria-pressed', String(add));
        $('#picker-stat').textContent = $('#picker-stat').textContent.replace(/^已选 \d+/, '已选 ' + ctx.draft.tags.length);
        renderSeqCards();
        scheduleWorkspaceSave();
      } else if (e.target.closest('[data-shared-more]')) {
        ctx.limit = (ctx.limit || 180) + 180;
        renderPickerList();
      }
      return;
    }
    if (e.target.closest('[data-preset-load-more]') && state.pickerContext?.kind === 'preset') {
      state.pickerPresetFilter.shelfLimit = (state.pickerPresetFilter.shelfLimit || 120) + 120;
      renderPickerList();
      return;
    }
    if (e.target.closest('[data-star-char],[data-star-preset],[data-cycle-card-outfit],[data-edit-char],[data-del-char],[data-edit-preset],[data-del-preset]')) return;
    const item = e.target.closest('[data-pick-id],[data-pick-artist]');
    if (!item || !state.pickerContext) return;
    const { target, kind } = state.pickerContext;
    if (kind === 'artist') {
      const artist = item.dataset.pickArtist;
      if (artist) {
        const b = currentSeqBucket();
        const tag = artist.startsWith('@') ? artist : '@' + artist;
        b.shared = b.shared ? `${b.shared}, ${tag}` : tag;
        renderSeqCards();
        scheduleWorkspaceSave();
        $('#modal-picker').close();
        toast(`已添加画师 ${tag}`);
      }
      return;
    }
    const id = item.dataset.pickId;
    if (!id) return;
    const bucket = state.pickerContext.draft || (target === 'single' ? state.workspace.single : currentSeqBucket());
    const key = kind === 'char' ? 'charIds' : 'presetIds';
    if (kind === 'preset') {
      const selected = (bucket.presetIds || []).includes(id);
      const scope = selected ? '' : scopeForNewPreset(state.pickerPresetFilter);
      if (scope) {
        const check = projectPresetScope(state.presetById.get(id), scope, state.library.categories || []);
        if (check.error) return toast(check.error, true);
      }
      const next = setSelectedPreset(bucket, id, scope, !selected);
      if (!selected && target !== 'shared') warnSameScope(bucket, id, scope);
      if (state.pickerContext.draft) {
        Object.assign(bucket, { presetIds: next.ids, presetScopes: next.scopes });
        if (target === 'manual-card') manualChanged(bucket);
        renderPickerList();
        renderSeqCards();
        scheduleWorkspaceSave();
        return;
      }
      if (target === 'single') Object.assign(bucket, { presetIds: next.ids, presetScopes: next.scopes });
      else { syncSeqField('presetIds', next.ids); syncSeqField('presetScopes', next.scopes); }
      renderPickerList();
      if (target === 'single') renderSinglePage(); else renderSeqAttachments();
      scheduleWorkspaceSave();
      return;
    }
    const nextList = [...(bucket[key] || [])];
    const pos = nextList.indexOf(id);
    if (pos >= 0) nextList.splice(pos, 1);
    else nextList.push(id);
    if (state.pickerContext.draft) {
      if (nextList.length) bucket.charIds = nextList;
      else delete bucket.charIds;
      renderPickerList();
      renderSeqCards();
      scheduleWorkspaceSave();
      return;
    }
    if (target === 'single') bucket[key] = nextList;
    else syncSeqField(key, nextList);
    renderPickerList();
    if (target === 'single') renderSinglePage();
    else renderSeqAttachments();
    scheduleWorkspaceSave();
  });

  $('#seq-char-quick').addEventListener('input', e => {
    const q = norm(e.target.value);
    const pop = $('#seq-char-pop');
    if (!q) { pop.hidden = true; return; }
    const hits = (state.library.characters || []).filter(c => `${c.name} ${c.tag} ${c.game}`.toLowerCase().includes(q)).slice(0, 14);
    pop.innerHTML = hits.map(c => `<button type="button" data-quick-char="${esc(c.id)}"><span>${esc(c.name)}</span><small class="muted">${esc(c.game)}</small></button>`).join('');
    pop.hidden = !hits.length;
  });
  $('#seq-char-pop').addEventListener('click', e => {
    const btn = e.target.closest('[data-quick-char]');
    if (!btn) return;
    const id = btn.dataset.quickChar;
    const list = [...(currentSeqBucket().charIds || [])];
    if (!list.includes(id)) list.push(id);
    syncSeqField('charIds', list);
    $('#seq-char-quick').value = '';
    $('#seq-char-pop').hidden = true;
    renderSeqAttachments();
    scheduleWorkspaceSave();
  });

  $('#seq-char-chips').addEventListener('click', e => {
    const aBtn = e.target.closest('[data-seq-toggle-acc]');
    if (aBtn) {
      const on = toggleCharAccessory(aBtn.dataset.seqToggleAcc, aBtn.dataset.accIdx, 'seq');
      renderSeqAttachments();
      scheduleWorkspaceSave();
      toast(on ? '已开启配件' : '已关闭配件');
      return;
    }
    const oBtn = e.target.closest('[data-seq-cycle-outfit]');
    if (oBtn) {
      const res = cycleCharOutfit(oBtn.dataset.seqCycleOutfit, 'seq');
      if (res) {
        renderSeqAttachments();
        scheduleWorkspaceSave();
        toast(`已切换服装：${res.outfit.name}`);
      }
      return;
    }
    const btn = e.target.closest('[data-rm-char]');
    if (!btn) return;
    syncSeqField('charIds', (currentSeqBucket().charIds || []).filter(x => x !== btn.dataset.rmChar));
    renderSeqAttachments();
    scheduleWorkspaceSave();
  });
  $('#seq-strict-preset-axes')?.addEventListener('change', e => {
    const cb = e.target.closest('[data-strict-id]');
    if (!cb) return;
    const b = currentSeqBucket();
    const axes = [...cb.closest('fieldset').querySelectorAll('input:checked')].map(x => x.dataset.strictAxis);
    syncSeqField('strictPresetOverrides', { ...(b.strictPresetOverrides || {}), [cb.dataset.strictId]: axes });
    renderSeqAttachments();
    scheduleWorkspaceSave();
  });
  $('#seq-strict-preset')?.addEventListener('click', () => {
    syncSeqField('strictPreset', currentSeqBucket().strictPreset !== true);
    renderSeqAttachments();
    scheduleWorkspaceSave();
  });
  $('#seq-preset-selection-toggle').addEventListener('click', e => {
    const toggle = e.currentTarget;
    toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
  });
  $('#seq-preset-chips').addEventListener('click', e => {
    const btn = e.target.closest('[data-rm-preset]');
    if (!btn) return;
    const next = setSelectedPreset(currentSeqBucket(), btn.dataset.rmPreset, '', false);
    syncSeqField('presetIds', next.ids);
    syncSeqField('presetScopes', next.scopes);
    renderSeqAttachments();
    scheduleWorkspaceSave();
  });

  $('#seq-save-recipe').addEventListener('click', async () => {
    const name = await uiPrompt({
      title: '存为常用配方',
      message: '给当前角色与预设组合起个配方名：',
      defaultValue: '常用搭配',
      placeholder: '例如：常用搭配',
      okText: '保存配方',
    });
    if (!name?.trim()) return;
    const b = currentSeqBucket();
    state.workspace.recipes = state.workspace.recipes || [];
    state.workspace.recipes.push({
      id: 'rec_' + Date.now(),
      name: name.trim(),
      charIds: [...(b.charIds || [])],
      presetIds: [...(b.presetIds || [])],
      presetScopes: { ...(b.presetScopes || {}) },
      ...(state.page === 'para' ? { charApplyMode: parallelCharMode(b) } : {}),
      presetApplyMode: getSeqPresetApplyMode(b),
      presetGroups: structuredClone(b.presetGroups || {}),
      rating: b.rating,
      sceneStrategy: getSeqSceneStrategy(b),
      sceneCustomText: normalizeLocalIdea(b.sceneCustomText),
      fixScene: !!b.fixScene,
      scenePools: getSeqScenePools(),
      randomScene: !['idea', 'specified', 'custom'].includes(getSeqSceneStrategy(b)),
      clothStrategy: enforceClothRating(b),
      scenePoolKey: b.scenePoolKey || '',
      clothSpread: b.clothSpread || 'same',
      clothFromPreset: enforceClothRating(b) === 'random',
      ignoreCloth: !['keep', 'idea'].includes(enforceClothRating(b)),
    });
    renderRecipes();
    scheduleWorkspaceSave();
    toast('已保存配方');
  });
  $('#seq-recipe-apply').addEventListener('click', () => {
    const id = $('#seq-recipe-select').value;
    const rec = (state.workspace.recipes || []).find(r => r.id === id);
    if (!rec) return;
    syncSeqField('charIds', [...(rec.charIds || [])]);
    syncSeqField('presetIds', [...(rec.presetIds || [])]);
    syncSeqField('presetScopes', { ...(rec.presetScopes || {}) });
    syncSeqField('presetApplyMode', getSeqPresetApplyMode(rec));
    if (state.page === 'para') currentSeqBucket().charApplyMode = parallelCharMode(rec);
    syncSeqField('presetGroups', structuredClone(rec.presetGroups || {}));
    syncSeqField('rating', rec.rating || currentSeqBucket().rating);
    syncSeqField('sceneStrategy', getSeqSceneStrategy(rec));
    syncSeqField('sceneCustomText', normalizeLocalIdea(rec.sceneCustomText));
    syncSeqField('fixScene', !!rec.fixScene);
    syncSeqField('scenePools', rec.sceneStrategy === 'real' ? [...LEGACY_REAL_SCENE_POOLS] : Array.isArray(rec.scenePools) ? rec.scenePools : []);
    if (rec.scenePoolKey !== undefined) syncSeqField('scenePoolKey', rec.scenePoolKey || '');
    if (rec.clothSpread) syncSeqField('clothSpread', rec.clothSpread);
    applySeqClothStrategy(getSeqClothStrategy(rec));
    renderSeqWorkspace();
    scheduleWorkspaceSave();
    toast(`已套用配方「${rec.name}」`);
  });

  $('#seq-idea').addEventListener('input', e => {
    currentSeqBucket().idea = e.target.value;
    syncIdeaSaveButton();
    scheduleWorkspaceSave();
  });
  $('#seq-idea').addEventListener('keydown', e => { if (e.key === 'Enter') handleGenerateSequence(); });
  wireManualBoard();
  $('#seq-generate').addEventListener('click', handleGenerateSequence);
  $('#seq-blank-board').addEventListener('click', switchStoryBoard);
  $('#seq-director-new').addEventListener('click', () => void startOrUndoDirectorStory());
  $('#seq-idea-clear').addEventListener('click', () => {
    $('#seq-idea').value = '';
    currentSeqBucket().idea = '';
    syncIdeaSaveButton();
    scheduleWorkspaceSave();
  });
  $('#seq-idea-save').addEventListener('click', async () => {
    const idea = $('#seq-idea').value.trim();
    if (!idea) return toast('请先输入要收藏的灵感句子', true);
    const wasStarred = (state.history?.starredIdeas || []).includes(idea);
    state.history = await api('/api/history', { method: 'POST', body: JSON.stringify({ action: 'toggle-star-idea', idea }) });
    syncIdeaSaveButton();
    if (!$('#seq-idea-pop').hidden) renderIdeaPopover();
    toast(wasStarred ? '已取消收藏灵感' : '已收藏到灵感置顶列表');
  });
  $('#seq-idea-hist-btn').addEventListener('click', () => {
    const pop = $('#seq-idea-pop');
    if (!pop.hidden) { pop.hidden = true; return; }
    renderIdeaPopover();
    pop.hidden = false;
  });
  $('#seq-idea-pop').addEventListener('click', async e => {
    const starBtn = e.target.closest('[data-idea-star]');
    if (starBtn) {
      const idea = starBtn.dataset.ideaStar;
      const wasStarred = (state.history?.starredIdeas || []).includes(idea);
      state.history = await api('/api/history', { method: 'POST', body: JSON.stringify({ action: 'toggle-star-idea', idea }) });
      syncIdeaSaveButton();
      renderIdeaPopover();
      toast(wasStarred ? '已取消收藏' : '已收藏到置顶列表');
      return;
    }
    const delBtn = e.target.closest('[data-idea-del]');
    if (delBtn) {
      state.history = await api('/api/history', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete-idea', kind: state.page === 'para' ? 'para' : 'story', idea: delBtn.dataset.ideaDel }),
      });
      renderIdeaPopover();
      return;
    }
    if (e.target.closest('[data-idea-clear-hist]')) {
      state.history = await api('/api/history', {
        method: 'POST',
        body: JSON.stringify({ action: 'clear-ideas', kind: state.page === 'para' ? 'para' : 'story' }),
      });
      renderIdeaPopover();
      toast('已清空最近输入历史（收藏已保留）');
      return;
    }
    const pickBtn = e.target.closest('[data-idea-pick]');
    if (!pickBtn) return;
    $('#seq-idea').value = pickBtn.dataset.ideaPick;
    currentSeqBucket().idea = pickBtn.dataset.ideaPick;
    syncIdeaSaveButton();
    $('#seq-idea-pop').hidden = true;
    scheduleWorkspaceSave();
  });
  document.addEventListener('click', e => {
    const pop = $('#seq-idea-pop');
    if (pop && !pop.hidden && !e.target.closest('#seq-idea-pop') && !e.target.closest('#seq-idea-hist-btn')) {
      pop.hidden = true;
    }
  });

  $('#seq-ai-panel-toggle').addEventListener('click', () => {
    const isCollapsed = $('#page-sequence').classList.contains('drawer-collapsed');
    setAiDrawerOpen(isCollapsed);
  });
  $('#seq-ai-drawer-close').addEventListener('click', () => setAiDrawerOpen(false));
  $('#revise-step-pills').addEventListener('click', e => {
    if (e.target.closest('[data-revise-add]')) return void addDialogueBlankCard();
    const pill = e.target.closest('[data-revise-step]');
    if (!pill) return;
    const idx = Number(pill.dataset.reviseStep);
    const items = sequenceResultBucket().items || [];
    if (!(manualMode() ? manualRows()[idx] : items[idx])) return;
    selectRevision(idx);
    renderReviseDrawer();
    renderSeqCards();
    const card = manualMode()
      ? $('#para-manual-grid [data-manual-row="' + CSS.escape(manualRows()[idx].id) + '"]')
      : $(`#seq-cards .step-card[data-idx="${idx}"]`);
    card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    $('#revise-input')?.focus();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && state.page !== 'assets' && state.page !== 'single' && !$('#page-sequence')?.classList.contains('drawer-collapsed')) {
      setAiDrawerOpen(false);
    }
  });

  for (const [id, kind] of [['director-shared-preset', 'preset'], ['director-shared-tag', 'shared-tag']]) {
    $('#' + id).addEventListener('click', () => {
      const b = currentSeqBucket();
      if (isDirector(b)) openPicker('shared', kind, b.directorShared ||= {});
    });
  }
  $('#director-shared-chips').addEventListener('click', e => {
    const b = currentSeqBucket();
    if (!isDirector(b) || !b.directorShared) return;
    const presetId = e.target.closest('[data-shared-preset-remove]')?.dataset.sharedPresetRemove;
    const tag = e.target.closest('[data-shared-tag-remove]')?.dataset.sharedTagRemove;
    if (presetId) {
      const next = setSelectedPreset(b.directorShared, presetId, '', false);
      Object.assign(b.directorShared, { presetIds: next.ids, presetScopes: next.scopes });
    } else if (tag) {
      b.directorShared.tags = b.directorShared.tags.filter(t => strictKey(t) !== strictKey(tag));
    } else return;
    renderSeqCards();
    scheduleWorkspaceSave();
  });
  $('#seq-shared-text').addEventListener('input', e => {
    const b = currentSeqBucket();
    b.shared = e.target.value;
    if (isDirector(b)) renderSeqCards();
    scheduleWorkspaceSave();
  });
  $('#seq-copy-shared').addEventListener('click', () => {
    const b = currentSeqBucket();
    copyText(isDirector(b) ? directorPrefix(b).terms.join(', ') : b.shared, '已复制共享前缀');
  });
  $('#seq-copy-all').addEventListener('click', () => {
    const b = currentSeqBucket();
    const lines = (b.items || []).map((it, i) => `#${shotNumberAt(b, i)} ${it.beat || it.name || ''}\n${effectiveSeqPrompt(it, b, i)}`);
    copyText(lines.join('\n\n'), '已复制全部步骤提示词');
  });
  $('#seq-dedup').addEventListener('click', () => {
    const b = currentSeqBucket();
    const arr = String(b.shared || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
    const seen = new Set();
    const deduped = arr.filter(t => { const k = norm(t); if (seen.has(k)) return false; seen.add(k); return true; });
    b.shared = deduped.join(', ');
    renderSeqCards();
    scheduleWorkspaceSave();
    toast(`共享前缀去重完成（保留 ${deduped.length} 项）`);
  });
  $('#seq-artist-btn').addEventListener('click', () => openPicker('seq', 'artist'));
  $('#seq-batch-comfy').addEventListener('click', runBatchComfy);
  $('#seq-stop-comfy').addEventListener('click', () => {
    for (const c of state.activeAborts) c.abort();
    state.activeAborts.clear();
    stopComfyQueue();
    toast('已发送急停指令');
  });

  async function requestGapDraft(gapIndex, hintText = '', storyDraftId = null) {
    const kind = state.page === 'para' ? 'para' : 'story';
    const b = currentSeqBucket();
    const items = b.items || [];
    const storyDraft = storyDraftId ? storyDraftRows(b).find(d => d.id === storyDraftId) : null;
    if (!items.length && !storyDraft) return;
    const cleanHint = String(hintText || '').trim();
    if (isDirector(b) && !cleanHint) {
      try {
        if (!directorInputs(b, storyDraft, gapIndex, cleanHint).ready) return toast('请填写这一镜的内容或选择预设');
      } catch (err) { return toast(err.message, true); }
    }
    state.gapAbort?.abort();
    const ctl = new AbortController();
    state.gapAbort = ctl;
    const reqId = ++state.gapReqSeq;
    state.gapDraft = { kind, gapIndex, hint: cleanHint, status: 'loading', reqId, storyDraftId };
    renderSeqCards();
    try {
      const characters = (b.charIds || []).map(id => state.charById.get(id)).filter(Boolean);
      const before = kind === 'story' ? (items[gapIndex - 1] || null) : null;
      const after = kind === 'story' ? (items[gapIndex] || null) : null;
      const director = isDirector(b);
      const res = director ? await translateDirectorDraft(b, storyDraft, gapIndex, cleanHint, ctl.signal)
        : await api('/api/ai/insert-step', {
          method: 'POST',
          signal: ctl.signal,
          body: JSON.stringify({
            kind,
            gapIndex,
            hint: cleanHint,
            idea: storyDraft ? ($('#seq-idea')?.value.trim() || b.idea || '') : (b.idea || ''),
            shared: b.shared || '',
            before,
            after,
            existingItems: kind === 'para' ? items : undefined,
            modelChoice: currentModelChoice(),
            rating: b.rating,
            dims: activeSeqDims(b),
            shotMode: getSeqShotMode(b),
            shotScope: getSeqShotScope(b),
            shotAngle: storyDraft?.angle || (getSeqShotMode(b) === 'off' || b.shotAngle === 'custom' ? '' : String(b.shotAngle || '')),
            target: b.target,
            complexity: b.complexity,
            orient: b.orient,
            cast: b.cast,
            clothStrategy: enforceClothRating(b),
            scenePoolKey: enforceClothRating(b) === 'scene' ? String(b.scenePoolKey || '') : undefined,
            ignoreCloth: !['keep', 'idea'].includes(enforceClothRating(b)),
            clothFromPreset: enforceClothRating(b) === 'random',
            clothSpread: b.clothSpread,
            characters,
            charOutfits: b.charOutfits || {},
            charAccessories: b.charAccessories || {},
          }),
        });
      if (state.gapReqSeq !== reqId || !state.gapDraft) return;
      state.gapDraft = {
        kind,
        gapIndex,
        hint: cleanHint,
        status: 'preview',
        item: {
          ...res.item,
          ...(!director && storyDraft?.angle ? { storyDraftAngle: storyDraft.angle } : {}),
          ...(storyDraft?.expressionSetting ? { expressionSetting: storyDraft.expressionSetting } : {}),
          ...(storyDraft?.expressionFollowStrength ? { expressionFollowStrength: storyDraft.expressionFollowStrength } : {}),
        },
        storyDraftId,
        model: res.mode === 'llm' ? `AI · ${res.model}` : '本地模板',
        reqId,
      };
      renderSeqCards();
      $('[data-gap-draft]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      if (res.dupRatio >= 0.8) toast('已生成草稿，与相邻步骤略相似，可直接写方向点「↻ 重写」');
    } catch (err) {
      if (err?.name === 'AbortError' || state.gapReqSeq !== reqId) return;
      state.gapDraft = { kind, gapIndex, hint: cleanHint, status: 'err', error: err.message, reqId, storyDraftId };
      renderSeqCards();
      toast('补段生成失败：' + err.message, true);
    } finally {
      if (state.gapAbort === ctl) state.gapAbort = null;
    }
  }

  const cardLayout = $('#seq-card-layout');
  const cardLayoutKey = 'ps.sequenceCardLayout';
  const setCardLayout = value => {
    cardLayout.value = value === 'list' ? 'list' : 'auto';
    $('#seq-cards').dataset.layout = cardLayout.value;
  };
  try { setCardLayout(localStorage.getItem(cardLayoutKey)); } catch { setCardLayout('auto'); }
  cardLayout.addEventListener('change', () => {
    setCardLayout(cardLayout.value);
    try { localStorage.setItem(cardLayoutKey, cardLayout.value); } catch { }
  });
  $('#seq-cards').addEventListener('keydown', e => {
    if (e.target.id === 'gap-draft-input' && e.key === 'Enter') {
      e.preventDefault();
      const d = state.gapDraft;
      if (!d) return;
      void requestGapDraft(d.gapIndex, e.target.value, d.storyDraftId);
    }
  });
  $('#seq-cards').addEventListener('input', e => {
    const storyEl = e.target.closest('[data-story-draft]');
    if (storyEl && e.target.matches('[data-story-draft-hint]')) {
      const d = storyDraftRows(currentSeqBucket()).find(x => x.id === storyEl.dataset.storyDraft);
      if (d) {
        d.hint = e.target.value;
        delete d.error;
        const status = storyEl.querySelector('[data-draft-status]');
        if (status && !directorBatch) $('#director-progress').textContent = '只生成已填写镜头的提示词，不自动出图';
        if (status) { status.classList.remove('failed'); status.textContent = directorDraftStatus(currentSeqBucket(), d); }
        scheduleWorkspaceSave();
      }
    }
    if (storyEl && isDirector(currentSeqBucket()) && e.target.matches('[data-story-draft-focus-text]')) {
      const d = storyDraftRows(currentSeqBucket()).find(x => x.id === storyEl.dataset.storyDraft);
      if (d && ['xcu', 'ecu'].includes(d.frame)) {
        d[closeFocusBucketKey(d.frame)] = { mode: 'custom', text: e.target.value };
        delete d.error;
        const status = storyEl.querySelector('[data-draft-status]');
        if (status) { status.classList.remove('failed'); status.textContent = directorDraftStatus(currentSeqBucket(), d); }
        scheduleWorkspaceSave();
      }
    }
    if (e.target.id === 'gap-draft-input' && state.gapDraft) {
      state.gapDraft.hint = e.target.value;
    }
  });
  $('#seq-cards').addEventListener('error', e => {
    if (!e.target.matches?.('.base-history-frame img')) return;
    e.target.hidden = true;
    const hint = e.target.parentElement.querySelector('.base-history-missing');
    if (hint) {
      hint.textContent = '图片无法加载';
      hint.hidden = false;
      void historyPreviewMessage(e.target.src).then(message => {
        if (hint.isConnected && e.target.hidden) hint.textContent = message;
      });
    }
  }, true);

  function changeCardExpression(control, field, value) {
    const panel = control.closest('.card-expression');
    if (!panel) return;
    const article = panel.closest('article');
    const manualRow = article.dataset.manualRow ? manualRowById(article.dataset.manualRow) : null;
    const b = currentSeqBucket();
    const item = manualRow?.result || (article.dataset.storyDraft
      ? storyDraftRows(b).find(d => d.id === article.dataset.storyDraft)
      : b.items?.[Number(article.dataset.idx)]);
    if (!item) return;
    const [mode, strength] = panel.dataset.expressionValue.split(':');
    if (field === 'mode') item.expressionSetting = value === 'manual' ? 'happy:subtle' : value;
    else if (field === 'follow') item.expressionFollowStrength = followExpressionLevel(value);
    else if (field === 'preset') item.expressionSetting = expressionOption(value, strength).id;
    else item.expressionSetting = expressionOption(mode, value).id;
    delete item.expressionFromPool;
    if (manualRow) renderManualBoard();
    else renderSeqCards();
    const updated = $((manualRow ? '#para-manual-grid' : '#seq-cards') + ' .card-expression[open]');
    const focus = field === 'preset' ? updated?.querySelector('[data-expression-preset="' + value + '"]')
      : (updated?.querySelector('[data-expression-btn="' + field + '"][data-expression-val="' + value + '"]') || updated?.querySelector('[data-expression-field="' + field + '"]'));
    (focus || updated?.querySelector('summary'))?.focus({ preventScroll: true });
    scheduleWorkspaceSave();
  }
  $('#seq-cards').addEventListener('change', e => {
    const field = e.target.dataset.expressionField;
    if (field) return changeCardExpression(e.target, field, e.target.value);
    if (e.target.matches('[data-story-draft-frame],[data-story-draft-focus]')) {
      const b = currentSeqBucket();
      if (!isDirector(b)) return;
      const selector = e.target.matches('[data-story-draft-frame]') ? '[data-story-draft-frame]' : '[data-story-draft-focus]';
      const d = storyDraftRows(b).find(x => x.id === e.target.closest('[data-story-draft]')?.dataset.storyDraft);
      if (!d) return;
      if (selector === '[data-story-draft-frame]') d.frame = e.target.value;
      else if (['xcu', 'ecu'].includes(d.frame)) {
        const key = closeFocusBucketKey(d.frame);
        d[key] = { mode: e.target.value, text: d[key]?.text || '' };
      } else return;
      delete d.error;
      scheduleWorkspaceSave();
      renderSeqCards();
      const card = $('#seq-cards [data-story-draft="' + CSS.escape(d.id) + '"]');
      (card?.querySelector(e.target.value === 'custom' ? '[data-story-draft-focus-text]' : selector)?.closest('.ps-select')?.querySelector('.ps-select-trig') || card?.querySelector(e.target.value === 'custom' ? '[data-story-draft-focus-text]' : selector))?.focus({ preventScroll: true });
      return;
    }
    if (e.target.matches('[data-story-draft-angle]')) {
      const d = storyDraftRows(currentSeqBucket()).find(x => x.id === e.target.closest('[data-story-draft]')?.dataset.storyDraft);
      if (d && Object.hasOwn(STORY_DRAFT_ANGLES, e.target.value)) { d.angle = e.target.value; scheduleWorkspaceSave(); }
      return;
    }
  });

  $('#seq-cards').addEventListener('input', e => {
    if (!e.target.matches('[data-expression-search]')) return;
    const panel = e.target.closest('.card-expression');
    const [selected] = panel.dataset.expressionValue.split(':');
    panel.querySelector('[data-expression-matches]').innerHTML = renderExpressionMatches(e.target.value, selected);
  });
  $('#seq-cards').addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.matches('[data-expression-search]')) return;
    e.preventDefault();
    e.target.closest('.card-expression').querySelector('[data-expression-preset]')?.click();
  });
  const handleResultClick = async e => {
    const manualRow = manualMode() ? manualRowById(e.target.closest('[data-manual-row]')?.dataset.manualRow) : null;
    if (e.currentTarget.id === 'para-manual-grid' && !manualRow?.result) return;
    const cardTagsBtn = e.target.closest('[data-director-item-tags]');
    if (cardTagsBtn) {
      const bucket = currentSeqBucket(), item = bucket.items?.[Number(cardTagsBtn.dataset.directorItemTags)];
      if (isDirector(bucket) && item?.director && !item.pendingJob) openPicker('director-item', 'card-tag', item.director);
      return;
    }
    const promptToggle = e.target.closest('.seq-prompt-toggle');
    if (promptToggle) {
      const card = promptToggle.closest('.step-card');
      const item = card ? sequenceResultBucket().items[Number(card.dataset.idx)] : state.gapDraft?.item;
      if (!item) return;
      const fold = promptToggle.closest('[data-tag-fold]');
      if (!fold) return;
      if (suppressTagFoldClick.delete(promptToggle)) return;
      if (expandedSequencePrompts.has(item)) expandedSequencePrompts.delete(item);
      else expandedSequencePrompts.add(item);
      paintTagFold(fold.querySelector('.tag-flow'));
      return;
    }
    const exprBtn = e.target.closest('[data-expression-btn]');
    if (exprBtn) return changeCardExpression(exprBtn, exprBtn.dataset.expressionBtn, exprBtn.dataset.expressionVal);
    const preset = e.target.closest('[data-expression-preset]');
    if (preset) return changeCardExpression(preset, 'preset', preset.dataset.expressionPreset);
    const applyAll = e.target.closest('[data-apply-expression-all]');
    if (applyAll) {
      const b = currentSeqBucket();
      const panel = applyAll.closest('.card-expression');
      const source = panel?.dataset.expressionValue;
      const follow = panel?.dataset.expressionFollow;
      if (!source) return;
      for (const item of b.items || []) {
        item.expressionSetting = source;
        if (source === 'scene') item.expressionFollowStrength = follow;
        delete item.expressionFromPool;
      }
      if (state.page === 'story') {
        for (const draft of storyDraftRows(b)) if (!draft.hidden) {
          draft.expressionSetting = source;
          if (source === 'scene') draft.expressionFollowStrength = follow;
        }
      }
      const preview = state.gapDraft;
      if (preview?.item && preview.kind === state.page) {
        preview.item.expressionSetting = source;
        if (source === 'scene') preview.item.expressionFollowStrength = follow;
        delete preview.item.expressionFromPool;
      }
      renderSeqCards();
      scheduleWorkspaceSave();
      toast('已应用到当前批次 · 下次出图');
      return;
    }
    if (state.page === 'story') {
      const b = currentSeqBucket();
      const add = e.target.closest('[data-add-before-draft],[data-gap-open]');
      const card = e.target.closest('[data-story-draft]');
      if (add) {
        const rows = storyDraftRows(b);
        const at = rows.findIndex(d => d.id === add.dataset.addBeforeDraft);
        const d = makeStoryDraft(at >= 0 ? rows[at].at : Number(add.dataset.gapOpen) || 0);
        rows.splice(at >= 0 ? at : rows.length, 0, d);
        renderSeqCards();
        $(`[data-story-draft="${d.id}"] input`)?.focus();
        scheduleWorkspaceSave();
        return;
      }
      if (card) {
        const rows = storyDraftRows(b);
        const i = rows.findIndex(d => d.id === card.dataset.storyDraft);
        if (i < 0) return;
        if (e.target.closest('[data-draft-cast]')) {
          openPicker('draft', 'char', rows[i]);
          return;
        }
        const removePreset = e.target.closest('[data-draft-remove-preset]');
        const removeCast = e.target.closest('[data-draft-remove-cast]');
        if (removePreset || removeCast || e.target.closest('[data-draft-cast-clear]')) {
          if (removePreset) {
            const next = setSelectedPreset(rows[i], removePreset.dataset.draftRemovePreset, '', false);
            Object.assign(rows[i], { presetIds: next.ids, presetScopes: next.scopes });
          } else if (removeCast) {
            const ids = (rows[i].charIds || []).filter(id => id !== removeCast.dataset.draftRemoveCast);
            if (ids.length) rows[i].charIds = ids;
            else delete rows[i].charIds;
          } else delete rows[i].charIds;
          renderSeqCards();
          scheduleWorkspaceSave();
          return;
        }
        if (e.target.closest('[data-draft-card-tags]') && isDirector(b)) {
          openPicker('draft', 'card-tag', rows[i]); return;
        }
        if (e.target.closest('[data-story-draft-preset]')) {
          openPicker('draft', 'preset', rows[i]);
          return;
        }
        if (e.target.closest('[data-story-draft-delete]')) {
          rows.splice(i, 1); renderSeqCards(); scheduleWorkspaceSave(); return;
        }
        if (e.target.closest('[data-story-draft-preview]')) {
          void requestGapDraft(draftGapIndex(rows[i], b.items || []), rows[i].hint, rows[i].id);
          return;
        }
      }
    }
    const historyArrow = e.target.closest('[data-history-step]');
    if (historyArrow) {
      const idx = Number(historyArrow.dataset.idx);
      const item = sequenceResultBucket().items?.[idx];
      if (!item) return;
      const records = baseImageHistory(item);
      const current = baseImageSelection.get(item) ?? records.length - 1;
      baseImageSelection.set(item, Math.max(0, Math.min(records.length - 1, current + Number(historyArrow.dataset.historyStep))));
      renderSeqCards();
      $(`${manualRow ? '#para-manual-grid' : '#seq-cards'} [data-idx="${idx}"][data-history-step="${historyArrow.dataset.historyStep}"]:not(:disabled)`)?.focus();
      return;
    }
    const gapOpenBtn = e.target.closest('[data-gap-open]');
    if (gapOpenBtn) {
      const kind = state.page === 'para' ? 'para' : 'story';
      const gapIndex = Number(gapOpenBtn.dataset.gapOpen);
      state.gapAbort?.abort();
      state.gapDraft = { kind, gapIndex, hint: '', status: 'input' };
      renderSeqCards();
      const inp = $('#gap-draft-input');
      if (inp) { inp.focus(); inp.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
      return;
    }
    const gapAiBtn = e.target.closest('[data-gap-ai]');
    if (gapAiBtn) {
      const gapIndex = Number(gapAiBtn.dataset.gapAi);
      void requestGapDraft(gapIndex, '');
      return;
    }
    if (e.target.closest('[data-gap-cancel]')) {
      state.gapAbort?.abort();
      state.gapDraft = null;
      renderSeqCards();
      return;
    }
    if (e.target.closest('[data-gap-run]')) {
      const d = state.gapDraft;
      if (!d) return;
      const hintVal = $('#gap-draft-input')?.value ?? d.hint ?? '';
      void requestGapDraft(d.gapIndex, hintVal, d.storyDraftId);
      return;
    }
    if (e.target.closest('[data-gap-reroll]')) {
      const d = state.gapDraft;
      if (!d) return;
      void requestGapDraft(d.gapIndex, d.storyDraftId ? d.hint : '', d.storyDraftId);
      return;
    }
    if (e.target.closest('[data-gap-accept]')) {
      const d = state.gapDraft;
      const b = currentSeqBucket();
      if (!d?.item || !Array.isArray(b.items)) return;
      const insertAt = retainSequenceStep(b, d);
      state.gapDraft = null;
      renderSeqCards();
      renderReviseDrawer();
      scheduleWorkspaceSave();
      const newCard = $(`#seq-cards .step-card[data-idx="${insertAt}"]`);
      newCard?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      toast(`已保留并插入第 ${shotNumberAt(b, insertAt)} 张`);
      return;
    }
    const zoom = e.target.closest('[data-zoom-url]');
    if (zoom) {
      if (zoom.classList.contains('base-history-frame') && zoom.querySelector('img')?.hidden) {
        toast('这张旧图的引用已失效，可切换其他图', true);
        return;
      }
      const b = sequenceResultBucket();
      const item = b.items?.[Number(zoom.dataset.idx)];
      const mode = zoom.dataset.zoomMode;
      const historyRecord = mode === 'orig' && zoom.dataset.historyIndex != null ? baseImageHistory(item)[Number(zoom.dataset.historyIndex)] : null;
      const meta = historyRecord?.meta || ((mode && mode !== 'orig') ? (item?.upMeta?.[mode] || item?.imgMeta) : item?.imgMeta);
      const prompt = (manualRow || item.parallelDuoCast) ? effectiveSeqPrompt(item, b, Number(zoom.dataset.idx)) : stepCombinedPrompt(item, b.shared);
      const recorded = historyRecord || (item && baseImageHistory(item).at(-1));
      const label = recorded ? ' · ' + expressionImageCaption(recorded) : '';
      openLightbox(zoom.dataset.zoomUrl, zoom.dataset.zoomTitle + label, meta || null, prompt, item ? { bucket: b, item } : null);
      return;
    }
    const upBtn = e.target.closest('[data-up]');
    if (upBtn) {
      await runSingleUpscale(Number(upBtn.dataset.idx), upBtn.dataset.up);
      return;
    }
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const idx = Number(btn.dataset.idx);
    const b = sequenceResultBucket();
    const item = b.items?.[idx];
    if (!item) return;

    const historyRef = historyCardRef(state.page, b, item);
    if (manualRow) {
      if (['del', 'up', 'down'].includes(act)) {
        const rows = manualRows(), index = rows.indexOf(manualRow);
        if (index < 0 || manualBusy(manualRow)) return;
        const active = rows[state.reviseTargetIdx];
        if (act === 'del') {
          const ok = await uiConfirm({
            title: '移除手动卡',
            message: '确认移除这张手动卡？',
            sub: '本卡草稿和工作板里的图记录将移除，ComfyUI 文件不会删除。',
            okText: '移除',
            danger: true,
          });
          const latestIdx = rows.indexOf(manualRow);
          if (!ok || latestIdx < 0 || manualBusy(manualRow)) return;
          rows.splice(latestIdx, 1);
        } else {
          const next = index + (act === 'up' ? -1 : 1);
          if (next < 0 || next >= rows.length) return;
          [rows[index], rows[next]] = [rows[next], rows[index]];
        }
        state.reviseTargetIdx = rows.indexOf(active);
        renderSeqCards(); renderReviseDrawer(); scheduleWorkspaceSave();
        return;
      }
      if (['revise', 'reroll', 'comfy'].includes(act) && (!manualFresh(manualRow) || manualBusy(manualRow))) return toast('请先完成本卡配词或等当前任务结束', true);
    }
    if (act === 'wear') return editUnconfirmedWear(item, b, manualRow);
    if (act === 'retry-refine') {
      const kind = state.page === 'para' ? 'para' : 'story';
      return retryOwnerRefine(item, () => { if (state.page === kind) renderSeqCards(); }, () => syncBatchItemToHistory(historyRef));
    }
    if (act === 'revise') {
      const isOpen = !$('#page-sequence').classList.contains('drawer-collapsed');
      if (isOpen && state.reviseTargetIdx === idx) {
        setAiDrawerOpen(false);
        return;
      }
      selectRevision(idx);
      setAiDrawerOpen(true);
      renderReviseDrawer();
      $('#revise-input').focus();
    } else if (act === 'copy') {
      copyText(effectiveSeqPrompt(item, b, idx), `已复制第 ${shotNumberAt(b, idx)} 步提示词`);
    } else if (act === 'comfy') {
      if (manualRow) return renderManualCards([manualRow.id]);
      runSingleComfy(idx);
    } else if (act === 'cancel-queued-render') {
      await cancelCardQueuedRender(item);
    } else if (act === 'seed-lock') {
      item.seedLocked = !item.seedLocked;
      item.lockedSeed = item.seedLocked ? latestBaseSeed(item) : null;
      renderSeqCards();
      scheduleWorkspaceSave();
      syncBatchItemToHistory(historyRef);
    } else if (act === 'toggle-img') {
      item.imgVisible = item.imgVisible !== true;
      renderSeqCards();
      scheduleWorkspaceSave();
      syncBatchItemToHistory(historyRef);
    } else if (act === 'reroll') {
      if (isKumiPose(item.poseLora?.file)) return toast('这张卡由 Kumi 固定构图，不再随机改动作');
      /* 骰子 = 让 AI 重新生成这一张。
         以前这里是硬编码 10 个词随机抽 3 个，根本没走 AI，所以点一下只是洗牌。
         User 的规则：
           · 第 1 张必须严格遵循 idea（他常只是对某个小细节不满意）
           · 第 2 张及以后正常随机生成即可 */
      const target = revisionTargetAt(idx);
      const chatKey = sequenceChatKey(item, idx);
      const isFirst = idx === 0;
      const ideaText = String(b.idea || $('#seq-idea')?.value || '').trim();
      const btn = e.target.closest('[data-act="reroll"]');
      const old = btn?.textContent;
      if (btn) { btn.disabled = true; btn.textContent = '⏳'; }
      try {
        const instruction = item.director
          ? '只补充未明确的细节，保持本镜的人物、动作、地点、服装、表情和镜头。原文：' + item.director.hint
          : isFirst
            ? (ideaText
              ? `重新生成这一步，必须严格贴合我的原始灵感：「${ideaText}」。只换构图、机位、景别、手部细节、表情、光线与氛围，核心动作和姿势保持我说的不动。`
              : '重新生成这一步，只换构图、机位、景别、手部细节、表情、光线与氛围，核心动作和姿势保持不变。')
            : '重新生成这一步，可以自由换一个同样合理的动作或姿势，写得具体一些，不要和原来的重复。';
        const res = await api('/api/ai/revise', {
          method: 'POST',
          body: JSON.stringify({
            scope: state.page === 'para' ? 'para' : 'story',
            chatKey,
            instruction,
            modelChoice: currentModelChoice(),
            shared: b.shared,
            current: item,
          }),
        });
        if (revisionIndex(target) < 0 || (manualRow && (!manualFresh(manualRow) || manualBusy(manualRow)))) return;
        if (manualRow) delete manualRow.renderedRevision;
        const upd = res.updated || {};
        if (upd.title) {
          if (target.page === 'story' || manualRow) item.beat = upd.title;
          else item.name = upd.title;
        }
        refreshRevisedPreview(item, upd);
        if (upd.diff) item.diff = upd.diff;
        if (Array.isArray(upd.tags) && upd.tags.length) item.tags = upd.tags;
        if (typeof upd.note === 'string') {
          if (!upd.note.trim() || !/\p{Script=Han}/u.test(upd.note)) item.note = sequencePromptNote({ ...item, note: upd.note }, item.dialogueCardId ? '' : b.shared);
        }
        if (typeof upd.neg === 'string') item.neg = upd.neg;
        if (res.chat) (state.memories.chats ||= {})[chatKey] = res.chat;
        toast(isFirst ? '已重新生成（第 1 张贴合你的灵感）' : '已重新生成');
      } catch (err) {
        toast('重新生成失败：' + (err?.message || err), true);
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = old || '🎲'; }
      }
      renderSeqCards();
      scheduleWorkspaceSave();
      syncBatchItemToHistory(historyRef);
    } else if (act === 'undo-shot') {
      const undo = item.shotUndo;
      if (undo && Array.isArray(undo.restore) && undo.restore.length) {
        const dropSet = new Set((undo.drop || []).map(x => String(x).trim().toLowerCase()));
        let nextTags = Array.isArray(item.tags) ? item.tags.filter(t => !dropSet.has(String(t).trim().toLowerCase())) : [];
        const have = new Set(nextTags.map(t => String(t).trim().toLowerCase()));
        const addBack = undo.restore.filter(t => t && !have.has(String(t).trim().toLowerCase()));
        item.tags = [...addBack, ...nextTags];
        const parts = String(item.shotConflict || '').split('；').map(s => s.trim()).filter(Boolean);
        const msgParts = String(undo.msg || '').split('；').map(s => s.trim()).filter(Boolean);
        const rem = parts.filter(p => !msgParts.includes(p));
        if (rem.length) item.shotConflict = rem.join('；');
        else delete item.shotConflict;
        delete item.shotUndo;
        renderSeqCards();
        scheduleWorkspaceSave();
        syncBatchItemToHistory(historyRef);
        toast(`已撤销移除，恢复标签：${undo.restore.join(', ')}`);
      }
    } else if (act === 'fav') {
      const text = effectiveSeqPrompt(item, b, idx);
      state.workspace.favorites = state.workspace.favorites || [];
      const exists = state.workspace.favorites.findIndex(f => f.text === text);
      if (exists >= 0) { state.workspace.favorites.splice(exists, 1); toast('已取消收藏'); }
      else { state.workspace.favorites.unshift({ title: item.beat || item.name || '分镜提示词', text, createdAt: new Date().toISOString() }); toast('已收藏提示词'); }
      renderSeqCards();
      scheduleWorkspaceSave();
    } else if (act === 'lock') {
      item.locked = !item.locked;
      renderSeqCards();
      renderReviseDrawer();
      scheduleWorkspaceSave();
    } else if (isDirector(b) && (act === 'up' || act === 'down') && moveAcrossDraft(b, idx, act)) {
      renderSeqCards();
      renderReviseDrawer();
      scheduleWorkspaceSave();
    } else if (act === 'up' && idx > 0) {
      [b.items[idx - 1], b.items[idx]] = [b.items[idx], b.items[idx - 1]];
      if (state.reviseTargetIdx === idx) state.reviseTargetIdx = idx - 1;
      else if (state.reviseTargetIdx === idx - 1) state.reviseTargetIdx = idx;
      renderSeqCards();
      renderReviseDrawer();
      scheduleWorkspaceSave();
    } else if (act === 'down' && idx < b.items.length - 1) {
      [b.items[idx + 1], b.items[idx]] = [b.items[idx], b.items[idx + 1]];
      if (state.reviseTargetIdx === idx) state.reviseTargetIdx = idx + 1;
      else if (state.reviseTargetIdx === idx + 1) state.reviseTargetIdx = idx;
      renderSeqCards();
      renderReviseDrawer();
      scheduleWorkspaceSave();
    } else if (act === 'del') {
      b.items.splice(idx, 1);
      if (isDirector(b)) for (const row of storyDraftRows(b)) if (row.at > idx) row.at--;
      if (!b.items.length) state.reviseTargetIdx = -1;
      else if (state.reviseTargetIdx === idx) state.reviseTargetIdx = Math.min(idx, b.items.length - 1);
      else if (state.reviseTargetIdx > idx) state.reviseTargetIdx -= 1;
      renderSeqCards();
      renderReviseDrawer();
      scheduleWorkspaceSave();
    } else if (act === 'fav-img' && item.imgUrl) {
      toggleImageBookmark({
        url: item.imgUrl,
        meta: item.imgMeta,
        title: item.beat || item.name || `第 ${idx + 1} 步`,
        prompt: (manualRow || item.parallelDuoCast) ? effectiveSeqPrompt(item, b, idx) : stepCombinedPrompt(item, b.shared),
      });
    }
  };
  wireTagFoldDrag();
  $('#seq-cards').addEventListener('click', handleResultClick);
  $('#para-manual-grid').addEventListener('click', handleResultClick);

  $('#seq-hist-btn').addEventListener('click', async () => {
    const isPara = state.page === 'para';
    const b = currentSeqBucket();
    if (!isPara && b?.storyBoardCreatedBlank) { await archiveDirectorStory(b); if (b !== currentSeqBucket()) return; scheduleWorkspaceSave(); }
    $('#hist-title').textContent = isPara ? '平行场景历史批次' : '故事线历史批次';
    const list = isPara ? (state.history.paraBatches || []) : (state.history.storyBatches || []);
    historyBatchGalleries = list.map(b => {
      return (b.items || []).flatMap((it, ii) => {
          const out = [];
          const title = it.beat || it.name || `第 ${ii + 1} 步`;
          if (it.imgUrl) out.push({ url: it.imgUrl, title: `${title} · 原图`, meta: it.imgMeta, label: '', prompt: stepCombinedPrompt(it, b.shared) });
          for (const [k, lbl] of [['clean', '清晰图'], ['2k', '2K'], ['4k', '4K'], ['4ks', '4K精']]) {
            if (it.up?.[k]) out.push({ url: it.up[k], title: `${title} · ${lbl}`, meta: it.upMeta?.[k] || it.imgMeta, label: lbl, prompt: stepCombinedPrompt(it, b.shared) });
          }
          return out;
        });
    });
    $('#hist-list').innerHTML = list.length
      ? list.map((b, i) => {
        const thumbs = historyBatchGalleries[i];
        return `<div class="hist-row" data-hist-gallery="${i}">
          <div class="hist-row-main">
            <div style="min-width:0;flex:1">
              <strong>${esc(b.idea || '未命名批次')}</strong>
              <p class="muted small">${esc(new Date(b.createdAt).toLocaleString())} · ${(b.items || []).length} 条${thumbs.length ? ` · ${thumbs.length} 张图` : ''} · ${esc(b.genLabel || '')}</p>
            </div>
            <button type="button" class="primary mini" data-restore-batch="${i}">恢复这批</button>
          </div>
          ${thumbs.length ? `<div class="hist-thumbs">${thumbs.map((th, slideIndex) => `
            <button type="button" class="hist-thumb" data-hist-zoom="${slideIndex}" title="${esc(th.title)}（点击放大）">
              <img src="${esc(th.url)}" alt="${esc(th.title)}" loading="lazy" decoding="async">
              ${th.label ? `<span class="thumb-tag">${th.label}</span>` : ''}
            </button>`).join('')}</div>` : ''}
        </div>`;
      }).join('')
      : '<p class="muted">暂无历史批次记录</p>';
    $('#modal-history').showModal();
  });
  $('#hist-list').addEventListener('click', async e => {
    const zoomBtn = e.target.closest('[data-hist-zoom]');
    if (zoomBtn) {
      const i=Number(zoomBtn.closest('[data-hist-gallery]')?.dataset.histGallery);
      const slides=historyBatchGalleries[i];
      if (slides?.length) openGalleryLightbox(slides, Number(zoomBtn.dataset.histZoom), 'batch');
      return;
    }
    const btn = e.target.closest('[data-restore-batch]');
    if (!btn) return;
    const list = state.page === 'para' ? state.history.paraBatches : state.history.storyBatches;
    const batch = list?.[Number(btn.dataset.restoreBatch)];
    if (!batch) return;
    let b = currentSeqBucket();
    if (state.page === 'story') {
      if (b.storyBoardCreatedBlank && !(await archiveDirectorStory(b))) return;
      if (b !== currentSeqBucket()) return;
      if ((batch.boardType === 'director') !== !!b.storyBoardCreatedBlank && (batch.boardType === 'director' || state.workspace.storyOtherBoard)) {
        switchStoryBoard();
        b = currentSeqBucket();
      }
      if (batch.boardType === 'director') {
        b.storyBoardCreatedBlank = true;
        b.directorCreatedAt = batch.createdAt;
        b.directorShared = structuredClone(batch.directorShared || {});
        b.storyDrafts = structuredClone(batch.storyDrafts || []);
        b.steps = batch.steps ?? b.steps;
        delete state.workspace.storyDirectorUndo;
      } else if (b.storyBoardCreatedBlank) {
        delete b.storyBoardCreatedBlank;
        b.storyDrafts = [];
      }
      syncStoryBoardSwitch();
      syncDirectorNewButton();
    }
    b.batchId = batch.id;
    b.idea = batch.boardType === 'director' ? '' : batch.idea;
    b.shared = batch.shared;
    b.items = structuredClone(batch.items || []);
    b.genLabel = batch.genLabel;
    syncDirectorNewButton();
    $('#modal-history').close();
    renderSeqWorkspace();
    scheduleWorkspaceSave();
    toast('已恢复该批次（含已出图记录）');
  });
  $('#hist-clear').addEventListener('click', async () => {
    state.history = await api('/api/history', { method: 'POST', body: JSON.stringify({ action: 'clear-batches', kind: state.page === 'para' ? 'para' : 'story' }) });
    updateBatchCount();
    $('#hist-list').innerHTML = '<p class="muted">已清空历史批次</p>';
  });

  $('#seq-add-memory').addEventListener('click', async () => {
    const txt = await uiPrompt({
      title: '添加长期偏好',
      message: '添加一条以后每次生成都自动遵守的偏好：',
      placeholder: '如：保持闭嘴不张嘴',
      okText: '保存偏好',
    });
    if (!txt?.trim()) return;
    state.memories = await api('/api/memories', { method: 'POST', body: JSON.stringify({ action: 'add', text: txt.trim() }) });
    renderMemoriesUI();
    toast('已存入长期记忆');
  });
  document.body.addEventListener('click', async e => {
    const tog = e.target.closest('[data-mem-toggle]');
    if (tog) {
      state.memories = await api('/api/memories', { method: 'POST', body: JSON.stringify({ action: 'toggle', id: tog.dataset.memToggle }) });
      renderMemoriesUI();
      if (state.page === 'assets' && state.assetsSub === 'memories') renderAssetsMemories();
    }
  });
  $$('.quick-chips button').forEach(btn => btn.addEventListener('click', () => {
    $('#revise-input').value = btn.dataset.q;
    $('#revise-input').focus();
  }));
  wireSeqReviseComposer();

  // Assets & Tools
  $$('.assets-nav button').forEach(btn => btn.addEventListener('click', () => {
    state.assetsSub = btn.dataset.sub;
    renderAssetsPage();
  }));
  $('#asset-series-toggle').addEventListener('click', () => {
    state.assetSeriesOpen = !state.assetSeriesOpen;
    renderAssetsChars();
  });
  $('#asset-series-pills').addEventListener('click', e => {
    const btn = e.target.closest('[data-series]');
    if (!btn) return;
    state.assetSeries = btn.dataset.series;
    renderAssetsChars();
  });
  $('#asset-char-search').addEventListener('input', renderAssetsChars);
  $('#asset-char-custom-only').addEventListener('change', renderAssetsChars);
  $('#asset-preset-search').addEventListener('input', () => {
    Object.assign(state.presetFilter, { aiKeywords: [], shelfLimit: 120 });
    renderAssetsPresets();
  });
  $('#asset-preset-r18').addEventListener('change', () => { state.presetFilter.shelfLimit = 120; renderAssetsPresets(); });
  $('#asset-preset-grid').addEventListener('click', e => {
    if (!e.target.closest('[data-preset-load-more]')) return;
    state.presetFilter.shelfLimit = (state.presetFilter.shelfLimit || 120) + 120;
    renderAssetsPresets();
  });
  $('#asset-preset-ai-search').addEventListener('click', async () => {
    const q = $('#asset-preset-search').value.trim();
    if (!q) return toast('请先输入想找的预设描述', true);
    const btn = $('#asset-preset-ai-search');
    btn.disabled = true;
    btn.textContent = '搜词中…';
    try {
      const res = await api('/api/ai/preset-search', { method: 'POST', body: JSON.stringify({ query: q, modelChoice: currentModelChoice() }) });
      Object.assign(state.presetFilter, { aiKeywords: res.keywords || [], shelfLimit: 120 });
      renderAssetsPresets();
      toast(`AI 扩展关键词：${(res.keywords || []).slice(0, 4).join(', ')}`);
    } catch (err) { toast(err.message, true); }
    finally { btn.disabled = false; btn.textContent = '✨ AI 搜'; }
  });

  $('#page-assets').addEventListener('click', async e => {
    const addChar = e.target.closest('[data-add-char-to]');
    if (addChar) {
      const target = addChar.dataset.addCharTo;
      const id = addChar.dataset.id;
      const bucket = state.workspace[target];
      const next = [...(bucket.charIds || [])];
      if (!next.includes(id)) next.push(id);
      if (state.cardOutfitPreview[id] !== undefined) {
        if (target === 'single') bucket.charOutfits = { ...(bucket.charOutfits || {}), [id]: state.cardOutfitPreview[id] };
        else syncSeqField('charOutfits', { ...(bucket.charOutfits || {}), [id]: state.cardOutfitPreview[id] });
      }
      if (target === 'single') bucket.charIds = next;
      else syncSeqField('charIds', next);
      scheduleWorkspaceSave();
      toast('已添加到对应工作台');
      return;
    }
    const addPreset = e.target.closest('[data-add-preset-to]');
    if (addPreset) {
      const target = addPreset.dataset.addPresetTo;
      const bucket = state.workspace[target];
      const id = addPreset.dataset.id;
      if ((bucket.presetIds || []).includes(id)) return toast('已叠加；如需更改用法，请先取消再选');
      const scope = scopeForNewPreset(state.presetFilter);
      if (scope) {
        const check = projectPresetScope(state.presetById.get(id), scope, state.library.categories || []);
        if (check.error) return toast(check.error, true);
      }
      const next = setSelectedPreset(bucket, id, scope, true);
      warnSameScope(bucket, id, scope);
      if (target === 'single') Object.assign(bucket, { presetIds: next.ids, presetScopes: next.scopes });
      else { syncSeqField('presetIds', next.ids); syncSeqField('presetScopes', next.scopes); }
      renderAssetsPresets();
      scheduleWorkspaceSave();
      if (!scope || !(bucket.presetIds || []).some(existing => existing !== id && bucket.presetScopes?.[existing] === scope)) toast('已叠加预设');
      return;
    }
    const delMem = e.target.closest('[data-mem-del]');
    if (delMem) {
      state.memories = await api('/api/memories', { method: 'POST', body: JSON.stringify({ action: 'delete', id: delMem.dataset.memDel }) });
      renderMemoriesUI();
      renderAssetsMemories();
      return;
    }
  });

  $('#mem-add-form').addEventListener('submit', async e => {
    e.preventDefault();
    const txt = $('#mem-add-input').value.trim();
    if (!txt) return;
    state.memories = await api('/api/memories', { method: 'POST', body: JSON.stringify({ action: 'add', text: txt }) });
    $('#mem-add-input').value = '';
    renderMemoriesUI();
    renderAssetsMemories();
  });

  let charEditMeta = { id: '', charZh: '', gameTag: '', outfits: [], accessories: [] };
  let charAiSource = 'assets';
  let presetEditMeta = { id: '', material: null };
  let presetPoseLoraAvailable = new Set();

  function openCharEditDialog(ch) {
    openCharEditModal({
      id: ch.id,
      name: ch.name,
      game: ch.game,
      gameTag: ch.gameTag,
      charZh: ch.charZh,
      tag: ch.tag,
      autoText: ch.auto,
      loraFile: ch.loraFile || '',
      outfits: ch.outfits || [],
      accessories: ch.accessories || [],
    });
  }

  async function openPresetEditDialog(preset = null) {
    presetEditMeta = { id: preset?.id || '', material: preset?.loraBinding?.kind === 'material' ? preset.loraBinding : null };
    presetPoseLoraAvailable = new Set();
    $('#preset-edit-title').textContent = preset?.id ? '编辑预设' : '新增自定义预设';
    $('#pe-name').value = preset?.name || '';
    $('#pe-cat').value = preset?.cat || '自定义';
    $('#pe-desc').value = preset?.desc || '';
    $('#pe-tags').value = preset?.tags || '';
    const selected = presetEditMeta.material ? '' : String(preset?.loraBinding?.file || '');
    const select = $('#pe-pose-lora');
    const strength = $('#pe-pose-lora-strength');
    const status = $('#pe-pose-lora-status');
    select.innerHTML = `<option value="">不绑定</option>${selected ? `<option value="${esc(selected)}">${esc(selected)}（正在核对）</option>` : ''}`;
    select.value = selected;
    strength.value = String(preset?.loraBinding?.strength ?? 0.75);
    strength.disabled = !selected;
    status.textContent = '正在检查本地姿势 LoRA 文件…';
    $('#modal-preset-edit').showModal();
    select.disabled = Boolean(presetEditMeta.material);
    if (presetEditMeta.material) { status.textContent = '\u5df2\u7ed1\u5b9a\u51dd\u80f6\u8eab\u4f53\u6750\u8d28\uff0c\u4e0d\u5360\u59ff\u52bf LoRA \u4f4d\u3002'; return; }
    try {
      const res = await api('/api/loras');
      if (!$('#modal-preset-edit').open || presetEditMeta.id !== (preset?.id || '')) return;
      if (!res.ok) throw new Error(res.error || 'LoRA 目录不可用');
      const files = res.loadableLoras ?? res.loras ?? [];
      const key = file => bareLoraName(file).toLowerCase();
      const canonical = file => String(file || '').replaceAll('\\', '/').toLowerCase();
      const resolveFile = file => {
        const hits = files.filter(name => key(name) === key(file));
        return hits.find(name => canonical(name) === canonical(file)) || (hits.length === 1 ? hits[0] : '');
      };
      const rows = (getLoraState().styleList || []).filter(row => row?.category === 'pose' && row.file && !isKumiPose(row.file))
        .map(row => ({ ...row, file: resolveFile(row.file) })).filter(row => row.file);
      presetPoseLoraAvailable = new Set(rows.map(row => bareLoraName(row.file).toLowerCase()));
      select.innerHTML = `<option value="">不绑定</option>${rows.map(row => `<option value="${esc(row.file)}">${esc(row.label || bareLoraName(row.file))} · ${esc(bareLoraName(row.file))}</option>`).join('')}${selected && !presetPoseLoraAvailable.has(bareLoraName(selected).toLowerCase()) ? `<option value="${esc(selected)}">${esc(selected)}（文件或配置已失效）</option>` : ''}`;
      select.value = rows.find(row => key(row.file) === key(selected))?.file || selected;
      status.textContent = selected && !presetPoseLoraAvailable.has(bareLoraName(selected).toLowerCase()) ? '绑定已失效：出图时只保留动作词，不加载该 LoRA。' : '只显示本机已找到的姿势 LoRA。单图目前仅使用动作词。';
    } catch (err) {
      presetPoseLoraAvailable = new Set();
      status.textContent = `未能读取 LoRA 目录：${err.message}。当前不可新增绑定。`;
    }
  }
  $('#pe-pose-lora').addEventListener('change', e => {
    const row = (getLoraState().styleList || []).find(x => x?.category === 'pose' && bareLoraName(x.file).toLowerCase() === bareLoraName(e.target.value).toLowerCase());
    $('#pe-pose-lora-strength').disabled = !e.target.value;
    if (row && e.target.value) $('#pe-pose-lora-strength').value = String(row.strength ?? 0.75);
  });

  const renderCharOutfitsEditor = () => {
    const box = $('#ce-outfits-rows');
    if (!box) return;
    const list = charEditMeta.outfits || [];
    box.innerHTML = list.map((o, i) => `
      <div class="ce-outfit-row">
        <input type="text" data-ce-oname="${i}" value="${esc(o.name || '')}" placeholder="服装 ${String.fromCharCode(65 + i)}">
        <input type="text" data-ce-otags="${i}" value="${esc(o.tags || '')}" placeholder="white dress, black gloves...">
        <button type="button" class="mini danger-outline" data-ce-odel="${i}">✕</button>
      </div>
    `).join('') || '<p class="muted small">当前无多套服装；如角色需要切换皮肤/服装，点「＋ 加一套」。</p>';
  };

  const openCharEditModal = (preset = {}) => {
    charEditMeta = {
      id: preset.id || '',
      charZh: preset.charZh || '',
      gameTag: preset.gameTag || '',
      outfits: Array.isArray(preset.outfits)
        ? preset.outfits.map(o => ({
          name: o.name || '',
          tags: o.tags || '',
          ...(o.trigger ? { trigger: o.trigger } : {}),
          ...(o.neg ? { neg: o.neg } : {}),
          ...(o.loraFile ? { loraFile: o.loraFile } : {}),
        }))
        : [],
      accessories: Array.isArray(preset.accessories) ? preset.accessories.map(a => ({ name: a.name || '', tags: a.tags || '' })) : [],
    };
    $('#char-edit-title').textContent = preset.id ? '编辑自定义角色' : '新增自定义角色';
    $('#ce-ai-query').value = preset.query || '';
    const hint = $('#ce-ai-hint');
    hint.hidden = !preset.hint;
    hint.textContent = preset.hint || '';
    $('#ce-name').value = preset.name || '';
    $('#ce-game').value = preset.game || '自定义';
    $('#ce-tag').value = preset.tag || '';
    $('#ce-lora-file').value = preset.loraFile || '';
    $('#ce-auto').value = preset.autoText || '';
    $('#ce-outfit-paste-box').hidden = true;
    $('#ce-outfit-paste-text').value = '';
    renderCharOutfitsEditor();
    $('#modal-char-edit').showModal();
  };

  $('#ce-outfits-rows')?.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.ceOname !== undefined) charEditMeta.outfits[+t.dataset.ceOname].name = t.value;
    else if (t.dataset.ceOtags !== undefined) charEditMeta.outfits[+t.dataset.ceOtags].tags = t.value;
  });
  $('#ce-outfits-rows')?.addEventListener('click', e => {
    const del = e.target.closest('[data-ce-odel]');
    if (!del) return;
    charEditMeta.outfits.splice(+del.dataset.ceOdel, 1);
    renderCharOutfitsEditor();
  });
  $('#ce-outfit-add')?.addEventListener('click', () => {
    const idx = charEditMeta.outfits.length;
    charEditMeta.outfits.push({ name: `服装 ${String.fromCharCode(65 + idx)}`, tags: '' });
    renderCharOutfitsEditor();
  });
  $('#ce-outfit-paste-toggle')?.addEventListener('click', () => {
    const box = $('#ce-outfit-paste-box');
    box.hidden = !box.hidden;
  });
  $('#ce-outfit-paste-apply')?.addEventListener('click', () => {
    const raw = $('#ce-outfit-paste-text').value;
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const parsed = [];
    for (const line of lines) {
      const m = /^([^\s:：]+(?:\s+[^\s:：]+)?)\s{2,}(.+)$/.exec(line)
        || /^([^\s:：]+)\s*[:：]\s*(.+)$/.exec(line)
        || /^(\S+)\s+(.+)$/.exec(line);
      if (m) parsed.push({ name: m[1].trim(), tags: m[2].trim() });
    }
    if (!parsed.length) return toast('未识别到「服装名  标签」格式的行', true);
    charEditMeta.outfits = [...charEditMeta.outfits, ...parsed];
    renderCharOutfitsEditor();
    $('#ce-outfit-paste-box').hidden = true;
    $('#ce-outfit-paste-text').value = '';
    toast(`已识别添加 ${parsed.length} 套服装`);
  });

  const openCharAiModal = (source = 'assets') => {
    charAiSource = source;
    $('#char-ai-query').value = '';
    const st = $('#char-ai-status');
    st.hidden = true;
    st.textContent = '';
    $('#modal-char-ai').showModal();
    setTimeout(() => $('#char-ai-query').focus(), 20);
  };

  const applySavedCharacter = (res, attachIfPicker = false) => {
    state.library = res.library;
    buildIndexes();
    renderAssetsChars();
    if (attachIfPicker && $('#modal-picker').open && state.pickerContext?.kind === 'char' && res.character?.id) {
      const target = state.pickerContext.target;
      const bucket = target === 'single' ? state.workspace.single : currentSeqBucket();
      const nextList = [...(bucket.charIds || [])];
      if (!nextList.includes(res.character.id)) nextList.push(res.character.id);
      if (target === 'single') bucket.charIds = nextList;
      else syncSeqField('charIds', nextList);
      if (target === 'single') renderSinglePage();
      else renderSeqAttachments();
      scheduleWorkspaceSave();
    }
    if ($('#modal-picker').open) renderPickerList();
  };

  $('#btn-new-char').addEventListener('click', () => {
    charAiSource = 'assets';
    openCharEditModal();
  });
  $('#btn-ai-char').addEventListener('click', () => openCharAiModal('assets'));
  $('#picker-ai-char').addEventListener('click', () => openCharAiModal('picker'));
  $('#picker-quick-create').addEventListener('click', () => {
    const picker = $('#modal-picker');
    const kind = state.pickerContext?.kind;
    if (!picker.open || (kind !== 'char' && kind !== 'preset')) return;
    // Keep the picker open underneath so its filters, selections and scope stay intact.
    if (kind === 'char') {
      charAiSource = 'picker-manual'; // Saving creates an unselected library item.
      openCharEditModal();
      $('#ce-name').focus();
    } else {
      void openPresetEditDialog();
      $('#pe-name').focus();
    }
  });

  const runCharModalLookup = async () => {
    const query = $('#ce-ai-query').value.trim();
    if (!query) return toast('请先输入角色名', true);
    const btn = $('#ce-ai-fill');
    const hint = $('#ce-ai-hint');
    btn.disabled = true;
    btn.textContent = '识别中…';
    hint.hidden = false;
    hint.textContent = '正在调用 AI 检索 Danbooru 角色与外观标签…';
    try {
      const res = await api('/api/ai/character-lookup', {
        method: 'POST',
        body: JSON.stringify({ name: query, modelChoice: currentModelChoice() }),
      });
      charEditMeta = { charZh: res.charZh || '', gameTag: res.gameTag || '' };
      $('#ce-name').value = res.name || query;
      $('#ce-game').value = res.game || '自定义';
      $('#ce-tag').value = res.tag || '';
      $('#ce-auto').value = res.autoText || '';
      hint.textContent = `已补全：${res.charZh || res.name}（${(res.auto || []).length} 个外观标签 · ${res.model}），核对后点保存即可。`;
    } catch (err) {
      hint.textContent = 'AI 识别失败：' + err.message;
      toast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '✨ AI 自动补全';
    }
  };
  $('#ce-ai-fill').addEventListener('click', runCharModalLookup);
  $('#ce-ai-query').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); void runCharModalLookup(); }
  });

  const runQuickAiChar = async (mode) => {
    const query = $('#char-ai-query').value.trim();
    if (!query) return toast('请先输入角色名', true);
    const subBtn = $('#char-ai-submit');
    const editBtn = $('#char-ai-to-edit');
    const st = $('#char-ai-status');
    subBtn.disabled = true;
    editBtn.disabled = true;
    subBtn.textContent = mode === 'save' ? '识别入库中…' : '✨ 识别并入库';
    editBtn.textContent = mode === 'edit' ? '识别中…' : '识别并微调';
    st.hidden = false;
    st.textContent = '正在调用 AI 检索角色 Danbooru 标签与外貌特征…';
    try {
      const looked = await api('/api/ai/character-lookup', {
        method: 'POST',
        body: JSON.stringify({ name: query, modelChoice: currentModelChoice() }),
      });
      if (mode === 'edit') {
        $('#modal-char-ai').close();
        openCharEditModal({
          query,
          name: looked.name,
          game: looked.game,
          gameTag: looked.gameTag,
          charZh: looked.charZh,
          tag: looked.tag,
          autoText: looked.autoText,
          hint: `已补全：${looked.charZh || looked.name}（${(looked.auto || []).length} 个外观标签 · ${looked.model}），核对后点保存即可。`,
        });
        return;
      }
      const saved = await api('/api/library/character', {
        method: 'POST',
        body: JSON.stringify({
          name: looked.name,
          game: looked.game,
          gameTag: looked.gameTag,
          tag: looked.tag,
          charZh: looked.charZh,
          auto: looked.autoText,
        }),
      });
      applySavedCharacter(saved, charAiSource === 'picker');
      $('#modal-char-ai').close();
      toast(`已加入角色：${looked.name}（${(looked.auto || []).length} 个外观标签）`);
    } catch (err) {
      st.textContent = '识别失败：' + err.message;
      toast(err.message, true);
    } finally {
      subBtn.disabled = false;
      editBtn.disabled = false;
      subBtn.textContent = '✨ 识别并入库';
      editBtn.textContent = '识别并微调';
    }
  };
  $('#char-ai-submit').addEventListener('click', () => runQuickAiChar('save'));
  $('#char-ai-to-edit').addEventListener('click', () => runQuickAiChar('edit'));
  $('#char-ai-query').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); void runQuickAiChar('save'); }
  });

  $('#ce-save').addEventListener('click', async () => {
    try {
      const name = $('#ce-name').value.trim();
      const game = $('#ce-game').value.trim() || '自定义';
      const tag = $('#ce-tag').value.trim();
      const loraFile = $('#ce-lora-file').value.trim();
      const outfits = (charEditMeta.outfits || [])
        .map((o, idx) => ({
          name: String(o.name || '').trim() || `服装 ${String.fromCharCode(65 + idx)}`,
          tags: String(o.tags || '').trim(),
          ...(o.trigger ? { trigger: String(o.trigger).trim() } : {}),
          ...(o.neg ? { neg: String(o.neg).trim() } : {}),
        }))
        .filter(o => o.tags || o.trigger);
      const res = await api('/api/library/character', {
        method: 'POST',
        body: JSON.stringify({
          id: charEditMeta.id || undefined,
          name,
          game,
          tag,
          charZh: charEditMeta.charZh || `${name || tag}（${game}）`,
          gameTag: charEditMeta.gameTag || '',
          loraFile,
          outfits,
          accessories: charEditMeta.accessories,
          auto: $('#ce-auto').value,
        }),
      });
      applySavedCharacter(res, charAiSource === 'picker');
      if (state.page === 'single') renderSinglePage();
      else if (state.page === 'story' || state.page === 'para') renderSeqAttachments();
      $('#modal-char-edit').close();
      toast(charEditMeta.id ? '已更新自定义角色' : '已保存自定义角色');
    } catch (err) { toast(err.message, true); }
  });

  $('#btn-new-preset').addEventListener('click', () => openPresetEditDialog());
  $('#pe-save').addEventListener('click', async () => {
    try {
      const file = $('#pe-pose-lora').value.trim();
      if (file && !presetPoseLoraAvailable.has(bareLoraName(file).toLowerCase())) {
        $('#pe-pose-lora-status').textContent = '该姿势 LoRA 已不可用；请改选可用项或选择「不绑定」。';
        return;
      }
      const res = await api('/api/library/preset', {
        method: 'POST',
        body: JSON.stringify({
          id: presetEditMeta.id || undefined,
          name: $('#pe-name').value,
          cat: $('#pe-cat').value,
          desc: $('#pe-desc').value,
          tags: $('#pe-tags').value,
          loraBinding: presetEditMeta.material || (file ? { file, strength: Number($('#pe-pose-lora-strength').value) } : null),
        }),
      });
      if (file && (bareLoraName(res.preset?.loraBinding?.file).toLowerCase() !== bareLoraName(file).toLowerCase() ||
        Number(res.preset?.loraBinding?.strength) !== Number($('#pe-pose-lora-strength').value))) {
        throw new Error('服务尚未加载新版绑定保存逻辑；请等安全重载后再保存 LoRA 绑定');
      }
      state.library = res.library;
      buildIndexes();
      renderAssetsPresets();
      if ($('#modal-picker').open) renderPickerList();
      if (state.page === 'single') renderSinglePage();
      else if (state.page === 'story' || state.page === 'para') renderSeqAttachments();
      $('#modal-preset-edit').close();
      toast(presetEditMeta.id ? '已更新预设' : '已保存自定义预设');
    } catch (err) { toast(err.message, true); }
  });
  $('#btn-reset-chars')?.addEventListener('click', async () => {
    const ok = await uiConfirm({
      title: '恢复内置角色',
      message: '恢复所有被修改或删除的内置角色？',
      sub: '你自己新增的自定义角色会保留。',
      okText: '确认恢复',
      danger: false,
    });
    if (!ok) return;
    try {
      const res = await api('/api/library/reset-builtin', { method: 'POST', body: JSON.stringify({ kind: 'char' }) });
      state.library = res.library;
      buildIndexes();
      renderAssetsChars();
      if ($('#modal-picker').open) renderPickerList();
      toast('已恢复内置角色');
    } catch (err) { toast(err.message, true); }
  });
  $('#btn-reset-presets')?.addEventListener('click', async () => {
    const ok = await uiConfirm({
      title: '恢复内置预设',
      message: '恢复所有被修改或删除的内置预设？',
      sub: '你自己新增的自定义预设会保留。',
      okText: '确认恢复',
      danger: false,
    });
    if (!ok) return;
    try {
      const res = await api('/api/library/reset-builtin', { method: 'POST', body: JSON.stringify({ kind: 'preset' }) });
      state.library = res.library;
      buildIndexes();
      renderAssetsPresets();
      if ($('#modal-picker').open) renderPickerList();
      toast('已恢复内置预设');
    } catch (err) { toast(err.message, true); }
  });

  $('#page-saved')?.addEventListener('click', e => {
    const go = e.target.closest('[data-go-page]');
    if (go) return switchPage(go.dataset.goPage);
    const favCopy = e.target.closest('[data-fav-copy]');
    if (favCopy) {
      const item = state.workspace.favorites?.[Number(favCopy.dataset.favCopy)];
      if (item) copyText(item.text);
      return;
    }
    const favDel = e.target.closest('[data-fav-del]');
    if (favDel) {
      state.workspace.favorites.splice(Number(favDel.dataset.favDel), 1);
      renderAssetsSaved();
      scheduleWorkspaceSave();
      return;
    }
    const savedZoom = e.target.closest('[data-saved-zoom]');
    if (savedZoom) {
      const im = state.workspace.savedImages?.[Number(savedZoom.dataset.savedZoom)];
      if (im) openLightbox(im.url, im.title || '收藏图片', im.meta || null, im.prompt || '');
      return;
    }
    const savedCopy = e.target.closest('[data-saved-copy]');
    if (savedCopy) {
      const im = state.workspace.savedImages?.[Number(savedCopy.dataset.savedCopy)];
      if (im?.prompt) copyText(im.prompt, '已复制对应提示词');
      return;
    }
    const savedDel = e.target.closest('[data-saved-del]');
    if (savedDel) {
      state.workspace.savedImages.splice(Number(savedDel.dataset.savedDel), 1);
      renderAssetsSaved();
      scheduleWorkspaceSave();
    }
  });

  $('#btn-export-saved')?.addEventListener('click', () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      savedImages: state.workspace.savedImages || [],
      favorites: state.workspace.favorites || [],
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prompt-studio-lite-saved-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('已导出本地收藏 JSON');
  });

  $('#btn-import-backup').addEventListener('click', () => $('#backup-import-file').click());
  $('#backup-import-file').addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      const res = await api('/api/import-backup', { method: 'POST', body: JSON.stringify(json) });
      state.library = res.library;
      state.workspace = await api('/api/workspace');
      syncLoraStateFromWorkspaceAndStorage();
      buildIndexes();
      renderAssetsSaved();
      const extra = res.summary.importedLoras ? `、LoRA ${res.summary.importedLoras} 项` : '';
      toast(`导入成功：角色 +${res.summary.addedChars}、预设 +${res.summary.addedPresets}、收藏 +${res.summary.addedFavs}${extra}`);
    } catch (err) { toast('导入失败：' + err.message, true); }
  });

  let imageReverseRequest = 0;
  $('#tool-img-copy').addEventListener('click', () => copyText($('#tool-img-out').textContent));
  $('#tool-img-copy-neg').addEventListener('click', () => copyText($('#tool-img-neg-out').textContent));
  const handleImageFile = async file => {
    if (!file) return;
    const request = ++imageReverseRequest;
    const reader = new FileReader();
    const status = $('#tool-img-status');
    const box = $('#tool-img-result');
    const forceVision = $('#tool-img-force').checked;
    box.hidden = true;
    status.textContent = '正在读取元数据 / 反推标签…';
    reader.onerror = () => { if (request === imageReverseRequest) status.textContent = '图片读取失败'; };
    reader.onload = async () => {
      try {
        const res = await api('/api/ai/vision-tag', {
          method: 'POST',
          body: JSON.stringify({ imageDataUrl: reader.result, forceVision }),
        });
        if (request !== imageReverseRequest) return;
        const embedded = res.source === 'metadata';
        let data = embedded ? readEmbeddedReverse(res.metadata) : normalizeVisionReverse(res, res.model);
        const raw = embedded ? (res.metadata?.extracted || []).map(x => `[${x.source}]\n${x.raw}`).join('\n\n') : '';
        $('#tool-img-raw').hidden = !raw;
        $('#tool-img-raw-text').textContent = raw;
        const positive = embedded ? data.positive : data.positive.join(', ');
        const negative = embedded ? data.negative : data.negative.join(', ');
        $('#tool-img-out').textContent = positive;
        $('#tool-img-copy').disabled = !positive;
        $('#tool-img-neg-out').textContent = negative;
        $('#tool-img-negative').hidden = !negative;
        const uncertain = res.uncertain?.length ? res.uncertain : data.uncertain;
        const note = [data.summary, uncertain?.length ? '待确认，未放入复制结果：' + uncertain.join(', ') : ''].filter(Boolean).join(' · ');
        $('#tool-img-note').textContent = note;
        $('#tool-img-note').hidden = !note;
        status.textContent = embedded ? (data.source ? '读取原图参数 · ' + data.source : '未能拆分提示词，可展开原始参数，或勾选视觉模型重试。') :
          ((positive || negative) ? '视觉识别结果 · 是估计标签，不是原图提示词' : '视觉模型没有返回可用提示词');
        box.hidden = !(positive || negative || raw);
      } catch (err) { if (request === imageReverseRequest) status.textContent = '反推失败：' + err.message; }
    };
    reader.readAsDataURL(file);
  };
  $('#tool-img-drop').addEventListener('click', () => $('#tool-img-file').click());
  $('#tool-img-file').addEventListener('change', e => handleImageFile(e.target.files?.[0]));
  $('#tool-img-drop').addEventListener('dragover', e => { e.preventDefault(); e.currentTarget.classList.add('dragging'); });
  $('#tool-img-drop').addEventListener('dragleave', e => e.currentTarget.classList.remove('dragging'));
  $('#tool-img-drop').addEventListener('drop', e => { e.preventDefault(); e.currentTarget.classList.remove('dragging'); handleImageFile(e.dataTransfer?.files?.[0]); });

  $('#tool-parse-run').addEventListener('click', () => {
    const raw = $('#tool-parse-input').value;
    const tokens = raw.split(/[,，\n]/).map(s => s.replace(/[(){}\[\]:0-9.]+/g, ' ').trim()).filter(Boolean);
    $('#tool-parse-out').innerHTML = tokens.map(t => {
      const zh = state.zhMap.get(norm(t));
      return `<span class="tag-chip${zh ? ' delta' : ''}">${esc(t)}${zh ? `<small>${esc(zh)}</small>` : ''}</span>`;
    }).join('');
  });

  $('#tool-trans-run').addEventListener('click', async () => {
    const text = $('#tool-trans-input').value.trim();
    if (!text) return;
    const out = $('#tool-trans-out');
    out.hidden = false;
    out.textContent = '翻译中…';
    try {
      const res = await api('/api/ai/translate', { method: 'POST', body: JSON.stringify({ text, modelChoice: currentModelChoice() }) });
      out.textContent = [res.translated, res.tags?.length ? '\n标签：' + res.tags.join(', ') : ''].filter(Boolean).join('\n');
    } catch (err) { out.textContent = '翻译失败：' + err.message; }
  });

  function openStudioSettings(focusProvider=false) {
    if (state.settings?.theme) applyTheme(state.settings.theme);
    if (state.settings?.fontSize) applyFontSize(state.settings.fontSize);
    if (state.settings?.activeModel && $('#ai-model-picker')) $('#ai-model-picker').value = state.settings.activeModel;
    $('#set-startup').value = state.settings?.startupPage || 'last';
    $('#set-syntax').value = state.settings?.syntax || 'sd';
    $('#set-hide-images').checked = !!state.settings?.hideImagesByDefault;
    $('#set-ai-base').value = state.aiConfig?.text?.base || '';
    $('#set-ai-model').value = state.aiConfig?.text?.model || '';
    $('#set-ai-key').value = '';
    $('#set-ai-key').placeholder = state.aiConfig?.text?.hasKey ? `已保存（${state.aiConfig.text.apiKeyMasked}），留空不变` : '填写 API Key';
    $('#set-vis-base').value = state.aiConfig?.vision?.base || '';
    $('#set-vis-model').value = state.aiConfig?.vision?.model || '';
    $('#set-vis-key').value = '';
    $('#set-comfy-port').value = state.settings?.comfyPort || 8188;
    $('#set-lora-dir').value = state.settings?.loraDir || '';
    $('#test-ai-msg').textContent = '';
    $('#modal-settings').showModal();
    if (focusProvider) requestAnimationFrame(() => {
      const field=$('#set-ai-base');
      field.focus({preventScroll:true});
      $('#lite-provider-heading')?.scrollIntoView({block:'start'});
    });
  }
  $('#btn-settings').addEventListener('click', () => openStudioSettings());
  $$('[data-lite-ai-setup]').forEach(b=>b.addEventListener('click', () => openStudioSettings(true)));

  $('#btn-test-ai').addEventListener('click', async () => {
    $('#test-ai-msg').textContent = '测试连接中…';
    try {
      const res = await api('/api/ai/test', {
        method: 'POST',
        body: JSON.stringify({ modelChoice: currentModelChoice() }),
      });
      $('#test-ai-msg').textContent = `连接正常（${res.model}：${res.reply}）`;
    } catch (err) { $('#test-ai-msg').textContent = '失败：' + err.message; }
  });

  $('#btn-save-settings').addEventListener('click', async () => {
    try {
      state.settings = await api('/api/settings', {
        method: 'POST',
        body: JSON.stringify({
          theme: $('#theme-picker').value,
          fontSize: Number($('#font-size-picker').value) || 13,
          activeModel: $('#ai-model-picker').value,
          startupPage: $('#set-startup').value,
          syntax: $('#set-syntax').value,
          hideImagesByDefault: $('#set-hide-images').checked,
          comfyPort: Number($('#set-comfy-port').value) || 8188,
          loraDir: $('#set-lora-dir').value.trim(),
        }),
      });
      state.aiConfig = await api('/api/ai/config', {
        method: 'POST',
        body: JSON.stringify({
          text: { base: $('#set-ai-base').value.trim(), model: $('#set-ai-model').value.trim(), apiKey: $('#set-ai-key').value.trim() },
          vision: { base: $('#set-vis-base').value.trim(), model: $('#set-vis-model').value.trim(), apiKey: $('#set-vis-key').value.trim() },
        }),
      });
      updateLiteAiSetupState();
      $('#modal-settings').close();
      await loadAiModels();
      refreshHealthAndComfy();
      toast('设置已保存');
    } catch (err) { toast(err.message, true); }
  });

  wireLoraEvents();
}

/* 姿势 LoRA 按卡片生效（User 2026-12）
   后端生成分镜时已经把「这张卡该挂哪个姿势 LoRA」写进 item.poseLora。
   这里把它翻译成 styleList 过滤：只保留这张卡指定的那一个，其余姿势类全剔除。
   —— 没勾任何姿势 LoRA 时 item.poseLora 为 null，本函数直接返回原始 loraConfig，
      行为与改动前逐字节一致（不动 charLoras / styleLora / 画风类条目）。 */
// Resolve once per click. Never mutate the card, revisit queued graphs, or
// infer a historical choice from the currently selected preset list.
function submissionPoseBinding(item) {
  const snapshot = item.presetPoseLora;
  if (!snapshot?.file) return snapshot;
  const fileKey = file => String(file || '').trim().replaceAll('\\', '/').replace(/\.safetensors$/i, '').toLowerCase();
  const source = snapshot.presetId || item.assignedPresetId;
  const entries = item.assignedPresetEntries || [];
  const candidates = source ? [state.presetById.get(source)] :
    entries.length ? entries.map(entry => state.presetById.get(entry.id)) : [...state.presetById.values()];
  const matches = candidates.filter(p => p?.loraBinding?.kind !== 'material' &&
    fileKey(p?.loraBinding?.file) === fileKey(snapshot.file));
  const strength = matches.length === 1 ? matches[0].loraBinding.strength : undefined;
  return { ...snapshot, ...(Number.isFinite(strength) && strength >= 0 && strength <= 2 ? { strength } : {}) };
}

function loraStateForItem(item, bucket) {
  let cfg = bucket?.manualLoraSnapshot ? structuredClone(bucket.manualLoraSnapshot) : getLoraState();
  if (bucket && !bucket.storyBoardCreatedBlank && !item?.director && bucket.invisibleMan === true) {
    cfg.invisibleManCast = bucket.cast;
  }
  if (item?.parallelCastIds?.length && item.charIds?.length === 1) {
    const own = new Set(buildActiveCharLoras(item).map(row => bareLoraName(row.file).toLowerCase()));
    const other = new Set(buildActiveCharLoras({ charIds: item.parallelCastIds }).map(row => bareLoraName(row.file).toLowerCase()));
    cfg = {
      ...cfg, charLoras: (cfg.charLoras || []).map(row => {
        const file = bareLoraName(row.file).toLowerCase();
        return other.has(file) && !own.has(file) ? { ...row, on: false } : row;
      })
    };
  }
  const material = item?.presetBodyMaterial;
  if (material?.file) {
    const strength = Number(material.strength);
    cfg = {
      ...cfg, styleList: (cfg.styleList || []).map(row => isGellyBody(row.file) ?
        { ...row, file: material.file, on: true, strength, strengthClip: strength } : row)
    };
  }
  if (item?.presetPoseLora?.file) {
    const binding = item.presetPoseLora;
    const want = bareLoraName(binding.file).toLowerCase();
    const canLoad = !['missing-config', 'unavailable'].includes(item.presetPoseLoraStatus);
    return {
      ...cfg, styleList: (cfg.styleList || []).map(row => {
        if (row?.category !== 'pose') return row;
        const match = canLoad && bareLoraName(row.file).toLowerCase() === want;
        return { ...row, on: match, ...(match ? { file: binding.file || row.file, strength: Number(binding.strength), strengthClip: Number(binding.strength), ...(binding.triggerOverride ? { trigger: String(binding.trigger || '') } : {}) } : {}) };
      })
    };
  }
  if (item?.presetPoseLocked || item?.scopedPresetPoseLocked) {
    return {
      ...cfg, styleList: (cfg.styleList || []).map(row =>
        row?.category === 'pose' ? { ...row, on: false } : row)
    };
  }
  // A pose reserved for a different card cannot re-enter through the library.
  if (item?.reservedPresetPoseFiles?.length) {
    cfg = {
      ...cfg, styleList: (cfg.styleList || []).map(row =>
        row?.category === 'pose' && item.reservedPresetPoseFiles.includes(bareLoraName(row.file).toLowerCase())
          ? { ...row, on: false } : row)
    };
  }
  // A null plan explicitly means free action; undefined is a legacy/unplanned card.
  if (item?.poseLora === null) {
    return {
      ...cfg, styleList: (cfg.styleList || []).map(row =>
        row?.category === 'pose' ? { ...row, on: false } : row)
    };
  }
  const bound = item && item.poseLora ? item.poseLora : null;
  if (!bound?.file) {
    return { ...cfg, styleList: (cfg.styleList || []).map(l => isKumiPose(l?.file) || (l?.category === 'pose' && l.strength != null && Number(l.strength) === 0) ? { ...l, on: false } : l) };
  }
  const want = bareLoraName(bound.file).toLowerCase();
  const next = {
    ...cfg,
    styleList: (cfg.styleList || []).map(l => {
      const cat = String(l && l.category || '');
      if (cat !== 'pose') return l;
      const isThis = l && l.file && bareLoraName(l.file).toLowerCase() === want;
      if (!isThis) return { ...l, on: false };
      const current = l.strength == null || l.strength === "" ? NaN : Number(l.strength);
      const snapshot = bound.strength == null ? NaN : Number(bound.strength);
      const strength = Number.isFinite(current) ? current : (Number.isFinite(snapshot) ? snapshot : .75);
      return {
        ...l, on: strength !== 0, strength,
        ...(bound.random === true ? { file: bound.file, trigger: String(bound.trigger || '') } : {})
      };

    }),
  };
  return next;
}

function getLoraState() {
  const stored = loadLoraConfigFromStorage();
  const ws = state.workspace?.loras || {};
  return {
    charLoras: (Array.isArray(ws.charLoras) && ws.charLoras.length) ? ws.charLoras : stored.charLoras,
    styleList: (Array.isArray(ws.styleList) ? ws.styleList : stored.styleList || []).filter(row => !isKumiPose(row?.file)),
    styleLora: { ...STYLE_LORA_DEFAULT },
  };
}

function commitLoraState(next, { saveWs = true } = {}) {
  state.workspace = state.workspace || {};
  state.workspace.loras = {
    charLoras: next.charLoras,
    styleList: next.styleList,
    styleLora: { ...STYLE_LORA_DEFAULT },
  };
  saveLoraConfigToStorage(state.workspace.loras);
  if (saveWs) { ++loraSaveRevision; scheduleWorkspaceSave(); }
  if ($('#modal-lora')?.open) renderLoraPresets();
}

function syncLoraStateFromWorkspaceAndStorage() {
  const ws = state.workspace?.loras || {};
  const stored = loadLoraConfigFromStorage();
  const merged = {
    charLoras: (Array.isArray(ws.charLoras) && ws.charLoras.length) ? ws.charLoras : stored.charLoras,
    styleList: (Array.isArray(ws.styleList) ? ws.styleList : stored.styleList || []).filter(row => !isKumiPose(row?.file)),
    styleLora: { ...STYLE_LORA_DEFAULT },
  };
  const catalogVersion = Number(state.workspace?.animaAddonCatalogVersion) || 0;
  if (catalogVersion < ANIMA_ADDON_CATALOG_VERSION) {
    merged.styleList = mergeAnimaAddonCatalog(merged.styleList, merged.charLoras, catalogVersion);
    state.workspace.animaAddonCatalogVersion = ANIMA_ADDON_CATALOG_VERSION;
  }
  commitLoraState(merged, { saveWs: false });
  const removedLegacyFixedDefaults = Object.keys(ws.styleLora || {}).length > 0;
  if (removedLegacyFixedDefaults && !state.workspace._liteClearedFixedLoras) {
    state.workspace._liteClearedFixedLoras = true;
    ++loraSaveRevision;
    scheduleWorkspaceSave();
  } else if (catalogVersion < ANIMA_ADDON_CATALOG_VERSION) ++loraSaveRevision;
}

const loraUiState = {
  tab: 'chars',
  family: 'anima',
  series: 'ALL',
  editing: new Set(),
};

function rowInLoraSection(row) {
  return (loraRowFamily(row) === 'illustrious' ? 'illustrious' : 'anima') === loraUiState.family;
}

function loraSectionConfig(cfg = getLoraState()) {
  return { ...cfg, charLoras: cfg.charLoras.filter(rowInLoraSection), styleList: cfg.styleList.filter(rowInLoraSection) };
}

function currentLoraWorkflowName() {
  return (state.page === 'single' ? $('#sg-workflow') : $('#seq-workflow'))?.value || '';
}

let loraInventory = [];
let loraOpenVersion = 0;
function renderLoraInventory() {
  const el = $('#lora-family-files');
  if (!el) return;
  el.innerHTML = loraInventory.filter(file => {
    if (selectedCustomLoraFamily()) return true;
    const known = knownLoraFamily(file);
    return !known || (loraUiState.family === 'illustrious' ? known === 'illustrious' : known !== 'illustrious');
  }).map(file => '<option value="' + esc(file) + '"></option>').join('');
}

function findCharMetaForLora(row) {
  const bare = bareLoraName(row?.file).toLowerCase();
  const trigs = String(row?.trigger || '').split(/[;|]/).map(s => norm(s)).filter(Boolean);
  const chars = state.library?.characters || [];
  let hits = bare
    ? chars.filter(c =>
      (c.loraFile && bareLoraName(c.loraFile).toLowerCase() === bare)
      || (Array.isArray(c.outfits) && c.outfits.some(o => o?.loraFile && bareLoraName(o.loraFile).toLowerCase() === bare))
    )
    : [];
  if (!hits.length && trigs.length) {
    hits = chars.filter(c => {
      const cTag = norm(c.tag);
      if (cTag && trigs.includes(cTag)) return true;
      return Array.isArray(c.outfits) && c.outfits.some(o => o?.trigger && trigs.includes(norm(o.trigger)));
    });
  }
  if (row?.strictIdentity && row.label) return { name: row.label, game: row.game || hits[0]?.game || '', searchExtra: [...(row.matchTags || []), ...hits.map(h => h.name)].join(' '), char: hits[0] || null };
  if (!hits.length) return { name: '', game: '', searchExtra: '', char: null };
  const names = [...new Set(hits.map(h => h.name).filter(Boolean))];
  return {
    name: names.join(' / '),
    game: hits[0].game || '自定义',
    searchExtra: hits.map(h => `${h.name || ''} ${h.charZh || ''} ${h.game || ''}`).join(' '),
    char: hits[0],
  };
}

const LORA_CAT_META = {
  style: {
    short: '画风',
    title: '画风 LoRA 列表（画风独立管理 · 勾选即生效）',
    desc: '仅收录改变整体画风、笔触或氛围的模型；默认仅保留你原有的 NFFA 主画风配置，新增画风均默认为关闭，按需勾选。',
    empty: '暂无画风 LoRA，可点「⬇ 从当前工作流导入」或「＋ 加一行」。',
  },
  pose: {
    short: '姿势',
    title: '姿势与体位 LoRA 列表',
    desc: '左侧勾选是直接应用。「可随机」不必直接勾选：平行场景选单人、Idea 和预设都留空且没锁姿势时，可给一张空位抽中。动态滑块不参与。',
    empty: '暂无姿势类 LoRA，可点「＋ 加一行」添加。',
  },
  detail: {
    short: '细节',
    title: '细节与皮肤 LoRA 列表',
    desc: '增强材质纹理、五官发丝或高光皮肤质感，建议适当控制权重避免过度锐化或油腻。',
    empty: '暂无细节类 LoRA，可点「＋ 加一行」添加。',
  },
  concept: {
    short: '局部',
    title: '局部与特化 LoRA 列表',
    desc: '特定部位细节或专用底模权重（标有「仅 Krea-2」的权重在 Anima 工作流下会自动跳过，不会误挂）。',
    empty: '暂无特化类 LoRA，可点「＋ 加一行」添加。',
  },
  material: { short: "材质", title: "身体材质 LoRA", desc: "凝胶身体开启后会带上材质和颜色词，不占用姿势位。", empty: "暂无身体材质 LoRA。" },
};

function loraPresets() {
  return Array.isArray(state.workspace?.loraPresets) ? state.workspace.loraPresets : [];
}

function renderLoraPresets(preferredId = $('#lora-preset-select')?.value) {
  const select = $('#lora-preset-select');
  if (!select) return;
  const presets = loraPresets().filter(p => (p.family || "anima") === loraUiState.family);
  const activeId = activeLoraPresetId(loraSectionConfig(), presets, preferredId);
  select.innerHTML = '<option value="" disabled>当前自定义</option>'
    + presets.map(p => `<option value="${esc(p.id)}">${esc(p.name)} · ${(p.entries || []).length} 个 LoRA</option>`).join('');
  select.value = activeId;
  select.disabled = !presets.length;
  for (const id of ['lora-preset-rename', 'lora-preset-delete']) {
    const button = $('#' + id);
    if (button) button.disabled = !activeId;
  }
}

function renderBurnAreaControls(row, index) {
  const mode = burnAreaMode(row);
  const picked = burnManualAreas(row);
  const labels = picked.map(key => BURN_AREAS[key]).join('、');
  const opts = (values, current) => values.map(([key, label]) => '<option value="' + esc(key) + '"' + (key === current ? ' selected' : '') + '>' + esc(label) + '</option>').join('');
  const modeSelect = '<label class="lora-body-color-field muted small">烧伤部位 <select data-ls-burn-mode="' + index + '" aria-label="烧伤部位模式">' + opts([['auto', '自动'], ['manual', '手选']], mode) + '</select></label>';
  const auto = '<label class="lora-body-color-field muted small">数量 <select data-ls-burn-count="' + index + '" aria-label="随机烧伤部位数量">' + opts(Array.from({ length: BURN_AUTO_MAX }, (_, i) => [String(i + 1), '随机 ' + (i + 1) + ' 个']), String(burnAutoCount(row))) + '</select></label>';
  const choices = Object.entries(BURN_AREAS).map(([key, label]) => '<label><input type="checkbox" data-ls-burn-pick="' + index + '" value="' + esc(key) + '"' + (picked.includes(key) ? ' checked' : '') + '>' + esc(label) + '</label>').join('');
  const extra = '<details class="lora-burn-picker" data-burn-details="' + index + '"><summary>' + esc(labels || '可多选，未选时随机') + '</summary><div class="lora-burn-choices">' + choices + '</div></details>';
  return '<div class="lora-burn-settings">' + modeSelect + (mode === 'auto' ? auto : extra) + '</div>';
}
function customLoraFamilies() {
  const list=state.workspace?.customLoraFamilies;
  return Array.isArray(list)?list.filter(f=>f&&typeof f.id==="string"&&typeof f.name==="string"&&Array.isArray(f.rows)):[];
}
function selectedCustomLoraFamily() { return customLoraFamilies().find(f=>f.id===loraUiState.family); }
function renderCustomLoraFamily() {
  const current=selectedCustomLoraFamily();
  $("#modal-lora")?.classList.toggle("custom-family-active",Boolean(current));
  $("#custom-lora-tabs").innerHTML=customLoraFamilies().map(f=>`<button type="button" class="lora-tab" data-custom-lora-family="${esc(f.id)}" aria-pressed="${f.id===current?.id}">${esc(f.name)}</button>`).join("");
  $("#custom-lora-panel").hidden=!current;
  if(!current)return false;
  $$("[data-lora-family]").forEach(b=>b.setAttribute("aria-pressed","false"));
  $("#lora-family-hint").textContent="自定义分类只用于保存 LoRA，不会自动挂载到工作流。";
  $("#custom-lora-heading").textContent=current.name+" · LoRA";
  const field=(k,name,row)=>`<label><span>${name}</span><input ${k==="strength"?'type="number" min="-2" max="2" step="0.05"':'type="text"'} ${k==="file"?'list="lora-family-files"':''} data-custom-lora-field="${k}" value="${esc(String(row[k]??(k==="strength"?0.7:"")))}"></label>`;
  $("#custom-lora-rows").innerHTML=current.rows.map((row,i)=>`<div class="custom-lora-row" data-custom-lora-row="${i}">${field("file","LoRA 文件名",row)}${field("trigger","触发词",row)}${field("strength","强度",row)}${field("label","备注",row)}<button type="button" class="mini" data-custom-lora-row-remove aria-label="移除这一条 LoRA">×</button></div>`).join("")||'<p class="muted small">还没有 LoRA，点「加一行」添加。</p>';
  return true;
}
function wireCustomLoraFamilies() {
  $("#custom-lora-add")?.addEventListener("click", async()=>{
    const name=(await uiPrompt({title:"新建 LoRA 分类",message:"给这页起一个名字，比如其他底模或用途。",okText:"新建分类"}))?.trim();
    if(!name)return;
    if(name.length>36)return toast("分类名称最多 36 个字。",true);
    const list=customLoraFamilies();
    if(["anima","光辉","illustrious","光辉 / illustrious",...list.map(f=>f.name)].some(v=>norm(v)===norm(name)))return toast("已有同名分类。",true);
    const row={id:"custom_"+crypto.randomUUID(),name,rows:[]};
    state.workspace.customLoraFamilies=[...list,row];
    ++loraOpenVersion;loraUiState.family=row.id;
    renderLoraModal();scheduleWorkspaceSave();
  });
  $("#custom-lora-tabs")?.addEventListener("click",e=>{
    const id=e.target.closest("[data-custom-lora-family]")?.dataset.customLoraFamily;
    if(!id||!customLoraFamilies().some(f=>f.id===id))return;
    ++loraOpenVersion;loraUiState.family=id;
    renderLoraModal();
  });
  $("#custom-lora-row-add")?.addEventListener("click",()=>{
    const f=selectedCustomLoraFamily();if(!f)return;
    f.rows.push({file:"",trigger:"",strength:0.7,label:""});
    renderLoraModal();$("#custom-lora-rows [data-custom-lora-row]:last-child input")?.focus();
    scheduleWorkspaceSave();
  });
  const rows=$("#custom-lora-rows");
  rows?.addEventListener("input",e=>{
    const t=e.target,k=t.dataset.customLoraField,f=selectedCustomLoraFamily();
    const row=f?.rows[Number(t.closest("[data-custom-lora-row]")?.dataset.customLoraRow)];
    if(!row||!["file","trigger","strength","label"].includes(k))return;
    if(k==="strength"){if(!t.value||!t.checkValidity())return;row.strength=Number(t.value);}
    else row[k]=t.value;
    scheduleWorkspaceSave();
  });
  rows?.addEventListener("click",e=>{
    if(!e.target.closest("[data-custom-lora-row-remove]"))return;
    const f=selectedCustomLoraFamily(), i=Number(e.target.closest("[data-custom-lora-row]")?.dataset.customLoraRow);
    if(!f?.rows[i])return;
    f.rows.splice(i,1);renderLoraModal();scheduleWorkspaceSave();
  });
}
function liteLoraGroups(){const g=state.workspace?.loraDisplayGroups;return Array.isArray(g)?g.filter(x=>x&&typeof x.id==="string"&&typeof x.name==="string"):[];}
function liteLoraDisplayGroup(row){return liteLoraGroups().some(g=>g.id===row?.displayGroup)?row.displayGroup:"style";}
function setLiteLoraDisplayGroup(row,key){if(!row)return;if(key!=="style"&&!liteLoraGroups().some(g=>g.id===key))return;if(key==="style")delete row.displayGroup;else row.displayGroup=key;}
function redrawLiteLoraGroups(cfg){
  const groups=liteLoraGroups();
  $("#lora-display-tabs").innerHTML=groups.map(g=>`<button type="button" class="lora-tab" data-lora-tab="${esc(g.id)}" aria-pressed="${g.id===loraUiState.tab}">${esc(g.name)} <span class="num">${cfg.styleList.filter(r=>rowInLoraSection(r)&&liteLoraDisplayGroup(r)===g.id).length}</span></button>`).join("");
}
function wireLiteLoraGroups(){
  $("#lora-display-add")?.addEventListener("click",async()=>{
    const text=(await uiPrompt({title:"新建 LoRA 分类",message:"给分类起一个名字。分类只影响列表，不改变 LoRA 的出图用途。",okText:"新建分类"}))?.trim();
    if(!text)return;
    if(text.length>36)return toast("分类名称最多 36 个字。",true);
    const groups=liteLoraGroups();
    if(["角色","角色 LoRA","画风","画风 LoRA",...groups.map(g=>g.name)].some(n=>norm(n)===norm(text)))return toast("已有同名分类。",true);
    const group={id:"group_"+crypto.randomUUID(),name:text};
    state.workspace.loraDisplayGroups=[...groups,group];
    loraUiState.tab=group.id;renderLoraModal();scheduleWorkspaceSave();
  });
}
function renderLoraModal() {
  if (renderCustomLoraFamily()) { renderLoraInventory(); return; }
  const cfg = getLoraState();
  renderLoraPresets();
  renderLoraInventory();
  $$('[data-lora-family]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.loraFamily === loraUiState.family)));
  const light = loraUiState.family === 'illustrious';
  $('#lora-family-hint').textContent = light ? '只为光辉系工作流加载。加一行后可挑选已放入 ComfyUI 的 LoRA。' : '原有 Anima 配置保留，Krea-2 专属项仍按原规则加载。';
  $('#lora-scan-dir').hidden = light;
  $('#lora-sync-chars').hidden = light;
  $('#lora-char-reset').hidden = light;
  $('#lora-style-reset').hidden = light;
  redrawLiteLoraGroups(cfg);
  const charCntEl = $("#lora-tab-char-cnt");
  const styleCntEl = $("#lora-tab-style-cnt");
  if (charCntEl) charCntEl.textContent = String(cfg.charLoras.filter(rowInLoraSection).length);
  if (styleCntEl) styleCntEl.textContent = String(cfg.styleList.filter(row=>rowInLoraSection(row)&&liteLoraDisplayGroup(row)==="style").length);

  const isCharTab = loraUiState.tab === 'chars';
  const group = liteLoraGroups().find(g=>g.id===loraUiState.tab);
  const activeCat = group?.id || 'style';
  $$('[data-lora-tab]').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.dataset.loraTab === loraUiState.tab));
  });
  const pChars = $('#lora-panel-chars');
  const pStyle = $('#lora-panel-style');
  if (pChars) pChars.hidden = !isCharTab;
  if (pStyle) pStyle.hidden = isCharTab;
  const catMeta = group ? {title:group.name+' · LoRA',desc:'分类只整理列表，不改变 LoRA 原本的用途。',empty:'这里还没有 LoRA。'} : LORA_CAT_META.style;
  if ($('#lora-cat-heading')) $('#lora-cat-heading').textContent = catMeta.title;
  if ($('#lora-cat-desc')) $('#lora-cat-desc').textContent = catMeta.desc;

  const decorated = cfg.charLoras.map((c, idx) => ({
    c,
    idx,
    meta: findCharMetaForLora(c),
  })).filter(({ c }) => rowInLoraSection(c));

  const seriesCounts = new Map();
  let onCount = 0;
  for (const d of decorated) {
    if (d.c.on !== false) onCount++;
    const g = d.meta.game || '未归类';
    seriesCounts.set(g, (seriesCounts.get(g) || 0) + 1);
  }
  const pillsBox = $('#lora-char-series');
  if (pillsBox) {
    const pills = [
      { val: 'ALL', label: `全部 ${decorated.length}` },
      { val: 'ON', label: `已启用 ${onCount}` },
      ...[...seriesCounts.entries()].sort((a, b) => b[1] - a[1]).map(([g, n]) => ({ val: g, label: `${g} ${n}` })),
    ];
    if (loraUiState.series !== 'ALL' && loraUiState.series !== 'ON' && !seriesCounts.has(loraUiState.series)) {
      loraUiState.series = 'ALL';
    }
    pillsBox.innerHTML = pills.map(p =>
      `<button type="button" class="series-pill" data-lora-series="${esc(p.val)}" aria-pressed="${String(loraUiState.series === p.val)}">${esc(p.label)}</button>`
    ).join('');
  }

  const q = norm($('#lora-char-search')?.value || '');
  const visible = decorated.filter(({ c, meta }) => {
    if (loraUiState.series === 'ON' && c.on === false) return false;
    const g = meta.game || '未归类';
    if (loraUiState.series !== 'ALL' && loraUiState.series !== 'ON' && g !== loraUiState.series) return false;
    if (q) {
      const hay = `${meta.name} ${meta.game} ${meta.searchExtra || ''} ${c.file} ${c.trigger}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const charBox = $('#lora-char-rows');
  if (charBox) {
    charBox.innerHTML = visible.length
      ? visible.map(({ c, idx, meta }) => {
        const isEditing = loraUiState.editing.has(idx) || !String(c.file || '').trim();
        const trigs = String(c.trigger || '').split(/[;|]/).map(s => s.trim()).filter(Boolean);
        const trigHtml = trigs.length
          ? trigs.map(t => `<span class="lora-trig-pill">${esc(t)}</span>`).join('')
          : '<span class="muted small">未设置触发词（点右侧 ✎ 填写）</span>';
        const titleName = meta.name || bareLoraName(c.file) || '未命名角色 LoRA';
        const clipVal = Number(c.strengthClip ?? 1);
        const clipHint = Math.abs(clipVal - 1) > 0.01 ? `<span class="muted small">CLIP ${clipVal}</span>` : '';
        return `
          <div class="lora-char-item${c.on === false ? ' is-off' : ''}${isEditing ? ' is-editing' : ''}" data-lc-item="${idx}">
            <div class="lora-char-top">
              <input type="checkbox" data-lc-on="${idx}" ${c.on !== false ? 'checked' : ''} title="启用/停用此角色 LoRA">
              <div class="lora-char-title">
                <span class="lora-char-name">${esc(titleName)}</span>
                ${meta.game ? `<span class="badge">${esc(meta.game)}</span>` : ''}
                ${clipHint}
              </div>
              <div class="lora-char-right">
                <label class="lora-num-pill" title="Model 强度">
                  <span>强度</span>
                  <input type="number" step="0.05" min="0" max="1.5" data-lc-sm="${idx}" value="${esc(String(c.strength ?? 0.7))}">
                </label>
                <button type="button" class="mini" data-lc-edit="${idx}" title="展开编辑文件名 / 触发词 / CLIP">${isEditing ? '收起' : '✎'}</button>
                <button type="button" class="mini danger-outline" data-lc-del="${idx}" title="删除">✕</button>
              </div>
            </div>
            <div class="lora-char-main">
              <div class="lora-trig-pills">
                ${c.file ? `<span class="lora-mono">${esc(c.file)}</span>` : ''}
                ${trigHtml}
              </div>
            </div>
            ${isEditing ? `
            <div class="lora-char-edit-box">
              <label class="lora-edit-field">
                <span>LoRA 文件名（可不带 .safetensors）</span>
                <input type="text" list="lora-family-files" data-lc-file="${idx}" value="${esc(c.file || '')}" placeholder="如 zh_ehm_v3">
              </label>
              <label class="lora-edit-field">
                <span>触发词（多形态用 ; 分隔）</span>
                <input type="text" data-lc-trig="${idx}" value="${esc(c.trigger || '')}" placeholder="触发词，如 chr_ehm">
              </label>
              <label class="lora-edit-field">
                <span>CLIP 强度</span>
                <input type="number" step="0.05" min="0" max="1.5" data-lc-sc="${idx}" value="${esc(String(c.strengthClip ?? 1))}">
              </label>
              <span class="muted small">改完自动保存</span>
              <button type="button" class="mini" data-lc-edit="${idx}">完成</button>
            </div>` : ''}
          </div>`;
      }).join('')
      : '<div class="muted small">没有匹配的角色 LoRA，可清空搜索或切换上方分类胶囊。</div>';
  }

  const styleBox = $('#lora-style-rows');
  if (styleBox) {
    const defLabelByBare = new Map(STYLE_LIST_DEFAULT.map(d => [bareLoraName(d.file).toLowerCase(), d.label || '']));
    const visibleRows = cfg.styleList
      .map((c, i) => ({ c, i, cat: inferStyleCategory(c) }))
      .filter(row => liteLoraDisplayGroup(row.c) === activeCat && rowInLoraSection(row.c));
    styleBox.innerHTML = visibleRows.length
      ? visibleRows.map(({ c, i, cat }) => {
        const note = c.label ?? defLabelByBare.get(bareLoraName(c.file).toLowerCase()) ?? '';
        const displayGroup = liteLoraDisplayGroup(c);
        const catOpts = [{id:"style",name:"画风 LoRA"},...liteLoraGroups()].map(g =>
          `<option value="${esc(g.id)}"${displayGroup === g.id ? " selected" : ""}>${esc(g.name)}</option>`
        ).join("");
        return `
          <div class="lora-row style">
            <input type="checkbox" data-ls-on="${i}" ${c.on !== false ? 'checked' : ''} title="启用">
            <div class="lora-style-file-cell">
              <input type="text" list="lora-family-files" data-ls-file="${i}" value="${esc(c.file || '')}" placeholder="如 cinematicSoftAnime_v1" title="${esc(note || c.file || '')}">
              <label class="lora-style-note-edit" title="点击编辑说明，自动保存"><input type="text" class="lora-style-note-input muted" data-ls-label="${i}" value="${esc(note)}" placeholder="添加说明…" aria-label="LoRA 说明（${esc(bareLoraName(c.file) || '未命名')}）"><span aria-hidden="true">✎</span></label>
              ${isGellyBody(c.file) ? `<label class="lora-body-color-field muted small">身体颜色 <select data-ls-body-color="${i}" aria-label="凝胶身体颜色"><option value="auto"${!Object.hasOwn(GELLY_COLORS, c.bodyColor) ? ' selected' : ''}>自动（按 Idea / 随机）</option>${Object.entries(GELLY_COLORS).map(([en, zh]) => `<option value="${en}"${c.bodyColor === en ? ' selected' : ''}>${zh}色</option>`).join('')}</select></label>` : ''}
              ${isBurnSkin(c.file) ? renderBurnAreaControls(c, i) : ''}
              ${cat === 'pose' && randomPoseProfile(c.file) ? `<label class="lora-body-color-field muted small" title="仅在匹配分级和阵容的平行场景抽取，不影响手选"><input type="checkbox" data-ls-pose-random="${i}"${c.randomPose === true ? ' checked' : ''}> 可随机 · ${({ pg13: 'PG-13', r18: 'R18', r18p: 'R18+', 'pg13+r18': 'PG-13／R18' })[randomPoseRating(c.file)]} · ${randomPoseProfile(c.file) === 'both' ? '单／双人' : randomPoseProfile(c.file) === 'single' ? '单人' : '男女双人'}</label>` : ''}
            </div>
            <input type="text" data-ls-trig="${i}" value="${esc(c.trigger || '')}" placeholder="触发词（留空不写正面词）">
            <select data-ls-cat="${i}" title="调整所属分类">${catOpts}</select>
            <input type="number" step="0.05" min="-2" max="2" data-ls-str="${i}" value="${esc(String(c.strength ?? 0.30))}">
            <button type="button" class="mini del" data-ls-del="${i}" title="删除">✕</button>
          </div>
        `;
      }).join('')
      : `<div class="muted small">${esc(catMeta.empty)}</div>`;
  }
}

async function openLoraModal() {
  const version = ++loraOpenVersion;
  const revision = loraSaveRevision;
  if (revision === loraSavedRevision) {
    try {
      const latest = (await api('/api/workspace')).loras;
      if (version === loraOpenVersion && revision === loraSaveRevision &&
        Array.isArray(latest?.charLoras) && Array.isArray(latest?.styleList) && latest.styleLora) {
        commitLoraState(latest, { saveWs: false });
      }
    } catch { /* Keep the current local panel if the server is offline. */ }
  }
  if (version !== loraOpenVersion) return;
  loraUiState.family = knownLoraFamily(currentLoraWorkflowName()) === 'illustrious' ? 'illustrious' : 'anima';
  loraUiState.series = 'ALL';
  loraUiState.editing.clear();
  renderLoraModal();
  $('#modal-lora').showModal();
  void loadComfyGraph(currentLoraWorkflowName()).then(graph => {
    if (version !== loraOpenVersion || !$('#modal-lora').open) return;
    loraUiState.family = workflowLoraFamily(graph, currentLoraWorkflowName()) === 'illustrious' ? 'illustrious' : 'anima';
    renderLoraModal();
  }).catch(() => { });
  void api('/api/loras').then(data => {
    if (version !== loraOpenVersion) return;
    loraInventory = data.loadableLoras || data.loras || [];
    renderLoraInventory();
  }).catch(() => { });
}

function wireLoraEvents() {
  wireCustomLoraFamilies();
  wireLiteLoraGroups();
  $('#sg-lora-btn')?.addEventListener('click', openLoraModal);
  $('#seq-lora-btn')?.addEventListener('click', openLoraModal);
  $('#lora-preset-save')?.addEventListener('click', async () => {
    const name = (await uiPrompt({
      title: '保存 LoRA 配置预设',
      message: '给当前非角色 LoRA 组合起个名字：',
      defaultValue: '我的画风配置',
      okText: '保存预设',
    }))?.trim();
    if (!name) return;
    if (loraPresets().some(p => norm(p.name) === norm(name))) return toast('已有同名 LoRA 预设，请换个名字', true);
    const preset = {
      id: 'lp_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
      name,
      family: loraUiState.family,
      ...captureLoraPreset(loraSectionConfig()),
    };
    state.workspace.loraPresets = [...loraPresets(), preset];
    scheduleWorkspaceSave();
    renderLoraPresets(preset.id);
    toast(`已保存「${name}」：${preset.entries.length} 个非角色 LoRA`);
  });
  $('#lora-preset-select')?.addEventListener('change', e => {
    const preset = loraPresets().find(p => p.id === e.currentTarget.value);
    if (!preset) return;
    const cfg = getLoraState();
    const scoped = applyLoraPreset(loraSectionConfig(cfg), preset);
    commitLoraState({ ...cfg, styleList: [...cfg.styleList.filter(row => !rowInLoraSection(row)), ...scoped.styleList], styleLora: loraUiState.family === "anima" ? scoped.styleLora : cfg.styleLora });
    renderLoraModal();
    toast(`已应用 LoRA 预设「${preset.name}」`);
  });
  $('#lora-preset-rename')?.addEventListener('click', async () => {
    const preset = loraPresets().find(p => p.id === $('#lora-preset-select')?.value);
    if (!preset) return;
    const name = (await uiPrompt({ title: '重命名 LoRA 预设', message: '新名字：', defaultValue: preset.name, okText: '保存名字' }))?.trim();
    if (!name || name === preset.name) return;
    if (loraPresets().some(p => p.id !== preset.id && norm(p.name) === norm(name))) return toast('已有同名 LoRA 预设，请换个名字', true);
    preset.name = name;
    scheduleWorkspaceSave();
    renderLoraPresets(preset.id);
    toast(`已改名为「${name}」`);
  });
  $('#lora-preset-delete')?.addEventListener('click', async () => {
    const preset = loraPresets().find(p => p.id === $('#lora-preset-select')?.value);
    if (!preset) return;
    const ok = await uiConfirm({ title: '删除 LoRA 预设', message: `确认删除「${preset.name}」？`, sub: '当前已应用的 LoRA 设置不会改变。', okText: '删除预设', danger: true });
    if (!ok) return;
    state.workspace.loraPresets = loraPresets().filter(p => p.id !== preset.id);
    scheduleWorkspaceSave();
    renderLoraPresets();
    toast(`已删除预设「${preset.name}」`);
  });
  $('#modal-lora')?.addEventListener('click', e => {
    if (!e.detail) return;
    const dlg = $('#modal-lora');
    const r = dlg.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      dlg.close();
    }
  });

  $$('[data-lora-family]').forEach(btn => btn.addEventListener('click', () => {
    ++loraOpenVersion;
    loraUiState.family = btn.dataset.loraFamily;
    loraUiState.series = 'ALL';
    loraUiState.editing.clear();
    $('#lora-char-search').value = '';
    renderLoraModal();
    if (!loraInventory.length) void api('/api/loras').then(data => {
      loraInventory = data.loadableLoras || data.loras || [];
      renderLoraInventory();
    }).catch(() => { });
  }));
  $("#lora-display-group-bar")?.addEventListener("click", e => {
    const tab=e.target.closest("[data-lora-tab]")?.dataset.loraTab;
    if (!tab || !["chars","style",...liteLoraGroups().map(g=>g.id)].includes(tab)) return;
    loraUiState.tab=tab;renderLoraModal();
  });
  $('#lora-char-search')?.addEventListener('input', renderLoraModal);
  $('#lora-char-series')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-lora-series]');
    if (!btn) return;
    loraUiState.series = btn.dataset.loraSeries;
    renderLoraModal();
  });

  const charBox = $('#lora-char-rows');
  charBox?.addEventListener('input', e => {
    const t = e.target;
    const cfg = getLoraState();
    if (t.dataset.lcFile !== undefined) cfg.charLoras[+t.dataset.lcFile].file = t.value.trim();
    else if (t.dataset.lcTrig !== undefined) cfg.charLoras[+t.dataset.lcTrig].trigger = t.value.trim();
    else if (t.dataset.lcSm !== undefined) cfg.charLoras[+t.dataset.lcSm].strength = Math.max(0, Math.min(1.5, Number(t.value) || 0));
    else if (t.dataset.lcSc !== undefined) cfg.charLoras[+t.dataset.lcSc].strengthClip = Math.max(0, Math.min(1.5, Number(t.value) || 0));
    else return;
    commitLoraState(cfg);
  });
  charBox?.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.lcOn !== undefined) {
      const cfg = getLoraState();
      cfg.charLoras[+t.dataset.lcOn].on = t.checked;
      commitLoraState(cfg);
      renderLoraModal();
    }
  });
  charBox?.addEventListener('click', e => {
    const editBtn = e.target.closest('[data-lc-edit]');
    if (editBtn) {
      const idx = +editBtn.dataset.lcEdit;
      if (loraUiState.editing.has(idx)) loraUiState.editing.delete(idx);
      else loraUiState.editing.add(idx);
      renderLoraModal();
      return;
    }
    const del = e.target.closest('[data-lc-del]');
    if (!del) return;
    const idx = +del.dataset.lcDel;
    const cfg = getLoraState();
    cfg.charLoras.splice(idx, 1);
    loraUiState.editing.clear();
    commitLoraState(cfg);
    renderLoraModal();
  });

  $('#lora-char-add')?.addEventListener('click', () => {
    const cfg = getLoraState();
    const newIdx = cfg.charLoras.length;
    cfg.charLoras.push({ file: '', trigger: '', strength: 0.7, strengthClip: 1, on: true, family: loraUiState.family });
    loraUiState.tab = 'chars';
    loraUiState.series = 'ALL';
    if ($('#lora-char-search')) $('#lora-char-search').value = '';
    loraUiState.editing.add(newIdx);
    commitLoraState(cfg);
    renderLoraModal();
  });
  $('#lora-char-bulk-apply')?.addEventListener('click', async () => {
    const input = $('#lora-char-bulk-strength');
    const value = Number(input?.value);
    if (!input || !input.value.trim() || !input.checkValidity() || !Number.isFinite(value) || value < 0 || value > 1.5) {
      toast('请输入 0 到 1.5 的强度（每档 0.05）', true);
      input?.focus();
      return;
    }
    const cfg = getLoraState();
    const target = row => rowInLoraSection(row) && String(row.file || '').trim() && Number(row.strength ?? 0.7) !== value;
    const count = cfg.charLoras.filter(target).length;
    const family = loraUiState.family === 'illustrious' ? '光辉' : 'Anima';
    if (!count) { toast(`${family}分区没有需要调整的角色 LoRA`); return; }
    const ok = await uiConfirm({
      title: '批量调整强度',
      message: `将 ${family} 分区的 ${count} 个角色 LoRA 强度改为 ${value}？`,
      sub: '范围是整个分区，不受搜索或系列筛选限制；CLIP 强度和勾选状态会保留。',
      okText: '确认修改',
    });
    if (!ok) return;
    const latest = getLoraState();
    commitLoraState({ ...latest, charLoras: latest.charLoras.map(row => target(row) ? { ...row, strength: value } : row) });
    renderLoraModal();
    toast(`已将${family}分区 ${count} 个角色 LoRA 的强度改为 ${value}`);
  });
  $('#lora-char-reset')?.addEventListener('click', () => {
    const cfg = getLoraState();
    cfg.charLoras = [...cfg.charLoras.filter(row => !rowInLoraSection(row)), ...structuredClone(CHAR_LORAS_DEFAULT)];
    loraUiState.editing.clear();
    commitLoraState(cfg);
    renderLoraModal();
    toast(`已恢复默认 ${cfg.charLoras.length} 条角色 LoRA 配置`);
  });
  $('#lora-scan-dir')?.addEventListener('click', async () => {
    const btn = $('#lora-scan-dir');
    const prev = btn.textContent;
    btn.disabled = true;
    btn.textContent = '扫描中…';
    try {
      const res = await api('/api/loras/inspect');
      if (!res.ok) throw new Error(res.error || '读取 loras 目录失败');
      const roleItems = (res.items || [])
        .filter(it => it?.bare && knownLoraFamily(it.file) !== "illustrious" && !/(style|reference|hyper|snapref|krea|nova|illust|nffa|detailer|tweaker|cinematic|anime_real|noir|turbo|epoch|lora_cont)/i.test(it.bare));
      const byBase = new Map();
      for (const it of roleItems) {
        const m = /^(.*?)_v(\d+)$/i.exec(it.bare);
        if (!m) { byBase.set(it.bare.toLowerCase(), { item: it, ver: 0 }); continue; }
        const key = m[1].toLowerCase();
        const ver = Number(m[2]);
        if (!byBase.has(key) || byBase.get(key).ver < ver) byBase.set(key, { item: it, ver });
      }
      const winners = [...byBase.values()].map(x => x.item);
      const cfg = getLoraState();
      let added = 0;
      let filledTrig = 0;
      for (const it of winners) {
        const existing = cfg.charLoras.find(c => bareLoraName(c.file).toLowerCase() === it.bare.toLowerCase());
        if (existing) {
          if (!existing.trigger && it.inferredTrigger) {
            existing.trigger = it.inferredTrigger;
            filledTrig++;
          }
          continue;
        }
        cfg.charLoras.push({
          file: it.bare,
          trigger: it.inferredTrigger || '',
          strength: 0.7,
          strengthClip: 1,
          on: true,
        });
        added++;
      }
      commitLoraState(cfg);
      renderLoraModal();
      const extra = filledTrig ? `，补全触发词 ${filledTrig} 条` : '';
      toast(`扫描到 ${winners.length} 个角色 LoRA，新增 ${added} 行${extra}`);
    } catch (err) {
      toast('扫描失败：' + err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = prev;
    }
  });
  $('#lora-sync-chars')?.addEventListener('click', async () => {
    const btn = $('#lora-sync-chars');
    const prev = btn.textContent;
    btn.disabled = true;
    btn.textContent = '同步中…';
    try {
      const cfg = getLoraState();
      const existing = state.library.characters || [];
      let added = 0;
      let lastLib = null;
      for (const row of cfg.charLoras || []) {
        if (!row || row.on === false || !row.file || !row.trigger) continue;
        const trig = String(row.trigger).trim();
        const bare = bareLoraName(row.file);
        const dup = existing.some(c =>
          norm(c.tag) === norm(trig)
          || (c.loraFile && bareLoraName(c.loraFile).toLowerCase() === bare.toLowerCase())
          || (Array.isArray(c.outfits) && c.outfits.some(o => o?.loraFile && bareLoraName(o.loraFile).toLowerCase() === bare.toLowerCase()))
        );
        if (dup) continue;
        const res = await api('/api/library/character', {
          method: 'POST',
          body: JSON.stringify({
            name: trig,
            game: '自训 LoRA',
            tag: trig,
            charZh: `${trig}（自训 LoRA）`,
            loraFile: bare,
            auto: '',
          }),
        });
        lastLib = res.library;
        added++;
      }
      if (lastLib) {
        state.library = lastLib;
        buildIndexes();
        if (state.page === 'assets' && state.assetsSub === 'chars') renderAssetsChars();
        if ($('#modal-picker').open) renderPickerList();
      }
      toast(added ? `已同步 ${added} 个角色 LoRA 到角色库「自训 LoRA」` : '全部已启用且有触发词的角色 LoRA 均已在角色库中');
    } catch (err) {
      toast('同步失败：' + err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = prev;
    }
  });

  const styleBox = $('#lora-style-rows');
  styleBox?.addEventListener('input', e => {
    const t = e.target;
    const cfg = getLoraState();
    if (t.dataset.lsFile !== undefined) cfg.styleList[+t.dataset.lsFile].file = t.value.trim();
    else if (t.dataset.lsLabel !== undefined) {
      const row = cfg.styleList[+t.dataset.lsLabel];
      if (!row || row.label === t.value.trim()) return;
      row.label = t.value.trim();
      const fileInput = t.closest('.lora-style-file-cell')?.querySelector('[data-ls-file]');
      if (fileInput) fileInput.title = row.label || row.file || '';
    }
    else if (t.dataset.lsTrig !== undefined) cfg.styleList[+t.dataset.lsTrig].trigger = t.value.trim();
    else if (t.dataset.lsStr !== undefined) cfg.styleList[+t.dataset.lsStr].strength = Math.max(-2, Math.min(2, Number(t.value) || 0));
    else return;
    commitLoraState(cfg);
  });
  styleBox?.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.lsBurnMode !== undefined || t.dataset.lsBurnCount !== undefined || t.dataset.lsBurnPick !== undefined) {
      const cfg = getLoraState();
      const i = Number(t.dataset.lsBurnMode ?? t.dataset.lsBurnCount ?? t.dataset.lsBurnPick);
      const row = cfg.styleList[i];
      if (!isBurnSkin(row?.file)) return;
      const editing = t.dataset.lsBurnPick !== undefined;
      if (t.dataset.lsBurnMode !== undefined) row.burnMode = t.value === 'manual' ? 'manual' : 'auto';
      else if (t.dataset.lsBurnCount !== undefined) row.burnAutoCount = burnAutoCount({ burnAutoCount: t.value });
      else if (Object.hasOwn(BURN_AREAS, t.value)) {
        const selected = burnManualAreas(row);
        row.burnAreas = t.checked ? [...new Set([...selected, t.value])] : selected.filter(k => k !== t.value);
      }
      commitLoraState(cfg);
      if (editing) {
        const summary = t.closest('details')?.querySelector('summary');
        if (summary) summary.textContent = burnManualAreas(row).map(k => BURN_AREAS[k]).join('、') || '可多选，未选时随机';
      } else renderLoraModal();
    } else if (t.dataset.lsPoseRandom !== undefined) {
      const cfg = getLoraState();
      const row = cfg.styleList[+t.dataset.lsPoseRandom];
      if (row?.category !== 'pose' || !randomPoseProfile(row.file)) return;
      row.randomPose = t.checked;
      commitLoraState(cfg);
    } else if (t.dataset.lsBodyColor !== undefined) {
      const cfg = getLoraState();
      const row = cfg.styleList[+t.dataset.lsBodyColor];
      if (!isGellyBody(row?.file)) return;
      row.bodyColor = Object.hasOwn(GELLY_COLORS, t.value) ? t.value : 'auto';
      commitLoraState(cfg);
      if (state.page === 'story' || state.page === 'para') renderSeqCards();
    } else if (t.dataset.lsOn !== undefined) {
      const cfg = getLoraState();
      const row = cfg.styleList[+t.dataset.lsOn];
      if (!row) return;
      row.on = t.checked;
      commitLoraState(cfg);
      if (isGellyBody(row.file) && (state.page === 'story' || state.page === 'para')) renderSeqCards();
    } else if (t.dataset.lsCat !== undefined) {
      const cfg = getLoraState();
      setLiteLoraDisplayGroup(cfg.styleList[+t.dataset.lsCat], t.value);
      commitLoraState(cfg);
      renderLoraModal();
    }
  });
  styleBox?.addEventListener('click', e => {
    const del = e.target.closest('[data-ls-del]');
    if (!del) return;
    const cfg = getLoraState();
    cfg.styleList.splice(+del.dataset.lsDel, 1);
    commitLoraState(cfg);
    renderLoraModal();
  });

  $('#lora-style-add')?.addEventListener('click', () => {
    const cfg = getLoraState();
    const row={ file:'',trigger:'',strength:0.5,on:true,category:'style',family:loraUiState.family };
    setLiteLoraDisplayGroup(row,loraUiState.tab);
    cfg.styleList.push(row);
    commitLoraState(cfg);
    renderLoraModal();
  });
  $('#lora-style-reset')?.addEventListener('click', () => {
    const cfg = getLoraState();
    const group=liteLoraGroups().some(g=>g.id===loraUiState.tab)?loraUiState.tab:"style";
    cfg.styleList = cfg.styleList.filter(row => !rowInLoraSection(row) || liteLoraDisplayGroup(row)!==group);
    cfg.styleLora = JSON.parse(JSON.stringify(STYLE_LORA_DEFAULT));
    commitLoraState(cfg);
    renderLoraModal();
    toast('已恢复默认画风 LoRA 配置');
  });
  $('#lora-style-import')?.addEventListener('click', async () => {
    const wfName = state.page === 'single' ? $('#sg-workflow')?.value : $('#seq-workflow')?.value;
    try {
      const wfObj = await readWorkflowRawOrApi(wfName);
      const expected = workflowLoraFamily(await loadComfyGraph(wfName), wfName);
      const family = expected === 'illustrious' ? 'illustrious' : 'anima';
      if (family !== loraUiState.family) return toast('当前工作流不属于这个分区，请先切换分区或工作流', true);
      const found = extractLorasFromWorkflow(wfObj).filter(f => !knownLoraFamily(f.path) || knownLoraFamily(f.path) === expected);
      if (!found.length) return toast('当前工作流未发现 LoRA 节点', true);
      const cfg = getLoraState();
      let added = 0;
      let skipped = 0;
      for (const f of found) {
        if (isCharLoraFile(f.file, cfg.charLoras) || /snapref|krea2_style_reference/i.test(f.file)) {
          skipped++;
          continue;
        }
        const dup = cfg.styleList.find(c => bareLoraName(c.file).toLowerCase() === f.file.toLowerCase());
        if (dup) {
          if (f.strength > 0) dup.strength = f.strength;
          continue;
        }
        cfg.styleList.push({
          file: family === 'illustrious' ? f.path : f.file,
          family,
          trigger: '',
          strength: f.strength,
          on: f.on !== false,
          category: inferStyleCategory({ file: f.file }),
        });
        added++;
      }
      commitLoraState(cfg);
      renderLoraModal();
      toast(`导入画风 LoRA +${added} 条（已自动跳过 ${skipped} 条角色/参考 LoRA）`);
    } catch (err) {
      toast('读取工作流失败：' + err.message, true);
    }
  });
}

function comparePromptSources(mode) {
  if (mode === 'sg') {
    const s = state.workspace.single;
    const preview = singlePreviewTexts();
    const positive = preview.pos.text.trim();
    return positive ? [{ label: '当前单图', positive, negative: preview.neg.text.trim(), seed: String(s.seed || ''), orient: s.orient, frame: s.renderFrame }] : [];
  }
  const b = sequenceResultBucket();
  return (b.items || []).flatMap((item, idx) => {
    if (!item || item.dialogueBlank) return [];
    const expression = applySequenceExpression(sequenceDraftFramedPrompt(item, b, idx), item, b);
    const camera = cameraPromptOptions(item, expression, b);
    const positive = sequenceCameraPrompt(expression.text, camera);
    return positive.trim() ? [{ label: '第 ' + (idx + 1) + ' 张' + (item.title ? ' · ' + item.title : ''), positive, negative: item.neg, seed: String(seedForCard(item, undefined) || ''), orient: b.orient, frame: b.renderFrame }] : [];
  });
}
async function runWorkflowCheckpointCompare({ name, checkpoint, trio, overrides, source, shouldStop, onUpdate }) {
  if (name !== WAI_LIGHT_WORKFLOW) throw new Error('请使用 WAI v17 光辉轻量版工作流。');
  const clean = await prepareComfyWorkflow(name);
  if (Object.values(clean.baseGraph).some(n => /lora/i.test(n.class_type || ''))) throw new Error('这个工作流含有自带 LoRA，无法做裸底模对照。');
  const given = String(source.seed || '').trim();
  const seed = /^\d+$/.test(given) && Number.isSafeInteger(Number(given)) ? given : String(Math.floor(Math.random() * 1e14));
  const ctl = new AbortController();
  state.activeAborts.add(ctl);
  try {
    for (const [index, { file, label }] of trio.entries()) {
      if (shouldStop() || ctl.signal.aborted) break;
      onUpdate({ index, label, seed });
      try {
        const preparedWorkflow = await prepareComfyWorkflow(name, { ...overrides, [checkpoint.key]: { binding: fieldSignature(checkpoint), value: file } });
        const result = await runComfyPrompt({
          preparedWorkflow, positive: source.positive, negative: source.negative || 'lowres, bad anatomy, extra fingers', seed,
          orient: source.orient, frame: source.frame, fastOutput: false, loraConfig: { charLoras: [], styleList: [] }, activeCharLoras: [], signal: ctl.signal
        });
        onUpdate({ index, label, seed, url: result.imageUrl });
      } catch (e) {
        if (ctl.signal.aborted) break;
        onUpdate({ index, label, seed, error: e.message });
      }
    }
    onUpdate({ done: true, seed });
  } finally { state.activeAborts.delete(ctl); }
}

async function init() {
  installStandaloneUpscale({runUpscale:upscaleStandaloneImage, openPreview:openGalleryLightbox});
  syncRenderFrameControls = installFrameControls({
    bucket: scope => state.workspace ? (scope === 'single' ? state.workspace.single : currentSeqBucket()) : null,
    saveFrame: (scope, frame) => {
      const set = b => { b.renderFrame = frame; if (frame?.ratio) { const [w, h] = frame.ratio.split(':').map(Number); b.orient = w > h ? 'wide' : 'tall'; } };
      if (scope === 'single') { set(state.workspace.single); setSeg('#sg-orient', state.workspace.single.orient || 'tall'); }
      else { set(state.workspace.story); set(state.workspace.para); setSeg('#seq-orient', currentSeqBucket().orient || 'tall'); }
      scheduleWorkspaceSave();
    },
  });
  installWorkflowParamPanel({
    getWorkflow: mode => state.workspace ? (mode === 'sg' ? state.workspace.single : currentSeqBucket())?.workflow || '' : '',
    loadGraph: loadComfyGraph,
    modelOptions: workflowModelOptions,
    modelInventory: workflowModelInventory,
    compareSources: comparePromptSources,
    runCompare: runWorkflowCheckpointCompare,
  });
  const [settings, aiConfig, workspace, memories, history, library] = await Promise.all([
    api('/api/settings'),
    api('/api/ai/config'),
    api('/api/workspace'),
    api('/api/memories'),
    api('/api/history'),
    api('/api/library'),
  ]);
  state.settings = settings;
  state.aiConfig = aiConfig;
  updateLiteAiSetupState();
  state.workspace = workspace;
  if (state.workspace.story) state.workspace.story.storyBoardCreatedBlank = true;
  state.memories = memories;
  state.history = history;
  state.library = library;
  syncLoraStateFromWorkspaceAndStorage();

  applyTheme(settings.theme || 'slate');
  applyFontSize(settings.fontSize || 13);
  applySeqDock(settings.seqDock || 'right');
  buildIndexes();
  initSplitters();
  wireEvents();
  await loadAiModels();

  const rawStart = settings.startupPage === 'last' ? settings.lastPage : settings.startupPage;
  const start = ['single', 'story', 'para', 'assets', 'tools', 'saved'].includes(rawStart) ? rawStart : 'single';
  switchPage(start);
  refreshHealthAndComfy();
  resumePendingComfyJobs();
}

async function resumeOnePending(jobOwner, opts) {
  const job = jobOwner?.pendingJob;
  if (!job?.promptId) {
    if (jobOwner?.pendingJob) {
      jobOwner.pendingJob = null;
      jobOwner.statusTone = 'err';
      jobOwner.statusText = jobOwner.firstPassResult ? '一采已保留；二采未完成提交，可补跑' : '刷新中断：上次任务未完成提交';
      opts.render();
      scheduleWorkspaceSave();
    }
    return;
  }
  const { promptId, mode, startedAt, dims } = job;
  const activeLabel = job.label && !/^正在排队/.test(job.label)
    ? job.label
    : (mode === 'render' ? '正在生成图片…' : mode === 'refine' ? '正在二采精修…' : `正在 ${upscaleJobLabel(mode)}…`);
  const queuedPrefix = mode === 'render' ? '正在排队出图' : mode === 'refine' ? '正在排队二采' : `正在排队 ${upscaleJobLabel(mode)}`;
  const applyFinished = async (out) => {
    const elapsed = formatElapsed(Date.now() - (jobOwner.pendingJob?.activeStartedAt || startedAt || Date.now()));
    jobOwner.pendingJob = null;
    if (mode === 'render') {
      const vis = !state.settings?.hideImagesByDefault;
      if (opts.sequenceCard) {
        out.meta = { ...out.meta, primarySeed: validImageSeed(job.primarySeed) };
        out.promptId = promptId;
        recordBaseImage(jobOwner, out, job.primarySeed, job.expression);
      }
      jobOwner.imgUrl = out.imageUrl;
      jobOwner.imgMeta = out.meta;
      jobOwner.imgVisible = vis;
      jobOwner.up = {}; jobOwner.upMeta = {};
      jobOwner.firstPassResult = job.autoRefine ? { promptId, imageUrl: out.imageUrl, meta: out.meta } : null;
      jobOwner.statusTone = 'done';
      jobOwner.statusText = vis ? `出图完成（用时 ${elapsed}）` : `出图完成（用时 ${elapsed} · 默认隐藏，点「🖼 预览」查看）`;
    } else if (mode === 'refine' && jobOwner.firstPassResult) {
      applyRefinedOwner(jobOwner, out, jobOwner.firstPassResult);
    } else {
      jobOwner.up = jobOwner.up || {};
      jobOwner.up[mode] = out.imageUrl;
      jobOwner.upMeta = jobOwner.upMeta || {};
      jobOwner.upMeta[mode] = out.meta;
      jobOwner.statusTone = 'done';
      jobOwner.statusText = `${upscaleJobLabel(mode)}完成（${dims?.tw || '?'}×${dims?.th || '?'} · 用时 ${elapsed}）`;
    }
    opts.render();
    if (mode === 'render' && jobOwner.firstPassResult) await refineExistingResult(jobOwner, jobOwner.firstPassResult, stopCtl, opts.render);
    scheduleWorkspaceSave();
    opts.onDone?.();
  };

  const stopCtl = new AbortController();
  if (opts.sequenceCard && mode === 'render') cardRenderControllers.set(jobOwner, stopCtl);
  state.activeAborts.add(stopCtl);
  try {
    const status = await inspectComfyJob(promptId);
    if (stopCtl.signal.reason === cancelledCardQueue) return;
    if (status.state === 'done') return await applyFinished(status);
    if (status.state === 'error' || status.state === 'missing') {
      jobOwner.pendingJob = null;
      jobOwner.statusTone = 'err';
      jobOwner.statusText = (status.state === 'error' ? status.error : '任务已结束或不在 ComfyUI 队列中') + (mode === 'refine' ? ' · 一采图已保留' : '');
      opts.render();
      scheduleWorkspaceSave();
      return;
    }
    applyComfyQueueStatus(jobOwner, { state: status.running ? 'running' : 'queued', queuePos: status.queuePos || 0 }, activeLabel, queuedPrefix);
    opts.render();
    const out = await pollComfyOutput(promptId, stopCtl.signal, 280, qs => {
      if (stopCtl.signal.reason === cancelledCardQueue) return;
      applyComfyQueueStatus(jobOwner, qs, activeLabel, queuedPrefix);
      opts.render();
    });
    if (stopCtl.signal.reason === cancelledCardQueue) return;
    await applyFinished(out);
  } catch (err) {
    if (stopCtl.signal.reason === cancelledCardQueue) return;
    jobOwner.pendingJob = null;
    jobOwner.statusTone = 'err';
    jobOwner.statusText = '续接出图失败：' + err.message;
    opts.render();
    scheduleWorkspaceSave();
  } finally {
    if (cardRenderControllers.get(jobOwner) === stopCtl) cardRenderControllers.delete(jobOwner);
    state.activeAborts.delete(stopCtl);
  }
}

function resumePendingComfyJobs() {
  const s = state.workspace?.single;
  if (s?.pendingJob) {
    void resumeOnePending(s, { render: renderSingleResult });
  }
  for (const row of manualRows()) if (row.result?.pendingJob) {
    void resumeOnePending(row.result, {
      sequenceCard: true, render: renderManualBoard, onDone: () => {
        row.renderedRevision = row.resultRevision; scheduleWorkspaceSave(); renderManualBoard();
      }
    });
  }
  for (const [kind, b] of [['story', state.workspace?.story], ['para', state.workspace?.para], ['story', state.workspace?.storyOtherBoard], ['story', state.workspace?.storyDirectorUndo]]) {
    (b?.items || []).forEach((it, idx) => {
      if (it?.pendingJob) {
        const historyRef = historyCardRef(kind, b, it);
        void resumeOnePending(it, {
          sequenceCard: true,
          render: () => { if (state.page === kind) renderSeqCards(); },
          onDone: () => syncBatchItemToHistory(historyRef),
        });
      }
    });
  }
}

init().catch(err => {
  toast('初始化失败：' + err.message, true);
});
