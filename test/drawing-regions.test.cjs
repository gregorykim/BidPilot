const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process'),{python}=require('../lib/document-parser.cjs')
test('검정·빨강 격자에서 도면 표의 실제 행 좌표를 검출',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bid-grid-')),image=path.join(dir,'grid.png')
 try{execFileSync(python(),['-c',`import cv2,numpy as np,sys
im=np.full((1500,2000,3),255,np.uint8)
for y in range(400,801,50):cv2.line(im,(100,y),(900,y),(0,0,0) if y in (400,800) else (0,0,255),1)
for x in range(100,901,100):cv2.line(im,(x,400),(x,800),(0,0,0),1)
cv2.imwrite(sys.argv[1],im)`,image]);const output=JSON.parse(execFileSync(python(),['scripts/drawing_regions.py',image],{encoding:'utf8'}));assert.equal(output.width,2000);assert.equal(output.height,1500);assert.equal(output.tables.length,1);const table=output.tables[0];assert.equal(table.rows.length,8);assert.ok(Math.abs(table.rows[0][1]-400/1500)<.002);assert.ok(Math.abs(table.rows[0][3]-450/1500)<.002)}finally{await fs.rm(dir,{recursive:true,force:true})}
})
