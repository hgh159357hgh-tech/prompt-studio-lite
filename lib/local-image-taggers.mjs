
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const worker = fileURLToPath(new URL('./local-image-tagger.py', import.meta.url));
const MAX_IMAGE = 10 * 1024 * 1024;
const MAX_PIXELS = 32_000_000;
const tagsPresets = {
  fast: { model:'wd-vit-tagger-v3', label:'WD 快速', files:['model.onnx','selected_tags.csv'], url:'https://huggingface.co/SmilingWolf/wd-vit-tagger-v3/tree/main' },
  standard: { model:'wd-eva02-large-tagger-v3', label:'WD 大版', files:['model.onnx','selected_tags.csv'], url:'https://huggingface.co/SmilingWolf/wd-eva02-large-tagger-v3/tree/main' },
  fine: { model:'pixai-tagger-v1.0', label:'PixAI 精细', files:['model.safetensors','config.json','preprocessor_config.json','tagger_pipeline.py'], url:'https://huggingface.co/pixai-labs/pixai-tagger-v1.0/tree/main' },
};
const call = promisify(execFile);
const tagConfig = dataDir => join(dataDir,'.local-image-taggers.json');
async function loadTagConfigs(dataDir) {
  try { return JSON.parse(await readFile(tagConfig(dataDir),'utf8')); }
  catch(e) { if(e.code!=='ENOENT') throw e; return {}; }
}
const localPath = value => typeof value==='string' && isAbsolute(value) &&
  (process.platform!=='win32' || /^[a-z]:[\\/]/i.test(value));
async function usableFile(p) { try { const s=await stat(p); return s.isFile()&&s.size>0; } catch { return false; } }
async function missingTagFiles(mode, p) {
  return (await Promise.all(tagsPresets[mode].files.map(async file => (await usableFile(join(p,file))) ? '' : file))).filter(Boolean);
}
export async function listLocalTaggers(dataDir) {
  const cfg=await loadTagConfigs(dataDir);
  return Promise.all(Object.entries(tagsPresets).map(async ([id,preset])=>{
    const entry=cfg[id];
    const configured=localPath(entry?.modelDir);
    const missing=configured ? await missingTagFiles(id,entry.modelDir) : [];
    const ready=configured&&!missing.length&&localPath(entry?.python)&&await usableFile(entry.python);
    return {id,label:preset.label,url:preset.url,modelDir:configured?entry.modelDir:'',ready:Boolean(ready),missing};
  }));
}
export async function prepareLocalTaggerConfig(dataDir, mode, modelDir) {
  if(!Object.hasOwn(tagsPresets,mode)) throw new Error('未知打标器。');
  const cfg=await loadTagConfigs(dataDir);
  modelDir=typeof modelDir==='string'?modelDir.trim().replace(/^"(.*)"$/,'$1'):'';
  if(!modelDir){ delete cfg[mode]; return cfg; }
  if(!localPath(modelDir)||modelDir.length>560) throw new Error('请输入本机磁盘上的完整目录路径。');
  const missing=await missingTagFiles(mode,modelDir);
  if(missing.length) throw new Error('目录内缺少：'+missing.join('、'));
  const candidates=[cfg[mode]?.python,...Object.values(cfg).map(x=>x?.python),process.env.PROMPT_STUDIO_LITE_TAGGER_PYTHON];
  try {
    if(process.platform==='win32') {
      const where=join(process.env.SystemRoot||'C:\\Windows','System32','where.exe');
      const r=await call(where,['python.exe'],{timeout:1500,windowsHide:true});
      candidates.push(...r.stdout.trim().split(/\r?\n/));
    } else candidates.push('/usr/bin/python3','/usr/local/bin/python3');
  } catch {}
  const depDir=mode==='fine'?(cfg.fine?.depDir||''):'';
  const inspect='import importlib.util,sys; p=sys.argv[1]; p and sys.path.insert(0,p); sys.exit(0 if all(importlib.util.find_spec(m) for m in sys.argv[2:]) else 2)';
  const packages=mode==='fine'?['PIL','torch','transformers']:['PIL','numpy','onnxruntime'];
  for(const python of [...new Set(candidates)].filter(x=>localPath(x)&&!/[\\/]WindowsApps[\\/]/i.test(x))) {
    if(!(await usableFile(python))) continue;
    try {
      await call(python,['-I','-c',inspect,depDir,...packages],{timeout:3500,windowsHide:true});
      return {...cfg,[mode]:{python,modelDir,...(depDir?{depDir}:{})}};
    } catch {}
  }
  throw new Error('没有找到可用的本机 Python 环境。请先安装这些依赖：'+packages.join('、'));
}
let slots = 0;
let tail = Promise.resolve();
async function taggerSlot(signal) {
  signal?.throwIfAborted();
  if (slots >= 4) throw new Error('打标队列已满，请稍后再试。');
  const previous = tail;
  let unlock;
  const slot = new Promise(resolve => { unlock = resolve; });
  tail = previous.then(() => slot);
  slots++;
  let released = false;
  const release = () => { if (!released) { released = true; slots--; unlock(); } };
  return new Promise((resolve, reject) => {
    const abort = () => { release(); reject(signal.reason); };
    signal?.addEventListener('abort',abort,{once:true});
    previous.then(() => {
      signal?.removeEventListener('abort',abort);
      if (signal?.aborted) abort();
      else resolve(release);
    });
  });
}

export async function runLocalImageTagger(dataDir, mode, dataUrl, signal) {
  signal?.throwIfAborted();
  if (!Object.hasOwn(tagsPresets, mode)) throw new Error('未知打标档位。');
  let cfg;
  try { cfg = JSON.parse(await readFile(join(dataDir, '.local-image-taggers.json'), 'utf8')); }
  catch (err) {
    if (err.code === 'ENOENT') return null;
    throw new Error('本机未安装所选打标档位。');
  }
  const opts = cfg?.[mode];
  if (!opts) return null;
  if (![opts.python,opts.modelDir].every(localPath) || (opts.depDir && !localPath(opts.depDir))) throw new Error('本机打标模型路径无效。');
  const hit = /^data:image\/(?:png|jpeg|jpg|webp|gif|bmp|tiff|x-ms-bmp);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
  if (!hit || hit[1].length > Math.ceil(MAX_IMAGE / 3) * 4) throw new Error('请选择 10 MB 以内的 PNG、JPEG、WebP、GIF、BMP 或 TIFF 图片。');
  const bytes = Buffer.from(hit[1], 'base64');
  if (!bytes.length || bytes.length > MAX_IMAGE) throw new Error('图片大小无效。');
  const release = await taggerSlot(signal);
  try {
    signal?.throwIfAborted();
    const tags = await new Promise((resolve, reject) => {
      const child = spawn(opts.python, ['-u', worker, mode, opts.modelDir, opts.depDir || '', String(MAX_PIXELS)], {
        windowsHide: true, stdio: ['pipe','pipe','pipe'],
        env: { ...process.env, PYTHONDONTWRITEBYTECODE:'1', PYTHONUTF8:'1',
          HF_HUB_OFFLINE:'1', TRANSFORMERS_OFFLINE:'1', HF_HOME:join(opts.modelDir,'.local-cache') },
      });
      let output = '', failure = '', problem;
      let stopping = false;
      const abort = () => {
        if (stopping || !child.pid || child.exitCode !== null || child.signalCode !== null) return;
        stopping = true;
        // Windows venv Python can launch a second Python process; stop only this worker tree.
        if (process.platform === 'win32') {
          const killer = spawn(join(process.env.SystemRoot || 'C:\\Windows','System32','taskkill.exe'),
            ['/pid',String(child.pid),'/T','/F'], {windowsHide:true,stdio:'ignore'});
          killer.once('error',() => child.kill());
          killer.once('exit', code => { if (code !== 0 && child.exitCode === null) child.kill(); });
        } else child.kill();
      };
      signal?.addEventListener('abort',abort,{once:true});
      const timer = setTimeout(() => { problem = '本机打标超时，请稍后重试。'; abort(); }, 120000);
      child.stdout.setEncoding('utf8').on('data', s => {
        output += s;
        if (output.length > 16000) { problem = '打标结果过长。'; abort(); }
      });
      child.stderr.setEncoding('utf8').on('data', s => { failure = (failure + s).slice(-3000); });
      child.on('error', err => { console.error('[local tagger]', mode, err.message); clearTimeout(timer); signal?.removeEventListener('abort',abort); reject(new Error('本机打标服务未能启动。')); });
      child.stdin.on('error', () => {});
      child.once('close', code => {
        clearTimeout(timer);
        signal?.removeEventListener('abort',abort);
        if (signal?.aborted) return reject(signal.reason);
        if (problem) return reject(new Error(problem));
        if (code !== 0) {
          console.error('[local tagger]', mode, failure);
          return reject(new Error(code === 2 ? '图片无法读取或尺寸过大。' : '本机打标失败，请检查模型文件。'));
        }
        try {
          const data = JSON.parse(output);
          if (!Array.isArray(data) || data.some(t=>typeof t !== 'string' || t.length>160)) throw new Error();
          resolve(data.slice(0,28));
        } catch { reject(new Error('本机打标返回了无效结果。')); }
      });
      child.stdin.end(bytes);
    });
    return {model:tagsPresets[mode].model, tags};
  } finally { release(); }
}
