// Overrides are tied to inputs of one saved workflow; never write to ComfyUI userdata.
const own = (obj, key) => Object.hasOwn(obj || {}, key);
const literal = (node, key) => typeof node.inputs?.[key] === 'number' && Number.isFinite(node.inputs[key]);
const sampler = /^(KSampler|KSamplerAdvanced)$/;
const loaders = { UNETLoader: 'unet_name', CheckpointLoaderSimple: 'ckpt_name', UnetLoaderGGUF: 'unet_name', UnetLoaderGGUFAdvanced: 'unet_name' };
const suffix = name => String(name).match(/\.[^.]+$/)?.[0]?.toLowerCase();
const anima = name => /(?:^|[/\\])anima(?:[_ -]?base|[_ -]turbo[_ -]?v\d|[_ -]?v\d|[_ -]?\d)/i.test(String(name));

export const VERIFIED_ILLUSTRIOUS_MODELS = Object.freeze([
  ['waiIllustriousSDXL_v170.safetensors','WAI v17'],
  ['QuillworksIllustrious_QuillworksV15.safetensors','Quillworks V15'],
  ['flanime_v60f.fp16.safetensors','Flanime v6.0'],
]);
const modelBasename = n => String(n || '').split(/[/\\]/).pop().toLowerCase();
const verifiedNames = new Set(VERIFIED_ILLUSTRIOUS_MODELS.map(([f])=>f.toLowerCase()));
const family = n => {
  const f = modelBasename(n);
  if (anima(f)) return 'anima';
  if (verifiedNames.has(f) || /illustrious|quillworks|flanime/.test(f)) return 'illustrious';
  if (/(^|[_-])flux(?:\d|[_.-]|$)/.test(f)) return 'flux';
  if (/krea[-_ ]?2/.test(f)) return 'krea2';
  if (/minimax|(?:^|[_-])wan\d/.test(f)) return 'video';
  return '';
};
export function manualModelAllowed(field, file, inventory) {
  if (typeof file !== 'string' || !inventory.includes(file)) return false;
  const a = family(field.value), b = family(file);
  return Boolean(suffix(field.value) && suffix(field.value)===suffix(file) && (!a || !b || a===b));
}
const addedModelsStorage = 'ps_workflow_extra_models_v1';
function modelBinding(workflow, field) { return JSON.stringify([workflow, field.key, fieldSignature(field), field.value]); }
export function customModels(workflow, field) {
  if (!workflow) return [];
  try {
    const record = JSON.parse(localStorage.getItem(addedModelsStorage)||'{}')?.[modelBinding(workflow,field)];
    return Array.isArray(record) ? record.filter(v=>typeof v==='string') : [];
  } catch { return []; }
}
export function addCustomModel(workflow, field, file, inventory) {
  if (!workflow || !manualModelAllowed(field,file,inventory)) throw new Error('ComfyUI 未列出该文件，或它与当前模型格式 / 已知架构不匹配。');
  const data = Object.assign(Object.create(null),JSON.parse(localStorage.getItem(addedModelsStorage)||'{}'));
  data[modelBinding(workflow,field)] = [...new Set([...customModels(workflow,field),file])];
  localStorage.setItem(addedModelsStorage,JSON.stringify(data));
}

export function compatibleModels(original, models = []) {
  const match = x => typeof x === 'string' && suffix(original) && suffix(x) === suffix(original) && ((anima(original) && anima(x)) || (family(original)==='illustrious' && verifiedNames.has(modelBasename(x))));
  return [...new Set([original, ...models.filter(match)])];
}

export function describeWorkflow(graph) {
  const entries = Object.entries(graph || {}).filter(([, n]) => n?.class_type && n.inputs);
  const live = new Set();
  const visit = id => {
    id = String(id);
    if (live.has(id) || !graph[id]?.inputs) return;
    live.add(id);
    for (const v of Object.values(graph[id].inputs)) {
      if (Array.isArray(v) && v.length === 2 && Number.isInteger(v[1])) visit(v[0]);
    }
  };
  entries.filter(([, n]) => /^(SaveImage|PreviewImage)$/.test(n.class_type)).forEach(([id]) => visit(id));
  const nodes = live.size ? entries.filter(([id]) => live.has(id)) : entries;
  const fields = [];
  const add = (id, node, input, label, type, min, max) => {
    fields.push({ key: id + ':' + input, id, classType: node.class_type, input, label, type, min, max, value: node.inputs[input] });
  };
  const samples = nodes.filter(([, n]) => sampler.test(n.class_type));
  const advanced = samples.filter(([, n]) => n.class_type === 'KSamplerAdvanced');
  let pair = null;
  if (advanced.length === 2) {
    const linked = advanced.find(([, n]) => advanced.some(([id]) => String(n.inputs.latent_image?.[0]) === id));
    if (linked) {
      const first = advanced.find(([id]) => id === String(linked[1].inputs.latent_image[0]));
      const [a, b] = [first[1].inputs, linked[1].inputs];
      if ([a.steps, a.start_at_step, a.end_at_step, b.steps, b.start_at_step, b.end_at_step].every(Number.isInteger)
        && a.steps === b.steps && a.start_at_step === 0 && a.end_at_step === b.start_at_step
        && a.end_at_step > 0 && a.end_at_step < a.steps && b.end_at_step >= b.steps
        && a.return_with_leftover_noise === 'enable' && b.add_noise === 'disable'
        && a.sampler_name === b.sampler_name && a.scheduler === b.scheduler) {
        pair = { ids: [first[0], linked[0]], keyBase: 'split:' + first[0] + ':' + linked[0], values: [a.end_at_step, a.steps - a.end_at_step], endSentinel: b.end_at_step > b.steps };
      }
    }
  }
  for (const [id, n] of nodes) {
    if (own(loaders, n.class_type)) {
      const field = loaders[n.class_type];
      if (typeof n.inputs[field] === 'string' && n.inputs[field]) add(id, n, field, '底模 · 节点 #' + id, 'model');
    }
  }
  for (const [i, [id, node]] of samples.entries()) {
    const label = (pair?.ids.includes(id) ? (pair.ids.indexOf(id) ? '后段' : '前段') : samples.length === 1 ? '采样' : '采样 ' + (i + 1)) + ' · #' + id;
    if (node.class_type === 'KSampler' && literal(node, 'steps')) add(id, node, 'steps', label + ' 步数', 'int', 1, 10000);
    if (literal(node, 'cfg')) add(id, node, 'cfg', label + ' CFG', 'float', 0, 100);
  }
  if (pair) pair.values.forEach((value, i) => fields.push({ key: pair.keyBase + ':' + i, id: pair.ids[i], classType: 'KSamplerAdvanced', input: 'steps', label: i ? '后段步数 · #' + pair.ids[i] : '前段步数 · #' + pair.ids[i], type: 'split', min: 1, max: 9999, value }));
  return { fields, pair, limited: (advanced.length > 0 && !pair) || samples.some(([, n]) => !literal(n, 'steps') || !literal(n, 'cfg')) };
}

export function fieldSignature(field) {
  return [field.classType, field.input, field.type].join('/');
}

export function validateWorkflowOverrides(graph, overrides, modelOptions = {}) {
  const { fields, pair } = describeWorkflow(graph);
  const lookup = new Map(fields.map(f => [f.key, f]));
  const writes = [];
  let split = null;
  for (const [key, record] of Object.entries(overrides || {})) {
    const f = lookup.get(key);
    if (!f || !record || record.binding !== fieldSignature(f)) throw new Error('工作流节点或输入已变更（' + key + '），请清除旧预设后重新设置');
    const v = record.value;
    if (f.type === 'model') {
      if (typeof v !== 'string' || (v !== f.value && !(modelOptions[key] || []).includes(v))) throw new Error(f.label + '：所选底模不存在或不兼容');
    } else if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max || (f.type !== 'float' && !Number.isInteger(v))) {
      throw new Error(f.label + '：请输入 ' + f.min + '–' + f.max + ' 的' + (f.type === 'float' ? '数值' : '整数'));
    }
    if (f.type === 'split') {
      split ||= pair.values.slice();
      split[pair.ids.indexOf(f.id)] = v;
    } else writes.push([f.id, f.input, v]);
  }
  if (split) {
    const [a, b] = pair.ids;
    const total = split[0] + split[1];
    if (total > 10000) throw new Error('两段总步数不能超过 10000');
    writes.push([a, 'steps', total], [a, 'end_at_step', split[0]], [b, 'steps', total], [b, 'start_at_step', split[0]]);
    if (!pair.endSentinel) writes.push([b, 'end_at_step', total]);
    else if (graph[b].inputs.end_at_step < total) writes.push([b, 'end_at_step', total]);
  }
  return writes;
}

export function applyWorkflowWrites(graph, writes) {
  for (const [id, input, value] of writes) graph[id].inputs[input] = value;
  return graph;
}

export function summarizeWorkflow(graph) {
  return Object.fromEntries(describeWorkflow(graph).fields.map(f => [f.label, f.value]));
}
