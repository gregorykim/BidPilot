const {test}=require('node:test'),assert=require('node:assert/strict'),fixture=require('../docs/validation/cau-ghp-holdout-2026-12-21.json'),{assessCoverage}=require('../lib/drawing-coverage.cjs'),{reconcile}=require('../lib/drawing-reconcile.cjs')
test('다른 실제 기계공사 GHP는 현재 미지원이며 0개 추출을 수량 검증 성공으로 표시하지 않음',()=>{
 const page=fixture.baselineScan.pages.find(p=>p.page===2),marked=assessCoverage(page.result)
 assert.equal(page.result.observations.length,0);assert.equal(marked.quantityCoverage,'unsupported');assert.equal(marked.coverage,'limited');assert.equal(marked.incomplete,true);assert.ok(marked.warnings.some(w=>w.includes('누락 없음·수량 일치')))
 assert.deepEqual(assessCoverage(marked),marked)
 for(const check of fixture.manualCases){const item=fixture.billItems.find(i=>i.source.location===check.location);assert.equal(item.spec,check.model);assert.equal(item.quantity,check.quantity)}
 assert.equal(reconcile(fixture.baselineScan.pages,fixture.billItems,{title:fixture.title}).findings.length,0)
})
test('기존·변경 전 표와 실제 수량이 읽힌 팬 표는 미지원으로 바꾸지 않음',()=>{
 const old={sheet:{kind:'schedule',revision:'before'},observations:[],tableReports:[]};assert.equal(assessCoverage(old),old)
 const good={sheet:{kind:'schedule',revision:'after'},observations:[{table:{id:'t'},quantity:1,verification:{quantityAgreed:true}}],tableReports:[{type:'fan'}]};assert.equal(assessCoverage(good),good)
})
