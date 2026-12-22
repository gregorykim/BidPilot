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
test('관리자 설정, 회사 선택 로그인, 외부 origin 검증, Secure 쿠키, 잠그기',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bidpilot-password-')),env={...process.env}
 // tenants.cjs는 실제 process.env의 계정·비공개 폴더를 읽는다.
 process.env.BIDPILOT_ACCOUNT_DIR=dir;process.env.BIDPILOT_PRIVATE_DIR=path.join(dir,'private')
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
   tenants:require('../lib/tenants.cjs'),
   dataStore:{readNotices:()=>({notices:[]}),readNotice:()=>({id:'n',info:[{label:'계약 방법',value:'제한경쟁'}]})}})
  let source=fs.readFileSync('server.mjs','utf8').replace(/^import .*\n/gm,'')
  source=source.replaceAll("new URL(file,import.meta.url)","'index.html'").replaceAll("new URL(asset,import.meta.url)","asset").replace(/new URL\(('[^']+'),import\.meta\.url\)/g,'$1')
  vm.runInContext(source,context)
  let r=response();await handler(request('POST','/setup','http://127.0.0.1:8787','pw=1'),r);assert.equal(r.status,303);assert.equal(r.headers.Location,'/admin')
  const account=JSON.parse(fs.readFileSync(path.join(dir,'account.json')));assert.equal(account.user,undefined)
  // Legacy username fields do not require a username on entry.
  fs.writeFileSync(path.join(dir,'account.json'),JSON.stringify({...account,user:'legacy'}))
  r=response();await handler(request('POST','/login','https://evil.example','pw=1'),r);assert.equal(r.status,403)
  r=response();await handler(request('POST','/login','https://test.trycloudflare.com','company=1198135103&pw=wrong'),r);assert.equal(r.headers.Location,'/?invalid')
  r=response();await handler(request('POST','/login','https://test.trycloudflare.com','company=1198135103&pw=1'),r);assert.equal(r.status,303);assert.match(r.headers['Set-Cookie'],/; Secure/)
  const cookie=r.headers['Set-Cookie'].split(';')[0]
  // 예전 단일 비밀번호는 관리자 비밀번호로 남고, 공개 참고자료의 회사가 같은 비밀번호로 등록된다.
  r=response();await handler(request('GET','/status'),r);assert.deepEqual(JSON.parse(r.body),{setup:false,companies:[{id:'1198135103',name:'(주)진현이엔지'}]})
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
  // 관리자: 회사 추가·비밀번호 변경. 관리자 세션으로는 공고 화면을 열 수 없다.
  r=response();await handler(request('POST','/login','https://test.trycloudflare.com','company=admin&pw=1'),r);assert.equal(r.headers.Location,'/admin')
  const adminCookie=r.headers['Set-Cookie'].split(';')[0]
  r=response();await handler(request('GET','/notices',undefined,'',adminCookie),r);assert.equal(r.status,401)
  r=response();await handler(request('GET','/',undefined,'',adminCookie),r);assert.equal(r.headers.Location,'/admin')
  r=response();await handler(request('GET','/admin/companies',undefined,'',cookie),r);assert.equal(r.status,401,'회사 세션은 관리자 아님')
  r=response();await handler(request('GET','/admin',undefined,'',cookie),r);assert.equal(r.status,200);assert.match(r.body.toString(),/action="\/login"/,'회사 세션으로 /admin을 열면 관리자 로그인 화면')
  r=response();await handler(request('GET','/admin/companies',undefined,'',adminCookie),r);assert.equal(JSON.parse(r.body).companies[0].sameAsAdmin,true)
  const add=JSON.stringify({action:'add',businessNumber:'123-45-67890',name:'다른회사',region:'부산',password:'b'})
  r=response();await handler(request('POST','/admin/companies','https://evil.example',add,adminCookie),r);assert.equal(r.status,403)
  r=response();await handler(request('POST','/admin/companies','https://test.trycloudflare.com',add,adminCookie),r);assert.equal(r.status,200)
  r=response();await handler(request('POST','/admin/companies','https://test.trycloudflare.com',add,adminCookie),r);assert.equal(r.status,409)
  assert.ok(!fs.readFileSync(path.join(dir,'companies.json'),'utf8').includes('"b"'),'비밀번호 원문 저장 안 함')
  r=response();await handler(request('POST','/admin/password','https://test.trycloudflare.com','{"password":"admin2"}',adminCookie),r);assert.equal(r.status,200)
  r=response();await handler(request('GET','/admin/companies',undefined,'',adminCookie),r);assert.equal(JSON.parse(r.body).companies[0].sameAsAdmin,false)
  // 다른 회사 로그인: 먼저 로그인한 세션은 유지되고 저장값은 회사별로 나뉜다.
  r=response();await handler(request('POST','/login','https://test.trycloudflare.com','company=1234567890&pw=1'),r);assert.equal(r.headers.Location,'/?invalid')
  r=response();await handler(request('POST','/login','https://test.trycloudflare.com','company=1234567890&pw=b'),r);assert.equal(r.headers.Location,'/')
  const other=r.headers['Set-Cookie'].split(';')[0]
  r=response();await handler(request('GET','/notices',undefined,'',cookie),r);assert.equal(r.status,200,'다른 사람이 로그인해도 기존 세션 유지')
  const review=JSON.stringify({key:'reviews',id:'n',value:{status:'검토',reason:''}})
  r=response();await handler(request('POST','/state','https://evil.example',review,other),r);assert.equal(r.status,403)
  r=response();await handler(request('POST','/state','https://test.trycloudflare.com',review,other),r);assert.equal(r.status,200)
  r=response();await handler(request('POST','/state','https://test.trycloudflare.com','{"key":"reviews","id":"n","value":"x"}',other),r);assert.equal(r.status,400)
  r=response();await handler(request('GET','/state',undefined,'',other),r);let state=JSON.parse(r.body);assert.equal(state.state.reviews.n.status,'검토');assert.equal(state.company.ai,false);assert.equal(state.company.region,'부산')
  r=response();await handler(request('GET','/state',undefined,'',cookie),r);state=JSON.parse(r.body);assert.deepEqual(state.state.reviews,{});assert.equal(state.company.legacyImport,true);assert.equal(state.company.ai,true)
  r=response();await handler(request('GET','/state',undefined,'',adminCookie),r);assert.equal(r.status,401)
  r=response();await handler(request('GET','/analysis?id=n',undefined,'',other),r);assert.equal(r.status,403,'공개 참고자료가 없는 회사는 AI 검토 없음')
  r=response();await handler(request('POST','/recommendations','https://test.trycloudflare.com','{"ids":["n"]}',other),r);assert.equal(r.status,403)
  // 예전 브라우저 저장값 옮기기는 서버 값을 덮어쓰지 않는다.
  r=response();await handler(request('POST','/state','https://test.trycloudflare.com',JSON.stringify({key:'import',value:{reviews:{n:{status:'제외'},m:{status:'보류'}},saved:['m'],profile:{companyName:'x'}}}),other),r)
  state=JSON.parse(r.body).state;assert.equal(state.reviews.n.status,'검토');assert.equal(state.reviews.m.status,'보류');assert.deepEqual(state.saved,['m']);assert.equal(state.profile.companyName,'x')
  r=response();await handler(request('POST','/logout','https://test.trycloudflare.com','',cookie),r);assert.match(r.headers['Set-Cookie'],/Max-Age=0/)
  r=response();await handler(request('GET','/notices',undefined,'',cookie),r);assert.equal(r.status,401)
  r=response();await handler(request('GET','/notices',undefined,'',other),r);assert.equal(r.status,200,'한 세션 잠그기는 다른 세션에 영향 없음')
 }finally{process.env.BIDPILOT_ACCOUNT_DIR=env.BIDPILOT_ACCOUNT_DIR;process.env.BIDPILOT_PRIVATE_DIR=env.BIDPILOT_PRIVATE_DIR;for(const k of ['BIDPILOT_ACCOUNT_DIR','BIDPILOT_PRIVATE_DIR'])if(env[k]===undefined)delete process.env[k];fs.rmSync(dir,{recursive:true,force:true})}
})
test('포트와 공개 origin 설정 검증',()=>{
 assert.equal(settings({PORT:'8788'}).local,'http://127.0.0.1:8788')
 for(const PORT of ['0','no','65536'])assert.throws(()=>settings({PORT}))
 for(const BIDPILOT_PUBLIC_ORIGIN of ['http://test.example','https://test.example/path','https://test.example/'])assert.throws(()=>settings({BIDPILOT_PUBLIC_ORIGIN}))
})
