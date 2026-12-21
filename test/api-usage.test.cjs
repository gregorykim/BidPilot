const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const usage=require('../lib/api-usage.cjs'),planning=require('../lib/collection-plan.cjs')
test('429 기록은 재시작 후에도 공유되고 차단 요청은 외부 호출량에 더하지 않음',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bid-usage-'));process.env.BIDPILOT_USAGE_DIR=dir
 try{
 let calls=0
 const fetcher=async()=>{calls++;return new Response('{}',{status:429})}
 await assert.rejects(usage.request('https://apis.data.go.kr/test/op',{},fetcher),/429/)
 delete require.cache[require.resolve('../lib/api-usage.cjs')]
 const restarted=require('../lib/api-usage.cjs')
 await assert.rejects(restarted.request('https://apis.data.go.kr/test/op',{},fetcher),/대기/)
 assert.equal(calls,1);assert.equal(restarted.summary().requests,1);assert.equal(restarted.summary().errors,1)
 assert.equal(restarted.summary().operations.op.requests,1);assert.ok(restarted.summary().pauseUntil)
 assert.ok(!fs.readFileSync(path.join(dir,fs.readdirSync(dir)[0]),'utf8').includes('serviceKey'))
 }finally{delete process.env.BIDPILOT_USAGE_DIR;fs.rmSync(dir,{recursive:true,force:true})}
})
test('디스크에서 읽은 마지막 성공 시간은 재시작과 무관하게 12시간까지 수집 생략',()=>{
 const now=Date.parse('2026-12-17T03:00:00Z'),old={source:'g2b',collectedAt:new Date(now).toISOString(),lastFullAt:new Date(now).toISOString()}
 assert.equal(planning.plan(JSON.parse(JSON.stringify(old)),now+11*3600000,{}).skip,true)
 const next=planning.plan(old,now+12*3600000,{})
 assert.equal(next.skip,false);assert.equal(next.full,false)
 assert.equal(+next.start,now-6*3600000)
 assert.equal(planning.plan(old,now+24*3600000,{}).full,true)
})
test('refresh 프로세스를 재실행해도 최근 수집본과 상세를 갱신하지 않음',()=>{
 const {spawnSync}=require('node:child_process')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bid-restart-')),file=path.join(dir,'collected.json')
 try{
 const saved=JSON.stringify({source:'g2b',collectedAt:new Date().toISOString(),notices:[{id:'keep',details:{licenses:{rows:[{lcnsLmtNm:'저장 정보'}]}}}]})
 fs.writeFileSync(file,saved)
 for(let n=0;n<2;n++){
 const child=spawnSync(process.execPath,['scripts/refresh.mjs'],{env:{...process.env,BIDPILOT_DATA_FILE:file,BIDPILOT_COLLECTION_INTERVAL_HOURS:'12',DATA_GO_KR_SERVICE_KEY:''},encoding:'utf8'})
 assert.equal(child.status,0,child.stderr);assert.match(child.stdout,/저장본 사용/);assert.equal(fs.readFileSync(file,'utf8'),saved)
 }
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})
test('한도 응답은 분할 재시도하지 않고 즉시 중단',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bid-limit-'));process.env.BIDPILOT_USAGE_DIR=dir
 try{
 let calls=0
 await assert.rejects(require('../lib/windows.cjs').collectWindows({key:'test',start:new Date('2026-12-16T00:00:00Z'),end:new Date('2026-12-16T05:59:00Z'),cacheOptions:{dir:path.join(dir,'cache')},fetcher:async()=>{calls++;return new Response('{}',{status:429})}}),/429/)
 assert.equal(calls,1)
 }finally{delete process.env.BIDPILOT_USAGE_DIR;fs.rmSync(dir,{recursive:true,force:true})}
})
