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
   dataStore:{readNotices:()=>({notices:[]})}})
  let source=fs.readFileSync('server.mjs','utf8').replace(/^import .*\n/gm,'')
  source=source.replaceAll("new URL(file,import.meta.url)","'index.html'").replaceAll("new URL('app.js',import.meta.url)","'app.js'")
  vm.runInContext(source,context)
  let r=response();await handler(request('POST','/setup','http://127.0.0.1:8787','pw=1'),r);assert.equal(r.status,303)
  const account=JSON.parse(fs.readFileSync(path.join(dir,'account.json')));assert.equal(account.user,undefined)
  // Legacy username fields do not require a username on entry.
  fs.writeFileSync(path.join(dir,'account.json'),JSON.stringify({...account,user:'legacy'}))
  r=response();await handler(request('POST','/login','https://evil.example','pw=1'),r);assert.equal(r.status,403)
  r=response();await handler(request('POST','/login','https://test.trycloudflare.com','pw=wrong'),r);assert.equal(r.headers.Location,'/?invalid')
  r=response();await handler(request('POST','/login','https://test.trycloudflare.com','pw=1'),r);assert.equal(r.status,303);assert.match(r.headers['Set-Cookie'],/; Secure/)
  const cookie=r.headers['Set-Cookie'].split(';')[0]
  r=response();await handler(request('GET','/notices',undefined,'',cookie),r);assert.equal(r.status,200)
  r=response();await handler(request('POST','/logout','https://test.trycloudflare.com','',cookie),r);assert.match(r.headers['Set-Cookie'],/Max-Age=0/)
  r=response();await handler(request('GET','/notices',undefined,'',cookie),r);assert.equal(r.status,401)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})
test('포트와 공개 origin 설정 검증',()=>{
 assert.equal(settings({PORT:'8788'}).local,'http://127.0.0.1:8788')
 for(const PORT of ['0','no','65536'])assert.throws(()=>settings({PORT}))
 for(const BIDPILOT_PUBLIC_ORIGIN of ['http://test.example','https://test.example/path','https://test.example/'])assert.throws(()=>settings({BIDPILOT_PUBLIC_ORIGIN}))
})
