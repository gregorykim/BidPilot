import {createServer} from 'node:http'
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'

import dataStore from './lib/data.cjs'
import originConfig from './lib/origins.cjs'

const home=process.env.BIDPILOT_ACCOUNT_DIR||join(homedir(),'.bidpilot')
const account=join(home,'account.json')
const {port,local:origin,publicOrigin,allowedOrigins}=originConfig.settings()
const secret=()=>randomBytes(32).toString('hex')
const derive=(password,salt)=>scryptSync(password,salt,64)
let session='',expires=0,attempts=[]
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'")
  const send=(status,body='',type='text/plain')=>{
    res.writeHead(status,{'Content-Type':type+'; charset=utf-8'})
    res.end(body)
  }
  const redirect=(location='/')=>{
    res.setHeader('Location',location)
    send(303)
  }
  try{
    if(req.headers.host!==new URL(origin).host&&(!publicOrigin||req.headers.host!==new URL(publicOrigin).host))return send(403)
    const secure=publicOrigin&&req.headers.origin===publicOrigin?'; Secure':''
    const loggedIn=Date.now()<expires && (req.headers.cookie||'').split(/; */).includes('bp='+session)
    const path=new URL(req.url,origin).pathname
    if(req.method==='GET'){
      if(path==='/status')return send(200,JSON.stringify({setup:!existsSync(account)}),'application/json')
      if(['/notices','/app.js'].includes(path)){
        if(!loggedIn)return send(401,'로그인이 필요합니다.')
        if(path==='/notices')return send(200,JSON.stringify(dataStore.readNotices()),'application/json')
        return send(200,readFileSync(new URL('app.js',import.meta.url)),'text/javascript')
      }
      if(path==='/dashboard.html'&&!loggedIn)return redirect()
      if(!['/','/dashboard.html','/index.html'].includes(path))return send(404)
      const file=loggedIn?'dashboard.html':'index.html'
      return send(200,readFileSync(new URL(file,import.meta.url),'utf8').replace('이 PC에서만 접속 가능',publicOrigin?'비밀번호로 보호된 임시 미리보기':'이 PC에서만 접속 가능'),'text/html')
    }
    if(req.method!=='POST'||!allowedOrigins.includes(req.headers.origin))return send(403)
    if(path==='/logout'){
      if(loggedIn){session='';expires=0}
      res.setHeader('Set-Cookie','bp=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'+secure)
      return redirect()
    }
    if(!['/setup','/login'].includes(path))return send(404)
    let body=''
    for await(const chunk of req){
      body+=chunk
      if(body.length>4096)return send(413)
    }
    attempts=attempts.filter(t=>Date.now()-t<60000)
    if(attempts.length>=6)return redirect('/?limit')
    attempts.push(Date.now())
    const fields=new URLSearchParams(body)
    const pw=fields.get('pw')||''
    if(path==='/setup'){
      if(existsSync(account))return send(403)
      if(!pw)return redirect('/?setup')
      const salt=secret(), hash=derive(pw,salt).toString('hex')
      mkdirSync(home,{recursive:true,mode:0o700})
      writeFileSync(account,JSON.stringify({salt,hash}),{flag:'wx',mode:0o600})
    }else{
      if(!existsSync(account))return redirect()
      const record=JSON.parse(readFileSync(account,'utf8'))
      if(!timingSafeEqual(derive(pw,record.salt),Buffer.from(record.hash,'hex')))return redirect('/?invalid')
    }
    attempts=[]
    session=secret()
    expires=Date.now()+8*3600000
    res.setHeader('Set-Cookie','bp='+session+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800'+secure)
    redirect()
  }catch{send(500,'계정 파일 또는 페이지를 확인하세요.')}
})
server.on('error',err=>{console.error(err.message);process.exitCode=1})
server.listen(port,'127.0.0.1',()=>console.log('BidPilot '+origin))
