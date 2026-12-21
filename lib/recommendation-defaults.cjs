const reference=require('../data/company-references.json')
const latest=[...reference.assessments].sort((a,b)=>b.assessmentYear-a.assessmentYear)[0]
const defaults={businessNumber:reference.businessNumber,companyName:reference.companyName,region:'서울특별시',registeredIndustries:[{code:'6202',name:'기계설비ㆍ가스공사업'},{code:'0040',name:'전문소방시설공사업'}],industryCheckedAt:'2026-12-17',industrySource:'나라장터 공식 등록업종 조회 이력 · 현재 유효성 증빙 아님',preferredTrades:'기계설비, 소방',recommendationMaxEstimatedPrice:latest.capacityWon,scaleYear:latest.assessmentYear,scaleSource:'대한기계설비건설협회 공개 시공능력 참고값',scaleURL:reference.sources.find(s=>s.id==='kmcca').url,policy:'공개 규모 참고값을 검토 범위를 줄이는 기준으로 사용합니다. 법정 입찰 한도나 참가 자격 판정이 아닙니다.'}
module.exports={defaults}
