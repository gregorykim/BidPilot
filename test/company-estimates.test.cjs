const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process')
const parser=require('../lib/document-parser.cjs')
test('회사 과거 견적은 비공개 폴더에 저장하고 단가를 후보로만 제시하며 형식·메타데이터를 검사',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bid-company-')),old=process.env.BIDPILOT_PRIVATE_DIR;process.env.BIDPILOT_PRIVATE_DIR=dir
 try{
  const file=path.join(dir,'src.xlsx')
  execFileSync(parser.python(),['-c',"from openpyxl import Workbook; import sys; w=Workbook();s=w.active;s.title='내역서';s.append(['품명','규격','단위','수량','합계']);s.append([None,None,None,None,'단가']);s.append(['배기FAN (시로코형)','#5*30,000CMH*30MMAQ*7.5KW','대',1,8500000]);s.append(['볼륨담파(STS)','400*300','EA',4,52000]);s.append(['볼륨담파(AL)','400*300','EA',2,30000]);s.append(['인건비','배관공','인',3,250000]);s.append(['단가없음','100','EA',1,0]);w.save(sys.argv[1])",file])
  const store=require('../lib/company-estimates.cjs'),pricing=require('../lib/estimate-pricing.cjs'),buffer=fs.readFileSync(file),meta={fileName:'2025 광신고 투찰.xlsx',kind:'투찰 내역',month:'2025-03',taxBasis:'excluded',label:'테스트'}
  for(const [b,m] of [[buffer,{...meta,fileName:'a.pdf'}],[Buffer.from('not excel'),meta],[buffer,{...meta,kind:'없음'}],[buffer,{...meta,month:'2025-13'}],[buffer,{...meta,taxBasis:'x'}]])assert.equal((await store.add(b,m)).status,400)
  const added=await store.add(buffer,meta);assert.equal(added.status,200,JSON.stringify(added.body));assert.equal(added.body.estimate.rowCount,4)
  assert.equal((await store.add(buffer,meta)).status,409)
  assert.deepEqual(store.list().map(e=>[e.fileName,e.kind,e.month,e.rowCount]),[['2025 광신고 투찰.xlsx','투찰 내역','2025-03',4]])
  const item=(name,spec,unit)=>({id:name,name,spec,unit,quantity:1,unitPrice:null,source:{sheet:'내역',cells:{},location:'내역!D5'},comparison:{status:'미검토',references:[]}})
  const damper=store.candidates(item('볼륨담파(STS)','400*300','EA'),{basisDate:'2026-12-21'})
  assert.equal(damper.length,1);assert.equal(damper[0].price,52000);assert.equal(damper[0].exact,true);assert.equal(damper[0].ageMonths,21);assert.match(damper[0].location,/^내역서!E\d+$/)
  assert.deepEqual(store.candidates(item('볼륨담파(STS)','500*300','EA')),[])
  assert.equal(store.candidates(item('배기FAN (시로코형)','#5*30,000CMH*30MMAQ*7.5KW','대'))[0].price,8500000)
  assert.deepEqual(store.candidates(item('인건비','배관공','인')),[])
  const r=pricing.attach({items:[item('볼륨담파(STS)','400*300','EA')]},{basisDate:'2026-12-21',companyCandidates:store.candidates})
  assert.equal(r.items[0].pricing.unitPrice,null);assert.equal(r.items[0].pricing.companyCandidates.length,1);assert.equal(r.pricing.companyCandidates,1)
  assert.equal(pricing.attach({items:[item('볼륨담파(STS)','400*300','EA')]},{basisDate:'2026-12-21'}).items[0].pricing.companyCandidates,undefined)
  assert.equal((await store.remove(added.body.estimate.id)).status,200);assert.deepEqual(store.list(),[]);assert.deepEqual(store.candidates(item('볼륨담파(STS)','400*300','EA')),[])
  assert.deepEqual(fs.readdirSync(path.join(dir,'company-estimates')),[])
 }finally{if(old===undefined)delete process.env.BIDPILOT_PRIVATE_DIR;else process.env.BIDPILOT_PRIVATE_DIR=old;fs.rmSync(dir,{recursive:true,force:true})}
})
test('회사 과거 견적 폴더는 로그인한 회사별로 나뉜다',()=>{
 const store=require('../lib/company-estimates.cjs'),tenants=require('../lib/tenants.cjs'),path=require('node:path')
 const a=tenants.context.run({company:'1111111111'},()=>store.root()),b=tenants.context.run({company:'2222222222'},()=>store.root())
 assert.notEqual(a,b);assert.equal(path.basename(path.dirname(a)),'1111111111');assert.equal(path.basename(path.dirname(b)),'2222222222')
})
