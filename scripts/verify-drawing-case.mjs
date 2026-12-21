// Frozen real drawing observations + manually checked source rows. No network/model calls.
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url),{reconcile}=require('../lib/drawing-reconcile.cjs')
const fixture=JSON.parse(await readFile(new URL('../docs/validation/kwangshin-improved-2026-12-21.json',import.meta.url),'utf8'))
if(process.argv.slice(2).some(a=>a!=='--live'))throw Error('사용: npm run verify:drawings -- [--live]')
const live=process.argv.includes('--live')?await require('../lib/estimate-service.cjs').read(fixture.noticeId):null
if(process.argv.includes('--live')&&!live?.drawingScan)throw Error('로컬 저장 분석이 없습니다.')
const pages=live?.drawingScan.pages||fixture.pages,items=live?.items||fixture.billItems,original=JSON.stringify(items),title=fixture.title
const baseline=reconcile(pages,items,{title}),cases=[]
for(const row of fixture.manualFanRows){
 const item=items.find(i=>i.source.location===row.billLocation)
 if(!item)throw Error('수동 확인한 원래 내역 행을 찾지 못했습니다.')
 const forTag=rows=>rows.find(f=>f.references.some(r=>r.tags.includes(row.tag)))
 const base=forTag(baseline.findings)
 const changed=items.map(i=>i.id===item.id?{...i,quantity:2}:i)
 const without=items.filter(i=>i.id!==item.id)
 const diff=forTag(reconcile(pages,changed,{title}).findings),missing=forTag(reconcile(pages,without,{title}).findings)
 cases.push({tag:row.tag,expectedCell:row.billLocation,actualCell:base?.billSources[0]?.source.location,mappingCorrect:base?.billSources.length===1&&base.billSources[0].source.location===row.billLocation,originalQuantity:base?.drawingQuantity,quantityChangeDetected:diff?.status==='수량 차이 후보'&&diff.delta===-1&&diff.matchedItemIds.includes(item.id),omissionDetected:missing?.status==='내역 누락 후보'&&missing.matchedItemIds.length===0,specStatus:base?.specStatus})
}
const hood=baseline.findings.filter(f=>f.references.some(r=>r.attributes?.family==='hood'))
const checks={equipmentMappings:cases.filter(r=>r.mappingCorrect).length,quantityChanges:cases.filter(r=>r.quantityChangeDetected).length,omissions:cases.filter(r=>r.omissionDetected).length,hoodTotal:hood.every(f=>f.drawingQuantity!==null)?hood.reduce((sum,f)=>sum+f.drawingQuantity,0):null,guideFalsePositive:baseline.findings.some(f=>/공사위치|공사 위치/.test(f.name)),roofHoodFalsePositive:hood.some(f=>f.references.some(r=>r.page===9)),originalUnchanged:JSON.stringify(items)===original}
console.log(JSON.stringify({noticeId:fixture.noticeId,mode:live?'live-cache':'frozen-real-extraction',scope:'광신고 팬 일람표 9행 및 후드 일람표. 전체 공종 정확도 평가가 아님.',processing:live?{status:live.drawingScan.status,completedPages:live.drawingScan.completedPages,failedPages:live.drawingScan.failedPages}:fixture.execution,checks,cases},null,2))
if(checks.equipmentMappings!==9||checks.quantityChanges!==9||checks.omissions!==9||checks.hoodTotal!==20||checks.guideFalsePositive||checks.roofHoodFalsePositive||!checks.originalUnchanged)process.exitCode=1
