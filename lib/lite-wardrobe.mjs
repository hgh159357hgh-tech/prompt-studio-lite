// Bundled everyday outfits for Lite's opt-in preset wardrobe mode.
// The descriptive prompt and explicit clothing controls are handled separately.
const collection = [
  { theme:'daily', outfit:['sage green sweatshirt','wide leg linen pants','canvas sneakers'] },
  { theme:'daily', outfit:['cream knit cardigan','striped t-shirt','olive cropped trousers','loafers'] },
  { theme:'daily', outfit:['blue denim overshirt','white t-shirt','khaki trousers','sneakers'] },
  { theme:'daily', outfit:['plaid button-down shirt','dark blue jeans','brown ankle boots'] },
  { theme:'studio', outfit:['charcoal blazer','pale blue shirt','straight leg trousers','leather loafers'] },
  { theme:'studio', outfit:['navy overshirt','cream blouse','pleated midi skirt','flat shoes'] },
  { theme:'outside', outfit:['lightweight windbreaker','cargo trousers','walking shoes'] },
  { theme:'outside', outfit:['orange raincoat','gray jeans','waterproof boots'] },
  { theme:'outside', outfit:['teal track jacket','black joggers','running shoes'] },
  { theme:'shore', outfit:['white linen shirt','navy bermuda shorts','canvas slip-on shoes'] },
  { theme:'shore', outfit:['sand-colored short-sleeved shirt','light blue linen trousers','flat sandals'] },
];
const sceneVocab = [
  ['shore', /海边|海岸|码头|beach|boardwalk|seaside|harbor/i],
  ['outside', /下雨|徒步|运动场|跑步|雨天|rainy|hiking|trail|running track/i],
  ['studio', /办公|图书馆|工作室|office|library|studio/i],
];
function drawPresets(hint,n,rng) {
  const theme=sceneVocab.find(([,rule])=>rule.test(String(hint??'')))?.[0]??'daily';
  const best=collection.filter(x=>x.theme===theme);
  const alternatives=collection.filter(x=>x.theme==='daily'&&theme!=='daily');
  const shuffle=items=>items.map(item=>({item,order:rng()})).sort((a,b)=>a.order-b.order).map(x=>x.item);
  const draft=[...shuffle(best),...shuffle(alternatives)];
  const count=Math.max(1,Math.min(80,Math.trunc(Number(n))||1));
  return Array.from({length:count},(_,i)=>draft[i%draft.length].outfit.slice());
}
export function pickPresetCloth(hint,_rating,rng=Math.random) {
  return drawPresets(hint,1,rng)[0];
}
export function pickPresetClothSets(hint,count,_rating,rng=Math.random) {
  return drawPresets(hint,count,rng);
}
