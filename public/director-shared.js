import {strictAxis, strictKey, strictCastTag, strictSplit} from './strict-presets.js';

// Shared terms are defaults. Keep them out of the stored shot and its continuity
// so editing a prefix also works for shots that have already been translated.
export function directorAxis(tag, catalogue) {
  const t = strictKey(tag);
  if (strictCastTag(t)) return 'cast';
  if (/\b(?:close[- ]?ups?|head and shoulders|chest up|upper body|waist up|half body|full[- ]?body|cowboy(?: shot)?|knee up|(?:medium|wide|long|establishing) shots?)\b|特写|近景|中景|七分身|全景/i.test(t)) return 'frame';
  if (/\b(?:from (?:directly )?(?:above|below|front|behind|side)|(?:high|low|dutch) angle|(?:side|front|back|rear|top[- ]down|three[- ]quarter) view|eye level|profile|overhead|pov|over[- ]the[- ]shoulder|(?:bird|worm)'?s eye)\b|俯拍|仰拍/i.test(t)) return 'angle';
  if (/^(?:smil(?:e|ing)|frown|grin|crying|sleepy|angry|happy|sad|surprised|expressionless|.* expression)$/.test(t)) return 'expression';
  if (/\b(?:shops?|stores?|storefront|mall|car interior|office|hotel|bathroom|station|airport|gym|city|outdoors?|indoors?)\b/.test(t)) return 'scene';
  return strictAxis(tag,catalogue);
}

export function uniqueDirectorTags(tags) {
  const found = new Map();
  for (const tag of tags) {
    const key = strictKey(tag);
    if (key && !found.has(key)) found.set(key,tag);
  }
  return [...found.values()];
}

export function sharedTerms(presets, tags, catalogue) {
  let result = [];
  const axis = t=>directorAxis(t,catalogue);
  for (const terms of presets.map(p=>strictSplit(p.tags))) {
    const replaces = new Set(terms.map(axis).filter(k=>['scene','clothing','pose','frame','angle','expression'].includes(k)));
    result = result.filter(t=>!replaces.has(axis(t)));
    result.push(...terms);
  }
  // Individually chosen and typed tags can describe the same scene in more detail.
  result.push(...tags);
  const lens = new Set();
  return uniqueDirectorTags(result).filter(t=>{
    const k = axis(t);
    if (k!=='angle' && k!=='frame') return true;
    if (lens.has(k)) return false;
    lens.add(k);
    return true;
  });
}

export function mergeDirectorTerms(local, shared, item, catalogue) {
  const axis = t=>directorAxis(t,catalogue);
  const d = item.director;
  const locks = new Set(local.map(axis));
  if (item.charIds?.length) {
    locks.add('identity');
    locks.add('cast');
  }
  if (d.frame) locks.add('frame');
  if (d.angle) locks.add('angle');
  if (item.continuity?.place?.length) locks.add('scene');
  const defaults = new Set((d.profileClothes || []).map(strictKey));
  if (defaults.size && !local.some(t=>axis(t)==='clothing' && !defaults.has(strictKey(t)))) locks.delete('clothing');
  if (d.clothesLocked) locks.add('clothing');
  if (d.poseLocked === false) locks.delete('pose');
  const prefix = shared.filter(t=>{
    const k = axis(t);
    return !locks.has(k) || !k || ['style','props','camera'].includes(k);
  });
  const replaceClothes = prefix.some(t=>axis(t)==='clothing');
  const replacePose = prefix.some(t=>axis(t)==='pose');
  const remaining = local.filter(t=>!(replaceClothes && defaults.has(strictKey(t))) &&
    !(replacePose && axis(t)==='pose') && !['frame','angle'].includes(axis(t)));
  return uniqueDirectorTags([...prefix,...remaining,d.frame,d.angle].filter(Boolean));
}
