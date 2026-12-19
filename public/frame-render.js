// Geometry and job graph edits shared by generation and manual upscaling.
export const PIXEL_TIERS = Object.freeze({ standard: [1920,1080], '2k': [2560,1440], '3k': [3072,1728], '4k': [3840,2160] });
const LAND=16/9, PORTRAIT=9/16;
const gcd=(a,b)=>b?gcd(b,a%b):a;
const even=x=>Math.max(2,Math.round(x/2)*2);
const align=(x,n)=>Math.max(n,Math.round(x/n)*n);
export function parseFrameRatio(text) {
  const m=String(text||'').trim().match(/^(\d{1,4})\s*[:：/]\s*(\d{1,4})$/);
  if (!m || !+m[1] || !+m[2]) throw new Error('请输入有效比例，例如 4:5');
  const a=+m[1], b=+m[2], g=gcd(a,b);
  if(a/b<0.25 || a/b>4) throw new Error('比例支持 1:4 到 4:1');
  return { ratio:a/b, label:(a/g)+':'+(b/g), a:a/g, b:b/g };
}
export function dimensionsForArea(ratio, area, step=2) {
  if(!Number.isFinite(ratio)||ratio<0.25||ratio>4) throw new Error('图片比例超出 1:4 到 4:1 的支持范围');
  return { w:align(Math.sqrt(area*ratio),step), h:align(Math.sqrt(area/ratio),step) };
}
function fixedRatio(w,h,area,step) {
  const n=align(Math.sqrt(area/(w*h)),step);
  const candidate={w:w*n,h:h*n};
  if(Math.abs(candidate.w*candidate.h/area-1)<=0.13) return candidate;
  return dimensionsForArea(w/h,area,step);
}
export function usesExplicitDefaultFrame(name) {
  return /(?:^|[\\/])(?:WAI_v17_anime_light_832x1216|Quillworks_V15_anime_light_832x1216|光辉_轻量一采_832x1216)(?:\.json)?$/i.test(String(name||''));
}
export function frameSpecFor(workflowName, explicit, orient, fastOutput=false) {
  if(explicit?.mode==='workflow')return null;
  const light=usesExplicitDefaultFrame(workflowName), sample=light&&!fastOutput?'1080p':'720p';
  if(explicit)return explicit.sample==='auto'?{...explicit,sample}:explicit;
  return light?{ratio:orient==='wide'?'16:9':'9:16',tier:'native',sample}:null;
}
export function framePlan(spec) {
  if (!spec) return null;
  if(spec.mode==='workflow')return null;
  const sample=spec.sample||'720p';
  if(!['720p','1080p','custom'].includes(sample))throw new Error('未知一采尺寸档位');
  const custom=sample==='custom';
  const w=Number(spec.sampleW),h=Number(spec.sampleH);
  if(custom&&(![w,h].every(x=>Number.isInteger(x)&&x>=256&&x<=2048&&x%8===0)||w*h>2_200_000))
    throw new Error('自定义一采宽高需为 256–2048 的 8 的倍数，总像素不超过 220 万');
  const {ratio,label,a,b}=parseFrameRatio(custom?w+':'+h:spec.ratio);
  const tier=PIXEL_TIERS[spec.tier];
  if(spec.tier!=='native'&&(!tier||!['standard','2k','3k'].includes(spec.tier)))throw new Error('未知存图尺寸档位');
  const high=sample==='1080p', short=high?1080:720,long=high?1920:1280,area=short*long;
  const latent=custom?{w,h}:ratio===LAND?{w:long,h:short}:ratio===PORTRAIT?{w:short,h:long}:
    (!high&&label==='13:19')?{w:832,h:1216}:
    ratio===1?{w:align(Math.sqrt(area),8),h:align(Math.sqrt(area),8)}:fixedRatio(a,b,area,8);
  const output=spec.tier==='native'?{...latent}:fixedRatio(a,b,tier[0]*tier[1],2);
  return {ratio,label,latent,output,tier:spec.tier,sample};
}
export function upscaleSize(w,h,mode) {
  const pair=PIXEL_TIERS[mode==='4ks'?'4k':mode];
  if(!pair || !Number.isFinite(w) || !Number.isFinite(h) || w<=0 || h<=0) throw new Error('读不到原图尺寸，未提交放大');
  const g=gcd(Math.round(w),Math.round(h));
  return fixedRatio(Math.round(w)/g,Math.round(h)/g,pair[0]*pair[1],2);
}
const ref=v=>Array.isArray(v)&&v.length===2&&typeof v[0]==='string'&&Number.isInteger(v[1]);
const copyRef=v=>v.slice();
function matches(g,id,types) { return types.includes(g[id]?.class_type); }
export function graphAncestors(graph, start) {
  const out=new Set();
  function visit(id) {
    if (out.has(id)||!graph[id]?.inputs) return;
    out.add(id);
    for (const v of Object.values(graph[id].inputs)) if (ref(v)) visit(v[0]);
  }
  for(const id of start) visit(id);
  return out;
}
function outputBinding(graph) {
  const saves=Object.entries(graph).filter(([,n])=>n.class_type==='SaveImage'&&ref(n.inputs?.images));
  if (saves.length!==1) throw new Error('需要一个确定的保存图像节点，未提交尺寸改动');
  const [save,n]=saves[0];
  return {save,image:n.inputs.images};
}
function findImageScale(graph,start) {
  const seen=new Set();
  let link=start;
  while(ref(link)&&!seen.has(link[0])) {
    const [id]=link, n=graph[id];
    seen.add(id);
    if(n?.class_type==='ImageScale' && typeof n.inputs.width==='number' && typeof n.inputs.height==='number') return id;
    if(!['ImageSharpen','ColorMatchLite','AnimaTiledRefine','ImageUpscaleWithModel','ImageScaleToMaxDimension'].includes(n?.class_type)) break;
    link=n.inputs.image ?? n.inputs.images ?? n.inputs.target ?? n.inputs.source;
  }
  throw new Error('没有找到连接到保存节点的尺寸设置，未提交');
}
export function generationPath(graph) {
  const out=outputBinding(graph);
  const active=graphAncestors(graph,[out.save]);
  const decode=[...active].filter(id=>matches(graph,id,['VAEDecode']));
  if(decode.length!==1 || !ref(graph[decode[0]].inputs.samples)) throw new Error('当前工作流没有唯一的采样解码链');
  const decoder=graph[decode[0]];
  const finalSampler=decoder.inputs.samples[0];
  if(!matches(graph,finalSampler,['KSampler','KSamplerAdvanced'])) throw new Error('当前工作流的采样方式暂不支持此选项');
  let p=graph[finalSampler].inputs.latent_image;
  const seen=new Set([finalSampler]);
  while(ref(p)&&matches(graph,p[0],['KSampler','KSamplerAdvanced'])&&!seen.has(p[0])) {
    seen.add(p[0]); p=graph[p[0]].inputs.latent_image;
  }
  if(!ref(p)||!matches(graph,p[0],['EmptyLatentImage'])||typeof graph[p[0]].inputs.width!=='number'||typeof graph[p[0]].inputs.height!=='number') throw new Error('未找到可安全改尺寸的一采画布');
  return {...out, active, decoder, finalSampler, latent:p[0]};
}
export function applyFramePlan(graph,spec) {
  const plan=framePlan(spec);
  if(!plan)return null;
  const path=generationPath(graph);
  const scale=findImageScale(graph,path.image);
  Object.assign(graph[path.latent].inputs,{width:plan.latent.w,height:plan.latent.h});
  Object.assign(graph[scale].inputs,{width:plan.output.w,height:plan.output.h,crop:'disabled'});
  return plan;
}
export function applyManualUpscaleSize(graph,dims,mode) {
  const out=outputBinding(graph);
  let active=graphAncestors(graph,[out.save]);
  const hasRefine=[...active].some(id=>matches(graph,id,['AnimaTiledRefine']));
  if(mode==='4ks'&&!hasRefine) throw new Error('所选 4K 重绘工作流没有启用精修节点，未提交');
  if(mode!=='4ks'&&hasRefine) throw new Error('放大工作流仍连接着精修节点，已阻止误跑重绘');
  const scale=findImageScale(graph,out.image);
  Object.assign(graph[scale].inputs,{width:dims.w,height:dims.h,crop:'disabled'});
}
export function prepareRefineSource(graph) {
  const p=generationPath(graph);
  const s=graph[p.finalSampler].inputs;
  const refs=[s.model,s.positive,s.negative,p.decoder.inputs.vae];
  if(!refs.every(ref)) throw new Error('一采的底模、条件或 VAE 连线不完整，无法接二采');
  const upstream=graphAncestors(graph,refs.map(v=>v[0]));
  if(![...upstream].some(id=>/anima/i.test(String(graph[id].inputs?.unet_name||graph[id].inputs?.ckpt_name||''))))
    throw new Error('自动二采第一版只支持 Anima 工作流；可切回一采');
  if([...upstream].some(id=>matches(graph,id,['KSampler','KSamplerAdvanced','AnimaTiledRefine'])))
    throw new Error('二采条件依赖一采计算，不能安全复用当前工作流');
  if([...p.active].some(id=>matches(graph,id,['AnimaTiledRefine']))) throw new Error('这个工作流本身已有精修；请使用一采模式运行原模板');
  const seed=s.seed??s.noise_seed;
  if(!Number.isSafeInteger(seed)||seed<0) throw new Error('找不到有效的一采种子，无法接二采');
  return { refs:refs.map(copyRef),upstream,seed };
}
export function buildRefineGraph(sourceGraph, imageMeta) {
  const q=prepareRefineSource(sourceGraph);
  const {filename,subfolder='',type}=imageMeta||{};
  if(type!=='output'||typeof filename!=='string'||!filename||/[\\/\[\]]/.test(filename)||typeof subfolder!=='string'||/[\[\]]/.test(subfolder)||subfolder.split(/[\\/]/).some(s=>s==='..'||s==='.')||/^[\\/]|:/.test(subfolder))
    throw new Error('读不到一采输出的有效文件位置，未提交二采');
  const selected={}; for(const id of q.upstream) selected[id]=structuredClone(sourceGraph[id]);
  let next=1;
  const newId=()=>{while(Object.hasOwn(sourceGraph,String(next))||Object.hasOwn(selected,String(next)))next++;return String(next++);};
  const load=newId(), refine=newId(), save=newId();
  selected[load]={class_type:'LoadImage',inputs:{image:(subfolder?subfolder.replace(/\\/g,'/')+'/':'')+filename+' [output]'}};
  selected[refine]={class_type:'AnimaTiledRefine',inputs:{image:[load,0],model:q.refs[0],positive:q.refs[1],negative:q.refs[2],vae:q.refs[3],tile_size:1024,overlap:192,denoise:0.28,steps:8,cfg:1,sampler_name:'euler',scheduler:'simple',seed:q.seed}};
  selected[save]={class_type:'SaveImage',inputs:{images:[refine,0],filename_prefix:'anima/ps_refine'}};
  return selected;
}

export function applyLegacyFrameDirection(graph,orient) {
  if (orient!=='wide'&&orient!=='tall')return;
  try {
    const id=findImageScale(graph,outputBinding(graph).image);
    const n=graph[id].inputs,{width:w,height:h}=n;
    // Leave nonstandard output templates alone.
    if(Math.min(w,h)!==1080||Math.max(w,h)!==1920)return;
    if((orient==='wide'&&w<h)||(orient==='tall'&&h<w)){n.width=h;n.height=w;}
  } catch { /* legacy workflows continue unchanged */ }
}
export function workflowOutputSize(graph) {
  try {
    const id=findImageScale(graph,outputBinding(graph).image);
    const {width:w,height:h}=graph[id].inputs;
    return w>0&&h>0?{w,h}:null;
  } catch { return null; }
}

export const FAST_SOURCE_PREFIX = "prompt-studio/fast-source";
const SHARP_MODEL = "4x-UltraSharp.pth";
export function applyFastOutput(graph) {
  const {image}=outputBinding(graph);
  const scale=graph[image[0]];
  const sharpen=ref(scale?.inputs?.image) && graph[scale.inputs.image[0]];
  const raw=sharpen?.inputs?.image, model=sharpen?.inputs?.upscale_model;
  if (scale?.class_type!=="ImageScale" || sharpen?.class_type!=="ImageUpscaleWithModel" || !ref(raw) || graph[raw[0]]?.class_type!=="VAEDecode" || !ref(model) || graph[model[0]]?.class_type!=="UpscaleModelLoader" || graph[model[0]].inputs?.model_name!==SHARP_MODEL || ![scale.inputs.width,scale.inputs.height].every(n=>Number.isInteger(n)&&n>0&&n<=8192)) {
    throw new Error("当前工作流不支持快速出图，请切回清晰出图（不会修改原工作流）");
  }
  scale.inputs.image=copyRef(raw);
  let id=1+Math.max(0,...Object.keys(graph).map(Number).filter(Number.isSafeInteger));
  graph[id]={class_type:"SaveImage",inputs:{images:copyRef(raw),filename_prefix:FAST_SOURCE_PREFIX}};
  return {w:scale.inputs.width,h:scale.inputs.height};
}
export function buildFastSharpGraph(source) {
  const {filename,subfolder,type,width,height}=source||{};
  if(type!=="output" || subfolder!=="prompt-studio" || typeof filename!=="string" || !/^fast-source_\d+_\.png$/.test(filename) || ![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=8192)) throw new Error("找不到这张快速图的原始底图，请重新快速出图");
  return {
    "1":{class_type:"LoadImage",inputs:{image:subfolder+"/"+filename+" [output]"}},
    "2":{class_type:"UpscaleModelLoader",inputs:{model_name:SHARP_MODEL}},
    "3":{class_type:"ImageUpscaleWithModel",inputs:{image:["1",0],upscale_model:["2",0]}},
    "4":{class_type:"ImageScale",inputs:{image:["3",0],width,height,upscale_method:"lanczos",crop:"disabled"}},
    "5":{class_type:"SaveImage",inputs:{images:["4",0],filename_prefix:"prompt-studio/clean"}},
  };
}

export function standaloneUpscaleSize(w,h,choice) {
  if (![w,h].every(x=>Number.isInteger(x)&&x>0)) throw new Error("读不到原图尺寸");
  if (w*h>8_000_000 || Math.max(w,h)>4096) throw new Error("原图过大：当前支持最长边 4096 像素、最多约 800 万像素");
  const long=Math.max(w,h);
  const target=choice==="double"?long*2:Number(choice);
  if(choice!=="double"&&![2560,3840].includes(target)) throw new Error("请选择输出尺寸");
  if(target<=long) throw new Error("所选尺寸不会放大，请换一个更大的档位");
  const scale=target/long;
  const size={w:Math.max(1,Math.round(w*scale)),h:Math.max(1,Math.round(h*scale))};
  if(size.w*size.h>16_000_000 || target>8192) throw new Error("输出尺寸超出上限，请选较小档位");
  return size;
}
export function buildStandaloneUpscaleGraph(name,subfolder,source,choice) {
  if(typeof name!=="string"||!/^ps_superres_[a-z0-9-]+\.png$/i.test(name)||subfolder!=="prompt-studio-upscale") throw new Error("ComfyUI 没有返回有效的上传位置");
  const {w:width,h:height}=standaloneUpscaleSize(source.w,source.h,choice);
  return {
    "1":{class_type:"LoadImage",inputs:{image:subfolder+"/"+name}},
    "2":{class_type:"UpscaleModelLoader",inputs:{model_name:SHARP_MODEL}},
    "3":{class_type:"ImageUpscaleWithModel",inputs:{image:["1",0],upscale_model:["2",0]}},
    "4":{class_type:"ImageScale",inputs:{image:["3",0],width,height,upscale_method:"lanczos",crop:"disabled"}},
    "5":{class_type:"JoinImageWithAlpha",inputs:{image:["4",0],alpha:["1",1]}},
    "6":{class_type:"SaveImage",inputs:{images:["5",0],filename_prefix:"prompt-studio/upscale"}},
  };
}
