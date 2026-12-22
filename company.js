'use strict'
const form=document.getElementById('company-form'),licenseList=document.getElementById('licenses'),message=document.getElementById('message')
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
let company={},officialSnapshot=null
const fields=['companyName','businessNumber','address','region','verifiedAt','registryProof','performanceTrade','performanceYear','performance3Years','performance5Years','capacityAmount','capacityYear','creditRating','creditValidUntil','performanceProof','performanceVerifiedAt','creditProof','creditVerifiedAt','preferredRegions','preferredTrades','preparationDays','preferredMinAmount','preferredMaxAmount','jointVenture','availableFrom','constraints']
const licenseFields=['name','code','specialty','proof','verifiedAt','validUntil','validity']
function addLicense(value={}){
 const row=document.createElement('div');row.className='license';row.dataset.source=value.source||'manual';row.dataset.fetchedAt=value.fetchedAt||''
 row.innerHTML=`${value.source==='g2b-api'?'<p><small>나라장터 등록업종에서 가져옴 · 주력분야와 유효기간은 별도 확인</small></p>':''}<div class="grid"><label>면허명<input data-field="name" maxlength="120" value="${escape(value.name)}"></label><label>업종코드<input data-field="code" maxlength="30" value="${escape(value.code)}"></label><label>주력분야<input data-field="specialty" maxlength="300" value="${escape(value.specialty)}"></label><label>증빙명·문서번호<input data-field="proof" maxlength="300" value="${escape(value.proof)}"></label><label>증빙 확인일<input data-field="verifiedAt" type="date" value="${escape(value.verifiedAt)}"></label><label>만료일 적용<select data-field="validity"><option value="unknown">유효기간 확인 필요</option><option value="dated"${value.validity==='dated'?' selected':''}>만료일 있음</option><option value="none"${value.validity==='none'?' selected':''}>증빙상 만료일 없음</option></select></label><label>유효기간 만료일<input data-field="validUntil" type="date" value="${escape(value.validUntil)}"></label></div><button type="button" class="secondary" data-remove>이 면허 입력행 지우기</button>`
 licenseList.append(row)
}
// 저장값을 읽어 입력칸을 채운다. 회사명·사업자번호가 비어 있으면 로그인한 회사 값을 넣는다.
function fill({company:account,state}){
 company=state.profile
 for(const key of fields)form.elements[key].value=company[key]??({companyName:account?.name||'',businessNumber:account?.businessNumber||'',jointVenture:'unknown',preparationDays:'3'}[key]||'')
 // 로그인한 회사의 사업자번호는 바꿀 수 없다(다른 회사 자료를 이 회사 정보로 저장하지 않게).
 form.elements.businessNumber.readOnly=Boolean(account);if(account)form.elements.businessNumber.value=account.businessNumber
 const legacy=String(company.licenses||'').split(',').map(s=>s.trim()).filter(Boolean).map(name=>({name}))
 licenseList.replaceChildren()
 for(const row of Array.isArray(company.qualifications)&&company.qualifications.length?company.qualifications:legacy.length?legacy:[{}])addLicense(row)
 summary()
}
licenseList.onclick=e=>{if(e.target.hasAttribute('data-remove'))e.target.closest('.license').remove()}
document.getElementById('add-license').onclick=()=>addLicense()
const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10)
function validDate(value){return Boolean(value)&&Number.isFinite(Date.parse(value))&&value<=today()}
function confirmed(q){return q.proof&&validDate(q.verifiedAt)&&(q.validity==='none'||q.validity==='dated'&&q.validUntil&&q.validUntil>=today())}
function summary(){
 document.getElementById('storage-scope').textContent=BidState.mode==='server'?'이 회사로 로그인한 직원이 함께 보는 서버에 저장합니다.':'이 브라우저에만 저장합니다. 다른 PC나 다른 주소에서는 보이지 않습니다.'
 const rows=Array.isArray(company.qualifications)?company.qualifications:[],usable=rows.filter(confirmed)
 document.getElementById('matching-summary').textContent='입력 출처: 사용자 증빙 입력 · 공식 API 확인 아님. 소재지: '+(company.registryProof&&validDate(company.verifiedAt)?company.region||'미입력':'확인 필요')+' / 증빙 확인된 면허 '+usable.length+'건 / 미확인·만료 면허 '+(rows.length-usable.length)+'건. 실적·시공능력·선호 조건은 현재 참고 기록용입니다.'
 document.getElementById('saved-at').textContent=company.updatedAt?'최근 저장 '+new Date(company.updatedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'아직 저장하지 않았습니다.'
}
form.onsubmit=e=>{
 e.preventDefault();const data=new FormData(form),next={...company,version:2,inputSource:'user-evidence'}
 for(const key of fields)next[key]=String(data.get(key)||'').trim()
 if(!/^\d{3}-?\d{2}-?\d{5}$/.test(next.businessNumber)){message.textContent='사업자등록번호는 숫자 10자리 또는 000-00-00000 형식으로 입력하세요.';return}
 if(next.preparationDays!==''&&(!Number.isInteger(Number(next.preparationDays))||Number(next.preparationDays)<0||Number(next.preparationDays)>60)){message.textContent='견적 준비 기간은 0~60일 정수로 입력하세요.';return}
 if(next.preferredMinAmount&&next.preferredMaxAmount&&Number(next.preferredMinAmount)>Number(next.preferredMaxAmount)){message.textContent='선호 최소 금액이 최대 금액보다 큽니다.';return}
 for(const key of ['verifiedAt','performanceVerifiedAt','creditVerifiedAt'])if(next[key]&&!validDate(next[key])){message.textContent='증빙 확인일은 오늘 이후로 입력할 수 없습니다.';return}
 next.qualifications=[...licenseList.querySelectorAll('.license')].map(row=>Object.fromEntries([...licenseFields.map(k=>[k,row.querySelector('[data-field="'+k+'"]').value.trim()]),['source',row.dataset.source],['fetchedAt',row.dataset.fetchedAt]])).filter(q=>q.name||q.code||q.specialty||q.proof)
 if(next.qualifications.some(q=>q.verifiedAt&&!validDate(q.verifiedAt))){message.textContent='면허 확인일은 오늘 이후로 입력할 수 없습니다.';return}
 const usable=next.qualifications.filter(confirmed)
 next.licenses=usable.map(q=>q.code||q.name).filter(Boolean).join(', ')
 next.specialties=usable.map(q=>q.specialty).filter(Boolean).join(', ')
 if(officialSnapshot)next.officialSnapshot=officialSnapshot
 next.updatedAt=new Date().toISOString()
 BidState.save('profile',next).then(ok=>{if(!ok){message.textContent=BidState.mode==='server'?'서버에 저장하지 못했습니다. 로그인 상태와 서버를 확인하세요.':'저장하지 못했습니다. 브라우저 저장 설정과 공간을 확인하세요.';return};company=next;summary();message.textContent='회사 정보를 저장했습니다. 증빙이 부족하거나 만료된 면허는 확인 필요로 남습니다.'})
}
// 공개 참고값·과거 투찰은 저장값과 사업자번호를 읽은 뒤 조회한다.
BidState.init().then(s=>{fill(s);void loadPublicReferences();void loadCompanyBids()}).catch(error=>{message.textContent=error.message})
document.getElementById('lookup-company').onclick=async function(){
 const panel=document.getElementById('official-result'),number=form.elements.businessNumber.value.trim()
 if(!/^\d{3}-?\d{2}-?\d{5}$/.test(number)){panel.textContent='기본정보 입력란의 사업자번호를 확인하세요.';return}
 this.disabled=true;panel.textContent='공식 등록정보를 조회하고 있습니다…'
 try{
  const response=await fetch('/company-info?'+new URLSearchParams({bizno:number}),{cache:'no-store'})
  if(response.status===401)throw Error('비밀번호를 입력해 다시 진입하세요.')
  const payload=await response.json();if(!response.ok)throw Error(payload.error||'공식 조회 실패')
  const time=value=>new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})
  const labels={bizno:'사업자번호',corpNm:'회사명',rgnNm:'지역',adrs:'주소',dtlAdrs:'상세주소',rgstDt:'등록일',chgDt:'변경일',indstrytyCd:'업종코드',indstrytyNm:'업종명',vldPrdExprtDt:'유효기간',indstrytyStatsNm:'업종 상태'}
  const render=rows=>rows.length?rows.map(row=>'<dl class="official">'+Object.entries(row).map(([k,v])=>'<dt>'+escape(labels[k]||k)+'</dt><dd>'+escape(v)+'</dd>').join('')+'</dl>').join(''):'<p>조회 결과 없음 — 자격 없음으로 확정하지 마세요.</p>'
  officialSnapshot=payload
  document.getElementById('official-status').textContent='공식 조회 완료'+(payload.cacheHit?' · 저장본':'')
  panel.innerHTML='<button type="button" id="apply-official">조회값을 회사 입력란에 가져오기</button><p>'+escape(payload.source)+' · 조회 '+escape(time(payload.fetchedAt))+' · 유효기한 '+escape(time(payload.expiresAt))+(payload.cacheHit?' · 저장본 사용':'')+'</p><h3>기본정보</h3>'+render(payload.basic)+'<h3>등록업종</h3>'+render(payload.industries)+'<p>공식 조회값과 증빙 입력값을 대조하세요. 등록업종만으로 해당 공고의 모든 자격을 확정할 수 없습니다.</p>'
  document.getElementById('apply-official').onclick=applyOfficial
 }catch(error){document.getElementById('official-status').textContent='공식 조회 실패';panel.textContent=error.message==='Failed to fetch'?'공식 조회 서버 연결을 확인하세요.':error.message}finally{this.disabled=false}
}

function referenceMarkup(payload){
 const money=value=>Number(value).toLocaleString('ko-KR')+'원'
 const sources=new Map(payload.sources.map(source=>[source.id,source]))
 const sourceLink=id=>{const source=sources.get(id);return source?'<a href="'+escape(source.url)+'" target="_blank" rel="noopener">'+escape(source.name)+' ↗</a>':'출처 확인 필요'}
 const latest=payload.assessments[0]
 const summaries='<div class="grid"><label>'+latest.assessmentYear+'년 시공능력평가액 (참고)<input readonly aria-label="공개 참고 시공능력평가액" value="'+money(latest.capacityWon)+'"><small>원본 '+latest.capacityThousandWon.toLocaleString('ko-KR')+'천원 × 1,000 · '+sourceLink(latest.sourceId)+'</small></label><label>'+latest.performanceYear+'년 공사실적 (참고)<input readonly aria-label="공개 참고 연간 공사실적" value="'+money(latest.annualPerformanceWon)+'"><small>평가연도와 실적연도 구분 · '+sourceLink(latest.sourceId)+'</small></label></div>'
 const table='<div class="reference-scroll"><table class="reference-table"><thead><tr><th>평가연도</th><th>시공능력평가액 (원)</th><th>실적 기준연도</th><th>연간 공사실적 (원)</th><th>보유기술자</th></tr></thead><tbody>'+payload.assessments.map(row=>'<tr><td>'+escape(row.assessmentYear)+'</td><td>'+money(row.capacityWon)+'</td><td>'+escape(row.performanceYear)+'</td><td>'+money(row.annualPerformanceWon)+'</td><td>'+escape(row.technicianCount)+'명</td></tr>').join('')+'</tbody></table></div>'
 const totals=payload.aggregates.map(row=>'<p><b>'+escape(row.label)+': '+money(row.amountWon)+'</b><br><small>'+escape(row.method)+'</small></p>').join('')
 const project=payload.projects.map(row=>'<li><b>'+escape(row.title)+'</b> · '+escape(row.periodStart)+'~'+escape(row.periodEnd)+'<br>페이지 표기 총사업비·도급비 '+money(row.publishedProjectAmountWon)+' · '+sourceLink(row.sourceId)+'<br><small>'+escape(row.amountMeaning)+' '+escape(row.identityNote)+'</small></li>').join('')
 const secondary=payload.secondary.map(row=>'<li>'+sourceLink(row.sourceId)+': 시공능력 요약 '+money(row.capacityWon)+', 공사대장 누적 '+escape(row.totalProjectLedgerCount)+'건 / 최근 1년 '+escape(row.recentOneYearProjectCount)+'건<br><small>'+escape(row.note)+'</small></li>').join('')
 return '<p><span class="badge">공개자료 참고 전용 · 조사일 '+escape(payload.checkedAt)+'</span></p>'+summaries+'<p>업종: '+escape(latest.trade)+' · 주력분야: '+escape(latest.specialty)+' · 등록번호: '+escape(latest.registrationNumber)+'</p><p><small>'+escape(payload.identity.method)+'</small></p>'+table+totals+'<p>'+sourceLink('kmcca')+'<br><small>'+escape(sources.get('kmcca').lookup)+'</small></p><h3>공개 공사 수행 기록</h3><ul>'+project+'</ul><h3>민간 사이트 요약 (보조 참고)</h3><ul>'+secondary+'</ul><h3>아직 확보하지 못한 자료</h3><ul>'+payload.missing.map(item=>'<li>'+escape(item)+'</li>').join('')+'</ul><details><summary>자료 기준과 해석 주의사항</summary><ul>'+payload.notes.map(note=>'<li>'+escape(note)+'</li>').join('')+'</ul></details>'
}
async function loadPublicReferences(){
 const panel=document.getElementById('public-references'),number=form.elements.businessNumber.value.trim(),normalize=value=>String(value||'').replaceAll('-','')
 if(!/^\d{10}$/.test(normalize(number))){panel.textContent='사업자번호를 입력하면 조사된 참고자료를 확인할 수 있습니다.';return}
 try{
  const response=await fetch('/company-references?'+new URLSearchParams({bizno:number}),{cache:'no-store'})
  if(response.status===401)throw Error('비밀번호를 입력해 다시 진입하세요.')
  const payload=await response.json();if(!response.ok)throw Error(payload.error||'공개 참고자료 조회 실패')
  if(normalize(form.elements.businessNumber.value)!==payload.businessNumber)return
  panel.innerHTML=referenceMarkup(payload)
  const stored=BidState.state?.profile||{}
  if(stored.businessNumber&&normalize(stored.businessNumber)!==payload.businessNumber)return
  const next={...stored,publicReferences:payload}
  if(await BidState.save('profile',next))company=next;else message.textContent='공개 참고값은 표시했지만 저장하지 못했습니다.'
 }catch(error){panel.textContent=error.message==='Failed to fetch'?'공개 참고자료를 불러오지 못했습니다. 서버를 재시작하고 다시 확인하세요.':error.message}
}
// 과거 투찰 복기: 저장된 개찰 결과에서 우리 회사 투찰을 찾는다(서버 /company-bids, 외부 호출 없음).
function bidsMarkup(p){
 const won=v=>v===null?'-':Math.round(v).toLocaleString('ko-KR')+'원',diff=v=>v===null?'-':(v>=0?'+':'−')+Math.abs(Math.round(v)).toLocaleString('ko-KR')+'원'
 if(!p.bids.length)return '<p>개찰 결과를 받은 '+escape(p.checked)+'건 중 참가 기록이 없습니다.</p>'
 const rows=p.bids.map(b=>'<tr><td><a href="'+escape(/^https:\/\//.test(b.url)?b.url:'#')+'" target="_blank" rel="noopener">'+escape(b.title)+' ↗</a><br><small>'+escape(b.id)+' · '+escape(String(b.openedAt).slice(0,10))+'</small></td><td>'+(b.won?'<b>1위</b>':b.rank?escape(b.rank)+'위':'순위 없음')+' / '+escape(b.bidders)+'곳<br><small>'+escape(b.remark)+'</small></td><td>'+won(b.amount)+'</td><td>'+diff(b.overWinner)+'</td><td>'+diff(b.overFloor)+'</td><td>'+(b.ofBase===null?'-':escape(b.ofBase.toFixed(3))+'%')+'</td></tr>').join('')
 const median=p.overFloor.median
 return '<p>개찰 결과를 받은 '+escape(p.checked)+'건 중 <b>'+escape(p.bids.length)+'건</b> 참가, 1위 '+escape(p.wins)+'건. 기초금액 대비 투찰 중앙 '+escape(p.ofBase.median?.toFixed(3)??'-')+'%'+(median!==null?', 실제 탈락선보다 중앙 '+escape(Math.round(median).toLocaleString('ko-KR'))+'원 위':'')+'.</p>'
  +'<table><thead><tr><th>공고</th><th>순위</th><th>우리 투찰</th><th>1위보다</th><th>탈락선보다</th><th>기초금액 대비</th></tr></thead><tbody>'+rows+'</tbody></table>'
  +'<p><small>탈락선은 실제 예정가격과 수행능력 만점 가정의 하한율로 계산한 값입니다. 적격심사 점수가 만점이 아니면 실제 통과선은 더 높습니다. 투찰 금액 추천이 아닙니다.</small></p>'
}
async function loadCompanyBids(){
 const panel=document.getElementById('company-bids'),number=form.elements.businessNumber.value.trim().replaceAll('-','')
 if(!/^\d{10}$/.test(number)){panel.textContent='사업자번호를 입력하면 확인합니다.';return}
 try{
  const response=await fetch('/company-bids?'+new URLSearchParams({bizno:number}),{cache:'no-store'})
  const payload=await response.json();if(!response.ok)throw Error(payload.error||'과거 투찰 조회 실패')
  if(form.elements.businessNumber.value.trim().replaceAll('-','')===payload.businessNumber)panel.innerHTML=bidsMarkup(payload)
 }catch(error){panel.textContent=error.message==='Failed to fetch'?'과거 투찰 기록을 불러오지 못했습니다.':error.message}
}
form.elements.businessNumber.addEventListener('change',()=>{void loadPublicReferences();void loadCompanyBids()})

function applyOfficial(){
 const payload=officialSnapshot;if(!payload)return
 const basic=payload.basic[0]
 if(basic){
  form.elements.companyName.value=basic.corpNm||form.elements.companyName.value
  form.elements.businessNumber.value=payload.businessNumber
  form.elements.address.value=[basic.adrs,basic.dtlAdrs].filter(Boolean).join(' ')
  form.elements.region.value=basic.rgnNm||''
  form.elements.registryProof.value=payload.source+' / 조회 '+payload.fetchedAt
  form.elements.verifiedAt.value=today()
 }
 const existing=[...licenseList.querySelectorAll('.license')]
 for(const row of payload.industries){
  const code=String(row.indstrytyCd||'')
  if(existing.some(el=>el.querySelector('[data-field="code"]').value.trim()===code&&code))continue
  addLicense({code,name:row.indstrytyNm||'',proof:payload.source+' 등록업종 / 조회 '+payload.fetchedAt,verifiedAt:today(),validity:row.vldPrdExprtDt?'dated':'unknown',validUntil:row.vldPrdExprtDt?row.vldPrdExprtDt.slice(0,10):'',source:'g2b-api',fetchedAt:payload.fetchedAt})
 }
 for(const row of existing)if(licenseFields.every(k=>!row.querySelector('[data-field="'+k+'"]').value||k==='validity'))row.remove()
 message.textContent='회사 기본정보와 등록업종을 입력란에 가져왔습니다. 빈 업종명·주력분야·유효기간은 추정하지 않았습니다. 내용을 확인하고 회사 정보 저장을 눌러주세요.'
 form.elements.companyName.focus()
}
