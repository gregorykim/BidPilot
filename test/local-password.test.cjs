const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const crypto=require('node:crypto')
const {settings}=require('../lib/origins.cjs')
function response(){return {headers:{},status:200,setHeader(k,v){this.headers[k]=v},writeHead(code,headers={}){this.status=code;Object.assign(this.headers,headers)},end(body){this.body=body}}}
function request(method,url,origin,body='',cookie=''){
 return {method,url,headers:{host:'127.0.0.1:8787',origin,cookie},async *[Symbol.asyncIterator](){yield Buffer.from(body)}}
}
test('비밀번호만으로 설정·입장, 외부 origin 검증, Secure 쿠키, 잠그기',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bidpilot-password-'))
 try{
  let handler
  const context=vm.createContext({Buffer,URL,URLSearchParams,Date,console:{log(){},error(){}},process:{env:{BIDPILOT_ACCOUNT_DIR:dir}},
   createServer:fn=>{handler=fn;return {on(){},listen(){}}},...crypto,...fs,...path,
   homedir:()=>dir,originConfig:{settings:()=>settings({BIDPILOT_PUBLIC_ORIGIN:'https://test.trycloudflare.com'})},
   noticeDetailService:{noticeDetails:async()=>({status:200,body:{notice:{id:'n'}}})},
   analysisService:{analysisFor:async()=>({status:200,body:{available:false}})},
   estimateService:{read:async()=>({files:[{id:'f',format:'hwp'}]}),documentView:async()=>({status:200,body:{format:'hwp',blocks:[]}}),applyPricing:async()=>({status:200,body:{pricing:{basisDate:'2026-12-21'}}}),state:async()=>({status:200,body:{status:'idle'}}),start:async()=>({status:202,body:{running:true}}),startComparison:async()=>({status:202,body:{running:true}}),startVision:async()=>({status:202,body:{running:true}}),startDrawingScan:async()=>({status:202,body:{running:true}})},
   recommendationService:{recommend:async()=>({status:200,body:{rankings:[]}})},
   collectionService:{status:()=>({running:false,due:false}),refresh:()=>({running:true}),stop(){}},
   apiUsage:{summary:()=>({requests:0})},
   attachmentStore:{storedFile:async(id,file)=>file==='f'?{id:'f',name:'a.hwp',path:'/nonexistent'}:null},
   companyEstimates:{list:()=>[],KINDS:['기타'],add:async(buffer,meta)=>({status:200,body:{bytes:buffer.length,meta}}),remove:async id=>({status:200,body:{id}})},
   dataStore:{readNotices:()=>({notices:[]}),readNotice:()=>({id:'n',info:[{label:'계약 방법',value:'제한경쟁'}]})}})
  let source=fs.readFileSync('server.mjs','utf8').replace(/^import .*\n/gm,'')
  source=source.replaceAll("new URL(file,import.meta.url)","'index.html'").replaceAll("new URL(asset,import.meta.url)","asset")
  vm.runInContext(source,context)
  let r=response();await handler(request('POST','/setup','http://127.0.0.1:8787','pw=1'),r);assert.equal(r.status,303)
  const account=JSON.parse(fs.readFileSync(path.join(dir,'account.json')));assert.equal(account.user,undefined)
  // Legacy username fields do not require a username on entry.
  fs.writeFileSync(path.join(dir,'account.json'),JSON.stringify({...account,user:'legacy'}))
  r=response();await handler(request('POST','/login','https://evil.example','pw=1'),r);assert.equal(r.status,403)
  r=response();await handler(request('POST','/login','https://test.trycloudflare.com','pw=wrong'),r);assert.equal(r.headers.Location,'/?invalid')
  r=response();await handler(request('POST','/login','https://test.trycloudflare.com','pw=1'),r);assert.equal(r.status,303);assert.match(r.headers['Set-Cookie'],/; Secure/)
  const cookie=r.headers['Set-Cookie'].split(';')[0]
  r=response();await handler(request('POST','/recommendations','https://test.trycloudflare.com','{"ids":["n"]}'),r);assert.equal(r.status,401)
  r=response();await handler(request('POST','/recommendations','https://evil.example','{"ids":["n"]}',cookie),r);assert.equal(r.status,403)
  r=response();await handler(request('POST','/recommendations','https://test.trycloudflare.com','{"ids":["n"]}',cookie),r);assert.equal(r.status,200)
  r=response();await handler(request('POST','/company-estimates?name=a.xlsx&kind=%EA%B8%B0%ED%83%80','https://test.trycloudflare.com','xx'),r);assert.equal(r.status,401)
  r=response();await handler(request('POST','/company-estimates?name=a.xlsx','https://evil.example','xx',cookie),r);assert.equal(r.status,403)
  r=response();await handler(request('POST','/company-estimates?name=a.xlsx&kind=%EA%B8%B0%ED%83%80&month=2025-03&tax=unknown','https://test.trycloudflare.com','xyz',cookie),r);assert.equal(r.status,200);assert.deepEqual(JSON.parse(r.body),{bytes:3,meta:{fileName:'a.xlsx',label:null,kind:'기타',month:'2025-03',taxBasis:'unknown'}})
  r=response();await handler({...request('POST','/company-estimates?name=a.xlsx','https://test.trycloudflare.com','',cookie),headers:{host:'127.0.0.1:8787',origin:'https://test.trycloudflare.com',cookie,'content-length':String(21*1024*1024)}},r);assert.equal(r.status,413)
  r=response();await handler(request('GET','/company-estimates','',''),r);assert.equal(r.status,401)
  r=response();await handler(request('GET','/estimate-document?id=n&file=x','',''),r);assert.equal(r.status,401)
  r=response();await handler(request('GET','/document-view','',''),r);assert.equal(r.status,401)
  r=response();await handler(request('GET','/estimate-file?id=n&file=f','','',cookie),r);assert.equal(r.status,404,'원본 내려받기 차단')
  r=response();await handler(request('GET','/estimate-file?id=n&file=f&preview=1&page=1','','',cookie),r);assert.equal(r.status,400,'PDF가 아니면 페이지 이미지 없음')
  r=response();await handler(request('GET','/estimate-document?id=n&file=f','','',cookie),r);assert.equal(r.status,200)
  r=response();await handler(request('GET','/estimate-document?id=n&file=zz','','',cookie),r);assert.equal(r.status,404)
  r=response();await handler(request('GET','/company-estimates','','',cookie),r);assert.equal(r.status,200)
  r=response();await handler(request('POST','/analysis?id=n','https://test.trycloudflare.com'),r);assert.equal(r.status,401)
  r=response();await handler(request('POST','/analysis?id=n','https://evil.example','',cookie),r);assert.equal(r.status,403)
  r=response();await handler(request('GET','/analysis?id=n',undefined,'',cookie),r);assert.equal(r.status,200)
  r=response();await handler(request('POST','/analysis?id=n','https://test.trycloudflare.com','',cookie),r);assert.equal(r.status,200)
  r=response();await handler(request('GET','/notices',undefined,'',cookie),r);assert.equal(r.status,200)
  r=response();await handler(request('GET','/estimate?id=n',undefined),r);assert.equal(r.status,401)
  r=response();await handler(request('GET','/estimate-file?id=n&file=abc',undefined),r);assert.equal(r.status,401)
  r=response();await handler(request('GET','/estimate?id=n',undefined,'',cookie),r);assert.equal(r.status,200)
  r=response();await handler(request('GET','/estimate-view?id=n',undefined,'',cookie),r);assert.equal(r.status,200);assert.match(r.body.toString(),/수량·견적 초안/)
  r=response();await handler(request('POST','/estimate?id=n','https://evil.example','',cookie),r);assert.equal(r.status,403)
  r=response();await handler(request('POST','/estimate?id=n','https://test.trycloudflare.com','',cookie),r);assert.equal(r.status,202)
  r=response();await handler(request('POST','/estimate-pricing?id=n','https://test.trycloudflare.com','{}'),r);assert.equal(r.status,401)
  r=response();await handler(request('POST','/estimate-pricing?id=n','https://evil.example','{}',cookie),r);assert.equal(r.status,403)
  r=response();await handler(request('POST','/estimate-pricing?id=n','https://test.trycloudflare.com','{"basisDate":"2026-12-21"}',cookie),r);assert.equal(r.status,200)
  r=response();await handler(request('POST','/estimate-scan?id=n','https://test.trycloudflare.com','{}'),r);assert.equal(r.status,401)
  r=response();await handler(request('POST','/estimate-scan?id=n','https://evil.example','{}',cookie),r);assert.equal(r.status,403)
  r=response();await handler(request('POST','/estimate-scan?id=n','https://test.trycloudflare.com','{"action":"start"}',cookie),r);assert.equal(r.status,202)
  r=response();await handler(request('GET','/collection-status',undefined),r);assert.equal(r.status,401)
  r=response();await handler(request('POST','/collection-status','https://evil.example','',cookie),r);assert.equal(r.status,403)
  r=response();await handler(request('POST','/collection-status','https://test.trycloudflare.com','',cookie),r);assert.equal(r.status,200);assert.equal(JSON.parse(r.body).running,true)
  r=response();await handler(request('GET','/api-usage',undefined),r);assert.equal(r.status,401)
  r=response();await handler(request('GET','/api-usage',undefined,'',cookie),r);assert.equal(r.status,200);assert.equal(JSON.parse(r.body).requests,0)
  r=response();await handler(request('GET','/notice-details?id=n',undefined),r);assert.equal(r.status,401)
  r=response();await handler(request('GET','/notice-details?id=n',undefined,'',cookie),r);assert.equal(r.status,200);assert.equal(JSON.parse(r.body).storedOnly,true);assert.equal(JSON.parse(r.body).notice.info[0].value,'제한경쟁')
  r=response();await handler(request('POST','/notice-details?id=n','https://test.trycloudflare.com'),r);assert.equal(r.status,401)
  r=response();await handler(request('POST','/notice-details?id=n','https://evil.example','',cookie),r);assert.equal(r.status,403)
  r=response();await handler(request('POST','/notice-details?id=n','https://test.trycloudflare.com','',cookie),r);assert.equal(r.status,200)
  r=response();await handler(request('POST','/logout','https://test.trycloudflare.com','',cookie),r);assert.match(r.headers['Set-Cookie'],/Max-Age=0/)
  r=response();await handler(request('GET','/notices',undefined,'',cookie),r);assert.equal(r.status,401)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})
test('포트와 공개 origin 설정 검증',()=>{
 assert.equal(settings({PORT:'8788'}).local,'http://127.0.0.1:8788')
 for(const PORT of ['0','no','65536'])assert.throws(()=>settings({PORT}))
 for(const BIDPILOT_PUBLIC_ORIGIN of ['http://test.example','https://test.example/path','https://test.example/'])assert.throws(()=>settings({BIDPILOT_PUBLIC_ORIGIN}))
})
