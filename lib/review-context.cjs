const {defaults}=require('./recommendation-defaults.cjs'),reference=require('../data/company-references.json')
const {candidate,preparation,recommendationProfile}=require('../eligibility.js')
function reviewContext(notice,freshness){
 const company=recommendationProfile({},defaults),match=candidate(notice,company),prep=preparation(notice,company)
 const latest=[...reference.assessments].sort((a,b)=>b.assessmentYear-a.assessmentYear)[0]
 const evidence=[]
 const kst=value=>{const t=Date.parse(value);return Number.isFinite(t)?new Date(t+9*3600000).toISOString().slice(0,16).replace('T',' ')+' (한국시간)':value}
 const add=(label,value,source)=>{if(value!==undefined&&value!==null&&value!=='')evidence.push({label,value,source})}
 add('회사 공개 주력 공종',defaults.preferredTrades,'공개 회사 참고자료')
 for(const industry of defaults.registeredIndustries||[])add('회사 공개 등록업종 이력',industry.name+'/'+industry.code,defaults.industryCheckedAt+' '+defaults.industrySource)
 add('회사 소재 시·도',defaults.region,'공개 회사 참고자료')
 add('공개 시공능력 참고액(원)',defaults.recommendationMaxEstimatedPrice,defaults.scaleYear+'년 '+defaults.scaleSource+' · 법정 입찰 한도 아님')
 add('연간 공사실적 참고액(원)',latest.annualPerformanceWon,latest.performanceYear+'년 공개 실적 · 이 공고의 인정 실적 아님')
 for(const [label,key] of [['공고명','title'],['현장 지역','siteRegion'],['기초금액(원)','price'],['추정가격(원)','estimatedPrice'],['투찰 마감','deadline'],['참가자격 등록 마감','registrationDeadline'],['공고 종류','noticeKind']])add(label,['deadline','registrationDeadline'].includes(key)?kst(notice[key]):notice[key],'저장 공고')
 const amount=Number.isFinite(notice.price)?notice.price:notice.estimatedPrice
 if(Number.isFinite(amount))add('공사 규모와 회사 공개 시공능력 참고액 비교',(Number.isFinite(notice.price)?'기초금액':'추정가격')+' '+amount.toLocaleString('ko-KR')+'원은 공개 시공능력 참고액 '+defaults.recommendationMaxEstimatedPrice.toLocaleString('ko-KR')+'원의 약 '+(amount/defaults.recommendationMaxEstimatedPrice*100).toFixed(1)+'%','산술 비교 참고 · 법정 한도나 수익성 판단 아님')
 add('주공종',notice.context?.mainTrade,'저장 공고')
 add('견적 준비 여유',prep.reason,'기본 준비기간 3일 기준 계산 · 개별 견적 완료 여부는 알 수 없음')
 add('목록 기준 회사 적합성',match.include?'목록 후보 조건에 부합':match.reasons.join(' · '),'지역·공종·규모 규칙 기반 비교 · 참가 자격 판정 아님')
 for(const [kind,label,fields] of [['licenses','면허 제한',['lmtGrpNo','lcnsLmtNm','permsnIndstrytyList','indstrytyMfrcFldList']],['regions','참가 가능 지역',['prtcptPsblRgnNm']],['specialties','주력분야 제한',['indstrytyNm','indstrytyMfrcFldNm']]]){
  const entry=notice.details?.[kind]
  if(!entry)add(label,'미조회','상세 정보 부족')
  else if(!entry.rows.length)add(label,'조회 결과 없음 · 제한 없음으로 해석 불가','저장 상세 API')
  else for(const row of entry.rows.slice(0,10))add(label,fields.map(k=>row[k]).filter(Boolean).join(' / ')||'상세 코드 대조 필요','저장 상세 API')
 }
 for(const row of notice.info||[])if(['계약 방법','낙찰자 결정 방법','적용 심사기준','공동수급 방식','지역제한 판단 기준'].includes(row.label))add(row.label,row.value,'저장 공고 기본정보')
 for(const warning of freshness.warnings)add('자료 시점',warning,'저장 자료 확인기간')
 add('자료 범위','현재 회사 면허 증빙·신용등급·공고별 인정 실적·첨부 공고문 본문은 이 분석에 제공되지 않음','분석 입력 범위')
 const knowledge=require('./knowledge.cjs').retrieve(notice)
 for(const passage of knowledge.passages)add('참고문헌: '+passage.document.title+' / '+passage.section,passage.text,passage.applicability)
 const firstReference=evidence.length-knowledge.passages.length
 knowledge.passages.forEach((passage,i)=>{evidence[firstReference+i].reference={id:passage.id,title:passage.document.title,url:passage.document.url,section:passage.section,version:passage.document.version,effectiveFrom:passage.document.effectiveFrom,verifiedAt:passage.document.verifiedAt,kind:passage.document.kind,applicability:passage.applicability}})
 return {knowledge:{version:knowledge.version,method:knowledge.method,family:knowledge.family,publishedAt:knowledge.publishedAt,warnings:knowledge.warnings},company:{name:defaults.companyName,region:defaults.region,trades:defaults.preferredTrades,scaleYear:defaults.scaleYear,scaleSource:defaults.scaleSource,policy:defaults.policy},candidate:match.include,preparation:{status:prep.tier===0?'기본 준비기간 확보':prep.tier===1?'기본 준비기간 부족':'마감 또는 준비 여유 미확인',reason:prep.reason},evidence:evidence.map((row,index)=>({index,...row}))}
}
module.exports={reviewContext}
