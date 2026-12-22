const catalog=require('../data/pricing/catalog.json'),materialPricing=require('./material-pricing.cjs')
const norm=s=>String(s||'').replace(/\s/g,'')
const unit=s=>norm(s).toUpperCase().replace(/㎡|M²/g,'M2')
const usable=(s,date)=>/^\d{4}-\d{2}-\d{2}$/.test(date)&&date>=s.validFrom&&date<=s.validTo
function wage(trade,date){const w=catalog.wages.find(w=>w.trade===trade);if(!w||!usable(catalog.sources[w.sourceId],date))return null;return {...w,source:{...catalog.sources[w.sourceId],url:w.url}}}
function recipe(id,date){
 const r=catalog.recipes.find(r=>r.id===id);if(!r)return null
 const source=catalog.sources[r.sourceId],labor=r.labor.map(l=>({...l,wage:wage(l.trade,date)})),valid=usable(source,date)&&labor.every(l=>l.wage)
 const laborUnitPrice=valid?labor.reduce((s,l)=>s+l.quantity*l.wage.price,0):null
 const toolUnitPrice=valid?laborUnitPrice*r.toolPercent/100:null
 return {...r,source,valid,labor,laborUnitPrice,toolUnitPrice,knownUnitPrice:valid?laborUnitPrice+toolUnitPrice:null,formula:valid?labor.map(l=>`${l.trade} ${l.quantity}인 × ${l.wage.price}원`).join(' + ')+(r.toolPercent?` + 인력비의 ${r.toolPercent}% 공구손료`:''):'기준일에 유효한 품셈·노임 자료 없음'}
}
// companyCandidates is passed only for on-screen responses so private company prices never enter saved manifests or reports.
function attach(manifest,{basisDate=manifest.pricing?.basisDate||new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'}),companyCandidates=null}={}){
 const hasSeparateLabor=(manifest.items||[]).some(i=>/^(인건비|노무비)$/.test(norm(i.name)))
 const items=(manifest.items||[]).map(item=>{
  const laborRow=/^(인건비|노무비)$/.test(norm(item.name)),trade=norm(item.spec),w=laborRow&&['인','인일','인·일'].includes(norm(item.unit))?wage(trade,basisDate):null
  const candidateIds=/바닥보양/.test(norm(item.name))&&unit(item.unit)==='M2'?['floor-fabric','floor-paper']:/(천장형|4Way|4WAY).*실내기|무풍4Way실내기/i.test(norm(item.name))&&unit(item.unit)==='대'?['ceiling-indoor-16']:[]
  const candidates=candidateIds.map(id=>recipe(id,basisDate))
  const pricing={status:w?'자동 산정':candidates.length?'품셈 조건 확인':'단가 자료 필요',coverage:w?'직접노무비':'미산정',unitPrice:w?.price??null,basisDate,year:w?.source.year??(candidates.length?2026:null),formula:w?`적용수량(인·일 가정) × ${w.price}원/인·일`:'',source:w?.source||null,trade:w?.trade||null,code:w?.code||null,note:w?w.source.note: candidates.length?'품셈 계산은 참고값입니다. 구매가격·자재비를 포함한 항목 단가로 자동 합산하지 않습니다.':'모델·규격·단위가 확인된 공개 단가 또는 거래처 견적이 필요합니다.',candidates,duplicateLaborWarning:hasSeparateLabor&&candidates.length?'내역서에 인건비가 별도 계상되어 있습니다. 품셈의 설치 노무비를 추가하면 이중 계산될 수 있습니다.':null}
  const material=materialPricing.materialFor(item,basisDate)
  if(material)Object.assign(pricing,{...material,status:'공개 재료단가 연결',trade:null,code:material.id})
  pricing.research=materialPricing.researchFor(manifest,item,material)
  pricing.materialCandidates=!material&&!laborRow&&item.unitPrice==null?materialPricing.officialCandidates(item,basisDate):[]
  if(companyCandidates)pricing.companyCandidates=!laborRow&&item.unitPrice==null?companyCandidates(item,{basisDate}):[]
  return {...item,pricing}
 })
 return {...manifest,items,pricing:{version:catalog.version+'+'+materialPricing.materials.version,basisDate,checkedAt:catalog.checkedAt,autoFilled:items.filter(i=>i.pricing.unitPrice!==null&&i.unitPrice==null).length,laborFilled:items.filter(i=>i.pricing.coverage==='직접노무비').length,materialFilled:items.filter(i=>i.pricing.coverage==='장비·자재 구매비').length,researched:items.filter(i=>i.pricing.research).length,normCandidates:items.filter(i=>i.pricing.candidates.length).length,materialCandidates:items.filter(i=>i.pricing.materialCandidates.length).length,...(companyCandidates?{companyCandidates:items.filter(i=>i.pricing.companyCandidates.length).length}:{}),sources:[...Object.values(catalog.sources),...Object.values(materialPricing.materials.sources)],scope:'직접노무비와 정확히 연결한 공개 구매단가의 참고 소계. 세금 기준 미확인 가격·구매 포장 잔량·배송·간접비를 확인하세요. 품셈 참고값은 소계에 중복 합산하지 않습니다.'}}
}
module.exports={catalog,attach,wage,recipe,unit}
