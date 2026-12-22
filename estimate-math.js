;(function(root){
const numeric=v=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&/^\d+(?:\.\d+)?$/.test(v.replaceAll(',','').trim())?Number(v.replaceAll(',','')):null
function calculate(items,overrides={}){
 let subtotal=0,priced=0,taxUnknown=0,taxUnknownSubtotal=0
 const rows=items.map(item=>{
  const o=overrides[item.id]||{},qty=o.quantity!==undefined?numeric(o.quantity):item.quantity,price=o.unitPrice!==undefined?numeric(o.unitPrice):(item.unitPrice??item.pricing?.unitPrice??null)
  const valid=qty!==null&&qty>=0&&price!==null&&price>=0&&Number.isFinite(qty*price)
  let amount=valid?Math.round((qty*price+Number.EPSILON)*100)/100:null
  if(amount!==null&&(!Number.isFinite(amount)||!Number.isFinite(subtotal+amount)))amount=null
  if(amount!==null){priced++;subtotal+=amount;if(o.unitPrice===undefined?item.pricing?.taxBasis==='unknown'&&item.unitPrice==null:o.taxBasis==='unknown'){taxUnknown++;taxUnknownSubtotal+=amount}}
  const pack=item.pricing?.pack,packs=pack&&pack.quantity>1&&qty!==null&&qty>=0?Math.ceil(qty/pack.quantity):null,purchaseReference=packs!==null&&Number.isFinite(packs*pack.price)?{packs,quantity:packs*pack.quantity,amount:packs*pack.price,unusedQuantity:packs*pack.quantity-qty}:null
  return {...item,purchaseReference,effectiveQuantity:qty,effectiveUnitPrice:price,amount,quantityEdited:o.quantity!==undefined,quantityReason:String(o.quantityReason||''),editedAt:o.updatedAt||null,unitPriceEdited:o.unitPrice!==undefined,overrideTaxBasis:o.unitPrice!==undefined&&o.taxBasis?String(o.taxBasis):'',officialCode:o.unitPrice!==undefined&&o.officialCode?String(o.officialCode):'',companyRef:o.unitPrice!==undefined&&o.companyRef?String(o.companyRef):'',normBasis:String(o.normBasis||''),priceSource:String(o.priceSource||(o.unitPrice!==undefined?'직원 입력':item.unitPrice!=null?'내역서 '+item.source.sheet+'!'+(item.source.cells.unitPrice||''):item.pricing?.source?item.pricing.source.title+' · '+(item.pricing.yearLabel||item.pricing.year+'년')+' · '+(item.pricing.trade||item.pricing.location||'')+' ('+item.pricing.code+')':''))}
 })
 return {rows,taxUnknown,taxUnknownSubtotal:Number(taxUnknownSubtotal.toFixed(2)),subtotal:Number(subtotal.toFixed(2)),priced,unpriced:items.length-priced,complete:items.length>0&&priced===items.length,scope:taxUnknown?'세금 기준 미확인 참고금액 '+taxUnknown+'건 포함. 전체 소계에 부가세를 일괄 가산하지 마세요. 구매 포장 잔량·배송·보험료·간접비·이윤은 별도 검토.':'내역 항목의 입력 단가 적용 소계. 구매 포장 잔량·배송·부가세·보험료·간접비·이윤 등 미반영 비용은 별도 검토.'}
}
function table(result){
 const rows=[['품명','규격','단위','내역서 원수량','적용수량','적용단가','금액','수량 출처','수량 원문','수량 수정 사유','단가 출처','대조 상태','대조 내용','대조 출처','AI 이미지 수량 제안 (확정 아님)','이미지 제안 출처','직원 수정 시각','단가·품셈 기준연도','산정 기준일','자동 단가 출처 URL','자동 계산 근거','직원 품셈 계산 근거','미산정·중복 확인','품셈 참고 (소계 미적용)','원단가 연도 근거','세금 기준','단가 확인 위치','미산정 사유·부족 규격','조사 참고자료 (가격 미적용)','롤 구매 참고 (소계 별도)']]
 for(const row of result.rows)rows.push([row.name,row.spec,row.unit,row.quantity,row.effectiveQuantity,row.effectiveUnitPrice,row.amount,row.source.fileName+' / '+row.source.location,row.source.quote,row.quantityEdited?row.quantityReason||'직원 수정 (사유 미입력)':'',row.priceSource,row.comparison.status,row.comparison.note,(row.comparison.references||[]).map(r=>r.fileName+' / '+r.location+': '+r.quote).join(' | '),row.comparison.visionSuggestion?.quantity??'',row.comparison.visionSuggestion?row.comparison.visionSuggestion.fileName+' / '+row.comparison.visionSuggestion.location+' / '+row.comparison.visionSuggestion.quote+' / '+row.comparison.visionSuggestion.status:'',row.editedAt||'',row.pricing?.yearLabel||row.pricing?.year||'',row.pricing?.basisDate||'',row.pricing?.source?.url||'',row.pricing?.formula||'',row.normBasis||'',row.pricing?.duplicateLaborWarning||row.pricing?.note||'',(row.pricing?.candidates||[]).map(c=>c.code+' / '+c.source.year+'년 / '+c.source.url+'#page='+c.page+' / '+c.formula+' / '+c.conditions).join(' | '),row.pricing?.source?.yearBasis||'',row.overrideTaxBasis||row.pricing?.taxBasis||'',row.pricing?.location||'',row.pricing?.research?row.pricing.research.reason+' / '+row.pricing.research.missing.join(', '):'',(row.pricing?.research?.references||[]).map(s=>s.title+' / '+s.url+' / '+s.note).join(' | '),row.purchaseReference?row.purchaseReference.packs+'포장 / '+row.purchaseReference.amount+'원 / 잔량 '+row.purchaseReference.unusedQuantity:''])
 rows.push(['단가 입력 항목 소계','','','','','',result.subtotal,'미산정 항목 '+result.unpriced+'건 · '+result.scope])
 return rows
}
function csv(result){
 const safe=value=>{let s=String(value??'');if(/^[\s]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
 return '\ufeff'+table(result).map(row=>row.map(safe).join(',')).join('\r\n')
}
// Minimal .xlsx (stored ZIP). Text goes in inline strings, which Excel never evaluates as formulas; only amount = qty × price and the subtotal SUM are formulas.
function xlsx(result){
 const rows=table(result),last=rows.length,xml=v=>String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').slice(0,32000).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))
 const col=i=>(i>=26?String.fromCharCode(64+Math.floor(i/26)):'')+String.fromCharCode(65+i%26),isNum=v=>typeof v==='number'&&Number.isFinite(v)
 const body=rows.map((row,r)=>'<row r="'+(r+1)+'">'+row.map((v,c)=>{
  const ref=col(c)+(r+1),style=r===0?' s="2"':c===5||c===6?' s="1"':''
  if(c===6&&r>0&&r<last-1&&isNum(v)&&isNum(row[4])&&isNum(row[5]))return '<c r="'+ref+'"'+style+'><f>E'+(r+1)+'*F'+(r+1)+'</f><v>'+v+'</v></c>'
  if(c===6&&r===last-1&&last>2)return '<c r="'+ref+'" s="3"><f>SUM(G2:G'+(last-1)+')</f><v>'+(isNum(v)?v:0)+'</v></c>'
  if(isNum(v))return '<c r="'+ref+'"'+style+'><v>'+v+'</v></c>'
  if(v===null||v===undefined||v==='')return ''
  return '<c r="'+ref+'" t="inlineStr"'+(r===last-1?' s="2"':style)+'><is><t xml:space="preserve">'+xml(v)+'</t></is></c>'
 }).join('')+'</row>').join('')
 const widths=rows[0].map((_,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+([28,30,7,12,12,13,15][i]||32)+'" customWidth="1"/>').join('')
 const files={
  '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
  '_rels/.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  'xl/workbook.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="견적초안" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
  'xl/styles.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF1F5"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf numFmtId="4" applyNumberFormat="1"/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="4" fontId="1" fillId="2" applyNumberFormat="1" applyFont="1" applyFill="1"/></cellXfs></styleSheet>',
  'xl/worksheets/sheet1.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+widths+'</cols><sheetData>'+body+'</sheetData><autoFilter ref="A1:'+col(rows[0].length-1)+(last-1)+'"/></worksheet>'
 }
 return zip(files)
}
function zip(files){
 const enc=new TextEncoder(),crcTable=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0})
 const crc=b=>{let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0}
 const parts=[],central=[];let offset=0
 const header=(sig,fields)=>{const b=new Uint8Array(fields.reduce((n,[,s])=>n+s,4)),v=new DataView(b.buffer);v.setUint32(0,sig,true);let p=4;for(const [x,s] of fields){s===2?v.setUint16(p,x,true):v.setUint32(p,x,true);p+=s}return b}
 for(const [name,text] of Object.entries(files)){
  const n=enc.encode(name),d=enc.encode(text),c=crc(d),common=[[20,2],[0x800,2],[0,2],[0,2],[0x21,2],[c,4],[d.length,4],[d.length,4],[n.length,2],[0,2]]
  const local=header(0x04034b50,common);parts.push(local,n,d)
  central.push(header(0x02014b50,[[20,2],...common,[0,2],[0,2],[0,2],[0,4],[offset,4]]),n)
  offset+=local.length+n.length+d.length
 }
 const size=central.reduce((s,b)=>s+b.length,0),count=Object.keys(files).length
 const all=[...parts,...central,header(0x06054b50,[[0,2],[0,2],[count,2],[count,2],[size,4],[offset,4],[0,2]])],out=new Uint8Array(all.reduce((s,b)=>s+b.length,0));let p=0
 for(const b of all){out.set(b,p);p+=b.length}
 return out
}
function normCost(recipe,inputs={}){
 if(!recipe?.valid)return {complete:false,unitPrice:null,formula:'유효한 품셈·노임이 없습니다.'}
 const materials=recipe.materials.map(m=>({...m,price:numeric(inputs[m.name]?.price),source:String(inputs[m.name]?.source||'').trim(),year:String(inputs[m.name]?.year||'')}))
 const complete=materials.every(m=>m.price!==null&&m.price>=0&&m.source&&/^\d{4}$/.test(m.year)&&Number(m.year)>=1900&&Number(m.year)<=2200)
 const known=recipe.knownUnitPrice+materials.reduce((sum,m)=>sum+(m.price??0)*m.quantity,0)
 const price=Number.isFinite(known)?Math.round((known+Number.EPSILON)*100)/100:null
 return {complete:complete&&price!==null,unitPrice:complete?price:null,knownUnitPrice:price,formula:recipe.formula+materials.map(m=>' + '+m.name+' '+m.quantity+' × '+(m.price??'미입력')+'원 ('+(m.source||'출처 필요')+' · '+(m.year||'연도 필요')+')').join('')}
}
const api={numeric,calculate,csv,xlsx,normCost};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.BidEstimate=api
})(typeof globalThis!=='undefined'?globalThis:this)
