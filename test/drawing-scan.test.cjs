const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const {reconcile,quantityFor}=require('../lib/drawing-reconcile.cjs'),{run}=require('../lib/drawing-scan.cjs'),{extract}=require('../lib/drawing-page.cjs')
const sheet={kind:'plan',discipline:'mechanical',revision:'proposed',number:'M-01',area:'1층'}
const obs=(extra={})=>({name:'급기팬',spec:'A',unit:'대',quantity:3,basis:'explicit',scope:'install',aggregation:'page_total',tags:[],quote:'급기팬 3대',location:'중앙',bbox:[.1,.2,.4,.5],fileId:'f',fileName:'도면.pdf',page:1,sheet,textCorroborated:true,...extra})
const bill=[{id:'a',name:'급기팬',spec:'A',unit:'대',quantity:2,source:{fileName:'내역.xlsx',location:'D5'}}]
const pages=observations=>[{status:'complete',result:{observations}}]
test('독립 도면과 내역의 차이·누락 후보를 만들고 다른 공종·범례·기존 시설은 제외',()=>{
 const result=reconcile(pages([obs(),obs({name:'후드',quantity:1,bbox:[.5,.5,.7,.7]}),obs({name:'소화기',sheet:{...sheet,discipline:'fire'}}),obs({name:'기존팬',scope:'existing'}),obs({name:'범례팬',sheet:{...sheet,kind:'legend'}})]),bill,{title:'기계설비공사'})
 assert.equal(result.findings[0].status,'수량 차이 후보');assert.equal(result.findings[0].delta,1);assert.equal(result.findings[0].billSources[0].source.location,'D5');assert.equal(result.findings[1].status,'내역 누락 후보');assert.equal(result.excluded.length,3);assert.deepEqual(result.findings[0].references[0].bbox,[.1,.2,.4,.5]);assert.equal(bill[0].quantity,2)
})
test('규격·단위·동의어와 철거 범위를 구분하며 불명확한 반복 수량을 합산하지 않음',()=>{
 const result=reconcile(pages([obs({name:'급기FAN',spec:'B'}),obs({scope:'remove'})]),bill,{title:'기계공사'})
 assert.equal(result.findings.find(f=>f.scope==='install').status,'품명·규격·단위 확인');assert.equal(result.findings.find(f=>f.scope==='remove').status,'내역 누락 후보')
 assert.equal(quantityFor([obs(),obs({page:2})]).quantity,null)
 assert.equal(quantityFor([obs({quantity:2,aggregation:'occurrence',tags:['F1','F2']}),obs({quantity:2,aggregation:'occurrence',tags:['F2','F3'],page:2})]).quantity,3)
 const conflict=reconcile(pages([obs(),obs({quantity:4})]),bill,{title:'기계공사'});assert.equal(conflict.findings[0].drawingQuantity,null)
})
test('페이지 저장 후 재시작은 처리된 페이지를 재호출하지 않고 실패 페이지 재시도와 상한을 표시',async()=>{
 const manifest={noticeId:'test',items:bill,files:[{id:'f',name:'도면.pdf',role:'drawing',format:'pdf',status:'parsed'}]},calls=[],options={env:{LLM_MODEL:'vision'},getFile:async()=>({id:'f',sha256:'hash',path:'/nonexistent'}),countPages:async()=>3,extract:async(file,page)=>{calls.push(page);if(page===2)throw Error('failure');return {value:{coverage:'clear',observations:[obs({page})]}}}}
 await run(manifest,{title:'기계공사'},options);assert.deepEqual(calls,[1,2,3]);assert.equal(manifest.drawingScan.status,'partial');assert.equal(manifest.drawingScan.failedPages,1)
 await run(manifest,{title:'기계공사'},options);assert.equal(calls.length,3)
 await run(manifest,{title:'기계공사'},{...options,retryFailed:true,extract:async(f,p)=>{calls.push(p);return {value:{coverage:'limited',observations:[]}}}});assert.deepEqual(calls,[1,2,3,2]);assert.equal(manifest.drawingScan.status,'complete');assert.equal(manifest.drawingScan.limitedPages,1)
 const limited=structuredClone(manifest);delete limited.drawingScan;await run(limited,{title:'기계公사'},{...options,env:{LLM_MODEL:'vision',BIDPILOT_DRAWING_MAX_PAGES:'1'}});assert.equal(limited.drawingScan.totalPages,3);assert.equal(limited.drawingScan.plannedPages,1);assert.equal(limited.drawingScan.status,'partial')
})
test('일시중지 후에는 대기 페이지부터 이어서 추출',async()=>{
 const controller=new AbortController(),manifest={noticeId:'test',items:bill,files:[{id:'f',name:'도면.pdf',role:'drawing',format:'pdf',status:'parsed'}]},calls=[]
 const options={getFile:async()=>({id:'f',sha256:'hash',path:'/missing'}),countPages:async()=>2,env:{LLM_MODEL:'v'},extract:async(f,p)=>{calls.push(p);controller.abort();return {value:{coverage:'clear',observations:[]}}}}
 await run(manifest,{}, {...options,signal:controller.signal});assert.equal(manifest.drawingScan.status,'paused');assert.equal(manifest.drawingScan.completedPages,1)
 await run(manifest,{}, {...options,extract:async(f,p)=>{calls.push(p);return {value:{coverage:'clear',observations:[]}}}});assert.deepEqual(calls,[1,2]);assert.equal(manifest.drawingScan.status,'complete')
})
test('모델 입력에 내역서가 없고 페이지·좌표를 보존하며 길이 계수와 범례의 수량을 억제',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'drawing-page-')),image=path.join(dir,'p.png');await fs.writeFile(image,'test')
 let data={sheet,coverage:'clear',warnings:[],observations:[obs()]};for(const r of data.observations)for(const k of ['sheet','fileId','fileName','page','textCorroborated'])delete r[k]
 let request
 const options={env:{LLM_BASE_URL:'http://localhost:11434/v1',LLM_MODEL:'test',LLM_API_KEY:'test'},cacheOptions:{dir},render:async()=>image,pageText:'급기팬 3대',fetcher:async(u,o)=>{request=JSON.parse(o.body);return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(data)}}]})}}}
 try{
 const result=await extract({id:'f',name:'도면.pdf',sha256:'a'},8,options);assert.equal(result.value.observations[0].page,8);assert.equal(result.value.observations[0].textCorroborated,true);assert.deepEqual(JSON.parse(request.messages[1].content[0].text),{fileName:'도면.pdf',page:8});assert.equal(result.value.observations[0].quantity,3)
 data={...data,sheet:{...sheet,kind:'legend'}};assert.equal((await extract({id:'f',name:'도면.pdf',sha256:'b'},1,options)).value.observations[0].quantity,null)
 data={...data,sheet,observations:[{...data.observations[0],unit:'m',basis:'counted'}]};assert.equal((await extract({id:'f',name:'도면.pdf',sha256:'c'},1,options)).value.observations[0].quantity,null)
 data.observations[0].bbox=[0,0,2,2];await assert.rejects(extract({id:'f',name:'도면.pdf',sha256:'d'},1,options),/위치 근거/)
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})

test('모델 응답이 토큰 제한으로 잘렸으면 JSON이 읽혀도 완료로 저장하지 않음',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'drawing-truncated-')),image=path.join(dir,'p.png');await fs.writeFile(image,'test')
 try{await assert.rejects(extract({id:'f',name:'도면.pdf',sha256:'truncated'},1,{env:{LLM_BASE_URL:'http://localhost:11434/v1',LLM_MODEL:'test',LLM_API_KEY:'test'},cacheOptions:{dir},render:async()=>image,fetcher:async()=>({ok:true,json:async()=>({choices:[{finish_reason:'length',message:{content:JSON.stringify({sheet,coverage:'clear',warnings:[],observations:[]})}}]})})}),/응답 길이 제한/)}finally{await fs.rm(dir,{recursive:true,force:true})}
})
test('페이지는 처리됐어도 표 일부 실패면 부분 처리이며 미완료 페이지만 재시도',async()=>{
 const manifest={noticeId:'test',items:bill,files:[{id:'f',name:'도면.pdf',role:'drawing',format:'pdf',status:'parsed'}]},calls=[],options={env:{LLM_MODEL:'vision'},getFile:async()=>({id:'f',sha256:'partial-table',path:'/missing'}),countPages:async()=>2,extract:async(f,page)=>{calls.push(page);return {value:{coverage:'limited',observations:[],incomplete:page===1}}}}
 await run(manifest,{},options);assert.equal(manifest.drawingScan.status,'partial');assert.equal(manifest.drawingScan.failedPages,0)
 await run(manifest,{}, {...options,retryFailed:true,extract:async(f,page)=>{calls.push(page);return {value:{coverage:'clear',observations:[]}}}});assert.deepEqual(calls,[1,2,1]);assert.equal(manifest.drawingScan.status,'complete')
})
