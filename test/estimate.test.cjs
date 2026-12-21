const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os')
const q=require('../lib/quantity.cjs'),math=require('../estimate-math.js'),attachments=require('../lib/attachment-store.cjs'),{compare}=require('../lib/estimate-compare.cjs')
const row=(r,values)=>({row:r,cells:values.map((value,i)=>({cell:String.fromCharCode(65+i)+r,value})).filter(c=>c.value!==null)})
const table={sheet:'공종별내역서',rows:[row(1,['품 명','규 격','단위','수량','합 계']),row(2,[null,null,null,null,'단가']),row(3,['기계설비공사',null,null,1]),row(4,['급기 FAN','600*600','대',2,0]),row(5,['덕트','600*600','m',12.5,1000]),row(6,['수량 미정','', '개',null,null])]}
const doc={id:'abc',name:'내역서.xlsx',role:'bill',parsed:{tables:[{...table,sheet:'공종별집계표'},table,{...table,sheet:'일위대가'}]}}
test('집계·일위대가 중복 제외, 수량 셀 출처 유지, 0·누락 단가를 무료로 간주하지 않음',()=>{
 const items=q.extractQuantities(doc)
 assert.equal(items.length,3);assert.equal(items[0].quantity,2);assert.equal(items[0].unitPrice,null);assert.equal(items[0].source.location,'공종별내역서!D4');assert.equal(items[2].quantity,null)
 const result=math.calculate(items)
 const huge=math.calculate([{...items[0],quantity:1e153,unitPrice:1e153},{...items[1],quantity:1e153,unitPrice:1e153}]);assert.ok(Number.isFinite(huge.subtotal))
 assert.equal(result.subtotal,12500);assert.equal(result.unpriced,2);assert.equal(result.complete,false)
 const edited=math.calculate(items,{[items[0].id]:{quantity:'3',unitPrice:'2000',priceSource:'거래처 견적'}})
 assert.equal(edited.subtotal,18500);assert.equal(edited.rows[0].quantity,2);assert.equal(edited.rows[0].effectiveQuantity,3);assert.equal(edited.rows[0].quantityEdited,true)
 assert.equal(math.calculate(items,{[items[0].id]:{unitPrice:'0'}}).rows[0].amount,0)
 const csv=math.csv({...edited,rows:[{...edited.rows[0],name:'=HYPERLINK("bad")'}]})
 assert.ok(csv.includes("'=HYPERLINK"));assert.ok(csv.includes('공종별내역서!D4'));assert.ok(csv.includes('거래처 견적'))
})
test('단순 텍스트 관련성은 수량 일치 확정이 아님',()=>{
 const docs=[{id:'pdf',role:'drawing',name:'소방 도면.pdf',parsed:{blocks:[{page:2,location:'2쪽 1행',text:'급기 FAN 설치 상세'}]}}]
 const items=q.applyComparisons(q.extractQuantities(doc),docs)
 assert.equal(items[0].comparison.status,'관련 표기 발견');assert.equal(items[0].comparison.references[0].page,2);assert.ok(!items[0].comparison.status.includes('일치'))
})
test('첨부 다운로드는 승인된 나라장터 경로만 허용',()=>{
 assert.ok(attachments.approved('https://www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do?x=1'))
 for(const u of ['http://www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do','https://127.0.0.1/','https://example.com/file','https://www.g2b.go.kr/private','https://user:pw@www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do'])assert.throws(()=>attachments.approved(u))
})
test('AI 명시 수량 대조는 해당 원문 인용·숫자·단위를 검증하고 원수량을 덮지 않음',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bid-qty-ai-')),item={...q.extractQuantities(doc)[0],unit:'EA',comparison:{references:[{sourceId:'p:0',fileId:'p',fileName:'도면.pdf',page:2,location:'2쪽',quote:'급기 FAN 수량 3 EA'}]}}
 const env={LLM_BASE_URL:'http://localhost:11434/v1',LLM_MODEL:'test',LLM_API_KEY:'test'}
 try{
 const response=quote=>({ok:true,json:async()=>({model:'test',choices:[{message:{content:JSON.stringify({comparisons:[{id:item.id,status:'명시 수량 차이',note:'내역 2대와 도면의 명시 3개 표기를 대조해야 합니다.',references:[{sourceId:'p:0',quote,explicitQuantity:3,unit:'EA'}]}]})}}]})})
 const valid=await compare([item],{env,cacheOptions:{dir},fetcher:async()=>response('급기 FAN 수량 3 EA')})
 assert.equal(valid.value[0].status,'명시 수량 차이');assert.equal(item.quantity,2)
 await assert.rejects(compare([{...item,name:'다른 FAN'}],{env,cacheOptions:{dir},fetcher:async()=>response('급기 FAN 수량 300 EA')}),/원문 불일치/)
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})
test('첨부 파이프라인은 같은 파일을 재다운로드하지 않고 실패 시 기존 수량표 유지',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bid-qty-build-')),old=process.env.BIDPILOT_CACHE_DIR;process.env.BIDPILOT_CACHE_DIR=dir
 try{
 const service=require('../lib/estimate-service.cjs');let calls=0
 const notice={id:'test',title:'기계공사',attachmentsFallback:[{name:'내역서.xlsx',url:'https://www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do?one'}]}
 const args={notice,download:async()=>{calls++;return {id:'abc',name:'내역서.xlsx',role:'bill',path:path.join(dir,'doc.bin'),cacheHit:false}},parse:async()=>doc.parsed}
 const a=await service.build('test',args);assert.equal(a.items.length,3)
 const b=await service.build('test',args);assert.equal(b.cacheHit,true);assert.equal(calls,1)
 const failed=await service.build('test',{...args,notice:{...notice,attachmentsFallback:[{name:'새내역서.xlsx',url:'https://www.g2b.go.kr/pn/pnp/pnpe/UntyAtchFile/downloadFile.do?two'}]},download:async()=>{throw Error('읽기 실패')}})
 assert.equal(failed.items.length,3);assert.equal(failed.fingerprint,a.fingerprint);assert.match(failed.phase,/기존 수량표 유지/)
 }finally{if(old===undefined)delete process.env.BIDPILOT_CACHE_DIR;else process.env.BIDPILOT_CACHE_DIR=old;await fs.rm(dir,{recursive:true,force:true})}
})
