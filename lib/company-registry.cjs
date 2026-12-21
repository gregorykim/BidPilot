const {request:trackedRequest}=require('./api-usage.cjs')
const {cached}=require('./cache.cjs')
const base='https://apis.data.go.kr/1230000/ao/UsrInfoService02/'
const allowed=['bizno','corpNm','rgnNm','adrs','dtlAdrs','rgstDt','chgDt','indstrytyCd','indstrytyNm','vldPrdExprtDt','indstrytyStatsNm']
async function lookupCompany(bizno,{key=process.env.DATA_GO_KR_USER_SERVICE_KEY||process.env.DATA_GO_KR_SERVICE_KEY,fetcher=fetch,cacheOptions={}}={}){
 const number=String(bizno||'').replaceAll('-','')
 if(!/^\d{10}$/.test(number))return {status:400,body:{error:'사업자번호 10자리를 입력하세요.'}}
 if(!key)return {status:503,body:{error:'공공데이터 인증키가 설정되지 않았습니다.'}}
 try{
 const result=await cached('company-registry02-v2:'+number,async()=>{
  const output={}
  for(const [kind,operation] of [['basic','getPrcrmntCorpBasicInfo02'],['industries','getPrcrmntCorpIndstrytyInfo02']]){
   const rows=[];let total=null
   for(let page=1;page<=1000;page++){
    const url=new URL(base+operation);url.search=new URLSearchParams({serviceKey:key,type:'json',inqryDiv:kind==='basic'?'3':'1',bizno:number,pageNo:String(page),numOfRows:'100'})
    const response=await trackedRequest(url,{signal:AbortSignal.timeout(15000)},fetcher)
    if(!response.ok){if(response.status===403)throw Error('approval');throw Error('http')}
    const data=await response.json(),body=data.response?.body
    const header=data.response?.header||data['nkoneps.com.response.ResponseError']?.header
    if(String(header?.resultCode)!=='00')throw Error(header?.resultCode==='08'?'required':'api')
    const count=Number(body?.totalCount)
    if(!Number.isSafeInteger(count)||count<0||(total!==null&&count!==total))throw Error('count')
    total=count
    const v=body.items?.item??body.items??[],items=Array.isArray(v)?v:typeof v==='object'?[v]:[]
    if(!items.length&&rows.length<total)throw Error('page')
    rows.push(...items)
    if(rows.length>total)throw Error('count')
    if(rows.length===total){output[kind]=rows.filter(row=>String(row.bizno||'').replaceAll('-','')===number).map(row=>Object.fromEntries(allowed.filter(k=>row[k]!==undefined).map(k=>[k,row[k]])));break}
    if(page===1000)throw Error('page')
   }
  }
  return {...output,businessNumber:number,source:'조달청 나라장터 사용자정보 서비스',fetchedAt:new Date().toISOString()}
 },cacheOptions)
 return {status:200,body:{...result.value,cacheHit:result.hit,expiresAt:new Date(result.expiresAt).toISOString()}}
 }catch(error){return {status:error.message==='approval'?403:503,body:{error:error.message==='approval'?'사용자정보 서비스 활용 승인이 필요합니다. 현재 키는 해당 서비스에서 등록되지 않은 키로 응답했습니다. 공고정보 서비스 승인과 별개입니다.':error.message==='required'?'공식 API 요청의 필수 조회조건이 올바르지 않습니다. 서버 코드를 확인하세요.':'공식 정보 조회에 실패했습니다. 응답 형식·조회 경로·서버 상태를 확인하세요.'}}}
}
module.exports={lookupCompany}
