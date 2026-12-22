// 저장된 낙찰 목록(awards.cjs)과 저장 공고를 공고번호·차수로 묶어 "비슷한 과거 공고"의 실제 낙찰률을 요약한다.
// 저장값만 읽는다. 외부 API 호출 없음. 낙찰률 = 낙찰금액 ÷ 예정가격 이므로 예정가격 = 낙찰금액 ÷ 낙찰률.
const fs=require('node:fs'),path=require('node:path')
const awards=require('./awards.cjs')
let cache=null
function signature(notices){
 const dir=process.env.BIDPILOT_AWARDS_DIR||path.join(process.env.BIDPILOT_CACHE_DIR||'data/cache','awards')
 let names=[];try{names=fs.readdirSync(dir).filter(n=>n.endsWith('.json')).map(n=>n+':'+fs.statSync(path.join(dir,n)).mtimeMs)}catch(e){if(e.code!=='ENOENT')throw e}
 // 개찰 결과 폴더(원자적 rename이라 파일 교체도 폴더 mtime을 바꾼다)·상세 저장값·수집본 시각이 바뀌면 다시 계산한다.
 const mtime=file=>{try{return fs.statSync(file).mtimeMs}catch(e){if(e.code==='ENOENT')return 0;throw e}}
 const {overlayFile}=require('./data.cjs')
 return names.join('|')+'#'+notices.length+'#'+mtime(path.join(dir,'notices'))+'#'+mtime(overlayFile())+'#'+(notices[0]?.id||'')+'#'+(notices.at(-1)?.id||'')
}
// 개찰 결과를 받아 둔 공고에서 "1순위 낙찰금액 − 우리 하한 금액"(정확한 예정가격 기준)을 참가업체 수 구간별로 묶는다.
// 기초금액·A값은 수집본 또는 상세 저장값(notice-overlays)에서 읽는다. 하한을 계산할 수 없는 공고는 빠진다.
const BUCKETS=[[0,50,'50곳 미만'],[50,200,'50~200곳'],[200,500,'200~500곳'],[500,Infinity,'500곳 이상']]
function floorsFor(notices){
 const {bidFloor}=require('../eligibility.js'),{publicNotice}=require('./notice-view.cjs'),{overlayFile}=require('./data.cjs')
 let overlays={};try{overlays=JSON.parse(fs.readFileSync(overlayFile(),'utf8'))}catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e}
 const byId=new Map(notices.map(n=>[n.id,n]))
 return id=>byId.has(id)?bidFloor(publicNotice(byId.get(id),overlays[id],{full:true})):{}
}
function floorGaps(notices,map){
 const floorOf=floorsFor(notices),cases=[],ratios=[],assessed=[]
 for(const r of map.values()){
  const result=awards.readResult(r.id);if(!result?.plannedPrice)continue
  const f=floorOf(r.id);if(!f.floorAt)continue
  // 경쟁 업체 모델: 투찰금액 ÷ (예정가격 = 기초금액일 때 하한). 금액표기착오 등 판정 외 투찰은 뺀다.
  const f0=f.floorAt(f.base)
  assessed.push(result.plannedPrice/f.base*100) // 실제 사정률(예정가격 ÷ 기초금액)
  for(const b of result.ranking)if(['정상','낙찰하한선 미달','예가초과'].includes(b.rmrk))ratios.push(Number(b.bidprcAmt)/f0)
  const gap=r.amount-f.floorAt(result.plannedPrice);if(gap<0)continue // 하한 계산이 어긋난 공고는 통계에 넣지 않는다(verify:award-floor가 잡는다).
  cases.push({bidders:result.ranking.length,gap,share:gap/result.plannedPrice*100})
 }
 ratios.sort((a,b)=>a-b)
 const competitors=ratios.length?{bids:ratios.length,notices:cases.length,quantiles:Array.from({length:201},(_,i)=>+ratios[Math.min(ratios.length-1,Math.round(i/200*(ratios.length-1)))].toFixed(6))}:null
 const buckets=BUCKETS.map(([lo,hi,label])=>{const c=cases.filter(x=>x.bidders>=lo&&x.bidders<hi);return {label,lo,hi,count:c.length,gap:spreadRaw(c.map(x=>x.gap)),share:spreadRaw(c.map(x=>x.share)),max:c.length?Math.max(...c.map(x=>x.gap)):null}})
 return {buckets,competitors,assessment:assessed.length?{count:assessed.length,...spread(assessed)}:null}
}
const num=v=>{const n=Number(String(v??'').replaceAll(',',''));return v!==''&&v!==null&&v!==undefined&&Number.isFinite(n)?n:null}
const rate=v=>{const n=num(v);return n!==null&&n>=50&&n<=100?n:null}
function results(notices){
 const sig=signature(notices);if(cache?.sig===sig)return cache.map
 const by=new Map();for(const w of awards.all())for(const r of w.rows)by.set(r.bidNtceNo+'-'+r.bidNtceOrd,r)
 const map=new Map()
 for(const n of notices){
  const a=by.get(n.id);if(!a||n.supersededBy)continue
  const awardRate=num(a.sucsfbidRate),amount=num(a.sucsfbidAmt)
  if(!(awardRate>0))continue
  map.set(n.id,{id:n.id,title:n.title,org:n.org,url:n.url,method:n.raw?.sucsfbidMthdNm||'',floorRate:rate(n.raw?.sucsfbidLwltRate),
   rate:awardRate,amount,bidders:num(a.prtcptCnum),openedAt:a.rlOpengDt||'',winner:a.bidwinnrNm||'',
   plannedPrice:amount>0?Math.round(amount/awardRate*100):null,plannedExact:false})
 }
 cache={sig,map,gaps:null,list:null};return map
}
const pct=(list,p)=>{const a=list.filter(Number.isFinite).sort((x,y)=>x-y);return a.length?a[Math.min(a.length-1,Math.floor(p*a.length))]:null}
const r3=v=>v===null?null:Math.round(v*1000)/1000
const spreadRaw=list=>({p10:pct(list,.1),median:pct(list,.5),p90:pct(list,.9)})
const spread=list=>({p10:r3(pct(list,.1)),median:r3(pct(list,.5)),p90:r3(pct(list,.9))})
function summarize(label,rows){
 const gaps=rows.filter(r=>r.floorRate!==null).map(r=>r.rate-r.floorRate)
 return {label,count:rows.length,rate:spread(rows.map(r=>r.rate)),gap:gaps.length?{...spread(gaps),count:gaps.length,below:gaps.filter(g=>g<0).length}:null,
  bidders:spread(rows.map(r=>r.bidders)),recent:[...rows].sort((a,b)=>String(b.openedAt).localeCompare(a.openedAt)).slice(0,5)}
}
// 같은 낙찰자 결정방법(구간 포함 원문 그대로)과, 표본이 적을 때를 위해 같은 방법 계열 전체를 함께 준다.
function forNotice(notice,notices){
 const map=results(notices),method=notice.raw?.sucsfbidMthdNm||notice.awardMethod||''
 const others=[...map.values()].filter(r=>r.id!==notice.id)
 const groups=[]
 if(method){
  const exact=others.filter(r=>r.method===method);groups.push(summarize('같은 낙찰자 결정방법·구간',exact))
  const family=method.split('-')[0]
  if(family!==method){const wide=others.filter(r=>r.method.split('-')[0]===family);if(wide.length>exact.length)groups.push(summarize('같은 결정방법 계열 전체 ('+family+')',wide))}
 }
 const stored=awards.all();const last=stored.at(-1),range=stored.length?{start:stored[0].start,end:[last.end,last.fetchedAt].sort()[0]}:null
 // 개찰 결과(예비가격 상세)를 받아 둔 공고는 정확한 예정가격을 쓴다.
 const own=map.get(notice.id),result=own&&awards.readResult(notice.id),self=own&&(result?.plannedPrice?{...own,plannedPrice:result.plannedPrice,plannedExact:true,baseAmount:result.baseAmount??null,bidCount:result.ranking.length,belowFloor:result.ranking.filter(b=>b.rmrk==='낙찰하한선 미달').length}:own)
 if(!cache.gaps)cache.gaps=floorGaps(notices,map)
 return {groups,self:self||null,range,floorGaps:cache.gaps.buckets,competitors:cache.gaps.competitors,assessment:cache.gaps.assessment,source:'조달청 낙찰정보서비스 낙찰 목록 중 저장 공고와 공고번호·차수가 같은 건'}
}
// 목록 카드용: 낙찰자 결정방법(구간 포함)별 과거 참가업체 중앙값과, 그 업체 수일 때 가격 1순위 최고 확률.
// 최고 확률은 업체 투찰을 하한 대비 비율로 정규화한 모델이라 금액 규모와 거의 무관하므로, 기준 하한(기초금액 1억·±3%·A값 없음)으로 한 번 계산한 표를 보간해 쓴다.
const GRID=[1,2,3,5,7,10,15,20,30,50,70,100,150,200,300,500,700,1000,1500,2000]
function median(list){const a=list.filter(Number.isFinite).sort((x,y)=>x-y);return a.length?a[Math.floor(a.length/2)]:null}
function listCompetition(notices){
 const map=results(notices)
 if(cache.list)return cache.list
 if(!cache.gaps)cache.gaps=floorGaps(notices,map)
 const exact=new Map(),family=new Map(),add=(m,k,v)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(v)}
 for(const r of map.values())if(r.method&&Number.isFinite(r.bidders)){add(exact,r.method,r.bidders);add(family,r.method.split('-')[0],r.bidders)}
 let table=null
 const quantiles=cache.gaps.competitors?.quantiles
 if(quantiles){
  const {bidFloor,planPrice}=require('../eligibility.js')
  const f=bidFloor({lowerRate:'89.745',details:{amounts:{rows:[{bssamt:'100000000',rsrvtnPrceRngBgnRate:'-3',rsrvtnPrceRngEndRate:'+3',bidPrceCalclAYn:'N'}]}}})
  table=GRID.map(n=>[n,planPrice.winCurve(f,{quantiles,bidders:n,runs:2000}).best.win])
 }
 const summarize=m=>new Map([...m].map(([k,v])=>[k,{bidders:median(v),sample:v.length}]))
 cache.list={exact:summarize(exact),family:summarize(family),table,proxy:lowestProxy()}
 return cache.list
}
// 최저가낙찰제 추정 분류: 낙찰 목록에는 결정방법이 없어, 대학·산학협력단 발주이면서 낙찰률 85% 미만(하한율 방식으로는 나올 수 없는 값)인 낙찰을
// 하한 없는 방식으로 본다. 85% 이상으로 끝난 최저가 공고는 빠지므로 낙찰률이 낮게 치우칠 수 있다. 2026-12-22 개찰순위 3건 확인(9~27곳, 1순위가 낙찰되지 않은 사례 1건).
const PROXY_ORG=/대학|산학협력/
function lowestProxy(){
 const rows=[];for(const w of awards.all())for(const r of w.rows){const rt=num(r.sucsfbidRate),b=num(r.prtcptCnum);if(PROXY_ORG.test(r.dminsttNm||'')&&rt>0&&rt<85&&b>0)rows.push({rate:rt,bidders:b})}
 return rows.length?{sample:rows.length,bidders:spreadRaw(rows.map(r=>r.bidders)),rate:spread(rows.map(r=>r.rate))}:null
}
// 참가업체 수 사이를 로그 축으로 선형 보간한다.
function winAt(table,n){
 if(!table||!(n>0))return null
 if(n<=table[0][0])return table[0][1];if(n>=table.at(-1)[0])return table.at(-1)[1]
 const i=table.findIndex(([k])=>k>=n),[a,pa]=table[i-1],[b,pb]=table[i],t=(Math.log(n)-Math.log(a))/(Math.log(b)-Math.log(a))
 return pa+(pb-pa)*t
}
function competitionFor(notice,list){
 const method=notice.raw?.sucsfbidMthdNm||''
 const floorRate=rate(notice.raw?.sucsfbidLwltRate)
 if(!method)return null
 const own=list.exact.get(method),wide=list.family.get(method.split('-')[0])
 const pick=own?.sample>=3?{...own,scope:'같은 결정방법·구간'}:wide?.sample>=3?{...wide,scope:'같은 결정방법 계열'}:null
 if(!pick){
  const p=list.proxy
  if(/^최저가낙찰제/.test(method)&&PROXY_ORG.test(notice.org||'')&&p?.sample>=3)return {bidders:p.bidders.median,sample:p.sample,scope:'추정 분류(대학·산학협력단 발주, 낙찰률 85% 미만 낙찰)',win:null,proxy:p}
  return null
 }
 return {bidders:pick.bidders,sample:pick.sample,scope:pick.scope,win:floorRate!==null?winAt(list.table,pick.bidders):null}
}
// 우리 회사 과거 투찰 복기: 저장된 개찰 결과에서 사업자번호로 찾는다. 외부 호출 없음.
function companyBids(bizno,notices){
 const no=String(bizno||'').replaceAll('-','');if(!/^\d{10}$/.test(no))return {status:400,body:{error:'사업자등록번호 10자리가 필요합니다.'}}
 const map=results(notices),floorOf=floorsFor(notices),bids=[];let checked=0
 for(const r of map.values()){
  const result=awards.readResult(r.id);if(!result?.ranking)continue
  checked++
  const me=result.ranking.find(b=>b.prcbdrBizno===no);if(!me)continue
  const amount=num(me.bidprcAmt),f=floorOf(r.id),floor=f.floorAt&&result.plannedPrice?f.floorAt(result.plannedPrice):null
  const ranked=result.ranking.filter(b=>num(b.opengRank)!==null),place=num(me.opengRank)
  bids.push({id:r.id,title:r.title,org:r.org,url:r.url,method:r.method,openedAt:r.openedAt,bidders:result.ranking.length,
   amount,rank:place,ranked:ranked.length,remark:me.rmrk||'',won:place===1,winner:r.amount,plannedPrice:result.plannedPrice??null,baseAmount:result.baseAmount??null,floor,
   overWinner:amount!==null&&r.amount!==null?amount-r.amount:null,overFloor:amount!==null&&floor!==null?amount-floor:null,
   ofBase:amount!==null&&result.baseAmount?amount/result.baseAmount*100:null,ofPlanned:amount!==null&&result.plannedPrice?amount/result.plannedPrice*100:null})
 }
 bids.sort((a,b)=>String(b.openedAt).localeCompare(String(a.openedAt)))
 return {status:200,body:{businessNumber:no,checked,bids,wins:bids.filter(b=>b.won).length,ofBase:spread(bids.map(b=>b.ofBase).filter(v=>v!==null)),overFloor:spreadRaw(bids.map(b=>b.overFloor).filter(v=>v!==null))}}
}
module.exports={companyBids,forNotice,results,listCompetition,competitionFor,winAt}
