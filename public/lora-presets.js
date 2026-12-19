import { bareLoraName, inferStyleCategory, isCharLoraFile, STYLE_LORA_DEFAULT, isGellyBody } from './comfy.js';

const keyOf = file => bareLoraName(file).toLowerCase();
const isUsable = (row, charLoras) => row && String(row.file || '').trim() && !isCharLoraFile(row.file, charLoras);

export function captureLoraPreset(config) {
  const charLoras = config?.charLoras || [];
  return {
    styleLora: { ...STYLE_LORA_DEFAULT },
    entries: (config?.styleList || [])
      .filter(row => row.on !== false && isUsable(row, charLoras))
      .map(row => ({
        file: String(row.file).trim(),
        ...(row.family ? {family:row.family} : {}),
        trigger: String(row.trigger || '').trim(),
        strength: Number(row.strength) || 0,
        ...(row.strengthClip !== undefined ? { strengthClip: Number(row.strengthClip) || 0 } : {}),
        category: inferStyleCategory(row),
        ...(row.displayGroup ? {displayGroup:row.displayGroup} : {}),
        ...(isGellyBody(row.file) ? { bodyColor: row.bodyColor || 'auto' } : {}),
        ...(row.label ? { label: String(row.label) } : {}),
      })),
  };
}

export function applyLoraPreset(config, preset) {
  const charLoras = config?.charLoras || [];
  const list = (config?.styleList || []).map(row => ({
    ...row,
    ...(isUsable(row, charLoras) ? { on: false } : {}),
  }));
  const byFile = new Map(list.map((row, index) => [keyOf(row.file), index]).filter(([key]) => key));
  for (const saved of preset?.entries || []) {
    if (!isUsable(saved, charLoras)) continue;
    const key = keyOf(saved.file);
    const patch = {
      file: String(saved.file).trim(), trigger: String(saved.trigger || '').trim(),
      strength: Number(saved.strength) || 0, on: true,
      ...(saved.family ? {family:saved.family} : {}),
      category: inferStyleCategory(saved),
      ...(saved.displayGroup ? {displayGroup:saved.displayGroup} : {}),
      ...(isGellyBody(saved.file) ? { bodyColor: saved.bodyColor || 'auto' } : {}),
      ...(saved.strengthClip !== undefined ? { strengthClip: Number(saved.strengthClip) || 0 } : {}),
      ...(saved.label ? { label: String(saved.label) } : {}),
    };
    const index = byFile.get(key);
    if (index === undefined) {
      byFile.set(key, list.length);
      list.push(patch);
    } else {
      const merged = { ...list[index], ...patch };
      if (saved.strengthClip === undefined) delete merged.strengthClip;
      list[index] = merged;
    }
  }
  return {
    ...config,
    charLoras: config.charLoras,
    styleList: list,
    styleLora: { ...STYLE_LORA_DEFAULT },
  };
}

// Compare the effective configuration, not a stale dropdown selection.
export function activeLoraPresetId(config, presets, preferredId) {
  const signature = cfg => {
    const { styleLora, entries } = captureLoraPreset(cfg);
    return JSON.stringify([styleLora, entries.map(({ label, ...row }) => row)]);
  };
  const current = signature(config);
  const matches = p => p && p.id && signature(applyLoraPreset(config, p)) === current;
  const preferred = presets.find(p => p.id === preferredId);
  return (matches(preferred) ? preferred.id : presets.find(matches)?.id) || '';
}
