const materials=require('../data/pricing/materials.json'),research=require('../data/pricing/cau-material-research.json')
const normalize=s=>String(s??'').normalize('NFKC').toUpperCase().replace(/\s/g,'')
// Only explicitly equivalent count units; never convert set, kg, bottle, or work-unit prices.
const unit=s=>['EA','개','대'].includes(normalize(s))?'EA':normalize(s)
function matches(item,rate){return rate.match.names.some(n=>normalize(n)===normalize(item.name))&&rate.match.specs.some(s=>normalize(s)===normalize(item.spec))&&unit(item.unit)===rate.match.unit}
function materialFor(item,date,{rates=materials.rates,sources=materials.sources}={}){
 const found=rates.filter(r=>matches(item,r)&&r.verified===true&&sources[r.sourceId]?.validFrom<=date&&sources[r.sourceId]?.validTo>=date)
 if(found.length!==1)return null
 const r=found[0],s=sources[r.sourceId]
 if(!Number.isFinite(r.packPrice)||r.packPrice<=0||!Number.isFinite(r.packQuantity)||r.packQuantity<=0||!['excluded','included','unknown'].includes(s.taxBasis))return null
 // These verified records use VAT-excluded or explicitly unknown prices. VAT-inclusive needs a separately verified conversion rule.
 if(s.taxBasis==='included')return null
 const price=Math.round(r.packPrice/r.packQuantity*100)/100
 if(!Number.isFinite(price)||price<=0)return null
 const source={...s,url:s.url+(r.sourceId==='yongsan2026'?'#page=32':'')}
 return {id:r.id,unitPrice:price,source,location:r.location,taxBasis:s.taxBasis,year:s.year,yearLabel:s.priceYear?`${s.priceYear}년 관측 판매가`:`공개자료 ${s.year}년 · 원단가 기준연월 미상`,coverage:r.coverage,formula:`${r.packPrice.toLocaleString('ko-KR')}원 / ${r.packQuantity}${unit(item.unit)==='M'?'m':'개'} = ${price.toLocaleString('ko-KR')}원/${item.unit} · 적용수량 × 환산단가`,note:r.note+' 별도/미반영: '+r.excludes.join(', '),pack:{quantity:r.packQuantity,price:r.packPrice,label:r.packLabel},matchEvidence:'품명·모델/규격 전체·단위 정확 일치 (공백·대소문자만 정규화)',excludes:r.excludes}
}
function researchFor(manifest,item,material){
 if(manifest.noticeId!==research.noticeId)return null
 const e=research.entries.find(e=>normalize(e.name)===normalize(item.name)&&normalize(e.spec)===normalize(item.spec)&&unit(e.unit)===unit(item.unit))
 if(!e)return null
 return {...e,status:material?'단가 연결':'미산정',reason:material?material.matchEvidence:e.status==='단가 연결'?'모델/규격/단위 또는 검증한 적용 기간 불일치. 이전 연결 단가를 자동 적용하지 않습니다.':e.reason,checkedAt:research.checkedAt,references:e.references.map(ref=>{const s=materials.sources[ref.sourceId];return s?{...ref,title:s.title,url:s.url,year:s.year,yearBasis:s.yearBasis}:{...ref}})}
}
module.exports={materials,matches,materialFor,researchFor,unit}
