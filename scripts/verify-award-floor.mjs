// 마감·낙찰된 공고에서 우리 하한 금액 계산(eligibility.bidFloor)을 실제 낙찰금액과 대조한다.
// 기본은 저장값만 사용(호출 0). --fetch N 이면 기초금액이 없는 낙찰 공고 N건까지 기초금액 API만 1회씩 불러 저장한다.
import data from '../lib/data.cjs'
import stats from '../lib/award-stats.cjs'
import results from '../lib/award-results.cjs'
import eligibility from '../eligibility.js'
import awards from '../lib/awards.cjs'
const arg=name=>{const i=process.argv.indexOf(name);return i>0?Number(process.argv[i+1]):0}
const budget=arg('--fetch'),resultBudget=arg('--results')
if(![budget,resultBudget].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100)){console.error('--fetch, --results 는 0~100'),process.exit(1)}
let {notices,read}=data.reader()
const awarded=[...stats.results(notices).values()].filter(r=>/^(적격심사제|소액수의견적)/.test(r.method))
// 적격심사 먼저, 그다음 최근 개찰 순
awarded.sort((a,b)=>(/^적격/.test(b.method)-/^적격/.test(a.method))||String(b.openedAt).localeCompare(a.openedAt))
let fetched=0
for(const r of awarded){
 if(fetched>=budget)break
 const n=read(r.id);if(n.details?.amounts)continue
 await results.loadAmounts(n,{key:process.env.DATA_GO_KR_SERVICE_KEY});fetched++
}
if(fetched)({read}=data.reader())
// --results N: 하한을 계산할 수 있는 낙찰 공고 중 개찰 결과가 없는 N건만 예비가격 상세·개찰순위를 받는다(공고당 2회 이상).
let resultCalls=0,resultsFetched=0
for(const r of awarded){
 if(resultsFetched>=resultBudget)break
 if(awards.readResult(r.id)||!eligibility.bidFloor(read(r.id)).floors)continue
 const got=await awards.fetchResult(r.id,{key:process.env.DATA_GO_KR_SERVICE_KEY});resultCalls+=got.requests;resultsFetched++
 if(!got.saved)console.log(r.id+': 예비가격 또는 개찰순위가 비어 저장하지 않음')
}
const rows=[]
for(const r of awarded){
 const n=read(r.id),f=eligibility.bidFloor(n)
 if(!f.floors){if(n.details?.amounts)rows.push({id:r.id,method:r.method,reason:f.reason});continue}
 const result=awards.readResult(r.id),exact=result?.plannedPrice
 const planned=exact||r.plannedPrice,floor=f.floorAt(planned)
 // 정확한 예정가격이 없으면 낙찰률이 소수 셋째 자리로 반올림돼 생기는 오차를 허용한다.
 const slack=exact?0:Math.ceil(r.amount/r.rate**2*0.0005*100)+1
 const row={id:r.id,method:r.method.split('-')[0]+(/감액/.test(r.method)?'(감액)':''),bidders:r.bidders,useA:f.useA,amount:r.amount,floor,gap:r.amount-floor,slack,exact:!!exact,
  inRange:planned>=f.prices[0]-slack*2&&planned<=f.prices[1]+slack*2,plannedOverBase:+(planned/f.base*100).toFixed(3)}
 if(exact&&result.ranking.length){
  // 나라장터 판정(비고)과 우리 하한 판정이 업체마다 같은지, 우리 하한 금액이 미달 최고액보다 크고 1순위보다 작은지 본다.
  const bids=result.ranking.map(b=>({amount:Number(b.bidprcAmt),below:b.rmrk==='낙찰하한선 미달',normal:b.rmrk==='정상'})).filter(b=>b.below||b.normal)
  row.judged=bids.length;row.mismatch=bids.filter(b=>(b.amount<floor)!==b.below).length
  const under=bids.filter(b=>b.below).map(b=>b.amount);row.maxBelow=under.length?Math.max(...under):null
  row.wouldBeLowest=(row.maxBelow===null||floor>row.maxBelow)&&floor<r.amount
 }
 rows.push(row)
}
const ok=rows.filter(x=>x.floor),bad=ok.filter(x=>x.gap<-x.slack)
const judged=ok.filter(x=>x.judged!==undefined)
console.log(JSON.stringify({apiCalls:fetched,resultCalls,exactPlanned:ok.filter(x=>x.exact).length,rankingChecked:judged.length,bidsJudged:judged.reduce((s,x)=>s+x.judged,0),judgeMismatch:judged.reduce((s,x)=>s+x.mismatch,0),floorWouldBeLowest:judged.filter(x=>x.wouldBeLowest).length,compared:ok.length,notComputed:rows.filter(x=>x.reason).map(x=>x.id+' '+x.reason),belowOurFloor:bad.length,outOfPriceRange:ok.filter(x=>!x.inRange).length},null,1))
for(const x of ok)console.log([x.id,x.method,'참가',x.bidders,'A',x.useA?'Y':'N','낙찰',x.amount,'우리하한',x.floor,'차이',x.gap,'(오차±'+x.slack+')','사정률',x.plannedOverBase,x.exact?'정확':'역산',x.judged!==undefined?'판정불일치 '+x.mismatch+'/'+x.judged+' 미달최고 '+x.maxBelow+' 하한이1순위보다낮음 '+x.wouldBeLowest:''].join(' '))
if(bad.length||judged.some(x=>x.mismatch))process.exitCode=1
