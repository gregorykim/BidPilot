const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os')
const {details}=require('../lib/details.cjs')
test('상세는 차수를 구분하고 유효기간 안에는 재호출하지 않음',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bid-details-'));let calls=0
 const fetcher=async()=>{calls++;return {ok:true,json:async()=>({response:{header:{resultCode:'00'},body:{totalCount:2,items:[{bidNtceNo:'n',bidNtceOrd:'000'},{bidNtceNo:'n',bidNtceOrd:'001'}]}}})}}
 try{
 const args={key:'test',fetcher,cacheOptions:{dir}},n={number:'n',order:'000'}
 const first=await details(n,args);assert.equal(first.licenses.rows.length,1);assert.equal(calls,6)
 const second=await details(n,args);assert.equal(calls,6);assert.ok(Object.values(second).every(e=>e.cacheHit))
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})
test('저장된 항목은 만료·빈 결과도 재조회하지 않고 목록 첨부·기초금액을 재사용',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bid-missing-'));const calls=[]
 const old={rows:[],expiresAt:'2000-01-01T00:00:00Z'}
 const n={number:'only',order:'000',price:1000,attachmentsFallback:[{url:'https://example.test/file'}],details:{regions:old,changes:old,licenses:old}}
 try{
 const result=await details(n,{key:'test',cacheOptions:{dir},fetcher:async url=>{calls.push(url.pathname);return {ok:true,json:async()=>({response:{header:{resultCode:'00'},body:{totalCount:0,items:[]}}})}}})
 assert.equal(calls.length,1);assert.match(calls[0],/EvaluationIndstrytyMfrc/)
 assert.equal(result.regions.expiresAt,old.expiresAt);assert.equal(result.regions.cacheHit,true)
 await details({...n,details:result},{cacheOptions:{dir},fetcher:async()=>{throw Error('재조회 금지')}})
 assert.equal(calls.length,1)
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})
test('디스크 상세 캐시도 기간이 지났다고 자동 재조회하지 않음',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bid-old-cache-')),cached=require('../lib/cache.cjs').cached
 try{
 for(const op of ['getBidPblancListInfoAtchFileInfo02','getBidPblancListInfoChgHstryCnstwk02','getBidPblancListInfoLicenseLimit02','getBidPblancListInfoPrtcptPsblRgn02','getBidPblancListEvaluationIndstrytyMfrcInfo02','getBidPblancListInfoCnstwkBsisAmount02'])await cached(JSON.stringify(['detail02',op,'old','000']),async()=>[],{dir,now:()=>0,ttl:1})
 const value=await details({number:'old',order:'000'},{cacheOptions:{dir},fetcher:async()=>{throw Error('재조회 금지')}})
 assert.ok(Object.values(value).every(e=>e.cacheHit));assert.ok(Object.values(value).every(e=>e.expiresAt==='1970-01-01T00:00:00.001Z'))
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})
