const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
test('로컬 자동 수집은 성공 후 12시간 생략하고 실패 후 재시작도 대기',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bid-schedule-')),file=path.join(dir,'collected.json')
 const old={...process.env}
 try{
 process.env.BIDPILOT_DATA_FILE=file;process.env.BIDPILOT_CACHE_DIR=dir;process.env.BIDPILOT_USAGE_DIR=path.join(dir,'usage');process.env.BIDPILOT_COLLECTION_INTERVAL_HOURS='12'
 const service=require('../lib/collection-service.cjs')
 fs.writeFileSync(file,JSON.stringify({source:'g2b',collectedAt:new Date().toISOString()}))
 assert.equal(service.refresh().running,false);assert.equal(service.status().due,false)
 fs.writeFileSync(file,JSON.stringify({source:'g2b',collectedAt:'2000-01-01T00:00:00Z'}))
 fs.writeFileSync(path.join(dir,'collection-run.json'),JSON.stringify({at:new Date().toISOString(),error:'수집 실패 — 저장본 유지'}))
 delete require.cache[require.resolve('../lib/collection-service.cjs')]
 const restarted=require('../lib/collection-service.cjs')
 assert.equal(restarted.refresh().running,false);assert.equal(restarted.status().due,false);assert.match(restarted.status().error,/저장본 유지/);assert.ok(restarted.status().nextAt)
 }finally{for(const key of ['BIDPILOT_DATA_FILE','BIDPILOT_CACHE_DIR','BIDPILOT_USAGE_DIR','BIDPILOT_COLLECTION_INTERVAL_HOURS']){if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key]}fs.rmSync(dir,{recursive:true,force:true})}
})
