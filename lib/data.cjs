const {readFileSync,existsSync}=require('node:fs')
const {join}=require('node:path')
const {publicNotice}=require('./notice-view.cjs')
function overlayFile(){return join(process.env.VERCEL?'/tmp/bidpilot-cache':process.env.BIDPILOT_CACHE_DIR||join(__dirname,'../data/cache'),'notice-overlays.json')}
function overlays(){try{return JSON.parse(readFileSync(overlayFile(),'utf8'))}catch(error){if(error.code==='ENOENT'||error instanceof SyntaxError)return {};throw error}}
function snapshot(){
 const live=process.env.BIDPILOT_DATA_FILE||join(__dirname,'../data/collected.json')
 return JSON.parse(readFileSync(existsSync(live)?live:join(__dirname,'../data/notices.json'),'utf8'))
}
function readNotices(){
 const data=snapshot(),extra=overlays()
 const expiresAt=Number.isFinite(Date.parse(data.collectedAt))?new Date(Date.parse(data.collectedAt)+require('./collection-plan.cjs').intervalMs()).toISOString():data.expiresAt
 return {recommendationDefaults:require('./recommendation-defaults.cjs').defaults,apiUsage:require('./api-usage.cjs').summary(),source:data.source,collectedAt:data.collectedAt,expiresAt,nextCollectionAt:expiresAt,stale:data.source!=='sample'&&(!expiresAt||Date.parse(expiresAt)<=Date.now()),range:data.range,notices:withCompetition(data.notices,data.notices.map(n=>publicNotice(n,extra[n.id]))),changes:[...(data.history||[]),...(data.changeEvents||[])].map(({id,detectedAt})=>({id,detectedAt}))}
}
// 목록 카드의 예상 참가 업체 수·가격 1순위 최고 확률(저장된 낙찰 자료만 사용). 실패해도 목록은 그대로 보낸다.
function withCompetition(raw,list){
 try{const stats=require('./award-stats.cjs'),c=stats.listCompetition(raw);return list.map((n,i)=>{const v=stats.competitionFor(raw[i],c);return v?{...n,competition:v}:n})}catch{return list}
}
function readNotice(id,{awards=false}={}){
 const notices=snapshot().notices,n=notices.find(n=>n.id===id);if(!n)return null
 const notice=publicNotice(n,overlays()[id],{full:true})
 // 저장된 낙찰 목록 요약만 붙인다. 읽기 실패는 상세 화면을 막지 않는다.
 if(awards){try{notice.pastAwards=require('./award-stats.cjs').forNotice({...notice,raw:n.raw},notices)}catch(error){notice.pastAwards={error:'과거 낙찰 자료를 읽지 못했습니다.'}}}
 return notice
}
// 여러 공고를 읽을 때 수집본을 한 번만 파싱한다.
function reader(){const notices=snapshot().notices,byId=new Map(notices.map(n=>[n.id,n])),extra=overlays();return {notices,read:id=>byId.has(id)?publicNotice(byId.get(id),extra[id],{full:true}):null}}
module.exports={readNotices,readNotice,reader,overlayFile,snapshot}
