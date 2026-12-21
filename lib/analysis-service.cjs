const {readNotices,readNotice}=require('./data.cjs')
const {sourceStatus}=require('./source-status.cjs')
const {analyze}=require('./analyze.cjs')
let active=0
async function analysisFor(id,{cachedOnly=false,store=readNotices,runner=analyze,env=process.env}={}){
 if(typeof id!=='string'||!id||id.length>100)return {status:400,body:{error:'공고번호를 확인하세요.'}}
 const data=store();let notice=data.notices.find(n=>n.id===id)
 if(store===readNotices&&notice)notice=readNotice(id)||notice
 if(!notice)return {status:404,body:{error:'저장된 공고를 찾지 못했습니다. 목록을 새로고침하세요.'}}
 if(!cachedOnly){
  if(active>=2)return {status:429,body:{error:'다른 검토를 처리 중입니다. 잠시 후 다시 실행하세요.'}}
  active++
 }
 const source=sourceStatus(data,notice)
 try{
  const result=await runner(notice,{cachedOnly,env,sourceStatus:source,cacheOptions:env.VERCEL?{dir:'/tmp/bidpilot-cache'}:{}})
  if(!result)return {status:200,body:{available:false}}
  return {status:200,body:{available:true,result:result.value,cacheHit:result.hit,expiresAt:new Date(result.expiresAt).toISOString(),resultStale:Boolean(result.stale)||result.expiresAt<=Date.now(),sourceStale:source.sourceStale,sourceWarnings:source.warnings,stale:Boolean(result.stale)||result.expiresAt<=Date.now()||source.sourceStale}}
 }catch(error){
  const text=String(error.message)
  const message=/설정 필요|고정 모델|LLM_BASE_URL|LLM_TIMEOUT/.test(text)?'LLM 연결 설정을 확인하세요. npm run doctor로 점검할 수 있습니다.':text.includes('429')?'모델 요청 한도에 도달했습니다. 잠시 후 다시 실행하세요.':/필드|근거|JSON|결과 구조|목록 형식/.test(text)?'모델 응답이 원본 검증을 통과하지 못했습니다. 다시 실행하거나 원문을 직접 확인하세요.':'LLM 서버에 연결하지 못했거나 응답 시간이 초과됐습니다. 서버 상태를 확인하세요.'
  return {status:text.includes('429')?429:503,body:{error:message}}
 }finally{if(!cachedOnly)active--}
}
module.exports={analysisFor}
