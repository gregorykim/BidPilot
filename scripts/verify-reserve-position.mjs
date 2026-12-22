// 예정가격(탈락선)이 분포의 어디에 떨어지는지 미리 알 단서가 있는지 저장된 개찰 결과로 검사한다(호출 0회).
//  1) 추첨 구조: 추첨된 4개가 업체들이 가장 많이 고른 번호 4개인지, 번호와 예비가격 순위가 무관한지
//  2) 위치 치우침: 실제 탈락선의 모델 분포 내 위치(0~1)가 공고 특성별로 0.5에서 벗어나는지
//  3) 고정 위치 전략: 모델 하한 분포의 q 분위 금액으로 썼다면 실제 경쟁 투찰 대비 1순위가 몇 건이었는지
// 2026-12-22 43건 결과는 "단서 없음"(docs/STATUS.md). 추첨 구조가 어긋나면 실패(exit 1), 치우침이 3 표준오차 이상이면 경고만 한다.
import {readdirSync} from 'node:fs'
import data from '../lib/data.cjs'
import awards from '../lib/awards.cjs'
import eligibility from '../eligibility.js'
const {read}=data.reader(),model=eligibility.planPrice,VALID=['정상','낙찰하한선 미달','예가초과']
let ids=[];try{ids=readdirSync((process.env.BIDPILOT_AWARDS_DIR||'data/cache/awards')+'/notices').map(f=>f.slice(0,-5))}catch{}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length
function spearman(a,b){
 const rank=v=>{const r=[];[...v].map((x,i)=>[x,i]).sort((p,q)=>p[0]-q[0]).forEach(([,i],k)=>{r[i]=k});return r}
 const A=rank(a),B=rank(b),m=(a.length-1)/2;let num=0,da=0,db=0
 for(let i=0;i<a.length;i++){num+=(A[i]-m)*(B[i]-m);da+=(A[i]-m)**2;db+=(B[i]-m)**2}
 return num/Math.sqrt(da*db)
}
const results=ids.map(id=>awards.readResult(id)).filter(r=>r?.reserve?.length===15&&r.plannedPrice)
// 1) 추첨 구조
let topFour=0;const correlations=[]
for(const r of results){
 const cut=[...r.reserve].sort((a,b)=>b.drawCount-a.drawCount)[3].drawCount
 if(r.reserve.filter(x=>x.drawn).every(x=>x.drawCount>=cut))topFour++
 correlations.push(spearman(r.reserve.map(x=>x.sno),r.reserve.map(x=>x.price)))
}
// 2)·3) 탈락선 위치와 고정 위치 전략
const cases=[]
for(const r of results){
 const n=read(r.id);if(!n)continue
 const f=eligibility.bidFloor(n);if(!f.floorAt)continue
 const sim=model.simulate({lo:f.lo,hi:f.hi,runs:20000,seed:7}),F=Array.from(sim.ratios,x=>f.floorAt(Math.floor(f.base*x/100))).sort((a,b)=>a-b)
 const actual=f.floorAt(r.plannedPrice),valid=r.ranking.map(b=>Number(b.bidprcAmt)).filter((b,i)=>VALID.includes(r.ranking[i].rmrk)&&b>=actual&&b<=r.plannedPrice).sort((a,b)=>a-b)
 cases.push({small:/소액/.test(n.awardMethod||''),range:f.hi-f.lo,base:f.base,bidders:r.ranking.length,org:n.org||'',F,actual,P:r.plannedPrice,winner:valid[0]??Infinity,position:F.filter(x=>x<actual).length/F.length})
}
const groups=[['전체',()=>true],['적격',c=>!c.small],['소액',c=>c.small],['±2%',c=>c.range===4],['±3%',c=>c.range===6],['기초금액 3억 이상',c=>c.base>=3e8],['3억 미만',c=>c.base<3e8],['참가 400곳 이상',c=>c.bidders>=400],['400곳 미만',c=>c.bidders<400],['교육청',c=>/교육/.test(c.org)],['그 외 기관',c=>!/교육/.test(c.org)]]
const position=groups.map(([label,test])=>{const g=cases.filter(test);if(!g.length)return {label,n:0};const se=Math.sqrt(1/12/g.length),avg=mean(g.map(c=>c.position));return {label,n:g.length,mean:+avg.toFixed(3),z:+((avg-0.5)/se).toFixed(2)}})
const strategies=[0.05,0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8,0.9,0.95,0.99].map(q=>{let pass=0,win=0;for(const c of cases){const B=c.F[Math.floor(q*(c.F.length-1))];if(B>=c.actual&&B<=c.P){pass++;if(B<=c.winner)win++}}return {q,pass,win}})
const windows=cases.map(c=>Number.isFinite(c.winner)?(c.winner-c.actual)/(c.F.at(-1)-c.F[0]):null).filter(v=>v!==null).sort((a,b)=>a-b)
console.log(JSON.stringify({
 notices:results.length,
 draw:{topFourChosen:topFour+'/'+results.length,numberPriceCorrelation:+mean(correlations).toFixed(3),standardError:+(1/Math.sqrt(14*results.length)).toFixed(3)},
 position,strategies,
 winningWindowShareOfRange:{median:+(windows[windows.length>>1]*100).toFixed(3)+'%',max:+(windows.at(-1)*100).toFixed(2)+'%'}
},null,1))
if(topFour!==results.length){console.error('추첨된 번호가 "가장 많이 고른 4개" 규칙과 다른 공고가 있습니다.');process.exitCode=1}
const biased=position.filter(p=>Math.abs(p.z)>=3)
if(biased.length)console.error('경고: 3 표준오차 이상 치우친 구간 '+biased.map(p=>p.label+'('+p.mean+')').join(', ')+' — 표본·기간을 확인하고 재검토하세요.')
