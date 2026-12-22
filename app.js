'use strict'
const $=id=>document.getElementById(id)
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const safeURL=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:'#'}catch{return '#'}}
// 회사 정보·검토 상태·관심 공고는 BidState(state.js)가 회사 단위로 저장한다.
const saved=new Set(),opened=new Set()
let profile={},reviews={},tab='우리 회사 후보',data=[],changes=[]
let candidateLimit=30,recommendationDefaults=null,aiRanking=null
const matchingProfile=()=>BidEligibility.recommendationProfile(profile,recommendationDefaults)
const states=['미검토','검토','보류','제외']
const message=value=>$('feedback').textContent=value
const saveFailed=()=>message(BidState.mode==='server'?'서버에 저장하지 못했습니다. 로그인 상태와 서버를 확인하세요.':'저장하지 못했습니다. 브라우저 저장 공간과 설정을 확인하세요.')
// 로그인한 회사가 있으면 회사 정보의 빈 회사명·사업자번호를 그 회사로 채운다(다른 회사의 공개 참고값이 섞이지 않게).
function applyState({company,state}){
 profile=company?{...state.profile,companyName:state.profile.companyName||company.name,businessNumber:state.profile.businessNumber||company.businessNumber}:state.profile
 reviews=state.reviews;saved.clear();for(const id of state.saved)saved.add(id)
 const name=company?.name||profile.companyName||'회사 정보 미입력'
 $('company-name').textContent=name;$('company-initial').textContent=[...name.replace(/\(주\)|주식회사|\s/g,'')].slice(0,2).join('')||'BP'
 $('company-meta').textContent=[company?.region||profile.region,company?.businessNumber||profile.businessNumber].filter(Boolean).join(' · ')
 document.title=name+' · 맞춤 입찰'
 $('company-summary').textContent=name+' · '+(profile.region||'소재지 미확인')+' · '+(profile.version>=2?'사용자 증빙 입력 (공식 API 확인 아님)':'회사 증빙 등록 필요')+(BidState.mode==='server'?' · 회사 공용 저장':' · 이 브라우저에만 저장')
}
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
 return `${glanceMarkup(n,state)}<h3>우리 회사 조건 대조</h3><ul class="chips">${candidate.reasons.map(r=>'<li>'+escape(r)+'</li>').join('')}</ul><ul>${checks(n).map(c=>'<li>'+escape(c)+'</li>').join('')}</ul>${candidate.pending.length?'<p>'+escape(candidate.pending.join(' · '))+'</p>':''}<h3>공고 정보 · 나라장터 API</h3><button type="button" data-action="refresh-detail" ${state.loading?'disabled':''}>${state.loading?'저장 정보 확인·보충 중…':'부족한 항목만 조회'}</button><p role="status">${state.error?escape(state.error):state.loading?'저장된 정보를 확인하고 있습니다.':state.payload?(state.payload.storedOnly?'저장 정보 표시 · 부족한 항목만 버튼으로 보충':state.payload.cacheHit?'저장된 상세 정보 재사용':'부족한 상세 항목 조회 완료')+(state.payload.expiresAt?' · 확인 유효기한 '+date(state.payload.expiresAt):''):'저장 정보부터 표시합니다. 필요한 항목만 보충할 수 있습니다.'}</p><h4>기본정보·일정·금액</h4><dl class="facts"><div class="llm-fact"><dt>공고번호</dt><dd>${escape(n.id)}</dd></div><div class="llm-fact"><dt>투찰 마감</dt><dd>${date(n.deadline)}</dd></div><div class="llm-fact"><dt>참가자격 등록 마감</dt><dd>${date(n.registrationDeadline)}</dd></div><div class="llm-fact"><dt>기초금액</dt><dd>${money(n.price)}</dd></div>${pairs}</dl><details class="bid-more"${bidMoreOpen.has(n.id)?' open':''}><summary>자세히 보기 — 하한 계산 · 낙찰 확률 곡선 · 과거 통계</summary>${floorMarkup(n)}${winMarkup(n)}${awardsMarkup(n)}</details>${!pairs&&!state.loading?'<p>목록에서 제공하지 않은 기본정보는 원문을 확인하세요.</p>':''}${conditions}<h4>첨부 공고문·설계서</h4>${files?'<ul>'+files+'</ul>':'<p>'+(state.loading?'첨부문서 조회 중…':'첨부파일 정보가 없습니다. 나라장터 원문을 확인하세요.')+'</p>'}${changes?'<h4>공식 변경이력 '+changes.rows.length+'건</h4><p>0건도 변경 없음 확정은 아닙니다.</p>'+changes.rows.map(row=>'<details><summary>변경 항목 보기</summary><pre>'+escape(JSON.stringify(row,null,2))+'</pre></details>').join(''):''}`
}
function floorMarkup(n){
 const f=floorFor(n),row=(label,value)=>'<div class="llm-fact"><dt>'+label+'</dt><dd>'+value+'</dd></div>',won=v=>escape(Math.round(v).toLocaleString('ko-KR'))+'원'
 const rows=[row('낙찰하한율',f.rate!==null?escape(f.rate)+'%':'미제공 · 공고문 확인')]
 if(f.base&&Number.isFinite(f.lo))rows.push(row('사정률 가능 범위 <small>(예정가격 ÷ 기초금액)</small>',escape((100+f.lo).toFixed(3))+'% ~ '+escape((100+f.hi).toFixed(3))+'%'))
 if(f.prices)rows.push(row('예정가격 가능 범위',won(f.prices[0])+' ~ '+won(f.prices[1])+'<br><small>기초금액 '+won(f.base)+' × ('+escape(f.lo)+'% ~ +'+escape(f.hi)+'%)</small>'))
 if(f.ceilings)rows.push(row('우리 회사 통과 상한 <small>(수행능력 −'+escape(Math.round(f.deficit*100)/100)+'점)</small>','<b>'+won(f.ceilings[0])+' ~ '+won(f.ceilings[1])+'</b><br><small>이보다 높게 쓰면 가격점수가 모자라 95점 미만</small>'))
 if(f.floors)rows.push(row(f.deficit?'낙찰하한 금액 범위 <small>(우리 회사 기준)</small>':'낙찰하한 금액 범위','<b>'+won(f.floors[0])+' ~ '+won(f.floors[1])+'</b><br><small>'+(f.useA?'(예정가격 − A값) × 하한율 + A값':'예정가격 × 하한율')+' · 원 단위 올림</small>'))
 const m=f.prices&&Number.isFinite(f.lo)?BidEligibility.planPrice.summary(f):null
 if(m)rows.push(row('예정가격 예상 분포 <small>(모델)</small>','10% '+won(m.prices[0])+' · <b>중앙 '+won(m.prices[1])+'</b> · 90% '+won(m.prices[2])+(m.floors?'<br>하한 금액: 10% '+won(m.floors[0])+' · <b>중앙 '+won(m.floors[1])+'</b> · 90% '+won(m.floors[2]):'')+'<br><small>예비가격 15개 중 무작위 4개 평균을 '+m.runs.toLocaleString('ko-KR')+'번 모의 추첨. '+(m.structure==='binned'?'±3% 범위의 예비가격 배치 규칙(아래 8개·위 7개 등분)을 개찰 결과 36건으로 확인':'이 범위의 예비가격 배치 규칙은 확인하지 못해 범위 안 균등 분포로 근사')+'. 2026-12-22 검증: 실제 개찰 43건 중 38건이 10~90% 안. 투찰 금액 추천 아님.</small>'))
 if(f.useA&&f.parts)rows.push(row('A값',won(f.a)+'<br><small>'+f.parts.map(p=>escape(p.label)+' '+won(p.value)).join(' · ')+'</small>'))
 if(f.netFloors)rows.push(row('순공사원가 98% 기준',won(f.netFloors[0])+' ~ '+won(f.netFloors[1])+'<br><small>기초금액 순공사원가 '+won(f.net)+' × (예정가격/기초금액) × 98%, 각각 절상. 예정가격 100억 원 미만 적격심사에서 이 금액 미만이면 탈락'+(f.floors&&f.netFloors.some((v,i)=>v>f.floors[i])?' · <b>일부 예정가격에서 하한 금액보다 높습니다</b>':'')+'</small>'))
 return '<h4>낙찰하한율·하한 금액 범위 <small>(계산 참고 · 투찰 금액 추천 아님)</small></h4><dl class="facts">'+rows.join('')+'</dl><p><small>'+(f.reason?escape(f.reason)+(/조회하지/.test(f.reason)?' 위의 [부족한 항목만 조회]로 기초금액을 보충하면 계산합니다.':''):'실제 예정가격은 복수예비가격 15개 중 많이 뽑힌 4개의 평균이라 이 범위 안쪽에서 정해집니다. 낙찰하한율은 입찰가격 외 심사 항목을 만점으로 가정한 최저 비율이라, 수행능력 점수가 만점이 아니면 더 높게 써야 통과할 수 있습니다. 기준: 행정안전부 예규 「지방자치단체 입찰시 낙찰자 결정기준」 제393호(2026.11.2 시행). 공고문이 다르면 공고문이 우선입니다.'+(f.smallContract?' 소액수의견적의 보험료 등 감액은 규정 원문을 찾지 못했지만, 2026-12 실제 낙찰 21건과 대조했을 때 이 A값 방식과 맞았습니다. 공고문으로 확인하세요.':''))+'</small></p>'
}
// 상세 맨 위 "이 공고 한눈에": 아래 계산·통계를 쉬운 문장 몇 줄로 요약한다. 투찰 금액 추천이 아니다.
const bidMoreOpen=new Set(),myBids=new Map(),qualDeficit=new Map()
// 적격심사 수행능력 부족분: 직원이 고른 값 > 회사 정보 추정값 > 0(만점 가정). 화면 세션 동안만 기억한다.
const qualEstimate=n=>BidEligibility.qualificationEstimate(n,profile)
const deficitOf=n=>qualDeficit.get(n.id)??qualEstimate(n).deficit??0
const floorFor=n=>BidEligibility.bidFloor(n,{deficit:deficitOf(n)})
function qualMarkup(n,f){
 if(!f.qualification)return ''
 const e=qualEstimate(n),d=deficitOf(n),chosen=qualDeficit.has(n.id),opts=[...new Set([0,0.1,0.2,0.3,0.5,1,1.5,2,3,4,5,e.deficit??0,d])].sort((a,b)=>a-b)
 const select='<select data-action="qual-deficit" aria-label="적격심사 수행능력 부족 점수">'+opts.map(v=>'<option value="'+v+'"'+(v===d?' selected':'')+'>'+(v?'−'+Math.round(v*100)/100+'점':'만점(10점)')+(v===e.deficit?' · 회사 정보 추정':'')+'</option>').join('')+'</select>'
 const why=e.deficit!==null?escape(e.parts.join(', '))+'. '+escape(e.note):escape(e.reason)
 return '<b>우리 회사 적격심사</b>: 수행능력 '+select+' 기준으로 계산합니다'+(chosen?' (직접 선택)':e.deficit===null?' (만점 가정)':'')+'. <small>'+why+'</small>'
}
// 우리 회사가 참가한 개찰 결과(저장값만, 외부 호출 없음). 실패해도 화면은 그대로 둔다.
function loadMyBids(){const no=String(profile.businessNumber||'').replaceAll('-','');if(!/^\d{10}$/.test(no))return;fetch('/company-bids?'+new URLSearchParams({bizno:no}),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(p=>{myBids.clear();for(const b of p?.bids||[])myBids.set(b.id,b)}).catch(()=>{})}
function glanceMarkup(n,state={}){
 const method=String(n.awardMethod||'').split('-')[0],f=floorFor(n),p=n.pastAwards,c=p?.competitors,group=p?.groups?.find(g=>g.count),typical=group?.bidders?.median??n.competition?.bidders
 const money=v=>v>=1e8?escape((v/1e8).toFixed(2))+'억 원':v>=1e4?'약 '+escape(Math.round(v/1e4).toLocaleString('ko-KR'))+'만 원':escape(Math.round(v).toLocaleString('ko-KR'))+'원'
 const won=v=>escape(Math.round(v).toLocaleString('ko-KR'))+'원',pct=v=>escape((v*100).toFixed(v<0.1?1:0))+'%',share=v=>escape((v*100).toFixed(v<0.01?2:1))+'%',items=[]
 if(p?.self){const s=p.self;items.push('<b>이미 개찰된 공고입니다.</b> 1등은 '+won(s.amount)+'(예정가격의 '+escape(s.rate.toFixed(3))+'%)을 썼고, '+escape(Math.round(s.bidders||0).toLocaleString('ko-KR'))+'곳이 참가했습니다.'+(s.plannedExact&&f.standardAt?' 실제 예정가격 기준 탈락선(만점 가정)은 '+won(f.standardAt(s.plannedPrice))+'였습니다.':''))}
 const mine=myBids.get(n.id),gap=v=>v===null?'알 수 없음':won(Math.abs(v))+(v>=0?' 위':' 아래')
 if(mine)items.push('<b>우리 회사 투찰</b>: '+won(mine.amount)+' · '+(mine.won?'<b>1위</b>':mine.rank?escape(mine.rank)+'위':'순위 없음('+escape(mine.remark)+')')+' / '+escape(mine.bidders)+'곳. 1위보다 '+gap(mine.overWinner)+', 탈락선(만점 가정)보다 '+gap(mine.overFloor)+'였습니다.')
 const proxy=n.competition?.proxy,pc=v=>escape(Number(v).toFixed(1))+'%'
 if(proxy)items.push('<b>경쟁</b> <small>(추정 분류)</small>: 대학·산학협력단 발주에서 낙찰률이 85% 미만인(하한 없는 방식으로 보이는) 과거 낙찰 '+escape(proxy.sample)+'건 기준 약 <b>'+escape(proxy.bidders.median)+'곳</b>이 참가했습니다(10~90%: '+escape(proxy.bidders.p10)+'~'+escape(proxy.bidders.p90)+'곳). 낙찰률은 예정가격 대비 중앙 '+pc(proxy.rate.median)+'(10~90%: '+pc(proxy.rate.p10)+'~'+pc(proxy.rate.p90)+')입니다. <small>낙찰 목록에 결정방법이 없어 발주처와 낙찰률로 고른 분류입니다. 85% 이상으로 끝난 최저가 공고는 빠져 낙찰률이 낮게 치우칠 수 있고, 1순위가 저가 심사 등으로 낙찰되지 않은 사례도 있습니다.</small>')
 else if(typical)items.push('<b>경쟁</b>: 비슷한 과거 공고 기준 약 <b>'+escape(Math.round(typical).toLocaleString('ko-KR'))+'곳</b>이 참가할 것으로 보입니다. 공평하게 나누면 1등 몫은 <b>약 '+share(1/typical)+'</b>('+escape(Math.round(typical).toLocaleString('ko-KR'))+'곳 중 1곳)입니다.')
 else items.push('<b>경쟁</b>: 저장된 낙찰 결과에 '+(method?'<b>'+escape(method)+'</b> 방식 공고가 3건 미만이라':'같은 결정방법 공고가 없어')+' 참가 업체 수를 추정하지 않았습니다. 다른 결정방법의 참가 수는 크게 달라(예: 적격심사 중앙 약 460곳, 소액수의견적 약 54곳) 섞어 쓰지 않습니다.'+(/최저가/.test(method)?' 이 방식은 대학·산학협력단 등 발주 공고가 대부분이고, 공공 낙찰정보에서 결과가 거의 확인되지 않았습니다.':''))
 const qual=qualMarkup(n,f);if(qual)items.push(qual)
 // 기준 숫자: 낙찰하한율·A값·사정률(예정가격 ÷ 기초금액). 업체들이 흔히 쓰는 표현으로 같은 계산을 보여준다.
 if(f.rate!==null){
  const r3=v=>escape(Number(v).toFixed(3))+'%',parts=['낙찰하한율 <b>'+escape(f.rate)+'%</b>']
  if(f.base){
   parts.push(f.useA?'A값 <b>'+won(f.a)+'</b> (기초금액의 '+r3(f.a/f.base*100)+')':f.useA===false?'A값 미적용':'A값 확인 필요')
   const m=f.lo!==undefined&&BidEligibility.planPrice.summary(f)
   parts.push('사정률(예정가격 ÷ 기초금액) 가능 범위 '+r3(100+f.lo)+' ~ '+r3(100+f.hi)+(m?', 모델 80% '+r3(m.ratio[0])+' ~ '+r3(m.ratio[2])+'(중앙 '+r3(m.ratio[1])+')':''))
  }else parts.push('A값·사정률은 기초금액을 조회하면 계산합니다')
  const a=p?.assessment;if(a&&f.base)parts.push('개찰 '+escape(a.count)+'건의 실제 사정률은 중앙 '+r3(a.median)+'(10~90%: '+r3(a.p10)+' ~ '+r3(a.p90)+')')
  const s=p?.self;if(s?.plannedExact&&s.baseAmount)parts.push('<b>이 공고 실제 사정률 '+r3(s.plannedPrice/s.baseAmount*100)+'</b>, 1등 투찰금액은 기초금액의 '+r3(s.amount/s.baseAmount*100))
  items.push('<b>기준 숫자</b>: '+parts.join(' · ')+'. <small>'+(f.base?'사정률이 1%p 바뀌면 탈락선은 '+money(f.base*0.01*f.rate/100)+'(기초금액 × 1% × 하한율) 움직입니다.':'')+' 사정률은 추첨으로 정해져 미리 알 수 없습니다(43건 검사에서 예측 단서 없음).</small>')
 }
 if(f.floors){
  const m=BidEligibility.planPrice.summary(f)
  items.push('<b>탈락선</b>(이보다 낮게 쓰면 탈락'+(f.deficit?', 우리 회사 수행능력 −'+escape(Math.round(f.deficit*100)/100)+'점 기준':'')+'): 예정가격 추첨에 따라 <b>'+won(f.floors[0])+' ~ '+won(f.floors[1])+'</b> 사이에서 정해집니다 ('+money(f.floors[1]-f.floors[0])+' 폭).'+(m?.floors?' 대부분(80%)은 '+won(m.floors[0])+' ~ '+won(m.floors[2])+'입니다. 분포의 가운데는 약 '+won(m.floors[1])+'이지만 실제 탈락선은 보통 이 값에서 ±100만 원 안팎 벗어납니다(개찰 43건 중앙 95만 원, 예정가격의 0.45%). <b>이 값을 투찰 금액으로 쓰면 안 됩니다.</b> 43건에서 이 값으로 썼다면 1순위 0건, 하한 미달 17건이었습니다.':''))
  if(f.ceilings)items.push('<b>상한선</b>(이보다 높게 써도 탈락): 수행능력이 모자라면 가격점수를 더 받아야 해서, 예정가격 추첨에 따라 <b>'+won(f.ceilings[0])+' ~ '+won(f.ceilings[1])+'</b>보다 높게 쓰면 95점이 안 됩니다. 통과 폭은 예정가격의 약 '+escape(((f.ceilings[0]-f.floors[0])/f.prices[0]*100).toFixed(2))+'%뿐입니다.')
 }else if(f.rate===null)items.push('<b>탈락선</b>: '+(/^최저가낙찰제/.test(n.awardMethod||'')?'최저가낙찰제라 낙찰하한율이 없습니다. 예정가격 이하에서 가장 낮게 쓴 업체가 낙찰자가 되므로 하한 금액을 계산하지 않습니다. 공고문의 별도 조건(저가 심사 등)을 확인하세요.'
  :/종합심사|종합평가|일괄입찰|기술제안/.test(n.awardMethod||'')?'가격 외 항목을 함께 평가해 낙찰자를 정하는 방식('+escape(method)+')이라 하한 금액을 계산하지 않습니다.'
  :'낙찰하한율이 제공되지 않았습니다'+(method?' (결정방법: '+escape(method)+')':'')+'. 공고문에서 결정 방법을 확인하세요.'))
 else items.push('<b>탈락선</b>: '+escape(f.reason||'계산하지 못했습니다.')+(/조회하지/.test(f.reason||'')?' <button type="button" data-action="refresh-detail" '+(state.loading?'disabled':'')+'>'+(state.loading?'조회 중…':'기초금액 조회하기')+'</button> 조회하면 원 단위로 계산합니다.':''))
 const bucket=!proxy&&p?.floorGaps?.find(b=>b.count&&typical>=b.lo&&typical<(b.hi??Infinity))
 if(bucket||group?.rate?.median)items.push('<b>과거 1등</b>: '+(bucket?'비슷한 규모('+escape(bucket.label)+') 공고에서 1등은 탈락선보다 보통 <b>'+money(bucket.gap.median)+'</b> 위에 썼습니다'+(bucket.count<10?' (표본 '+escape(bucket.count)+'건)':'')+'. ':'')+(group?.rate?.median?'예정가격 대비로는 보통 '+escape(group.rate.median.toFixed(3))+'%입니다.':''))
 const crowded=typical>=50
 items.push('<b>정리</b>: '+(proxy?'하한이 없어 가장 낮은 금액이 그대로 경쟁하는 방식이고 참가가 적은 편입니다. 과거 낙찰률은 참고만 하고, 우리 원가와 공고문의 저가 심사 조건으로 금액을 판단하세요.':crowded?'탈락선은 추첨으로 수백만 원 범위에서 움직이는데 1등은 탈락선에 수만 원 차이로 붙습니다. 금액을 정확히 맞추기는 어렵고, 경쟁이 적은 공고를 고르는 쪽이 확률을 더 크게 바꿉니다.':typical?'경쟁이 적은 편이라 탈락선 범위 안에서 어떤 금액을 쓰는지가 결과에 영향을 줍니다. 아래 "자세히 보기"의 낙찰 확률 곡선을 확인하세요.':(f.rate===null?'이 공고는 과거 자료로 계산할 수 있는 것이 없습니다. 공고문의 결정 방법과 조건을 직접 확인하세요.':'탈락선 범위와 공고문 조건을 함께 확인하세요.')))
 return '<div class="glance" role="region" aria-label="이 공고 한눈에"><h3>이 공고 한눈에</h3><ul>'+items.map(t=>'<li>'+t+'</li>').join('')+'</ul><p><small>과거 공개 개찰 결과와 모델로 만든 참고값입니다. 투찰 금액 추천이 아닙니다. 적격심사는 위에서 고른 수행능력 점수로만 계산하며 실제 심사 결과와 다를 수 있습니다.</small></p></div>'
}
// 목록 카드: 과거 같은 결정방법 공고의 참가업체 중앙값과 공평 몫(1/참가 수, 서버 award-stats). 모델 최고 확률은 낙관적이라 쓰지 않는다.
function competeChip(n){
 const c=n.competition;if(!c?.bidders)return ''
 const fair=c.share?' · 1등 몫 약 '+escape((c.share*100).toFixed(c.share<0.01?2:1))+'%':''
 return '<small class="compete'+(c.share>=0.05?' few':'')+'" title="'+escape(c.scope+' 과거 낙찰 '+c.sample+'건의 참가업체 중앙값. 1등 몫은 참가 업체가 똑같이 나눠 가질 때의 확률(1/참가 수)이며, 실제 결과는 금액 선택·적격심사 통과에 따라 다릅니다. 투찰 금액 추천이 아닙니다.')+'">예상 참가 약 '+escape(Math.round(c.bidders).toLocaleString('ko-KR'))+'곳'+fair+'</small>'
}
// 낙찰 확률 곡선(모델): 예정가격 모의 추첨 × 경쟁 업체 투찰 분포(서버가 개찰 결과로 만든 분위수). 투찰 금액 추천이 아니다.
const winCache=new Map(),winBidders=new Map()
const winKey=(n,f,N)=>n.id+':'+N+':'+f.base+':'+f.a+':'+f.deficit+':'+n.pastAwards.competitors.bids
function winData(n,f,N){
 const key=winKey(n,f,N)
 if(!winCache.has(key))winCache.set(key,BidEligibility.planPrice.winCurve(f,{quantiles:n.pastAwards.competitors.quantiles,bidders:N}))
 return winCache.get(key)
}
function winMarkup(n){
 const c=n.pastAwards?.competitors,f=floorFor(n)
 if(!c||!f.floorAt)return ''
 const typical=n.pastAwards.groups?.[0]?.bidders?.median,N=winBidders.get(n.id)??(typical?Math.round(typical):100),w=winData(n,f,N)
 const won=v=>escape(Math.round(v).toLocaleString('ko-KR'))+'원',pct=v=>escape((v*100).toFixed(v<0.01?2:1))+'%',short=v=>escape((v/1e8).toFixed(3))+'억'
 const W=640,H=210,L=48,R=16,T=16,B=34,xs=w.curve.map(p=>p.amount),x0=xs[0],x1=xs.at(-1),ymax=Math.max(0.001,...w.curve.map(p=>p.win))*1.15
 const X=v=>L+(v-x0)/(x1-x0||1)*(W-L-R),Y=v=>T+(1-v/ymax)*(H-T-B)
 const path=w.curve.map((p,i)=>(i?'L':'M')+X(p.amount).toFixed(1)+' '+Y(p.win).toFixed(1)).join(' ')
 const yt=[0,ymax/2/1.15,ymax/1.15],xt=[0,1,2,3].map(i=>x0+(x1-x0)*i/3)
 const options=[...new Set([N,10,30,100,300,1000,...(typical?[Math.round(typical)]:[])])].sort((a,b)=>a-b)
 const others=[10,100,1000].filter(k=>k!==N).map(k=>k+'곳 '+pct(winData(n,f,k).best.win)).join(' · ')
 const bx=X(w.best.amount),by=Y(w.best.win),anchor=bx>W-140?'end':'start'
 return '<h4>낙찰 확률 곡선 <small>(모델 · 투찰 금액 추천 아님)</small></h4>'
  +'<p><label>경쟁 업체 수 가정 <select data-action="win-bidders">'+options.map(k=>'<option value="'+k+'"'+(k===N?' selected':'')+'>'+k+'곳'+(typical&&k===Math.round(typical)?' (비슷한 공고 중앙값)':'')+'</option>').join('')+'</select></label></p>'
  +'<p class="win-warn" role="note"><b>주의: 이 곡선은 실제보다 낙관적입니다.</b> 개찰 43건에서 곡선 최고점 금액으로 썼다면 모델은 1등 1.15회를 예측했지만 실제는 0회였고, 공평 몫(1/참가 수)으로도 0.60회입니다. 참가가 아주 많아도 최고점이 1% 아래로 내려가지 않는 것은 모델의 한계입니다. 최고점 금액을 투찰 금액으로 쓰지 마세요. 공평 몫은 '+escape(N)+'곳 기준 약 '+escape((100/N).toFixed(N>100?2:1))+'%입니다.</p>'
  +'<p>참가 '+escape(N)+'곳일 때 모델 최고점은 '+pct(w.best.win)+' ('+won(w.best.amount)+'). <small>다른 가정: '+others+'</small></p>'
  +'<div class="win-wrap"><svg class="win-chart" data-key="'+escape(winKey(n,f,N))+'" data-l="'+L+'" data-r="'+R+'" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="투찰 금액별 낙찰 확률. 최고 '+pct(w.best.win)+' ('+won(w.best.amount)+')">'
  +yt.map(v=>'<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v).toFixed(1)+'" y2="'+Y(v).toFixed(1)+'" class="grid"/><text x="'+(L-6)+'" y="'+(Y(v)+4).toFixed(1)+'" text-anchor="end" class="tick">'+pct(v)+'</text>').join('')
  +xt.map((v,i)=>'<text x="'+X(v).toFixed(1)+'" y="'+(H-12)+'" text-anchor="'+(i===0?'start':i===xt.length-1?'end':'middle')+'" class="tick">'+short(v)+'</text>').join('')
  +'<path d="'+path+'" class="line"/><circle cx="'+bx.toFixed(1)+'" cy="'+by.toFixed(1)+'" r="5" class="best"/><text x="'+(bx+(anchor==='end'?-9:9)).toFixed(1)+'" y="'+(by-8).toFixed(1)+'" text-anchor="'+anchor+'" class="label">모델 최고 '+pct(w.best.win)+'</text>'
  +'<line class="cross" y1="'+T+'" y2="'+(H-B)+'" x1="0" x2="0" visibility="hidden"/></svg><div class="win-tip" hidden></div></div>'
  +'<details><summary>표로 보기</summary><table class="gap-table"><thead><tr><th>투찰 금액</th><th>하한 통과 확률</th><th>낙찰 확률</th></tr></thead><tbody>'+w.curve.filter((_,i)=>i%10===0||w.curve[i]===w.best).map(p=>'<tr'+(p===w.best?' class="on"':'')+'><td>'+won(p.amount)+'</td><td>'+pct(p.pass)+'</td><td>'+pct(p.win)+'</td></tr>').join('')+'</tbody></table></details>'
  +'<p><small>예정가격을 '+escape(w.runs.toLocaleString('ko-KR'))+'번 모의 추첨하고, 경쟁 업체가 과거 개찰 '+escape(c.notices)+'건의 투찰 '+escape(c.bids.toLocaleString('ko-KR'))+'건과 같은 분포(기초금액 기준 하한 대비 비율)로 서로 독립적으로 쓴다고 가정한 가격 1순위 확률입니다. 적격심사는 위 요약 상자에서 고른 우리 회사 수행능력 점수만 반영하고 경쟁 업체는 만점으로 봅니다. 동일 금액 추첨은 반영하지 않습니다. 참가가 많아도 모델 확률이 1% 안팎에서 내려가지 않는 한계가 있어 실제보다 높게 나옵니다. 금액보다 경쟁이 적은 공고를 고르는 데 쓰세요. 2026-12-22 검증(공고 하나씩 뺀 43건): 실제 낙찰금액이 모델 10~90% 범위에 40건, 곡선 전체 예측 낙찰 72회 대비 실제 61회로 다소 낙관적입니다. 경쟁이 적을 때 곡선 오른쪽 끝 값은 특히 낙관적일 수 있습니다.</small></p>'
}
// 저장된 낙찰 목록 요약(서버 award-stats). 실제 결과 참고용이며 투찰 금액 추천이 아니다.
function awardsMarkup(n){
 const p=n.pastAwards;if(!p)return ''
 if(p.error)return '<h4>비슷한 과거 공고 낙찰률</h4><p>'+escape(p.error)+'</p>'
 const pc=v=>v===null||v===undefined?'-':escape(v.toFixed(3))+'%',pp=v=>v===null||v===undefined?'-':(v>=0?'+':'')+escape(v.toFixed(3))+'%p',cnt=v=>v===null||v===undefined?'-':escape(Math.round(v).toLocaleString('ko-KR')),won=v=>escape(Math.round(v).toLocaleString('ko-KR'))+'원',day=s=>escape(String(s).slice(0,10))
 let html='<h4>비슷한 과거 공고 낙찰률 <small>(실제 결과 · 투찰 금액 추천 아님)</small></h4>'
 const s=p.self
 if(s){
  const f=BidEligibility.bidFloor(n),lines=['낙찰률 <b>'+pc(s.rate)+'</b> · 낙찰금액 '+won(s.amount)+' · 참가 '+cnt(s.bidders)+'곳 · '+escape(s.winner)+' · 개찰 '+day(s.openedAt)]
  if(s.plannedPrice)lines.push(s.plannedExact?'실제 예정가격 '+won(s.plannedPrice)+' (개찰 결과)'+(s.bidCount?' · 투찰 '+cnt(s.bidCount)+'곳 중 낙찰하한선 미달 '+cnt(s.belowFloor)+'곳':''):'실제 예정가격 약 '+won(s.plannedPrice)+' (낙찰금액 ÷ 낙찰률)')
  if(f.prices&&s.plannedPrice)lines.push('계산한 예정가격 범위 '+won(f.prices[0])+' ~ '+won(f.prices[1])+' → '+(s.plannedPrice>=f.prices[0]-1&&s.plannedPrice<=f.prices[1]+1?'범위 안':'<b>범위 밖</b>'))
  if(f.floors&&s.plannedPrice){const floor=f.floorAt(s.plannedPrice);lines.push('실제 예정가격 기준 하한 '+(s.plannedExact?'':'약 ')+won(floor)+' · 낙찰금액은 '+(s.amount>=floor?'+':'')+won(s.amount-floor)+' 차이')}
  else if(s.floorRate!==null)lines.push('낙찰하한율 '+pc(s.floorRate)+' 대비 '+pp(s.rate-s.floorRate))
  html+='<p><b>이 공고 낙찰 결과</b><br>'+lines.join('<br>')+'</p>'
 }
 const groups=(p.groups||[]).filter(g=>g.count)
 if(!groups.length)return html+'<p>같은 낙찰자 결정방법의 저장된 과거 낙찰 결과가 없습니다'+(p.range?' ('+day(p.range.start)+' ~ '+day(p.range.end)+' 낙찰 목록 기준)':' (낙찰 목록 미수집)')+'.</p>'
 html+='<dl class="facts">'+groups.map(g=>'<div class="llm-fact"><dt>'+escape(g.label)+' · '+cnt(g.count)+'건'+(g.count<10?' <small>(표본 적음)</small>':'')+'</dt><dd>낙찰률 중앙 <b>'+pc(g.rate.median)+'</b> <small>(10~90%: '+pc(g.rate.p10)+' ~ '+pc(g.rate.p90)+')</small>'+'<br>참가업체 중앙 '+cnt(g.bidders.median)+'곳 <small>(10~90%: '+cnt(g.bidders.p10)+' ~ '+cnt(g.bidders.p90)+'곳)</small></dd></div>').join('')+'</dl>'
 const gaps=(p.floorGaps||[]).filter(b=>b.count)
 if(gaps.length){
  const typical=groups[0].bidders.median,mark=b=>typical!==null&&typical>=b.lo&&typical<(b.hi??Infinity)
  html+='<h5>참가업체 수별 1순위 − 하한 금액 <small>(개찰 결과를 받은 '+cnt(gaps.reduce((s,b)=>s+b.count,0))+'건 · 정확한 예정가격 기준)</small></h5><table class="gap-table"><thead><tr><th>참가업체</th><th>건수</th><th>중앙값</th><th>10~90%</th><th>최대</th></tr></thead><tbody>'+gaps.map(b=>'<tr'+(mark(b)?' class="on"':'')+'><td>'+escape(b.label)+(mark(b)?' <small>← 비슷한 공고 수준</small>':'')+'</td><td>'+cnt(b.count)+'</td><td><b>'+won(b.gap.median)+'</b><br><small>예정가격의 '+escape(b.share.median.toFixed(4))+'%</small></td><td>'+won(b.gap.p10)+' ~ '+won(b.gap.p90)+'</td><td>'+won(b.max)+'</td></tr>').join('')+'</tbody></table><p><small>1순위는 낙찰하한선 미달이 아닌 투찰 중 가장 낮은 금액입니다. 참가업체가 많을수록 하한에 바짝 붙습니다. 하한 자체가 추첨된 예정가격에 따라 움직이므로(±3% 범위에서 수백만 원 이상), 이 차이만으로 투찰 금액을 정할 수는 없습니다. 표본이 적은 구간은 참고만 하세요.</small></p>'
 }
 const recent=groups[0].recent
 if(recent.length)html+='<details><summary>최근 사례 '+recent.length+'건</summary><ul>'+recent.map(r=>'<li><a href="'+escape(r.url)+'" target="_blank" rel="noopener">'+escape(r.title)+'</a> · '+escape(r.org)+' · 낙찰률 '+pc(r.rate)+' · 참가 '+cnt(r.bidders)+'곳 · '+day(r.openedAt)+'</li>').join('')+'</ul></details>'
 return html+'<p><small>'+(p.range?day(p.range.start)+' ~ '+day(p.range.end)+' ':'')+'조달청 낙찰정보 중 이 화면에 저장된 공고와 같은 건만 묶었습니다. 낙찰률은 예정가격 대비 비율이고, 예정가격은 추첨이라 과거 분포로 다음 값을 예측할 수 없습니다. 적격심사는 수행능력 점수에 따라 통과 비율이 다릅니다.</small></p>'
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
  rows.sort((a,b)=>s===7?((b.competition?.share??-1)-(a.competition?.share??-1)||(Date.parse(a.deadline)||Infinity)-(Date.parse(b.deadline)||Infinity)):s===6?(BidEligibility.preparation(a,profile).tier-BidEligibility.preparation(b,profile).tier||aiRanking.rankings.findIndex(r=>r.id===a.id)-aiRanking.rankings.findIndex(r=>r.id===b.id)):s===5?(BidEligibility.comparePriority({key:listingRanks.get(a.id).rank||[Infinity]},{key:listingRanks.get(b.id).rank||[Infinity]})||a.id.localeCompare(b.id)):s===4?(BidEligibility.comparePriority(priorities.get(a.id),priorities.get(b.id))||a.id.localeCompare(b.id)):s===3?BidEligibility.assess(b,profile).score-BidEligibility.assess(a,profile).score:s?(a.price??-1)-(b.price??-1):((Date.parse(a.deadline)||Infinity)-(Date.parse(b.deadline)||Infinity)))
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
    return `<article class="row" data-id="${escape(n.id)}"><button class="star ${fav?'on':''}" data-action="star" aria-label="${escape(n.org)} 관심 공고" aria-pressed="${fav}">${fav?'★':'☆'}</button><div class="name"><div class="meta"><em class="${n.type==='소방'?'fire':''}">${escape(n.type)}</em><small>${escape(n.org)}</small></div><strong>${escape(n.title)}</strong><div class="meta"><span class="state s-${escape(review.status||'미검토')}">${escape(review.status||'미검토')}</span><small>${escape(assessment.label)}</small>${competeChip(n)}<small>${escape(n.id)}</small>${changed?'<span class="badge">변경 감지 · 재검토 필요</span>':''}</div>${tab==='우리 회사 후보'?'<small class="candidate-reasons reasons-label">추천 이유</small><ul class="chips">'+listingRanks.get(n.id).reasons.filter(r=>!/^(검토 규모 상한|견적 준비)/.test(r)).map(r=>'<li>'+escape(r)+'</li>').join('')+'</ul>':''}${s===6?'<details open><summary>AI 비교 '+(index+1)+'순위 · '+escape(aiRanking.model)+'</summary><ul>'+aiRanking.rankings.find(r=>r.id===n.id).reasons.map(r=>'<li>'+escape(r)+'</li>').join('')+'</ul><small>공개 회사 기준 AI 비교 · 견적 준비 부족은 후순위 보정 · 자격 확정 아님</small></details>':''}${s===4&&listingRanks.get(n.id).include?'<details class="priority" open><summary><b>검토 우선순위 '+(index+1)+'위</b> · 이유 보기</summary><ul>'+priorities.get(n.id).reasons.map(reason=>'<li>'+escape(reason)+'</li>').join('')+'</ul></details>':''}</div><div><small id="price-label-${escape(n.id)}">${Number.isFinite(n.price)?'기초금액':'추정가격 · 목록 (기초금액 아님)'}</small><strong id="price-${escape(n.id)}">${Number.isFinite(n.price)?money(n.price):Number.isFinite(n.estimatedPrice)?money(n.estimatedPrice):'확인 필요'}</strong></div><div class="when"><span class="dday ${!Number.isFinite(deadline)||left>3?'':left<=1?'urgent':'soon'}">${due}</span><strong>${date(n.deadline)}</strong><small>${escape(prep.reason)}</small></div><button class="more" data-action="detail" aria-expanded="${open}">${open?'닫기':'상세 보기'}</button>${open?`<div class="detail"><div class="actions"><a class="primary" href="/estimate-view?${new URLSearchParams({id:n.id})}">수량·견적 초안 만들기 →</a><a href="${escape(original)}" target="_blank" rel="noopener">나라장터 원문 ↗</a><small>확인 순서: ① 우리 회사 조건 대조 ② 일정·금액·첨부 ③ 맨 아래에서 검토 상태 저장. 참가 자격은 공고문 원문으로 최종 확인하세요.</small></div><div id="api-${escape(n.id)}">${noticeDetailMarkup(n)}</div><div class="llm-review" id="llm-${escape(n.id)}">${analysisMarkup(n.id)}</div><form class="review"><label>검토 상태 <select name="status">${states.map(s=>`<option${s===(review.status||'미검토')?' selected':''}>${s}</option>`).join('')}</select></label><textarea name="reason" maxlength="2000" aria-label="검토 사유" placeholder="판단 근거와 추가 확인 사항 (보류·제외 시 필수)">${escape(review.reason||'')}</textarea><button>검토 저장</button></form><small>${review.updatedAt?'저장: '+date(review.updatedAt):'아직 검토 기록이 없습니다.'} · 이 브라우저에만 저장</small></div>`:''}</article>`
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
  // "자세히 보기"를 다시 그려도 열림 상태를 유지한다(클릭 직후 open이 바뀌므로 반대로 기록).
  const more=e.target.closest('details.bid-more > summary')?.parentElement
  if(more){const id=more.closest('[data-id]').dataset.id;more.open?bidMoreOpen.delete(id):bidMoreOpen.add(id);return}
  const button=e.target.closest('button[data-action]');if(!button)return
  const id=button.closest('[data-id]').dataset.id
  if(button.dataset.action==='refresh-detail'){void loadNoticeDetails(id);return}
  if(button.dataset.action==='analyze'){if(!detailStates.get(id)?.loading)void loadAnalysis(id,'POST');return}
  if(button.dataset.action==='star'){
    const on=!saved.has(id)
    void BidState.save('saved',on,id).then(ok=>{if(!ok)return saveFailed();on?saved.add(id):saved.delete(id);render()})
    return
  }else opened.has(id)?opened.delete(id):opened.add(id)
  render()
  if(button.dataset.action==='detail'&&opened.has(id))void loadNoticeDetails(id,'GET')
}
$('list').onchange=e=>{
 const select=e.target.closest('select[data-action="win-bidders"],select[data-action="qual-deficit"]');if(!select)return
 const id=select.closest('[data-id]').dataset.id,n=data.find(x=>x.id===id),panel=$('api-'+id),action=select.dataset.action
 ;(action==='win-bidders'?winBidders:qualDeficit).set(id,Number(select.value));if(n&&panel){panel.innerHTML=noticeDetailMarkup(n);panel.querySelector('select[data-action="'+action+'"]')?.focus()}
}
// 낙찰 확률 곡선 위 십자선·툴팁
$('list').onpointermove=e=>{
 const svg=e.target.closest?.('svg.win-chart');if(!svg)return
 const w=winCache.get(svg.dataset.key);if(!w)return
 const box=svg.getBoundingClientRect(),vx=(e.clientX-box.left)/box.width*640,L=Number(svg.dataset.l),R=Number(svg.dataset.r)
 const i=Math.max(0,Math.min(w.curve.length-1,Math.round((vx-L)/(640-L-R)*(w.curve.length-1)))),p=w.curve[i],x=L+i/(w.curve.length-1)*(640-L-R)
 const cross=svg.querySelector('.cross');cross.setAttribute('x1',x);cross.setAttribute('x2',x);cross.setAttribute('visibility','visible')
 const tip=svg.parentElement.querySelector('.win-tip');tip.hidden=false
 tip.textContent=Math.round(p.amount).toLocaleString('ko-KR')+'원 · 낙찰 '+(p.win*100).toFixed(2)+'% · 하한 통과 '+(p.pass*100).toFixed(0)+'%'
 tip.style.left=Math.min(box.width-200,Math.max(0,x/640*box.width-100))+'px'
}
$('list').onpointerout=e=>{const svg=e.target.closest?.('svg.win-chart');if(svg&&!svg.contains(e.relatedTarget)){svg.querySelector('.cross')?.setAttribute('visibility','hidden');const tip=svg.parentElement.querySelector('.win-tip');if(tip)tip.hidden=true}}
$('list').onsubmit=e=>{
  e.preventDefault();const form=e.target,fields=new FormData(form),status=fields.get('status'),reason=fields.get('reason').trim()
  if(['보류','제외'].includes(status)&&!reason){message('보류·제외 사유를 입력하세요.');form.elements.reason.focus();return}
  const id=form.closest('[data-id]').dataset.id,value={status,reason,updatedAt:new Date().toISOString()}
  void BidState.save('reviews',value,id).then(ok=>{if(!ok)return saveFailed();reviews={...reviews,[id]:value};message('검토 결과를 저장했습니다.');render()})
}
$('query').oninput=$('sort').onchange=$('reviewFilter').onchange=$('show-closed').onchange=render
// 다른 탭(회사 정보)이나 다른 직원이 바꾼 값을 화면으로 돌아올 때 다시 읽는다. 검토 메모를 쓰는 중이면 목록을 다시 그리지 않는다.
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')return;BidState.init().then(s=>{applyState(s);if(opened.size)message('회사 저장값을 다시 읽었습니다. 목록 탭을 다시 선택하면 반영됩니다.');else render()}).catch(()=>{})})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
// Do not rerender periodically while the user is editing a review.
setInterval(()=>{if(opened.size===0)render()},60000)
function loadNotices(){return fetch('/notices',{cache:'no-store'}).then(async response=>{
  if(!response.ok)throw Error(response.status===401?'로그인이 만료되었습니다. 다시 로그인하세요.':'공고를 불러오지 못했습니다.')
  return response.json()
}).then(result=>{
  recommendationDefaults=result.recommendationDefaults||null;data=result.notices;loadMyBids();changes=result.changes||[];showUsage(result.apiUsage)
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
void BidState.init().then(applyState).catch(error=>message(error.message)).then(loadNotices).then(()=>collectionStatus())
setInterval(()=>collectionStatus(),30000)
