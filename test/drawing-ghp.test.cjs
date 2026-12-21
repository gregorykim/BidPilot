const {test}=require('node:test'),assert=require('node:assert/strict'),fixture=require('../docs/validation/cau-ghp-improved-2026-12-21.json'),{splitSections,revisionRegions}=require('../lib/drawing-sections.cjs'),{evidenceFor,readSection}=require('../lib/drawing-ghp.cjs'),{reconcile}=require('../lib/drawing-reconcile.cjs'),identity=require('../lib/drawing-identity.cjs')
const run=(items=fixture.billItems,pages=fixture.pages)=>reconcile(pages,items,{title:fixture.title})
test('실제 회전 PDF의 변경전후와 GHP 표를 분리해 변경후 실외기 1대·실내기 13대만 집계',()=>{
 const {geometry,layout}=fixture.page2Source;assert.deepEqual(layout.originalDimensions,[842,1191]);assert.equal(layout.width,1191);assert.equal(layout.height,842)
 const p=splitSections(geometry,layout,{revision:'unknown'});assert.equal(p.regions.length,2);assert.ok(p.regions[1].bbox[1]>.49&&p.regions[1].bbox[1]<.51);assert.deepEqual(p.sections.map(s=>s.family),['ghp_outdoor','ghp_indoor']);assert.ok(p.sections.every(s=>s.revision==='after'))
 const rows=evidenceFor(p.sections[1],layout).filter(r=>r.models.length);assert.equal(rows.length,6);assert.deepEqual(rows.map(r=>r.quantity),[4,5,null,4,null,null]);assert.equal(rows[1].coolingKw,7.2);assert.equal(rows[1].heatingKw,8.1)
 const findings=run().findings;assert.equal(findings.filter(f=>f.references[0]?.attributes?.family==='ghp_indoor').reduce((s,f)=>s+(f.drawingQuantity??0),0),13);assert.equal(findings.filter(f=>f.references[0]?.attributes?.family==='ghp_outdoor').reduce((s,f)=>s+(f.drawingQuantity??0),0),1)
 assert.ok(findings.flatMap(f=>f.references).filter(r=>r.quantity!==null).every(r=>r.region.revision==='after'))
})
test('실제 중앙대 모델 정확 일치 두 종류를 연결하고 수량 변경·삭제 각각 2건을 탐지',()=>{
 for(const c of fixture.manualCases){const item=fixture.billItems.find(i=>i.source.location===c.location),forModel=r=>r.findings.find(f=>f.references.some(o=>o.attributes?.model===c.model)),b=forModel(run());assert.equal(b.billSources.length,1);assert.equal(b.billSources[0].source.location,c.location);assert.equal(b.drawingQuantity,c.quantity);assert.equal(b.candidateSources.length,0)
 const changed=fixture.billItems.map(i=>i.id===item.id?{...i,quantity:c.quantity+1}:i),diff=forModel(run(changed)),gone=forModel(run(fixture.billItems.filter(i=>i.id!==item.id)));assert.equal(diff.status,'수량 차이 후보');assert.equal(diff.delta,-1);assert.equal(gone.status,'내역 누락 후보');assert.equal(gone.matchedItemIds.length,0)}
 assert.equal(fixture.billItems.find(i=>i.source.location==='내역서_GHP!D17').quantity,5)
})
test('대시 수량은 0이나 설치 개수로 채우지 않고 다른 모델은 억지로 연결하지 않음',()=>{
 const result=run(),rows=result.findings.filter(f=>f.references.some(o=>o.quantityMark==='dash'));assert.equal(rows.length,3);assert.ok(rows.every(f=>f.drawingQuantity===null&&f.status==='수량 미확인'))
 const mismatch=result.findings.find(f=>f.references.some(o=>o.attributes?.model==='AM052BN4DBH1'));assert.equal(mismatch.matchedItemIds.length,0);assert.match(mismatch.specStatus,/모델/);assert.ok(mismatch.candidateSources.some(s=>s.spec==='AM052BN1PBH1'))
 assert.equal(identity.score({family:'ghp_indoor',model:'A123456',coolingKw:7.2,heatingKw:8.1},{family:'ghp_indoor',model:'A123457',coolingKw:7.2,heatingKw:8.1}),null)
 assert.equal(identity.score({family:'ghp_indoor',model:'A123456',coolingKw:7.2,heatingKw:8.1},{family:'ghp_indoor',model:'A123456',coolingKw:10,heatingKw:8.1}).exact,false)
})
test('좌우 변경전후 구역과 모호한 표지는 판본 미확인으로 남김',()=>{
 const b=(text,bbox)=>({text,bbox});const regions=revisionRegions([b('변경전',[.2,.1,.3,.15]),b('변경후',[.7,.1,.8,.15])],{});assert.equal(regions[0].bbox[2],regions[1].bbox[0]);assert.equal(regions[0].revision,'before');assert.equal(regions[1].revision,'after')
 const reversed=revisionRegions([b('변경후',[.2,.1,.3,.15]),b('변경전',[.2,.6,.3,.65])],{});assert.equal(reversed[1].bbox[1],0);assert.equal(reversed[0].bbox[3],1)
 const unclear=revisionRegions([b('변경전',[.1,.1,.2,.15]),b('변경후',[.7,.7,.8,.75])],{});assert.equal(unclear[0].revision,'unknown')
})
test('이미지 판독끼리 일치해도 PDF 모델명·수량 열과 다르면 수량을 보류',async()=>{
 const box=(x,y)=>[x-.01,y-.01,x+.01,y+.01],lines=[{text:'수량',bbox:box(.2,.15)},{text:'모델명',bbox:box(.35,.15)},{text:'냉방능력',bbox:box(.5,.15)},{text:'난방능력',bbox:box(.6,.15)}]
 for(const [model,y,q] of [['ZX072ABCDE',.25,'1'],['ZX100ABCDE',.35,'2'],['ZX130ABCDE',.45,'-']])lines.push({text:model,bbox:box(.35,y)},{text:q,bbox:box(.2,y)},{text:'7.2',bbox:box(.5,y)},{text:'8.1',bbox:box(.6,y)})
 lines.push({text:'합계',bbox:box(.1,.55)},{text:'3',bbox:box(.2,.55)})
 const table={id:'t',family:'ghp_indoor',revision:'after',regionId:'after',caption:'GHP 실내기',bbox:[.05,.1,.9,.6],rows:[[.05,.1,.9,.2],[.05,.2,.9,.3],[.05,.3,.9,.4],[.05,.4,.9,.5],[.05,.5,.9,.6]]};let wrong=false,calls=0
 const options={env:{LLM_MODEL:'test'},crop:async()=>'/unused',ask:async(k,p,images,ctx)=>{calls++;assert.equal(ctx.billItems,undefined);assert.ok(ctx.sourceRows.every(r=>r.text.includes('ZX')));return {value:{rows:ctx.rows.map(row=>({row,family:'ghp_indoor',tag:'IU-'+row,model:row===1?(wrong?'ZX072ABCDF':'ZX072ABCDE'):row===2?'ZX100ABCDE':'ZX130ABCDE',quantity:row===1?1:row===2?(wrong?3:2):wrong?0:null,quantityMark:row===3&&!wrong?'dash':'number',coolingKw:7.2,heatingKw:8.1}))}}}}
 const good=await readSection({sha256:'sha',id:'f',name:'도면'},2,table,{},{kind:'schedule',discipline:'mechanical'},{lines},options);assert.equal(good.totals.matches,true);assert.equal(good.incomplete,false);assert.deepEqual(good.observations.map(o=>o.quantity),[1,2,null]);assert.equal(calls,2)
 wrong=true;const bad=await readSection({sha256:'sha',id:'f',name:'도면'},2,table,{},{kind:'schedule',discipline:'mechanical'},{lines},options);assert.ok(bad.observations.every(o=>o.quantity===null));assert.equal(bad.incomplete,true);assert.equal(bad.totals.matches,false)
})
test('GHP 일람표가 다른 페이지에서 기기번호 표기만 바뀌어 반복돼도 수량을 두 번 세지 않음',()=>{
 const copy=structuredClone(fixture.pages.find(p=>p.page===2));copy.page=9;copy.result.page=9;for(const o of copy.result.observations){o.page=9;o.tags=['다른표기-'+o.tags.join('-')]}
 const result=run(fixture.billItems,[...fixture.pages,copy]);assert.equal(result.findings.filter(f=>f.references[0]?.attributes?.family==='ghp_indoor').reduce((s,f)=>s+(f.drawingQuantity??0),0),13)
 const conflicting=structuredClone(copy);conflicting.result.observations.find(o=>o.attributes.model==='AM072BN4DBH1').quantity=6
 const changed=run(fixture.billItems,[...fixture.pages,conflicting]);assert.equal(changed.findings.find(f=>f.references.some(o=>o.attributes?.model==='AM072BN4DBH1')).drawingQuantity,null)
})
