const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{readTable}=require('../lib/drawing-tables.cjs')
test('행 번호 혼동으로 첫 데이터를 빼지 않고 격자 좌표를 보존하며 독립 재판독 불일치를 보류',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bid-table-')),image=path.join(dir,'row.png');await fs.writeFile(image,'test')
 const table={id:'t0',bbox:[.1,.2,.9,.6],rows:[[.1,.2,.9,.3],[.1,.3,.9,.4],[.1,.4,.9,.5],[.1,.5,.9,.6]]},seen=[]
 const options={env:{LLM_BASE_URL:'http://localhost:11434/v1',LLM_MODEL:'test',LLM_API_KEY:'test'},cacheOptions:{dir},crop:async(f,p,box)=>{assert.ok(box[1]>=.2&&box[3]<=.6);return image},fetcher:async(u,o)=>{const body=JSON.parse(o.body),ctx=JSON.parse(body.messages[1].content[0].text),prompt=body.messages[0].content;assert.equal(ctx.billItems,undefined);let value
  if(ctx.rowCount)value={type:'fan',dataRows:[3],headerEnd:2}
  else {seen.push(...ctx.rows);value={rows:ctx.rows.map(row=>row===1?{row,kind:'header'}:{row,kind:'item',family:'supply_fan',tag:row===2?'SF-1':'SF-2',quantity:row===2?(prompt.includes('이 행만 독립 재판독')?3:prompt.includes('독립 재판독')?2:1):1,designFlow:30389,productFlow:34000,pressure:48,motorEachKw:5.2,motorCount:2,dimensions:[]})}}
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(value)},finish_reason:'stop'}]})}
 }}
 try{const result=await readTable({sha256:'a',id:'f',name:'도면.pdf'},3,table,{width:2400,height:1700},{kind:'schedule',discipline:'mechanical',revision:'after'},options);assert.ok(seen.includes(2));assert.equal(result.observations.length,2);const first=result.observations.find(o=>o.tags.includes('SF-1'));assert.equal(first.quantity,null);assert.equal(first.verification.quantityAgreed,false);assert.deepEqual(first.bbox,table.rows[2]);assert.equal(first.bboxSource,'검출한 표 격자 행');assert.equal(result.observations.find(o=>o.tags.includes('SF-2')).quantity,1)}finally{await fs.rm(dir,{recursive:true,force:true})}
})
