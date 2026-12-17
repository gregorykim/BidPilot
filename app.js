'use strict'
const $=id=>document.getElementById(id)
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const safeURL=value=>{try{const u=new URL(value);return u.protocol==='https:'?u.href:'#'}catch{return '#'}}
const load=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
const savedValue=load('jhBids',[]),saved=new Set(Array.isArray(savedValue)?savedValue:[]),opened=new Set()
let profile=load('bpProfile',{}),reviews=load('bpReviews',{}),tab='전체',data=[],changes=[]
if(!profile||typeof profile!=='object'||Array.isArray(profile))profile={}
if(!reviews||typeof reviews!=='object'||Array.isArray(reviews))reviews={}
const states=['미검토','검토','보류','제외']
const message=value=>$('feedback').textContent=value
function persist(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true}catch{message('저장하지 못했습니다. 브라우저 저장 공간과 설정을 확인하세요.');return false}}
const date=value=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):'확인 필요'
function checks(notice){
  const result=[]
  for(const [field,label,company] of [['region','지역',profile.region],['license','면허·주력분야',profile.licenses]]){
    const requirement=notice[field]
    if(!requirement){result.push(label+': 확인 필요 — 공고 원문의 조건을 확인하세요.');continue}
    if(!company||!profile.verifiedAt){result.push(label+': 확인 필요 — 회사 증빙과 확인일을 입력하세요.');continue}
    // Only exact, explicitly structured requirements can be compared. Never infer eligibility from titles.
    const matches=String(company).split(',').map(v=>v.trim()).includes(requirement)
    result.push(label+': '+(matches?'충족 (입력값 일치)':'미충족 (입력값 불일치)')+' — 요구: '+requirement+' / 증빙 확인일: '+profile.verifiedAt)
  }
  result.push('실적·경영상태·공동수급·추가 조건: 확인 필요 — 참가 가능 여부는 담당자가 원문으로 판단하세요.')
  return result
}
function render(){
  const tabs=['전체','기계설비','소방','기타','관심']
  $('tabs').innerHTML=tabs.map(t=>`<button data-tab="${t}" aria-pressed="${tab===t}" class="${tab===t?'active':''}">${t}${t==='관심'?' '+saved.size:''}</button>`).join('')
  const q=$('query').value.trim().toLowerCase(),s=$('sort').selectedIndex,state=$('reviewFilter').value
  const rows=data.filter(n=>(tab==='전체'||(tab==='관심'?saved.has(n.id):tab===n.type))&&(!state||(reviews[n.id]?.status||'미검토')===state)&&[n.id,n.title,n.org,n.type].join(' ').toLowerCase().includes(q))
  rows.sort((a,b)=>s?(a.price??-1)-(b.price??-1):((Date.parse(a.deadline)||Infinity)-(Date.parse(b.deadline)||Infinity)))
  if(s===1)rows.reverse()
  $('count').textContent='검토 후보 '+rows.length+'건'
  $('list').innerHTML=rows.map(n=>{
    const review=reviews[n.id]||{},open=opened.has(n.id),fav=saved.has(n.id)
    const deadline=Date.parse(n.deadline),left=Math.floor((deadline+9*3600000)/86400000)-Math.floor((Date.now()+9*3600000)/86400000)
    const due=!Number.isFinite(deadline)?'마감 확인 필요':Date.now()>=deadline?'마감':left?'D-'+left:'오늘 마감'
    const changed=changes.some(c=>c.id===n.id&&(!review.updatedAt||c.detectedAt>review.updatedAt))
    const original='https://www.g2b.go.kr/link/PNPE027_01/single/?'+new URLSearchParams({bidPbancNo:n.number,bidPbancOrd:n.order})
    return `<article class="row" data-id="${escape(n.id)}"><button class="star ${fav?'on':''}" data-action="star" aria-label="${escape(n.org)} 관심 공고" aria-pressed="${fav}">${fav?'★':'☆'}</button><div class="name"><em class="${n.type==='소방'?'fire':''}">${escape(n.type)}</em><small>${escape(n.org)}</small><strong>${escape(n.title)}</strong><small>${escape(n.id)} · ${escape(review.status||'미검토')}</small>${changed?'<span class="badge">변경 감지 · 재검토 필요</span>':''}</div><div><small>기초금액</small><strong>${Number.isFinite(n.price)?n.price.toLocaleString('ko-KR')+'원':'확인 필요'}</strong></div><div><small class="due">${due}</small><strong>${date(n.deadline)}</strong></div><button class="more" data-action="detail" aria-expanded="${open}">${open?'닫기':'상세'}</button>${open?`<div class="detail"><p>선별 근거: ${escape(n.type==='기타'?'공사 목록 수집본 — 공종 확인 필요':n.type+' 관련 공고명 또는 샘플 분류')}. 서울 지역 참가 가능 여부는 별도 확인이 필요합니다.</p><ul class="checks">${checks(n).map(c=>'<li>'+escape(c)+'</li>').join('')}</ul><p>${escape(n.note)}</p><p>참가자격 등록 마감: ${date(n.registrationDeadline)} / 투찰 마감: ${date(n.deadline)}</p><a href="${escape(safeURL(n.url))}" target="_blank" rel="noopener">공고 출처 ↗</a><a href="${escape(original)}" target="_blank" rel="noopener">나라장터 원문 ↗</a><form class="review"><label>검토 상태 <select name="status">${states.map(s=>`<option${s===(review.status||'미검토')?' selected':''}>${s}</option>`).join('')}</select></label><textarea name="reason" maxlength="2000" aria-label="검토 사유" placeholder="판단 근거와 추가 확인 사항 (보류·제외 시 필수)">${escape(review.reason||'')}</textarea><button>검토 저장</button></form><small>${review.updatedAt?'저장: '+date(review.updatedAt):'아직 검토 기록이 없습니다.'} · 이 브라우저에만 저장</small></div>`:''}</article>`
  }).join('')||'<div id="empty">조건에 맞는 공고가 없습니다.</div>'
}
$('tabs').onclick=e=>{if(e.target.dataset.tab){tab=e.target.dataset.tab;render()}}
$('list').onclick=e=>{
  const button=e.target.closest('button[data-action]');if(!button)return
  const id=button.closest('[data-id]').dataset.id
  if(button.dataset.action==='star'){
    const next=new Set(saved);next.has(id)?next.delete(id):next.add(id)
    if(!persist('jhBids',[...next]))return
    saved.clear();for(const value of next)saved.add(value)
  }else opened.has(id)?opened.delete(id):opened.add(id)
  render()
}
$('list').onsubmit=e=>{
  e.preventDefault();const form=e.target,fields=new FormData(form),status=fields.get('status'),reason=fields.get('reason').trim()
  if(['보류','제외'].includes(status)&&!reason){message('보류·제외 사유를 입력하세요.');form.elements.reason.focus();return}
  const id=form.closest('[data-id]').dataset.id,next={...reviews,[id]:{status,reason,updatedAt:new Date().toISOString()}}
  if(persist('bpReviews',next)){reviews=next;message('검토 결과를 저장했습니다.');render()}
}
for(const field of ['region','licenses','verifiedAt'])$('profile').elements[field].value=profile[field]||''
$('profile').onsubmit=e=>{
  e.preventDefault();const fields=new FormData(e.target),next=Object.fromEntries(['region','licenses','verifiedAt'].map(k=>[k,fields.get(k).trim()]))
  if(persist('bpProfile',next)){profile=next;message('회사 조건을 저장했습니다.');render()}
}
$('query').oninput=$('sort').onchange=$('reviewFilter').onchange=render
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
// Do not rerender periodically while the user is editing a review.
setInterval(()=>{if(opened.size===0)render()},60000)
fetch('/notices',{cache:'no-store'}).then(async response=>{
  if(!response.ok)throw Error(response.status===401?'로그인이 만료되었습니다. 다시 로그인하세요.':'공고를 불러오지 못했습니다.')
  return response.json()
}).then(result=>{
  data=result.notices;changes=result.changes||[]
  $('source').textContent=(result.source==='sample'?'샘플 수집본 · 자동 갱신 없음':'공공데이터 수집본 · 최근 6일 중첩 조회 · 누적 공고')+' · '+date(result.collectedAt)+' (한국시간)'
  render()
}).catch(error=>{message(error.message);$('source').textContent='공고 조회 실패'})
