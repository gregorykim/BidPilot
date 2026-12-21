const {spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path')
const planning=require('./collection-plan.cjs'),usage=require('./api-usage.cjs')
let job=null,timer=null
const stateFile=()=>path.join(process.env.BIDPILOT_CACHE_DIR||path.join(__dirname,'../data/cache'),'collection-run.json')
function savedRun(){try{return JSON.parse(fs.readFileSync(stateFile(),'utf8'))}catch{return {}}}
function saveRun(state){const file=stateFile();fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});const temp=file+'.'+process.pid+'.tmp';fs.writeFileSync(temp,JSON.stringify(state),{mode:0o600});fs.renameSync(temp,file)}
function status(){
 let previous
 try{previous=JSON.parse(fs.readFileSync(process.env.BIDPILOT_DATA_FILE||path.join(__dirname,'../data/collected.json'),'utf8'))}catch{}
 const p=planning.plan(previous),pauseUntil=usage.summary().pauseUntil,run=savedRun()
 const retryAt=Date.parse(run.at)+planning.intervalMs()
 const retryPending=Number.isFinite(retryAt)&&retryAt>Date.now()
 return {running:Boolean(job),due:!p.skip&&!retryPending,nextAt:p.nextAt||(retryPending?new Date(retryAt).toISOString():null),lastSuccess:previous?.collectedAt||null,pauseUntil,error:p.skip?'':run.error||'',supported:!process.env.VERCEL}
}
function refresh(){
 const current=status()
 if(process.env.VERCEL)return {...current,error:'이 배포에서는 자동 수집을 지원하지 않습니다. 로컬 수집기를 실행하세요.'}
 if(job||!current.due||current.pauseUntil)return current
 saveRun({at:new Date().toISOString()})
 job=spawn(process.execPath,[path.join(__dirname,'../scripts/refresh.mjs')],{cwd:path.join(__dirname,'..'),env:process.env,stdio:['ignore','ignore','pipe']})
 let errors=''
 job.stderr.on('data',chunk=>{errors=(errors+chunk.toString()).slice(-2000)})
 job.on('error',()=>{saveRun({...savedRun(),error:'수집 프로세스를 실행하지 못했습니다. 저장본을 계속 표시합니다.'})})
 job.on('close',code=>{job=null;if(code!==0)saveRun({...savedRun(),error:/429/.test(errors)?'API 요청 제한으로 갱신하지 못했습니다. 저장본을 계속 표시합니다.':'수집에 실패했습니다. 저장본을 계속 표시합니다.'})})
 return status()
}
function start(){
 if(process.env.VERCEL||timer)return
 refresh()
 timer=setInterval(()=>{if(!job)refresh()},15*60000)
 timer.unref()
}
function stop(){clearInterval(timer);timer=null;job?.kill('SIGTERM')}
module.exports={status,refresh,start,stop}
