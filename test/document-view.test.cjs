const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const service=require('../lib/estimate-service.cjs')
test('원문 보기 자료는 저장 추출본만 돌려주고 PDF 회전 페이지 크기를 화면 방향으로 맞춤',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bid-view-'))
 try{
  const pdf=path.join(dir,'a.bin'),objs=['<</Type/Catalog/Pages 2 0 R>>','<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>','<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>','<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 400]/Rotate 90>>']
  let body='%PDF-1.4\n';const offsets=objs.map((o,i)=>{const at=body.length;body+=(i+1)+' 0 obj\n'+o+'\nendobj\n';return at})
  const xref=body.length;body+='xref\n0 '+(objs.length+1)+'\n0000000000 65535 f \n'+offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<</Size '+(objs.length+1)+'/Root 1 0 R>>\nstartxref\n'+xref+'\n%%EOF\n'
  fs.writeFileSync(pdf,body)
  const file={path:pdf,name:'도면.pdf'}
  assert.equal((await service.documentView(file,{pageCount:2})).status,404,'추출 전 파일은 새로 읽지 않음')
  fs.writeFileSync(pdf+'.parsed.json',JSON.stringify({format:'pdf',blocks:[{page:2,location:'2쪽 1행',text:'급기팬',bbox:[10,20,50,30]}],tables:[],warnings:[]}))
  const r=await service.documentView(file,{pageCount:2})
  assert.equal(r.status,200);assert.equal(r.body.pageCount,2);assert.deepEqual(r.body.pageSizes,{1:[595,842],2:[400,600]});assert.equal(r.body.blocks[0].text,'급기팬')
  fs.writeFileSync(pdf+'.parsed.json',JSON.stringify({format:'xlsx',blocks:[],tables:[{sheet:'내역',rows:[{row:5,cells:[{cell:'D5',value:3}]}]}]}))
  const x=await service.documentView({path:pdf,name:'내역.xlsx'},{})
  assert.equal(x.body.tables[0].rows[0].cells[0].cell,'D5');assert.equal(x.body.pageSizes,undefined)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})
