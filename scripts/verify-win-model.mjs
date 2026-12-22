// 낙찰 확률 모델을 저장된 개찰 결과로 검증한다(호출 0회). 공고마다 그 공고를 뺀 나머지로 경쟁 업체 분포를 만든다(leave-one-out).
//  1) 낙찰금액 분포: 모델이 예측한 "유효 투찰 최저가" 분포 안에서 실제 낙찰금액의 백분위(고르면 10~90%에 약 80%)
//  2) 보정: 곡선의 모든 금액에서 예측 낙찰 확률 합계 vs 실제로 그 금액이면 이겼을 횟수
//  3) 사후 대조: 곡선 최고점 금액, 기초금액 기준 하한(f0), 모델 중앙 하한으로 썼다면 이겼는지
// 경쟁 업체 수 N은 실제 참가 수를 쓴다(투찰 전에는 모르는 값이라 실제보다 유리한 조건).
import {readdirSync} from 'node:fs'
import data from '../lib/data.cjs'
import awards from '../lib/awards.cjs'
import eligibility from '../eligibility.js'
const {read}=data.reader(),model=eligibility.planPrice,VALID=['정상','낙찰하한선 미달','예가초과']
let ids=[];try{ids=readdirSync((process.env.BIDPILOT_AWARDS_DIR||'data/cache/awards')+'/notices').map(f=>f.slice(0,-5))}catch{}
const items=[]
for(const id of ids){
 const r=awards.readResult(id);if(!r?.plannedPrice)continue
 const f=eligibility.bidFloor(read(id));if(!f.floorAt)continue
 const f0=f.floorAt(f.base),bids=r.ranking.filter(b=>VALID.includes(b.rmrk)).map(b=>Number(b.bidprcAmt))
 const F=f.floorAt(r.plannedPrice),valid=bids.filter(b=>b>=F&&b<=r.plannedPrice)
 if(!valid.length)continue
 items.push({id,f,f0,bids,ratios:bids.map(b=>b/f0),P:r.plannedPrice,F,W:Math.min(...valid)})
}
const won=(B,x)=>B>=x.F&&B<=x.P&&B<x.W
const pits=[];let predicted=0,observed=0,points=0;const strategies={best:[0,0],f0:[0,0],median:[0,0]}
for(const x of items){
 const others=items.filter(y=>y!==x).flatMap(y=>y.ratios).sort((a,b)=>a-b)
 const quantiles=Array.from({length:201},(_,i)=>others[Math.round(i/200*(others.length-1))])
 const N=x.bids.length,cases=model.scenarios(x.f,{runs:2000}),ctx={cases,cdf:model.cdfFrom(quantiles),f0:x.f0,bidders:N}
 pits.push(model.winningAmountCdf(x.W-1,ctx)*0.5+model.winningAmountCdf(x.W,ctx)*0.5)
 const w=model.winCurve(x.f,{quantiles,bidders:N})
 for(const p of w.curve){predicted+=p.win;observed+=won(p.amount,x)?1:0;points++}
 const median=model.summary(x.f).floors[1]
 for(const [k,B,p] of [['best',w.best.amount,w.best.win],['f0',x.f0,model.winProbability(x.f0,ctx)],['median',median,model.winProbability(median,ctx)]]){strategies[k][0]+=p;strategies[k][1]+=won(B,x)?1:0}
}
const cover=(a,b)=>pits.filter(p=>p>=a&&p<=b).length
console.log(JSON.stringify({notices:items.length,winningAmount:{'10~90%':cover(.1,.9)+' (기대 '+Math.round(items.length*.8)+')','25~75%':cover(.25,.75)+' (기대 '+Math.round(items.length*.5)+')','아래 10%':cover(0,.1),'위 10%':cover(.9,1)},
 calibration:{curvePoints:points,predictedWins:+predicted.toFixed(2),observedWins:observed},
 strategies:Object.fromEntries(Object.entries(strategies).map(([k,[p,o]])=>[k,{predictedWins:+p.toFixed(2),observedWins:o}]))},null,1))
