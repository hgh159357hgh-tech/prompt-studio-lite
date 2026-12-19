import { inspectStrictPreset } from './strict-presets.js';
const LEVEL_HARD_RE = /\b(nude|naked|topless|bottomless|nipples|areola|pussy|penis|breasts out|exposed breasts|sex|vaginal|anal|fellatio|paizuri|cum|creampie)\b/;
const LEVEL_SOFT_RE = /\b(lingerie|bra\b|panties|cleavage|thighs|midriff|navel|bare shoulders|bare back|bare arms|wet clothes|strap slip|slip|sheer|lace|garter belt|thighhighs|bikini|swimsuit|underwear|see-through|spread legs|panties aside|bra pull|clothes lift|skirt lift|shirt lift)\b/;

// Lite classifies presets from their saved category and visible descriptive tags.
const categoryAliases = new Map([
  ['scene','场景'], ['场景','场景'], ['action','动作'], ['pose','动作'], ['动作','动作'],
  ['style','人物与风格'], ['画风','人物与风格'], ['outfit','服装'], ['服装','服装'],
  ['daily','日常'], ['日常','日常'], ['自定义','自定义'], ['custom','自定义'],
  ['copy','参考复现'], ['wearAct','服饰动作'], ['camera','镜头'], ['镜头','镜头'],
  ['soft','🔞情景'], ['explicit','🔞情景'], ['group3','🔞情景'],
]);
const placeSignals = {
  '车站': /站台|车站|train platform|railway station/,
  '书店': /书店|bookshop|bookstore/,
  '图书馆': /图书馆|reading room|public library|\blibrary\b/,
  '屋顶': /屋顶|天台|rooftop|roof garden/,
  '学校': /学校|教室|school classroom|\bclassroom\b/,
  '街道': /街道|人行道|city block|sidewalk|outside storefront/,
  '咖啡馆': /咖啡馆|coffeehouse|coffee shop|\bcafe\b/,
  '居家': /家中|厨房|客厅|domestic interior|living room|kitchen/,
  '公园': /公园|植物园|botanical garden|public park|\bpark\b/,
  '海边': /海边|海滩|oceanfront|seafront|sand dunes|\bbeach\b/,
  '森林': /树林|森林|forest clearing|woodland|\bforest\b/,
  '山间': /山间|山谷|hilltop|mountain path|valley/,
  '演出舞台': /舞台|concert hall|live stage|theatre stage/,
  '场景': /室内|户外|天空|indoors|outdoors|skyline|cityscape/,
};
const facetCache = new WeakMap();
export function presetCats(p) {
  const meta=Array.isArray(p?.cat)?p.cat:[p?.cat];
  return meta.flatMap(c=>String(c??'').split(/[,，\s]+/)).filter(Boolean);
}
function presetTagsText(p) { return String(p?.tags??'').toLowerCase(); }
export function presetFacetsOf(p) {
  const obj=p&&typeof p==='object'?p:null;
  const categories=presetCats(obj), tags=presetTagsText(obj), name=String(obj?.name??'');
  const key=[name,tags,categories.join('|'),String(obj?.userAdded),String(obj?.loraBinding?.adultOnly)].join('\n');
  const cached=obj&&facetCache.get(obj);
  if(cached?.key===key)return cached.value;
  const description=name.toLowerCase()+' '+tags.replace(/_/g,' ');
  const scene=Object.keys(placeSignals).find(k=>placeSignals[k].test(description))??'';
  const kind=categories.map(c=>categoryAliases.get(c)??categoryAliases.get(c.toLowerCase())).find(Boolean) ||
    (obj?.userAdded?'自定义':scene?'场景':'其他');
  const theme=/\b(?:uniform|costume|cosplay)\b|制服|扮演/i.test(description)?'制服与扮演':'';
  const numbers={girl:0,boy:0,person:0};
  for(const m of tags.matchAll(/\b(\d+)\s*(girl|boy|person|people)s?\b/g)) {
    const k=m[2]==='people'?'person':m[2];
    numbers[k]=Math.max(numbers[k],Number(m[1]));
  }
  const count=Math.max(numbers.person,numbers.girl+numbers.boy);
  const people=count>=3||/\b(?:multiple girls|multiple boys|group portrait)\b/.test(tags)?'多人':
    count===2||/\b(?:duo|couple|two people)\b/.test(tags)?'双人':'单人';
  const level=(obj?.loraBinding?.adultOnly===true||kind==='🔞情景'||LEVEL_HARD_RE.test(tags))?'r18':LEVEL_SOFT_RE.test(tags)?'pg13':'sfw';
  const value={kind,theme,people,level,scene};
  if(obj)facetCache.set(obj,{key,value});
  return value;
}

export function computePresetFacetStats(presets, showR18 = true) {
  const pool = presets.filter(p => showR18 || presetFacetsOf(p).level !== 'r18');
  let starredCount = 0;
  const kindMap = new Map();
  const themeMap = new Map();
  const peopleMap = new Map();
  const sceneMap = new Map();

  for (const p of pool) {
    if (p.starred) starredCount++;
    const f = presetFacetsOf(p);
    kindMap.set(f.kind, (kindMap.get(f.kind) || 0) + 1);
    if (f.theme) themeMap.set(f.theme, (themeMap.get(f.theme) || 0) + 1);
    peopleMap.set(f.people, (peopleMap.get(f.people) || 0) + 1);
    if (f.scene) sceneMap.set(f.scene, (sceneMap.get(f.scene) || 0) + 1);
  }

  return {
    total: pool.length,
    starredCount,
    kinds: [...kindMap.entries()].sort((a, b) => b[1] - a[1]),
    themes: [...themeMap.entries()].sort((a, b) => b[1] - a[1]),
    peoples: [...peopleMap.entries()].sort((a, b) => b[1] - a[1]),
    scenes: [...sceneMap.entries()].sort((a, b) => b[1] - a[1]),
  };
}

export function filterPresetsByFacets(presets, { showR18 = true, kind = 'ALL', theme = 'ALL', people = 'ALL', scene = 'ALL', query = '', extraKeywords = [] }) {
  const q = String(query || '').trim().toLowerCase();
  const kws = (extraKeywords || []).map(k => k.toLowerCase()).filter(Boolean);
  return presets.filter(p => {
    const f = presetFacetsOf(p);
    if (!showR18 && f.level === 'r18') return false;
    if (kind === 'STAR' && !p.starred) return false;
    if (kind !== 'ALL' && kind !== 'STAR' && f.kind !== kind) return false;
    if (theme !== 'ALL' && f.theme !== theme) return false;
    if (people !== 'ALL' && f.people !== people) return false;
    if (scene !== 'ALL' && f.scene !== scene) return false;
    const hay = `${p.name} ${p.desc} ${p.tags}`.toLowerCase();
    if (kws.length) {
      if (!kws.some(k => hay.includes(k)) && (!q || !hay.includes(q))) return false;
    } else if (q && !hay.includes(q)) {
      return false;
    }
    return true;
  });
}


export const PRESET_BROWSE_HEADINGS = ['动作','场景','服装','镜头','风格与光影','组合'];
export const PRESET_LORA_HEADING = 'LoRA 动作';
const series={
  '动作':'情绪 前戏 正戏 帮忙 散步 拘束 口交 后庭',
  '场景':'场景 校园 赛博 星舰 异星 城堡 空间站 废土 迷宫 和风 和日 咖啡 深夜 居家 夜场',
  '服装':'服装 制服 COS 扮演 纹身',
  '镜头':'特写 视角',
  '风格与光影':'氛围',
  '组合':'唯美 临摹 服饰动作 触感 写真 炽热 职业 背德 半公开 日常 百合 束缚 露出 调教 强夺 窥视 体液 人妻 逆取 被困 关系 青梅 活动 科幻 精灵 魔法 直播 隔墙 记录 众人 婚礼 奇幻 法阵 事后 多人 礼物 职场 运动 车换 换妻 绿帽 季节 触手'
};
const map=new Map(Object.entries(series).flatMap(([k,v])=>v.split(' ').map(x=>[x,k])));
const browsableDims={pose:'动作',scene:'场景',clothing:'服装',camera:'镜头',style:'风格与光影',lighting:'风格与光影'};

const hints={
 '动作':/俯身|回眸|坐姿|(?:蹲|站|跪|躺|趴|仰卧|俯卧|并卧|倚靠|屈膝|低头|拥抱|跳舞|回头|挥手|捂嘴|掩面|递东西|读书|散步|伸手|转身|交叉|躺|抬手|扶窗|起身|牵手|靠墙)/,
 '场景':/车厢|客厅|图书馆|教室|车站|沙滩|操场|厨房|室外|室内|卧室|列车|楼梯间|咖啡馆|庭院|森林|公园|天台|地铁|巷子|浴室|温泉|都市|海边|街道|大厅|舞台|天桥/,
 '服装':/制服|衬衣|衬衫|开衫|连衣裙|短裙|短裤|长裤|连裤袜|卫衣|旗袍|女仆装|衣服|夹克|牛仔|泳装|婚纱|帽衫|风衣|家居服|水手服|毛衣|时装|连体裤|和服|浴衣|运动服|西装|丝袜|睡衣/,
 '镜头':/特写|镜头|视角|仰拍|俯拍|仰视|俯视|景别|广角|侧拍|远景|全景|全身|半身|七分身|POV|近景/i,
 '风格与光影':/侧光|逆光|镜面反光|柔光|散景|水彩|插画风|油画|复古|赛璐璐|像素风|胶片|光影|反差/
};

const manualNames = {
  '服装': '女仆围裙 骑士铠甲',
  '场景': '沙漠绿洲 水下静寂 深空舱内 地下城探索 花园下午茶 机甲驾驶舱 教堂圣光 蒸汽工坊 犯罪现场 病院白夜 吸血鬼古堡 废墟礼拜堂',
  '风格与光影': '童话绘本 水墨和风 像素游戏',
  '组合': '恐怖仪式 宫廷权谋 成年肖像 机甲少女',
  '镜头': '氛围018｜广角室内',
};
const manualBrowse = new Map(Object.entries(manualNames).flatMap(([k,v])=>v.split(' ').map(n=>[n,k])));
const browseCache = new WeakMap();

export function presetBrowseMeta(p, catalogue) {
  const previous = browseCache.get(p);
  if (previous && previous.catalogue === catalogue && previous.name === p.name && previous.tags === p.tags && previous.cat === p.cat) return previous.value;
  const name = String(p.name || '').trim();
  const group = name.match(/^([^\d｜]+)\d{2,}/)?.[1] || '';
  const info = inspectStrictPreset(p, catalogue);
  const found = new Map();
  for (const [axis, tags] of Object.entries(info.grouped)) {
    const key = browsableDims[axis];
    if (key) found.set(key, (found.get(key) || 0) + tags.length);
  }
  const title = name.replace(/^.*?\d{2,}｜/, '');
  const named = Object.entries(hints).filter(([, re]) => re.test(title)).map(([key])=>key);
  let main = manualBrowse.get(name) || (['custom_preset_b1a0ebc9','custom_preset_kumi_text_pose'].includes(p.id) ? '动作' : map.get(group));
  if (!main) {
    const primary = named.filter(k => k !== '风格与光影');
    if (primary.length > 1) main = '组合';
    else if (primary.length === 1) main = primary[0];
    else if (named.length === 1) main = named[0];
    else main = ({sceneish:'场景',outfit:'服装',cosplay:'服装',prof:'服装',wearAct:'组合',effect:'风格与光影'})[p.cat] ||
      (found.size === 1 && [...found.values()][0] >= 2 ? [...found.keys()][0] : '组合');
  }
  const content = new Set([...found.keys(), ...named, ...(main === '组合' ? [] : [main])]);
  const value = { main, group, content };
  browseCache.set(p, { catalogue, name:p.name, tags:p.tags, cat:p.cat, value });
  return value;
}

export function presetHasLoraBinding(p) {
  return Boolean(p.loraBinding && typeof p.loraBinding.file === 'string' && p.loraBinding.file.trim());
}

export function buildPresetShelf(presets, catalogue, filter = {}) {
  const pool = filterPresetsByFacets(presets, filter);
  const scopePool = pool.filter(p => filter.shelfScope === 'custom' ? p.userAdded :
    filter.shelfScope === 'star' ? p.starred : filter.shelfScope === 'lora' ? presetHasLoraBinding(p) : true);
  const seriesCounts = new Map();
  for (const p of scopePool) {
    const {group} = presetBrowseMeta(p, catalogue);
    if (group) seriesCounts.set(group, (seriesCounts.get(group) || 0) + 1);
  }
  const seriesPool = scopePool.filter(p => !filter.shelfSeries || presetBrowseMeta(p, catalogue).group === filter.shelfSeries);
  const head = filter.shelfHead || '';
  const counts = Object.fromEntries([...PRESET_BROWSE_HEADINGS,PRESET_LORA_HEADING].map(k=>[k,0]));
  const primary = [], cross = [];
  for (const p of seriesPool) {
    const meta = presetBrowseMeta(p, catalogue);
    const hasLora = presetHasLoraBinding(p) && p.loraBinding.kind !== 'material';
    for (const k of new Set([meta.main, ...meta.content])) {
      if (k !== '动作' || !hasLora) counts[k]++;
    }
    if (hasLora) counts[PRESET_LORA_HEADING]++;
    if (head === PRESET_LORA_HEADING) { if (hasLora) primary.push(p); }
    else if (head !== '动作' || !hasLora) {
      if (!head || head === meta.main) primary.push(p);
      else if (meta.content.has(head)) cross.push(p);
    }
  }
  return { matches:[...primary,...cross], counts, total:seriesPool.length, seriesCounts,
    scopeCounts:{ custom:pool.filter(p=>p.userAdded).length, star:pool.filter(p=>p.starred).length, lora:pool.filter(presetHasLoraBinding).length } };
}
