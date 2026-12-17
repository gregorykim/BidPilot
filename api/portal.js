const {createHmac,createHash,timingSafeEqual}=require('node:crypto')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const {readNotices}=require('../lib/data.cjs')
const digest=value=>createHash('sha256').update(value).digest()
const equal=(a,b)=>timingSafeEqual(digest(a),digest(b))

module.exports=async function portal(req,res){
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('X-Robots-Tag','noindex, nofollow')
  const {BIDPILOT_PASSWORD:pw,BIDPILOT_SECRET:key}=process.env
  if(!pw||!key||key.length<32||pw===key){
    res.setHeader('Content-Type','text/plain; charset=utf-8')
    return res.writeHead(503).end('BidPilot 계정 환경변수를 확인하세요.')
  }
  const sign=t=>createHmac('sha256',key).update(JSON.stringify([req.headers.host,pw,t])).digest('hex')
  const cookie=(req.headers.cookie||'').match(/(?:^|; *)__Host-bp=(\d+)\.([a-f0-9]{64})(?:;|$)/)
  const logged=cookie && Number(cookie[1])>Date.now() && equal(cookie[2],sign(cookie[1]))
  const op=req.query?.op
  if(req.method==='GET'){
    if(['notices','app'].includes(op)){
      if(!logged)return res.writeHead(401).end('로그인이 필요합니다.')
      res.setHeader('Content-Type',op==='app'?'text/javascript; charset=utf-8':'application/json; charset=utf-8')
      return res.end(op==='app'?readFileSync(join(process.cwd(),'app.js'),'utf8'):JSON.stringify(readNotices()))
    }
    if(op==='status'){
      res.setHeader('Content-Type','application/json')
      return res.end('{"setup":false}')
    }
    res.setHeader('Content-Type','text/html; charset=utf-8')
    const page=readFileSync(join(process.cwd(),logged?'dashboard.html':'index.html'),'utf8')
    return res.end(page.replace('이 PC에서만 접속 가능','승인된 계정만 접속 가능'))
  }
  if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host)return res.writeHead(403).end()
  const redirect=location=>res.writeHead(303,{Location:location}).end()
  const session=(value,seconds)=>res.setHeader('Set-Cookie',
    '__Host-bp='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+seconds)
  if(op==='logout'){
    session('',0)
    return redirect('/')
  }
  if(op!=='login'||!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))return res.writeHead(400).end()
  const fields=new URLSearchParams(req.body)
  if(!equal(fields.get('pw')||'',pw))return redirect('/?invalid')
  const expiry=String(Date.now()+28800000)
  session(expiry+'.'+sign(expiry),28800)
  return redirect('/')
}
