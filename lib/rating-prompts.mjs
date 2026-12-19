/**
 * 分级提示词与动作池 —— 从 Anima 提示词生成器 (js/app.js) 原样移植。
 * 这是 R18+ 能正常出内容的关键：光有"允许"不够，必须给硬约束和具体动作素材。
 * 生成时间：2026-12-08T14:23:10.305Z
 */

import { ACTION_GROUPS } from './action-groups.mjs';

export const R18P_ON = 'Use ordinary all-ages content.';

export const R18_ON = 'Use ordinary all-ages content.';

export const PG13 = 'Use ordinary all-ages content.';

export const R18_OFF = 'Use ordinary all-ages content.';

export const FREE = 'Use ordinary all-ages content.';

export const POSES_R18P = [];

export const POSES_R18P_MULTI = [];

export const POSES_R18 = [];

/* ============ R18 档的插入 / 性交条目 ============
   原 POSES_R18（85 条）里插入类 = 0 条，用户选 R18 写「插入做爱」，
   物理上抽不到任何插入素材 —— 这是「写了插入却出前戏」的第一层原因。
   这里补的条目全部是「衣服还在身上、只拨开必要部分」的写法，
   正好对上 R18+ 新语义：露靠拨开，不靠脱。
   注意：这一批带搭档，只在不勾「仅角色本体」时可用。 */
export const POSES_R18_INTERCOURSE = [];

/* 明确写了性行为意图的正则：只认「真的在做」，不认前戏、不认暗示 */
export const SEX_INTENT_RE = /(插入|插进|插了|抽插|性交|做爱|做愛|交合|苟合|内射|射进去|干她|干我|操她|操我|上她|上了她|打炮|来一炮|做一次|搞她|侵入|entering her|penetrat\w*|inside her|\binsertion\b|\bintercourse\b|\bsexual intercourse\b|\bfellatio\b|\bcunnilingus\b|\bfuck(ing|ed)? her\b|\bcreampie\b|\bcock inside\b|\bpenis inside\b)/i;

/* 单人档 + 性行为意图：这是【执行方式】的选择，不是冲突，也不许拦下用户。
   勾「仅角色本体」是用户自己在 UI 上做的选择，优先级高于 idea 文本 —— 所以正确做法是
   用角色本人 + 道具把同一个行为做出来，而不是换成前戏，更不是弹窗拒绝生成。 */
export function soloSexConflict(idea, cast) {
  if (cast !== 'solo') return '';
  if (!SEX_INTENT_RE.test(String(idea || ''))) return '';
  return [
    '【单人档 · 执行方式 · 硬性】用户勾了「仅角色本体」，画面里只能有角色本人一个。',
    '  这不影响行为本身：用户写的「插入 / 性交」照样要发生，只是由她自己用道具或手指完成。',
    '  允许且必须使用的写法：dildo inside / her own fingers inside / sex machine / vibrator / riding toy /',
    '  insertion、penetration、deep、wet 这类表示「真的进去了」的标签必须出现。',
    '  绝对禁止：第二个人（1boy / 2boys / his hands / partner / 对方 / 身后的人）、以及把行为改成抚摸、亲吻、挑逗、暗示、贴得很近。',
  ].join('\n');
}


export const POSES_PG13 = [];

/* 按用户实际使用顺序补动作：单人 18、男女双人 6、一女双男 3、其余 3。
   低档随机池不放性行为；多人条目只进 R18+ 的带人数池，避免 solo 漏人。
   R18 / R18P 的补充条目已经并入数组本体，这里只保留 PG13 与 MULTI 的追加。 */
POSES_PG13.push(
  'standing before mirror, adjusting three bandaids, one hand holding a ribbon at her hip',
  'sitting on bed edge, pasties and thighhighs, leaning back on her own hands, looking over shoulder',
  'standing in shower, thick steam covering chest and crotch, hand pressed to wet wall',
  'turning beside full-length mirror, sheer robe slipping off one shoulder, body stickers in place',
  'kneeling on sofa, ribbon across chest, one hand gathering loose fabric over her lap',
  'stepping out of bath, opaque foam covering chest and lap, one foot on bath mat',
);


export const RATING_BLOCKS = {
  r18p: R18P_ON,
  r18: R18_ON,
  pg13: PG13,
  sfw: R18_OFF,
  none: FREE || '',
};

export function ratingBlockFor(key) {
  return RATING_BLOCKS[String(key || 'sfw')] ?? RATING_BLOCKS.sfw;
}


/* 明确的"穿的/戴的"：勾了忽略角色服装就剔除 */
export const CLOTH_HARD_RE = /(uniform|serafuku|sailor collar|skirt|dress|shirt|blouse|sweater|cardigan|jacket|coat|hoodie|apron|camisole|tank top|crop top|vest|thighhighs|pantyhose|stockings|tights|leggings|socks|shoes|boots|sandals|heels|high heels|pumps|swimsuit|bikini|leotard|bodysuit|plugsuit|spacesuit|bra|panties|underwear|lingerie|corset|kimono|yukata|obi|necktie|ascot|belt|shorts|pants|jeans|gloves|mittens|gauntlets|gauntlet|vambrace|armor|armour|pauldron|greave|cuirass|leotard|bodysuit|plugsuit|scarf|buruma|gym uniform|sarong|pelvis towel|strapless|backless|halterneck|off shoulder|tube top|fur trim|faux fur|ornament|anklet|necklace|earrings|bracelet|choker|hairpin|tiara|crown|veil|cape|cloak|shawl|mantle|armor|harness|garter|suspenders|bodice|petticoat|underskirt|detached sleeves|leg ring|thigh ring|toe ring|markings|glowing gem|red gem|body markings|headphones|earphones|goggles|sunglasses|eyepatch|outfit|fashion|clothes|qipao|pareo|uniform|beanie|knit hat|nightcap|headwear|kneehighs|legwear|leg warmers|anklet|thigh strap|thigh ring|leg ring|footwear|sneakers|loafers|print|lettering|zigzag|plaid|floral|striped|bow|ribbon|chain|pendant|jewelry|tassel|tassels|bracelet|necklace|earrings|choker|hairpin|tiara|crown|veil|glasses|eyewear|lining|frills|frill|trim|sleeves|sleeve|collar|cuff|cuffs|strap|harness|garter|suspenders|bodice|petticoat|underskirt|apron|shawl|mantle|cloak|cape|arm covers|one shoulder|off-shoulder|halterneck|tube top|fur trim|faux fur|ornament|ornaments|nightgown|hat|headwear|loungewear|homewear|sleepwear|flower|flowers|pattern|bandage|bandages|string|cord|rope)/i;

/* 配饰不算服装：眼镜/项链/耳环/发饰是角色固有特征，不该剥 */
export const ACCESSORY_RE = /(glasses|eyewear|sunglasses|monocle|contact lens|necklace|pendant|locket|earrings?|earring|bracelet|bangle|anklet|wristwatch|watch\b|hair ornament|hairpin|hairclip|hair clip|hair band|headband|choker|brooch|tiara|crown|hair flower)/i;

/* ============ 人数控制（移植自 Anima）============
   关键：勾「仅角色本体」时绝不能从多人池抽，否则模型会照着写出第二个人。 */

export const SOLO_OTHER_RE = /^(?:sex from behind|doggystyle|doggy style|missionary|cowgirl position|spitroast|double penetration|fellatio|cunnilingus|irrumatio|paizuri|titjob|spooning|from behind sex|rear entry|shaft|penis|male genital|testicles|balls|his cock|his shaft|his hands|cock|dick|1boy|2boys|3boys|4boys|multiple boys|1other|2others|multiple others|multiple girls|2girls|3girls|4girls|other girl|other boy|extra girl|extra boy|extra person|passersby|passerby|bystander|bystanders|crowd|people|group|threesome|foursome|orgy|gangbang|group sex|hetero|couple|male|men|man|boy|boys|father|brother|stranger|strangers|onlookers|audience|spectator|spectators)$/i;

export const SOLO_OTHER_SUB_RE = /(other\s+(girl|boy|person|people|character)|background\s+people|background\s+character|people\s+in\s+background|multiple\s+(boys|girls|others)|extra\s+(girl|boy|person)|second\s+(girl|boy|person|man|woman)|another\s+(girl|boy|person|man|woman|character)|crowd|bystanders?|passersby|onlookers|spectators|surrounded\s+by|men\s+around|group\s+sex|gangbang|orgy|threesome)/i;

export const R18P_PARTNER_RE = /\b(both nude|taken from behind|his shaft|his cock|his hands|partner|2boys|3boys|multiple boys|one in front|one in mouth|spitroast|sandwiched|group sex|bukkake|double penetration|fellatio|cunnilingus|face sitting|titjob|missionary|cowgirl, riding|spooning|sitting on lap)\b/i;

/* 从一条动作串推断它属于哪个人数档；推不出来返回 ''（视作通用） */
// Use compact render tags as the source of cast numbers. No gender is inferred from a substring.
export function poseCastOf(value) {
  const text=String(value??'').toLowerCase().replace(/_/g,' ');
  const sizes={g:0,b:0};
  for(const match of text.matchAll(/\b([1-9]\d*)\s*(girls?|boys?)\b/g)) {
    const key=match[2][0];
    sizes[key]=Math.max(sizes[key],Number(match[1]));
  }
  if(!sizes.g&&/\b(?:girl|girls|woman|women)\b/.test(text)) sizes.g=1;
  if(!sizes.b&&/\b(?:boy|boys|man|men|male)\b/.test(text)) sizes.b=1;
  const g=Math.min(3,sizes.g), b=Math.min(3,sizes.b);
  if(g>=2&&b===1) return '2g1b';
  if(g===1&&b>=2) return '1g'+b+'b';
  if(b===1) return '1g1b';
  if(g>=2&&!b) return g+'g';
  if(!g&&b>=2) return b+'b';
  return '';
}

/** 按人数筛动作池。
 *  语义筛选优先：先取同人数条目，再取「不含任何人数信息」的通用条目。
 *  关键修正：同人数条目为 0 时，绝不退回整池 —— 那会把 group sex / gangbang
 *  塞给 1girl+1boy，模型照着写就多出人来。永远只返回命中的部分。
 *  n 只用来判断「够不够」，不再决定是否放弃筛选。 */
export function castFilterPoses(poses, cast, n) {
  if (!cast || cast === 'solo' || cast === 'free' || cast === 'rand') return poses;
  const hit = poses.filter(x => poseCastOf(x) === cast);
  const loose = poses.filter(x => poseCastOf(x) === '');
  /* 先剔掉明确属于别的人数档（1girl 2boys 这类），它们对本档有害 */
  const merged = hit.concat(loose);
  if (merged.length >= (n || 1)) return merged;
  /* 不够也不回退整池。命中几条就几条，剩下的交给调用方少注入。 */
  return merged;
}

/**
 * 按分级 + 人数抽 n 条动作参考。
 * allowMulti = 用户没勾「仅角色本体」。
 * 只从对应池抽，两边不混合 —— 这是 Anima 的原设计，混了就必出多人。
 */
/* 深入条目识别：真的在做，不是只露
   R18 档的 wantHard 配额靠「自慰 / 私处展示」来喂，不靠精液事后类（那属 R18+） */
const POSE_HARD_RE = /\b(pussy|vagina|nipple|areola|clitoris|penetrat|insert|inside|deep|fuck|sex|squirt|orgasm|anal|anus|asshole|urethra)\b|fingers? (?:in|inside|buried)|her own (hand|hands|fingers?|two fingers|three fingers|thumb)|masturbation|fingering|hand between legs|dildo fully|spraying|\bpresenting\b/i;

/* 动作类型分区：同一批素材里不允许同一类型占超额，
   避免「三步都是 her own fingers inside」。分区只做去重，不偏向新内容。 */
const ACTION_TYPE_BUCKETS = [
  ['bind', /shibari|suspended|bound|tied|handcuff|spreader bar|rope harness|blindfold|leash/i],
  ['show', /spread(ing)? (her )?pussy|pussy spread|pussy (focus|visible)|crotch focus|presenting|\banus\b|pulling herself open|upskirt|from below between/i],
  ['toy', /\b(dildo|vibrator|sex toy|fucking machine|sex machine|anal beads|suction cup|candle wax|ice cube)\b/i],
  ['hand', /her own (hand|hands|fingers?|two fingers|three fingers|thumb)|masturbation|fingering|\bfist\b/i],
];

export function actionTypeOf(str) {
  const t = String(str || '');
  for (const [k, re] of ACTION_TYPE_BUCKETS) if (re.test(t)) return k;
  return 'other';
}

/* 单人三档按核心动作分组后抽样：先抽不同的组，再在组内抽一条。
   这样大组不会因为条目多而压过单条组；同批优先不重复组。 */
const GROUP_LOOKUP = Object.fromEntries(
  Object.entries(ACTION_GROUPS).map(([rating, groups]) => [rating, {
    groups,
    byItem: new Map(groups.flatMap(g => g.items.map(item => [item, g]))),
  }])
);
function shuffleGroupList(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
function pickOneGroupItem(list) {
  return list[Math.floor(Math.random() * list.length)];
}
function sampleGroupedPoses(pool, rating, n, wantHard) {
  const cfg = GROUP_LOOKUP[rating];
  if (!cfg || !n) return null;
  const poolSet = new Set(pool);
  if (!pool.every(x => cfg.byItem.has(x))) return null;
  const eligible = [];
  for (const g of cfg.groups) {
    const items = g.items.filter(x => poolSet.has(x));
    if (!items.length) continue;
    eligible.push({
      id: g.id,
      items,
      hard: items.filter(x => POSE_HARD_RE.test(x)),
      soft: items.filter(x => !POSE_HARD_RE.test(x)),
    });
  }
  if (!eligible.length || n > eligible.length) return null;
  if (wantHard > eligible.filter(g => g.hard.length).length) return null;

  const shuffled = shuffleGroupList(eligible.slice());
  const pickedGroups = shuffled.slice(0, n);
  const remainingGroups = shuffled.slice(n);

  /* 先保证抽到的组里能凑够 R18+ 的硬性配额，再决定组内取哪条。 */
  while (pickedGroups.filter(g => g.hard.length).length < wantHard) {
    const softOnly = [];
    pickedGroups.forEach((g, i) => { if (!g.hard.length) softOnly.push(i); });
    const hardUnused = [];
    remainingGroups.forEach((g, i) => { if (g.hard.length) hardUnused.push(i); });
    if (!softOnly.length || !hardUnused.length) return null;
    const oi = pickOneGroupItem(softOnly);
    const ni = pickOneGroupItem(hardUnused);
    [pickedGroups[oi], remainingGroups[ni]] = [remainingGroups[ni], pickedGroups[oi]];
  }

  const forcedHard = pickedGroups.filter(g => g.hard.length && !g.soft.length).length;
  const needHard = Math.max(0, wantHard - forcedHard);
  const mixed = [];
  pickedGroups.forEach((g, i) => { if (g.hard.length && g.soft.length) mixed.push(i); });
  shuffleGroupList(mixed);
  const hardChoice = new Set(mixed.slice(0, Math.min(needHard, mixed.length)));

  /* 组内选择时保留原有的动作类型上限意识，但不会突破组级去重。 */
  const maxPerType = Math.max(2, Math.ceil(n * 0.5));
  const capOf = t => t === 'other' ? Infinity : maxPerType;
  const typeCount = {};
  const pickFrom = (list) => {
    const open = list.filter(x => (typeCount[actionTypeOf(x)] || 0) < capOf(actionTypeOf(x)));
    const chosen = pickOneGroupItem(open.length ? open : list);
    const t = actionTypeOf(chosen);
    typeCount[t] = (typeCount[t] || 0) + 1;
    return chosen;
  };

  const picked = pickedGroups.map((g, i) => {
    if (g.hard.length && !g.soft.length) return pickFrom(g.hard);
    if (!g.hard.length) return pickFrom(g.items);
    if (hardChoice.has(i)) return pickFrom(g.hard);
    return pickFrom(g.items);
  });
  if (picked.filter(x => POSE_HARD_RE.test(x)).length < wantHard) return null;
  return shuffleGroupList(picked);
}



export function samplePoses(rating, n = 6, allowMulti = false, cast = 'rand', needSex = false) {
  let pool;
  if (rating === 'r18p') {
    pool = allowMulti ? (POSES_R18P_MULTI || POSES_R18P || []).slice()
                      : (POSES_R18P || []).filter(x => !R18P_PARTNER_RE.test(x));
  } else if (rating === 'r18') {
    /* 【R18 随机池不含性行为 · 这是设计，不是缺陷】
       R18 与 R18+ 的唯一差别只在「随机抽样时允不允许抽到性行为」：
         · 随机时：R18 不抽性行为（保持裸体 / 展示 / 自慰为主），R18+ 才抽
         · 用户明确写了性行为时：两档都必须能生成，R18 也不例外
       所以这里只取 POSES_R18 原池；插入类条目在 needSex 分支里才并入。 */
    pool = (POSES_R18 || []).slice();
  } else if (rating === 'pg13') {
    pool = (POSES_PG13 || []).slice();
  } else if (rating === 'none') {
    /* 【不限档 · 全部池共享】不限档没有自己的池，随机时把所有年龄档的动作池合并抽取；
       仍遵守界面人数硬约束：allowMulti=false（仅角色本体）时在下面剔除多人标记与需搭档条目。 */
    pool = [...new Set([
      ...(POSES_PG13 || []),
      ...(POSES_R18 || []),
      ...(POSES_R18P || []),
      ...(POSES_R18P_MULTI || []),
      ...(POSES_R18_INTERCOURSE || []),
    ])];
  } else {
    return [];
  }
  /* 用户明确写了插入 / 性交：只在「真的在做」的素材里抽。
     抽不到就返回空，让调用方走「维度填空清单」而不是退回随机摆拍。
     这一步是解决「写了插入却出前戏」的关键：不许用前戏素材顶替。 */
  if (needSex) {
    /* 用户明确写了性行为 → 两档都要能生成。
       R18 的随机池里本来没有插入条目，这里按需并入（不是改池子定位，是补能力）。 */
    /* 只有不勾「仅角色本体」时才并入：INTERCOURSE 全部带 1boy，
       solo 档并进来会直接把第二个人塞进画面，违反人数硬约束。
       solo 档走下面的「没有现成条目 → 自己写」分支 + 道具路线说明。 */
    if (rating === 'r18' && allowMulti) {
      pool = pool.concat(POSES_R18_INTERCOURSE || []);
    }
    const sexPool = pool.filter(x => SEX_INTENT_RE.test(x));
    /* 【池子里没有 ≠ 不能画】返回空不是失败，是「这一格交给模型自己写」的信号，
       调用方必须转成「允许自行创造」的措辞，绝不许退回随机摆拍，也绝不许拦下用户。 */
    if (!sexPool.length) return [];
    pool = sexPool;
  }
  /* 「仅角色本体」是界面硬约束：不限档共享所有池，但不能把多人或需要搭档的词塞进单人卡。 */
  if (rating === 'none' && !allowMulti) pool = pool.filter(x => poseCastOf(x) === '' && !R18P_PARTNER_RE.test(x));
  if (allowMulti) pool = castFilterPoses(pool, cast || 'rand', n);
  if (!pool.length) return [];

  /* ===== 真·分层抽样（Anima 那套是死代码：hard 26 条 < 39 配额，
     拼回来仍是 110 条原排列，后面的均匀随机把重排全抹掉了）=====
     R18+ 保证 n 条里至少一半是「真的在做」。
     R18 不设硬配额 —— 用户没在 idea 里要求性行为时不要默认加戏，
     全池等概率抽即可，靠 POSE_HARD_RE 兜住「至少不是纯摆拍」。 */
  const wantHard = rating === 'r18p'
    ? Math.max(1, Math.round(n * 0.5))
    : 0;
  const grouped = sampleGroupedPoses(pool, rating, n, wantHard);
  if (grouped) return grouped;
  const hard = pool.filter(x => POSE_HARD_RE.test(x));
  const soft = pool.filter(x => !POSE_HARD_RE.test(x));

  function pickRandom(list, count) {
    const c = list.slice(), out = [];
    for (let i = 0; i < count && c.length; i++) {
      out.push(c.splice(Math.floor(Math.random() * c.length), 1)[0]);
    }
    return out;
  }

  /* 加权随机：直接从池里均匀抽 ＝ 板块越大越容易被抽到（大板块条目多，
     自然占比高）。抽完只做上限约束，避免「三步全是手指」，但不禁止重复。 */
  let picked;
  const hN = Math.min(wantHard, hard.length);
  picked = hard.length && soft.length ? pickRandom(hard, hN) : [];
  const fillN = Math.min(n, pool.length) - picked.length;
  if (fillN > 0) {
    const rest = pool.filter(x => !picked.includes(x));
    picked = picked.concat(pickRandom(rest, fillN));
  }

  /* 上限约束：同一动作类型最多占 maxPerType 条。
     n=3 → 2 条（允许 2+1，不许 3 条全同类）
     n=6 → 3 条（允许 3+2+1，不许 4 条以上挤在一起）
     超额的换成其他类型的随机条目，换不到就保留。 */
  const maxPerType = Math.max(2, Math.ceil(n * 0.5));
  /* other 是「没被任何分区匹配到」的兜底桶，池子里它占绝大多数（R18 池 78/85 = 91.8%）。
     给它套同类型上限，等于每轮强行替换掉 2-3 条完全正常的 other 条目，
     而替补队列里只有 hand 一类还有余额 → 自慰动作被机械地塞进每一批。
     实测（40 轮 × n=6）：other 受限时性行为占 53.3%，放开后 10.8%，贴合池内真实 14.1%。
     同时把替补从 findIndex（恒取 spare 里最靠前那条）改成随机取候选：
     原写法会让池子靠前的几条被系统性反复抽中，最高/最低偏差 40 倍 → 8 倍。 */
  const capOf = t => t === 'other' ? Infinity : maxPerType;
  const typeCount = {};
  const spare = pool.filter(x => !picked.includes(x));
  picked = picked.map(p => {
    const t = actionTypeOf(p);
    if ((typeCount[t] || 0) < capOf(t)) { typeCount[t] = (typeCount[t] || 0) + 1; return p; }
    const cands = spare.filter(x => (typeCount[actionTypeOf(x)] || 0) < capOf(actionTypeOf(x)));
    if (!cands.length) { typeCount[t] += 1; return p; }
    const alt = cands[Math.floor(Math.random() * cands.length)];
    spare.splice(spare.indexOf(alt), 1);
    const ta = actionTypeOf(alt);
    typeCount[ta] = (typeCount[ta] || 0) + 1;
    return alt;
  });

  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }

  return picked;
}

/** 人数锁定行：注入 system，硬性约束模型不许自己加人 */

/** cast 码 → 人数标签（供 shared 强制注入用） */
export const CAST_TAG_OF = {
  '1g1b': ['1girl', '1boy'],
  '1g2b': ['1girl', '2boys'],
  '1g3b': ['1girl', '3boys'],
  '2g': ['2girls'],
  '2g1b': ['2girls', '1boy'],
  '3g': ['3girls'],
  '2b': ['2boys'],
  '3b': ['3boys'],
  '2p': ['2people'],
  '3p': ['3people'],
};

/** shared 里缺人数标签就按 cast 补上；返回补好的字符串 */
export function ensureCastTags(shared, cast) {
  /* 【solo 档 · 关键补全 2026-12】
     CAST_TAG_OF 里原本没有 'solo'，于是勾「仅角色本体」时这一函数原样返回，
     全靠模型自己记得写 1girl, solo —— 实测 10 轮里 8 轮 model 根本没写。
     shared 少了 1girl, solo，模型就按「有人在场」去构图，第二个人和他的器官就是这么进来的。
     solo 档现在强制补：shared 里已有 1boy 就 1boy, solo，否则 1girl, solo。 */
  if (cast === 'solo') {
    const list = String(shared || '').split(/[,，]/).map(x => x.trim()).filter(Boolean);
    const lower = list.map(x => x.toLowerCase());
    const wantMale = lower.some(x => x === '1boy' || x === 'boy' || x === 'male');
    const want = wantMale ? ['1boy', 'solo'] : ['1girl', 'solo'];
    const CAST_TAG_RE_S = /^(\d\s*(girl|girls|boy|boys|people|person)|multiple (girls|boys)|solo|boy|girl|male|female)$/i;
    const kept = list.filter(x => !CAST_TAG_RE_S.test(x.trim()));
    const hasGirl = want.every(w => kept.some(x => x.toLowerCase() === w));
    if (hasGirl) return shared;
    return want.concat(kept).join(', ');
  }
  const want = CAST_TAG_OF[cast];
  if (!want) return shared;
  const list = String(shared || '').split(/[,，]/).map(x => x.trim()).filter(Boolean);
  const lower = list.map(x => x.toLowerCase());
  /* 已经写全了就不动 */
  const hasAll = want.every(w => lower.some(x => x === w || x === w.replace('1girl', '1girl').replace('1boy', '1boy')));
  if (hasAll) return shared;
  /* 先删掉旧的人数标签，避免 1girl,1boy 和 2boys 打架 */
  const CAST_TAG_RE = /^(\d\s*(girl|girls|boy|boys|people|person)|multiple (girls|boys)|solo)$/i;
  const kept = list.filter(x => !CAST_TAG_RE.test(x.trim()));
  /* 女性角色默认 1girl，男性角色默认 1boy —— 由 cast 决定组合 */
  const merged = want.concat(kept);
  return merged.join(', ');
}

export function castLockLines(cast, soloTag) {
  if(cast==='free') return ['阵容开放。先看用户写了谁，再按画面所需安排人物；没有第二个主体就别自行补一个。'];
  if(cast==='solo') {
    const requested=String(soloTag??'').trim();
    return requested
      ? ['角色名单固定为 '+requested+'。画中只出现名单上的角色，背景不增加人物。']
      : ['只展示一个主体。整组使用一致的单人身份，标签里写出该主体的人数词与 solo。'];
  }
  const table=new Map([
    ['1g1b',['1girl','1boy']],['2g',['2girls']],['3g',['3girls']],['1g2b',['1girl','2boys']],
    ['2g1b',['2girls','1boy']],['1g3b',['1girl','3boys']],['2b',['2boys']],['3b',['3boys']],
    ['2p',['2people']],['3p',['3people']],
  ]);
  const tags=table.get(cast);
  if(!tags) return ['使用本次已确定的人数，后续镜头保持一致。'];
  const lines=['阵容使用 '+tags.join(', ')+'。每幅画面的角色数相同，人数标签只放在共享词。'];
  if(tags.some(t=>t.includes('boy'))) lines.push('画面描述写清每个男性角色的位置或动作，不要只把他写成画外的声音。若用户选了画外或视角角色，以该设置为准。');
  return lines;
}

/** 兜底清理：从 tags 里删掉模型自己编出来的第三方人物 */
export function soloCleanTags(tags, allowPartyCount = 1) {
  const n = Number(allowPartyCount) || 1;
  const out = [];
  for (const t of tags || []) {
    const raw = String(t == null ? '' : t);
    const k = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!k) continue;
    /* 多人档（n > 1）不许删人数标签和组合动作，否则池子给的多 P 素材全被砍光 */
    if (n <= 1 && SOLO_OTHER_SUB_RE.test(k)) continue;
    if (n <= 1 && PARTNER_SUB_RE.test(k)) continue;
    /* solo 档：中文男性器官 / 第三人称也要在 tags 层删掉（不只管描述层）。
       「假阳具」「道具」是允许的，所以先排除含「假」「道具」「玩具」的条目。 */
    if (n <= 1 && /(阴茎|肉棒|鸡巴|龟头|男根|睾丸|精液射入|他的|男人的|男方)/.test(raw)
        && !/(假阳具|玩具|道具|fake)/.test(raw)) continue;
    if (SOLO_OTHER_RE.test(k)) {
      if (n <= 1) continue;
      if (/^(1girl|1boy|multiple girls|multiple boys)$/.test(k)) { out.push(raw); continue; }
      const m = k.match(/^(\d)(girls|boys)$/);
      if (m && Number(m[1]) <= n) { out.push(raw); continue; }
    }
    out.push(raw);
  }
  return out;
}

/* 中文第三人描写：solo 档下 diff/note 里出现这些说明模型自己加了人。
   【2026-12 补全】旧版漏了「阴茎 / 鸡巴 / 龟头 / 睾丸 / 精液 / 他的X / 男人X」等
   最常用词形，也漏了「她的腰被扣住」这类无主语但明显有第二人的写法。
   阳具 / 肉棒 这类可以做道具也可以指真人的词，用 PROP_GUARD 排除「假/玩具/道具/振动」前缀后再判。 */
export const SOLO_PROP_RE = /(假阳具|假阳器|玩具|道具|按摩棒|振动棒|震动棒|跳蛋|炮机|dildo|vibrator|sex toy|toy)/i;
export const SOLO_ZH_PARTNER_RE = /(阴茎|阴径|鸡巴|雞巴|肉柱|肉刃|龟头|龜頭|阴毛|睾丸|睾蛋|精液|射精|阳精|白浊|前列腺|对方|男性|男人|男孩|男子|男伴|男友|男优|男生|男的|男人的|男方|男生的|旁人|路人|群众|众人|两人|二人|三个人|另一个人|另一个(人|男|女)|别人|身后的人|面前的人|身旁的|被抱着|被搂住|被按住|被扣住|被顶|被揉|被舔|被摩擦|抽送|后入|插入体|插入下体|被插入|插进她|插着她|从后方|从身后|扶着她的腰|扣住她的腰|按住她的|捏着她的|扣着她的|搂着她的|抱着她的|吻着她的|贴在她的|骑乘着被|跨坐(男人|男生|他)|坐(男人|男生|他)身上|两具身体|身体交缠|肉体交缠|被人|他的|她被他|他把她|双手扶着她的)/;

/** 判断一个分句里的「阳具 / 肉棒」到底是道具还是真人。
 *  返回 true = 含有真人阳具（该删）；false = 只涉及道具或没提到。 */
export function hasRealPhallus(seg) {
  const s = String(seg || '');
  if (!/(阳具|肉棒|阴茎|鸡巴|龟头)/.test(s)) return false;
  /* 出现道具限定词 → 视为道具，整句放行（不能把用户要的假阳具一起删掉） */
  if (SOLO_PROP_RE.test(s)) {
    /* 但仍要检查有没有「他的阳具」这种真人归属 */
    if (/(他的|男的|男人的|对方的|真人的)\s*(阳具|肉棒|阴茎|鸡巴|龟头)/.test(s)) return true;
    return false;
  }
  /* 无道具词，且出现了「他 / 男的 / 男方」等归属 → 真人 */
  if (/(他的|男的|男人的|男人的|对方的|男方|男性)\s*(阳具|肉棒|阴茎|鸡巴|龟头)/.test(s)) return true;
  /* 光秃秃一根「肉棒 / 阴茎」→ 在 solo 档只能是模型自己加进来的真人器官 */
  if (/(阴茎|鸡巴|龟头|肉棒)/.test(s)) return true;
  /* 只说「阳具」但没说是假的 → 按真人处理（保守，solo 档宁可少一条描述） */
  return /阳具/.test(s);
}

/** 标题类短文本（beat / name）的 solo 清理。
 *  soloCleanText 的兜底句太长，塞进 12-20 字的标题会溢出，所以这里单独一支：
 *  只删含第二人的分句，删空了就回一个短的安全标题，不回吐原文。 */
export function soloCleanTitle(text, cast) {
  if (cast !== 'solo') return String(text || '');
  const raw = String(text || '').trim();
  if (!raw) return '';
  const parts = raw.split(/([，,；;。·、])/);
  let out = '';
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (/^[，,；;。·、]$/.test(seg)) { out += seg; continue; }
    if (hasRealPhallus(seg)) continue;
    if (SOLO_ZH_PARTNER_RE.test(seg)) continue;
    out += seg;
  }
  out = out.replace(/[，,；;·、]{2,}/g, '·').replace(/^[，,；;。·、]+/, '').replace(/[，,；;·、]+$/, '').trim();
  return out || '角色本人·独自完成·局部特写';
}

/** 清理 diff / note 里的第三人描写：整句删掉含第三人描述的分句。
 *  【2026-12 关键修复】旧版最后一行是 `return out || raw` —— 一旦整句都被判为含第二人，
 *  就把【原始的、未清理的】整段还回去，等于清理白做（实测 diff 里的「后入」就是这么漏出去的）。
 *  solo 档现在改为：全删空时返回一句安全的中性描述，绝不再回吐 raw。
 *  非 solo 档第一行就 return，逐字节不变。 */
export function soloCleanText(text, cast) {
  if (cast !== 'solo') return String(text || '');
  const raw = String(text || '').trim();
  if (!raw) return '';
  const parts = raw.split(/([，,；;。])/);
  let out = '';
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (/^[，,；;。]$/.test(seg)) { out += seg; continue; }
    /* 阳具 / 肉棒 / 阴茎：先判道具还是真人。假阳具 / dildo / 玩具 一律保留 */
    if (hasRealPhallus(seg)) { continue; }
    if (SOLO_ZH_PARTNER_RE.test(seg)) { continue; }
    out += seg;
  }
  out = out.replace(/[，,；;]{2,}/g, '，').replace(/^[，,；;。]+/, '').replace(/[，,；;]+$/, '').trim();
  /* 全被删空 → 给一句绝不含第二人的中性描述，绝不回吐 raw */
  return out || '角色本人在画面中央，动作由她自己完成，光线沿身体轮廓铺开';
}

/* 英文第三人描写：solo 档下 note 里出现这些说明模型自己加了人。
   【2026-12 补全】补 penis / cock / shaft / glans / testicles / balls / semen /
   male <任意部位> / his <任意名词> / man / men / boy / boys —— 与 PARTNER_SUB_RE 同口径。
   注意：dildo / vibrator / toy / strap-on 是【道具】，一律不在本表内，保证 solo 道具路线不被误删。 */
export const SOLO_EN_PARTNER_RE = /\b(the man|a man|men|man|boys?|male|penis|penises|phallus|glans|foreskin|testicles?|scrotum|semen|balls|cock|dick|shaft|male (hand|hands|arm|arms|torso|chest|body|shoulders?|hips?|organ|genitals?)|his \w+|he (thrusts|pushes|holds|grips|slides|enters|pounds|fucks|knees|kneels)|behind (her|him)|someone|another (man|person|guy)|partner|second (man|person)|two (men|people)|they|their|them|together)\b/i;

/** 清理英文 note 里的第三人描写。
 *  与 soloCleanText 同款：全删空时不再回吐原文（原来返回 '' 是对的，这里保持并加保护）。 */
export function soloCleanEnText(text, cast) {
  if (cast !== 'solo') return String(text || '');
  const raw = String(text || '');
  const parts = raw.split(/([.;!?])/);
  let out = '';
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (/^[.;!?]$/.test(seg)) { out += seg; continue; }
    if (SOLO_EN_PARTNER_RE.test(seg)) { continue; }
    out += seg;
  }
  out = out.replace(/\s{2,}/g, ' ').replace(/^[\s.;!?]+/, '').replace(/[\s.;!?]+$/, '').trim();
  return out || '';
}

/* 子串匹配：tag 里任何位置出现就整条剔除（处理 "penis in pussy" 这类组合词）
   【solo 硬约束补全 · 2026-12】旧版只覆盖了 penis/cock/his cock 等少数写法，
   实测漏掉 glans / foreskin / balls / semen / cum inside / male hand / male torso /
   male body / his <任意名词> / man / men / boy / boys —— 这些正是模型写第二个人时
   最常用的词形，漏一条就等于留下一根真阳具。下面按「男性器官 / 男性身体部位 /
   男性整体身份 / 双人关系」四组补全，并显式保护女性安全的 cum on breasts / cum on body。 */
export const PARTNER_SUB_RE = /(^|\b|\s)(penis|penises|phallus|phallic|glans|foreskin|male genital|male genitals|male organ|male hand|male hands|male arm|male arms|male torso|male chest|male body|male shoulder|male shoulders|male hips|male pubic hair|testicle|testicles|testicular|scrotum|ballsack|ball sack|semen|his cock|his shaft|his dick|his penis|his balls|his semen|his cum|his hands|his hand|his hips|his body|his arm|his arms|his chest|his fingers|his finger|his tongue|his mouth|his face|his lips|his waist|his thighs|his shoulders|his neck|his back|his head|his gaze|his breath|his \w+|shaft|cock|dick|sex from behind|doggystyle|doggy style|missionary|cowgirl position|spitroast|double penetration|fellatio|irrumatio|paizuri|titjob|spooning|rear entry|being penetrated|from behind sex|cum in pussy|cum inside|cum in her|multiple boys|multiple men|multiple girls|2boys|3boys|2girls|3girls|1boy|2men|two men|men around|group sex|gangbang|orgy|threesome|bukkake|creampie from|sitting on lap|held by|hand on her hip|hands on her waist|man|men|boy|boys|male|they|them|their)(\b|\s|$)/i;

/* solo 档 + 性行为：这些标签是「两个人的体位」，一个人做不了，
   必须在 solo 档改写成她自己 + 道具的等价写法（行为本身不降级）。 */
export const DUO_SEX_TAG_RE = /\b(standing sex|vaginal|girl on top|cowgirl position|reverse cowgirl|missionary|doggystyle|doggy style|spooning|face to face|sitting on lap|on lap|straddling|mating press|legs over his shoulders|from behind|rear entry|suspended congress|lotus position|standing missionary|against wall sex|wall sex|carry sex|upright straddle|hugging while sex|sex from behind|fellatio|oral|irrumatio|paizuri|titjob|deepthroat|blowjob|cunnilingus|face sitting|held legs|legs held|holding her legs)\b/i;

/* 改写表：不是删除，是换成本人独立完成的同强度写法 */
export const SOLO_SEX_REWRITE = {};

/* 保底：这组标签在 solo 档必须能被自慰/道具词替代，一个都不能留 */
export const SOLO_SEX_KEEP_RE = /\b(sex|insertion|penetrat\w*|inside|deep|wet|pussy|nipples?|areola|clitoris|nsfw|uncensored|no mosaic)\b/i;

/** solo 档 + 性行为：把搭档体位改写成本人独立完成，行为强度不降。
 *  返回 { tags, changed } —— changed 为 true 表示确实改写过。 */
export function coerceSoloSexTags(tags, cast, wantSex) {
  const list = Array.isArray(tags) ? tags.slice() : [];
  if (cast !== 'solo' || !wantSex) return { tags: list, changed: false };
  let changed = false;
  const out = [];
  for (const raw of list) {
    const t = String(raw);
    if (!DUO_SEX_TAG_RE.test(t)) { out.push(t); continue; }
    changed = true;
    /* 找第一条命中的改写规则；整条替换成 solo 等价写法 */
    const hit = SOLO_SEX_REWRITE.find(([re]) => re.test(t));
    if (hit) out.push(...hit[1].split(',').map(x => x.trim()).filter(Boolean));
    /* 找不到规则就整条丢掉（宁可少一条，也不许留第二个人） */
  }
  /* 改写后如果连「真的进去了」的意思都没了，补一条最中性的 */
  if (changed && !out.some(t => SOLO_SEX_KEEP_RE.test(String(t)))) {
    out.push('masturbation', 'her own fingers inside', 'insertion');
  }
  return { tags: [...new Set(out)], changed };
}

/* ============ solo 档 · 道具插入路线保底 ============
   User 定的验收标准：「仅角色本体 + 写交合处/插入」要出的是
   【她的下体 + 插入的假阳具，没有男性身体】。
   所以清理掉第二个人之后，画面里必须还留着「有东西插进去」这件事，
   否则就是一张空白帧 —— 删词成功、出图失败，同样算 bug。
   本函数只做【补】不做删：
     · 已有 dildo / vibrator / insertion / penetration 之类 → 什么都不动
     · 一个都没有 → 按机位补一条「假阳具 + 插入 + 她的下体 + 她的手」
   非 solo 档第一行 return，逐字节不变。 */
const SOLO_PROP_PRESENT_RE = /\b(dildo|dildos|vibrator|sex toy|sex toys|fucking machine|sex machine|anal beads|strap-?on|sybian|magic wand|toy|insertion|penetrat\w*|inside|deep|being penetrated)\b/i;
const SOLO_PROP_ROUTES = {};
let __soloPropCursor = Math.floor(Math.random() * 997);

export function ensureSoloPropRoute(tags, cast, wantSex) {
  const list = Array.isArray(tags) ? tags.slice() : [];
  if (cast !== 'solo' || !wantSex) return list;
  const txt = list.join(' , ');
  if (SOLO_PROP_PRESENT_RE.test(txt)) return list;
  const route = SOLO_PROP_ROUTES[__soloPropCursor % SOLO_PROP_ROUTES.length];
  __soloPropCursor = (__soloPropCursor + 1) % SOLO_PROP_ROUTES.length;
  const add = String(route).split(',').map(x => x.trim()).filter(Boolean)
    .filter(t => !list.some(x => String(x).toLowerCase() === t.toLowerCase()));
  return [...list, ...add];
}

/* PG13/SFW 遮挡组合包 · 每组四维度齐全（上身 / 下身 / 小物或介质 / 机位）
   单条 tag 打不过 uncensored 这类高权重词，必须四条同时塞进 tags。
   CFG=1 时负向无效，遮挡只能靠正向叠加。 */
export const COVER_PACKS_PG13 = [];


/* 构图 → 遮挡绑定：构图全部保留，出现时自动补遮挡 */
export const POSE_COVER_BIND = {};

/* 顺序轮转 + 每次随机起点：保证同批多步之间不重复，跨请求也不会总出同一组 */
let __coverCursor = Math.floor(Math.random() * 1000);
/* 场景判定：组合包必须匹配当前场景，否则会出现「便利店里泡温泉」 */
const BATH_RE = /浴室|淋浴|温泉|桑拿|澡堂|花洒|bath|shower|onsen|sauna|spa|hot spring|tub|steam/i;
const POOL_RE = /泳池|水|海边|pool|water|swim/i;
const OUTDOOR_RE = /室外|户外|街|路|林|山|田|海|沙滩|草地|forest|street|field|beach|mountain|outdoor|park|garden|jungle|meadow/i;

function whereOk(pack, sceneText) {
  if (!pack.where) return true;
  const t = String(sceneText || '');
  if (pack.where === 'bath') return BATH_RE.test(t);
  if (pack.where === 'pool') return POOL_RE.test(t);
  if (pack.where === 'outdoor') return OUTDOOR_RE.test(t);
  return true;
}

export function sampleCoverPack(n = 1, hairLen = 'unknown', sceneText = '') {
  let pool = COVER_PACKS_PG13.filter(p => !(p.longHairOnly && hairLen === 'short'));
  const fits = pool.filter(p => whereOk(p, sceneText));
  /* 场景匹配的优先；若一个都不匹配，退回纯通用包 */
  pool = fits.length ? fits : pool.filter(p => !p.where);
  if (!pool.length) return [];
  const out = [];
  for (let i = 0; i < Math.min(n, pool.length); i++) {
    out.push(pool[(__coverCursor + i) % pool.length]);
  }
  __coverCursor = (__coverCursor + n) % pool.length;
  return out;
}

export function bindPoseCover(tags) {
  const lower = tags.map(t => String(t).toLowerCase());
  const add = [];
  for (const rule of POSE_COVER_BIND) {
    if (lower.some(t => rule.pose.test(t))) add.push(...rule.add);
  }
  return [...new Set(add)];
}

/* 硬遮挡：只有不透明、贴身的物件才能真挡住乳头与私处。
   蒸汽 / 水花 / 雨幕 / 纱帘 这类透明或流动介质只能做氛围，不能单独指望。 */
export const HARD_COVER_RE = /\b(bandaid|pasties|sticker|nipple tape|tape across|ribbon across chest|body chain|bandage wrapped|sheet covering chest|sheet wrapped around hips|towel wrapped around chest|towel covering lap|pillow hugged against chest|leaves covering chest|large leaves covering crotch|petals on chest)\b/i;

/* ============ 情趣服装池 · 36 组 ============
   R18 / R18+ 的「自由 / 不限制」从这里随机抽一组。
   每组 3~5 个标签，覆盖「主件 + 材质 + 下装状态 + 机位」，单标签打不过原服装词。 */
export const EROTIC_WEAR_PACKS = [];


let __eroticCursor = Math.floor(Math.random() * 997);
export function sampleEroticWear(n = 1) {
  const pool = EROTIC_WEAR_PACKS;
  if (!pool.length) return [];
  const out = [];
  for (let i = 0; i < Math.min(n, pool.length); i++) out.push(pool[(__eroticCursor + i) % pool.length]);
  __eroticCursor = (__eroticCursor + n) % pool.length;
  return out;
}

/* ============ 场景 → 服装 ============ */
/* 37 个精确组 + 3 个保底组 = 40 组。顺序 = 优先级（Array.find 取第一个命中）。
   前 37 组覆盖 5 个场景池的全部 130 条，零命中为 0。
   正则一律带 i 标志、中英双语、含同义词；英文词该加 \b 的加 \b（spa≠space、inn≠kitchen、moon≠moonlit 已处理）。 */
export const SCENE_OUTFITS = [
  /* 顺序 = 优先级。Array.find 取第一个命中，越具体的组越靠前。
     这 37 组覆盖 5 个场景池的全部 130 条，零命中为 0。
     另有 3 层保底（室内通用 / 室外通用 / 场景中性）由 SCENE_OUTFIT_FALLBACKS 提供，
     sampleOutfit 的 scene 模式按「精确组 → 宽泛组 → 中性组」兜底，绝不再退回 OUTFIT_FLAT 全池随机。
     正则一律带 i 标志、中英双语、含同义词；英文词该加 \b 的加 \b，避免 spa 命中 space、inn 命中 kitchen。 */
  { name: '泳池海边', re: /泳池|游泳池|游泳|跳台|跳板|水着|海边|沙滩|礁石|防波堤|浪花|浅浪|水上乐园|swimming pool|poolside|private pool|rooftop pool|beach|seaside|shore|surf|diving board|water park/i,
    sfw: [
      ['one-piece swimsuit', 'swim cap', 'goggles'],
      ['bikini', 'beach hat', 'sunglasses'],
      ['school swimsuit', 'name tag', 'pool'],
      ['rash guard', 'board shorts', 'sandals'],
    ],
    pg13: [],
    r18: [] },
  { name: '温泉旅馆', re: /温泉旅馆|温泉私汤|私汤|温泉街|汤屋|汤池|露天风吕|ryokan|private onsen|onsen town|hot spring/i,
    sfw: [
      ['yukata', 'loose', 'slippers'],
      ['towel wrapped around body', 'wet hair', 'barefoot'],
      ['jinbei', 'uchiwa'],
      ['bathrobe', 'towel on head'],
    ],
    pg13: [],
    r18: [] },
  { name: '浴室桑拿更衣', re: /浴室|淋浴|洗澡|泡澡|浴缸|花洒|温泉|澡堂|蒸汽|更衣室|桑拿|按摩|水疗|试衣间|shower|bath|bathtub|onsen|sauna|steam|massage|\bspa\b|changing room|locker room|fitting room/i,
    sfw: [
      ['bathrobe', 'towel on head', 'barefoot'],
      ['towel wrapped around body', 'wet hair', 'barefoot'],
      ['white towel', 'bath towel', 'bare shoulders'],
      ['tank top and shorts', 'wet'],
    ],
    pg13: [],
    r18: [] },
  { name: '和风', re: /神社|和室|和风|和式|浴衣|祭典|鸟居|榻榻米|石阶|居酒屋|茶室|枯山水|花火|tatami|shoji|shrine|torii|izakaya|kimono|yukata|miko|japanese room|japanese style/i,
    sfw: [
      ['yukata', 'obi', 'geta', 'hair ornament'],
      ['kimono', 'furisode', 'tabi', 'zori'],
      ['miko outfit', 'red hakama', 'white haori'],
      ['jinbei', 'uchiwa'],
    ],
    pg13: [],
    r18: [] },
  { name: '中式', re: /中式|中国风|国风|古风|汉服|旗袍|茶楼|客栈|园林|武侠|仙侠|chinese|hanfu|cheongsam|qipao|wuxia|xianxia|chinese garden/i,
    sfw: [
      ['hanfu', 'long sleeves', 'hairpin'],
      ['cheongsam', 'embroidered', 'cloth shoes'],
      ['hanfu', 'ribbon', 'wide sleeves'],
      ['tang suit', 'frog closure', 'cloth shoes'],
    ],
    pg13: [],
    r18: [] },
  { name: '西部', re: /西部|牛仔|荒原|沙漠小镇|马厩|赏金|saloon|wild west|cowboy|western|frontier|bounty hunter/i,
    sfw: [
      ['cowboy hat', 'plaid shirt', 'jeans', 'boots'],
      ['poncho', 'gun belt', 'boots'],
      ['denim shirt', 'leather vest', 'chaps'],
      ['duster coat', 'bandana', 'spurs'],
    ],
    pg13: [],
    r18: [] },
  { name: '赛博机能', re: /赛博|义体|霓虹街|未来都市|黑客|全息|机械臂|悬浮城市|cyberpunk|cyber|neon city|hologram|augmentation|futuristic city|floating city/i,
    sfw: [
      ['techwear', 'cargo pants', 'sneakers', 'earpiece'],
      ['cyberpunk jacket', 'led trim', 'boots'],
      ['bodysuit', 'utility harness', 'goggles'],
      ['holographic suit', 'futuristic', 'leotard'],
    ],
    pg13: [],
    r18: [] },
  { name: '太空站星舰', re: /太空站|空间站|太空舱|星舰|飞船|舰桥|太空电梯|space station|space capsule|spaceship|starship|airlock|bridge console/i,
    sfw: [
      ['space suit', 'helmet under arm', 'techwear'],
      ['military bodysuit', 'utility belt', 'boots'],
      ['flight suit', 'goggles', 'gloves'],
      ['science officer uniform', 'badge', 'slacks'],
    ],
    pg13: [],
    r18: [] },
  { name: '星体深空', re: /月球|月面|火星|行星|土星|星云|环形山|小行星|陨石|宇宙|深空|星际|星海|\bmoon\b|mars|planet|saturn|nebula|asteroid|crater|deep space|outer space|starfield|milky way/i,
    sfw: [
      ['space suit', 'helmet', 'techwear'],
      ['astronaut suit', 'backpack', 'gloves'],
      ['scifi armor', 'shoulder plate', 'bodysuit'],
      ['military bodysuit', 'utility belt', 'boots'],
    ],
    pg13: [],
    r18: [] },
  { name: '抽象异空间', re: /量子|镜面|镜屋|镜像|时间裂隙|时空|虚空|异空间|维度|fractured light|quantum|mirror dimension|mirror room|time rift|\bvoid\b|dimension/i,
    sfw: [
      ['white bodysuit', 'techwear', 'barefoot'],
      ['mirror-like dress', 'silver fabric', 'leotard'],
      ['morph suit', 'geometric', 'gloves'],
      ['sheer bodysuit', 'barefoot', 'gloves'],
    ],
    pg13: [],
    r18: [] },
  { name: '深海', re: /海底|深海|水下|珊瑚|沉船|underwater|deep sea|coral|submerged|sunken/i,
    sfw: [
      ['diving suit', 'oxygen tank', 'goggles'],
      ['wetsuit', 'flippers', 'mask'],
      ['mermaid scale top', 'sheer skirt', 'barefoot'],
      ['rash guard', 'diving shorts', 'straps'],
    ],
    pg13: [],
    r18: [] },
  { name: '精灵树屋', re: /精灵树屋|精灵村|精灵部落|精灵森林|树屋|巨树|elf|elven|treehouse|tree house|giant tree/i,
    sfw: [
      ['elf dress', 'leaf ornament', 'tunic', 'long ears'],
      ['green tunic', 'leather belt', 'boots'],
      ['archer outfit', 'leather armor', 'quiver', 'hood'],
      ['floral dress', 'vine belt', 'barefoot'],
    ],
    pg13: [],
    r18: [] },
  { name: '魔王城', re: /魔王城|魔王|魔法学院|法师塔|王座|黑暗城堡|魔城|demon castle|demon lord|magic academy|dark castle|throne/i,
    sfw: [
      ['mage robe', 'pointed hat', 'staff', 'cloak'],
      ['dark armor', 'spiked pauldrons', 'cape'],
      ['black dress', 'high collar', 'gloves'],
      ['priestess robe', 'holy symbol', 'cape'],
    ],
    pg13: [],
    r18: [] },
  { name: '浮空岛云端', re: /浮空岛|浮岛|空岛|天空之城|云端|云海|热气球|floating island|sky city|above the clouds|cloud sea|hot air balloon|floating platforms/i,
    sfw: [
      ['flight jacket', 'goggles', 'scarf', 'boots'],
      ['aviator suit', 'leather cap', 'boots'],
      ['windbreaker', 'cargo pants', 'sneakers'],
      ['light dress', 'ribbon', 'sandals'],
    ],
    pg13: [],
    r18: [] },
  { name: '熔岩洞窟', re: /熔岩|火山|岩浆|洞窟|洞穴|水晶洞|矿洞|地底|龙巢|lava|volcano|magma|cave|cavern|dragon nest|mine shaft/i,
    sfw: [
      ['adventurer outfit', 'leather armor', 'boots', 'backpack'],
      ['mining gear', 'helmet lamp', 'gloves'],
      ['hooded cloak', 'lantern', 'boots'],
      ['crystal armor', 'shoulder plate', 'cape'],
    ],
    pg13: [],
    r18: [] },
  { name: '古代战场遗迹', re: /战场|古战场|遗迹|断柱|古墓|祭坛遗迹|battlefield|ancient ruins|broken columns|overgrown|ancient tomb|ruins/i,
    sfw: [
      ['knight armor', 'breastplate', 'gauntlets', 'sword'],
      ['tattered cloak', 'leather armor', 'boots'],
      ['mage robe', 'staff', 'cloak'],
      ['archer outfit', 'quiver', 'hood'],
    ],
    pg13: [],
    r18: [] },
  { name: '雪原极光', re: /雪原|雪地|雪山|冰原|冰晶|冰宫|极光|冻原|冰川|冰洞|snow|ice palace|aurora|glacier|frozen|tundra/i,
    sfw: [
      ['winter coat', 'scarf', 'gloves', 'boots'],
      ['down jacket', 'fur hat', 'snow boots'],
      ['ski suit', 'goggles', 'gloves'],
      ['white cloak', 'fur trim', 'boots'],
    ],
    pg13: [],
    r18: [] },
  { name: '沙漠神殿', re: /沙漠|沙丘|荒漠|沙暴|绿洲|金字塔|desert|dune|pyramid|oasis/i,
    sfw: [
      ['desert cloak', 'headscarf', 'sandals'],
      ['khaki shirt', 'cargo pants', 'boots'],
      ['tribal outfit', 'fur trim', 'bangles'],
      ['linen robe', 'waist sash', 'sandals'],
    ],
    pg13: [],
    r18: [] },
  { name: '教堂墓园', re: /教堂|墓园|墓地|墓碑|彩窗|彩绘玻璃|祭坛|修女|告解|church|cathedral|chapel|graveyard|cemetery|stained glass|altar|confessional|nun|priest/i,
    sfw: [
      ['nun outfit', 'rosary', 'habit'],
      ['wedding dress', 'veil', 'gloves'],
      ['priestess robe', 'cape', 'holy symbol'],
      ['black dress', 'mantilla', 'cross necklace'],
    ],
    pg13: [],
    r18: [] },
  { name: '监狱地牢', re: /监狱|牢房|地牢|牢笼|笼子|囚禁|审讯|刑房|镣铐|地下密室|密室|地下迷宫|迷宫|prison|jail|interrogation|dungeon cell|dungeon corridor|cell bars|chains/i,
    sfw: [
      ['prison uniform', 'barefoot', 'numbered tag'],
      ['ragged clothes', 'barefoot', 'chains'],
      ['orange jumpsuit', 'numbered tag', 'canvas shoes'],
      ['torn shirt', 'bare legs', 'chains'],
    ],
    pg13: [],
    r18: [] },
  { name: '医院诊所', re: /医务室|医院|诊所|病床|病房|手术|检查室|绷带|体温计|infirmary|hospital|clinic|exam room|operating room|surgical|\bward\b/i,
    sfw: [
      ['nurse outfit', 'white coat', 'stethoscope'],
      ['hospital gown', 'bare feet'],
      ['scrubs', 'sneakers'],
      ['cardigan', 'shirt', 'skirt'],
    ],
    pg13: [],
    r18: [] },
  { name: '教室校园', re: /教室|校园|学校|考场|黑板|课桌|校门|走廊|操场|文化祭|音乐教室|classroom|school|academy|lecture hall|university|hallway|music room/i,
    sfw: [
      ['school uniform', 'sailor collar', 'pleated skirt', 'loafers'],
      ['blazer', 'necktie', 'slacks', 'school bag'],
      ['cardigan', 'white shirt', 'plaid skirt', 'knee socks'],
      ['gym uniform', 'bloomers', 'towel on shoulder'],
    ],
    pg13: [],
    r18: [] },
  { name: '图书馆书店', re: /图书馆|书店|书架|旧书|阅览|library|bookstore|bookshelf|attic/i,
    sfw: [
      ['cardigan', 'white shirt', 'long skirt', 'glasses'],
      ['sweater vest', 'shirt', 'plaid skirt'],
      ['casual clothes', 'messenger bag'],
      ['turtleneck', 'wool skirt', 'tights'],
    ],
    pg13: [],
    r18: [] },
  { name: '咖啡厅', re: /咖啡|coffee|喫茶|kissaten/i,
    sfw: [
      ['casual clothes', 'jeans', 'sneakers'],
      ['dress', 'cardigan', 'flats'],
      ['white t-shirt', 'long skirt', 'sandals'],
      ['apron', 'white shirt', 'short skirt', 'pantyhose'],
    ],
    pg13: [],
    r18: [] },
  { name: '职场办公', re: /办公室|会议室|职场|办公桌|接待|前台|公司|office|meeting|company|private office/i,
    sfw: [
      ['office lady', 'pencil skirt', 'blouse', 'pumps'],
      ['suit', 'necktie', 'slacks', 'loafers'],
      ['cardigan', 'white shirt', 'midi skirt'],
      ['turtleneck', 'wide trousers', 'heels'],
    ],
    pg13: [],
    r18: [] },
  // Lighting alone is not evidence of a nightclub; require a venue or event cue.
  { name: '夜店酒吧', re: /夜店|酒吧|KTV|赌场|派对|音乐节|演唱会|俱乐部|bar counter|nightclub|karaoke|casino|party|underground club|\bclub\b/i,
    sfw: [
      ['slip dress', 'high heels', 'clutch bag'],
      ['leather jacket', 'mini skirt', 'ankle boots'],
      ['sequin top', 'wide leg pants'],
      ['party dress', 'choker', 'earrings'],
    ],
    pg13: [],
    r18: [] },
  { name: '天台屋顶', re: /天台|屋顶|楼顶|rooftop|\broof\b/i,
    sfw: [
      ['casual clothes', 'jacket', 'jeans', 'sneakers'],
      ['oversized shirt', 'shorts', 'sneakers'],
      ['windbreaker', 'cargo pants', 'boots'],
      ['denim jacket', 't-shirt', 'jeans'],
    ],
    pg13: [],
    r18: [] },
  { name: '游乐影院', re: /游乐园|摩天轮|游戏厅|街机|保龄球|台球|电竞|网咖|电影院|放映厅|影院|arcade|ferris wheel|amusement|bowling|billiards|pool hall|esports|internet cafe|cinema|theater|auditorium/i,
    sfw: [
      ['casual clothes', 'hoodie', 'jeans', 'sneakers'],
      ['jersey', 'shorts', 'sneakers', 'cap'],
      ['cardigan', 'skirt', 'flats'],
      ['oversized shirt', 'cargo pants', 'sneakers'],
    ],
    pg13: [],
    r18: [] },
  { name: '体育馆健身房', re: /健身房|体育馆|运动场|球场|跑步|哑铃|垫子|瑜伽|锻炼|gym|gymnasium|workout|stadium|yoga|running track/i,
    sfw: [
      ['sportswear', 'tank top', 'leggings', 'sneakers'],
      ['jersey', 'shorts', 'headband', 'trainers'],
      ['track jacket', 'sweatpants', 'towel'],
      ['yoga pants', 'sports bra', 'ponytail'],
    ],
    pg13: [],
    r18: [] },
  { name: '街道城市', re: /街道|街|便利店|天桥|车站|月台|地铁|巷|贩卖机|公交|夜市|摊|拉面|街头|广场|过街|convenience store|subway|bus stop|train platform|street|alley|vending machine|night market|ramen|back seat|backseat|car interior|pedestrian overpass|plaza/i,
    sfw: [
      ['casual clothes', 'jeans', 'sneakers', 'shoulder bag'],
      ['winter coat', 'scarf', 'boots'],
      ['hoodie', 'cargo pants', 'cap'],
      ['raincoat', 'umbrella', 'rain boots'],
    ],
    pg13: [],
    r18: [] },
  { name: '废墟都市', re: /废墟|废城|断壁|残垣|末日|荒废|破败|废弃|ruin|ruined|wasteland|post-apocalyptic|derelict|abandoned|overgrown/i,
    sfw: [
      ['torn jacket', 'cargo pants', 'boots', 'scarf'],
      ['survival gear', 'backpack', 'gas mask'],
      ['ragged clothes', 'boots', 'goggles'],
      ['poncho', 'cargo pants', 'sneakers'],
    ],
    pg13: [],
    r18: [] },
  { name: '工业仓储', re: /集装箱|货架|仓库|工厂|停车场|车库|工地|管道|warehouse|factory|shipping container|parking garage|garage|construction|shelving|cargo/i,
    sfw: [
      ['work clothes', 'cargo pants', 'work boots', 'gloves'],
      ['coverall', 'utility belt', 'boots'],
      ['denim jacket', 'jeans', 'boots'],
      ['hi-vis vest', 'helmet', 'work boots'],
    ],
    pg13: [],
    r18: [] },
  { name: '户外自然', re: /森林|树林|竹林|草甸|草原|湖畔|湖边|薰衣草|瀑布|沼泽|巨树|萤火虫|公园|花园|温室|花房|园艺|工具棚|蘑菇|forest|woods|meadow|lake|lavender|waterfall|swamp|marsh|park bench|garden|greenhouse|garden shed|windmill|mushroom|firefly/i,
    sfw: [
      ['hiking gear', 'backpack', 'boots', 'windbreaker'],
      ['outdoor clothes', 'flannel shirt', 'cargo pants'],
      ['camping outfit', 'beanie', 'puffer jacket'],
      ['gardening apron', 'gloves', 'rubber boots'],
    ],
    pg13: [],
    r18: [] },
  { name: '荒野营地', re: /营地|篝火|露营|兽人|帐篷|camp|bonfire|orc|tent|wilderness/i,
    sfw: [
      ['camping outfit', 'beanie', 'puffer jacket', 'boots'],
      ['outdoor clothes', 'flannel shirt', 'cargo pants'],
      ['tribal outfit', 'fur trim', 'boots'],
      ['poncho', 'blanket', 'boots'],
    ],
    pg13: [],
    r18: [] },
  { name: '居家室内', re: /公寓|客厅|卧室|厨房|沙发|玄关|阳台|洗衣|衣柜|家居|家里|床|落地窗|壁炉|apartment|entryway|living room|bedroom|kitchen|sofa|balcony|laundry|laundromat|floor to ceiling window|fireplace|\bhome\b/i,
    sfw: [
      ['pajamas', 'bedhead', 'barefoot'],
      ['loungewear', 'hoodie', 'sweatpants'],
      ['oversized shirt', 'shorts'],
      ['apron', 'casual clothes', 'cooking'],
    ],
    pg13: [],
    r18: [] },
  { name: '旅馆酒店', re: /情人旅馆|汽车旅馆|旅馆|酒店|motel|love hotel|hotel|\binn\b|lodging/i,
    sfw: [
      ['bathrobe', 'slippers', 'wet hair'],
      ['casual clothes', 'jacket', 'jeans'],
      ['pajamas', 'sitting on bed'],
      ['towel wrapped', 'wet hair', 'barefoot'],
    ],
    pg13: [],
    r18: [] },
  { name: '舞台演出', re: /舞台|剧场|戏台|走秀|表演|演出|聚光灯|后台|stage|performance|runway|spotlight|backstage/i,
    sfw: [
      ['stage costume', 'sequin', 'high heels'],
      ['dance leotard', 'tutu', 'tights', 'ballet shoes'],
      ['idol costume', 'frilled skirt', 'boots'],
      ['black stage dress', 'gloves', 'choker'],
    ],
    pg13: [],
    r18: [] }
];



/* 室内 / 室外宽泛判定：只服务第二层保底，不参与精确组匹配。
   两表都命中时取原文里出现更早的那个（与 probeScene 同一套判定思路）。 */
const OUTFIT_SCENE_INDOOR_RE = /室内|屋内|房间|卧室|客厅|厨房|浴室|卫生间|洗手间|厕所|公厕|隔间|淋浴|浴缸|试衣间|更衣室|车厢|地铁|公交|车内|后座|书房|储藏室|地下室|仓库|阁楼|走廊|玄关|教室|办公室|图书馆|咖啡|餐厅|酒店|旅馆|体育馆|健身房|商场|车站|机场|电梯|楼梯|酒吧|教堂|医务室|诊所|病房|手术|审讯|牢|笼子|放映|影院|温泉|澡堂|桑拿|indoor|indoors|\broom\b|interior|\bkitchen\b|\bbathroom\b|\bclassroom\b|\boffice\b|\blibrary\b|\bhotel\b|\bmotel\b|\bgym\b|\bbasement\b|\battic\b|\bhallway\b|\blobby\b|\bcorridor\b|\bauditorium\b|\btheater\b|\bcinema\b|\bdungeon\b|\bcell\b|\bsauna\b|\bcapsule\b|\bcabin\b/i;

const OUTFIT_SCENE_OUTDOOR_RE = /户外|室外|野外|天台|屋顶|楼顶|街道|马路|街头|巷|广场|公园|草地|草坪|森林|树林|山|田野|花田|沙滩|海边|海岸|湖畔|河边|泳池|码头|桥|停车场|工地|废墟|雪原|雪地|沙漠|荒野|营地|露营|战场|遗迹|庭院|院子|阳台|月台|站台|outdoor|outdoors|\brooftop\b|\bstreet\b|\balley\b|\bplaza\b|\bpark\b|\bforest\b|\bmountain\b|\bfield\b|\bmeadow\b|\bbeach\b|\bshore\b|\blake\b|\briver\b|\bpool\b|\bbridge\b|\bpier\b|\bdock\b|\bparking\b|\bconstruction\b|\bruins\b|\bsnow\b|\bdesert\b|\bwilderness\b|\bcamp\b|\bbattlefield\b|\bcourtyard\b|\bbalcony\b|\bplatform\b|\bgarden\b|\bsky\b|\bcloud\b/i;

/* ============ 三层保底 · 宽泛组与中性组 ============
   scene 模式兜底顺序：精确组（上面 37 组）→ 室内 / 室外宽泛组 → 场景中性通用组。
   三层永远有货，所以 scene 模式不会再退回 OUTFIT_FLAT 全池随机。
   OUTFIT_FLAT 本身一个字节都不动 —— 它只服务「预设库 / 纯随机」策略。 */
export const SCENE_OUTFIT_FALLBACKS = [
  { name: '室内通用', re: OUTFIT_SCENE_INDOOR_RE,
    sfw: [
      ['casual clothes', 'jeans', 'sneakers'],
      ['cardigan', 'white shirt', 'midi skirt'],
      ['t-shirt and shorts', 'messy hair'],
      ['sweater', 'long skirt', 'tights'],
    ],
    pg13: [],
    r18: [] },
  { name: '室外通用', re: OUTFIT_SCENE_OUTDOOR_RE,
    sfw: [
      ['denim jacket', 'jeans', 'sneakers'],
      ['winter coat', 'scarf', 'boots'],
      ['hoodie', 'cargo pants', 'cap'],
      ['windbreaker', 'compression tights', 'trainers'],
    ],
    pg13: [],
    r18: [] },
  { name: '场景中性', re: /[\s\S]*/,
    sfw: [
      ['white t-shirt', 'jeans'],
      ['oversized shirt', 'shorts'],
      ['knit sweater', 'long skirt'],
      ['hoodie', 'cargo pants'],
    ],
    pg13: [],
    r18: [] },
];

export const OUTFIT_FLAT = {
  sfw: [
    ['school uniform', 'sailor collar', 'pleated skirt', 'loafers'],
    ['casual clothes', 'hoodie', 'jeans', 'sneakers'],
    ['sportswear', 'jersey', 'shorts', 'track shoes'],
    ['cardigan', 'white shirt', 'plaid skirt', 'knee socks'],
    ['blazer', 'necktie', 'slacks', 'school bag'],
    ['gym uniform', 'bloomers', 'towel on shoulder'],
    ['winter coat', 'scarf', 'wool skirt', 'boots'],
    ['sportswear', 'tank top', 'leggings', 'sneakers'],
    ['jersey', 'shorts', 'headband', 'trainers'],
    ['track jacket', 'sweatpants', 'towel'],
    ['yoga pants', 'sports bra', 'ponytail'],
    ['basketball uniform', 'jersey number', 'sneakers'],
    ['windbreaker', 'compression tights'],
    ['one-piece swimsuit', 'swim cap', 'goggles'],
    ['bikini', 'beach hat', 'sunglasses'],
    ['school swimsuit', 'name tag', 'pool'],
    ['rash guard', 'board shorts', 'sandals'],
    ['frilled swimsuit', 'beach ball'],
    ['cover-up dress', 'straw hat', 'sandals'],
    ['towel wrapped around body', 'wet hair', 'barefoot'],
    ['yukata', 'loose', 'slippers'],
    ['bathrobe', 'towel on head'],
    ['swimsuit', 'poolside shower'],
    ['tank top and shorts', 'wet'],
    ['slip dress', 'high heels', 'clutch bag'],
    ['leather jacket', 'mini skirt', 'ankle boots'],
    ['sequin top', 'wide leg pants'],
    ['denim jacket', 'crop top', 'jeans'],
    ['collar shirt', 'necktie loose', 'vest'],
    ['party dress', 'choker', 'earrings'],
    ['office lady', 'pencil skirt', 'blouse', 'pumps'],
    ['suit', 'necktie', 'slacks', 'loafers'],
    ['cardigan', 'white shirt', 'midi skirt'],
    ['turtleneck', 'wide trousers', 'heels'],
    ['blazer', 'camisole', 'pleated skirt'],
    ['yukata', 'obi', 'geta', 'hair ornament'],
    ['kimono', 'furisode', 'tabi', 'zori'],
    ['hakama', 'ribbon', 'boots'],
    ['jinbei', 'uchiwa'],
    ['miko outfit', 'red hakama', 'white haori'],
    ['pajamas', 'bedhead', 'barefoot'],
    ['loungewear', 'hoodie', 'sweatpants'],
    ['oversized shirt', 'shorts'],
    ['apron', 'casual clothes', 'cooking'],
    ['nightgown', 'slippers'],
    ['t-shirt and shorts', 'messy hair'],
    ['casual clothes', 'jeans', 'sneakers', 'shoulder bag'],
    ['winter coat', 'scarf', 'boots'],
    ['hoodie', 'cargo pants', 'cap'],
    ['dress', 'cardigan', 'flats'],
    ['school uniform', 'school bag'],
    ['raincoat', 'umbrella', 'rain boots'],
    ['cardigan', 'white shirt', 'long skirt', 'glasses'],
    ['sweater vest', 'shirt', 'plaid skirt'],
    ['casual clothes', 'messenger bag'],
    ['turtleneck', 'wool skirt', 'tights'],
    ['nurse outfit', 'white coat', 'stethoscope'],
    ['hospital gown', 'bare feet'],
    ['cardigan', 'shirt', 'skirt'],
    ['scrubs', 'sneakers'],
    ['wedding dress', 'veil', 'gloves'],
    ['nun outfit', 'rosary', 'habit'],
    ['formal dress', 'long gloves'],
    ['priestess robe', 'cape'],
    ['hiking gear', 'backpack', 'boots', 'windbreaker'],
    ['outdoor clothes', 'flannel shirt', 'cargo pants'],
    ['camping outfit', 'beanie', 'puffer jacket'],
    ['casual clothes', 'denim jacket', 'boots'],
    ['fishing vest', 'bucket hat'],
    ['poncho', 'rain boots'],
    ['space suit', 'helmet under arm', 'techwear'],
    ['military bodysuit', 'utility belt', 'boots'],
    ['science officer uniform', 'badge', 'slacks'],
    ['flight suit', 'goggles', 'gloves'],
    ['scifi armor', 'shoulder plate', 'bodysuit'],
    ['holographic suit', 'futuristic', 'leotard'],
    ['mage robe', 'pointed hat', 'staff', 'cloak'],
    ['knight armor', 'breastplate', 'gauntlets', 'sword'],
    ['archer outfit', 'leather armor', 'quiver', 'hood'],
    ['dragon knight armor', 'cape', 'lance', 'pauldrons'],
    ['priestess robe', 'holy symbol', 'cape'],
    ['rogue outfit', 'leather straps', 'daggers', 'hood'],
    ['bard outfit', 'lute', 'feathered hat'],
    ['alchemist coat', 'goggles', 'vials'],
    ['elf dress', 'leaf ornament', 'tunic', 'long ears'],
    ['summoner robe', 'grimoire', 'circlet'],
    ['hiking gear', 'backpack', 'windbreaker', 'fantasy forest'],
    ['casual clothes', 'tunic', 'belt', 'boots'],
    ['towel wrapped', 'wet hair', 'motel'],
    ['casual clothes', 'jacket', 'jeans'],
    ['pajamas', 'sitting on bed'],
    ['bathrobe', 'slippers'],
  ],
  pg13: [],
  r18: [],
};

/* 新增服装只补各档的空白方向；PG13 的贴片同时写清上、下身遮挡。 */



let __outfitCursor = { sfw: Math.floor(Math.random() * 97), pg13: Math.floor(Math.random() * 97), r18: Math.floor(Math.random() * 97) };
// Build tier-specific automatic choices only. This is not a prompt/output filter.
const legacyUnrestrictedClothes = new Map();
const pg13OutlineExtras = /(?!) /;
for (const group of [...SCENE_OUTFITS,...SCENE_OUTFIT_FALLBACKS,OUTFIT_FLAT]) {
  const old = group.pg13;
  const moved = old.filter(set=>set.some(term=>pg13OutlineExtras.test(term)));
  if (!moved.length) continue;
  legacyUnrestrictedClothes.set(group, old);
  group.pg13 = old.map(set=>set.some(term=>pg13OutlineExtras.test(term))
    ? set.filter(term=>!pg13OutlineExtras.test(term)) : set);
  const known = new Set(group.r18.map(set=>set.join(', ')));
  group.r18 = [...group.r18,...moved.filter(set=>!known.has(set.join(', ')))];
}
const __flatOutfitBags = new Map();
const outfitFamily = (tags) => {
  const text = tags.join(' ').toLowerCase();
  if (/school uniform|serafuku|sailor collar/.test(text)) return 'uniform';
  if (/swimsuit|bikini/.test(text)) return 'swimwear';
  if (/lingerie|bra\b|panties|garter|stockings|thighhighs/.test(text)) return 'underwear';
  if (/dress|gown|kimono|yukata|qipao/.test(text)) return 'dress';
  if (/bodysuit|leotard|harness/.test(text)) return 'bodysuit';
  if (/coat|jacket|blazer/.test(text)) return 'outerwear';
  if (/shirt|blouse|sweater|hoodie|top\b/.test(text)) return 'top';
  if (/robe|towel|sheet/.test(text)) return 'wrap';
  return String(tags[0] || 'other').toLowerCase();
};
function drawFlatOutfit(tier, unrestricted = false) {
  const bagKey = unrestricted ? 'none' : tier;
  let bag = __flatOutfitBags.get(bagKey);
  if (!bag) { bag = { remaining: [], lastFamily: '' }; __flatOutfitBags.set(bagKey, bag); }
  if (!bag.remaining.length) {
    const unique = new Map();
    const choices = unrestricted ? (legacyUnrestrictedClothes.get(OUTFIT_FLAT) || flatPool(tier)) : flatPool(tier);
    for (const tags of (choices.length ? choices : flatPool('sfw'))) unique.set(tags.map(t => t.toLowerCase()).sort().join('|'), tags);
    bag.remaining = [...unique.values()];
  }
  const otherFamily = bag.remaining.filter(tags => outfitFamily(tags) !== bag.lastFamily);
  const counts = new Map();
  for (const tags of bag.remaining) {
    const family = outfitFamily(tags);
    counts.set(family, (counts.get(family) || 0) + 1);
  }
  const feasible = otherFamily.filter(tags => {
    const chosenFamily = outfitFamily(tags);
    const left = bag.remaining.length - 1;
    for (const [family, count] of counts) {
      const after = count - (family === chosenFamily ? 1 : 0);
      if (after > (family === chosenFamily ? Math.floor(left / 2) : Math.ceil(left / 2))) return false;
    }
    return true;
  });
  const candidates = feasible.length ? feasible : (otherFamily.length ? otherFamily : bag.remaining);
  if (!candidates.length) return [];
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  bag.remaining.splice(bag.remaining.indexOf(chosen), 1);
  bag.lastFamily = outfitFamily(chosen);
  return [...chosen];
}
/* tierOf：把档位映射成服装池的档位层。
   「不限(none)」不等于 R18 —— 它是「用户说什么就是什么」，随机时不该被塞情趣装。
   这里把 none 映射成 pg13 层：日常向，但保留可用的擦边选择，不加露骨内容。
   （User：「不限 = 无任何限制，我说什么就是什么，既不强行加性行为，也不阻拦全裸」） */
const tierOf = (rk) => {
  const k = String(rk || 'pg13');
  if (k === 'sfw') return 'sfw';
  if (k === 'r18' || k === 'r18p') return 'r18';
  return 'pg13'; /* pg13 与 none 同层：不主动上情趣装 */
};

/* mode='scene' → 只从匹配场景的服装里抽（合理范围内随机）
   mode='random' → 不管场合，从全池抽（按档位）
   场景匹配不到 → 退回全池 */
/* R18 档把情趣内衣池并进来，打成一个均匀大池（不设人为比例） */
let __flatMerged = null;
function flatPool(tier) {
  if (tier !== 'r18') return OUTFIT_FLAT[tier] || [];
  if (!__flatMerged) {
    __flatMerged = [...(OUTFIT_FLAT.r18 || []), ...EROTIC_WEAR_PACKS.map(p => p.tags)];
  }
  return __flatMerged;
}

/* 三层保底选择器：精确组 → 室内 / 室外宽泛组 → 场景中性通用组。
   返回 { group, layer }；group 永远非空（第三层是通配组），
   所以 scene 模式永远不会落到 flatPool。 */
const [OUTFIT_FB_INDOOR, OUTFIT_FB_OUTDOOR, OUTFIT_FB_NEUTRAL] = SCENE_OUTFIT_FALLBACKS;

export function outfitGroupOf(sceneText) {
  const txt = String(sceneText || '');
  const hit = SCENE_OUTFITS.find(g => g.re.test(txt));
  if (hit) return { group: hit, layer: 'exact', name: hit.name || '' };
  const out = txt.search(OUTFIT_SCENE_OUTDOOR_RE);
  const ind = txt.search(OUTFIT_SCENE_INDOOR_RE);
  if (out >= 0 && (ind < 0 || out <= ind)) return { group: OUTFIT_FB_OUTDOOR, layer: 'outdoor', name: OUTFIT_FB_OUTDOOR.name };
  if (ind >= 0) return { group: OUTFIT_FB_INDOOR, layer: 'indoor', name: OUTFIT_FB_INDOOR.name };
  return { group: OUTFIT_FB_NEUTRAL, layer: 'neutral', name: OUTFIT_FB_NEUTRAL.name };
}

/* 取某组的档位池；该档位空则回落同组 sfw（永不空手） */
const tierPoolOf = (group, tier) => {
  if (!group) return [];
  const p = group[tier];
  if (Array.isArray(p) && p.length) return p;
  return Array.isArray(group.sfw) ? group.sfw : [];
};

/* mode='scene'    → 跟随场景（三层保底，禁止全池随机）
   mode='random'   → 不管场合，按档位从全池抽（预设库 / 纯随机策略专用，与改前逐字节一致） */
export function sampleOutfit({ ratingKey, sceneText, mode = 'scene' } = {}) {
  const tier = tierOf(String(ratingKey || 'pg13'));
  const unrestricted = ratingKey === 'none';
  if (mode !== 'scene') return drawFlatOutfit(tier, unrestricted);
  const group = outfitGroupOf(sceneText).group;
  const pool = (unrestricted && legacyUnrestrictedClothes.get(group)) || tierPoolOf(group, tier);
  if (!pool.length) return [];
  const c = __outfitCursor[tier] || 0;
  const out = pool[c % pool.length];
  __outfitCursor[tier] = (c + 1) % pool.length;
  return [...out];
}

export function sceneOutfitName(sceneText) {
  return outfitGroupOf(sceneText).name || '';
}

/* 单测 / 盘点入口 */
export const _outfitGroupOfForTest = outfitGroupOf;
