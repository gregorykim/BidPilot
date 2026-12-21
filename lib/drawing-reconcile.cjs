const identity=require('./drawing-identity.cjs')
const {createHash}=require('node:crypto')
const normal=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/fan/g,'팬').replace(/닥트|duct/g,'덕트').replace(/valve/g,'밸브').replace(/[^\p{L}\p{N}]/gu,'')
const unit=v=>normal(v).replace(/^(ea|개)$/,'개')
function discipline(notice){const s=[notice.title,notice.context?.mainTrade].join(' ');return /기계|환기|덕트/.test(s)?'mechanical':/소방|소화/.test(s)?'fire':/전기/.test(s)?'electrical':'unknown'}
function eligibility(obs,expected){
 const s=obs.sheet||{}
 if(/공사위치|공사 위치|평면도 참조|하제높이|풍량 합계|급기 OA/.test(obs.name))return '품목이 아닌 위치·성능·주기 안내문'
 if(['cover','legend','detail'].includes(s.kind))return '표지·범례·단순 상세도는 설치 수량에 합산하지 않음'
 if(['before','existing'].includes(s.revision)||obs.scope==='existing')return '변경 전·기존 시설은 신설 수량에서 제외'
 if(expected!=='unknown'&&s.discipline!=='unknown'&&s.discipline!=='mixed'&&s.discipline!==expected)return '공고 내역과 다른 공종 도면'
 if(s.discipline==='unknown'||s.discipline==='mixed')return '공종 범위 확인 필요'
 return null
}
function overlap(a,b){if(!a||!b)return 0;const w=Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0])),h=Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1])),area=w*h;return area/((a[2]-a[0])*(a[3]-a[1])+(b[2]-b[0])*(b[3]-b[1])-area||1)}
function quantityFor(observations){
 observations=observations.filter(o=>!o.quantityExcluded)
 if(!observations.length)return {quantity:null,note:'판독이 불완전한 반복표 · 온전한 원문 확인 필요'}
 const ghp=observations.every(o=>o.attributes?.family?.startsWith('ghp_'))
 if(ghp){
  if(observations.some(o=>!o.verification?.quantityAgreed||o.quantity===null))return {quantity:null,note:'GHP 원문 수량 열 미확인 · 합산하지 않음'}
  const first=observations[0],same=observations.every(o=>o.quantity===first.quantity&&(!first.tableSignature||o.tableSignature===first.tableSignature))
  return same?{quantity:first.quantity,note:'모델별 일람표 수량 · 내용이 같은 반복 표는 한 번만 집계 · 공사 범위 확인 필요'}:{quantity:null,note:'같은 GHP 모델의 다른 표 수량·범위를 확정할 수 없어 합산하지 않음'}
 }
 const verified=observations.every(o=>o.verification?.quantityAgreed&&o.tags?.length&&o.attributes)
 if(verified){
  const records=new Map();for(const o of observations){const tag=o.tags.join('|'),prior=records.get(tag);if(prior&&(prior.quantity!==o.quantity||prior.tableSignature&&o.tableSignature&&prior.tableSignature!==o.tableSignature))return {quantity:null,note:'같은 표 기기번호의 반복 판독 수량 불일치 · 비교 보류'};records.set(tag,o)}
  return {quantity:[...records.values()].reduce((sum,r)=>sum+r.quantity,0),note:'확대 표에서 2회 이상 독립 판독한 수량 · 반복된 표 기기번호는 한 번만 집계 · 계약 범위 확인 필요'}
 }
 const rows=observations.filter(o=>o.quantity!==null&&['explicit','counted'].includes(o.basis)&&o.scope!=='unknown')
 if(!rows.length)return {quantity:null,note:'수량 또는 설치·철거 범위가 불명확해 수량 비교 보류'}
 if(rows.length!==observations.length)return {quantity:null,note:'일부 표기의 수량·범위가 불명확해 전체 수량을 추정하지 않음'}
 if(rows.length===1)return {quantity:rows[0].quantity,note:rows[0].basis==='counted'?'한 페이지의 도형 계수 제안 · 전체 공사 범위의 합계인지 검증 필요':'도면의 명시 수량 제안 · 내역서와 같은 대상·집계 범위인지 검증 필요'}
 // Sum only individually identified occurrences with complete tag coverage. Repeated tags are counted once.
 if(rows.every(r=>r.aggregation==='occurrence'&&Number.isInteger(r.quantity)&&r.tags.length===r.quantity)){
  const tags=new Set(rows.flatMap(r=>r.tags.map(normal)))
  return {quantity:tags.size,note:'실제로 판독한 기기번호를 중복 제거한 개수 제안 · 번호 인식 정확성 검증 필요'}
 }
 const sameTags=rows[0].tags.length&&rows.every(r=>r.tags.map(normal).sort().join('|')===rows[0].tags.map(normal).sort().join('|'))
 if(sameTags&&rows.every(r=>r.quantity===rows[0].quantity))return {quantity:rows[0].quantity,note:'같은 기기번호·같은 수량의 반복 표기는 중복 합산하지 않음'}
 return {quantity:null,note:'여러 페이지·일람표·계통도의 범위 중복을 확정할 수 없어 합산하지 않음'}
}
function candidates(obs,items){
 const exact=[],related=[]
 for(const item of items){
  const itemScope=/철거|해체|탈거/.test(item.name)?'remove':/기존|재사용/.test(item.name)?'existing':'install'
  if(obs.scope!=='unknown'&&itemScope!==obs.scope)continue
  const nameSame=normal(item.name)===normal(obs.name),specSame=normal(item.spec)===normal(obs.spec),unitSame=unit(item.unit)===unit(obs.unit)
  if(nameSame&&specSame&&unitSame){exact.push(item);continue}
  const a=normal(item.name),b=normal(obs.name),partial=Math.min(a.length,b.length)>=3&&(a.includes(b)||b.includes(a))
  const family=/팬|송풍기/.test(a)&&/팬|송풍기/.test(b)||/덕트/.test(a)&&/덕트/.test(b)||/밸브/.test(a)&&/밸브/.test(b)
  if(nameSame||partial||family)related.push(item)
 }
 return {exact,related:related.slice(0,10)}
}
function reconcile(pages,items,notice){
 const expected=discipline(notice),groups=new Map(),excluded=[],used=new Set(),tableSets=new Map(),partialCopies=new Map()
 for(const page of pages.filter(p=>p.status==='complete'&&p.result))for(const o of page.result.observations.filter(o=>o.table)){
  const key=[o.fileId,o.page,o.table.id].join(':');if(!tableSets.has(key))tableSets.set(key,{key,fileId:o.fileId,page:o.page,type:o.table.type,rows:[]});tableSets.get(key).rows.push(o)
 }
 const reliable=o=>o.verification?.quantityAgreed&&o.tags?.length&&o.attributes&&(o.attributes.family!=='hood'||o.attributes.dimensions?.length===3)
 for(const table of tableSets.values())if(!table.rows.every(reliable)){
  const known=table.rows.filter(reliable)
  if(known.length<table.rows.length*.7)continue
  const full=[...tableSets.values()].find(other=>other.key!==table.key&&other.fileId===table.fileId&&other.type===table.type&&other.rows.length===table.rows.length&&other.rows.every(reliable)&&known.every(row=>other.rows.some(o=>o.tags.join('|')===row.tags.join('|')&&identity.key(o)===identity.key(row)&&o.quantity===row.quantity)))
  if(full)partialCopies.set(table.key,{page:full.page,reason:'신뢰 가능한 행들이 동일한 반복표 · 불완전한 사본은 수량 합산에서 제외'})
 }
 for(const page of pages.filter(p=>p.status==='complete'&&p.result)){
 const signatures=new Map();for(const o of page.result.observations.filter(o=>o.table)){if(!signatures.has(o.table.id))signatures.set(o.table.id,[]);signatures.get(o.table.id).push([o.attributes?.family?.startsWith('ghp_')?[o.attributes.model]:o.tags,identity.key(o),o.quantity])}
 const tableHashes=new Map([...signatures].map(([id,rows])=>[id,createHash('sha256').update(JSON.stringify(rows.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))))).digest('hex')]))
 for(const observation of page.result.observations){
  const obs={...observation,reportedQuantity:observation.quantity,tableSignature:observation.table?tableHashes.get(observation.table.id):undefined,quantityExcluded:observation.table?partialCopies.has([observation.fileId,observation.page,observation.table.id].join(':')):false,duplicateOf:observation.table?partialCopies.get([observation.fileId,observation.page,observation.table.id].join(':')):undefined}
  const reason=eligibility(obs,expected)
  if(reason){excluded.push({...obs,reason});continue}
  const key=identity.key(obs)||[normal(obs.name),normal(obs.spec),unit(obs.unit),obs.scope].join('|')
  if(!groups.has(key))groups.set(key,[])
  const group=groups.get(key)
  const duplicate=group.find(o=>o.fileId===obs.fileId&&o.page===obs.page&&(o.table&&obs.table?o.table.id===obs.table.id&&o.table.row===obs.table.row:overlap(o.bbox,obs.bbox)>.65))
  if(!duplicate)group.push(obs)
  else if(duplicate.quantity!==obs.quantity){duplicate.quantity=null;obs.quantity=null;group.push(obs)}
 }
 }
 const assignments=identity.assign(groups,items),findings=[]
 for(const [key,observations] of groups){
  const base=observations[0],assignment=assignments.get(key),matches=candidates(base,items),q=quantityFor(observations)
  let status='수량 미확인',billQuantity=null,delta=null
  let linked=matches.exact.length?matches.exact:matches.related
  if(assignment)linked=assignment.match?[assignment.match.item]:assignment.ambiguous?assignment.available.map(c=>c.item):assignment.unitConflicts||[]
  const matchIds=linked.map(i=>i.id);matchIds.forEach(id=>used.add(id))
  if(assignment){
   if(assignment.match){billQuantity=assignment.match.item.quantity;status=q.quantity===null||billQuantity===null?'수량 미확인':q.quantity===billQuantity?'수량 일치 제안':'수량 차이 후보';if(q.quantity!==null&&billQuantity!==null)delta=q.quantity-billQuantity}
   else status=assignment.insufficient?'품명·규격·단위 확인':assignment.ambiguous?'내역 연결·범위 확인':assignment.unitConflicts?.length?'품명·규격·단위 확인':base.scope==='unknown'?'설치·철거 범위 확인':'내역 누락 후보'
  }else if(matches.exact.length===1){
   billQuantity=matches.exact[0].quantity
   status=q.quantity===null||billQuantity===null?'수량 미확인':q.quantity===billQuantity?'수량 일치 제안':'수량 차이 후보'
   if(q.quantity!==null&&billQuantity!==null)delta=q.quantity-billQuantity
  }else if(matches.exact.length>1)status='내역 연결·범위 확인'
  else if(matches.related.length)status='품명·규격·단위 확인'
  else status=base.verification&&!base.verification.quantityAgreed?'수량 미확인':base.scope==='unknown'?'설치·철거 범위 확인':'내역 누락 후보'
  findings.push({id:createHash('sha256').update(key).digest('hex').slice(0,24),name:base.name,spec:base.spec,unit:base.unit,scope:base.scope,status,drawingQuantity:q.quantity,billQuantity,delta,basis:[...new Set(observations.map(o=>o.basis))],textCorroborated:observations.every(o=>o.textCorroborated),specStatus:assignment&&!assignment.match&&base.attributes?.family?.startsWith('ghp_')&&base.attributes.model?'동일 모델 내역 없음 · 모델 변경 확인':assignment?.match&&!assignment.match.exact?'규격 차이·미확인':assignment?.match?(base.attributes?.family?.startsWith('ghp_')?'모델명 일치':'판독 속성 일치'):null,note:q.note+(assignment?.match?' · 연결 근거: '+assignment.match.reasons.join(', '):assignment&&!assignment.ambiguous?(base.attributes?.family?.startsWith('ghp_')?' · 동일 모델명의 내역을 연결하지 못함 · 모델 변경·대체품·별도 발주 여부 확인 필요':' · 같은 공종·범위에서 대응 내역을 연결하지 못함'):''),identityMatch:assignment?{method:base.attributes?.family?.startsWith('ghp_')?'모델명·장비 종류 일대일 연결':'기기 속성 일대일 연결',score:assignment.match?.score??null,exact:assignment.match?.exact??false,reasons:assignment.match?.reasons||[],ambiguous:assignment.ambiguous}:undefined,matchedItemIds:matchIds,candidateSources:(assignment?.match?[]:assignment?.modelAlternatives||[]).map(i=>({id:i.id,name:i.name,spec:i.spec,quantity:i.quantity,unit:i.unit,source:i.source})),billSources:linked.map(i=>({id:i.id,name:i.name,spec:i.spec,unit:i.unit,quantity:i.quantity,source:i.source})),references:observations.map(o=>({...o,location:o.page+'쪽 · '+o.location}))})
 }
 const order={'수량 차이 후보':0,'내역 누락 후보':1,'품명·규격·단위 확인':2,'내역 연결·범위 확인':3,'설치·철거 범위 확인':4,'수량 미확인':5,'수량 일치 제안':6}
 findings.sort((a,b)=>order[a.status]-order[b.status]||a.name.localeCompare(b.name,'ko'))
 return {findings,excluded,unmatchedBill:items.filter(i=>!used.has(i.id)).map(i=>({id:i.id,name:i.name,spec:i.spec,quantity:i.quantity,unit:i.unit,source:i.source})),scope:'도면 독립 추출과 내역서 비교 제안. 도면 미확인 내역은 누락·과다계상의 확정이 아님.',expectedDiscipline:expected}
}
module.exports={reconcile,quantityFor,eligibility,normal,unit,overlap}
