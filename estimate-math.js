;(function(root){
const numeric=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v.replaceAll(',','').trim())?Number(v.replaceAll(',','')):null
function calculate(items,overrides={}){
 let subtotal=0,priced=0
 const rows=items.map(item=>{
  const o=overrides[item.id]||{},qty=o.quantity!==undefined?numeric(o.quantity):item.quantity,price=o.unitPrice!==undefined?numeric(o.unitPrice):(item.unitPrice??item.pricing?.unitPrice??null)
  const valid=qty!==null&&qty>=0&&price!==null&&price>=0&&Number.isFinite(qty*price)
  let amount=valid?Math.round((qty*price+Number.EPSILON)*100)/100:null
  if(amount!==null&&(!Number.isFinite(amount)||!Number.isFinite(subtotal+amount)))amount=null
  if(amount!==null){priced++;subtotal+=amount}
  return {...item,effectiveQuantity:qty,effectiveUnitPrice:price,amount,quantityEdited:o.quantity!==undefined,quantityReason:String(o.quantityReason||''),editedAt:o.updatedAt||null,unitPriceEdited:o.unitPrice!==undefined,normBasis:String(o.normBasis||''),priceSource:String(o.priceSource||(o.unitPrice!==undefined?'직원 입력':item.unitPrice!=null?'내역서 '+item.source.sheet+'!'+(item.source.cells.unitPrice||''):item.pricing?.source?item.pricing.source.title+' · '+item.pricing.year+'년 · '+item.pricing.trade+' ('+item.pricing.code+')':''))}
 })
 return {rows,subtotal:Number(subtotal.toFixed(2)),priced,unpriced:items.length-priced,complete:items.length>0&&priced===items.length,scope:'내역 항목의 입력 단가 적용 소계. 부가세·보험료·간접비·이윤 등 미반영 비용은 별도 검토.'}
}
function csv(result){
 const safe=value=>{let s=String(value??'');if(/^[\s]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
 const rows=[['품명','규격','단위','내역서 원수량','적용수량','적용단가','금액','수량 출처','수량 원문','수량 수정 사유','단가 출처','대조 상태','대조 내용','대조 출처','AI 이미지 수량 제안 (확정 아님)','이미지 제안 출처','직원 수정 시각','단가·품셈 기준연도','산정 기준일','자동 단가 출처 URL','자동 계산 근거','직원 품셈 계산 근거','미산정·중복 확인','품셈 참고 (소계 미적용)']]
 for(const row of result.rows)rows.push([row.name,row.spec,row.unit,row.quantity,row.effectiveQuantity,row.effectiveUnitPrice,row.amount,row.source.fileName+' / '+row.source.location,row.source.quote,row.quantityEdited?row.quantityReason||'직원 수정 (사유 미입력)':'',row.priceSource,row.comparison.status,row.comparison.note,(row.comparison.references||[]).map(r=>r.fileName+' / '+r.location+': '+r.quote).join(' | '),row.comparison.visionSuggestion?.quantity??'',row.comparison.visionSuggestion?row.comparison.visionSuggestion.fileName+' / '+row.comparison.visionSuggestion.location+' / '+row.comparison.visionSuggestion.quote+' / '+row.comparison.visionSuggestion.status:'',row.editedAt||'',row.pricing?.year||'',row.pricing?.basisDate||'',row.pricing?.source?.url||'',row.pricing?.formula||'',row.normBasis||'',row.pricing?.duplicateLaborWarning||row.pricing?.note||'',(row.pricing?.candidates||[]).map(c=>c.code+' / '+c.source.year+'년 / '+c.source.url+'#page='+c.page+' / '+c.formula+' / '+c.conditions).join(' | ')])
 rows.push(['단가 입력 항목 소계','','','','','',result.subtotal,'미산정 항목 '+result.unpriced+'건 · '+result.scope])
 return '\ufeff'+rows.map(row=>row.map(safe).join(',')).join('\r\n')
}
function normCost(recipe,inputs={}){
 if(!recipe?.valid)return {complete:false,unitPrice:null,formula:'유효한 품셈·노임이 없습니다.'}
 const materials=recipe.materials.map(m=>({...m,price:numeric(inputs[m.name]?.price),source:String(inputs[m.name]?.source||'').trim(),year:String(inputs[m.name]?.year||'')}))
 const complete=materials.every(m=>m.price!==null&&m.price>=0&&m.source&&/^\d{4}$/.test(m.year)&&Number(m.year)>=1900&&Number(m.year)<=2200)
 const known=recipe.knownUnitPrice+materials.reduce((sum,m)=>sum+(m.price??0)*m.quantity,0)
 const price=Number.isFinite(known)?Math.round((known+Number.EPSILON)*100)/100:null
 return {complete:complete&&price!==null,unitPrice:complete?price:null,knownUnitPrice:price,formula:recipe.formula+materials.map(m=>' + '+m.name+' '+m.quantity+' × '+(m.price??'미입력')+'원 ('+(m.source||'출처 필요')+' · '+(m.year||'연도 필요')+')').join('')}
}
const api={numeric,calculate,csv,normCost};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.BidEstimate=api
})(typeof globalThis!=='undefined'?globalThis:this)
