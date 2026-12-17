const {readFileSync,existsSync}=require('node:fs')
const {join}=require('node:path')
function readNotices(){
  const live=process.env.BIDPILOT_DATA_FILE||join(__dirname,'../data/collected.json')
  const data=JSON.parse(readFileSync(existsSync(live)?live:join(__dirname,'../data/notices.json'),'utf8'))
  return {source:data.source,collectedAt:data.collectedAt,range:data.range,notices:data.notices.map(({raw,...notice})=>notice),changes:(data.history||[]).map(({id,detectedAt})=>({id,detectedAt}))}
}
module.exports={readNotices}
