const {test}=require('node:test'),assert=require('node:assert/strict')
const {analysisFor}=require('../lib/analysis-service.cjs')
const store=()=>({source:'sample',notices:[{id:'n-000',title:'공개 공고'}]})
test('읽기는 캐시만 조회하고 POST는 현재 저장된 공고만 분석',async()=>{
 let options
 const runner=async(n,o)=>{assert.equal(n.title,'공개 공고');options=o;return null}
 assert.deepEqual((await analysisFor('n-000',{store,runner,cachedOnly:true})).body,{available:false});assert.equal(options.cachedOnly,true)
 await analysisFor('n-000',{store,runner});assert.equal(options.cachedOnly,false)
 assert.equal((await analysisFor('unknown',{store,runner})).status,404)
})
test('만료된 목록·상세도 LLM에 전달하며 출처 경과와 결과 만료를 구분',async()=>{
 let calls=0,received
 const staleStore=()=>({source:'g2b',stale:true,collectedAt:'2000-01-01T00:00:00Z',notices:[{id:'n-000',details:{licenses:{rows:[],expiresAt:'2000-01-01T00:00:00Z'},regions:{rows:[]}}}]})
 const runner=async(n,options)=>{calls++;received=options.sourceStatus;return {value:{model:'fixed'},hit:false,expiresAt:Date.now()+600000}}
 const result=await analysisFor('n-000',{store:staleStore,runner})
 assert.equal(result.status,200);assert.equal(calls,1);assert.equal(result.body.sourceStale,true);assert.equal(result.body.resultStale,false)
 assert.deepEqual(received.expiredDetails,['licenses','regions']);assert.ok(result.body.sourceWarnings.some(w=>w.includes('면허条件')||w.includes('면허 조건')))
 const cached=await analysisFor('n-000',{store:staleStore,runner,cachedOnly:true});assert.equal(cached.status,200);assert.equal(cached.body.sourceStale,true)
})
test('내부 서버 오류·키·호스트를 클라이언트에 노출하지 않음',async()=>{
 const runner=async()=>{throw Error('secret-key http://private.example')}
 const result=await analysisFor('n-000',{store,runner});assert.equal(result.status,503);assert.ok(!JSON.stringify(result.body).includes('secret-key'))
})
