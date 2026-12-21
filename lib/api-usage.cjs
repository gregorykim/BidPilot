const fs=require('node:fs'),path=require('node:path')
const directory=()=>process.env.BIDPILOT_USAGE_DIR||(process.env.NODE_TEST_CONTEXT?path.join(require('node:os').tmpdir(),'bidpilot-test-usage-'+process.pid):null)||path.join(process.env.VERCEL?'/tmp/bidpilot-cache':process.env.BIDPILOT_CACHE_DIR||'data/cache','usage')
const day=t=>new Date(t+9*3600000).toISOString().slice(0,10)
function events(now=Date.now()){
 const rows=[]
 for(const d of [day(now-86400000),day(now)]){try{for(const line of fs.readFileSync(path.join(directory(),d+'.jsonl'),'utf8').split('\n')){try{rows.push(JSON.parse(line))}catch{}}}catch(e){if(e.code!=='ENOENT')throw e}}
 return rows
}
function record(row,now=Date.now()){
 fs.mkdirSync(directory(),{recursive:true,mode:0o700})
 fs.appendFileSync(path.join(directory(),day(now)+'.jsonl'),JSON.stringify({at:now,...row})+'\n',{mode:0o600})
}
function summary(now=Date.now()){
 const rows=events(now),today=rows.filter(r=>day(r.at)===day(now)),operations={}
 for(const r of today){const o=operations[r.operation]??={requests:0,errors:0};o.requests++;if(r.status>=400||r.status===0)o.errors++}
 const until=Math.max(0,...rows.map(r=>r.pauseUntil||0))
 return {date:day(now),requests:today.length,errors:today.filter(r=>r.status>=400||r.status===0).length,operations,pauseUntil:until>now?new Date(until).toISOString():null,scope:'이 저장소에서 기록 시작 후 발생한 공공데이터 HTTP 요청. 포털 잔여 한도와 다를 수 있습니다.'}
}
async function request(url,options,fetcher=fetch){
 const now=Date.now(),usage=summary(now)
 if(usage.pauseUntil)throw Error('HTTP 429 대기 중: '+usage.pauseUntil)
 const operation=new URL(url).pathname.split('/').pop()
 let response
 try{response=await fetcher(url,options)}catch(error){record({operation,status:0});throw error}
 let limited=response.status===429
 if(response.clone){try{const body=await response.clone().json();limited ||= String(body.OpenAPI_ServiceResponse?.cmmMsgHeader?.returnReasonCode||body.response?.header?.resultCode)==='22'}catch{}}
 const retry=response.headers?.get?.('retry-after'),seconds=Number(retry)
 const retryTime=retry?(Number.isFinite(seconds)?Date.now()+seconds*1000:Date.parse(retry)):0
 const pauseUntil=limited?Math.max(Date.now()+3600000,Number.isFinite(retryTime)?retryTime:0):undefined
 record({operation,status:limited?429:response.status||200,...(pauseUntil?{pauseUntil}:{})})
 if(limited)throw Error('HTTP 429 요청 한도 초과 — '+new Date(pauseUntil).toISOString()+' 이후 재시도')
 return response
}
module.exports={request,summary}
