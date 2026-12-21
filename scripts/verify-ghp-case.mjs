import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url),{reconcile}=require('../lib/drawing-reconcile.cjs')
const data=JSON.parse(await readFile(new URL('../docs/validation/cau-ghp-improved-2026-12-21.json',import.meta.url),'utf8'))
if(process.argv.slice(2).some(a=>a!=='--live'))throw Error('사용: npm run verify:ghp -- [--live]')
const live=process.argv.includes('--live')?await require('../lib/estimate-service.cjs').read(data.noticeId):null
if(process.argv.includes('--live')&&!live?.drawingScan)throw Error('저장된 GHP 분석이 없습니다.')
const pages=live?.drawingScan.pages||data.pages,items=live?.items||data.billItems,before=JSON.stringify(items),title=data.title
const hasModel=(f,model)=>f.references.some(r=>r.attributes?.model===model),baseline=reconcile(pages,items,{title}),cases=[]
for(const c of data.manualCases){
 const item=items.find(i=>i.source.location===c.location);if(!item)throw Error('수동 확인한 내역 행 없음')
 const base=baseline.findings.find(f=>hasModel(f,c.model)),changed=items.map(i=>i.id===item.id?{...i,quantity:c.quantity+1}:i),without=items.filter(i=>i.id!==item.id)
 const diff=reconcile(pages,changed,{title}).findings.find(f=>hasModel(f,c.model)),missing=reconcile(pages,without,{title}).findings.find(f=>hasModel(f,c.model))
 cases.push({...c,actualCell:base?.billSources[0]?.source.location,mappingCorrect:base?.billSources.length===1&&base.billSources[0].source.location===c.location,quantity:base?.drawingQuantity,quantityChangeDetected:diff?.status==='수량 차이 후보'&&diff.delta===-1&&diff.matchedItemIds.includes(item.id),omissionDetected:missing?.status==='내역 누락 후보'&&missing.matchedItemIds.length===0})
}
const ghp=baseline.findings.filter(f=>f.references.some(r=>r.attributes?.family?.startsWith('ghp_'))),observations=pages.flatMap(p=>p.result?.observations||[]).filter(o=>o.attributes?.family?.startsWith('ghp_'))
const checks={linked:cases.filter(c=>c.mappingCorrect).length,quantityChanges:cases.filter(c=>c.quantityChangeDetected).length,omissions:cases.filter(c=>c.omissionDetected).length,indoorTotal:ghp.filter(f=>f.references[0].attributes.family==='ghp_indoor').reduce((sum,f)=>sum+(f.drawingQuantity??0),0),outdoorTotal:ghp.filter(f=>f.references[0].attributes.family==='ghp_outdoor').reduce((sum,f)=>sum+(f.drawingQuantity??0),0),beforeMixedIntoQuantities:observations.some(o=>o.quantity!==null&&o.region?.revision!=='after'),dashRows:observations.filter(o=>o.quantityMark==='dash').length,dashAsInstallations:observations.some(o=>o.quantityMark==='dash'&&o.quantity!==null),modelMismatches:ghp.filter(f=>f.specStatus?.startsWith('동일 모델')).map(f=>f.references[0].attributes.model),originalUnchanged:JSON.stringify(items)===before}
console.log(JSON.stringify({noticeId:data.noticeId,mode:live?'live-cache':'frozen-real-extraction',scope:'중앙대 변경후 GHP 일람표 · 기하학적 배관 길이/면적 산출 아님',checks,cases,usage:live?.drawingScan.usage||data.usage},null,2))
if(checks.linked!==2||checks.quantityChanges!==2||checks.omissions!==2||checks.indoorTotal!==13||checks.outdoorTotal!==1||checks.beforeMixedIntoQuantities||checks.dashRows!==3||checks.dashAsInstallations||!checks.originalUnchanged)process.exitCode=1
