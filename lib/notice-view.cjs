const {createHash}=require('node:crypto')
const {normalize,kstDate}=require('./collector.cjs')
function token(notice){return createHash('sha256').update(JSON.stringify(notice.raw||{id:notice.id,title:notice.title})).digest('hex')}
function present(value){return value!==undefined&&value!==null&&String(value).trim()!==''}
function context(raw={}){return {mainTrade:raw.mainCnsttyNm||'',industryLimited:raw.indstrytyLmtYn||'',regionRestricted:raw.bidPrtcptLmtYn||''}}
function facts(raw={}){
 const rows=[]
 const add=(label,key,type='text')=>{if(present(raw[key]))rows.push({label,value:type==='date'?kstDate(raw[key]):type==='money'?Number(String(raw[key]).replaceAll(',','')):String(raw[key]),type})}
 for(const [label,key] of [['공고기관','ntceInsttNm'],['수요기관','dminsttNm'],['현장 지역','cnstrtsiteRgnNm'],['주공종','mainCnsttyNm'],['입찰 방식','bidMethdNm'],['계약 방법','cntrctCnclsMthdNm'],['낙찰자 결정 방법','sucsfbidMthdNm'],['적용 심사기준','sucsfbidMthdAppStd'],['공동수급 방식','cmmnSpldmdMethdNm'],['개찰 장소','opengPlce'],['지역제한 판단 기준','rgnLmtBidLocplcJdgmBssNm'],['공고 종류','ntceKindNm'],['정정 사유','chgNtceRsn'],['공고 담당자','ntceInsttOfclNm'],['담당 연락처','ntceInsttOfclTelNo']])add(label,key)
 for(const [label,key] of [['공고 게시','bidNtceDt'],['투찰 시작','bidBeginDt'],['참가자격 등록 마감','bidQlfctRgstDt'],['투찰 마감','bidClseDt'],['개찰 일시','opengDt'],['공동수급협정 마감','cmmnSpldmdAgrmntClseDt'],['현장설명 일시','dcmtgOprtnDt'],['입찰보증서 접수 마감','bidWgrnteeRcptClseDt']])add(label,key,'date')
 for(const [label,key] of [['추정가격','presmptPrce'],['배정예산','bdgtAmt'],['관급자재비','govsplyAmt'],['부가가치세','VAT']])add(label,key,'money')
 return rows.filter(row=>row.value!==null&&(row.type!=='money'||Number.isFinite(row.value)))
}
function publicNotice(original,overlay,{full=false}={}){
 const valid=overlay&&overlay.token===token(original),details=valid?overlay.details:original.details
 const raw=details?.listing?.rows?.find(row=>row.bidNtceNm)||original.raw||{}
 let notice=original
 if(raw.bidNtceNm)notice={...original,...normalize(raw)}
 const {raw:discard,...value}=notice
 const visibleDetails=details?Object.fromEntries(Object.entries(details).filter(([key])=>key!=='listing')):undefined
 const prices=visibleDetails?.amounts?.rows
 const price=prices?.length===1&&present(prices[0].bssamt)&&Number.isFinite(Number(prices[0].bssamt))?Number(prices[0].bssamt):notice.price
 return {...value,price,details:visibleDetails,context:context(raw),noticeKind:raw.ntceKindNm||notice.noticeKind||'',lowerRate:present(raw.sucsfbidLwltRate)?String(raw.sucsfbidLwltRate):null,awardMethod:raw.sucsfbidMthdNm||notice.awardMethod||'',siteRegion:raw.cnstrtsiteRgnNm||notice.siteRegion||'',detailToken:token(original),detailSnapshotFresh:Boolean(details?.listing&&Date.parse(details.listing.expiresAt)>Date.now()),...(full?{info:facts(raw),detailSource:'나라장터 공공데이터 API',attachmentsFallback:Array.from({length:10},(_,i)=>({name:raw['ntceSpecFileNm'+(i+1)]||'공고 첨부파일 '+(i+1),url:raw['ntceSpecDocUrl'+(i+1)]})).filter(row=>row.url)}:{})}
}
module.exports={publicNotice,token,facts}
