const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const {analyze}=require('../lib/analyze.cjs')
test('회사 비교 의견·개별 행동을 생성하되 비공개 입력과 허구 근거를 허용하지 않음',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bid-analysis-')),env={LLM_BASE_URL:'http://localhost:3001/v1',LLM_API_KEY:'test',LLM_MODEL:'fixed'}
 try{
 let calls=0,badEvidence=false,omitReference=false
 const fetcher=async(url,options)=>{
  calls++;assert.ok(!options.body.includes('internal-secret'))
  const input=JSON.parse(JSON.parse(options.body).messages[1].content)
  assert.ok(input.sourceStatus);assert.equal(input.sourceStatus.sourceStale,false);assert.equal(input.reviewContext.company.region,'서울특별시')
  const ref=input.reviewContext.evidence.findIndex(e=>e.reference&&e.reference.kind!=='internal-policy')
  const missing=input.reviewContext.evidence.findIndex(e=>e.label==='면허 제한')
  const output={assessment:{verdict:'조건부 검토',summary:'서울 기계설비 공사로 회사 주력분야와 맞지만 면허 상세를 보충한 뒤 견적 검토를 진행하는 편이 좋습니다.',fit:[{text:'회사 공개 주력 공종과 공사 범위가 맞습니다.',evidence:badEvidence?[999]:[0]}],risks:[{text:'상세 면허 제한은 아직 알 수 없습니다.',evidence:[missing]}],nextSteps:[{text:'미조회 면허 조건을 보충해 요구 업종을 먼저 대조하세요.',evidence:omitReference?[missing]:[missing,ref]}]},facts:[{path:'/title',value:'학교 기계설비 공사'}]}
  return {ok:true,headers:new Headers(),json:async()=>({model:'fixed',choices:[{message:{content:JSON.stringify(output)}}]})}
 }
 const n={id:'n-000',title:'학교 기계설비 공사',siteRegion:'서울특별시',deadline:'2099-01-01T00:00:00Z',profile:'internal-secret',review:'internal-secret'}
 const options={env,fetcher,cacheOptions:{dir}}
 const result=await analyze(n,options)
 assert.match(result.value.output.assessment.summary,/주력분야/);assert.equal(result.value.output.assessment.nextSteps.length,1);assert.ok(!result.value.output.checklist.length)
 assert.equal((await analyze(n,options)).hit,true);assert.equal(calls,1)
 await assert.rejects(analyze({...n,title:'다른 제목'},options),/필드 값이 원본과 다릅니다/)
 omitReference=true;await assert.rejects(analyze({...n,org:'문헌 인용 누락'},options),/참고문헌 근거 누락/);omitReference=false
 badEvidence=true;await assert.rejects(analyze({...n,org:'새 기관'},options),/근거 참조 오류/)
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})
