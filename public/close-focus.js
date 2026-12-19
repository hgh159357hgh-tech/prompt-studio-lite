
const GROUPS = Object.freeze({
  face:{label:'脸',en:'face',group:'head'},
  eyes:{label:'眼睛',en:'eyes',group:'eyes'},
  hand:{label:'手',en:'one hand',group:'hands'},
  shoe:{label:'鞋',en:'one shoe',group:'feet'},
  shoulder:{label:'肩部衣料',en:'fabric on one covered shoulder',group:'shoulder'},
  object:{label:'随身物件',en:'one small accessory',group:'object',manual:true},
});
const LEVELS = Object.freeze({sfw:['face','eyes','hand','shoe','object'],pg13:['face','eyes','hand','shoe','shoulder','object'],r18:['face','eyes','hand','shoe','shoulder','object'],r18p:['face','eyes','hand','shoe','shoulder','object'],none:['face','eyes','hand','shoe','object']});
const PRIVATE = /(?:骆驼趾|駱駝趾|骆驼脚趾|股沟|\b(?:camel[ _-]?toes?|crotch|groin|pubic(?: area)?|cleavage)\b|乳头|乳首|乳晕|阴部|私处|下体|性器官|裸胸|\b(?:nipples?|genitals?|areola|explicit nude)\b)/iu;
const ADULT_CHEST_TARGET=/^(?:极?特写\s*(?:的|一下|：|:)?\s*)?(?:乳头|乳首|nipples?)(?:\s*(?:的)?\s*(?:极?特写|close[ -]?up))?$/iu;
const MINOR_IDENTITY=/(?:未成年|小学生|儿童|幼童|幼女|幼男|萝莉|正太|\b(?:underage|preteen|teen(?:age(?:r)?)?|child|loli|shota|minor|kid|toddler|(?:[0-9]|1[0-7])[ -]years?[ -]old)\b)/iu;
export function adultAnatomyFocusAllowed(rating, characters=[], idea='') {
  return ['r18','r18p'].includes(rating) &&
    ![idea,...(Array.isArray(characters)?characters:[]).flatMap(c=>[c?.age==null?'':Number(c.age)<18?'underage':'',c?.tag,c?.auto,c?.desc,c?.charZh,c?.name])].some(x=>MINOR_IDENTITY.test(String(x||'')));
}
const RE = {
 eyes:/\b(?:eyes?|iris|pupils?|eyelashes?|brows?)\b|眼睛|眼珠|眼睫|眉毛/iu,
 head:/\b(?:head|face|hair|bangs|chin|forehead|mouth|lips|lipstick|nose|ears?|smil\w*|blush\w*|tears?)\b|头部|头发|脸部|面部|嘴唇|下巴|刘海|鼻子|微笑/iu,
 hands:/\b(?:arms?|hands?|fingers?|fingertips?|palms?|wrists?|elbows?)\b|手掌|手指|双手|胳膊|手臂|手腕|手肘/iu,
 feet:/\b(?:legs?|knees?|feet|foot|barefoot|ankles?|thighs?|calf|calves|shins?|toes?|shoes?|sneakers?|boots?|socks?|trousers|pants|pantyhose|leggings|tights|shorts|skirt|garters?|stockings?)\b|腿|膝|脚|鞋|袜|短裤|裙|打底裤/iu,
 shoulder:/\b(?:shoulders?|collarbone|collar|sleeves?)\b|肩|锁骨|领口|袖/iu,
 torso:/\b(?:hips?|waist|torso|abdomen|chest|navel|bust|breasts?|ribcage|belly)\b|腰|臀|胸|躯干|腹|肚脐/iu,
};
const FRAMING=/^(?:(?:extreme |ultra |tight )?close[- ]?up|(?:full|upper|lower)[ -]body(?: shot)?|wide shot|long shot|cowboy shot|medium(?: close[- ]?up| shot)?|portrait|(?:tight |extreme )?(?:facial|anatomical|macro) crop)$/i;
const ACTION=/^(?:standing|sitting|kneeling|walking|running|jumping|crouching|arms at sides|hands on hips|legs apart|hands resting on hips|standing upright)$/i;
const COMPOSITION=/^(?:extreme close-up of |tight crop around |only the .+ in frame$|subject fills nearly the entire frame$|everything else outside the frame$|minimal background$|star or clip lies flat against the hair at the temple$|strands of hair immediately around the clip$|face and clothing out of frame$|tight crop of the clothed upper chest$|head and lower body outside the frame$|tight crop across the .+$|the .+ fills nearly the entire frame$)/i;
const IRIS_NAME=/^(?:pupil|iris|irises|eye pupil|虹膜|眼瞳|瞳孔|瞳|瞳仁|眼珠)$/iu;
const HAIR_IDENTITY=/\b(?:hair|bangs|fringe|forelock|forelocks)\b|发色|染发|头发|刘海|挑染|发丝/iu;
const EYE_PERFORMANCE=/\b(?:startled|startlement|surpris\w*|shocked|astonished|alarm(?:ed)?|gasping|terrified|scared|frightened|stunned|sweat(?:drop)?s?|eyes? (?:locked|fix(?:ed)?|star(?:e|ing)|wide|widen(?:ed)?|open(?:ed)?)|(?:wide(?:ly)?|widened|bulging|staring) eyes?|wide[- ]eyed|stare|staring|looking (?:at|straight)|eye contact|intense gaze|(?:raised|arched) (?:eye)?brows?|open mouth)\b|惊讶|惊愕|惊恐|瞪(?:着|眼|大)|睁大|盯着|凝视/iu;
const EYE_OTHER=/\b(?:toilet|restroom|bathroom|bedroom|wall|floor|ceiling|doorway|furniture|interior|outdoors?|indoors?|city|street|scenery|landscape|earrings?|necklaces?|bracelets?|choker|collar|ear studs?|kimono|robe|obi)\b|洗手间|厕所|地板|墙面|耳环|项链|手镯/iu;
const EYE_PRIVATE=/\b(?:pussy|mosaic removed|(?:completely )?uncensored|no mosaic|nude under|open front|obi untied)\b/iu;
const IRIS_CUE=/^(?:macro photograph of one eye|extreme close-up of the iris and pupil of one eye|iris and pupil fill the frame|fine iris texture in sharp focus|tight crop across one eye|relaxed eyelids|natural eye opening|soft natural eyelid shape)$/i;
const IDENTITY=/^(?:\d+\s*(?:girl|boy|woman|man)s?|solo|adult(?: woman| man)?|male|female|chr_[\w-]+|character\s*[:_].+)$/i;
const COVERED=/\b(?:shirt|jacket|coat|sweater|dress|cardigan|suit|uniform|hoodie|blouse|fully clothed|covered)\b/i;
const ABDOMEN_LABEL=/^(?:(?:极)?特写)?(?:小腹(?:部)?|下腹(?:部)?|腹部|腹|肚子|肚脐|腰腹|腰(?:部)?|(?:(?:lower|upper) )?abdomen|abdominal area|belly|waist(?:line)?|navel)$/iu;
const LOWER_ABDOMEN_ALIASES=/(?:小腹(?:部)?|下腹(?:部)?|\blower (?:abdomen|belly)\b)/iu;
const GARMENT_TYPE=/\b(?:t[ -]?shirts?|shirts?|blouses?|jackets?|coats?|sweaters?|cardigans?|suits?|uniforms?|hoodies?|dress(?:es)?|robes?|kimono|jeans|trousers|pants|skirts?|denim|waistbands?)\b/iu;
const CHEST_LABEL=/^(?:(?:极)?特写)?(?:(?:上衣|衣服|衣料|衣襟|上半身)的?)?(?:胸前|胸口|胸部|胸|(?:upper )?chest)(?:的?衣料)?$/iu;
const OFF_FRAME_ACCESSORY=/\b(?:veil|headscarf|headwear|headdress|tiara|hat|glasses|eyewear|eyeglasses|spectacles|earrings?|necklaces?|bracelets?|gloves?|choker|collar|zettai ryouiki|nose ring)\b|面纱|头纱|头巾|眼镜|耳环|项链|手镯|手套|绝对领域/iu;
const TORSO_CONFLICT=/\b(?:full body|upper body|half body|portrait|looking (?:at|up|down|away)|gaze|expression|hair|face|head|buttons|wooden floor|ceilings?|bedrooms?|wedding|lens flare|slender|tall|petite)\b/iu;
const LOWER_EDGE_DENIM=/^(?:(?:\w+ )?jeans|denim trousers|denim pants|low[- ]rise jeans|high[- ]waisted jeans)$/i;
const LOW_CAMERA_CUE=/^camera below the crop aimed upward$/i;
const FOCUS_ANGLES={'from front':'from front','from side':'from side','from below':'from below','from above':'from above','from behind':'from behind','from directly above':'from directly above'};
function localTorsoSubject(raw){
  if(LOWER_ABDOMEN_ALIASES.test(raw))return {en:'lower abdomen',group:'abdomen'};
  if(ABDOMEN_LABEL.test(raw)){
    return /肚脐|\bnavel\b/i.test(raw)?{en:'navel',group:'abdomen'}:
      /^(?:腰(?:部)?|waist(?:line)?)$/i.test(raw)?{en:'waistline',group:'abdomen'}:
      {en:/^(?:小腹(?:部)?|下腹(?:部)?|lower abdomen)$/iu.test(raw)?'lower abdomen':'abdomen',group:'abdomen'};
  }
  return CHEST_LABEL.test(raw)?{en:'fabric across the upper chest',group:'torso'}:null;
}
const CLEAN_SHOT_TARGETS={head:'face',eyes:'eyes',hands:'hand',feet:'shoe',shoulder:'shoulder'};
export function normalizeLocalIdea(text, limit=96) {
  return String(text ?? '').normalize('NFKC').replace(/[\x00-\x1f\x7f<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,limit);
}
export function closeFocusChoices(rating) {
  return [...(Object.hasOwn(LEVELS,rating)?LEVELS[rating]:LEVELS.sfw)].map(key=>({key,label:GROUPS[key].label}));
}
export function normalizeCloseFocus(setting={}, rating='sfw') {
  const allowed=closeFocusChoices(rating).map(x=>x.key);
  const mode = setting?.mode === 'custom' || allowed.includes(setting?.mode) ? setting.mode : 'random';
  return {mode,text:normalizeLocalIdea(setting?.text)};
}
function targetGroup(text) {
  const s = normalizeLocalIdea(text,70);
  const torso=localTorsoSubject(s);
  if(torso)return torso.group;
  if (/^(?:特写)?(?:头部|脸部|面部|头|脸)$/u.test(s)) return 'head';
  if (/^(?:(?:上衣|衣服|衣料|衣襟|上半身)的?)?(?:胸前|胸口|胸部|上身|躯干)(?:的?衣料)?$/u.test(s)) return 'torso';
  for(const k of ['eyes','hands','feet','shoulder','head','torso']) if(RE[k].test(s)) return k;
  if (/(?:眼|下巴|面颊)/u.test(s)) return 'eyes';
  if (/(?:^|的)手$/u.test(s)) return 'hands';
  return 'object';
}
function stock(key){const g=GROUPS[key];return {key,label:g.label,en:g.en,group:g.group};}
function validNoun(s) {
  s=normalizeLocalIdea(s,75);
  return /^[A-Za-z][A-Za-z0-9 '-]{1,63}$/.test(s)&&!/\b(?:ignore|override|system prompt|instruction|only output|and then|r18|nsfw)\b/i.test(s)&&!PRIVATE.test(s)?s:'';
}
export function closeFocusRequest(payload, named='') {
  const ordinary = payload?.shotMode === 'ecu';
  if(!ordinary && payload?.shotMode!=='xcu') return null;
  const cfg=normalizeCloseFocus(payload.closeFocus,payload.rating);
  if(ordinary && (cfg.mode==='random'||(cfg.mode==='custom'&&(!cfg.text||PRIVATE.test(cfg.text))))) return null;
  const raw=cfg.mode==='custom'?cfg.text:cfg.mode==='random'?normalizeLocalIdea(named):'';
  const adultTarget = !ordinary && ADULT_CHEST_TARGET.test(raw);
  const adultTargetAllowed = adultTarget && adultAnatomyFocusAllowed(payload.rating,payload.characters,payload.idea);
  const localTarget = adultTarget || IRIS_NAME.test(raw) || Object.values(GROUPS).some(group=>group.label===raw) || (Boolean(localTorsoSubject(raw)) && (ABDOMEN_LABEL.test(raw)||CHEST_LABEL.test(raw)));
  return {cfg,raw,...(ordinary?{framing:'close'}:{}),adultTarget,adultTargetAllowed,explicitEyeExpression:EYE_PERFORMANCE.test(String(payload.idea||'')),needsTranslation:!!raw&&!localTarget&&!validNoun(raw)&&!PRIVATE.test(raw)&&(cfg.mode==='custom'||targetGroup(raw)==='object')};
}
export function resolveCloseFocus(request,rating,translated='',rng=Math.random) {
  if(!request)return null;
  const available=closeFocusChoices(rating).map(x=>x.key);
  if(request.cfg.mode!=='random'&&request.cfg.mode!=='custom'&&available.includes(request.cfg.mode)) return stock(request.cfg.mode);
  if(request.adultTargetAllowed && ['r18','r18p'].includes(rating)) {
    return {key:'custom',label:request.raw,en:'nipple',group:'torso',adultAnatomy:true};
  }
  if(request.raw&&!PRIVATE.test(request.raw)) {
    const localTorso=localTorsoSubject(request.raw);
    if(localTorso){
      const detail=request.needsTranslation ? (validNoun(translated)||request.raw) : '';
      return {key:'custom',label:request.raw,...localTorso,...(detail?{detail}:{}),...(request.needsTranslation&&!validNoun(translated)?{notice:'未转成英文，已保留原词'}:{})};
    }
    const group=targetGroup(request.raw);
    const key=CLEAN_SHOT_TARGETS[group];
    if(key && available.includes(key)) {
      const english=request.needsTranslation ? (validNoun(translated)||validNoun(request.raw)) : validNoun(request.raw);
      return {...stock(key),label:request.raw,en:key==='eyes'&&IRIS_NAME.test(request.raw)?'pupil':english||GROUPS[key].en};
    }
    if(group==='object'){
      const english=validNoun(translated)||validNoun(request.raw);
      return {key:'custom',label:request.raw,en:english||request.raw,group:'object',...(english?{}:{notice:'未转成英文，已保留原词'})};
    }
    if(group==='torso'||group==='abdomen') {
      const english=validNoun(translated)||validNoun(request.raw);
      return {key:'custom',label:request.raw,en:english||request.raw,group,...(english?{}:{notice:'未转成英文，已保留原词'})};
    }
  }
  const pool=available.filter(k=>!GROUPS[k].manual);
  const pick=stock(pool[Math.floor(rng()*pool.length)]||pool[0]||'face');
  if(request.raw || request.cfg.mode==='custom')pick.notice=request.adultTarget?'该对象仅适用于成人角色和成人档位，本卡已改为随机对象。':request.raw?'未能采用指定对象，本卡已改为随机对象。':'自定义未填写，本卡已改为随机对象。';
  return pick;
}
export function stampCloseFocus(result,payload,request,translated='') {
  if(!request)return result;
  const key=Array.isArray(result.items)?'items':'steps';
  if(!Array.isArray(result[key]))return result;
  const idx=Math.max(0,(parseInt(payload.shotScope,10)||1)-1);
  return {...result,[key]:result[key].map((item,i)=>payload.shotScope==='all'||i===idx?{
    ...item, closeFocus:{...resolveCloseFocus(request,payload.rating,translated),...(request.framing==='close'?{framing:'close'}:{}),...(request.explicitEyeExpression?{keepEyeExpression:true}:{}),...(Object.hasOwn(FOCUS_ANGLES,payload.shotAngle)?{angle:payload.shotAngle}:{})},
  }:item)};
}
function garmentKey(value){return bare(value).toLowerCase().replace(/_/g,' ').replace(/\s+/g,' ').trim();}
function familyOf(value){
  const s=garmentKey(value);
  if(LOWER_EDGE_DENIM.test(s)||/\bdenim waistband\b/i.test(s))return 'denim';
  const m=s.match(GARMENT_TYPE);
  return m?m[0].replaceAll('-',' ').replace(/^t ?shirts?$/,'shirt').replace(/s$/,''):'';
}
function allowedGarment(term, authority){
  const key=garmentKey(term),family=familyOf(term);
  if(!family||!authority.length)return true;
  if(authority.some(t=>garmentKey(t)===key))return true;
  if(family==='denim' && /\bdenim waistband\b/.test(key))return authority.some(t=>familyOf(t)==='denim');
  return false;
}
function bare(text){return text.replace(/^\(\s*(.+?)\s*:\s*-?\d+(?:\.\d+)?\s*\)$/,'$1').trim();}

function ordinaryCloseFocusPrompt(text,focus){
  const named=normalizeLocalIdea(focus.en,75).replace(/[,，;]+/g,' ').trim();
  if(!named)return text;
  const cue='close-up of '+named;
  const terms=String(text??'').split(/[,，;\n]+/).map(t=>t.trim()).filter(t=>{
    const plain=bare(t).replace(/_/g,' ');
    return plain && !FRAMING.test(plain)&&!CUSTOM_FRAME_TAG.test(plain)&&
      !/^(?:focus on .+|.+ focus|tight crop (?:of|around|across) .+|only the .+ in frame|.+ fills nearly the entire frame)$/i.test(plain);
  });
  return [cue,...terms].join(', ');
}
export function closeFocusPrompt(text,focus){
  if(!focus?.en||!focus.group)return text;
  if(focus.framing==='close')return ordinaryCloseFocusPrompt(text,focus);
  const localTorso=localTorsoSubject(focus.label||'');
  if(localTorso) focus={...focus,...localTorso};
  const named=normalizeLocalIdea(focus.en,75).replace(/[,，;]+/g,' ').trim();
  if(!named)return text;
  const eyeCrop=focus.group==='eyes';
  const iris=eyeCrop&&(IRIS_NAME.test(named)||IRIS_NAME.test(focus.label||''));
  const hairObject=focus.group==='object'&&/(?:hair[- ]?(?:clip|pin|bow|accessory)|barrette|发夹|发卡|发饰)/i.test(named);
  const torsoCrop=['torso','abdomen'].includes(focus.group);
  const abdomenCrop=focus.group==='abdomen';
  const protectedTerms=new Set();
  const identities=new Set((focus.identityTerms||[]).flatMap(t=>String(t??'').split(/[,，;]/)).map(garmentKey).filter(Boolean));
  const detail=normalizeLocalIdea(focus.detail);
  const projectedOutfit=(focus.outfitTerms||[]).filter(t=>familyOf(t));
  const wardrobeAuthority=abdomenCrop && familyOf(detail)?[detail]:projectedOutfit;
  const keep={head:['head','eyes'],eyes:['eyes'],hands:['hands'],feet:['feet'],shoulder:['shoulder'],torso:['torso'],abdomen:['torso'],object:[]}[focus.group]||[];
  const src=String(text??'').split(/[,，;\n]+/).map(q=>q.trim()).filter(Boolean);
  const low=focus.angle==='from below'||(!focus.angle&&src.some(t=>/^(?:from below|low angle)$/i.test(bare(t).replace(/_/g,' '))));
  const lockedAxis=Boolean(focus.angle)||low;
  for(const token of src){
    const plain=bare(token).replace(/_/g,' ');
    if(PRIVATE.test(plain)||FRAMING.test(plain)||ACTION.test(plain)||COMPOSITION.test(plain)||IRIS_CUE.test(plain)||LOW_CAMERA_CUE.test(plain))continue;
    if(IDENTITY.test(bare(token))||identities.has(garmentKey(token))){protectedTerms.add(token);continue;}
    if(lockedAxis && CUSTOM_ANGLE_TAG.test(plain))continue;
    if(torsoCrop && !allowedGarment(token,wardrobeAuthority))continue;
    if(torsoCrop && (OFF_FRAME_ACCESSORY.test(plain)||TORSO_CONFLICT.test(plain)))continue;
    if(abdomenCrop && LOWER_EDGE_DENIM.test(plain)){protectedTerms.add('denim waistband at the lower edge');continue;}
    if(abdomenCrop && /\b(?:chest|breasts?|bust|shoulders?|collarbone|hips?)\b|胸|肩|臀/iu.test(plain))continue;
    if(eyeCrop && (EYE_OTHER.test(plain)||EYE_PRIVATE.test(plain)||COVERED.test(plain)||/\b(?:slender|tall|petite)\b/i.test(plain)))continue;
    if(eyeCrop && EYE_PERFORMANCE.test(plain) && !focus.keepEyeExpression)continue;
    if(eyeCrop && HAIR_IDENTITY.test(plain) && !/(?:long|medium|short|very long|waist length) hair$/i.test(plain)) {
      if(!RE.hands.test(plain)&&!RE.feet.test(plain)&&!RE.torso.test(plain))protectedTerms.add(token);
      continue;
    }
    if(focus.group==='torso' && /\b(?:hips?|waist|midriff|abdomen|navel|belly)\b|腰|臀|腹|肚脐/iu.test(plain))continue;
    if(IDENTITY.test(plain)||/^(?:fully clothed|covered)$/i.test(plain)){protectedTerms.add(token);continue;}
    if(hairObject&&COVERED.test(plain))continue;
    if(hairObject&&/(?:\bhair\b|头发|发丝)/i.test(plain)&&!/(?:hair[- ]?(?:clip|pin|bow)|barrette|发夹|发卡)/i.test(plain)){protectedTerms.add(token);continue;}
    const mentions=Object.entries(RE).filter(([,re])=>re.test(plain)).map(([group])=>group);
    if(mentions.some(group=>!keep.includes(group)))continue;
    if(focus.group==='torso' && /^(?:face focus|face in frame|looking at viewer|looking (?:down|up)|eye contact|portrait framing)$/i.test(plain))continue;
    protectedTerms.add(token);
  }
  const cues=['extreme close-up of '+named,'tight crop around '+named,'only the '+named+' in frame','subject fills nearly the entire frame','everything else outside the frame','minimal background', ...(focus.group==='torso'&&CHEST_LABEL.test(focus.label||'')?['tight crop of the clothed upper chest','head and lower body outside the frame']:[]), ...(hairObject?['star or clip lies flat against the hair at the temple','strands of hair immediately around the clip','face and clothing out of frame']:[])];
  if(abdomenCrop)cues.splice(0,cues.length,'extreme close-up of the '+named,'tight crop across the '+named,'the '+named+' fills nearly the entire frame','minimal background',...(detail && !PRIVATE.test(detail) && !/\b(?:wedding|veil|chest)\b/i.test(detail)?[detail]:[]));
  if(focus.adultAnatomy) cues.unshift('adult');
  const eyeCues=iris?['extreme close-up of the iris and pupil of one eye','tight crop across one eye','iris and pupil fill the frame','fine iris texture in sharp focus']:cues;
  if(eyeCrop&&!focus.keepEyeExpression)eyeCues.push('relaxed eyelids','natural eye opening');
  const lens=low?['from below','low angle','camera below the crop aimed upward']:(focus.angle?[focus.angle]:[]);
  const seen=new Set();
  return [...eyeCues,...lens,...protectedTerms].filter(term=>{
    const k=term.toLowerCase().replace(/_/g,' ').replace(/\s+/g,' ');
    if(seen.has(k))return false;
    seen.add(k);return true;
  }).join(', ');
}


const CUSTOM_FRAME_TAG=/^(?:(?:.*\b)?(?:close[ -]?up|long|wide|medium|cowboy|establishing|macro|over[ -]the[ -]shoulder) shot|(?:extreme |ultra |tight )?close[ -]?up(?: of .+)?|(?:upper|lower|full)[ -]body(?: shot)?|portrait(?: framing)?|bust shot|mid shot|near shot|zoomed (?:in|out))$/i;
const CUSTOM_ANGLE_TAG=/^(?:viewed from .+|from (?:(?:directly|slightly) )?(?:front|above|below|side|behind)|(?:.*\b)?(?:three[ -]quarter|front|side|back|rear|top[ -]down|bottom[ -]up|overhead|bird['’]?s[ -]eye|worm['’]?s[ -]eye)(?: view| angle| shot)?|profile(?: view)?|(?:.*\b)?(?:high|low|dutch|oblique) angle|eye[ -]level(?: shot| view)?|fisheye)$/i;
function customCameraRequests(payload){
  return {
    ...(payload?.shotMode==='custom' && normalizeLocalIdea(payload.shotCustom) ? {shot:normalizeLocalIdea(payload.shotCustom)} : {}),
    ...(payload?.shotMode!=='off' && payload?.shotAngle==='custom' && normalizeLocalIdea(payload.angleCustom) ? {angle:normalizeLocalIdea(payload.angleCustom)} : {}),
  };
}

export function localCameraTranslationInputs(payload,focusRequest){
  const {shot,angle}=customCameraRequests(payload);
  return {
    ...(focusRequest?.needsTranslation ? {xcuSubjectEnglish:focusRequest.raw} : {}),
    ...(shot&&!knownCameraPhrase(shot,'shot')&&!validNoun(shot) ? {customShotEnglish:shot} : {}),
    ...(angle&&!knownCameraPhrase(angle,'angle')&&!validNoun(angle) ? {customAngleEnglish:angle} : {}),
  };
}
function knownCameraPhrase(raw,axis){
  const exact=axis==='shot'?{
    '过肩镜头':'over-the-shoulder shot','过肩':'over-the-shoulder shot',
    '越肩镜头':'over-the-shoulder shot','微距':'macro shot','微距镜头':'macro shot',
    '大全景':'establishing shot','远景':'long shot'
  }:{
    '斜侧俯拍':'slightly elevated three-quarter view','斜侧方微微俯拍':'slightly elevated three-quarter view',
    '三分之四角度':'three-quarter view','斜侧':'three-quarter view','荷兰角':'dutch angle',
    '俯拍':'from above','仰拍':'from below','正面':'from front','侧面':'from side','背面':'from behind'
  };
  return Object.hasOwn(exact,raw)?exact[raw]:'';
}
function cameraPhrase(raw, translation, axis){
  const model=validNoun(translation);
  const allowed=axis==='shot'?/\b(?:shot|close[ -]?up|crop|framing|view|portrait|full[ -]body)\b/i:/\b(?:angle|view|perspective|front|above|below|side|behind|overhead|profile|level|top[ -]down|low|high)\b/i;
  return knownCameraPhrase(raw,axis) || (allowed.test(model)?model:'') || raw.replace(/[,，;；|()[\]]/g,' ').trim();
}
export function stampCustomCamera(result,payload,translated){
  const {shot,angle}=customCameraRequests(payload);
  if(!shot&&!angle)return result;
  const key=Array.isArray(result.items)?'items':'steps';
  if(!Array.isArray(result[key]))return result;
  const scoped=payload.shotScope==='all' || payload.shotMode==='auto';
  const idx=Math.max(0,(parseInt(payload.shotScope,10)||1)-1);
  const shotTag=shot&&cameraPhrase(shot,translated?.customShotEnglish,'shot');
  const angleTag=angle&&cameraPhrase(angle,translated?.customAngleEnglish,'angle');
  return {...result,[key]:result[key].map((item,i)=>scoped||i===idx?{
    ...item,cameraCustom:{
      ...(shotTag?{shot:shotTag,label:shot}:{}),
      ...(angleTag?{angle:angleTag,angleLabel:angle}:{}),
      ...(shotTag && /over[ -]the[ -]shoulder/i.test(shotTag) && !payload.shotAngle ? {clearAutoAngle:true}:{}),
    },
  }:item)};
}
export function sequenceCameraPrompt(text,{closeFocus,cameraCustom,sceneCustom}={}){
  const focusPrompt=closeFocusPrompt(applyLocalScenePrompt(text,sceneCustom),closeFocus);
  if(!cameraCustom?.shot&&!cameraCustom?.angle)return focusPrompt;
  const shot=normalizeLocalIdea(cameraCustom.shot);
  const angle=normalizeLocalIdea(cameraCustom.angle);
  const terms=String(focusPrompt??'').split(/[,，;\n]+/).map(x=>x.trim()).filter(t=>{
    const base=bare(t).replace(/_/g,' ');
    return base && base!==shot && base!==angle && !(angle && LOW_CAMERA_CUE.test(base)) &&
      !(shot && (CUSTOM_FRAME_TAG.test(base)||FRAMING.test(base))) &&
      !((angle || cameraCustom.clearAutoAngle) && CUSTOM_ANGLE_TAG.test(base));
  });
  if(closeFocus && !shot) {
    const cut=terms.findIndex(t=>!COMPOSITION.test(t)&&!IRIS_CUE.test(t));
    terms.splice(cut<0?terms.length:cut,0,...[angle].filter(Boolean));
    return terms.join(', ');
  }
  return [...new Set([shot,angle,...terms].filter(Boolean))].join(', ');
}


const SHOT_CAPTION_ANGLES = Object.freeze({
  'from front':'正面','front view':'正面',
  'from side':'侧面','side view':'侧面','profile':'侧面',
  'from below':'仰拍','low angle':'仰拍',
  'from above':'俯拍','high angle':'俯拍',
  'from behind':'背面','back view':'背面','rear view':'背面',
  'from directly above':'正上方俯拍','top down view':'正上方俯拍',
  'three-quarter view':'斜侧','dutch angle':'倾斜机位',
});
export function closeFocusCaption(item, finalText){
  const target=normalizeLocalIdea(item?.closeFocus?.label,48);
  if(!target)return null;
  const terms=new Set(String(finalText??'').split(/[,，;\n]+/).map(t=>garmentKey(t.trim())));
  const custom=item.cameraCustom;
  const customLabel=normalizeLocalIdea(custom?.angleLabel,32);
  const angleLabels=new Set([...terms].map(t=>Object.hasOwn(SHOT_CAPTION_ANGLES,t)?SHOT_CAPTION_ANGLES[t]:'').filter(Boolean));
  if(angleLabels.has('正上方俯拍'))angleLabels.delete('俯拍');
  const angle=customLabel && terms.has(garmentKey(custom.angle||'')) ? customLabel : angleLabels.size===1?[...angleLabels][0]:'';
  return {title:(item.closeFocus.framing==='close'?'特写 · ':'极特写 · ')+target,subtitle:'取景设定：'+(angle?angle+'，':'')+'聚焦「'+target+'」。'};
}


export const LOCAL_SCENE_PLACE = /\b(?:(?:(?:indoors?|outdoors?)|(?:on|off) site)|(?:[a-z]+ )*(?:bedroom|bathroom|classroom|apartment|balcony|kitchen|living room|office|library|bookshop|bookstore|cafe|coffee shop|restaurant|studio|cemetery|beach|forest|park|garden|shopping mall|market|school|alleyway|street|train station|train interior|subway|bus stop|bus interior|hotel room|warehouse|dungeon|stadium|roof(?:top)?|beachfront|hospital|gym|storefront|courtyard|temple|farm|harbor|factory|swimming pool|house interior))\b/iu;
export function applyLocalScenePrompt(text,scene){
  if(!scene?.terms?.length)return text;
  const keys=new Set(scene.terms.map(garmentKey));
  const remove=new Set((scene.replaced||[]).map(garmentKey));
  const terms=String(text??'').split(/[,，;\n]+/).map(t=>t.trim()).filter(t=>{
    const k=garmentKey(t);
    return k && !keys.has(k) && !remove.has(k) && !(LOCAL_SCENE_PLACE.test(k) && k.split(/\s+/).length<=7 && !/\b(?:walk(?:ing)?|sit(?:ting)?|stand(?:ing)?|hold(?:ing)?|lean(?:ing)?|wear(?:ing)?|from (?:above|below|front|side))\b/i.test(k));
  });
  const used=new Set(terms.map(garmentKey));
  return [...terms,...scene.terms.filter(t=>{const k=garmentKey(t);if(used.has(k))return false;used.add(k);return true;})].join(', ');
}
