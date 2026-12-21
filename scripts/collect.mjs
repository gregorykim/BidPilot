import {readFile,writeFile,rename,mkdir} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import collector from '../lib/windows.cjs'
import planning from '../lib/collection-plan.cjs'
const target=resolve(process.env.BIDPILOT_DATA_FILE||'data/collected.json')
try{
  let existing
  try{existing=JSON.parse(await readFile(target,'utf8'))}catch(error){if(error.code!=='ENOENT')throw error}
  const plan=planning.plan(existing)
  if(plan.skip){console.log('저장본 사용: '+existing.notices.length+'건, 다음 수집 '+plan.nextAt);process.exit(0)}
  const {start,end}=plan
  const next=await collector.collectWindows({key:process.env.DATA_GO_KR_SERVICE_KEY,start,end,onProgress:w=>console.log(w.start+' ~ '+w.end+': '+w.count+'건'+(w.cacheHit?' (캐시)':''))})
  next.expiresAt=new Date(Date.now()+plan.interval).toISOString()
  next.lastFullAt=plan.full?next.collectedAt:existing.lastFullAt
  let previous={notices:[],history:[]}
  try{previous=JSON.parse(await readFile(target,'utf8'))}catch(error){if(error.code!=='ENOENT')throw error}
  const merged=new Map(previous.notices.map(n=>[n.id,n]))
  const history=[...(previous.history||[])]
  for(const notice of next.notices){
    const old=merged.get(notice.id)
    if(!old&&previous.notices.some(n=>n.number===notice.number&&n.order!==notice.order))history.push({id:notice.id,detectedAt:next.collectedAt,type:'new-revision'})
    if(old&&JSON.stringify(old.raw)!==JSON.stringify(notice.raw))history.push({id:notice.id,detectedAt:next.collectedAt,previous:old})
    if(old?.details&&JSON.stringify(old.raw)===JSON.stringify(notice.raw)){notice.details=old.details;if(old.price!==null&&old.price!==undefined)notice.price=old.price}
    merged.set(notice.id,notice)
  }
  const latestByNumber=new Map()
  for(const n of merged.values())if(!latestByNumber.has(n.number)||Number(n.order)>Number(latestByNumber.get(n.number).order))latestByNumber.set(n.number,n)
  for(const notice of merged.values()){
    const latest=latestByNumber.get(notice.number)
    if(latest.id!==notice.id)notice.supersededBy=latest.id
  }
  next.notices=[...merged.values()];next.history=history;next.changeEvents=previous.changeEvents||[]
  await mkdir(dirname(target),{recursive:true})
  const temp=target+'.'+process.pid+'.tmp'
  await writeFile(temp,JSON.stringify(next,null,2),{mode:0o600})
  await rename(temp,target)
  console.log('수집 완료'+': 이번 조회 '+next.totalCount+'건, 누적 '+next.notices.length+'건')
}catch(error){console.error(error.message);process.exitCode=1}
