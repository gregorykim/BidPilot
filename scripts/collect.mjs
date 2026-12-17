import {readFile,writeFile,rename,mkdir} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import collector from '../lib/collector.cjs'
const end=new Date();end.setSeconds(0,0)
const start=new Date(end-6*86400000)
const target=resolve(process.env.BIDPILOT_DATA_FILE||'data/collected.json')
try{
  const next=await collector.collect({key:process.env.DATA_GO_KR_SERVICE_KEY,start,end})
  let previous={notices:[],history:[]}
  try{previous=JSON.parse(await readFile(target,'utf8'))}catch(error){if(error.code!=='ENOENT')throw error}
  const merged=new Map(previous.notices.map(n=>[n.id,n]))
  const history=[...(previous.history||[])]
  for(const notice of next.notices){
    const old=merged.get(notice.id)
    if(old&&JSON.stringify(old.raw)!==JSON.stringify(notice.raw))history.push({id:notice.id,detectedAt:next.collectedAt,previous:old})
    merged.set(notice.id,notice)
  }
  next.notices=[...merged.values()];next.history=history
  await mkdir(dirname(target),{recursive:true})
  const temp=target+'.'+process.pid+'.tmp'
  await writeFile(temp,JSON.stringify(next,null,2),{mode:0o600})
  await rename(temp,target)
  console.log('수집 완료'+': 이번 조회 '+next.totalCount+'건, 누적 '+next.notices.length+'건')
}catch(error){console.error(error.message);process.exitCode=1}
