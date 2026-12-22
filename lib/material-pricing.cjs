const materials=require('../data/pricing/materials.json'),research=require('../data/pricing/cau-material-research.json')
const normalize=s=>String(s??'').normalize('NFKC').toUpperCase().replace(/\s/g,'')
// Only explicitly equivalent count units; never convert set, kg, bottle, or work-unit prices.
const unit=s=>['EA','개','대'].includes(normalize(s))?'EA':normalize(s)
function matches(item,rate){return rate.match.names.some(n=>normalize(n)===normalize(item.name))&&rate.match.specs.some(s=>normalize(s)===normalize(item.spec))&&unit(item.unit)===rate.match.unit}
function materialFor(item,date,{rates=materials.rates,sources=materials.sources}={}){
 const found=rates.filter(r=>matches(item,r)&&r.verified===true&&sources[r.sourceId]?.validFrom<=date&&sources[r.sourceId]?.validTo>=date)
 if(found.length>1)return null
 if(!found.length)return rates===materials.rates?officialFor(item,date):null
 const r=found[0],s=sources[r.sourceId]
 if(!Number.isFinite(r.packPrice)||r.packPrice<=0||!Number.isFinite(r.packQuantity)||r.packQuantity<=0||!['excluded','included','unknown'].includes(s.taxBasis))return null
 // These verified records use VAT-excluded or explicitly unknown prices. VAT-inclusive needs a separately verified conversion rule.
 if(s.taxBasis==='included')return null
 const price=Math.round(r.packPrice/r.packQuantity*100)/100
 if(!Number.isFinite(price)||price<=0)return null
 const source={...s,url:s.url+(r.sourceId==='yongsan2026'?'#page=32':'')}
 return {id:r.id,unitPrice:price,source,location:r.location,taxBasis:s.taxBasis,year:s.year,yearLabel:s.yearLabel??(s.priceYear?`${s.priceYear}년 관측 판매가`:`공개자료 ${s.year}년 · 원단가 기준연월 미상`),coverage:r.coverage,formula:`${r.packPrice.toLocaleString('ko-KR')}원 / ${r.packQuantity}${unit(item.unit)==='M'?'m':'개'} = ${price.toLocaleString('ko-KR')}원/${item.unit} · 적용수량 × 환산단가`,note:r.note+' 별도/미반영: '+r.excludes.join(', '),pack:{quantity:r.packQuantity,price:r.packPrice,label:r.packLabel},matchEvidence:r.mapping?`검증 대응표 일치: ${r.mapping} (표기는 등록한 문자열과 공백·대소문자만 다를 때 연결)`:'품명·모델/규격 전체·단위 정확 일치 (공백·대소문자만 정규화)',excludes:r.excludes}
}
// 조달청 정기자재단가: the BOQ spec must equal one official spec text. Only Φ/∮ symbols, × between numbers, commas and spaces count as notation.
const specKey=s=>String(s??'').normalize('NFKC').toUpperCase().replace(/[∮ØφΦϕ⌀]/g,'Φ').replace(/(\d)\s*[X*×]\s*(?=[\dΦ])/g,'$1×').replace(/[\s,]/g,'')
const numbers=s=>specKey(s).match(/\d+(?:\.\d+)?/g)||[]
const hangulPairs=s=>{const t=specKey(s).replace(/[^가-힣]/g,''),g=new Set();for(let i=0;i<t.length-1;i++)g.add(t.slice(i,i+2));return g}
// Material words: when the BOQ row names a material, the candidate must name the same one (unmarked official rows are usually plain steel).
const MATERIALS={STS:['STS','SUS','스테인리스','스테인레스','스텐'],AL:['AL','알루미늄'],석고:['석고'],SMC:['SMC'],광물섬유:['마이텍스','미네랄'],PE:['폴리에틸렌','PE','HDPE'],PVC:['PVC','염화비닐','비닐전선관'],동합금:['황동','청동','동관','동및동합금'],탄소강:['탄소강','SPP','SPPG','강제전선관','후강','박강'],주철:['주철'],주강:['주강'],흑관:['흑관','흑엘보','흑티','흑리듀서','흑강관'],백관:['백관','백엘보','백티','백리듀서','백강관','아연도']}
const materialPatterns=Object.entries(MATERIALS).map(([group,words])=>[group,new RegExp(words.map(w=>/^[A-Z]+$/.test(w)?`(?<![A-Z])${w}(?![A-Z])`:w).join('|'))])
const materialsOf=s=>{const t=String(s??'').normalize('NFKC').toUpperCase();return new Set(materialPatterns.filter(([,re])=>re.test(t)).map(([g])=>g))}
const official=Object.entries(materials.sources).filter(([,s])=>s.file).map(([sourceId,s])=>{
 const d=require('../data/pricing/'+s.file)
 if(d.sourceId!==sourceId||d.rawSha256!==s.sha256)throw Error('정기자재단가 카탈로그와 출처 SHA가 다릅니다: '+s.file)
 const rows=d.rows.map(([code,spec,u,price])=>({code,spec,unit:u,price,key:specKey(spec)+'|'+unit(u),...priceRow(spec,spec.split(',')[0],u)}))
 const byKey=new Map();for(const r of rows)(byKey.get(r.key)||byKey.set(r.key,[]).get(r.key)).push(r)
 return {sourceId,source:s,announced:d.announced,rows,byKey}
})
const usableOfficial=date=>official.filter(o=>o.source.validFrom<=date&&o.source.validTo>=date&&o.source.taxBasis!=='included')
function officialFor(item,date){
 const keys=new Set([specKey(item.spec),specKey(item.name+','+item.spec)].map(k=>k+'|'+unit(item.unit)))
 const found=usableOfficial(date).flatMap(o=>[...keys].flatMap(k=>o.byKey.get(k)||[]).map(r=>({o,r})))
 if(found.length!==1||!(found[0].r.price>0))return null
 const {o:{source:s},r}=found[0],excludes=['시공·설치','배송·양중','잡자재·할증']
 return {id:'pps-'+r.code,unitPrice:r.price,source:s,location:`정기자재코드 ${r.code} · ${r.spec} · ${r.unit} · 재료비단가`,taxBasis:s.taxBasis,year:s.year,yearLabel:s.yearLabel,coverage:'장비·자재 구매비',formula:`${r.price.toLocaleString('ko-KR')}원/${r.unit} · 적용수량 × 단가`,note:'조달청 정기자재단가 재료비단가. 별도/미반영: '+excludes.join(', '),pack:{quantity:1,price:r.price,label:r.unit},matchEvidence:'정기자재단가 규격 문구와 단위가 1건만 일치 (Φ/∮, 숫자 사이 ×/*, 쉼표·공백 표기만 정규화)',excludes}
}
// Candidates are for staff choice only: every BOQ number must appear in the official spec, and the official item name must overlap the BOQ item name.
// Shared candidate rule for official and company price rows: text = full name+spec, head = the row's item name.
function priceRow(text,head,u){return {unitKey:unit(u),numbers:new Set(numbers(text)),pairs:hangulPairs(text),headPairs:hangulPairs(head),materials:materialsOf(text),diameter:specKey(text).match(/Φ(\d+(?:\.\d+)?)/)?.[1]??null}}
function candidateQuery(item){
 const text=item.name+' '+item.spec,want=numbers(text),pairs=hangulPairs(text)
 if(!want.length||pairs.size<2||/철거|해체|해채|폐기|운반/.test(item.name))return null
 return {want,wantSize:new Set(want).size,pairs,namePairs:hangulPairs(item.name),unitKey:unit(item.unit),materials:materialsOf(text),diameter:specKey(text).match(/(?<![A-WYZ])[DΦ](\d+(?:\.\d+)?)/)?.[1]??null}
}
function candidateScore(q,r){
 if(r.unitKey!==q.unitKey||!q.want.every(n=>r.numbers.has(n)))return null
 const sameMaterial=[...q.materials].some(g=>r.materials.has(g));if(q.materials.size&&!sameMaterial)return null
 let shared=0,head=0;for(const p of q.pairs)if(r.pairs.has(p))shared++
 for(const p of r.headPairs)if(q.namePairs.has(p))head++
 if(!(shared>=2&&shared/q.pairs.size>=0.3&&r.headPairs.size&&head>=Math.min(2,r.headPairs.size)))return null
 return {sameMaterial,sameDiameter:q.diameter!==null&&r.diameter===q.diameter,head:head/r.headPairs.size,shared,extra:r.numbers.size-q.wantSize}
}
const byScore=(a,b)=>b.s.sameMaterial-a.s.sameMaterial||b.s.sameDiameter-a.s.sameDiameter||b.s.head-a.s.head||b.s.shared-a.s.shared||a.s.extra-b.s.extra||a.price-b.price
function officialCandidates(item,date,limit=8){
 const q=candidateQuery(item);if(!q)return []
 const out=[]
 for(const o of usableOfficial(date))for(const r of o.rows){const sc=candidateScore(q,r);if(sc)out.push({code:r.code,spec:r.spec,unit:r.unit,price:r.price,sourceId:o.sourceId,title:o.source.title,announced:o.announced,taxBasis:o.source.taxBasis,url:o.source.url,s:sc})}
 return out.sort(byScore).slice(0,limit).map(({s,...c})=>c)
}
function researchFor(manifest,item,material){
 if(manifest.noticeId!==research.noticeId)return null
 const e=research.entries.find(e=>normalize(e.name)===normalize(item.name)&&normalize(e.spec)===normalize(item.spec)&&unit(e.unit)===unit(item.unit))
 if(!e)return null
 return {...e,status:material?'단가 연결':'미산정',reason:material?material.matchEvidence:e.status==='단가 연결'?'모델/규격/단위 또는 검증한 적용 기간 불일치. 이전 연결 단가를 자동 적용하지 않습니다.':e.reason,checkedAt:research.checkedAt,references:e.references.map(ref=>{const s=materials.sources[ref.sourceId];return s?{...ref,title:s.title,url:s.url,year:s.year,yearBasis:s.yearBasis}:{...ref}})}
}
module.exports={materials,matches,materialFor,officialCandidates,researchFor,unit,specKey,priceRow,candidateQuery,candidateScore,byScore}
