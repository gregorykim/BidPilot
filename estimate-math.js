;(function(root){
const numeric=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v.replaceAll(',','').trim())?Number(v.replaceAll(',','')):null
function calculate(items,overrides={}){
 let subtotal=0,priced=0,taxUnknown=0,taxUnknownSubtotal=0
 const rows=items.map(item=>{
  const o=overrides[item.id]||{},qty=o.quantity!==undefined?numeric(o.quantity):item.quantity,price=o.unitPrice!==undefined?numeric(o.unitPrice):(item.unitPrice??item.pricing?.unitPrice??null)
  const valid=qty!==null&&qty>=0&&price!==null&&price>=0&&Number.isFinite(qty*price)
  let amount=valid?Math.round((qty*price+Number.EPSILON)*100)/100:null
  if(amount!==null&&(!Number.isFinite(amount)||!Number.isFinite(subtotal+amount)))amount=null
  if(amount!==null){priced++;subtotal+=amount;if(item.pricing?.taxBasis==='unknown'&&o.unitPrice===undefined&&item.unitPrice==null){taxUnknown++;taxUnknownSubtotal+=amount}}
  const pack=item.pricing?.pack,packs=pack&&pack.quantity>1&&qty!==null&&qty>=0?Math.ceil(qty/pack.quantity):null,purchaseReference=packs!==null&&Number.isFinite(packs*pack.price)?{packs,quantity:packs*pack.quantity,amount:packs*pack.price,unusedQuantity:packs*pack.quantity-qty}:null
  return {...item,purchaseReference,effectiveQuantity:qty,effectiveUnitPrice:price,amount,quantityEdited:o.quantity!==undefined,quantityReason:String(o.quantityReason||''),editedAt:o.updatedAt||null,unitPriceEdited:o.unitPrice!==undefined,normBasis:String(o.normBasis||''),priceSource:String(o.priceSource||(o.unitPrice!==undefined?'직원 입력':item.unitPrice!=null?'내역서 '+item.source.sheet+'!'+(item.source.cells.unitPrice||''):item.pricing?.source?item.pricing.source.title+' · '+(item.pricing.yearLabel||item.pricing.year+'년')+' · '+(item.pricing.trade||item.pricing.location||'')+' ('+item.pricing.code+')':''))}
 })
 return {rows,taxUnknown,taxUnknownSubtotal:Number(taxUnknownSubtotal.toFixed(2)),subtotal:Number(subtotal.toFixed(2)),priced,unpriced:items.length-priced,complete:items.length>0&&priced===items.length,scope:taxUnknown?'세금 기준 미확인 참고금액 '+taxUnknown+'건 포함. 전체 소계에 부가세를 일괄 가산하지 마세요. 구매 포장 잔량·배송·보험료·간접비·이윤은 별도 검토.':'내역 항목의 입력 단가 적용 소계. 구매 포장 잔량·배송·부가세·보험료·간접비·이윤 등 미반영 비용은 별도 검토.'}
}
function csv(result){
 const safe=value=>{let s=String(value??'');if(/^[\s]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
 const rows=[['품명','규격','단위','내역서 원수량','적용수량','적용단가','금액','수량 출처','수량 원문','수량 수정 사유','단가 출처','대조 상태','대조 내용','대조 출처','AI 이미지 수량 제안 (확정 아님)','이미지 제안 출처','직원 수정 시각','단가·품셈 기준연도','산정 기준일','자동 단가 출처 URL','자동 계산 근거','직원 품셈 계산 근거','미산정·중복 확인','품셈 참고 (소계 미적용)','원단가 연도 근거','세금 기준','단가 확인 위치','미산정 사유·부족 규격','조사 참고자료 (가격 미적용)','롤 구매 참고 (소계 별도)']]
 for(const row of result.rows)rows.push([row.name,row.spec,row.unit,row.quantity,row.effectiveQuantity,row.effectiveUnitPrice,row.amount,row.source.fileName+' / '+row.source.location,row.source.quote,row.quantityEdited?row.quantityReason||'직원 수정 (사유 미입력)':'',row.priceSource,row.comparison.status,row.comparison.note,(row.comparison.references||[]).map(r=>r.fileName+' / '+r.location+': '+r.quote).join(' | '),row.comparison.visionSuggestion?.quantity??'',row.comparison.visionSuggestion?row.comparison.visionSuggestion.fileName+' / '+row.comparison.visionSuggestion.location+' / '+row.comparison.visionSuggestion.quote+' / '+row.comparison.visionSuggestion.status:'',row.editedAt||'',row.pricing?.yearLabel||row.pricing?.year||'',row.pricing?.basisDate||'',row.pricing?.source?.url||'',row.pricing?.formula||'',row.normBasis||'',row.pricing?.duplicateLaborWarning||row.pricing?.note||'',(row.pricing?.candidates||[]).map(c=>c.code+' / '+c.source.year+'년 / '+c.source.url+'#page='+c.page+' / '+c.formula+' / '+c.conditions).join(' | '),row.pricing?.source?.yearBasis||'',row.pricing?.taxBasis||'',row.pricing?.location||'',row.pricing?.research?row.pricing.research.reason+' / '+row.pricing.research.missing.join(', '):'',(row.pricing?.research?.references||[]).map(s=>s.title+' / '+s.url+' / '+s.note).join(' | '),row.purchaseReference?row.purchaseReference.packs+'포장 / '+row.purchaseReference.amount+'원 / 잔량 '+row.purchaseReference.unusedQuantity:''])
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
