function intervalMs(env=process.env){const h=Number(env.BIDPILOT_COLLECTION_INTERVAL_HOURS||12);if(!Number.isFinite(h)||h<=0)throw Error('수집 간격은 양수 시간으로 설정하세요.');return h*3600000}
function plan(previous,now=Date.now(),env=process.env){
 const interval=intervalMs(env),last=Date.parse(previous?.collectedAt)
 if(previous?.source!=='sample'&&Number.isFinite(last)&&now-last<interval)return {skip:true,nextAt:new Date(last+interval).toISOString()}
 const end=new Date(Math.floor(now/60000)*60000-60000)
 const full=!Number.isFinite(last)||!previous?.lastFullAt||now-Date.parse(previous.lastFullAt)>=86400000
 const start=new Date(full?+end-6*86400000:Math.max(+end-6*86400000,last-6*3600000))
 return {skip:false,start,end,full,interval}
}
module.exports={plan,intervalMs}
