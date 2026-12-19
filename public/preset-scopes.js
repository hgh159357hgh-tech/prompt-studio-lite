import { inspectStrictPreset, strictAxis, strictKey, strictSplit } from './strict-presets.js';

export const PRESET_SCOPE_BY_HEADING = Object.freeze({ 动作: 'pose', 场景: 'scene', 服装: 'clothing', 'LoRA 动作': 'pose' });
export const PRESET_SCOPE_LABEL = Object.freeze({ pose: '仅动作', scene: '仅场景', clothing: '仅服装', camera: '仅镜头' });

export function projectPresetScope(preset, scope, catalogue) {
  if (!scope) return { preset, error: '' };
  const label = PRESET_SCOPE_LABEL[scope];
  if (!label) return { preset: null, error: '未知的预设应用范围' };
  const tags = inspectStrictPreset(preset, catalogue).grouped[scope] || [];
  const poseBinding = scope === 'pose' && preset.loraBinding?.file && preset.loraBinding.kind !== 'material' ? preset.loraBinding : null;
  if (!tags.length && !poseBinding) return { preset: null, error: `${label}提取失败：这条预设没有可识别的${{pose:'动作',scene:'场景',clothing:'服装',camera:'镜头'}[scope]}标签。可改用整条预设。` };
  return {
    preset: {
      id: preset.id,
      name: label,
      desc: '',
      tags: tags.map(tag => `${tag}|`).join(';'),
      presetScope: scope,
      ...(poseBinding ? {loraBinding:{...poseBinding}} : {}),
    },
    error: '',
  };
}

export function projectSelectedPresets(ids, scopes, byId, catalogue) {
  const presets = [];
  const errors = [];
  for (const id of ids || []) {
    const original = byId.get(id);
    if (!original) continue;
    const projected = projectPresetScope(original, scopes?.[id], catalogue);
    if (projected.error) errors.push(`${original.name}：${projected.error}`);
    else presets.push(projected.preset);
  }
  return { presets, errors };
}

export function applyScopedPromptTags(tags, projectedPresets, catalogue) {
  const grouped = {};
  for (const preset of projectedPresets || []) {
    const axis = preset?.presetScope;
    if (PRESET_SCOPE_LABEL[axis]) (grouped[axis] ||= []).push(...strictSplit(preset.tags));
  }
  const axes = Object.keys(grouped);
  if (!axes.length) return [...tags];
  const kept = tags.filter(tag => !axes.includes(strictAxis(tag, catalogue)));
  return [...new Map([...kept, ...axes.flatMap(axis => grouped[axis])].map(tag => [strictKey(tag), tag])).values()];
}
