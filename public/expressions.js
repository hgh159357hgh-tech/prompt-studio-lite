// Face details can be combined within a preset. They are not standalone choices.
export const EXPRESSION_DETAILS = Object.freeze({
  avertedGaze:'averted gaze',
  downcastEyes:'downcast eyes',
  flushedCheeks:'flushed cheeks',
  pressedLips:'pressed lips',
});

// Values ending in :subtle and :strong are saved on cards. Keep them stable.
export const EXPRESSION_POOL = Object.freeze({
  happy: {label:'愉快', levels:{
    subtle:{tags:['subtle smile','closed mouth'], cue:/轻轻一笑|浅笑|会心一笑|\b(?:faint|gentle) smile\b/iu},
    strong:{tags:['wide smile','open-mouth laugh','raised cheeks'], cue:/为.{0,12}(?:队|选手).{0,8}欢呼|振臂欢呼|笑出声|放声大笑|开怀大笑|\b(?:cheers for (?:her|his|their|the) team|laughs out loud)\b/iu},
  }},
  calm: {label:'平静', levels:{
    subtle:{tags:['relaxed expression'], cue:/散步|走路|步行|漫步|\b(?:walking|strolling|goes for a walk)\b/iu},
  }},
  sleepy: {label:'困倦', levels:{
    subtle:{tags:['sleepy expression','heavy eyelids'], cue:/刚睡醒|午睡醒来|打瞌睡|\b(?:waking up|nods off)\b/iu},
  }},
  tense: {label:'紧张', levels:{
    subtle:{tags:['tense expression'], cue:/屏息等候|候场等通知|等待宣判|\b(?:awaits the verdict|holds (?:her|his|their) breath)\b/iu},
  }},
  surprise: {label:'惊喜 / 惊讶', levels:{
    subtle:{tags:['slightly raised eyebrows','slightly parted lips'], cue:/看到.{0,8}惊喜礼物|拆开.{0,6}惊喜礼物|收到.{0,8}意外礼物|\b(?:opens|receives|sees) (?:a |the )?surprise (?:gift|present)\b/iu},
    strong:{tags:['wide eyes','raised eyebrows','gasping'], cue:/大吃一惊|惊得愣住|吓了一跳|\bgasps? in surprise\b/iu},
  }},
  anger: {label:'不悦', levels:{
    subtle:{tags:['slightly furrowed brows','pressed lips'], cue:/被无端指责|被人插队|\bcut in front of (?:her|him|them)\b/iu},
    strong:{tags:['angry expression','deeply furrowed brows','clenched teeth'], cue:/勃然大怒|气得发抖|怒不可遏|怒目而视|\bvisibly furious\b/iu},
  }},
  low: {label:'低落', levels:{
    subtle:{tags:['sad expression'], cue:/失去珍爱.{0,8}(?:物品|东西)|收到.{0,8}落选通知|\b(?:receives a rejection|loses a cherished)\b/iu},
  }},
  shy: {label:'害羞回避', category:'demeanor', aliases:['羞涩','躲闪','避开视线','shy','bashful','averted gaze'], levels:{
    subtle:{tags:['shy expression',EXPRESSION_DETAILS.avertedGaze,EXPRESSION_DETAILS.downcastEyes]},
  }},
  embarrassed: {label:'窘迫脸红', category:'demeanor', aliases:['尴尬','脸红','不好意思','embarrassed','flustered','blush'], levels:{
    subtle:{tags:['embarrassed expression','blush',EXPRESSION_DETAILS.flushedCheeks,EXPRESSION_DETAILS.pressedLips]},
  }},
});

export const EXPRESSION_GROUPS = Object.freeze({emotion:'情绪',demeanor:'神态 / 状态',detail:'面部细节'});
export function searchExpressionPresets(query,selected) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const common = new Set(['happy','calm','surprise','shy','embarrassed',selected]);
  return Object.entries(EXPRESSION_POOL).filter(([id,preset])=>{
    if (!words.length) return common.has(id);
    const terms = [id,preset.label,...(preset.aliases || []),
      ...Object.values(preset.levels).flatMap(level=>level.tags)].join(' ').toLowerCase();
    return words.every(word=>terms.includes(word));
  }).map(([id,preset])=>({id,label:preset.label,
    category:preset.category || (['sleepy','tense'].includes(id)?'demeanor':'emotion')}));
}
export const FOLLOW_EXPRESSION_LEVELS = [['auto','自动'],['subtle','含蓄'],['strong','明显']];
export function followExpressionLevel(value) {
  return value==='subtle'||value==='strong' ? value : 'auto';
}
export function applyFollowExpressionLevel(option,value) {
  const level = followExpressionLevel(value);
  return option && level!=='auto' && EXPRESSION_POOL[option.mode]?.levels.strong
    ? expressionOption(option.mode,level) : option;
}
export const EXPRESSION_MODES = [['keep','保留原表情'],['scene','跟随画面'],
  ...Object.entries(EXPRESSION_POOL).map(([id,spec])=>[id,spec.label])];
export const EXPRESSION_OPTIONS = Object.entries(EXPRESSION_POOL).flatMap(([id,spec])=>
  Object.entries(spec.levels).map(([strength,level])=>({
    id:id+':'+strength, mode:id, strength, tags:level.tags, cue:level.cue,
    label:spec.label+' · '+(strength==='strong'?'明显':'含蓄'),
  })));
const byId = new Map(EXPRESSION_OPTIONS.map(option=>[option.id,option]));
export function expressionOption(mode,strength) {
  return byId.get(mode+':'+strength) || byId.get(mode+':subtle');
}
export function validateExpressionSuggestion(raw,hint,actorIds) {
  if (!raw || typeof raw.evidence!=='string' || !raw.evidence.trim() || !hint.includes(raw.evidence)) return null;
  if (/^(?:在|来到|坐在|站在)?(?:教室|酒吧|车站|卧室|公园|办公室|室内|户外)(?:里|中)?$|^(?:她|他)?(?:正在|在)?(?:观看|看)(?:一场)?比赛$|^(?:(?:in|at) (?:a |the )?)?(?:classroom|bar|bedroom|park|office|watching (?:a |the )?match)$/iu.test(raw.evidence.trim())) return null;
  const option = byId.get(raw.id+':'+raw.strength);
  if (!option || (raw.target && !actorIds.includes(raw.target))) return null;
  return {id:raw.id,strength:raw.strength,evidence:raw.evidence,target:raw.target || ''};
}

const explicit = /不笑|别笑|强颜欢笑|忍住.{0,4}笑|表情|微笑|浅笑|轻笑|抿嘴|张嘴|闭嘴|闭眼|睁眼|眯眼|视线|目光|皱眉|蹙眉|哭泣|流泪|面无表情|\b(?:not smiling|expressionless|closed eyes|eyes closed|mouth closed|closed mouth|looking (?:at|away|up|down)|gaze)\b/iu;
const negation = /(?:不|没|未|别|并非|假装|忍住|本想)(?:.{0,10})(?:欢呼|笑|惊|礼物|走|散步|生气|哭)|\b(?:not|never|without|pretend(?:s|ed)?|almost)(?:\s+[\w'-]+){0,3}\s+(?:smil\w*|laugh\w*|frown\w*|cry\w*|blush\w*|gasp\w*|cheer\w*|walk\w*|stroll\w*|nodding off|waking up|expression|mouth|gaze)\b/iu;

export function hasExplicitExpression(text) {
  return explicit.test(text) || negation.test(text);
}
export function inferExpression(source) {
  if (!source || hasExplicitExpression(source)) return null;
  const candidates = EXPRESSION_OPTIONS.filter(option=>option.cue?.test(source));
  // A clear event is more informative than an accompanying walk.
  const events = candidates.filter(option=>option.mode!=='calm');
  const matches = events.length ? events : candidates;
  if (!matches.length || new Set(matches.map(option=>option.mode)).size!==1) return null;
  return matches.find(option=>option.strength==='strong') || matches[0];
}

export function expressionSubjectCount(parts,item) {
  const counts = new Map();
  let solo = false;
  for (const tag of parts) {
    const match = /^(\d+)\s*(girls?|boys?|wom[ae]n|m[ae]n)$/i.exec(tag.trim());
    if (match) {
      const gender = /^(?:girl|wom)/i.test(match[2]) ? 'female' : 'male';
      counts.set(gender,Math.max(counts.get(gender)||0,Number(match[1])));
    }
    if (/^solo$/i.test(tag.trim())) solo = true;
  }
  const count = [...counts.values()].reduce((a,b)=>a+b,0);
  return Math.max(count,item?.charIds?.length||0,solo?1:0);
}
