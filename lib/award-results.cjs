// 개찰 결과 자동 축적: 저장 공고 중 낙찰 목록에 있는 공고의 예비가격 상세·개찰순위(낙찰정보서비스)와
// 기초금액(입찰공고정보서비스, 없을 때만)을 하루 상한 안에서 조금씩 받는다. 한 번 받은 결과는 다시 부르지 않는다.
const awards=require('./awards.cjs'),usage=require('./api-usage.cjs'),stats=require('./award-stats.cjs')
const DAY=86400000
const KEEP=5 // 주간 낙찰 목록 갱신 몫(평소 1~5회)을 남긴다.
const OTHERS=['attachments','changes','licenses','regions','specialties','conditions']
function retryable(saved,now){return saved?.incomplete&&saved.tries<3&&now-Date.parse(saved.fetchedAt)>7*DAY}
// 우리 업종(기계설비·소방) → 결정방법(적격·최저가·소액) → 최근 개찰 순. 수의시담 등은 뺀다.
// 최저가낙찰제도 받는다: 결과 등록이 늦어(개찰 후 며칠~몇 주) 낙찰 목록에 오른 뒤에만 후보가 되므로 빈 조회를 줄인다. 예정가격 1건 + 순위로 완결된다.
// 적격 → 최저가(드물고 추정 분류를 검증할 자료) → 소액 순.
const order=m=>/^적격/.test(m)?0:/^최저가/.test(m)?1:2
function candidates(notices,now=Date.now()){
 return [...stats.results(notices).values()]
  .filter(r=>/^(적격심사제|소액수의견적|최저가낙찰제)/.test(r.method))
  .filter(r=>{const saved=awards.readResult(r.id);return !saved||retryable(saved,now)})
  .map(r=>({...r,type:notices.find(n=>n.id===r.id)?.type}))
  .sort((a,b)=>(['기계설비','소방'].includes(b.type)-['기계설비','소방'].includes(a.type))||(order(a.method)-order(b.method))||String(b.openedAt).localeCompare(a.openedAt))
}
// 기초금액 API 하나만 부른다(다른 상세 항목은 이미 있는 것으로 넘김). 상세 저장값에 합쳐 저장한다.
async function loadAmounts(notice,{key,fetcher=fetch}){
 const details=require('./details.cjs'),service=require('./notice-details-service.cjs')
 const skip=Object.fromEntries(OTHERS.map(k=>[k,notice.details?.[k]||{rows:[],cacheHit:true}]))
 const loaded=await details.details({...notice,price:null,details:skip},{key,fetcher})
 await service.persist(notice.id,notice.detailToken,{...(notice.details||{}),amounts:loaded.amounts})
}
async function accumulate({key,reader=require('./data.cjs').reader(),now=Date.now(),fetcher=fetch,onProgress=()=>{}}={}){
 const done={results:0,incomplete:0,amounts:0,stopped:''}
 for(const c of candidates(reader.notices,now)){
  const need=2+Math.ceil((c.bidders||1)/999) // 예비가격 1회 + 개찰순위 999곳당 1회
  if(awards.dailyLimit()-awards.usedToday()-KEEP<need){done.stopped='낙찰정보 하루 상한('+awards.dailyLimit()+'회) 근접';break}
  if(usage.summary().requests+need+1>awards.totalLimit()){done.stopped='공공데이터 전체 하루 상한('+awards.totalLimit()+'회) 근접';break}
  const result=await awards.fetchResult(c.id,{key,fetcher,now})
  if(!result.saved){done.incomplete++;onProgress({id:c.id,incomplete:true});continue}
  done.results++
  const notice=reader.read(c.id)
  // 최저가낙찰제는 하한 계산이 없어 기초금액을 부르지 않는다.
  if(notice&&!notice.details?.amounts&&!/^최저가낙찰제/.test(c.method)){await loadAmounts(notice,{key,fetcher});done.amounts++}
  onProgress({id:c.id,bidders:result.ranking.length,requests:result.requests})
 }
 return done
}
module.exports={accumulate,candidates,loadAmounts}
