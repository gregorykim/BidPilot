const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const {companyReferences}=require('../lib/company-references.cjs')
const {assess}=require('../eligibility.js')
const data=require('../data/company-references.json')
test('공개 참고값은 회사번호로 제한하고 원 단위와 실적연도를 보존',()=>{
 assert.equal(companyReferences('119-81-35103').status,200);assert.equal(companyReferences('0000000000').status,404)
 assert.equal(data.assessments[0].capacityWon,3863527000)
 for(const row of data.assessments){assert.equal(row.capacityWon,row.capacityThousandWon*1000);assert.equal(row.annualPerformanceWon,row.annualPerformanceThousandWon*1000);assert.equal(row.performanceYear,row.assessmentYear-1)}
 assert.equal(data.aggregates[0].amountWon,6906732000);assert.equal(data.aggregates[1].amountWon,14495201000)
 assert.equal(data.secondary[0].assessmentYear,null)
 assert.equal(assess({}, {publicReferences:data}).score,0)
})
test('자동 참고값 저장은 사용자가 입력한 증빙·금액을 덮어쓰지 않음',async()=>{
 const source=fs.readFileSync('company.js','utf8');const begin=source.indexOf('function referenceMarkup(payload){'),end=source.indexOf("form.elements.businessNumber.addEventListener",begin)
 const stored={businessNumber:'119-81-35103',capacityAmount:'999',registryProof:'사용자 증빙',qualifications:[{name:'직접 입력한 면허'}]}
 const nodes=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:''});return nodes.get(id)}
 let written
 await vm.runInNewContext('(async()=>{'+source.slice(begin,end)+';await loadPublicReferences()})()',{
  Map,JSON,Number,String,URLSearchParams,company:{},form:{elements:{businessNumber:{value:'119-81-35103'}}},document:{getElementById:node},message:{textContent:''},escape:value=>String(value??''),fetch:async()=>({ok:true,status:200,json:async()=>data}),BidState:{state:{profile:stored},save:async(key,value)=>{assert.equal(key,'profile');written=value;return true}},assert
 })
 assert.equal(written.capacityAmount,'999');assert.equal(written.registryProof,'사용자 증빙');assert.equal(written.qualifications[0].name,'직접 입력한 면허')
 assert.equal(written.publicReferences.referenceOnly,true);assert.equal(written.publicReferences.eligibleForMatching,false)
 assert.match(node('public-references').innerHTML,/2026년 시공능력/);assert.match(node('public-references').innerHTML,/3,863,527,000원/)
})
