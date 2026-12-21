const {request:trackedRequest}=require('./api-usage.cjs')
const {cached,peek}=require('./cache.cjs')
const operations={attachments:'getBidPblancListInfoAtchFileInfo02',changes:'getBidPblancListInfoChgHstryCnstwk02',licenses:'getBidPblancListInfoLicenseLimit02',regions:'getBidPblancListInfoPrtcptPsblRgn02',specialties:'getBidPblancListEvaluationIndstrytyMfrcInfo02',amounts:'getBidPblancListInfoCnstwkBsisAmount02'}
async function details(notice,{key,fetcher=fetch,cacheOptions={}}={}){
 const result={}
 for(const [kind,operation] of Object.entries(operations)){
  if(notice.details?.[kind]){result[kind]={...notice.details[kind],cacheHit:true};continue}
  const hasLinks=(notice.attachmentsFallback||[]).length||Object.keys(notice.raw||{}).some(k=>/^ntceSpecDocUrl[0-9]+$/.test(k)&&notice.raw[k])
  if(kind==='attachments'&&hasLinks)continue
  if(kind==='amounts'&&Number.isFinite(notice.price))continue
  const cacheKey=JSON.stringify(['detail02',operation,notice.number,notice.order])
  const saved=await peek(cacheKey,cacheOptions)
  if(saved){result[kind]={rows:saved.value,expiresAt:new Date(saved.expiresAt).toISOString(),cacheHit:true};continue}
  const entry=await cached(cacheKey,async()=>{
   if(!key)throw Error('DATA_GO_KR_SERVICE_KEY를 설정하세요.')
   const rows=[];let total=null
   for(let page=1;page<=1000;page++){
    const url=new URL('https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/'+operation)
    url.search=new URLSearchParams({serviceKey:key,type:'json',inqryDiv:'2',bidNtceNo:notice.number,bidNtceOrd:notice.order,numOfRows:'100',pageNo:String(page)})
    if(kind==='attachments')url.searchParams.set('bsnsDivCd','3')
    let response;try{response=await trackedRequest(url,{signal:AbortSignal.timeout(30000)},fetcher)}catch(error){if(/429/.test(error.message))throw error;throw Error('상세 조회 연결 실패')}
    if(!response.ok)throw Error('상세 조회 HTTP '+response.status)
    const data=await response.json(),body=data.response?.body
    if(String(data.response?.header?.resultCode)!=='00')throw Error('상세 조회 API 오류')
    const count=Number(body?.totalCount)
    if(!Number.isSafeInteger(count)||count<0||(total!==null&&count!==total))throw Error('상세 조회 원본 건수 변경')
    total=count
    const value=body.items?.item??body.items??[],items=Array.isArray(value)?value:typeof value==='object'?[value]:[]
    if(!items.length&&rows.length<total)throw Error('상세 중간 페이지 누락')
    rows.push(...items)
    if(rows.length>total)throw Error('상세 응답 건수 불일치')
    if(rows.length===total){
     if(new Set(rows.map(row=>JSON.stringify(row))).size!==rows.length)throw Error('상세 페이지 중복')
     return rows.filter(row=>row.bidNtceNo===notice.number&&String(row.bidNtceOrd).padStart(3,'0')===notice.order)
    }
   }
   throw Error('상세 최대 페이지 초과')
  },{ttl:Number(process.env.BIDPILOT_DETAIL_TTL_HOURS||12)*3600000,...cacheOptions})
  result[kind]={rows:entry.value,expiresAt:new Date(entry.expiresAt).toISOString(),cacheHit:entry.hit}
 }
 return result
}
module.exports={details}
