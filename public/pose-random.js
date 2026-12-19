import { bareLoraName } from './comfy.js';

// Pool eligibility is separate from manually loading these files.
const POSE_POOL = Object.freeze({
  armlock_anima_v1: {profile:'double'},
  bear_position_anima_v1: {profile:'both', soloTrigger:'all fours, both hands and both feet on the floor, knees bent and held off the ground'},
  '1nv3rt3d_0r4l': {profile:'double', subfolder:true, trigger:'one adult supported upside down on forearms, the other adult seated beside them'},
  full_nelson_a_anima: {profile:'double', subfolder:true},
  'breasts squeeze_anima_v1.0': {profile:'single', rating:'pg13', subfolder:true, coveredOnly:true, trigger:'breasts squeeze, adult woman, fully clothed, opaque top covering the torso, arms lowered and held close to the body, hands down at her sides', altRating:'r18', altTrigger:'breasts squeeze, adult woman, arms lowered and held close to the body, hands down at her sides'},
  'body_bridge_v0.0.0_0600_cosine-0025': {profile:'single', rating:'r18', subfolder:true, trigger:'body bridge, arm support, arched back, palms and both feet planted firmly on the exercise mat, head held off the mat'},
});

function poolKey(file) { return bareLoraName(file).toLowerCase(); }

export function randomPoseProfile(file) {
  return Object.hasOwn(POSE_POOL, poolKey(file)) ? POSE_POOL[poolKey(file)].profile : '';
}

export function randomPoseRating(file) {
  const key = poolKey(file);
  if (!Object.hasOwn(POSE_POOL,key)) return '';
  const spec=POSE_POOL[key];
  return spec.altRating ? [spec.rating,spec.altRating].join('+') : spec.rating || 'r18p';
}

export function withRandomParallelPose(manual, payload, options, rng = Math.random) {
  const {count, castKey, hasPreset, poseLocked} = options || {};
  const group = castKey === 'solo' ? 'single' : castKey === '1g1b' ? 'double' : '';
  if (payload?.target !== 'anima' || !group || poseLocked || hasPreset ||
      String(payload?.idea || '').trim() || !Number.isFinite(count) || manual.length >= count) return manual;
  const used = new Set(manual.map(p => poolKey(p.file)));
  const choices = new Map();
  for (const row of payload.loraConfig?.styleList || []) {
    if (row?.category !== 'pose' || row.on !== false || row.randomPose !== true) continue;
    const key = poolKey(row.file);
    const spec = Object.hasOwn(POSE_POOL, key) ? POSE_POOL[key] : null;
    if (!spec || (spec.profile !== 'both' && spec.profile !== group) || used.has(key)) continue;
    const isAlternate = Boolean(spec.altRating) && payload?.rating === spec.altRating;
    if (!isAlternate && payload?.rating !== (spec.rating || 'r18p')) continue;
    if (!isAlternate && spec.coveredOnly && (payload.clothStrategy === 'nude' || payload.clothStrategy === 'none')) continue;
    const strength = Number(row.strength ?? .75);
    if (!Number.isFinite(strength) || strength <= 0) continue;
    const soloBear = group === 'single' && Boolean(spec.soloTrigger);
    const file = spec.subfolder ? '_anima_pose/' + bareLoraName(row.file) : String(row.file).trim();
    const trigger = String((soloBear ? spec.soloTrigger : (isAlternate ? spec.altTrigger : spec.trigger) || row.trigger) || '').trim();
    if (!trigger) continue;
    choices.set(key,{file,strength,trigger,label:String(row.label || '').trim(),category:'pose',random:true, ...(soloBear ? {soloBear:true} : {})});
  }
  const values = [...choices.values()];
  if (!values.length) return manual;
  return [...manual,values[Math.floor(rng()*values.length)] || values[0]];
}
