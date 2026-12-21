;(function(root){
const tokens=value=>String(value||'').split(',').map(s=>s.trim()).filter(Boolean)
const region=value=>String(value||'').trim().replace(/^서울(?=\s|$)/,'서울특별시').replace(/\s+/g,' ')
const codes=value=>String(value||'').match(/\d{4,}/g)||[]
function assess(notice,profile={},now=Date.now()){
 const evidence=[],matches=[]
 const today=new Date(now+9*3600000).toISOString().slice(0,10)
 const qualified=Array.isArray(profile.qualifications)?profile.qualifications.filter(q=>q.proof&&q.verifiedAt&&q.verifiedAt<=today&&(q.validity==='none'||q.validity==='dated'&&q.validUntil>=today)):[]
 const verified=profile.verifiedAt&&Number.isFinite(Date.parse(profile.verifiedAt))&&Date.parse(profile.verifiedAt)<=now
 const fresh=kind=>notice.details?.[kind]&&Date.parse(notice.details[kind].expiresAt)>now
 const companies=profile.version>=2?qualified.flatMap(q=>[q.name,q.code]).filter(Boolean):tokens(profile.licenses)
 if(!verified)evidence.push('회사 증빙 확인일이 없거나 유효하지 않습니다. 조건 판정은 확인 필요입니다.')
 if(fresh('regions')&&verified&&profile.region&&(!(profile.version>=2)||profile.registryProof)){
  const rows=notice.details.regions.rows,home=region(profile.region)
  const values=rows.map(row=>row.prtcptPsblRgnNm).filter(Boolean)
  const match=values.some(v=>{const r=region(v);return r==='전국'||home===r||home.startsWith(r+' ')})
  evidence.push('참가 가능 지역: '+(values.join(' 또는 ')||'조회 결과 없음')+' / 회사 소재지: '+home)
  if(match){matches.push('지역');evidence.push('지역 입력값 일치 — 소재지 기준일·본점/지점 조건은 원문 확인 필요')}
  else evidence.push('지역 일치 확인 안 됨 — 상세 소재지와 원문 기준 확인 필요')
 }else evidence.push('지역: 확인 필요 — 최신 상세 조회와 회사 소재지 증빙이 필요합니다.')
 if(fresh('licenses')&&(profile.version>=2?qualified.length>0:verified)&&companies.length){
  const groups=new Map()
  for(const row of notice.details.licenses.rows){const group=String(row.lmtGrpNo||'미지정');if(!groups.has(group))groups.set(group,[]);groups.get(group).push(row)}
  for(const [group,rows] of groups){
   const choices=rows.map(row=>[row.lcnsLmtNm,row.permsnIndstrytyList].filter(Boolean).join(' / 허용업종: '))
   const matched=rows.some(row=>companies.some(company=>{
    const required=[row.lcnsLmtNm,row.permsnIndstrytyList].filter(Boolean).join(' ')
    const ownCodes=codes(company)
    return ownCodes.length?ownCodes.some(c=>codes(required).includes(c)):required.split(/[\[\],]/).some(v=>v.split('/')[0].trim()===company)
   }))
   evidence.push('면허 그룹 '+group+': '+choices.join('; ')+' — '+(matched?'입력 면허 일치':'입력 면허 일치 확인 안 됨'))
   if(matched)matches.push('면허 그룹 '+group)
  }
  evidence.push('그룹 간 필수·대안 관계, 허용업종의 주력분야 조건은 원문 확인 필요')
 }else evidence.push('면허: 확인 필요 — 최신 상세 조회와 회사 면허 증빙이 필요합니다.')
 const specialty=notice.details?.specialties
 if(fresh('specialties')&&specialty.rows.length){
  evidence.push('평가대상 주력분야 '+specialty.rows.length+'건 조회됨. 회사 입력: '+(profile.version>=2?qualified.map(q=>q.specialty).filter(Boolean).join(', ')||'미입력':profile.specialties||'미입력')+' — 업종·주력분야 코드와 평가기준은 담당자 대조 필요')
 }else evidence.push('주력분야: 확인 필요 — 조회 결과 없음·미조회·만료는 제한 없음을 뜻하지 않습니다.')
 const cancelled=/취소/.test(notice.noticeKind||'')
 if(cancelled)evidence.unshift('취소 공고 — 원문 확인 후 검토를 중단하세요.')
 return {matches,evidence,score:cancelled?-1:matches.length,label:cancelled?'취소 확인 필요':matches.length?'조건 일부 일치 · 추가 확인 필요':'확인 필요',cancelled}
}
function isClosed(notice,now=Date.now()){const deadline=Date.parse(notice.deadline);return Number.isFinite(deadline)&&deadline<=now}
function preparation(notice,profile={},now=Date.now()){
 const value=profile.preparationDays
 const parsed=value===undefined||value===null||value===''?3:Number(value)
 const days=Number.isFinite(parsed)&&parsed>=0&&parsed<=60?parsed:3
 const remaining=Date.parse(notice.deadline)-now
 if(!Number.isFinite(remaining))return {days,tier:2,reason:'견적 준비 여유 미확인 · 투찰 마감 일시 없음'}
 if(remaining<=0)return {days,tier:3,reason:'투찰 마감 경과'}
 const hours=Math.floor(remaining/3600000),left=Math.floor(hours/24)+'일 '+hours%24+'시간'
 const enough=remaining>=days*86400000
 return {days,tier:enough?0:1,reason:(enough?'견적 준비 여유 있음':'견적 준비 기간 부족 · 후순위')+' · '+left+' 남음 / 준비 기준 '+days+'일 (달력일)'}
}
function recommendationProfile(profile={},defaults){
 if(!defaults)return profile
 const number=String(profile.businessNumber||'').replaceAll('-','')
 if(number&&number!==defaults.businessNumber)return profile
 if(!number&&profile.companyName&&!String(profile.companyName).includes('진현이엔지'))return profile
 const ownTrades=Boolean(tokens(profile.preferredTrades).length||tokens(profile.licenses).length||(profile.qualifications||[]).some(q=>q.code||q.name))
 return {...profile,region:profile.region||defaults.region,preferredTrades:ownTrades?profile.preferredTrades:defaults.preferredTrades,recommendationMaxEstimatedPrice:profile.recommendationMaxEstimatedPrice??defaults.recommendationMaxEstimatedPrice,scaleYear:defaults.scaleYear,scaleSource:defaults.scaleSource}
}
function candidate(notice,profile={},now=Date.now()){
 const reasons=[],pending=[]
 const expired=notice.deadline&&Date.parse(notice.deadline)<=now
 if(expired||notice.supersededBy||/취소/.test(notice.noticeKind||''))return {include:false,reasons:['마감·이전 차수·취소 제외'],pending}
 const today=new Date(now+9*3600000).toISOString().slice(0,10)
 const qualifications=(Array.isArray(profile.qualifications)?profile.qualifications:[]).filter(q=>!(q.validity==='dated'&&q.validUntil&&q.validUntil<today))
 const companyTerms=[...qualifications.flatMap(q=>[q.code,q.name,q.specialty]),...tokens(profile.licenses)].filter(Boolean)
 const trades=tokens(profile.preferredTrades)
 if(!trades.length){
  if(companyTerms.some(s=>/6202|기계|설비|가스/.test(s)))trades.push('기계설비')
  if(companyTerms.some(s=>/0040|소방/.test(s)))trades.push('소방')
 }
 const configured=Boolean(trades.length||companyTerms.length)
 if(!configured)return {include:false,configured:false,reasons:['회사 정보에 보유 업종 또는 선호 공종을 입력하세요.'],pending}
 const main=String(notice.context?.mainTrade||''),title=String(notice.title||'')
 const tradeMatches=(text,term)=>term==='기계설비'?/기계설비|기계[)ㆍ· ,]|환기|냉난방|공조|급배수|가스/.test(text):text.includes(term)
 const mainMatch=trades.some(t=>tradeMatches(main,t))||companyTerms.some(term=>codes(term).some(code=>codes(main).includes(code)))
 const titleMatch=trades.some(t=>tradeMatches(title,t))
 const otherMain=/전기공사업|정보통신공사업|토목공사업|조경공사업/.test(main)
 const ownScope=/기계설비|기계공사|소방|건축[,·ㆍ ]기계/.test(title)
 const otherTitle=/전기공사|정보통신공사|통신공사|\(전기\)|\(통신\)/.test(title)
 if(!mainMatch&&(otherMain||otherTitle&&!ownScope))return {include:false,configured,reasons:['실제 주공종 또는 공사 범위가 회사 전문 공종과 다름'],pending}
 if(!mainMatch&&!titleMatch)return {include:false,configured,reasons:['공고명·주공종에 회사 공종 일치 근거 없음'],pending}
 reasons.push(mainMatch?'목록 주공종과 회사 공종 일치':'목록 공고명과 회사 공종 일치')
 const preferences=tokens(profile.preferredRegions),home=profile.region||profile.officialSnapshot?.basic?.[0]?.rgnNm||''
 const targets=preferences.length?preferences:home?[region(home).split(' ')[0]]:[]
 const regionMatch=(target,site)=>{const t=region(target),r=region(site);return r==='전국'||t===r||t.startsWith(r+' ')||r.startsWith(t+' ')}
 const siteMatch=targets.some(t=>regionMatch(t,notice.siteRegion))
 if(targets.length&&notice.siteRegion&&!siteMatch)return {include:false,configured,reasons:['목록 현장이 회사 선호 지역 또는 소재 지역 밖'],pending}
 if(siteMatch)reasons.push('목록 현장이 '+(preferences.length?'선호 지역':'회사 소재 지역')+'과 일치')
 else pending.push('현장 지역 또는 회사 지역 미확인')
 pending.push('참가 가능 지역·면허·주력분야는 별도 확인 필요')
 const min=Number(profile.preferredMinAmount||0),max=Number(profile.preferredMaxAmount||0)
 const estimate=notice.estimatedPrice
 const ceiling=max||Number(profile.recommendationMaxEstimatedPrice||0)
 if(Number.isFinite(estimate)&&ceiling>0&&estimate>ceiling)return {include:false,configured,reasons:['추정가격이 '+(max?'직원 설정 검토 상한':'공개 회사 규모 참고 상한')+' 초과'],pending}
 if(ceiling>0)reasons.push('검토 규모 상한 '+ceiling.toLocaleString('ko-KR')+'원'+(max?' (직원 설정)':' ('+(profile.scaleYear||'')+'년 공개 규모 참고 · 자격 한도 아님)'))
 const amountMatch=Number.isFinite(estimate)&&Boolean(min||max)&&(!min||estimate>=min)&&(!max||estimate<=max)
 if(amountMatch)reasons.push('목록 추정가격이 선호 금액 범위 안 (기초금액 아님)')
 else if(min||max)pending.push('선호 금액은 기초금액 확인 후 대조 · 추정가격만으로 제외하지 않음')
 const registration=Date.parse(notice.registrationDeadline)
 if(Number.isFinite(registration)&&registration<=now)pending.push('참가자격 등록 마감 경과 · 기존 등록 여부 확인')
 if(!Number.isFinite(Date.parse(notice.deadline)))pending.push('투찰 마감 미확인')
 const prep=preparation(notice,profile,now)
 reasons.push(prep.reason)
 return {include:true,configured,reasons,pending,rank:[prep.tier,siteMatch?0:1,mainMatch?0:1,amountMatch?0:1,Number.isFinite(registration)&&registration<=now?1:0,Date.parse(notice.deadline)||Infinity]}
}
function priority(notice,profile={},now=Date.now()){
 const a=assess(notice,profile,now),c=candidate(notice,profile,now)
 const bid=Date.parse(notice.deadline),registration=Date.parse(notice.registrationDeadline),prep=preparation(notice,profile,now)
 const blocked=a.cancelled||Boolean(notice.supersededBy)||Number.isFinite(bid)&&bid<=now||Number.isFinite(registration)&&registration<=now
 const pending=[...c.pending]
 for(const kind of ['regions','licenses','specialties']){
  const e=notice.details?.[kind]
  if(!e||!(Date.parse(e.expiresAt)>now)||!e.rows?.length)pending.push(({regions:'참가 지역',licenses:'면허 조건',specialties:'주력분야'})[kind]+' 미조회·만료·결과 없음')
 }
 if(!Number.isFinite(bid))pending.push('투찰 마감 미확인')
 if(!Number.isFinite(registration))pending.push('등록 마감 미확인')
 const unknown=[...new Set(pending)]
 const next=Math.min(Number.isFinite(bid)&&bid>now?bid:Infinity,Number.isFinite(registration)&&registration>now?registration:Infinity)
 const preferences=c.reasons.filter(r=>/선호|기초금액/.test(r)).length
 return {key:[blocked?1:0,c.include?0:1,prep.tier,-a.matches.length,unknown.length,next,-preferences],reasons:[blocked?'마감·등록기한 경과·취소·이전 차수: 후순위':c.include?'회사 입력 기준 후보':'회사 후보 조건 밖 또는 회사 설정 필요', prep.reason, '증빙 기반 조건 일치 '+a.matches.length+'개'+(a.matches.length?' ('+a.matches.join(', ')+')':''),'추가 확인 '+unknown.length+'개'+(unknown.length?': '+unknown.join(' · '):''),Number.isFinite(next)?'가장 가까운 등록·투찰 기한: '+new Date(next).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'다가오는 등록·투찰 기한 미확인',...c.reasons]}
}
function comparePriority(a,b){
 for(let i=0;i<a.key.length;i++){if(a.key[i]<b.key[i])return -1;if(a.key[i]>b.key[i])return 1}
 return 0
}
const api={assess,candidate,priority,comparePriority,isClosed,preparation,recommendationProfile}
if(typeof module!=='undefined'&&module.exports)module.exports=api
else root.BidEligibility=api
})(typeof globalThis!=='undefined'?globalThis:this)
