import awards from '../lib/awards.cjs'
import results from '../lib/award-results.cjs'
const weeks=Number(process.env.BIDPILOT_AWARD_WEEKS)||13,key=process.env.DATA_GO_KR_SERVICE_KEY
try{
 const done=await awards.collect({key,weeks,onProgress:w=>console.log(w.key+' 주: '+(w.skipped?'저장본 사용 '+w.count+'건':w.count+'건 수집 ('+w.requests+'회 호출)'))})
 console.log('낙찰 목록 수집 완료: 새로 받은 주 '+done.length+'개')
 // 개찰 결과 축적은 하루 상한 안에서만 진행한다. BIDPILOT_AWARD_RESULTS=0 이면 건너뛴다.
 if(process.env.BIDPILOT_AWARD_RESULTS!=='0'){
  const r=await results.accumulate({key,onProgress:p=>console.log(p.id+': '+(p.incomplete?'결과 비어 있음(7일 뒤 재시도)':'투찰 '+p.bidders+'곳 저장 ('+p.requests+'회 호출)'))})
  console.log('개찰 결과 축적: 저장 '+r.results+'건, 비어 있음 '+r.incomplete+'건, 기초금액 보충 '+r.amounts+'건'+(r.stopped?' — '+r.stopped+'으로 내일 이어서':''))
 }
}catch(error){console.error(error.message);process.exitCode=1}
