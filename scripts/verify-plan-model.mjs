// 예정가격 분포 모델을 저장된 개찰 결과와 대조한다(호출 0회).
//  1) 구조: 범위 ±3% 공고의 예비가격 15개가 "아래 8 / 위 7, 등분 구간마다 1개" 규칙에 맞는지
//  2) 추첨: 실제 예비가격 15개의 1,365개 조합 평균 중 실제 예정가격의 백분위가 고르게 퍼지는지
//  3) 전체 모델: 각 공고 범위로 시뮬레이션한 사정률 분포 안에서 실제 사정률의 백분위가 고르게 퍼지는지
// 백분위가 고르면 10~90% 구간에 약 80%, 25~75% 구간에 약 50%가 들어가야 한다.
import {readdirSync} from 'node:fs'
import data from '../lib/data.cjs'
import awards from '../lib/awards.cjs'
import eligibility from '../eligibility.js'
const model=eligibility.planPrice
const {read}=data.reader(),num=v=>Number(String(v??'').replace(/[+%,\s]/g,''))
let ids=[];try{ids=readdirSync((process.env.BIDPILOT_AWARDS_DIR||'data/cache/awards')+'/notices').map(f=>f.slice(0,-5))}catch{}
const rows=[]
for(const id of ids){
 const r=awards.readResult(id),a=read(id)?.details?.amounts?.rows?.[0]
 if(!r?.plannedPrice||!r.baseAmount||r.reserve.length!==15||!a)continue
 const lo=num(a.rsrvtnPrceRngBgnRate),hi=num(a.rsrvtnPrceRngEndRate);if(!(lo<hi))continue
 const pct=r.reserve.map(x=>(x.price/r.baseAmount-1)*100).sort((x,y)=>x-y)
 let fits=null
 // 경계 오차 0.01%p 허용: 1건(R26BK01904797)이 구간 경계보다 0.0006%p(약 600원) 아래였다.
 if(lo===-3&&hi===3){const e=0.01,below=pct.filter(p=>p<0),above=pct.filter(p=>p>=0);fits=below.length===8&&below.every((p,i)=>p>=-3+i*3/8-e&&p<=-3+(i+1)*3/8+e)&&above.every((p,i)=>p>=i*3/7-e&&p<=(i+1)*3/7+e)}
 const draw=model.drawPercentile(r.reserve.map(x=>x.price),r.plannedPrice)
 const sim=model.simulate({lo,hi,runs:20000,seed:rows.length+1}),ratio=r.plannedPrice/r.baseAmount*100
 const whole=(sim.ratios.filter(x=>x<ratio).length+0.5)/sim.ratios.length
 rows.push({id,range:lo+'~'+hi,fits,draw,whole})
}
const cover=(list,a,b)=>list.filter(p=>p>=a&&p<=b).length
const report=key=>{const list=rows.map(r=>r[key]);return {n:list.length,'10~90%':cover(list,.1,.9)+' (기대 '+Math.round(list.length*.8)+')','25~75%':cover(list,.25,.75)+' (기대 '+Math.round(list.length*.5)+')','아래 10%':cover(list,0,.1),'위 10%':cover(list,.9,1)}}
const triple=rows.filter(r=>r.fits!==null)
console.log(JSON.stringify({notices:rows.length,structure:{checked:triple.length,fits:triple.filter(r=>r.fits).length},draw:report('draw'),model:report('whole'),ranges:Object.fromEntries([...new Set(rows.map(r=>r.range))].map(k=>[k,rows.filter(r=>r.range===k).length]))},null,1))
if(triple.some(r=>!r.fits))process.exitCode=1
