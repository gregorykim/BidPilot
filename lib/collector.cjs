const {request:trackedRequest}=require('./api-usage.cjs')
const endpoint='https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/getBidPblancListInfoCnstwk02'
const kstDate=value=>{
  if(!value)return null
  const s=String(value).trim().replace(' ','T')
  const date=new Date(/[Z+]|-\d\d:\d\d$/.test(s.slice(10))?s:s+'+09:00')
  return Number.isFinite(+date)?date.toISOString():null
}
function normalize(row){
  if(!row.bidNtceNo||row.bidNtceOrd===undefined||!row.bidNtceNm)throw Error('공고 식별자 또는 공고명 누락')
  const number=String(row.bidNtceNo),order=String(row.bidNtceOrd).padStart(3,'0')
  const title=String(row.bidNtceNm)
  return {id:number+'-'+order,number,order,title,org:row.dminsttNm||row.ntceInsttNm||'',
    price:row.bssamt!==undefined&&row.bssamt!==''?Number(String(row.bssamt).replaceAll(',','')):null,
    estimatedPrice:row.presmptPrce?Number(row.presmptPrce):null,
    deadline:kstDate(row.bidClseDt),registrationDeadline:kstDate(row.bidQlfctRgstDt),
    noticeKind:row.ntceKindNm||'',siteRegion:row.cnstrtsiteRgnNm||'',
    type:/소방/.test(title)?'소방':/기계|설비|환기/.test(title)?'기계설비':'기타',
    region:null,license:null,note:'목록 정보만 수집했습니다. 지역·면허·주력분야와 정정·취소 여부는 원문에서 확인하세요.',
    url:'https://www.g2b.go.kr/link/PNPE027_01/single/?bidPbancNo='+encodeURIComponent(number)+'&bidPbancOrd='+encodeURIComponent(order),raw:row}
}
const queryDate=d=>new Date(+d+9*3600000).toISOString().replace(/[-:T]/g,'').slice(0,12)
async function collect({key,start,end,fetcher=fetch}){
  if(!key)throw Error('DATA_GO_KR_SERVICE_KEY를 설정하세요.')
  if(!Number.isFinite(+start)||!Number.isFinite(+end)||+end<+start||end-start>7*86400000-60000)throw Error('조회기간은 최대 7일입니다.')
  const found=new Map();let total=null,received=0
  for(let page=1;page<=10000;page++){
    const url=new URL(process.env.DATA_GO_KR_BID_ENDPOINT||endpoint)
    if(url.protocol!=='https:'||url.hostname!=='apis.data.go.kr'||url.port||url.username||url.password)throw Error('공공데이터 요청 주소는 https://apis.data.go.kr만 허용합니다.')
    url.search=new URLSearchParams({serviceKey:key,type:'json',inqryDiv:'1',inqryBgnDt:queryDate(start),inqryEndDt:queryDate(end),numOfRows:'100',pageNo:String(page)})
    let response
    try{response=await trackedRequest(url,{signal:AbortSignal.timeout(30000)},fetcher)}catch(error){if(/429/.test(error.message))throw error;throw Error('공공데이터 연결 실패. 기존 수집본을 유지합니다.')}
    if(!response.ok){
      let code=''
      try{const error=await response.json();code=String(error.OpenAPI_ServiceResponse?.cmmMsgHeader?.returnReasonCode||'')}catch{}
      const reasons={'12':'요청한 API 서비스가 없거나 폐기되었습니다. DATA_GO_KR_BID_ENDPOINT를 확인하세요.','30':'등록되지 않은 서비스키입니다. 해당 서비스 활용 승인과 일반 인증키(Decoding)를 확인하세요.','20':'서비스 접근이 거부되었습니다. 활용 승인 상태를 확인하세요.','22':'요청 한도를 초과했습니다.'}
      throw Error('공공데이터 HTTP 오류 '+response.status+(reasons[code]?' — '+reasons[code]:''))
    }
    let data
    try{data=await response.json()}catch{throw Error('JSON 응답이 아닙니다. API 활용 신청과 인증키를 확인하세요.')}
    const {header,body}=data.response||{}
    if(!['00','0'].includes(String(header?.resultCode)))throw Error('공공데이터 API 오류. 응답 코드: '+String(header?.resultCode||'없음'))
    const count=Number(body?.totalCount)
    if(!Number.isSafeInteger(count)||count<0||(total!==null&&total!==count))throw Error('수집 중 원본 건수가 변경되었거나 유효하지 않습니다. 다시 수집하세요.')
    total=count
    const value=body.items?.item??body.items??[]
    const rows=Array.isArray(value)?value:value&&typeof value==='object'?[value]:[]
    if(rows.length===0&&received<total)throw Error('중간 페이지가 비었습니다.')
    for(const row of rows){const notice=normalize(row);if(found.has(notice.id))throw Error('페이지 간 중복 공고가 있습니다. 다시 수집하세요.');found.set(notice.id,notice)}
    received+=rows.length
    if(received>total)throw Error('원본 건수와 응답 건수가 다릅니다.')
    if(received===total)return {source:'g2b',collectedAt:new Date().toISOString(),range:{start:start.toISOString(),end:end.toISOString()},totalCount:total,notices:[...found.values()]}
  }
  throw Error('최대 페이지 수를 초과했습니다.')
}
module.exports={collect,normalize,kstDate}
