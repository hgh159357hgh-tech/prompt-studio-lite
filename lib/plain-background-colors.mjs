// A concrete paint swatch is fixed at prompt preparation, not chosen by the image model.
const PALETTE = ['red','yellow','green','blue','pink','purple','orange','teal'];
const ZH = {
  '白':'white','黑':'black','红':'red','橙':'orange','黄':'yellow','绿':'green','青':'teal',
  '蓝':'blue','紫':'purple','粉':'pink','灰':'gray','米':'beige','米白':'off-white','奶白':'cream',
  '浅红':'light red','浅黄':'light yellow','浅绿':'light green','浅蓝':'light blue','深蓝':'dark blue','深绿':'dark green',
  '珊瑚红':'coral red','鹅黄':'pastel yellow','天蓝':'sky blue','薄荷绿':'mint green','薰衣草紫':'lavender',
};
const colorName='(?:'+Object.keys(ZH).sort((a,b)=>b.length-a.length).join('|')+')';
const zhFront=new RegExp('(?:^|[\\s，。；;,.、：:（(]|用|要|是|画|选|一个|指定|换成|换为|改成|改为|改用)(?:纯)?('+colorName+')色?(?:的|纯色)?背景');
const zhBack=new RegExp('背景(?:颜色|底色)?\\s*(?:(?:设定?为|使用|用|选|指定|是|为|[：:])\\s*)?(?:纯)?('+colorName+')(?:色|(?=[，。；,;.！!）)\\s]|$))');
const enColor='(?:light |dark |pale |pastel |bright |deep |mint |sky |coral |navy )?(?:white|black|gray|grey|red|yellow|green|blue|pink|purple|orange|teal|beige|brown|cream|lavender|ivory|off-white|navy|cyan|turquoise|magenta|burgundy|gold|silver)';
const enFront=new RegExp('(?:^|[,;:]\\s*|\\b(?:a|the|with|use|on|make it) )(?:(?:solid|plain) )?('+enColor+') background\\b','i');
const keepColor=new RegExp('^(?:solid |plain )?'+enColor+' background$','i');
const randomColor=/(?:背景(?:颜色)?\s*(?:可(?:以)?|要|请)?\s*随机|(?:背景)?颜色\s*(?:可(?:以)?|要|请)?\s*随机|随机(?:的)?背景(?:颜色)?|random(?:ized)? background colou?r|background colou?r (?:can be )?random)/i;
const noPlain=/(?:不要|不想要|禁止|避免)\s*(?:纯色|单色|空白|简单)背景|\b(?:not|no|avoid)\s+(?:solid|plain|monochrome) background\b/i;
const explicitPlain=/(?:纯色|单色)[^，。；;,.、（）()\n]{0,16}背景|\b(?:solid|monochrome) background\b/i;

export function plainBackgroundColorPlan(idea,{plainOnly=false}={}) {
  const s=String(idea||'');
  if(noPlain.test(s)) return null;
  const zh=s.match(zhFront)?.[1]||s.match(zhBack)?.[1];
  const fixed=zh?ZH[zh]:s.match(enFront)?.[1]?.toLowerCase();
  const randomized=randomColor.test(s);
  if(fixed) return {fixed,perCard:false};
  if(explicitPlain.test(s)||randomized&&!plainOnly) return {fixed:'',perCard:randomized};
  return null;
}

export function applyPlainBackgroundColors(shared,items,plan,random=Math.random,proposed=[]) {
  if(!plan) return {shared,items};

  const semantic=Array.isArray(proposed)?[...new Set(proposed.slice(0,24).map(x=>typeof x==='string'?x.trim().toLowerCase().replace(/\s+background$/,'').replace(/\s+/g,' '):'').filter(x=>/^[a-z]+(?:[ -][a-z]+){0,5}$/.test(x)&&x.length<=48&&x!=='white'&&!/\b(?:plain|solid|scene|room|wall|lighting|gradient|pattern|background|foreground)\b/.test(x)))]:[];
  const base=semantic.length?semantic:PALETTE;
  const swatches=[...base];
  function take() {
    if(!swatches.length) swatches.push(...base);
    return swatches.splice(Math.min(swatches.length-1,Math.floor(random()*swatches.length)),1)[0]+' background';
  }
  const clean=terms=>terms.filter(tag=>{const term=String(tag).trim().toLowerCase();return !keepColor.test(term) && !(/\s+background$/.test(term)&&semantic.includes(term.replace(/\s+background$/,'')));});
  const common=clean(shared);
  if(!plan.perCard)common.push(plan.fixed?plan.fixed+' background':take());
  return {shared:common,items:items.map(it=>({...it,tags:[...clean(it.tags),...(plan.perCard?[take()]:[])]}))};
}
