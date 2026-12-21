const {collect}=require('./collector.cjs')
const {cached}=require('./cache.cjs')
async function collectWindows({key,start,end,fetcher=fetch,cacheOptions={},onProgress=()=>{}}){
 const found=new Map(),windows=[]
 async function run(a,b){
  const cacheKey=JSON.stringify(['construction-v2',process.env.DATA_GO_KR_BID_ENDPOINT||'default02',a.toISOString(),b.toISOString()])
  let result,error
  for(let attempt=0;attempt<2;attempt++){
   try{result=await cached(cacheKey,()=>collect({key,start:a,end:b,fetcher}),cacheOptions);break}catch(e){error=e;if(!/원본 건수|중복 공고|중간 페이지|연결 실패|HTTP 오류 5/.test(e.message))throw e}
  }
  if(!result){
   const minutes=Math.round((b-a)/60000)+1
   if(minutes<=1)throw error
   const midpoint=new Date(+a+Math.floor(minutes/2)*60000)
   await run(a,new Date(+midpoint-60000));await run(midpoint,b);return
  }
  for(const notice of result.value.notices){if(found.has(notice.id)&&JSON.stringify(found.get(notice.id).raw)!==JSON.stringify(notice.raw))throw Error('구간 사이 같은 공고 값이 달라 수집을 중단했습니다.');found.set(notice.id,notice)}
  windows.push({start:a.toISOString(),end:b.toISOString(),count:result.value.notices.length,cacheHit:result.hit,expiresAt:new Date(result.expiresAt).toISOString()})
  onProgress(windows.at(-1))
 }
 for(let cursor=+start;cursor<=+end;){const next=Math.min(+end,(Math.floor(cursor/(6*3600000))+1)*6*3600000-60000);await run(new Date(cursor),new Date(next));cursor=next+60000}
 return {source:'g2b',collectedAt:new Date().toISOString(),range:{start:start.toISOString(),end:end.toISOString()},totalCount:found.size,notices:[...found.values()],windows}
}
module.exports={collectWindows}
