const {test}=require('node:test'),assert=require('node:assert/strict'),{reconcile,quantityFor}=require('../lib/drawing-reconcile.cjs'),identity=require('../lib/drawing-identity.cjs'),data=require('../docs/validation/kwangshin-refined-fans-2026-12-21.json')
const page=rows=>[{status:'complete',result:{observations:rows}}],run=(items=data.billItems,rows=data.observations)=>reconcile(page(rows),items,{title:data.title})
test('실제 광신고 확대 판독 팬 9개는 수량과 무관하게 올바른 내역 셀 한 곳에 연결',()=>{
 for(const row of data.manualFanRows){const found=run().findings.find(f=>f.references.some(r=>r.tags.includes(row.tag)));assert.equal(found.billSources.length,1);assert.equal(found.billSources[0].source.location,row.billLocation);assert.equal(found.status,'수량 일치 제안');assert.equal(found.drawingQuantity,1)}
 const shuffled=data.billItems.slice().reverse().map(i=>({...i,quantity:99}));for(const f of run(shuffled,data.observations.slice().reverse()).findings){assert.equal(f.status,'수량 차이 후보');assert.equal(f.delta,-98)}
})
test('실제 팬 9개 수량 1→2 변경과 한 항목씩 삭제를 모두 해당 기기에서 탐지',()=>{
 for(const row of data.manualFanRows){const item=data.billItems.find(i=>i.source.location===row.billLocation),changed=data.billItems.map(i=>i.id===item.id?{...i,quantity:2}:i),gone=data.billItems.filter(i=>i.id!==item.id),diff=run(changed).findings.find(f=>f.references.some(r=>r.tags.includes(row.tag))),missing=run(gone).findings.find(f=>f.references.some(r=>r.tags.includes(row.tag)));assert.equal(diff.status,'수량 차이 후보',row.tag);assert.equal(diff.delta,-1);assert.equal(missing.status,'내역 누락 후보',row.tag);assert.equal(missing.matchedItemIds.length,0)}
 assert.ok(data.billItems.slice(0,9).every(i=>i.quantity===1))
})
test('설계풍량·제품풍량·모터 개수는 분리하고 실제 규격 차이를 수량 일치에 감추지 않음',()=>{
 const sf1=data.observations.find(o=>o.tags.includes('SF-1'));assert.equal(sf1.attributes.designFlow,30389);assert.equal(sf1.attributes.productFlow,34000);assert.equal(sf1.attributes.motorTotalKw,10.4)
 const sf3=run().findings.find(f=>f.references.some(r=>r.tags.includes('SF-3')));assert.equal(sf3.specStatus,'규격 차이·미확인');assert.equal(sf3.identityMatch.exact,false)
 assert.deepEqual(identity.billAttributes({name:'급기FAN',spec:'34,000CMH*48MMAQ*10.4KW'}),{family:'supply_fan',productFlow:34000,pressure:48,motorTotalKw:10.4,dimensions:[]})
})
test('동일 규격 내역이 여러 행이면 임의 선택하지 않고 단위 충돌도 수량 차이로 만들지 않음',()=>{
 const sf1=data.observations.find(o=>o.tags.includes('SF-1')),item=data.billItems.find(i=>i.source.location==='공종별내역서!D5')
 assert.equal(run([item,{...item,id:'duplicate'}],[sf1]).findings[0].status,'내역 연결·범위 확인')
 const wrong=run([{...item,unit:'kg'}],[sf1]).findings[0];assert.equal(wrong.status,'품명·규격·단위 확인');assert.equal(wrong.delta,null)
 assert.equal(run([{...item,name:'급기FAN철거비'}],[sf1]).findings[0].status,'내역 누락 후보')
})
test('반복 일람표 중복 제거와 서로 다른 유형번호 수량 합산, 판독 불일치 보류',()=>{
 const base={...data.observations[0],attributes:{family:'hood',dimensions:[1700,1500,600]},name:'배기후드',spec:'1700×1500×600',tags:['1'],tagKind:'schedule_type',quantity:4,table:{id:'t0',row:1},page:5}
 const rows=[base,{...base,tags:['6'],table:{id:'t0',row:6}}],repeated=[...page(rows),...page(rows.map(r=>({...r,page:6})))];const f=reconcile(repeated,[],{title:data.title}).findings[0];assert.equal(f.drawingQuantity,8);assert.equal(f.references.length,4)
 const inconsistent=quantityFor([base,{...base,quantity:3}]);assert.equal(inconsistent.quantity,null)
 const unread={...base,quantity:null,verification:{quantityAgreed:false}};assert.equal(quantityFor([unread]).quantity,null)
})
test('표 숫자 없는 위치·주기 설명을 누락 품목으로 추천하지 않음',()=>{
 const result=run([], [{...data.observations[0],name:'지상1층 조리실 환기설비 공사위치'}]);assert.equal(result.findings.length,0);assert.equal(result.excluded.length,1)
})
test('실제 반복 후드 표는 20개이며 불완전한 사본의 충돌을 임의로 무시하지 않음',()=>{
 const fixture=require('../docs/validation/kwangshin-improved-2026-12-21.json'),result=reconcile(fixture.pages,fixture.billItems,{title:fixture.title}),hood=result.findings.filter(f=>f.name==='배기후드');assert.equal(hood.length,6);assert.equal(hood.reduce((sum,f)=>sum+f.drawingQuantity,0),20);assert.ok(hood.some(f=>f.references.some(r=>r.quantityExcluded&&r.page===7)))
 const conflicting=structuredClone(fixture.pages),row=conflicting.find(p=>p.page===7).result.observations.find(o=>o.tags.includes('5'));row.quantity=99
 const changed=reconcile(conflicting,fixture.billItems,{title:fixture.title});assert.equal(changed.findings.find(f=>f.name==='배기후드'&&f.spec==='1500×1500×500').drawingQuantity,null)
})
