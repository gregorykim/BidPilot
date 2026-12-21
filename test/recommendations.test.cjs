const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const {candidate,recommendationProfile}=require('../eligibility.js'),{defaults}=require('../lib/recommendation-defaults.cjs'),{recommend}=require('../lib/recommendation-service.cjs')
const n={id:'good',title:'학교 기계설비 공사',siteRegion:'서울특별시 송파구',estimatedPrice:200000000,deadline:'2099-01-01T00:00:00Z',context:{mainTrade:'기계설비ㆍ가스공사업'}}
test('입력이 없어도 공개 기본값으로 취소·원거리·타공종·과대 금액을 추천에서 제외',()=>{
 const p=recommendationProfile({},defaults)
 assert.equal(candidate(n,p).include,true)
 for(const notice of [{...n,noticeKind:'취소공고'},{...n,title:'하천재해예방사업',context:{mainTrade:'토목공사업'}},{...n,siteRegion:'경상북도'},{...n,title:'학교 급식실 환기시설개선 전기공사',context:{mainTrade:'전기공사업'}},{...n,title:'학교 급식실 환기시설개선 전기공사',context:{}},{...n,estimatedPrice:25090915455}])assert.equal(candidate(notice,p).include,false)
 assert.equal(recommendationProfile({businessNumber:'1111111111'},defaults).region,undefined)
})
test('AI는 검증된 후보 ID와 실제 근거만 사용하고 취소 공고를 새로 올릴 수 없음',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bid-ranking-')),env={LLM_BASE_URL:'http://localhost:11434/v1',LLM_MODEL:'test',LLM_API_KEY:'test'}
 try{
 let calls=0
 const options={env,cacheOptions:{dir},store:()=>({notices:[n,{...n,id:'cancelled',noticeKind:'취소공고'}]}),fetcher:async(url,request)=>{
 calls++;const body=JSON.parse(request.body),input=JSON.parse(body.messages[1].content)
 assert.equal(input.candidates.length,1);assert.equal(input.candidates[0].id,'good');assert.equal(input.company.region,'서울특별시')
 return {ok:true,json:async()=>({model:'test',choices:[{message:{content:JSON.stringify({rankings:[{id:'good',evidenceIndexes:[0,1]}]})}}]})}
 }}
 const result=await recommend(['good','cancelled'],options)
 assert.equal(result.status,200);assert.deepEqual(result.body.rankings.map(n=>n.id),['good']);assert.ok(result.body.rankings[0].reasons.length)
 assert.equal((await recommend(['good','cancelled'],options)).body.cacheHit,true);assert.equal(calls,1)
 const invalid=await recommend(['good'],{...options,cacheOptions:{dir:path.join(dir,'invalid')},fetcher:async()=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({rankings:[{id:'cancelled',evidenceIndexes:[0]}]})}}]})})})
 assert.equal(invalid.status,503)
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})
