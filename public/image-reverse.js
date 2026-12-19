import { strictAxis, strictCastTag, strictKey } from './strict-presets.js';

export function reverseTerms(value) {
  const rows = Array.isArray(value) ? value : typeof value==='string' ? value.split(/[,，\n]/) : [];
  const seen = new Set();
  return rows.filter(v=>typeof v==='string').map(v=>v.trim().replace(/^(["“])(.+)(["”])$/,'$2')).filter(v=>{
    const k=v.toLowerCase().replaceAll('_',' ').replace(/\s+/g,' ');
    if(!k || k.length>180 || /^(?:\{|\[|"?(?:positive|negative|texts|reply|summary|tags)"?\s*:)/i.test(k) || seen.has(k))return false;
    seen.add(k);return true;
  });
}
function reverseJson(raw) {
  const text=String(raw||'').trim();
  const a=text.indexOf('{'), b=text.lastIndexOf('}');
  if(a<0||b<a)return null;
  try{return JSON.parse(text.slice(a,b+1));}catch{return null;}
}
export function normalizeVisionReverse(payload, model='') {
  const raw=typeof payload==='string'?payload:payload?.raw||'';
  const fromRaw=reverseJson(raw);
  const p=fromRaw||payload;
  const fromObject=p && typeof p==='object';
  const fields=fromObject && (p.positive!=null || p.tags!=null);
  const plain=String(raw).trim();
  const tags=reverseTerms(fields?(p.positive??p.tags):(/[{}\[\]]/.test(plain)?[]:plain));
  const negative=reverseTerms(fromObject?p.negative:[]);
  const route=String(model||payload?.model||'');
  const uncertain=[], isWd=/\bwd[-_ ]?(?:v\d|tagger|eva02)|waifu.*tagger|pixai.*tagger/i.test(route);
  const specificNight=tags.some(x=>/^night sky$/i.test(x));
  const positive=tags.filter(t=>{
    if (isWd && /^(?:giantess|giant|giant (?:woman|man)|tiny (?:person|people|city|buildings)|miniature (?:city|buildings)|shrunken (?:person|people))$/i.test(t.replaceAll('_',' '))) {uncertain.push(t);return false;}
    if (isWd && specificNight && /^sky$/i.test(t))return false;
    return true;
  });
  return {positive,negative,uncertain,summary:fromObject&&typeof p.summary==='string'?p.summary.trim():'',isWd};
}
export function readEmbeddedReverse(metadata) {
  const c=metadata?.chunks||{};
  const lines=(pos,neg,source)=>({positive:String(pos||'').trim(),negative:String(neg||'').trim(),source});
  if(c.parameters) {
    const text=c.parameters.replace(/\r\n/g,'\n');
    const settings=text.search(/^\s*Steps:\s*\d+/mi);
    const prompt=settings>=0?text.slice(0,settings):text;
    const marker=/^\s*Negative prompt:\s*/mi.exec(prompt);
    return marker?lines(prompt.slice(0,marker.index),prompt.slice(marker.index+marker[0].length),'WebUI/SD'):lines(prompt,'','WebUI/SD');
  }
  if(c.prompt) {
    const graph=reverseJson(c.prompt);
    if(graph) {
      const link=v=>Array.isArray(v)&&v.length===2&&(typeof v[0]==='string'||typeof v[0]==='number')&&typeof v[1]==='number'&&graph[v[0]];
      const sampler=(n)=>n?.inputs && Object.hasOwn(n.inputs,'positive') && Object.hasOwn(n.inputs,'negative');
      function findSampler(id,seen=new Set()) {
        if(seen.has(id)||!graph[id])return null;
        seen.add(id);const n=graph[id];if(sampler(n))return n;
        for(const v of Object.values(n.inputs||{}))if(link(v)){const s=findSampler(String(v[0]),seen);if(s)return s;}
        return null;
      }
      function contents(v,seen=new Set()) {
        if(typeof v==='string')return [v];
        if(!link(v)||seen.has(String(v[0])))return [];
        seen.add(String(v[0]));
        const inp=graph[v[0]].inputs||{};
        const text=[inp.text,inp.text_g,inp.text_l,inp.prompt,inp.clip_l,inp.t5xxl].filter(t=>typeof t==='string'&&t.trim());
        if(text.length)return text;
        return Object.entries(inp).filter(([k])=>/conditioning|positive|negative|^text$/.test(k)).flatMap(([,x])=>contents(x,seen));
      }
      const saver=Object.entries(graph).filter(([,n])=>/^SaveImage/.test(n?.class_type||''));
      const s=saver.map(([id])=>findSampler(id)).find(Boolean)||Object.values(graph).filter(sampler).at(-1);
      if(s){
        const packed=v=>[...new Set(contents(v))].join('\n');
        const pos=packed(s.inputs.positive),neg=packed(s.inputs.negative);
        if(pos||neg)return lines(pos,neg,'ComfyUI');
      }
    }
  }
  const n=reverseJson(c.Comment);
  if(c.Description || n?.prompt || n?.uc) return lines(n?.prompt||c.Description,n?.uc,'NovelAI');
  return lines('','','');
}

const refGlossary = {
  'standing':'站立', 'sitting':'坐着', 'walking':'走路', 'running':'奔跑', 'kneeling':'跪姿', 'crouching':'蹲低',
  'squatting':'蹲着', 'leaning forward':'身体前倾', 'looking back':'回头', 'looking at viewer':'看向镜头',
  'arms up':'抬起双臂', 'arms raised':'抬起双臂', 'arms crossed':'双臂交叉', 'crossed legs':'双腿交叉',
  'head tilt':'歪头', 'hand on hip':'手叉腰', 'hand on knee':'手放膝上', 'waving':'挥手',
  'on one knee':'单膝跪地', 'lying':'躺着', 'lying on back':'仰躺', 'lying on side':'侧躺', 'turning around':'转身',
  'holding book':'拿着书', 'holding a book':'拿着书', 'hands in pockets':'手插口袋', 'smile':'微笑', 'blush':'脸红',
  'outdoors':'户外', 'indoors':'室内', 'park':'公园', 'beach':'沙滩', 'plain background':'纯色背景',
  'short hair':'短发', 'long hair':'长发', 'blue hair':'蓝发', 'red dress':'红色连衣裙', 'white shirt':'白衬衫',
  'full body':'全身', 'upper body':'上半身', 'from side':'从侧面', 'close-up':'特写', '1girl':'一位女性', 'solo':'单人',
};
export const REFERENCE_GROUPS = Object.freeze({
  action:'动作 / 姿势', expression:'表情', clothing:'服装 / 配饰', identity:'角色外貌',
  scene:'场景 / 背景', camera:'镜头 / 构图', lighting:'光线 / 天气', props:'道具', cast:'人物数量',
  style:'画风 / 效果', theme:'主题 / 角色类型', other:'其他 / 未分类', rating:'图片分级',
});
const refCategory = {pose:'action', posture:'action', expression:'expression', accessory:'clothing', clothing:'clothing',
  base:'identity', hair:'identity', face:'identity', body:'identity', scenery:'scene', environment:'scene', camera:'camera',
  composition:'camera', weather:'lighting', lighting:'lighting', props:'props', effects:'style', style:'style', artist:'style'};
const referenceMetadata = new Map(Object.entries({
  safe:'全年龄', general:'全年龄', sensitive:'敏感', questionable:'分级待定', explicit:'露骨分级',
  nsfw:'非全年龄', sfw:'全年龄',
}));
function referenceRating(k) {
  const m=/^rating\s*[:= ]\s*(g|s|q|e|safe|general|sensitive|questionable|explicit|nsfw|sfw)$/i.exec(k);
  const value=m?({g:'general',s:'sensitive',q:'questionable',e:'explicit'}[m[1]]||m[1]):k;
  return referenceMetadata.get(value)||'';
}
// Backstop the current catalogue with the local tagger's category conventions:
// discriminate objects/outfits by the head noun, not by any incidental word.
const refClothingHead=/\b(?:clothes|clothing|costumes?|outfits?|eyewear|(?:sun)?glasses|goggles|underwear|pantyhose|tights|thigh ?highs|stockings|socks|shirts?|blouses?|sweaters?|jackets?|coats?|hoodies?|cardigans?|dresses?|skirts?|jeans|trousers|pants|shorts|uniforms?|suits?|swimsuits?|bikinis?|robes?|kimono|boots?|sneakers?|sandals?|shoes?|gloves?|scarves|scarf|earrings?|necklaces?|bracelets?|pasties|headwear|headdress|headband|guanmao|hats?|berets?|wristbands?)$/;
const refBodyHead=/\b(?:breasts?|(?:eye)?lashes|pupils?|eyebrows?|hair|eyes?|bangs|freckles|sidelocks|ahoge|ponytails?|twintails|braids?|horns?|ears?|tattoos?|scars?|moles?|fangs?)$/;
function referenceAxis(k, libraryAxis, catalogue) {
  if (strictCastTag(k)) return 'cast';
  if (/^(?:smil(?:e|ing)|grin(?:ning)?|frown(?:ing)?|blush(?:ing)?|open mouth|closed mouth|parted lips|closed eyes|wide eyes|raised eyebrows|tears|crying|embarrassed|surprised|angry|sad|happy|expressionless)$/.test(k)) return 'expression';
  if (/^(?:standing|sitting|walking|running|kneeling|crouching|squatting|jumping|dancing|waving|leaning (?:forward|back|against wall)|turning around|on one knee|all fours|lying(?: on (?:back|side|stomach))?|hand on (?:hip|knee|chin)|look(?:ing)? (?:up|down|back|away|at viewer)|(?:one )?arms? (?:up|raised|crossed)|crossed legs|head tilt|holding (?:a )?book)$/.test(k) ||
      /^(?:holding|grabbing|gripping|carrying|lifting|adjusting|unbuttoning|buttoning|tying|pulling|removing|putting on|taking off)\b/.test(k)) return 'action';
  if (/^(?:ofuda|paper talisman|talisman|book|open book|umbrella|suitcase|smartphone)$/.test(k)) return 'props';
  if (/^(?:halloween|jiangshi|christmas|valentine'?s day|zombie|vampire|werewolf)$/.test(k)) return 'theme';
  if (/^(?:heart|star)$/.test(k)) return 'other';
  if (/^covered (?:navel|shoulders?|arms?)$/.test(k) || refClothingHead.test(k)) return 'clothing';
  if (libraryAxis) return libraryAxis;
  if (refBodyHead.test(k)) return 'identity';
  const axis = strictAxis(k, catalogue);
  return axis==='pose'?'action':axis||'other';
}
export function classifyReferenceTags(value, catalogue=[], translation) {
  const known = new Map();
  for (const group of catalogue) for (const item of group.items||[]) {
    const k = strictKey(item.en);
    const previous = known.get(k), axis = refCategory[group.id];
    if (k && (!previous || (!previous.axis && axis))) known.set(k, { label:item.zh || previous?.label, axis });
  }
  const groups = Object.fromEntries(Object.keys(REFERENCE_GROUPS).map(k=>[k, []]));
  const seen = new Set();
  for (const raw of reverseTerms(typeof value==='string' ? value.split(/[,，;；\r\n]/) : value)) {
    const k = strictKey(raw);
    if (!k || seen.has(k) || /^[<[{]/.test(raw) || /[<>]/.test(raw)) continue;
    seen.add(k);
    const entry = known.get(k);
    const rating = referenceRating(k);
    const axis = rating ? 'rating' : referenceAxis(k, entry?.axis, catalogue);
    // Embedded weights and underscore spellings are not imported as settings.
    groups[axis].push({tag:k, zh:rating || entry?.label || translation?.(k) || refGlossary[k] || ''});
  }
  return groups;
}

function singleParts(raw) {
  const out = [];
  let from = 0, level = 0;
  for (let i=0;i<=raw.length;i++) {
    const c=raw[i];
    if (c === '(' || c === '[' || c === '{') level++;
    if (c === ')' || c === ']' || c === '}') level=Math.max(0,level-1);
    if (i!==raw.length && (level || !/[,，;\r\n]/.test(c))) continue;
    const piece=raw.slice(from,i), text=piece.trim();
    if (text) out.push({ text, from, to:i, start:from+piece.length-piece.trimStart().length, end:i-piece.length+piece.trimEnd().length });
    from=i+1;
  }
  return out;
}
export function singleTermKey(raw) {
  return raw.trim().replace(/^\((.+):[\d.]+\)$/, '$1').replace(/^[{[]+|[}\]]+$/g,'').trim().replace(/_/g,' ').replace(/\s+/g,' ').toLowerCase();
}
export function singlePromptKeys(raw) { return new Set(singleParts(raw).map(a=>singleTermKey(a.text))); }
export function reconcileSingleDraft(previous, current, next) {
  if (previous===current) return next;
  const before=new Map(singleParts(previous).map(t=>[singleTermKey(t.text),t.text]));
  const target=new Map(singleParts(next).map(t=>[singleTermKey(t.text),t.text]));
  const currentKeys=singlePromptKeys(current);
  const edits=[];
  const parts=singleParts(current);
  for (const part of parts) {
    const key=singleTermKey(part.text);
    if (before.get(key)!==part.text) continue;
    if (target.has(key)) {
      if (target.get(key)!==part.text) edits.push([part.start,part.end,target.get(key)]);
    } else {
      edits.push([part.from, Math.min(part.to+1,current.length),'']);
    }
  }
  let merged=current;
  for (const [start,end,text] of edits.reverse()) merged=merged.slice(0,start)+text+merged.slice(end);
  merged=merged.replace(/^[,，;\s]+(?=\S)/,'').replace(/[,，;]\s*$/,'');
  const added=[...target].filter(([k])=>!before.has(k)&&!currentKeys.has(k)).map(([,v])=>v);
  if (!added.length) return merged;
  return (merged.trim()?merged+(/[,，;\r\n]\s*$/.test(merged)?' ':', '):'')+added.join(', ');
}

// Reference provenance belongs to individual positive tag entries, never to the
// current image or whole prompt. Untagged entries (including older imports) are not owned.
export function validReferenceGroup(group) {
  return typeof group === 'string' && group !== 'rating' && Object.hasOwn(REFERENCE_GROUPS,group);
}
export function planReferenceImport(current, picks, { replace = false, source, text, compose }) {
  const selected = new Map();
  for (const pick of picks) if (validReferenceGroup(pick.group)) {
    const key = singleTermKey(pick.tag);
    if (key && !selected.has(key)) selected.set(key,pick);
  }
  const existing = new Set([...current.map(t=>singleTermKey(t.en)), ...singlePromptKeys(source), ...singlePromptKeys(text)]);
  const candidates = [...selected].filter(([key])=>!existing.has(key)).map(([,p])=>({en:p.tag,weight:1,refGroup:p.group}));
  const tentative = current.concat(candidates);
  const visible = singlePromptKeys(reconcileSingleDraft(source,text,compose(tentative)));
  const additions = candidates.filter(t=>visible.has(singleTermKey(t.en)));
  const rejected = [...selected.keys()].filter(key=>!visible.has(key)).length;
  if (replace && rejected) return {entries:current,added:0,removed:0,rejected};
  const kept = replace && selected.size
    ? current.filter(t=>!validReferenceGroup(t.refGroup)||selected.has(singleTermKey(t.en)))
    : current;
  return {entries:kept.concat(additions),added:additions.length,removed:current.length-kept.length,
    rejected};
}


const DB = 'prompt-studio-local-tagger-history';
const STORE = 'results';
const LIMIT = 40;
const FORMAT = '1';
let dbPromise;

function openHistory() {
  if (!globalThis.indexedDB) return Promise.resolve(null);
  if (!dbPromise) dbPromise = new Promise(resolve => {
    let req;
    try { req = indexedDB.open(DB,1); } catch { resolve(null); return; }
    req.onupgradeneeded = () => req.result.createObjectStore(STORE,{keyPath:'id'});
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); dbPromise = undefined; };
      resolve(db);
    };
    req.onerror = req.onblocked = () => resolve(null);
  });
  return dbPromise;
}
async function getStored(key) {
  const db = await openHistory();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const r = db.transaction(STORE).objectStore(STORE).get(key);
      r.onsuccess = () => resolve(r.result ?? null);
      r.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}
export async function listTagHistory() {
  const db = await openHistory();
  if (!db) return [];
  return new Promise(resolve => {
    try {
      const r = db.transaction(STORE).objectStore(STORE).getAll();
      r.onsuccess = () => resolve(r.result.sort((a,b)=>b.at-a.at).slice(0,LIMIT));
      r.onerror = () => resolve([]);
    } catch { resolve([]); }
  });
}
async function storeResult(row) {
  const db = await openHistory();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx=db.transaction(STORE,'readwrite'), store=tx.objectStore(STORE);
      store.put(row);
      const all=store.getAll();
      all.onsuccess = () => all.result.sort((a,b)=>b.at-a.at).slice(LIMIT).forEach(x=>store.delete(x.id));
      tx.oncomplete = () => resolve(true);
      tx.onerror = tx.onabort = () => resolve(false);
    } catch { resolve(false); }
  });
}
async function fingerprint(file) {
  try {
    const bytes = await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
    return Array.from(new Uint8Array(bytes), byte=>byte.toString(16).padStart(2,'0')).join('');
  } catch { return ''; }
}
async function makeThumb(file) {
  let img;
  try {
    img = await createImageBitmap(file);
    const n=Math.max(img.width,img.height), c=document.createElement('canvas');
    if (!n) return '';
    c.width = Math.max(1,Math.round(img.width*144/n));
    c.height = Math.max(1,Math.round(img.height*144/n));
    const ctx=c.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle='#ffffff';
    ctx.fillRect(0,0,c.width,c.height);
    ctx.drawImage(img,0,0,c.width,c.height);
    return c.toDataURL('image/jpeg',0.72);
  } catch { return ''; }
  finally { img?.close(); }
}
export async function getOrTagImage(file, mode, forceVision, signal, fetcher) {
  const dig = await fingerprint(file);
  signal?.throwIfAborted();
  const stem = FORMAT + ':' + dig + ':';
  const key = stem + mode + ':' + (forceVision ? 'forced' : 'auto');
  if (dig) {
    const old = (!forceVision ? await getStored(stem + 'metadata') : null) || await getStored(key);
    signal?.throwIfAborted();
    if (old) return { result:old.result, cached:true };
  }
  const result = await fetcher();
  signal?.throwIfAborted();
  if (dig && result && (result.source==='metadata' || (Array.isArray(result.tags) && result.tags.length))) {
    try {
      const serialized=JSON.stringify(result);
      if (serialized.length <= 400000) {
        const thumb = await makeThumb(file);
        signal?.throwIfAborted();
        await storeResult({ id:result.source==='metadata'?stem+'metadata':key,
          at:Date.now(), name:String(file.name||'粘贴的参考图').slice(0,160), thumb, mode, result });
      }
    } catch (err) { if (signal?.aborted) throw err; }
  }
  signal?.throwIfAborted();
  return {result,cached:false};
}
export function mountTagHistory(details, load, labelModel) {
  const list=details.querySelector('.tag-history-list');
  let renderId=0;
  details.addEventListener('toggle',async () => {
    if (!details.open) return;
    const id=++renderId;
    list.textContent='正在读取历史…';
    const rows=await listTagHistory();
    if (id!==renderId || !details.open) return;
    list.replaceChildren();
    if (!rows.length) { list.textContent='打标后，结果会保存在这里。'; return; }
    const format=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
    for (const row of rows) {
      const b=document.createElement('button');
      b.type='button';b.className='tag-history-entry';
      if ((row.thumb||'').startsWith('data:image/jpeg;base64,')) {
        const img=document.createElement('img');img.alt='';img.src=row.thumb;b.append(img);
      }
      const meta=document.createElement('span');
      const name=document.createElement('strong');name.textContent=row.name;
      const sub=document.createElement('small');sub.textContent=(row.result.source==='metadata'?'图片原提示词':labelModel(row.result.model))+' · '+format.format(row.at);
      meta.append(name,sub);b.append(meta);
      b.addEventListener('click',() => { details.open=false; load(row.result); });
      list.append(b);
    }
  });
}


