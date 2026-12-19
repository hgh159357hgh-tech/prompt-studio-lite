import { describeWorkflow, fieldSignature, validateWorkflowOverrides, VERIFIED_ILLUSTRIOUS_MODELS, manualModelAllowed, addCustomModel } from './workflow-params.js';

const modelDisplay = value => {
  const name=String(value).split(/[/\\]/).pop();
  const tested=VERIFIED_ILLUSTRIOUS_MODELS.find(([file])=>file.toLowerCase()===name.toLowerCase());
  if(tested) return tested[1];
  if (/^animaBaseV10LessVRAM_v10\.safetensors$/i.test(name)) return 'Anima Base v1.0 · 低显存';
  const turbo=name.match(/^anima-turbo-v([0-9.]+b?)\.safetensors$/i);
  if(turbo) return 'Anima Turbo v'+turbo[1];
  const base=name.match(/^anima-base-v([0-9.]+)\.safetensors$/i);
  if(base) return 'Anima Base v'+base[1];
  return String(value);
};

const storageKey = 'ps_workflow_parameter_presets_v1';
const activeStorageKey = 'ps_workflow_current_parameters_v1';
const activeChoice = '@current';
const originalChoice = '';
const presetChoice = name => 'preset:' + name;
const plain = () => Object.create(null);
let memoryStore = plain();
function presets() {
  try {
    const items = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return Object.assign(plain(), items);
  } catch { return memoryStore; }
}
function save(items) {
  localStorage.setItem(storageKey, JSON.stringify(items));
  memoryStore = items;
}
function make(tag, value = '', attrs = {}) {
  const el = document.createElement(tag);
  el.textContent = value;
  for (const [key, val] of Object.entries(attrs)) el.setAttribute(key, val);
  return el;
}
function readActive() {
  try {
    const value = JSON.parse(localStorage.getItem(activeStorageKey) || '{}');
    return Object.assign(plain(), value);
  } catch { return plain(); }
}
function activeFor(name) {
  if (!name) return null;
  const rec = readActive()[name];
  return rec?.overrides && Object.keys(rec.overrides).length ? rec : null;
}
function writeActive(name, rec) {
  const all = readActive();
  if (rec) all[name] = rec;
  else delete all[name];
  localStorage.setItem(activeStorageKey, JSON.stringify(all));
}
export function getWorkflowOverrides(name) {
  const rec = activeFor(name);
  return rec ? structuredClone(rec.overrides) : null;
}
let refreshButtons = () => {};
export function syncWorkflowParamButtons() { refreshButtons(); }
// Backdrop clicks dismiss a settings dialog; drags from inside don't.
export function installSettingsBackdropDismiss(dialog, canClose = ()=>true) {
  const outside = e => {
    const r = dialog.getBoundingClientRect();
    return e.target === dialog && (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom);
  };
  let startedOutside = false;
  dialog.addEventListener('pointerdown', e => { startedOutside = e.button === 0 && outside(e); });
  dialog.addEventListener('pointercancel', () => { startedOutside = false; });
  dialog.addEventListener('close', () => { startedOutside = false; });
  dialog.addEventListener('click', e => {
    const shouldClose = startedOutside && outside(e);
    startedOutside = false;
    if (shouldClose && canClose()) dialog.close();
  });
}

export function installWorkflowParamPanel({ getWorkflow, loadGraph, modelOptions, modelInventory, compareSources, runCompare }) {
  const selectors = { sg: '#sg-workflow-params', seq: '#seq-workflow-params' };
  refreshButtons = () => {
    for (const [mode, sel] of Object.entries(selectors)) {
      const btn = document.querySelector(sel);
      const current = getWorkflow(mode);
      const active = activeFor(current);
      const label = active?.label;
      btn.textContent = label ? '参数：' + label : '工作流参数';
      btn.title = label ? '当前出图设置：' + label : '按工作流管理底模、步数和 CFG';
    }
  };
  const dialog = make('dialog', '', { class: 'workflow-params-dialog workflow-params-dialog--compact', 'aria-labelledby': 'workflow-params-title' });
  const title = make('h2', '工作流参数', { id: 'workflow-params-title' });
  const sub = make('span', '', { class: 'workflow-params-source muted' });
  const head = make('header', '', { class: 'workflow-params-head' });
  const heading = make('div', '', { class: 'workflow-params-heading' });
  heading.append(title,sub);
  const body = make('div', '', { class: 'workflow-params-body' });
  const status = make('p', '', { role: 'status', class: 'workflow-params-status' });
  const close = make('button', '×', { type: 'button', class: 'mini workflow-params-close', 'aria-label': '关闭', title: '关闭' });
  let comparing = false;
  close.addEventListener('click', () => { if(!comparing) dialog.close(); });
  dialog.addEventListener('cancel', e=>{if(comparing)e.preventDefault();});
  head.append(heading,close);
  dialog.append(head, body, status);
  document.body.append(dialog);
  installSettingsBackdropDismiss(dialog,()=>!comparing);
  let ticket = 0;
  dialog.addEventListener('close', () => { ticket++; });
  async function open(mode) {
    const name = getWorkflow(mode);
    const currentTicket = ++ticket;
    body.replaceChildren();
    sub.textContent=name || '每个工作流独立保存';
    sub.title=name || '';
    status.textContent = name ? '正在读取工作流…' : '请先选一个已保存的工作流。「最近一次运行模板」没有固定的工作流，不能保存预设。';
    if (!dialog.open) dialog.showModal();
    if (!name) return;
    try {
      const graph = await loadGraph(name);
      const { fields, limited } = describeWorkflow(graph);
      const inventory = await modelInventory(graph);
      const options = await modelOptions(graph,null,name,inventory);
      if (currentTicket !== ticket || !dialog.open) return;
      status.textContent = '';
      if (!fields.length) throw new Error('未识别到可安全编辑的采样或底模节点。原工作流仍可正常使用。');
      const select = make('select', '', { 'aria-label': '预设' });
      const nameInput = make('input', '', { placeholder: '新预设名称', maxlength: '40', 'aria-label': '新预设名称' });
      const remove = make('button', '删除所选预设', { type: 'button', class: 'mini' });
      const top = make('div', '', { class: 'workflow-preset-row' });
      top.append(make('span','预设',{class:'muted'}),select,remove);
      body.append(top);
      const fieldsBox = make('div', '', { class: 'workflow-settings-fields' });
      body.append(fieldsBox);
      const inputs = new Map();
      let orphaned = [];
      let deleteArmed = '';
      const groups = new Map();
      const hint = make('p','',{class:'workflow-params-hint muted'});
      for (const f of fields) {
        const base = f.type==='model';
        const groupKey = (base?'model:':'sample:')+f.id;
        if(!groups.has(groupKey)) {
          const isSamplingPair=fields.filter(x=>x.type!=='model'&&x.id===f.id).length>1;
          const row = make('div','',{class:'workflow-setting-row'+(base?' workflow-setting-row--model':'')});
          const stage = base?'底模':(f.label.split(' · ')[0].replace(/步数$/,'')||'采样');
          const caption = make('div','',{class:'workflow-setting-name'});
          caption.append(make('strong',stage),make('small','#'+f.id,{class:'muted',title:f.classType}));
          const controls=make('div','',{class:'workflow-setting-controls'+(isSamplingPair?' workflow-setting-controls--pair':'')});
          row.append(caption,controls);
          groups.set(groupKey,controls);
          fieldsBox.append(row);
        }
        const label = make('label','',{title:f.classType+' · 原值：'+f.value,class:base?'workflow-model-control':'workflow-number-control'});
        const el = base ? make('select','',{'aria-label':f.label}) : make('input', '', { 'aria-label':f.label,type: 'number', min: String(f.min), max: String(f.max), step: f.type === 'float' ? 'any' : '1' });
        if (base) for (const value of options[f.key] || [f.value]) el.append(make('option',modelDisplay(value),{value,title:value}));
        el.value = String(f.value);
        inputs.set(f.key, el);
        if(!base) label.append(make('span',f.type==='float'?'CFG':'步数',{class:'muted'}));
        label.append(el);
        if (base) {
          const wrap = make('div','',{class:'workflow-model-picker'});
          const row = make('div','',{class:'workflow-model-picker-row'});
          const addBtn = make('button','＋',{type:'button',class:'mini','aria-label':'添加底模',title:'从 ComfyUI 已安装的模型里添加'});
          const panel = make('div','',{class:'workflow-model-add'});
          panel.hidden=true;
          const search=make('input','',{type:'search',placeholder:'搜索已安装模型文件','aria-label':'搜索已安装模型'});
          const list=make('select','',{'aria-label':'可添加的底模'});
          const saveChoice=make('button','加入下拉',{type:'button',class:'mini'});
          const note=make('p','同格式不一定兼容。请添加与这套工作流匹配的底模。',{class:'muted small'});
          const refreshList=()=>{
            const q=search.value.trim().toLowerCase();
            const names=(inventory[f.key]||[]).filter(v=>manualModelAllowed(f,v,inventory[f.key]||[])&&!(options[f.key]||[]).includes(v)&&v.toLowerCase().includes(q));
            list.replaceChildren(...(names.length?names.map(v=>make('option',v,{value:v})):[make('option','没有匹配的已安装模型',{value:''})]));
            saveChoice.disabled=!names.length;
          };
          addBtn.addEventListener('click',()=>{panel.hidden=!panel.hidden;if(!panel.hidden){refreshList();search.focus();}});
          search.addEventListener('input',refreshList);
          saveChoice.addEventListener('click',()=>{
            const file=list.value;
            if (!file) return;
            try {
              addCustomModel(name,f,file,inventory[f.key]||[]);
              options[f.key]=[...(options[f.key]||[f.value]),file];
              el.append(make('option',modelDisplay(file),{value:file,title:file}));
              el.value=file; panel.hidden=true; updateDisplay();
              status.textContent='已加入底模下拉，点「保存并应用」才会用于普通出图。';
            } catch(err){status.textContent=err.message;}
          });
          row.append(label,addBtn);
          panel.append(search,list,saveChoice,note);
          wrap.append(row,panel);
          groups.get(groupKey).append(wrap);
        } else groups.get(groupKey).append(label);
      }
      body.append(hint);
      const updateDisplay = () => {
        let turbo=false;
        for(const f of fields) {
          const el=inputs.get(f.key);
          if(f.type==='model'){
            el.title=el.value;
            if(/(?:^|[/\\])anima-turbo-v[0-9.]+b?\.safetensors$/i.test(el.value))turbo=true;
          }
        }
        hint.textContent=turbo?'Turbo 是底模；试图时建议先关闭额外的 Turbo 加速 LoRA。'
          :limited?'未开放编辑的节点保持原设置。':'';
      };
      fieldsBox.addEventListener('change', updateDisplay);
      const renderOptions = choice => {
        const all = presets();
        const list = Array.isArray(all[name]) ? all[name] : [];
        const active=activeFor(name);
        select.replaceChildren(
          make('option','原始设置',{value:originalChoice}),
          ...(active?[make('option','当前设置 · '+active.label,{value:activeChoice})]:[]),
          ...list.map(p=>make('option',p.name,{value:presetChoice(p.name)}))
        );
        select.value = choice || originalChoice;
        remove.disabled = !select.value.startsWith('preset:');
        return list;
      };
      const fill = changes => {
        orphaned = [];
        for (const f of fields) inputs.get(f.key).value = String(f.value);
        for (const [key, change] of Object.entries(changes || {})) {
          const f = fields.find(x => x.key === key);
          const el = inputs.get(key);
          if (!f || change.binding !== fieldSignature(f) || (f.type === 'model' && !(options[f.key] || [f.value]).includes(change.value))) {
            orphaned.push(f?.label || key);
          } else el.value = String(change.value);
        }
        updateDisplay();
        status.textContent = orphaned.length ? '预设部分设置失效：' + orphaned.join('、') + '。请选择「原始设置」后重新设置。' : '';
      };
      const dump = () => {
        if (orphaned.length) throw new Error('请先切回「原始设置」，再重新设置失效项');
        const overrides = {};
        for (const f of fields) {
          const input = inputs.get(f.key);
          if (!input.value || !input.checkValidity()) throw new Error('请检查「' + f.label + '」');
          const value = f.type === 'model' ? input.value : Number(input.value);
          if (value !== f.value) overrides[f.key] = { binding: fieldSignature(f), value };
        }
        validateWorkflowOverrides(graph, overrides, options);
        return overrides;
      };
      select.addEventListener('change', () => {
        deleteArmed = '';
        remove.textContent = '删除所选预设';
        const choice=select.value;
        const list=renderOptions(choice);
        fill(choice===activeChoice?activeFor(name)?.overrides:list.find(p=>presetChoice(p.name)===choice)?.overrides);
      });
      remove.addEventListener('click', () => {
        const selected = select.value;
        if (!selected.startsWith('preset:')) return;
        if (deleteArmed !== selected) {
          deleteArmed = selected;
          remove.textContent = '再点一次确认删除';
          return;
        }
        const all = presets();
        all[name] = (all[name] || []).filter(p => presetChoice(p.name) !== selected);
        try { save(all); } catch { status.textContent = '预设存储失败，请检查浏览器存储空间'; return; }
        deleteArmed = '';
        remove.textContent = '删除所选预设';
        const current=activeFor(name);
        renderOptions(current?activeChoice:originalChoice);
        fill(current?.overrides);
        status.textContent = '已删除预设；当前设置未改变。';
      });
      const actions = make('div', '', { class: 'workflow-params-actions workflow-params-footer' });
      const keep = make('button', '另存为预设', { type: 'button', class: 'mini' });
      const reset = make('button','恢复默认',{type:'button',class:'mini',title:'立即恢复当前工作流的原始设置，不删除预设'});
      const apply = make('button', '保存并应用', { type: 'button', class: 'primary' });
      reset.addEventListener('click', () => {
        try {
          writeActive(name,null);
          renderOptions(originalChoice);
          fill(null);
          refreshButtons();
          status.textContent='已恢复当前工作流的默认设置。';
        } catch { status.textContent='恢复失败，请检查软件存储权限。'; }
      });
      keep.addEventListener('click', () => {
        try {
          const key = nameInput.value.trim();
          if (!key) throw new Error('请填写新预设名称');
          if (key === '原始设置') throw new Error('「原始设置」不能被覆盖');
          const overrides = dump();
          if (!Object.keys(overrides).length) throw new Error('与原始设置相同，不需要另存');
          const all = presets();
          const list = Array.isArray(all[name]) ? all[name] : [];
          if (list.some(p => p.name === key)) throw new Error('已有同名预设，请换名字');
          all[name] = [...list, { name: key, overrides }];
          try { save(all); } catch { throw new Error('预设存储失败，请检查浏览器存储空间'); }
          renderOptions(presetChoice(key));
          nameInput.value = '';
          status.textContent = '预设已另存，当前出图设置未改变。';
        } catch (err) { status.textContent = err.message; }
      });
      apply.addEventListener('click', () => {
        try {
          const overrides = dump();
          const choice=select.value;
          const named=renderOptions(choice).find(p=>presetChoice(p.name)===choice);
          const same=(x,y)=>Object.keys(x||{}).length===Object.keys(y||{}).length && Object.entries(x||{}).every(([k,v])=>y?.[k]?.value===v.value&&y[k].binding===v.binding);
          const active=activeFor(name);
          const model=fields.find(f=>f.type==='model'&&Object.hasOwn(overrides,f.key));
          const label=named&&same(named.overrides,overrides)?named.name
            :choice===activeChoice&&same(active?.overrides,overrides)?active.label
            :model?modelDisplay(overrides[model.key].value):'自定义';
          try { writeActive(name,Object.keys(overrides).length?{overrides,label}:null); }
          catch { throw new Error('保存当前设置失败，请检查软件存储权限'); }
          refreshButtons();
          dialog.close();
        } catch (err) { status.textContent = err.message; }
      });
      actions.append(nameInput, keep, reset, apply);
      body.append(actions);
      const checkpoint = fields.find(f => f.classType==='CheckpointLoaderSimple' && f.input==='ckpt_name');
      const trio = checkpoint ? VERIFIED_ILLUSTRIOUS_MODELS.map(([file,label])=>({file:(options[checkpoint.key]||[]).find(v=>v.split(/[/\\]/).pop().toLowerCase()===file.toLowerCase()),label})) : [];
      if (name==='WAI_v17_anime_light_832x1216' && trio.length===3 && trio.every(row=>row.file) && typeof runCompare==='function') {
        const section=make('section','',{class:'workflow-compare'});
        const toolbar=make('div','',{class:'workflow-compare-toolbar'});
        const source=make('select','',{'aria-label':'选择对比提示词'});
        const start=make('button','三模对跑',{type:'button',class:'mini primary'});
        const stop=make('button','不再排剩余',{type:'button',class:'mini'});
        stop.hidden=true;
        const note=make('p','同提示词、同种子，逐张出图，不挂 LoRA，也不改当前底模。',{class:'muted small'});
        const grid=make('div','',{class:'workflow-compare-results'});
        const sources=compareSources(mode);
        source.replaceChildren(...(sources.length?sources.map((r,i)=>make('option',r.label,{value:String(i)})):[make('option','先给单图或卡片配词',{value:''})]));
        start.disabled=!sources.length;
        let stopped=false;
        stop.addEventListener('click',()=>{stopped=true;stop.disabled=true;status.textContent='这张跑完后停止，不会影响其他出图任务。';});
        start.addEventListener('click',async()=>{
          if(comparing || !sources[Number(source.value)]) return;
          let overrides;
          try { overrides=dump(); } catch(e){status.textContent=e.message;return;}
          comparing=true;stopped=false;start.disabled=true;source.disabled=true;stop.hidden=false;stop.disabled=false;
          close.disabled=true; apply.disabled=true; reset.disabled=true; keep.disabled=true;
          grid.replaceChildren();
          try {
            await runCompare({name,checkpoint,trio,overrides,source:sources[Number(source.value)],shouldStop:()=>stopped,onUpdate:({index,label,url,error,seed,done})=>{
              if(done) {status.textContent=(stopped?'对跑已停止':'三模对跑结束')+' · 种子 '+seed;return;}
              if (!url && !error) {status.textContent='正在跑 '+(index+1)+'/3 · '+label+' · 种子 '+seed;return;}
              const card=make('div','',{class:'workflow-compare-card'});
              card.append(make('strong',label));
              if (url) {
                const link=make('a','',{href:url,target:'_blank',rel:'noopener'});
                link.append(make('img','',{src:url,alt:label+' 对跑结果'}));
                card.append(link);
              } else card.append(make('small','出图失败：'+error));
              grid.append(card);
            }});
          } catch(e){status.textContent=e.message;}
          finally {comparing=false; start.disabled=false; source.disabled=false;stop.hidden=true;close.disabled=false;apply.disabled=false;reset.disabled=false;keep.disabled=false;}
        });
        toolbar.append(source,start,stop);
        section.append(toolbar,note,grid);
        body.append(section);
      }
      const active=activeFor(name);
      renderOptions(active?activeChoice:originalChoice);
      fill(active?.overrides);
    } catch (err) {
      if (currentTicket === ticket) status.textContent = err.message;
    }
  }
  for (const [mode, sel] of Object.entries(selectors)) document.querySelector(sel).addEventListener('click', () => { void open(mode); });
  refreshButtons();
}
