const num=v=>Number(String(v).replace(/,/g,''))
const normal=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/fan/g,'팬').replace(/닥트|duct/g,'덕트').replace(/valve/g,'밸브').replace(/[＾^]/g,'').replace(/[^\p{L}\p{N}]/gu,'')
function family(name){const n=normal(name);if(/급기.*팬|급기.*송풍기/.test(n))return 'supply_fan';if(/배기.*팬|배기.*송풍기/.test(n))return 'exhaust_fan';if(/후드/.test(n))return 'hood';if(/실내기/.test(n))return 'ghp_indoor';if(/GHP|가스.*히트.*펌프/i.test(String(name)))return 'ghp_outdoor';return 'other'}
function scope(item){return /철거|해체|탈거/.test(item.name)?'remove':/기존|재사용/.test(item.name)?'existing':'install'}
function billAttributes(item){
 const s=String(item.spec||'').normalize('NFKC'),m=s.match(/([\d,.]+)\s*CMH/i),p=s.match(/([\d,.]+)\s*(?:MMAQ|mmAq)/i),kw=s.match(/([\d,.]+)\s*KW/i),dim=s.match(/([\d,]+)\s*[*x×]\s*([\d,]+)\s*[*x×]\s*([\d,]+)/i)
 const f=family(item.name);if(f.startsWith('ghp_')){const model=s.toUpperCase().match(/\b[A-Z]{1,8}\d[A-Z0-9-]{5,}\b/);return {family:f,model:model?model[0].replace(/[^A-Z0-9]/g,''):'',coolingKw:(String(item.name)+' '+s).match(/냉방(?:능력)?[:\s]*([\d,.]+)\s*kW/i)?num((String(item.name)+' '+s).match(/냉방(?:능력)?[:\s]*([\d,.]+)\s*kW/i)[1]):null,heatingKw:(String(item.name)+' '+s).match(/난방(?:능력)?[:\s]*([\d,.]+)\s*kW/i)?num((String(item.name)+' '+s).match(/난방(?:능력)?[:\s]*([\d,.]+)\s*kW/i)[1]):null}}
 return {family:f,productFlow:m?num(m[1]):null,pressure:p?num(p[1]):null,motorTotalKw:kw?num(kw[1]):null,dimensions:dim?dim.slice(1).map(num):[]}
}
const eq=(a,b)=>a!==null&&b!==null&&Math.abs(a-b)<=Math.max(1e-6,Math.abs(b)*1e-5)
function score(a,b){
 if(a.family!==b.family||a.family==='other')return null
 if(a.family.startsWith('ghp_')){const same=a.model&&b.model&&normal(a.model)===normal(b.model);const capacityConflict=['coolingKw','heatingKw'].some(k=>b[k]!==null&&!eq(a[k],b[k]));return same?{score:300,exact:!capacityConflict,reasons:['장비 종류 일치','모델명 완전 일치',...(capacityConflict?['냉난방 용량 차이·미확인']:[])]}:null}
 if(a.family==='hood')return a.dimensions?.length===3&&b.dimensions?.length===3&&a.dimensions.every((n,i)=>eq(n,b.dimensions[i]))?{score:150,exact:true,reasons:['후드 W×D×H 일치']}:null
 if(!a.productFlow||!b.productFlow)return null
 const relative=Math.abs(a.productFlow-b.productFlow)/Math.max(a.productFlow,b.productFlow)
 if(relative>.22)return null
 const sameFlow=eq(a.productFlow,b.productFlow),samePressure=eq(a.pressure,b.pressure),sameMotor=eq(a.motorTotalKw,b.motorTotalKw)
 return {score:(sameFlow?100:50*(1-relative))+(samePressure?20:0)+(sameMotor?20:0),exact:sameFlow&&samePressure&&sameMotor,reasons:[sameFlow?'제품 풍량 일치':'제품 풍량 차이 '+Number((relative*100).toFixed(1))+'%',samePressure?'정압 일치':'정압 차이·미확인',sameMotor?'총 소비전력 일치':'총 소비전력 차이·미확인']}
}
function assign(groups,items){
 const nodes=[],map=new Map(),used=new Set(),countUnit=v=>/^(ea|개|대)$/i.test(String(v||'').trim())
 for(const [key,rows] of groups){const o=rows[0];if(!o.attributes||!rows.some(r=>r.verification?.quantityAgreed))continue
  const possible=items.filter(i=>scope(i)===o.scope).map(item=>({item,...score(o.attributes,billAttributes(item))})).filter(c=>Number.isFinite(c.score)).sort((a,b)=>b.score-a.score)
  const insufficient=o.attributes.family.startsWith('ghp_')?!o.attributes.model:o.attributes.family==='hood'?o.attributes.dimensions?.length!==3:!o.attributes.productFlow
  const candidates=possible.filter(c=>countUnit(c.item.unit)&&countUnit(o.unit))
  nodes.push({key,rows,candidates});map.set(key,{candidates,insufficient,modelAlternatives:o.attributes.family.startsWith('ghp_')?items.filter(i=>scope(i)===o.scope&&billAttributes(i).family===o.attributes.family&&!candidates.some(c=>c.item.id===i.id)).slice(0,8):[],unitConflicts:possible.filter(c=>!countUnit(c.item.unit)||!countUnit(o.unit)).map(c=>c.item),match:null,ambiguous:false})
 }
 // Allocate most distinctive matches first; quantities never participate in identity scoring.
 const edges=nodes.flatMap(n=>n.candidates.map(c=>({...c,key:n.key}))).sort((a,b)=>b.score-a.score)
 for(const edge of edges){const state=map.get(edge.key);if(state.match||used.has(edge.item.id))continue
  const remaining=state.candidates.filter(c=>!used.has(c.item.id))
  if(remaining.length>1&&Math.abs(remaining[0].score-remaining[1].score)<8){state.ambiguous=true;continue}
  if(remaining[0]?.item.id!==edge.item.id)continue
  state.match=edge;state.ambiguous=false;used.add(edge.item.id)
 }
 for(const state of map.values())state.available=state.candidates.filter(c=>!used.has(c.item.id))
 return map
}
function key(obs){const a=obs.attributes;if(!a)return null;if(a.family.startsWith('ghp_'))return JSON.stringify([a.family,normal(a.model),obs.scope]);return JSON.stringify(a.family==='hood'?[a.family,a.dimensions,obs.scope]:[a.family,a.productFlow,a.pressure,a.motorTotalKw,obs.scope])}
module.exports={normal,family,scope,billAttributes,score,assign,key,eq}
