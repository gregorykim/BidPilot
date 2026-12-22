// 공사 낙찰 목록(조달청 낙찰정보서비스) 수집. 7일 단위 창(월~일, KST)을 창마다 파일 하나로 저장한다.
// 호출 최소화: 999건/페이지(1000은 기본 10건으로 돌아감), 닫힌 창은 다시 받지 않음, 열린 창은 하루 한 번, 기능별 하루 상한.
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),{randomUUID}=require('node:crypto')
const usage=require('./api-usage.cjs')
const OPERATION='getScsbidListSttusCnstwk'
const base='https://apis.data.go.kr/1230000/as/ScsbidInfoService/'
const DAY=86400000,KST=9*3600000,PAGE=999
// 대표자·주소·전화·담당자는 분석에 쓰지 않으므로 저장하지 않는다.
const FIELDS=['bidNtceNo','bidNtceOrd','bidClsfcNo','rbidNo','ntceDivCd','bidNtceNm','prtcptCnum','bidwinnrNm','bidwinnrBizno','sucsfbidAmt','sucsfbidRate','rlOpengDt','dminsttCd','dminsttNm','rgstDt','fnlSucsfDate']
const directory=()=>process.env.BIDPILOT_AWARDS_DIR||path.join(process.env.BIDPILOT_CACHE_DIR||'data/cache','awards')
// 포털 한도(1,000회)가 기능별인지 서비스·키 통합인지 확인하지 못했으므로 넉넉히 아낀다.
// 낙찰정보서비스 전체 기능 합계 하루 50회(평소 1~5회, 13주 처음 채우기 38회), 이 저장소 공공데이터 전체 호출이 400회를 넘으면 멈춘다.
const limit=(name,fallback)=>{const n=Number(process.env[name]);return Number.isSafeInteger(n)&&n>0?n:fallback}
const dailyLimit=()=>limit('BIDPILOT_AWARD_DAILY_LIMIT',50),totalLimit=()=>limit('BIDPILOT_DAILY_TOTAL_LIMIT',400)
const SERVICE=/^(getScsbid|getOpengResult)/
const kstDay=t=>new Date(t+KST).toISOString().slice(0,10)
const queryDate=t=>new Date(t+KST).toISOString().replace(/[-:T]/g,'').slice(0,12)
const reasons={'12':'서비스가 없거나 폐기되었습니다.','20':'서비스 접근이 거부되었습니다. 활용 승인 상태를 확인하세요.','22':'요청 한도를 초과했습니다.','30':'등록되지 않은 서비스키입니다. 낙찰정보서비스 활용 승인을 확인하세요.'}

// 월요일 00:00 KST부터 일요일 23:59 KST까지. 가장 최근 창은 아직 열려 있을 수 있다.
function windows(now=Date.now(),weeks=13){
 const today=Date.parse(kstDay(now)+'T00:00:00+09:00'),monday=today-((new Date(today+KST).getUTCDay()+6)%7)*DAY
 return Array.from({length:weeks},(_,i)=>{const start=monday-i*DAY*7;return {key:kstDay(start),start,end:start+7*DAY-60000}})
}
const file=key=>path.join(directory(),key+'.json')
function read(key){try{return JSON.parse(fs.readFileSync(file(key),'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}}
// 창이 끝나고 하루 지난 뒤 받은 저장본은 확정으로 본다. 열린 창은 오늘(KST) 이미 받았으면 건너뛴다.
function due(w,saved,now=Date.now()){
 if(!saved)return true
 const at=Date.parse(saved.fetchedAt)
 if(at>w.end+DAY)return false
 return kstDay(at)!==kstDay(now)
}

// 한 기능의 모든 페이지를 받는다. 호출 전마다 하루 상한을 확인하고, 건수가 맞지 않으면 저장하지 않도록 예외를 던진다.
async function fetchAll(operation,params,{key,fetcher=fetch,idOf,pick=row=>row}){
 if(!key)throw Error('DATA_GO_KR_SERVICE_KEY를 설정하세요.')
 const rows=new Map();let total=null
 for(let page=1;page<=100;page++){
  const today=usage.summary(),used=Object.entries(today.operations).filter(([op])=>SERVICE.test(op)).reduce((sum,[,o])=>sum+o.requests,0)
  if(used>=dailyLimit())throw Error('낙찰정보 하루 호출 상한('+dailyLimit()+'회)에 도달했습니다. 받은 것까지 저장했고 내일 이어서 수집합니다.')
  if(today.requests>=totalLimit())throw Error('오늘 공공데이터 전체 호출이 '+today.requests+'회로 상한('+totalLimit()+'회)에 도달했습니다. 공고 수집 몫을 남기기 위해 멈춥니다.')
  const url=new URL(base+operation)
  url.search=new URLSearchParams({serviceKey:key,type:'json',...params,numOfRows:String(PAGE),pageNo:String(page)})
  let response
  try{response=await usage.request(url,{signal:AbortSignal.timeout(60000)},fetcher)}catch(error){if(/429/.test(error.message))throw error;throw Error('공공데이터 연결 실패. 기존 저장본을 유지합니다.')}
  let data;try{data=await response.json()}catch{throw Error('JSON 응답이 아닙니다 (HTTP '+response.status+').')}
  if(!response.ok){const code=String(data.OpenAPI_ServiceResponse?.cmmMsgHeader?.returnReasonCode||'');throw Error('공공데이터 HTTP 오류 '+response.status+(reasons[code]?' — '+reasons[code]:''))}
  const {header,body}=data.response||{}
  if(!['00','0'].includes(String(header?.resultCode)))throw Error('공공데이터 API 오류. 응답 코드: '+String(header?.resultCode||'없음'))
  const count=Number(body?.totalCount)
  if(!Number.isSafeInteger(count)||count<0||(total!==null&&total!==count))throw Error('수집 중 원본 건수가 바뀌었거나 유효하지 않습니다. 다시 수집하세요.')
  total=count
  const value=body.items?.item??body.items??[],list=Array.isArray(value)?value:value&&typeof value==='object'?[value]:[]
  if(list.length===0&&rows.size<total)throw Error('중간 페이지가 비었습니다.')
  for(const raw of list){
   const id=idOf(raw)
   if(rows.has(id))throw Error('페이지 간 중복 행이 있습니다. 다시 수집하세요.')
   rows.set(id,pick(raw))
  }
  if(rows.size>total)throw Error('원본 건수와 응답 건수가 다릅니다.')
  if(rows.size===total)return {total,requests:page,rows:[...rows.values()]}
 }
 throw Error('최대 페이지 수를 초과했습니다.')
}

async function fetchWindow({key,start,end,fetcher=fetch,now=Date.now()}){
 const r=await fetchAll(OPERATION,{inqryDiv:'1',inqryBgnDt:queryDate(start),inqryEndDt:queryDate(end)},{key,fetcher,
  idOf:raw=>{if(!raw.bidNtceNo)throw Error('공고번호가 없는 행이 있습니다.');return [raw.bidNtceNo,raw.bidNtceOrd,raw.bidClsfcNo,raw.rbidNo].join('-')},
  pick:raw=>Object.fromEntries(FIELDS.map(f=>[f,raw[f]??'']))})
 return {source:'g2b-scsbid',operation:OPERATION,start:new Date(start).toISOString(),end:new Date(end).toISOString(),fetchedAt:new Date(now).toISOString(),totalCount:r.total,requests:r.requests,rows:r.rows}
}

// 공고 하나의 개찰 결과: 예비가격 상세(정확한 예정가격·복수예비가격·추첨)와 개찰순위(전체 참가업체).
// 개찰완료 결과는 바뀌지 않으므로 한 번 저장하면 다시 부르지 않는다. 대표자명은 저장하지 않는다.
const noticeFile=id=>path.join(directory(),'notices',id+'.json')
function readResult(id){try{return JSON.parse(fs.readFileSync(noticeFile(id),'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}}
async function fetchResult(id,{key,fetcher=fetch,now=Date.now()}){
 const m=/^([A-Z0-9]+)-(\d{3})$/.exec(id);if(!m)throw Error('공고번호 형식이 아닙니다.')
 const [,number,order]=m,mine=r=>r.bidNtceNo===number&&String(r.bidNtceOrd).padStart(3,'0')===order
 const prices=await fetchAll('getOpengResultListInfoCnstwkPreparPcDetail',{inqryDiv:'2',bidNtceNo:number},{key,fetcher,
  idOf:r=>[r.bidNtceNo,r.bidNtceOrd,r.bidClsfcNo,r.rbidNo,r.compnoRsrvtnPrceSno].join('-')})
 const ranks=await fetchAll('getOpengResultListInfoOpengCompt',{bidNtceNo:number,bidNtceOrd:order},{key,fetcher,
  idOf:r=>[r.bidNtceNo,r.bidNtceOrd,r.bidClsfcNo,r.rbidNo,r.opengRank,r.prcbdrBizno].join('-'),
  pick:({prcbdrCeoNm,...r})=>r})
 const reserve=prices.rows.filter(mine),ranking=ranks.rows.filter(mine)
 const plans=[...new Set(reserve.map(r=>r.plnprc).filter(Boolean))]
 const result={id,fetchedAt:new Date(now).toISOString(),requests:prices.requests+ranks.requests,
  plannedPrice:plans.length===1?Number(plans[0]):null,baseAmount:reserve[0]?.bssamt?Number(reserve[0].bssamt):null,
  reserve:reserve.map(r=>({sno:Number(r.compnoRsrvtnPrceSno),price:Number(r.bsisPlnprc),drawn:r.drwtYn==='Y',drawCount:Number(r.drwtNum)})),
  netCost:reserve[0]?.PrearngPrcePurcnstcst||null,ranking}
 // 예비가격이 없거나 순위가 비면 아직 확정 전일 수 있어 저장하지 않는다.
 const complete=Boolean(result.plannedPrice&&ranking.length)
 // 빈 결과는 같은 공고를 매일 다시 부르지 않도록 시도 기록만 남긴다(축적은 7일 뒤, 최대 3회 재시도).
 const saved=complete?result:{id,fetchedAt:result.fetchedAt,incomplete:true,tries:(readResult(id)?.tries||0)+1}
 await fsp.mkdir(path.dirname(noticeFile(id)),{recursive:true,mode:0o700})
 const tmp=noticeFile(id)+'.'+randomUUID()+'.tmp';await fsp.writeFile(tmp,JSON.stringify(saved),{mode:0o600});await fsp.rename(tmp,noticeFile(id))
 return {...result,saved:complete}
}

async function save(key,value){
 await fsp.mkdir(directory(),{recursive:true,mode:0o700})
 const tmp=file(key)+'.'+randomUUID()+'.tmp'
 await fsp.writeFile(tmp,JSON.stringify(value),{mode:0o600});await fsp.rename(tmp,file(key))
}

// 필요한 창만 받는다. 한 창이라도 실패하면 거기서 멈추고, 이미 저장한 다른 창과 그 창의 이전 저장본은 그대로 둔다.
async function collect({key,weeks=13,now=Date.now(),fetcher=fetch,onProgress=()=>{}}={}){
 const done=[]
 for(const w of windows(now,weeks)){
  const saved=read(w.key)
  if(!due(w,saved,now)){onProgress({key:w.key,skipped:true,count:saved.totalCount});continue}
  const next=await fetchWindow({key,start:w.start,end:w.end,fetcher,now})
  next.closed=Date.parse(next.fetchedAt)>w.end+DAY
  await save(w.key,next);done.push(w.key);onProgress({key:w.key,count:next.totalCount,requests:next.requests})
 }
 return done
}
function all(){
 let names=[];try{names=fs.readdirSync(directory()).filter(n=>/^\d{4}-\d\d-\d\d\.json$/.test(n))}catch(e){if(e.code!=='ENOENT')throw e}
 return names.sort().map(n=>read(n.slice(0,-5)))
}
const usedToday=()=>Object.entries(usage.summary().operations).filter(([op])=>SERVICE.test(op)).reduce((sum,[,o])=>sum+o.requests,0)
module.exports={collect,fetchWindow,fetchResult,readResult,windows,due,all,usedToday,dailyLimit,totalLimit,OPERATION}
