const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const {lookupCompany}=require('../lib/company-registry.cjs')
test('공식 조회는 사업자번호를 대조하고 개인 필드는 제외하며 TTL 재사용',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'company-registry-'));let calls=0
 const fetcher=async url=>{calls++;assert.equal(url.searchParams.get('inqryDiv'),url.pathname.includes('Basic')?'3':'1');return {ok:true,json:async()=>({response:{header:{resultCode:'00'},body:{totalCount:2,items:[{bizno:'1198135103',corpNm:'회사',ceoNm:'private-owner',telNo:'private-phone'},{bizno:'0000000000',corpNm:'다른 회사'}]}}})}}
 try{const args={key:'test',fetcher,cacheOptions:{dir}},first=await lookupCompany('119-81-35103',args)
 assert.equal(first.status,200);assert.equal(first.body.basic.length,1);assert.ok(!JSON.stringify(first.body).includes('private-'))
 assert.equal((await lookupCompany('1198135103',args)).body.cacheHit,true);assert.equal(calls,2)
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})
test('별도 활용 승인 오류를 안내하고 잘못된 사업자번호는 호출하지 않음',async()=>{
 const fetcher=async()=>({ok:false,status:403})
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'company-denied-'))
 try{const result=await lookupCompany('1198135103',{key:'test',fetcher,cacheOptions:{dir}});assert.equal(result.status,403);assert.match(result.body.error,/공고정보 서비스 승인과 별개/)
 assert.equal((await lookupCompany('bad',{key:'test',fetcher})).status,400)
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})
