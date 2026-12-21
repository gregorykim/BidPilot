'use strict'
const $=id=>document.getElementById(id)
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const safeURL=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:'#'}catch{return '#'}}
const load=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
const savedValue=load('jhBids',[]),saved=new Set(Array.isArray(savedValue)?savedValue:[]),opened=new Set()
let profile=load('bpProfile',{}),reviews=load('bpReviews',{}),tab='우리 회사 후보',data=[],changes=[]
if(!profile||typeof profile!=='object'||Array.isArray(profile))profile={}
if(!reviews||typeof reviews!=='object'||Array.isArray(reviews))reviews={}
let candidateLimit=30,recommendationDefaults=null,aiRanking=null
const matchingProfile=()=>BidEligibility.recommendationProfile(profile,recommendationDefaults)
const states=['미검토','검토','보류','제외']
const message=value=>$('feedback').textContent=value
function persist(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true}catch{message('저장하지 못했습니다. 브라우저 저장 공간과 설정을 확인하세요.');return false}}
function showUsage(u){
 if(!u)return
 $('api-usage').innerHTML='<p style="color:#52667c">'+escape(u.date)+' · 외부 요청 '+u.requests+'회 · 오류 '+u.errors+'회'+(u.pauseUntil?' · 요청 중지: '+date(u.pauseUntil)+'까지':'')+'</p><ul>'+Object.entries(u.operations).map(([op,v])=>'<li>'+escape(op)+': '+v.requests+'회 (오류 '+v.errors+'회)</li>').join('')+'</ul>'
}
$('usage-refresh').onclick=async()=>{try{const r=await fetch('/api-usage',{cache:'no-store'});if(!r.ok)throw Error();showUsage(await r.json())}catch{$('api-usage').textContent='호출량을 읽지 못했습니다. 기존 공고는 계속 볼 수 있습니다.'}}
const date=value=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):'확인 필요'
const analyses=new Map()
const detailStates=new Map()
const money=value=>Number.isFinite(value)?Number(value).toLocaleString('ko-KR')+'원':'미제공 · 원문 확인'
function noticeDetailMarkup(n){
 const state=detailStates.get(n.id)||{},candidate=BidEligibility.candidate(n,matchingProfile())
 const pairs=(n.info||[]).filter(row=>!['투찰 마감','참가자격 등록 마감'].includes(row.label)).map(row=>'<div class="llm-fact"><dt>'+escape(row.label)+'</dt><dd>'+escape(row.type==='date'?date(row.value):row.type==='money'?money(row.value):row.value)+'</dd></div>').join('')
 const conditions=[['regions','참가 가능 지역',{prtcptPsblRgnNm:'참가 지역'}],['licenses','면허 제한·허용 업종',{lmtGrpNo:'그룹',lmtSno:'순번',lcnsLmtNm:'면허',permsnIndstrytyList:'허용 업종',indstrytyMfrcFldList:'주력분야'}],['specialties','평가대상 주력분야',{cnstrtsiteRgnNm:'현장',cnstrtWkaraNm:'건설업역',indstrytyNm:'업종',indstrytyMfrcFldNm:'주력분야',indstrytyMfrcFldEvlRt:'평가비율'}],['amounts','기초금액·가격 조건',{bidClsfcNo:'입찰 분류',bssamt:'기초금액(원)',rsrvtnPrceRngBgnRate:'예비가격 범위 하한(%)',rsrvtnPrceRngEndRate:'예비가격 범위 상한(%)',sftyMngcst:'안전관리비(원)',bssAmtPurcnstcst:'순공사원가(원)'}]].map(([kind,label,fields])=>{
  const entry=n.details?.[kind]
  const rows=entry?.rows||[]
  const content=rows.map(row=>{
   const values=Object.entries(fields).filter(([key])=>row[key]!==undefined&&row[key]!==null&&row[key]!=='').map(([key,title])=>escape(title)+': '+escape(row[key]))
   if(!values.length)for(const [key,value] of Object.entries(row))if(/Nm$/.test(key)&&value)values.push(escape(key)+': '+escape(value))
   return '<li>'+values.join(' / ')+'</li>'
  }).join('')
  return '<h4>'+label+'</h4>'+(entry?'<small>'+((Date.parse(entry.expiresAt)<=Date.now())?'이전 조회값 · 확인기간 경과 (자동 재조회 안 함)':'저장된 API 조회값 · 확인기간 유효')+'</small>':'')+(content?'<ul>'+content+'</ul>':'<p>'+(state.loading?'조회 중…':entry?'API 조회 결과 없음 · 제한 없음으로 확정하지 말고 공고문을 확인하세요.':'아직 상세 API를 조회하지 않았습니다.')+'</p>')
 }).join('')
 const attachmentRows=n.details?.attachments?.rows||[]
 const attachments=attachmentRows.length?attachmentRows.map(row=>({name:row.atchFileNm,url:row.atchFileUrl,type:row.atchDocDivNm})):n.attachmentsFallback||[]
 const files=attachments.map(row=>'<li><a href="'+escape(safeURL(row.url))+'" target="_blank" rel="noopener">'+escape(row.name||row.type||'공고 첨부문서')+' ↗</a>'+(row.type?' · '+escape(row.type):'')+'</li>').join('')
 const changes=n.details?.changes
 const original='https://www.g2b.go.kr/link/PNPE027_01/single/?'+new URLSearchParams({bidPbancNo:n.number,bidPbancOrd:n.order})
 return `<h3>공고 상세 · 나라장터 API</h3><button type="button" data-action="refresh-detail" ${state.loading?'disabled':''}>${state.loading?'저장 정보 확인·보충 중…':'부족한 항목만 조회'}</button><p role="status">${state.error?escape(state.error):state.loading?'저장된 정보를 확인하고 있습니다.':state.payload?(state.payload.storedOnly?'저장 정보 표시 · 부족한 항목만 버튼으로 보충':state.payload.cacheHit?'저장된 상세 정보 재사용':'부족한 상세 항목 조회 완료')+(state.payload.expiresAt?' · 확인 유효기한 '+date(state.payload.expiresAt):''):'저장 정보부터 표시합니다. 필요한 항목만 보충할 수 있습니다.'}</p><h4>기본정보·일정·금액</h4><dl><div class="llm-fact"><dt>공고번호</dt><dd>${escape(n.id)}</dd></div><div class="llm-fact"><dt>투찰 마감</dt><dd>${date(n.deadline)}</dd></div><div class="llm-fact"><dt>참가자격 등록 마감</dt><dd>${date(n.registrationDeadline)}</dd></div><div class="llm-fact"><dt>기초금액</dt><dd>${money(n.price)}</dd></div>${pairs}</dl>${!pairs&&!state.loading?'<p>목록에서 제공하지 않은 기본정보는 원문을 확인하세요.</p>':''}${conditions}<h4>첨부 공고문·설계서</h4><p><a href="/estimate-view?${new URLSearchParams({id:n.id})}">첨부에서 수량·견적 초안 만들기 ↗</a></p>${files?'<ul>'+files+'</ul>':'<p>'+(state.loading?'첨부문서 조회 중…':'첨부파일 정보가 없습니다. 나라장터 원문을 확인하세요.')+'</p>'}<h4>우리 회사 조건 대조</h4><p>${escape(candidate.reasons.join(' · '))}</p><ul>${checks(n).map(c=>'<li>'+escape(c)+'</li>').join('')}</ul>${candidate.pending.length?'<p>'+escape(candidate.pending.join(' · '))+'</p>':''}${changes?'<h4>공식 변경이력 '+changes.rows.length+'건</h4><p>0건도 변경 없음 확정은 아닙니다.</p>'+changes.rows.map(row=>'<details><summary>변경 항목 보기</summary><pre>'+escape(JSON.stringify(row,null,2))+'</pre></details>').join(''):''}<p><a href="${escape(original)}" target="_blank" rel="noopener">나라장터 원문 ↗</a></p>`
}
async function loadNoticeDetails(id,method='POST'){
 if(detailStates.get(id)?.loading)return
 detailStates.set(id,{loading:true})
 const update=()=>{const n=data.find(n=>n.id===id),panel=$('api-'+id);if(n&&panel)panel.innerHTML=noticeDetailMarkup(n);const llm=$('llm-'+id);if(llm)llm.innerHTML=analysisMarkup(id)}
 update()
 try{
  const response=await fetch('/notice-details?'+new URLSearchParams({id}),{method,cache:'no-store'})
  if(response.status===401)throw Error('비밀번호를 입력해 다시 진입하세요.')
  const payload=await response.json();if(!response.ok)throw Error(payload.error||'상세 조회 실패')
  const current=data.find(n=>n.id===id)
  if(current)Object.assign(current,payload.notice)
  detailStates.set(id,{loading:false,payload})
  const price=$('price-'+id);if(price&&current)price.textContent=money(Number.isFinite(current.price)?current.price:current.estimatedPrice)
  const label=$('price-label-'+id);if(label&&current)label.textContent=Number.isFinite(current.price)?'기초금액':'추정가격 · 목록 (기초금액 아님)'
 }catch(error){detailStates.set(id,{loading:false,error:error.message==='Failed to fetch'?'상세 서버 연결을 확인하세요.':error.message})}
 update()
 if(opened.has(id))void loadAnalysis(id)
}


const factLabels={id:'공고번호',title:'공고명',org:'발주기관',deadline:'투찰 마감',registrationDeadline:'참가자격 등록 마감',price:'기초금액',prtcptPsblRgnNm:'참가 가능 지역',lcnsLmtNm:'면허 제한',permsnIndstrytyList:'허용 업종',indstrytyMfrcFldList:'주력분야 목록'}
function analysisMarkup(id){
  const state=analyses.get(id)||{},payload=state.payload,result=payload?.result
  const stale=Boolean(payload?.resultStale||payload?.expiresAt&&Date.parse(payload.expiresAt)<=Date.now())
  const sourceWarnings=(payload?.sourceWarnings||[]).map(w=>'<li>'+escape(w)+'</li>').join('')
  const button=`<button type="button" data-action="analyze" ${state.loading||detailStates.get(id)?.loading?'disabled':''}>${state.loading?'검토 결과 확인 중…':result?'LLM 검토 다시 확인':'LLM 검토 실행'}</button>`
  const status=state.loading?'<p role="status">잠시 기다려주세요. 모델 응답에는 시간이 걸릴 수 있습니다.</p>':state.error?`<p role="alert">${escape(state.error)}</p>`:payload&&!payload.available?'<p>저장된 결과가 없습니다. 실행 버튼을 누르면 공개 공고 정보만 모델에 전달합니다.</p>':''
  if(!result)return `<h3>LLM 검토 보조</h3><p>공개 회사 자료와 공고를 비교해 검토할 만한 이유, 걸림돌, 지금 할 일을 설명합니다.</p>${button}${status}`
  const facts=result.output.facts.map(fact=>{
    const field=fact.path.split('/').at(-1),label=factLabels[field]||'공고 상세 항목'
    const value=['deadline','registrationDeadline'].includes(field)?date(fact.value):field==='price'&&typeof fact.value==='number'?fact.value.toLocaleString('ko-KR')+'원':fact.value===null?'확인 필요':String(fact.value)
    return `<div class="llm-fact"><dt>${escape(label)}</dt><dd>${escape(value)}<details><summary>원본 필드 확인</summary><code>${escape(fact.path)}</code></details></dd></div>`
  }).join('')
  if(result.output.assessment){
   const opinion=result.output.assessment,evidence=result.output.evidence||[]
   const usedReferences=[...new Map(['fit','risks','nextSteps'].flatMap(kind=>opinion[kind].flatMap(row=>row.evidence.map(i=>evidence[i]?.reference).filter(Boolean))).map(r=>[r.id,r])).values()]
   const referenceLink=r=>(r.url?'<a href="'+escape(safeURL(r.url))+'" target="_blank" rel="noopener">'+escape(r.title)+' ↗</a>':escape(r.title))+' / '+escape(r.section)+'<small> · '+escape(r.version)+' · 시행 '+escape(r.effectiveFrom||'내부 지침')+' · 확인 '+escape(r.verifiedAt)+' · '+escape(r.applicability)+'</small>'
   const section=(heading,rows)=>rows.length?'<h4>'+heading+'</h4><ul>'+rows.map(row=>'<li><p style="color:inherit">'+escape(row.text)+'</p><details><summary>판단에 사용한 근거</summary><ul>'+row.evidence.map(i=>{const e=evidence[i];return e?'<li>'+escape(e.label)+': '+escape(typeof e.value==='object'?JSON.stringify(e.value):e.value)+' <small>('+escape(e.source)+')</small>'+(e.reference?'<div>'+referenceLink(e.reference)+'</div>':'')+'</li>':''}).join('')+'</ul></details></li>').join('')+'</ul>':''
   const basis=result.companyBasis||{}
   return `<h3>LLM 검토 보조</h3>${button}${status}<p><b>${escape(opinion.verdict)}</b> · ${escape(basis.name||'공개 회사 자료')} 기준</p><p style="color:inherit;font-size:16px">${escape(opinion.summary)}</p>${sourceWarnings?'<details><summary>저장 자료의 시점 안내</summary><ul>'+sourceWarnings+'</ul></details>':''}${section('회사와 맞는 점',opinion.fit)}${section('걸림돌·불확실한 점',opinion.risks)}${section('지금 할 일',opinion.nextSteps)}${usedReferences.length?'<details><summary>판단에 인용한 참고문헌 '+usedReferences.length+'건</summary><ul>'+usedReferences.map(r=>'<li>'+referenceLink(r)+'</li>').join('')+'</ul><small>검색된 검증 요약을 제공했으며 전문 전체를 읽은 결과는 아닙니다.</small></details>':''}${result.knowledge?.warnings?.length?'<p style="color:inherit">'+result.knowledge.warnings.map(escape).join(' ')+'</p>':''}<details><summary>참고한 공고 항목</summary><dl>${facts}</dl></details><small>${stale?'이전 검토 결과':payload.cacheHit?'저장된 검토 사용':'새로 검토'} · ${escape(result.model)} · ${date(result.createdAt)} · 한국시간</small><p style="color:inherit">${escape(result.scope)}</p>`
  }
  return `<h3>LLM 검토 보조</h3><p>공개 공고의 필드·값 일치 검증을 통과한 추출 결과입니다. 회사 증빙 검증이나 참가 자격 확정은 아닙니다.</p>${button}${status}${sourceWarnings?'<div role="status"><b>저장 자료 기준 검토</b><ul>'+sourceWarnings+'</ul></div>':''}<p class="badge">${stale?'이전 LLM 결과 · 다시 실행 가능':payload.cacheHit?'저장된 결과 사용':'새로 생성한 결과'} · 유효기한 ${date(payload.expiresAt)}</p><p>모델: ${escape(result.model)} · 생성 ${date(result.createdAt)} · 한국시간</p><dl>${facts||'<p>검증된 추출 항목이 없습니다.</p>'}</dl><h4>담당자 확인 목록</h4><small>BidPilot 고정 목록 · 모델의 자유 서술 아님</small><ul>${result.output.checklist.map(item=>'<li>'+escape(item)+'</li>').join('')}</ul><p>${escape(result.scope)}</p>`
}
async function loadAnalysis(id,method='GET'){
  const previous=analyses.get(id)||{}
  if(previous.loading)return
  analyses.set(id,{...previous,loading:true,error:''})
  const update=()=>{const panel=$('llm-'+id);if(panel)panel.innerHTML=analysisMarkup(id)}
  update()
  try{
    const response=await fetch('/analysis?'+new URLSearchParams({id}),{method,cache:'no-store'})
    if(response.status===401)throw Error('비밀번호를 입력해 다시 진입하세요.')
    let payload
    try{payload=await response.json()}catch{throw Error('검토 응답을 읽지 못했습니다. 서버 상태를 확인하세요.')}
    if(!response.ok)throw Error(payload.error||'검토 요청에 실패했습니다.')
    analyses.set(id,{payload,loading:false})
  }catch(error){analyses.set(id,{...previous,loading:false,error:error.message==='Failed to fetch'?'서버 연결을 확인하고 다시 시도하세요.':error.message})}
  update()
}

function checks(notice){
  const result=[]
  result.push(...BidEligibility.assess(notice,profile).evidence)
  if(notice.supersededBy)result.unshift('새 차수 존재: '+notice.supersededBy+' — 최신 공고 원문으로 재검토하세요.')
  if(notice.details){
    for(const [kind,label,fields] of [['regions','참가 가능 지역',['prtcptPsblRgnNm']],['licenses','면허 제한 (그룹별 대안·추가 조건 원문 확인)',['lmtGrpNo','lcnsLmtNm','permsnIndstrytyList','indstrytyMfrcFldList']],['specialties','평가대상 주력분야',[]]]){
      const entry=notice.details[kind]
      if(!entry)continue
      const stale=Date.parse(entry.expiresAt)<=Date.now()
      const values=entry.rows.map(row=>fields.length?fields.map(k=>row[k]).filter(Boolean).join(' / '):Object.entries(row).filter(([k,v])=>/Nm$/.test(k)&&v).map(([,v])=>v).join(' / '))
      result.push(label+': '+(values.filter(Boolean).join('; ')||'조회 결과 없음 — 제한 없음으로 확정하지 마세요.')+(stale?' (이전 저장값 · 자동 재조회 안 함)':' (API 조회 · 담당자 확인 필요)'))
    }
  }
  result.push('실적·경영상태·공동수급·추가 조건: 확인 필요 — 참가 가능 여부는 담당자가 원문으로 판단하세요.')
  return result
}
function render(){
  const tabs=['우리 회사 후보','전체','기계설비','소방','기타','관심']
  $('tabs').innerHTML=tabs.map(t=>`<button data-tab="${t}" aria-pressed="${tab===t}" class="${tab===t?'active':''}">${t}${t==='관심'?' '+saved.size:''}</button>`).join('')
  const q=$('query').value.trim().toLowerCase(),s=$('sort').selectedIndex,state=$('reviewFilter').value
  const rows=data.filter(n=>(s!==6||aiRanking?.rankings.some(r=>r.id===n.id))&&(s!==4||BidEligibility.candidate(n,matchingProfile()).include)&&($('show-closed').checked||!BidEligibility.isClosed(n))&&(tab==='전체'||(tab==='우리 회사 후보'?BidEligibility.candidate(n,matchingProfile()).include:tab==='관심'?saved.has(n.id):tab===n.type))&&(!state||(reviews[n.id]?.status||'미검토')===state)&&[n.id,n.title,n.org,n.type].join(' ').toLowerCase().includes(q))
  const listingRanks=new Map(rows.map(n=>[n.id,BidEligibility.candidate(n,matchingProfile())]))
  const priorities=new Map(s===4?rows.map(n=>[n.id,BidEligibility.priority(n,matchingProfile())]):[])
  rows.sort((a,b)=>s===6?(BidEligibility.preparation(a,profile).tier-BidEligibility.preparation(b,profile).tier||aiRanking.rankings.findIndex(r=>r.id===a.id)-aiRanking.rankings.findIndex(r=>r.id===b.id)):s===5?(BidEligibility.comparePriority({key:listingRanks.get(a.id).rank||[Infinity]},{key:listingRanks.get(b.id).rank||[Infinity]})||a.id.localeCompare(b.id)):s===4?(BidEligibility.comparePriority(priorities.get(a.id),priorities.get(b.id))||a.id.localeCompare(b.id)):s===3?BidEligibility.assess(b,profile).score-BidEligibility.assess(a,profile).score:s?(a.price??-1)-(b.price??-1):((Date.parse(a.deadline)||Infinity)-(Date.parse(b.deadline)||Infinity)))
  if(s===1)rows.reverse()
  const visible=tab==='우리 회사 후보'?rows.slice(0,candidateLimit):rows
  $('more-candidates').hidden=visible.length>=rows.length
  $('count').textContent=(tab==='우리 회사 후보'?'우리 회사 후보 ':'검토 후보 ')+rows.length+'건'+(visible.length<rows.length?' · 상위 '+visible.length+'건 표시':'')
  $('filter-explanation').textContent=tab==='우리 회사 후보'?'회사 지역·공종·규모로 먼저 좁힌 검토 후보입니다 (규칙 기반). 선호 지역이 없으면 회사 소재 시·도를 사용합니다. 견적 준비 기간 기본 3일을 확보한 공고를 우선합니다. 추정가격과 기초금액은 다르며 참가 자격 확정은 아닙니다.':'전체 또는 공종별 공고 목록입니다.'
  $('filter-explanation').textContent+= $('show-closed').checked?' 마감 공고 포함 (우리 회사 후보는 진행 중 공고만 표시).':' 마감 공고는 숨겼습니다. 마감 일시 미제공 공고는 확인 필요로 표시합니다.'
  $('list').innerHTML=visible.map((n,index)=>{
    const assessment=BidEligibility.assess(n,profile),prep=BidEligibility.preparation(n,profile)
    const review=reviews[n.id]||{},open=opened.has(n.id),fav=saved.has(n.id)
    const deadline=Date.parse(n.deadline),left=Math.floor((deadline+9*3600000)/86400000)-Math.floor((Date.now()+9*3600000)/86400000)
    const due=!Number.isFinite(deadline)?'마감 확인 필요':Date.now()>=deadline?'마감':left?'D-'+left:'오늘 마감'
    const changed=Boolean(n.supersededBy)||assessment.cancelled||changes.some(c=>c.id===n.id&&(!review.updatedAt||c.detectedAt>review.updatedAt))
    const original='https://www.g2b.go.kr/link/PNPE027_01/single/?'+new URLSearchParams({bidPbancNo:n.number,bidPbancOrd:n.order})
    return `<article class="row" data-id="${escape(n.id)}"><button class="star ${fav?'on':''}" data-action="star" aria-label="${escape(n.org)} 관심 공고" aria-pressed="${fav}">${fav?'★':'☆'}</button><div class="name"><em class="${n.type==='소방'?'fire':''}">${escape(n.type)}</em><small>${escape(n.org)}</small><strong>${escape(n.title)}</strong><small>${escape(n.id)} · ${escape(review.status||'미검토')}</small><small>${escape(assessment.label)}</small>${tab==='우리 회사 후보'?'<small class="candidate-reasons">추천 이유: '+escape(listingRanks.get(n.id).reasons.join(' · '))+'</small>':''}${s===6?'<details open><summary>AI 비교 '+(index+1)+'순위 · '+escape(aiRanking.model)+'</summary><ul>'+aiRanking.rankings.find(r=>r.id===n.id).reasons.map(r=>'<li>'+escape(r)+'</li>').join('')+'</ul><small>공개 회사 기준 AI 비교 · 견적 준비 부족은 후순위 보정 · 자격 확정 아님</small></details>':''}${s===4&&listingRanks.get(n.id).include?'<details class="priority" open><summary><b>검토 우선순위 '+(index+1)+'위</b> · 이유 보기</summary><ul>'+priorities.get(n.id).reasons.map(reason=>'<li>'+escape(reason)+'</li>').join('')+'</ul></details>':''}${changed?'<span class="badge">변경 감지 · 재검토 필요</span>':''}</div><div><small id="price-label-${escape(n.id)}">${Number.isFinite(n.price)?'기초금액':'추정가격 · 목록 (기초금액 아님)'}</small><strong id="price-${escape(n.id)}">${Number.isFinite(n.price)?money(n.price):Number.isFinite(n.estimatedPrice)?money(n.estimatedPrice):'확인 필요'}</strong></div><div><small class="due">${due}</small><small>${escape(prep.reason)}</small><strong>${date(n.deadline)}</strong></div><button class="more" data-action="detail" aria-expanded="${open}">${open?'닫기':'상세'}</button>${open?`<div class="detail"><div id="api-${escape(n.id)}">${noticeDetailMarkup(n)}</div><div class="llm-review" id="llm-${escape(n.id)}">${analysisMarkup(n.id)}</div><form class="review"><label>검토 상태 <select name="status">${states.map(s=>`<option${s===(review.status||'미검토')?' selected':''}>${s}</option>`).join('')}</select></label><textarea name="reason" maxlength="2000" aria-label="검토 사유" placeholder="판단 근거와 추가 확인 사항 (보류·제외 시 필수)">${escape(review.reason||'')}</textarea><button>검토 저장</button></form><small>${review.updatedAt?'저장: '+date(review.updatedAt):'아직 검토 기록이 없습니다.'} · 이 브라우저에만 저장</small></div>`:''}</article>`
  }).join('')||(tab==='우리 회사 후보'?'<div id="empty">현재 입력 조건의 후보가 없습니다. <a href="/company">전체 목록을 확인하거나 회사 조건을 조정</a>하거나 전체 탭에서 공고를 확인하세요.</div>':'<div id="empty">조건에 맞는 공고가 없습니다.</div>')
}
function renderKeepingDrafts(){
 const drafts=new Map(Array.from(document.querySelectorAll?.('.review')||[]).map(form=>[form.closest('[data-id]').dataset.id,{status:form.elements.status.value,reason:form.elements.reason.value}]))
 render()
 for(const form of document.querySelectorAll?.('.review')||[]){const draft=drafts.get(form.closest('[data-id]').dataset.id);if(draft){form.elements.status.value=draft.status;form.elements.reason.value=draft.reason}}
}
$('prioritize').onclick=()=>{
 tab='우리 회사 후보';candidateLimit=30;$('sort').selectedIndex=4;renderKeepingDrafts()
 message('회사에 맞는 진행 중 후보만 정렬했습니다. 지역·공종·규모 필터 → 견적 준비 여유 → 증빙 일치 → 미확인 수 순입니다. 이것은 규칙 기반 순서입니다. AI 비교는 별도 버튼으로 실행합니다.')
}
$('ai-prioritize').onclick=async()=>{
 $('prioritize').onclick()
 const selected=data.filter(n=>BidEligibility.candidate(n,matchingProfile()).include).sort((a,b)=>BidEligibility.comparePriority(BidEligibility.priority(a,matchingProfile()),BidEligibility.priority(b,matchingProfile()))||a.id.localeCompare(b.id)).slice(0,10)
 if(!selected.length){message('회사에 맞는 진행 중 후보가 없습니다. 전체 목록의 공고에 추천 순위를 붙이지 않습니다.');return}
 $('ai-prioritize').disabled=true;message('공개 회사 자료 기준으로 상위 후보 최대 10건을 AI가 비교하고 있습니다. 추가 공공데이터 조회는 하지 않습니다.')
 try{const r=await fetch('/recommendations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:selected.map(n=>n.id)})});const result=await r.json();if(!r.ok)throw Error(result.error||'AI 비교 실패');aiRanking=result;$('sort').selectedIndex=6;renderKeepingDrafts();message('AI 비교 완료 · '+result.model+' · 공개 회사 지역·업종·규모와 목록 정보를 사용했습니다. 직원 입력과 내부 메모는 전송하지 않았습니다.'+(result.sourceStale?' 저장 목록은 갱신 시각이 지났습니다.':''))}catch(error){message(error.message)}finally{$('ai-prioritize').disabled=false}
}
$('more-candidates').onclick=()=>{candidateLimit+=30;render()}
$('tabs').onclick=e=>{if(e.target.dataset.tab){tab=e.target.dataset.tab;render()}}
$('list').onclick=e=>{
  const button=e.target.closest('button[data-action]');if(!button)return
  const id=button.closest('[data-id]').dataset.id
  if(button.dataset.action==='refresh-detail'){void loadNoticeDetails(id);return}
  if(button.dataset.action==='analyze'){if(!detailStates.get(id)?.loading)void loadAnalysis(id,'POST');return}
  if(button.dataset.action==='star'){
    const next=new Set(saved);next.has(id)?next.delete(id):next.add(id)
    if(!persist('jhBids',[...next]))return
    saved.clear();for(const value of next)saved.add(value)
  }else opened.has(id)?opened.delete(id):opened.add(id)
  render()
  if(button.dataset.action==='detail'&&opened.has(id))void loadNoticeDetails(id,'GET')
}
$('list').onsubmit=e=>{
  e.preventDefault();const form=e.target,fields=new FormData(form),status=fields.get('status'),reason=fields.get('reason').trim()
  if(['보류','제외'].includes(status)&&!reason){message('보류·제외 사유를 입력하세요.');form.elements.reason.focus();return}
  const id=form.closest('[data-id]').dataset.id,next={...reviews,[id]:{status,reason,updatedAt:new Date().toISOString()}}
  if(persist('bpReviews',next)){reviews=next;message('검토 결과를 저장했습니다.');render()}
}
$('company-summary').textContent=(profile.companyName||'(주)진현이엔지')+' · '+(profile.region||'소재지 미확인')+' · '+(profile.version>=2?'사용자 증빙 입력 (공식 API 확인 아님)':'회사 증빙 등록 필요')
$('query').oninput=$('sort').onchange=$('reviewFilter').onchange=$('show-closed').onchange=render
window.addEventListener('storage',event=>{if(event.key==='bpProfile'){profile=load('bpProfile',{});if(opened.size)message('회사 정보가 변경됐습니다. 목록 탭을 다시 선택하면 새 조건으로 필터링합니다.');else render()}})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
// Do not rerender periodically while the user is editing a review.
setInterval(()=>{if(opened.size===0)render()},60000)
function loadNotices(){return fetch('/notices',{cache:'no-store'}).then(async response=>{
  if(!response.ok)throw Error(response.status===401?'로그인이 만료되었습니다. 다시 로그인하세요.':'공고를 불러오지 못했습니다.')
  return response.json()
}).then(result=>{
  recommendationDefaults=result.recommendationDefaults||null;data=result.notices;changes=result.changes||[];showUsage(result.apiUsage)
  $('source').textContent=(result.source==='sample'?'샘플 수집본 · 자동 갱신 없음':'공공데이터 누적 저장본')+' · '+date(result.collectedAt)+' (한국시간)'+(result.nextCollectionAt?' · 다음 수집 가능 '+date(result.nextCollectionAt):'')
  $('collection-status').textContent=result.stale?'갱신 예정 시각이 지났습니다. 마지막 저장본을 표시합니다.':''
  render()
}).catch(error=>{message(error.message);$('source').textContent='공고 조회 실패'})}
let collectionWasRunning=false
async function collectionStatus(method='GET'){
 try{
  const r=await fetch('/collection-status',{method,cache:'no-store'});if(!r.ok)throw Error()
  const s=await r.json()
  if(collectionWasRunning&&!s.running){if(opened.size)message('수집이 종료됐습니다. 검토 메모를 저장한 뒤 새로고침하면 최신 목록이 반영됩니다.');else await loadNotices()}
  $('collection-status').textContent=s.running?'공고 수집 중 · 완료 전까지 저장본을 표시합니다.':s.pauseUntil?'API 요청 제한으로 '+date(s.pauseUntil)+'까지 대기 · 저장본 표시':s.error?(s.error+(s.nextAt?' 다음 시도 '+date(s.nextAt):'')):(!s.due?'마지막 수집 '+date(s.lastSuccess)+' · 다음 수집 가능 '+date(s.nextAt):s.supported?'갱신 대기 중 · 저장본 표시':'저장본 표시 · 로컬 수집기를 실행하세요.')
  $('collection-refresh').disabled=s.running
  collectionWasRunning=s.running
 }catch{$('collection-status').textContent='수집 상태를 확인하지 못했습니다. 저장된 공고는 계속 볼 수 있습니다.'}
}
$('collection-refresh').onclick=()=>collectionStatus('POST')
void loadNotices().then(()=>collectionStatus())
setInterval(()=>collectionStatus(),30000)
