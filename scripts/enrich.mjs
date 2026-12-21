import {readFile,writeFile,rename} from 'node:fs/promises'
import {resolve} from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import detailApi from '../lib/details.cjs'
const file=resolve(process.env.BIDPILOT_DATA_FILE||'data/collected.json')
try{
 const source=await readFile(file,'utf8'),data=JSON.parse(source),ids=process.argv.slice(2)
 const limit=Number(process.env.BIDPILOT_DETAIL_BATCH_SIZE||5)
 if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('상세 배치 크기는 1~100입니다.')
 const freshness=n=>Math.min(...Object.values(n.details||{}).map(e=>Date.parse(e.expiresAt)||0),n.details?.changes?Infinity:0)
 const candidates=ids.length?ids.map(id=>{const n=data.notices.find(n=>n.id===id);if(!n)throw Error('공고번호를 찾지 못했습니다: '+id);return n}):data.notices.filter(n=>n.type!=='기타'&&/서울/.test(n.raw?.cnstrtsiteRgnNm||'')).filter(n=>!n.supersededBy&&(!n.deadline||Date.parse(n.deadline)>Date.now())).filter(n=>!/취소/.test(n.raw?.ntceKindNm||'')&&freshness(n)<=Date.now()).sort((a,b)=>freshness(a)-freshness(b)).slice(0,limit)
 if(!candidates.length){console.log('상세 갱신 대상 없음 — 캐시 유효 또는 대상 공고 없음');process.exit(0)}
 for(const notice of candidates){
  notice.details=await detailApi.details(notice,{key:process.env.DATA_GO_KR_SERVICE_KEY})
  data.changeEvents=data.changeEvents||[]
  for(const row of notice.details.changes.rows){
   const eventKey=createHash('sha256').update(JSON.stringify(row)).digest('hex')
   if(!data.changeEvents.some(e=>e.eventKey===eventKey))data.changeEvents.push({id:notice.id,eventKey,detectedAt:new Date().toISOString(),source:'g2b-change-history',detail:row})
  }
  const amounts=notice.details.amounts.rows
  if(amounts.length===1&&amounts[0].bssamt!==''&&Number.isFinite(Number(amounts[0].bssamt)))notice.price=Number(amounts[0].bssamt)
  console.log(notice.id+': 지역 '+notice.details.regions.rows.length+', 면허 '+notice.details.licenses.rows.length+', 주력분야 '+notice.details.specialties.rows.length+'건 (캐시 포함)')
 }
 if(await readFile(file,'utf8')!==source)throw Error('동시에 수집본이 변경됐습니다. 상세 캐시는 보존했으니 다시 실행하세요.')
 const temp=file+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify(data,null,2),{mode:0o600});await rename(temp,file)
 console.log('상세 저장 완료: '+candidates.length+'건')
}catch(error){console.error(error.message);process.exitCode=1}
