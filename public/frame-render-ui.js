import { framePlan, frameSpecFor, usesExplicitDefaultFrame, standaloneUpscaleSize } from './frame-render.js';
import { installSettingsBackdropDismiss } from './workflow-params-ui.js';

const make=(tag,text='',attrs={})=>{
  const n=document.createElement(tag);
  n.textContent=text;
  for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
  return n;
};
export function fastModeFor(){return false;}

export function installFrameControls({ bucket, saveFrame }) {
  const modal=make('dialog','',{class:'workflow-params-dialog','aria-labelledby':'frame-panel-title'});
  const title=make('h2','画幅方向',{id:'frame-panel-title'});
  const presets=make('select','',{'aria-label':'比例'});
  for(const [value,label] of [['16:9','16:9 横屏'],['9:16','9:16 竖屏'],['1:1','1:1 方图'],['4:5','4:5'],['3:2','3:2'],['2:3','2:3 竖图'],['13:19','13:19（近 2:3）'],['custom','自定义比例'],['workflow','工作流原样']])presets.append(make('option',label,{value}));
  const custom=make('input','',{placeholder:'例如 4:5',maxlength:'12','aria-label':'自定义画幅比例'});
  const sample=make('select','',{'aria-label':'一采像素'});
  for(const [value,label] of [['auto','自动（普通出图）'],['720p','720P 档'],['1080p','1080P 档（更慢）'],['custom','自定义宽高']])sample.append(make('option',label,{value}));
  const sw=make('input','',{type:'number',min:256,max:2048,step:8,placeholder:'宽', 'aria-label':'一采宽度'});
  const sh=make('input','',{type:'number',min:256,max:2048,step:8,placeholder:'高', 'aria-label':'一采高度'});
  const tier=make('select','',{'aria-label':'存图尺寸'});
  for(const [value,label] of [['native','原生（不放大）'],['standard','1080P 档'],['2k','2K'],['3k','3K']])tier.append(make('option',label,{value}));
  const preview=make('p','',{role:'status',class:'workflow-params-status'});
  const apply=make('button','应用',{type:'button',class:'primary'});
  const reset=make('button','恢复默认',{type:'button',class:'mini'});
  const close=make('button','取消',{type:'button',class:'mini'});
  const fields=make('div','',{class:'workflow-params-grid'});
  const ratioLabel=make('label','比例');ratioLabel.append(presets,custom);
  const sampleLabel=make('label','一采像素');sampleLabel.append(sample,sw,sh);
  const tierLabel=make('label','存图尺寸');tierLabel.append(tier);
  fields.append(ratioLabel,sampleLabel,tierLabel);
  const actions=make('div','',{class:'workflow-params-actions'});actions.append(reset,close,apply);
  modal.append(title,fields,preview,actions);
  document.body.append(modal);
  installSettingsBackdropDismiss(modal);

  let scope='single', staged=null;
  function update() {
    const original=presets.value==='workflow', manual=sample.value==='custom';
    sampleLabel.hidden=tierLabel.hidden=original; sw.hidden=sh.hidden=!manual;
    custom.hidden=presets.value!=='custom'||manual;
    if(original){preview.textContent=usesExplicitDefaultFrame(bucket(scope)?.workflow)?'沿用工作流原有一采和存图尺寸（不覆盖模板）':'沿用工作流自己的尺寸和比例';apply.disabled=false;staged={mode:'workflow'};return;}
    try{
      const draft={ratio:custom.hidden?presets.value:custom.value,tier:tier.value,sample:sample.value,sampleW:sw.value,sampleH:sh.value};
      const b=bucket(scope);
      const p=framePlan(frameSpecFor(b?.workflow,draft,b?.orient,fastModeFor(scope)));
      preview.textContent='一采 '+p.latent.w+'×'+p.latent.h+' → 存图 '+p.output.w+'×'+p.output.h+' · '+p.label+'（宽:高）';
      apply.disabled=false;staged={ratio:p.label,tier:p.tier,sample:sample.value,...(manual?{sampleW:p.latent.w,sampleH:p.latent.h}:{})};
    }catch(e){preview.textContent=e.message;apply.disabled=true;staged=null;}
  }
  for(const n of [presets,custom,tier,sample,sw,sh])n.addEventListener('input',update);
  apply.addEventListener('click',()=>{if(staged){saveFrame(scope,staged);modal.close();sync();}});
  reset.addEventListener('click',()=>{saveFrame(scope,null);modal.close();sync();});
  close.addEventListener('click',()=>modal.close());

  const pairs={single:'sg',seq:'seq'};
  function open(k){
    scope=k;
    const b=bucket(k);
    if(!b)return;
    const light=usesExplicitDefaultFrame(b.workflow);
    const current=frameSpecFor(b.workflow,b.renderFrame,b.orient,fastModeFor(k));
    const ratio=b.renderFrame?.mode==='workflow'?'workflow':current?.ratio||(b.orient==='wide'?'16:9':'9:16');
    if([...presets.options].some(x=>x.value===ratio)) {presets.value=ratio;custom.value='';}
    else {presets.value='custom';custom.value=ratio;}
    tier.value=current?.tier||'native'; sample.value=b.renderFrame?.sample||(b.renderFrame?.mode!=='workflow'&&b.renderFrame?'720p':light?'auto':'720p');
    sw.value=String(current?.sampleW??832); sh.value=String(current?.sampleH??1216);
    update();modal.showModal();
  }
  function sync() {
    for(const [k,prefix] of Object.entries(pairs)){
      let plan=null;
      const b=bucket(k),explicit=b?.renderFrame;
      try{plan=framePlan(frameSpecFor(b?.workflow,explicit,b?.orient,fastModeFor(k)));}catch{}
      const basic=document.getElementById(prefix+'-orient');
      const summary=document.getElementById(prefix+'-frame-summary');
      basic.hidden=!!explicit;
      summary.hidden=!explicit;
      if(plan)summary.textContent=plan.label+' · '+plan.latent.w+'×'+plan.latent.h;
      else if(explicit?.mode==='workflow')summary.textContent='工作流原样';
    }
  }
  for(const [k,prefix] of Object.entries(pairs)){
    for(const suffix of ['frame-settings','frame-summary'])document.getElementById(prefix+'-'+suffix).addEventListener('click',()=>open(k));
  }
  sync();
  return sync;
}

export function installStandaloneUpscale({runUpscale, openPreview}) {
  const el=id=>document.getElementById("tool-up-"+id);
  const drop=el("drop"), input=el("file"), size=el("size"), run=el("run"), status=el("status"), info=el("info");
  if(!drop||!input||!size||!run||!status||!info)return;
  let original=null, upscaled=null, busy=false, serial=0;
  function previewSlides() {
    if(!original)return [];
    const slides=[{url:original.url, title:"超分对比 · 原图（"+original.w+"×"+original.h+"）"}];
    if(upscaled)slides.push({url:upscaled.url, title:"超分对比 · 放大结果（"+upscaled.w+"×"+upscaled.h+"）"});
    return slides;
  }
  function say(text,error=false){status.textContent=text;status.setAttribute("aria-invalid",String(error));}
  function refresh(){
    let valid=false;
    if(!original)info.textContent="先选一张图片";
    else {
      const {w,h}=original;
      try{const output=standaloneUpscaleSize(w,h,size.value);
        info.textContent="原图 "+w+"×"+h+" → 输出 "+output.w+"×"+output.h;valid=true;
      }catch(err){ info.textContent="原图 "+w+"×"+h+" · "+err.message; }
    }
    run.disabled=busy||!valid;drop.disabled=busy;size.disabled=busy;
  }
  async function pick(file){
    if(busy||!file)return;
    const current=++serial;
    if(original){URL.revokeObjectURL(original.url);original=null;}
    upscaled=null;
    el("previews").hidden=true;el("original").removeAttribute("src");el("output-box").hidden=true;el("output").removeAttribute("src");
    refresh();
    if(!/\.(png|jpe?g|webp)$/i.test(file.name) || file.size>20*1024*1024 || file.size===0){say("请选择 20 MB 以内的 PNG、JPG 或 WebP",true);return;}
    say("正在读取图片尺寸…");
    const url=URL.createObjectURL(file);
    try {
      const img=new Image();img.src=url;await img.decode();
      if(current!==serial){URL.revokeObjectURL(url);return;}
      original={url,img,w:img.naturalWidth,h:img.naturalHeight};
      el("original").src=url;el("previews").hidden=false;
      if(Math.max(original.w,original.h)>=Number(size.value || Infinity)&&Number(size.value)<3840&&Math.max(original.w,original.h)<3840)size.value="3840";
      else if(["2560","3840"].includes(size.value)&&Math.max(original.w,original.h)>=Number(size.value))size.value="double";
      say("");refresh();
    }catch{URL.revokeObjectURL(url);if(current===serial){say("这张图片无法读取，请换一张",true);refresh();}}
  }
  drop.addEventListener("click",()=>input.click());
  input.addEventListener("change",()=>{const f=input.files?.[0];input.value="";void pick(f);});
  drop.addEventListener("dragover",e=>{e.preventDefault();if(!busy)drop.classList.add("is-dragging");});
  drop.addEventListener("dragleave",()=>drop.classList.remove("is-dragging"));
  drop.addEventListener("drop",e=>{e.preventDefault();drop.classList.remove("is-dragging");void pick(e.dataTransfer?.files?.[0]);});
  el("original-btn")?.addEventListener("click",()=>{const s=previewSlides();if(s.length&&typeof openPreview==="function")openPreview(s,0);});
  el("output-btn")?.addEventListener("click",()=>{const s=previewSlides();if(s.length>1&&typeof openPreview==="function")openPreview(s,1);});
  size.addEventListener("change",refresh);
  run.addEventListener("click",async()=>{
    if(!original||busy)return;
    const {img,w,h}=original, choice=size.value;
    busy=true;upscaled=null;refresh();say("正在准备原图…");
    try {
      standaloneUpscaleSize(w,h,choice);
      const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext("2d");if(!ctx)throw new Error("无法读取图片像素");
      ctx.drawImage(img,0,0,w,h);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      canvas.width=canvas.height=1;
      if(!blob)throw new Error("无法转换图片");
      const out=await runUpscale({blob, source:{w,h}, choice, onStatus:say});
      upscaled={url:out.imageUrl, w:out.w, h:out.h};
      el("output").src=out.imageUrl;el("output-box").hidden=false;
      const dl=el("download");dl.href=out.imageUrl;dl.download="超分-"+out.w+"x"+out.h+".png";
      say("超分完成 · "+out.w+"×"+out.h);
    }catch(err){say(err.message||"超分失败",true);}
    finally {busy=false;refresh();}
  });
}
