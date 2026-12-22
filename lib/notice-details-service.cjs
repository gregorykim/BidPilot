const fs=require('node:fs/promises'),path=require('node:path'),{randomUUID}=require('node:crypto')
const store=require('./data.cjs'),api=require('./details.cjs')
const jobs=new Map();let writeQueue=Promise.resolve()
function persist(id,token,details){
 const write=async()=>{
  const file=store.overlayFile();let saved={}
  try{saved=JSON.parse(await fs.readFile(file,'utf8'))}catch(error){if(error.code!=='ENOENT'&&!(error instanceof SyntaxError))throw error}
  saved[id]={token,details,updatedAt:new Date().toISOString()}
  await fs.mkdir(path.dirname(file),{recursive:true,mode:0o700});const temp=file+'.'+randomUUID()+'.tmp'
  await fs.writeFile(temp,JSON.stringify(saved),{mode:0o600});await fs.rename(temp,file)
 }
 const job=writeQueue.then(write,write);writeQueue=job.catch(()=>{});return job
}
async function noticeDetails(id,{read=store.readNotice,loader=api.details,save=persist,key=process.env.DATA_GO_KR_SERVICE_KEY}={}){
 if(typeof id!=='string'||!id||id.length>100)return {status:400,body:{error:'공고번호를 확인하세요.'}}
 const current=read(id)
 if(!current)return {status:404,body:{error:'공고가 목록에서 변경됐습니다. 목록을 새로고침하세요.'}}
 if(jobs.has(id))return jobs.get(id)
 if(jobs.size>=3)return {status:429,body:{error:'다른 공고 상세를 조회 중입니다. 잠시 후 다시 여세요.'}}
 const job=(async()=>{
  try{
   const loaded=await loader(current,{key,cacheOptions:process.env.VERCEL?{dir:'/tmp/bidpilot-cache'}:{}})
   const details={...current.details,...loaded}
   if(read(id)?.detailToken!==current.detailToken)return {status:409,body:{error:'조회 중 공고가 갱신됐습니다. 상세를 다시 열어주세요.'}}
   await save(id,current.detailToken,details)
   const notice=read(id)
   if(notice?.detailToken!==current.detailToken)return {status:409,body:{error:'공고가 갱신됐습니다. 상세를 다시 열어주세요.'}}
   return {status:200,body:{notice,cacheHit:Object.values(details).every(e=>e.cacheHit),expiresAt:new Date(Math.min(...Object.values(details).map(e=>Date.parse(e.expiresAt)))).toISOString()}}
  }catch(error){return {status:503,body:{error:/SERVICE_KEY/.test(error.message)?'공공데이터 인증키를 설정하세요.':/429/.test(error.message)?'API 요청이 제한되어 자동 대기 중입니다. 저장된 정보는 계속 볼 수 있으며 대기 종료 시각은 API 호출량에서 확인하세요.':'공고 상세 API 조회에 실패했습니다. 마지막 저장 정보를 표시합니다. 잠시 후 다시 조회하세요.'}}}
 })()
 jobs.set(id,job);try{return await job}finally{jobs.delete(id)}
}
module.exports={noticeDetails,persist}
