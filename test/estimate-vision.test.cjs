const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{inspect}=require('../lib/estimate-vision.cjs')
test('도면 이미지 제안에 페이지·영역을 남기며 다른 공종이면 수량 제안을 확정하지 않음',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bid-vision-')),image=path.join(dir,'page.png');await fs.writeFile(image,Buffer.from('89504e470d0a1a0a','hex'))
 const env={LLM_BASE_URL:'http://localhost:11434/v1',LLM_API_KEY:'test',LLM_MODEL:'vision'},file={id:'f',name:'도면.pdf',sha256:'sha'},items=[{id:'a',name:'급기팬',spec:'600*600',unit:'대',quantity:2}]
 try{
 let scope='same',bbox=[.1,.2,.4,.5]
 const args={env,cacheOptions:{dir},render:async()=>image,fetcher:async(url,options)=>{const body=JSON.parse(options.body);assert.ok(body.messages[1].content.some(c=>c.type==='image_url'));assert.ok(!body.messages[1].content[0].text.includes('"quantity"'));return {ok:true,json:async()=>({model:'vision',choices:[{message:{content:JSON.stringify({scope,summary:'도면 부분 이미지',observations:[{id:'a',quantity:3,unit:'대',basis:'counted',quote:'FAN',location:'우측 기계실',bbox}]})}}]})}}}
 const result=await inspect(file,3,items,args)
 assert.equal(result.value.observations[0].page,3);assert.equal(result.value.observations[0].quantity,3);assert.equal(items[0].quantity,2);assert.match(result.value.observations[0].status,/검증 전/)
 scope='different';const other=await inspect({...file,sha256:'other'},3,items,args);assert.equal(other.value.observations[0].quantity,null)
 scope='same';bbox=[0,0,2,2];await assert.rejects(inspect({...file,sha256:'bad'},3,items,args),/영역 오류/)
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})
