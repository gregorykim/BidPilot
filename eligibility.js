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
 const bare=v=>String(v||'').replace(/\(주\)|주식회사|\s/g,'')
 if(!number&&profile.companyName&&bare(profile.companyName)!==bare(defaults.companyName))return profile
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
// Reference only: possible 예정가격 range (기초금액 × 예비가격 범위) and the matching 낙찰하한 금액 range. Never a bid recommendation.
// 행정안전부 예규 「지방자치단체 입찰시 낙찰자 결정기준」 제393호(2026.11.2 시행), 추정가격 100억 원 미만 공사:
//  A = 국민연금·건강보험·퇴직공제부금·노인장기요양·산업안전보건관리비·안전관리비·품질관리비. (입찰가격−A)/(예정가격−A)는 소수점 다섯째 자리 반올림이라
//  하한율 89.745% = 그 비율의 반올림 경계이고, 하한 = A + (예정가격−A) × 하한율 을 원 단위 올림한 금액이다.
//  100억 원 이상은 A에 표준시장단가 90%가 더해지지만 기초금액 자료에 없으므로 계산하지 않는다.
//  예정가격 100억 원 미만은 순공사원가×(예정가격/기초금액)(절상)×98%(절상) 미만 입찰도 탈락한다.
const A_PARTS=[['npnInsrprm','국민연금'],['mrfnHealthInsrprm','건강보험'],['rtrfundNon','퇴직공제부금'],['odsnLngtrmrcprInsrprm','노인장기요양보험'],['sftyMngcst','산업안전보건관리비'],['sftyChckMngcst','안전관리비']]
// 행안부 예규 393 제2장의1 별표 5·6·7(추정가격 10억 미만 지방 적격심사): 가격점수 = 배점 − 20×|90 − 투찰률|, 투찰률 90.25% 이상은 배점 − 5,
// 통과 95점. 수행능력이 d점 모자라면 통과 투찰률이 [89.75 + 0.05d, 90.25 − 0.05d]%로 좁아진다(투찰률은 소수점 넷째 자리 비율로 반올림). d ≥ 5면 통과 불가.
const LOCAL_QUALIFICATION=/적격심사제-추정가격이 (10억원 미만 4억원 이상|4억원 미만 2억원 이상|2억원 미만)인 입찰공사/
function bidFloor(notice,{deficit=0}={}){
 const num=v=>v===undefined||v===null||String(v).trim()===''?null:Number(String(v).replace(/[,+%\s]/g,'')),rate=num(notice.lowerRate)
 const out={rate:Number.isFinite(rate)&&rate>=50&&rate<=100?rate:null}
 const rows=notice.details?.amounts?.rows||[]
 if(rows.length!==1)return {...out,reason:rows.length?'기초금액 자료가 여러 건이라 계산하지 않았습니다.':'기초금액을 아직 조회하지 않았습니다.'}
 const r=rows[0],base=num(r.bssamt),lo=num(r.rsrvtnPrceRngBgnRate),hi=num(r.rsrvtnPrceRngEndRate)
 if(!(base>0))return {...out,reason:'기초금액이 아직 공개되지 않았습니다.'}
 if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo>=hi)return {...out,base,reason:'예비가격 범위가 제공되지 않았습니다.'}
 const prices=[base*(100+lo)/100,base*(100+hi)/100],net=num(r.bssAmtPurcnstcst)
 const netFloors=Number.isFinite(net)&&net>0&&prices[1]<1e10?prices.map(p=>Math.ceil(Math.ceil(net*p/base-1e-9)*98/100-1e-9)):null
 if(out.rate===null)return {...out,base,lo,hi,prices,net,netFloors,reason:'낙찰하한율이 제공되지 않았습니다.'}
 // 추정가격을 모르면 예정가격 상한(부가세 포함이라 추정가격보다 크다)이 100억 미만일 때만 계산한다.
 const estimated=Number(notice.estimatedPrice)
 if(Number.isFinite(estimated)&&notice.estimatedPrice!==null&&notice.estimatedPrice!==''?estimated>=1e10:prices[1]>=1e10)return {...out,base,lo,hi,prices,net,netFloors,reason:'추정가격 100억 원 이상 공사는 A값에 표준시장단가(90%)가 포함되는데 기초금액 자료에 없어 하한 금액을 계산하지 않았습니다.'}
 if(!['Y','N'].includes(r.bidPrceCalclAYn)||(r.bidPrceCalclAYn==='Y'&&!['Y','N'].includes(r.qltyMngcstAObjYn)))return {...out,base,lo,hi,prices,net,netFloors,reason:'A값 적용 여부가 제공되지 않아 하한 금액을 계산하지 않았습니다.'}
 const useA=r.bidPrceCalclAYn==='Y',parts=useA?[...A_PARTS,...(r.qltyMngcstAObjYn==='Y'?[['qltyMngcst','품질관리비']]:[])].map(([k,label])=>({label,value:num(r[k])})):[]
 if(parts.some(p=>!Number.isFinite(p.value)))return {...out,base,lo,hi,prices,net,netFloors,reason:'A값 항목 일부가 비어 있어 하한 금액을 계산하지 않았습니다.'}
 const a=parts.reduce((s,p)=>s+p.value,0),rateMilli=Math.round(out.rate*1000)
 // Integer-ish math so 원 단위 올림이 부동소수 오차로 1원 커지지 않게 한다.
 const at=milli=>p=>Math.ceil(Math.round((p-a)*milli)/100000+a-1e-9),standardAt=at(rateMilli)
 const qualification=LOCAL_QUALIFICATION.test(notice.awardMethod||'')&&rateMilli===89745,d=qualification?Math.max(0,Number(deficit)||0):0
 const common={...out,base,lo,hi,prices,net,netFloors,useA,a,parts,standardAt,qualification,deficit:d,smallContract:/소액수의/.test(notice.awardMethod||'')}
 if(d>=5)return {...common,reason:'수행능력이 5점 이상 모자라면 가격점수를 만점 받아도 95점이 되지 않아 적격심사를 통과할 수 없습니다.'}
 // 우리 회사 하한·상한(투찰 금액 B가 통과하는 범위). 상한은 그 금액까지 통과(포함)한다.
 // 투찰률(%)은 0.01 단위이므로 필요한 최저·최고 투찰률을 그 단위로 올림·내림한 뒤 반올림 경계(±0.005%)로 바꾼다.
 // 1e-9: 0.1점 단위 입력의 부동소수 오차로 격자 한 칸이 밀리지 않게 한다. 부족분은 반올림하지 않는다(0.83점을 0.8점으로 보면 통과로 잘못 표시).
 const shift=50*d,floorAt=d>0?at(Math.ceil((89750+shift)/10-1e-9)*10-5):standardAt,ceilAt=d>0?p=>at(Math.floor((90250-shift)/10+1e-9)*10+5)(p)-1:null
 return {...common,floors:prices.map(floorAt),floorAt,ceilAt,ceilings:ceilAt?prices.map(ceilAt):null}
}
// 예정가격 분포 모델(몬테카를로). 예정가격 = 복수예비가격 15개 중 추첨된 4개의 평균.
// 2026-12-22 개찰 결과 43건에서 확인한 구조:
//  - 범위 ±3%: 기초금액 아래 8개, 위 7개. 각 쪽 범위를 개수만큼 등분한 구간마다 1개씩, 구간 안에서는 고르게 놓인다(36/36건 일치).
//  - 그 밖의 범위(±2% 7건): 구간 규칙이 맞지 않아 범위 안 균등 분포로 근사한다.
//  - 추첨된 4개는 값 순위·번호 모두 치우침이 보이지 않아 15개 중 무작위 4개로 본다.
const N=15,PICK=4 // 예정가격 모델(아래). 브라우저와 Node가 같이 쓴다.
// 재현 가능한 의사난수(테스트·화면 값이 매번 같도록)
function rng(seed=1){let s=seed>>>0;return ()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296}}
const binned=(lo,hi)=>lo===-3&&hi===3
// 기초금액 대비 % 편차 15개
function reserves(lo,hi,random){
 if(binned(lo,hi)){
  const out=[],below=8,above=7
  for(let i=0;i<below;i++)out.push(lo+(i+random())*(-lo/below))
  for(let i=0;i<above;i++)out.push((i+random())*(hi/above))
  return out
 }
 return Array.from({length:N},()=>lo+random()*(hi-lo))
}
function drawMean(values,random){
 const pool=[...values];let sum=0
 for(let i=0;i<PICK;i++){const j=i+Math.floor(random()*(N-i));[pool[i],pool[j]]=[pool[j],pool[i]];sum+=pool[i]}
 return sum/PICK
}
// 사정률(예정가격 ÷ 기초금액 × 100) 표본을 오름차순으로 돌려준다.
function simulate({lo,hi,runs=20000,seed=1}){
 if(!(Number.isFinite(lo)&&Number.isFinite(hi)&&lo<hi))throw Error('예비가격 범위가 필요합니다.')
 const random=rng(seed),out=new Float64Array(runs)
 for(let k=0;k<runs;k++)out[k]=100+drawMean(reserves(lo,hi,random),random)
 return {structure:binned(lo,hi)?'binned':'uniform',ratios:out.sort()}
}
const quantile=(sorted,p)=>sorted[Math.min(sorted.length-1,Math.floor(p*sorted.length))]
// 실제 예비가격 15개가 주어졌을 때 가능한 1,365개 조합 평균 중 실제 예정가격의 위치(추첨 무작위성 점검용).
// 회사 입력값으로 수행능력 부족분을 대략 추정한다(별표 6·7, 실적제한 아닌 입찰만). 접근성·특별신인도·결격 감점은 반영하지 않는다.
// 시공경험은 회사가 입력한 최근 3년 실적 합계를 해당 업종 실적으로 보고 실적인정기간 4년 이상 등급 기준을 쓴다. 참고 추정이며 적격심사 점수 확정이 아니다.
function qualificationEstimate(notice,profile={},today=new Date().toISOString().slice(0,10)){
 const m=String(notice.awardMethod||''),bracket=/4억원 미만 2억원 이상/.test(m)?6:/추정가격이 2억원 미만/.test(m)?7:null
 if(!LOCAL_QUALIFICATION.test(m)||!bracket)return {deficit:null,reason:'행안부 적격심사 추정가격 4억 원 미만 공고만 추정합니다.'}
 if(!/실적제한 아님/.test(m))return {deficit:null,reason:'실적제한 입찰은 평가기준규모 대비 10년 실적으로 평가해 추정하지 않습니다.'}
 const general=/종합공사/.test(m),missing=[],parts=[],estimate=Number(notice.estimatedPrice),perf=Number(profile.performance3Years)
 let experience=null
 if(bracket===7&&estimate<8e7)experience=0
 else if(String(profile.performance3Years??'')!==''&&perf>=0&&estimate>0){
  const ratio=perf/estimate,grade=[.6,.5,.4,.3].findIndex(t=>ratio>=t),points=(general?[4.8,3.8,2.8,1.8,0.8]:[5,4,3,2,1])[grade<0?4:grade]
  const full=general?4.8:5,scale=bracket===7?4/full:1
  experience=(full-points)*scale
  parts.push('시공경험 −'+Math.round(experience*100)/100+'점 (최근 3년 실적이 추정가격의 '+Math.round(ratio*100)+'%)')
 }else missing.push('최근 3년 실적 합계')
 const rating=String(profile.creditRating||'').toUpperCase().replace(/[°O0]$/,'').trim(),valid=!profile.creditValidUntil||profile.creditValidUntil>=today
 let management=null
 if(rating&&valid){
  // 회사채·기업신용평가 등급 기준(별표 6 신용평가 평점 × 5/10). 기업어음 B+·B°는 다른 행이라 쓰지 않는다.
  const score=/^(AAA|AA[+-]?|A[+-]?|BBB[+-]?|BB\+?|A1|A2[+-]?|A3[+-]?)$/.test(rating)?5:rating==='BB-'?4.9:/^B[+-]?$/.test(rating)?4.8:/^(CCC|CC|C|D)/.test(rating)?3:null
  if(score===null)missing.push('신용등급 형식('+rating+')');else{management=Math.round((5-score)*100)/100;parts.push('경영상태 −'+management+'점 (신용등급 '+rating+')')}
 }else missing.push(rating?'유효한 신용등급(유효기간 지남)':'신용등급')
 if(missing.length)return {deficit:null,parts,reason:'회사 정보에 '+missing.join(', ')+'이(가) 없어 추정하지 않았습니다.'}
 return {deficit:Math.round((experience+management)*1e6)/1e6,parts,note:'접근성·특별신인도·결격 감점은 반영하지 않았습니다'+(bracket===7||general?' (접근성 점수를 받는다고 가정)':'')+'.'}
}
function drawPercentile(prices,planned){
 let below=0,equal=0,total=0
 for(let a=0;a<N;a++)for(let b=a+1;b<N;b++)for(let c=b+1;c<N;c++)for(let d=c+1;d<N;d++){const m=Math.floor((prices[a]+prices[b]+prices[c]+prices[d])/4);total++;if(m<planned)below++;else if(m===planned)equal++}
 return (below+equal/2)/total
}
// 이 금액으로 썼을 때 하한 이상일 확률: 하한 금액은 예정가격이 오를수록 오르므로, 시뮬레이션 예정가격마다 하한을 계산해 센다.
function passProbability(floor,amount,sim){
 if(!floor?.floorAt)return null
 let pass=0;for(const r of sim.ratios){const P=Math.floor(floor.base*r/100);if(floor.floorAt(P)<=amount&&(!floor.ceilAt||amount<=floor.ceilAt(P)))pass++}
 return pass/sim.ratios.length
}
function planSummary(floor,{runs=20000}={}){
 if(!floor?.base||!Number.isFinite(floor.lo))return null
 const sim=simulate({lo:floor.lo,hi:floor.hi,runs}),ps=[.1,.5,.9]
 const prices=ps.map(p=>Math.floor(floor.base*quantile(sim.ratios,p)/100))
 return {structure:sim.structure,runs,ratio:ps.map(p=>quantile(sim.ratios,p)),prices,floors:floor.floorAt?prices.map(floor.floorAt):null}
}
// 경쟁 업체 투찰 모델: 업체들은 예정가격을 모르므로 "예정가격 = 기초금액일 때의 하한 금액(f0)" 대비 비율 x로 쓴다고 본다.
// x의 분포(분위수 표)는 저장된 개찰 결과에서 만든다(award-stats). 업체끼리, 그리고 추첨과 서로 독립이라고 가정한다.
function cdfFrom(quantiles){
 const m=quantiles.length-1
 return x=>{
  if(x<=quantiles[0])return 0;if(x>=quantiles[m])return 1
  let lo=0,hi=m;while(hi-lo>1){const mid=(lo+hi)>>1;if(quantiles[mid]<=x)lo=mid;else hi=mid}
  const span=quantiles[hi]-quantiles[lo];return (lo+(span>0?(x-quantiles[lo])/span:0))/m
 }
}
// 모의 예정가격마다 하한(F)과 예정가격(P)을 미리 계산해 둔다.
function scenarios(floor,{runs=2000,seed=1}={}){
 const sim=simulate({lo:floor.lo,hi:floor.hi,runs,seed})
 // F: 경쟁 업체가 통과하는 하한(만점 가정), own·C: 우리 회사가 통과하는 하한·상한(수행능력 부족분 반영).
 const std=floor.standardAt||floor.floorAt
 return Array.from(sim.ratios,r=>{const P=Math.floor(floor.base*r/100),F=std(P);return {P,F,own:floor.floorAt(P),C:floor.ceilAt?Math.min(P,floor.ceilAt(P)):P}})
}
// 금액 B로 썼을 때 낙찰(가격 1순위) 확률: B가 하한 이상·예정가격 이하이고, 경쟁 N곳 중 [하한, B) 사이에 쓴 곳이 없을 확률.
// 우리 회사 수행능력 부족분은 own·C로 반영한다. 경쟁 업체는 만점이라고 본다. 동일 금액 추첨은 반영하지 않는다.
function winProbability(B,{cases,cdf,f0,bidders}){
 let sum=0
 for(const c of cases){if(B<(c.own??c.F)||B>(c.C??c.P))continue;const q=Math.max(0,cdf(Math.min(B,c.P)/f0)-cdf(c.F/f0));sum+=Math.pow(1-q,bidders)}
 return sum/cases.length
}
function winCurve(floor,{quantiles,bidders,runs=8000,points=121,seed=1}){
 if(!floor?.floorAt||!quantiles?.length||!(bidders>=0))return null
 const cases=scenarios(floor,{runs,seed}),cdf=cdfFrom(quantiles),f0=(floor.standardAt||floor.floorAt)(floor.base),F=cases.map(c=>c.own).sort((a,b)=>a-b)
 // 범위는 하한이 나올 수 있는 구간까지만 본다. 그보다 위는 2026-12-22 검증에서 예측 낙찰 31회 대 실제 0회로 모델이 맞지 않았다.
 const lo=F[0],hi=quantile(F,0.999),step=(hi-lo)/(points-1),ctx={cases,cdf,f0,bidders}
 const curve=Array.from({length:points},(_,i)=>{const amount=Math.round(lo+i*step);let pass=0;for(const c of cases)if(amount>=c.own&&amount<=c.C)pass++;return {amount,pass:pass/cases.length,win:winProbability(amount,ctx)}})
 // 모의 추첨 잡음을 줄이려 낙찰 확률을 이웃 5점 이동평균으로 다듬고, 최고점도 다듬은 곡선에서 고른다.
 const smooth=curve.map((p,i)=>{const near=curve.slice(Math.max(0,i-2),i+3);return {...p,win:near.reduce((s,q)=>s+q.win,0)/near.length}})
 const best=smooth.reduce((a,b)=>b.win>a.win?b:a)
 return {curve:smooth,best,bidders,runs,f0}
}
// 검증용: 낙찰금액(유효 투찰 최저가) W가 w 이하일 확률.
function winningAmountCdf(w,{cases,cdf,f0,bidders}){
 let sum=0
 for(const c of cases){if(w<c.F)continue;const q=Math.max(0,cdf(Math.min(w,c.P)/f0)-cdf(c.F/f0));sum+=1-Math.pow(1-q,bidders)}
 return sum/cases.length
}
const planPrice={simulate,reserves,quantile,drawPercentile,passProbability,summary:planSummary,rng,cdfFrom,scenarios,winProbability,winCurve,winningAmountCdf}
const api={planPrice,bidFloor,qualificationEstimate,assess,candidate,priority,comparePriority,isClosed,preparation,recommendationProfile}
if(typeof module!=='undefined'&&module.exports)module.exports=api
else root.BidEligibility=api
})(typeof globalThis!=='undefined'?globalThis:this)
