const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const {cached}=require('../lib/cache.cjs')
const {collectWindows}=require('../lib/windows.cjs')
test('TTL 안에는 저장값 사용, 만료 후 갱신, 실패 결과 미저장',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bid-cache-'));let now=0,calls=0
 try{
 const options={dir,ttl:100,now:()=>now},loader=async()=>++calls
 assert.equal((await cached('a',loader,options)).value,1)
 now=99;assert.equal((await cached('a',loader,options)).hit,true);assert.equal(calls,1)
 now=100;assert.equal((await cached('a',loader,options)).value,2)
 await assert.rejects(cached('b',async()=>{throw Error('fail')},options))
 assert.equal((await cached('b',loader,options)).hit,false)
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})
test('실패 구간만 이분할하고 성공한 구간은 캐시',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bid-window-'));let calls=0
 const start=new Date('2026-12-16T00:00:00Z'),end=new Date(+start+3*60000)
 const fetcher=async url=>{calls++;const a=url.searchParams.get('inqryBgnDt'),b=url.searchParams.get('inqryEndDt');if(a!==b)throw Error('transient');return {ok:true,json:async()=>({response:{header:{resultCode:'00'},body:{totalCount:0,items:[]}}})}}
 try{
 const result=await collectWindows({key:'test',start,end,fetcher,cacheOptions:{dir}})
 assert.equal(result.windows.length,4)
 const before=calls;const again=await collectWindows({key:'test',start,end,fetcher,cacheOptions:{dir}})
 assert.ok(again.windows.every(w=>w.cacheHit));assert.equal(calls-before,6)
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})
