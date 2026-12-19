
export const STRICT_AXES = Object.freeze({
  identity: '人物外貌', clothing: '服装配饰', pose: '动作表情', scene: '场景',
  camera: '镜头', lighting: '光线天气', props: '道具', style: '画风特效',
});
const ids = {
  base:'identity', body:'identity', hair:'identity', face:'identity',
  clothing:'clothing', accessory:'clothing', pose:'pose', posture:'pose', expression:'pose',
  environment:'scene', scenery:'scene', composition:'camera', camera:'camera',
  lighting:'lighting', weather:'lighting', props:'props', style:'style', artist:'style', effects:'style',
};
const EXCLUSIVE = new Set(['identity','clothing','pose','scene','camera','lighting','style']);
const catalogueCache = new WeakMap();
export const strictSplit = s => String(s || '').split(/[,;\r\n\uFF0C]/).map(t => t.split('|')[0].trim()).filter(Boolean);
export function strictKey(raw) {
  return String(raw||'').trim().replace(/^\(\s*(.+?)\s*:\s*[\d.]+\s*\)$/, '$1').replace(/_/g,' ').replace(/\s+/g,' ').toLowerCase();
}
export const strictCastTag = t => /^(?:[1-9]\d*(?:girl|boy|woman|man)s?|solo|solo focus|multiple (?:girls|boys)|hetero)$/.test(strictKey(t));

// Bind only affirmative, wearable terms from a character's own profile/selection.
// Scene words and arbitrary prose in the prompt are never ownership evidence.
const wearable = /\b(?:glasses|eyewear|sunglasses|monocle|contact lenses?|necklace|pendant|locket|earrings?|ear studs?|ear cuffs?|bracelet|bangle|anklet|wristwatch|watch|hair ornament|hairpin|hair ?clip|hair ?band|headband|choker|brooch|tiara|crown|hair flower|ear piercings?|hair ribbon|hair bow|bowtie|bow tie|necktie|ring|earphones|headphones|eyepatch|goggles|hair scrunchie|scrunchie|hairband|hair accessories|hair accessory|hair stick|hair tie|hair bun cover)$/i;
const accessoryKey = tag => strictKey(tag).replace(/[- ]framed? glasses\b/g, ' glasses');

export function accessoryOwner(character, trigger, profile, selected) {
  const usable = value => value && !strictCastTag(value) && !/^[([]*\d+\s*(?:girls?|boys?|women|men|people)\b/i.test(strictKey(value));
  // A count-led trigger is often an appearance block, not a name.
  let name = [strictSplit(trigger)[0], character.name, character.charZh]
    .map(value => String(value || '').trim()).find(usable) || '';
  const tags = new Map();
  for (const term of [...profile, ...selected]) {
    const key = accessoryKey(term);
    if (!key || !wearable.test(key) || /[,.!?;|]|\b(?:no|without|not|holding|removing|adjusting|wearing|wears|with|off)\b/i.test(key)) continue;
    if (!tags.has(key)) tags.set(key, term);
  }
  const hair = profile.find(t => /^(?:black|brown|blonde|red|auburn|white|silver|blue|green|pink|purple|gray|orange) hair$/.test(strictKey(t)));
  const evidence = [character.gender, character.sex, strictSplit(trigger)[0], ...profile].map(strictKey);
  const female = evidence.some(t => /^(?:1girl|girl|female|(?:adult )?woman|女|女性)$/.test(t));
  const male = evidence.some(t => /^(?:1boy|boy|male|(?:adult )?man|男|男性)$/.test(t));
  if (!name && female !== male) name = female ? 'the woman' : 'the man';
  const label = hair ? name + ' (' + strictKey(hair) + ')' : name;
  const aliases = [name, character.name, character.charZh, label].filter(usable).map(strictKey);
  if (female !== male) aliases.push(...(female ? ['woman','girl','female'] : ['man','boy','male']));
  return { id:character.id, name, label, aliases, tags };
}

// Only a direct, affirmative instruction in the user's own text can move
// an existing fact. Never infer a switch from the model's narrative.
function explicitWearers(actors, input) {
  const text = accessoryKey(input);
  if (!text) return actors;
  const updated = actors.map(actor => ({...actor, tags:new Map(actor.tags)}));
  const known = new Map(actors.flatMap(actor => [...actor.tags]));
  for (const part of text.split(/[.,;。！？，；\n]/).map(t => t.trim())) {
    const zh = part.match(/^(?:今天|这次)?(换给|改由|改让|转给|改成)?([^不别没勿戴]{1,15}?)(?:今天|这次)?来?佩?戴(?:着|上)?(?:黑框|黑色|蓝色)?(眼镜|耳环|耳饰|耳钉)$/);
    const en = part.match(/^(?:the )?(.+?) (?:wears|is wearing|should wear) (.+?)( instead)?$/);
    if (!zh && !en) continue;
    const subject = zh ? zh[2] : en[1];
    const alias = /^(男配|男主|男人|男性)$/.test(subject) ? 'man'
      : /^(女配|女主|女人|女性)$/.test(subject) ? 'woman' : subject;
    const matches = updated.filter(actor => actor.aliases.includes(alias));
    const terms = [...known].filter(([key]) => en ? en[2] === key :
      (zh[3] === '眼镜' ? /\bglasses$/ : /\bearrings?$/).test(key));
    if (terms.length !== 1) continue;
    const [[key, term]] = terms;
    if (matches.length !== 1) {
      // A supporting role may not have a profile. Keep its model wording.
      if ((zh?.[1] || en?.[3]) && ['man','woman'].includes(alias))
        for (const actor of updated) actor.tags.delete(key);
      continue;
    }
    if (zh?.[1] || en?.[3]) for (const actor of updated) actor.tags.delete(key);
    matches[0].tags.set(key, term);
  }
  return updated;
}

export function accessoryBindings(actors, input = '') {
  actors = explicitWearers(actors, input);
  const owners = actors.filter(owner => owner.id && owner.name && owner.tags.size &&
    (!/^the (woman|man)$/.test(owner.name) || actors.filter(a => a.aliases.includes(owner.name.slice(4))).length === 1) &&
    actors.filter(other => strictKey(other.label) === strictKey(owner.label)).length === 1);
  const keys = new Set(owners.flatMap(owner => [...owner.tags.keys()]));
  if (!keys.size) return null;
  const isOwned = tag => keys.has(accessoryKey(tag));
  function attribution(clause) {
    const match = accessoryKey(clause).match(/^(?:only )?(?:(?:the|a|an) )?(?:adult )?(.+?) (?:wears|is wearing|wearing|with|has) (.+)$/);
    if (!match) return null;
    const subject = match[1];
    const subjects = actors.filter(actor => actor.aliases.includes(subject));
    const terms = match[2].split(/\s+and\s+/);
    return { subject, subjects, terms };
  }
  // Only remove standalone model claims about known accessories. User-authored
  // text and clauses with other actions or ambiguous subjects stay intact.
  function cleanGenerated(text) {
    if (!text) return text;
    return text.replace(/[^.!?;\n]+[.!?;]?/g, clause => {
      const fact = attribution(clause.trim().replace(/[.!?;]$/, ''));
      if (!fact || !fact.terms.every(term => keys.has(term))) return clause;
      const knownOther = fact.subjects.length === 1 && fact.terms.some(term => !fact.subjects[0].tags.has(term));
      const opposite = !fact.subjects.length && (
        (['man','male','boy'].includes(fact.subject) && actors.every(actor => actor.aliases.includes('woman'))) ||
        (['woman','female','girl'].includes(fact.subject) && actors.every(actor => actor.aliases.includes('man'))));
      return knownOther || opposite ? '' : clause;
    }).trim();
  }
  function bind(tags, present, context = '', manual = '') {
    const result = tags.filter(tag => !isOwned(tag));
    const facts = [context, ...result].flatMap(text => String(text).split(/[.,;\n]/)).map(attribution).filter(Boolean);
    const active = owners.filter(owner => present.includes(owner.id));
    for (const owner of active) {
      const groups = new Map();
      for (const [key, term] of owner.tags) {
        // Keep already attributed descriptions and explicit changes intact.
        if (accessoryKey(manual).includes(key) || facts.some(fact =>
          fact.subjects.length === 1 && fact.subjects[0] === owner && fact.terms.includes(key))) continue;
        const shared = active.some(other => other !== owner && other.tags.has(key));
        if (!groups.has(shared)) groups.set(shared, []);
        groups.get(shared).push(term);
      }
      for (const [shared, terms] of groups) {
        result.push((shared ? '' : 'Only ') + owner.label + ' wears ' + terms.join(' and ') + '.');
      }
    }
    return result;
  }
  return { isOwned, bind, cleanGenerated, belongsTo:(tag, actor) => actor.tags.has(accessoryKey(tag)) };
}
const unsafe = /\b(?:nsfw|uncensored|nude|naked|topless|bottomless|genitals?|nipples?|pussy|penis|sex|sexual|masturbation|upskirt|underwear|lingerie|bikini|panties|braless|bra|fetish|explicit|cleavage|bare breasts|adult content|underage|loli|shota|bondage)\b/i;
const boiler = /^(?:masterpiece|best quality|high quality|very aesthetic|highres|absurdres|newest|ultra detailed|detailed|safe|sensitive|score [\d_ a-z]+|year [\d]+|fully clothed)$/;
export function strictAxis(raw, categories) {
  const x = strictKey(raw);
  if (!x || x.length>90 || !/^[a-z0-9][a-z0-9 '.()\-:\/]*$/.test(x) || unsafe.test(x) || strictCastTag(x) || boiler.test(x)) return null;
  // Standalone room furnishings only. Do not include actions like "watching tv".
  if (/^(?:rug|tv|television)$/.test(x)) return 'scene';
  if (/^(?:from (?:behind|front|side|above|below)|(?:high|low|dutch) angle|back view|rear view|eye level|profile|overhead(?: view| shot)?|(?:extreme )?close[- ]up|upper body|cowboy shot|full body|medium shot|wide shot|three[- ]quarter view|foreshortening|depth of field|blurry background|soft focus|fisheye|pov)$/.test(x)) return 'camera';
  if (/^(?:daytime|daylight|evening|afternoon|night|nighttime|sunrise|sunset|dusk|dawn|golden hour|blue hour|rain|snow|fog|mist|shade|overcast|sunny|snowing|backlighting|bokeh)|\b(?:light|lighting|shadows|sunlight)$/.test(x)) return 'lighting';
  if (/^(?:indoors?|outdoors?|windows?|seats?|horizon|waves|sand|railings?|reflections?|ceiling|floor|walls?|curtain|blinds|steps|stairs|bookshelves|empty background)$|(?:^|\b)(?:train|tram|subway|railway|street|park|garden|forest|mountain|beach|shore|coast|sea|cafe|restaurant|kitchen|room|classroom|bedroom|hallway|library|stadium|school rooftop|alley|plaza|platform|cityscape|countryside|courtyard|bookstore|museum|studio|background)(?:$| )/.test(x) &&
      !/\b(?:walking|sitting|standing|looking|jacket|uniform|camera|top|depth|film|dress|raincoat)\b/.test(x)) return 'scene';
  if (/\b(?:jacket|sweater|shirt|coat|dress|skirt|trousers|pants|jeans|shorts|uniform|socks|sneakers|shoes|boots|hoodie|cardigan|blouse|armor|robe|cape|kimono|hanfu|tunic|headband|tie|earrings|necklace|bracelet|gloves|scarf|hat|belt|long sleeves|short sleeves|long skirt|pleated skirt)\b$/.test(x)) return 'clothing';
  if (/^(?:bent over|arched back|hips raised|head tilt|walking|running|standing|sitting|crouching|kneeling|squatting|jumping|dancing|waving|smile|smiling|frown|looking (?:back|down|up|away|at viewer)|arms crossed|crossed legs|hands in pockets|arms up|spread arms|hands up|all fours|on all fours|legs apart|spread legs|upside[- ]down|supported on forearms|back arched|body bridge|on back|arm support|breasts squeeze|full nelson position|leaning forward|lying on (?:back|side))$/.test(x)) return 'pose';
  if (/^(?:nffa style|film grain|watercolor|oil painting|vintage|pixel art|flat color|cel shading|manga|monochrome|sepia|gelly body)$/.test(x)) return 'style';
  if (/^(?:umbrella|(?:acoustic )?guitar|book|notebook|smartphone|phone|sword|camera|headphones|lantern|suitcase|briefcase|flower bouquet)$/.test(x)) return 'props';
  if (/^[a-z -]{1,40}\b(?:hair|eyes|skin|glasses|bangs)$|^(?:freckles|ahoge|ponytail|twintails|bob cut|adult (?:woman|man)|slender|tall|short hair)$/.test(x)) return 'identity';
  let map = categories && catalogueCache.get(categories);
  if (!map && Array.isArray(categories)) {
    map = new Map();
    for (const c of categories) if (ids[c?.id]) for (const item of c.items || []) {
      const k = strictKey(item?.en || item);
      const axis = ids[c.id];
      if (k && !map.has(k)) map.set(k,axis);
    }
    catalogueCache.set(categories,map);
  }
  return map?.get(x) || null;
}
function dominant(p) {
  const n=String(p?.name || ''), c=String(p?.cat || '');
  if (p?.id==='preset_447') return ['scene'];
  if (p?.id==='custom_preset_b1a0ebc9' || p?.id==='custom_preset_kumi_text_pose') return ['pose','camera'];
  if (/^(?:场景|地点|建筑)/.test(n)||c==='sceneish') return ['scene'];
  if (/^(?:服装|制服|职业|COS|换装)/i.test(n)||['outfit','prof','cosplay'].includes(c)) return ['clothing'];
  if (/^(?:氛围|光线|光影|天气)/.test(n)) return ['lighting'];
  if (/^(?:视角|镜头|构图|景别|机位|特写)/.test(n)) return ['camera'];
  if (/^(?:表情|动作|姿势|情绪)/.test(n)) return ['pose'];
  if (/^(?:画风|风格|特效)/.test(n)||c==='effect') return ['style'];
  if (/^(?:道具)/.test(n)) return ['props'];
  if (c==='wearAct'||/^服饰动作/.test(n)) return ['clothing','pose'];
  return null;
}
export function inspectStrictPreset(p, catalogue, override) {
  const grouped={}; const unknown=[];
  for (const raw of strictSplit(p?.tags)) {
    const k=strictKey(raw), axis=strictAxis(raw,catalogue);
    if (axis) (grouped[axis] ||= []).push(raw);
    else if (!strictCastTag(raw) && !boiler.test(k) && !unsafe.test(k)) unknown.push(raw);
  }
  const found=Object.keys(grouped).filter(d=>d!=='identity');
  const hint=dominant(p);
  const requested=Array.isArray(override) ? override : (hint?.some(x=>found.includes(x)) ? hint : found);
  return { id:p?.id, name:p?.name, grouped, suggested:[...new Set(requested.filter(x => grouped[x]?.length))], unknown };
}
export function analyzeStrictPresets(list, catalogue, overrides={}, hasCharacter=false) {
  const rows=(Array.isArray(list)?list:[]).filter(p=>p?.id).map(p=>inspectStrictPreset(p,catalogue,overrides[p.id]));
  const locked={}, owners={}, conflicts=[];
  for (const row of rows) {
    for (const axis of row.suggested) {
      if (axis==='identity' && hasCharacter) continue;
      const terms=row.grouped[axis];
      if (locked[axis] && EXCLUSIVE.has(axis)) {
        const existing=new Set(locked[axis].map(strictKey)), next=new Set(terms.map(strictKey));
        if (![...existing].every(t=>next.has(t))||existing.size!==next.size) {
          conflicts.push({axis, names:[owners[axis],row.name]});
          continue;
        }
      }
      locked[axis]=[...new Map([...(locked[axis]||[]),...terms].map(t=>[strictKey(t),t])).values()];
      owners[axis]=owners[axis]||row.name;
    }
  }
  return {rows,locked,conflicts};
}
