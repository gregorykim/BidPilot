const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process')
const parser=require('../lib/document-parser.cjs'),{extractQuantities}=require('../lib/quantity.cjs')
test('실제 XLSX 빈 선두·병합 헤더·수식 캐시 누락을 안전하게 읽고 셀 주소 보존',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bid-doc-')),file=path.join(dir,'source.bin')
 try{
 execFileSync(parser.python(),['-c',"from openpyxl import Workbook; import sys; w=Workbook();s=w.active;s.title='공종별내역서';s.append(['품 명','규격','단위','수량','합계']);s.append([None,None,None,None,'단가']);s.append(['급기팬','600*600','대',2,None]);s.append(['덕트','','m','=SUM(1,2)',None]);w.save(sys.argv[1])",file])
 const result=await parser.parse({path:file,name:'내역서.xlsx'})
 assert.equal(result.format,'xlsx');const items=extractQuantities({id:'f',name:'내역서.xlsx',parsed:result})
 assert.equal(items.length,2);assert.equal(items[0].quantity,2);assert.equal(items[0].source.location,'공종별내역서!D3');assert.equal(items[1].quantity,null)
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})
