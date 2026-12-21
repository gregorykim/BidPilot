const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
test('공식 조회값을 가져오되 빈 업종명·주력분야·유효기간은 추정하지 않음',()=>{
 const rows=[],elements=Object.fromEntries(['companyName','businessNumber','address','region','registryProof','verifiedAt'].map(k=>[k,{value:'',focus(){}}]))
 const source=fs.readFileSync('company.js','utf8').slice(fs.readFileSync('company.js','utf8').indexOf('function applyOfficial(){'))
 vm.runInNewContext(source+';applyOfficial()',{
  officialSnapshot:{businessNumber:'1198135103',source:'공식 API',fetchedAt:'2026-12-17T00:00:00Z',basic:[{corpNm:'회사',adrs:'서울특별시',dtlAdrs:'강서구',rgnNm:'서울특별시 강서구'}],industries:[{indstrytyCd:'0017',indstrytyNm:'',vldPrdExprtDt:''},{indstrytyCd:'6202',indstrytyNm:'기계설비ㆍ가스공사업'}]},
  form:{elements},licenseList:{querySelectorAll:()=>[]},addLicense:row=>rows.push(row),message:{textContent:''},today:()=> '2026-12-17',licenseFields:[]
 })
 assert.equal(elements.businessNumber.value,'1198135103');assert.equal(elements.address.value,'서울특별시 강서구');assert.equal(rows.length,2)
 assert.equal(rows[0].name,'');assert.equal(rows[0].code,'0017');assert.equal(rows[0].validity,'unknown');assert.equal(rows[1].source,'g2b-api');assert.equal(rows[1].specialty,undefined)
})
