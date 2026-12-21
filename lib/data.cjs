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
 return {recommendationDefaults:require('./recommendation-defaults.cjs').defaults,apiUsage:require('./api-usage.cjs').summary(),source:data.source,collectedAt:data.collectedAt,expiresAt,nextCollectionAt:expiresAt,stale:data.source!=='sample'&&(!expiresAt||Date.parse(expiresAt)<=Date.now()),range:data.range,notices:data.notices.map(n=>publicNotice(n,extra[n.id])),changes:[...(data.history||[]),...(data.changeEvents||[])].map(({id,detectedAt})=>({id,detectedAt}))}
}
function readNotice(id){const n=snapshot().notices.find(n=>n.id===id);return n?publicNotice(n,overlays()[id],{full:true}):null}
module.exports={readNotices,readNotice,overlayFile,snapshot}
