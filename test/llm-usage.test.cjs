const {test}=require('node:test'),assert=require('node:assert/strict'),{meter,empty,add}=require('../lib/llm-usage.cjs')
test('모델 usage를 원본 응답 소비 없이 합산하며 키·프롬프트를 저장하지 않음',async()=>{
 const total=empty(),f=meter(async()=>new Response(JSON.stringify({usage:{prompt_tokens:100,completion_tokens:25,total_tokens:125},choices:[{finish_reason:'stop',message:{content:'{"answer":1}'}}]})),c=>add(total,c))
 const r=await f('http://server',{headers:{Authorization:'Bearer secret-key'},body:JSON.stringify({messages:[{content:'sensitive prompt'},{content:[{text:JSON.stringify({page:2,regionId:'after',rows:[1],stage:'ghp-rows'})}]}]})});assert.equal((await r.json()).usage.total_tokens,125);assert.equal(total.requests,1);assert.equal(total.totalTokens,125);assert.equal(total.calls[0].regionId,'after');assert.ok(!JSON.stringify(total).includes('secret-key'));assert.ok(!JSON.stringify(total).includes('sensitive prompt'))
})
test('usage가 없거나 요청이 실패한 경우 토큰 0을 확정하지 않고 미확인 요청으로 기록',async()=>{
 const t=empty(),f=meter(async()=>new Response('not-json',{status:502}),c=>add(t,c));await f('u',{});assert.equal(t.unknownUsageRequests,1)
 await assert.rejects(meter(async()=>{throw Error('failed')},c=>add(t,c))('u',{}));assert.equal(t.requests,2);assert.equal(t.unknownUsageRequests,2)
})
test('저장된 전체 도면을 재실행하면 추가 모델 요청과 토큰은 0으로 남김',async()=>{
 const {run}=require('../lib/drawing-scan.cjs'),manifest={noticeId:'n',items:[],files:[{id:'f',name:'도면.pdf',role:'drawing',format:'pdf',status:'parsed'}]},options={env:{LLM_MODEL:'test'},getFile:async()=>({sha256:'s',path:'/missing'}),countPages:async()=>1,fetcher:async()=>new Response(JSON.stringify({usage:{prompt_tokens:50,completion_tokens:10,total_tokens:60},choices:[{finish_reason:'stop'}]})),extract:async(f,p,o)=>{await o.fetcher('u',{body:JSON.stringify({messages:[{}, {content:[{text:'{"page":1,"stage":"ghp-rows"}'}]}]})});return {value:{observations:[],coverage:'clear'}}}}
 await run(manifest,{},options);assert.equal(manifest.drawingScan.usage.requests,1);assert.equal(manifest.drawingScan.usage.totalTokens,60)
 await run(manifest,{},options);assert.equal(manifest.drawingScan.usage.requests,1);assert.equal(manifest.drawingScan.lastRunUsage.requests,0);assert.equal(manifest.drawingScan.lastRunUsage.totalTokens,0)
})
