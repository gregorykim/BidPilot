const catalog=require('../data/knowledge/bid-decision.json')
function retrieve(notice,{limit=6}={}){
 const info=(notice.info||[]),standard=info.filter(r=>['적용 심사기준','낙찰자 결정 방법','계약 방법'].includes(r.label)).map(r=>r.value).join(' ')
 const family=/지방자치단체|지방계약/.test(standard)?'local':/국가계약|조달청|국가를 당사자/.test(standard)?'national':'unknown'
 const dateRow=info.find(r=>r.label==='공고 게시'),published=Date.parse(dateRow?.value),publishedAt=Number.isFinite(published)?new Date(published+9*3600000).toISOString().slice(0,10):null
 const query=[notice.title,notice.context?.mainTrade,standard,'견적 금액'].filter(Boolean).join(' ')
 const warnings=[]
 if(family==='unknown')warnings.push('공고에 적용 법령·심사기준이 명시된 저장 정보가 없어 국가·지방 계약 규정은 확정 적용하지 않았습니다.')
 if(!publishedAt)warnings.push('공고 게시일이 없어 법령 판본 적용 여부는 확정하지 않았습니다.')
 const estimate=notice.estimatedPrice
 const matches=[]
 for(const chunk of catalog.chunks){
  const document=catalog.documents.find(d=>d.id===chunk.documentId)
  if(document.family!=='general'&&document.family!==family)continue
  if(document.effectiveFrom&&publishedAt&&document.effectiveFrom>publishedAt)continue
  if(document.effectiveTo&&publishedAt&&document.effectiveTo<publishedAt)continue
  if(chunk.minEstimate!==undefined&&(!Number.isFinite(estimate)||estimate<chunk.minEstimate||estimate>=chunk.maxEstimate))continue
  const score=(document.family===family?10:0)+chunk.tags.filter(tag=>query.includes(tag)).length*3
  if(!score)continue
  matches.push({...chunk,document,score,applicability:document.kind==='internal-policy'?'서비스 검토 지침 (법령 아님)':document.family==='general'?'견적 참고자료 (공고 적용 여부 별도)':publishedAt?'공고 명시 기준 계열·시행일 대조':'기준 계열 일치 · 공고일 판본 미확인'})
 }
 matches.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id))
 const selected=matches.slice(0,Math.min(8,Math.max(1,limit)))
 if(family!=='unknown'&&!selected.some(r=>r.document.family===family))warnings.push('해당 공고 시점에 맞는 심사기준 본문이 지식베이스에 없습니다. 적용 판본을 추가해야 합니다.')
 return {version:catalog.version,method:catalog.retrieval,family,publishedAt:publishedAt||null,warnings,passages:selected}
}
module.exports={retrieve}
