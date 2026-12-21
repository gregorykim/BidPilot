const {createHash}=require('node:crypto')
const compact=v=>String(v??'').replace(/\s+/g,'').normalize('NFKC')
const {numeric,calculate}=require('../estimate-math.js')
const column=cell=>String(cell).match(/^[A-Z]+/)?.[0]||String(cell).split(':')[0]
function extractQuantities(doc){
 const tables=doc.parsed.tables||[],usable=[]
 for(const table of tables){
  if(/집계|원가|대비|일위|단가산출|설정/.test(table.sheet))continue
  const headerIndex=table.rows.findIndex(row=>{const v=row.cells.map(c=>compact(c.value));return v.some(s=>/^(품명|명칭|공종명|자재명|내역명)$/.test(s))&&v.includes('단위')&&v.includes('수량')})
  if(headerIndex<0)continue
  usable.push({table,headerIndex})
 }
 const primary=usable.some(({table})=>/내역/.test(table.sheet))?usable.filter(({table})=>/내역/.test(table.sheet)):usable
 const items=[]
 for(const {table,headerIndex} of primary){
  const header=table.rows[headerIndex],find=pattern=>column(header.cells.find(c=>pattern.test(compact(c.value)))?.cell||'')
  const cols={name:find(/^(품명|명칭|공종명|자재명|내역명)$/),spec:find(/^규격$/),unit:find(/^단위$/),quantity:find(/^수량$/)}
  const next=table.rows[headerIndex+1],subheader=next?.cells.some(c=>/^(단가|금액)$/.test(compact(c.value)))?next:null
  let priceColumn=find(/^단가$/)
  if(subheader){const total=header.cells.find(c=>/^(합계|계)$/.test(compact(c.value)));if(total&&subheader.cells.some(c=>column(c.cell)===column(total.cell)&&compact(c.value)==='단가'))priceColumn=column(total.cell)}
  for(const row of table.rows.slice(headerIndex+(subheader?2:1))){
   const map=Object.fromEntries(row.cells.map(c=>[column(c.cell),c])),get=kind=>map[cols[kind]]?.value
   const name=String(get('name')||'').trim(),unit=String(get('unit')||'').trim()
   if(!name||!unit||/^(합계|소계|계|총계|품명)$/.test(compact(name))||compact(unit)==='단위')continue
   const quantity=numeric(get('quantity')),rawPrice=map[priceColumn]?.value,price=numeric(rawPrice)
   const source={fileId:doc.id,fileName:doc.name,sheet:table.sheet,row:row.row,cells:{name:map[cols.name]?.cell,spec:map[cols.spec]?.cell,unit:map[cols.unit]?.cell,quantity:map[cols.quantity]?.cell||cols.quantity+row.row,unitPrice:map[priceColumn]?.cell||(priceColumn?priceColumn+row.row:undefined)},location:table.sheet+'!'+(map[cols.quantity]?.cell||cols.quantity+row.row),quote:row.cells.filter(c=>Object.values(cols).includes(column(c.cell))).map(c=>c.cell+': '+c.value).join(' | ')}
   items.push({id:createHash('sha256').update(doc.id+'|'+table.sheet+'|'+row.row).digest('hex').slice(0,20),name,spec:String(get('spec')||''),unit,quantity:quantity!==null&&quantity>=0?quantity:null,unitPrice:price!==null&&price>0?price:null,source,notes:[...(quantity===null?['수량 셀 값 없음·계산 캐시 미제공 가능']:quantity<0?['음수 수량은 적용하지 않았습니다. 원문 확인 필요']:[]),...(price===0?['내역서 단가 0은 미입력 가능성이 있어 금액 미산정']:[])],comparison:{status:'미확인',references:[],note:'내역서 수량입니다. 도면 산출 수량으로 확정하지 않았습니다.'}})
  }
 }
 return items
}
function normalize(value){return compact(value).toLowerCase().replace(/닥트/g,'덕트').replace(/[^\p{L}\p{N}]/gu,'')}
function matchReferences(item,documents){
 const name=normalize(item.name),spec=normalize(item.spec)
 const terms=String(item.name).split(/[\s()·ㆍ,]+/).map(normalize).filter(s=>s.length>=2)
 const refs=[]
 for(const doc of documents.filter(d=>d.role==='drawing'||d.role==='specification')){
  for(let i=0;i<(doc.parsed.blocks||[]).length;i++){
   const block=doc.parsed.blocks[i],value=normalize(block.text)
   let score=name.length>=2&&value.includes(name)?8:Math.min(4,terms.filter(t=>value.includes(t)).length*2)
   if(spec.length>=3&&value.includes(spec))score+=3
   if(score<3)continue
   refs.push({sourceId:doc.id+':'+i,fileId:doc.id,fileName:doc.name,role:doc.role,page:block.page,location:block.location,bbox:block.bbox,quote:block.text,score})
  }
 }
 return refs.sort((a,b)=>b.score-a.score).slice(0,6)
}
function applyComparisons(items,documents){return items.map(item=>{const references=matchReferences(item,documents);return {...item,comparison:{status:references.length?'관련 표기 발견':'미확인',references,note:references.length?'관련 품명·규격 표기를 찾았습니다. 같은 수량임을 확인한 결과는 아닙니다.':'도면·시방서에서 연결할 텍스트 근거를 찾지 못했습니다. 도형·스캔 또는 다른 공종 도면일 수 있습니다.'}}})}
const api={extractQuantities,applyComparisons,calculate,numeric}
if(typeof module!=='undefined')module.exports=api
