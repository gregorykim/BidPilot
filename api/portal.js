const {createHmac,createHash,timingSafeEqual}=require('node:crypto')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const {readNotices,snapshot}=require('../lib/data.cjs')
const {companyBids}=require('../lib/award-stats.cjs')
const {analysisFor}=require('../lib/analysis-service.cjs')
const {lookupCompany}=require('../lib/company-registry.cjs')
const {companyReferences}=require('../lib/company-references.cjs')
const {noticeDetails}=require('../lib/notice-details-service.cjs')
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
  if(['estimate','estimate-compare','estimate-vision','estimate-scan','estimate-pricing','estimate-file','company-estimates','company-estimates-delete'].includes(op)){
    if(!logged)return res.writeHead(401).end()
    res.setHeader('Content-Type','application/json; charset=utf-8')
    return res.writeHead(503).end(JSON.stringify({error:'수량·견적 초안은 Python·Poppler가 있는 로컬 서버에서 사용합니다.'}))
  }
  if(op==='recommendations'&&req.method==='POST'){
    if(!logged)return res.writeHead(401).end()
    if(req.headers.origin!=='https://'+req.headers.host)return res.writeHead(403).end()
    res.setHeader('Content-Type','application/json; charset=utf-8')
    let fields;try{fields=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.writeHead(400).end()}
    const result=await require('../lib/recommendation-service.cjs').recommend(fields?.ids,{cacheOptions:process.env.VERCEL?{dir:'/tmp/bidpilot-cache'}:{}})
    return res.writeHead(result.status).end(JSON.stringify(result.body))
  }
  if(op==='collection-status'&&['GET','POST'].includes(req.method)){
    if(!logged)return res.writeHead(401).end()
    if(req.method==='POST'&&req.headers.origin!=='https://'+req.headers.host)return res.writeHead(403).end()
    res.setHeader('Content-Type','application/json; charset=utf-8')
    return res.end(JSON.stringify({...require('../lib/collection-service.cjs').status(),supported:false,error:'로컬 수집기를 실행하세요.'}))
  }
  if(op==='api-usage'&&req.method==='GET'){
    if(!logged)return res.writeHead(401).end()
    res.setHeader('Content-Type','application/json; charset=utf-8')
    return res.end(JSON.stringify(require('../lib/api-usage.cjs').summary()))
  }
  if(op==='notice-details'&&req.method==='GET'){
    if(!logged)return res.writeHead(401).end()
    res.setHeader('Content-Type','application/json; charset=utf-8')
    const notice=require('../lib/data.cjs').readNotice(req.query?.id,{awards:true})
    return res.writeHead(notice?200:404).end(JSON.stringify(notice?{notice,storedOnly:true}:{error:'공고를 찾지 못했습니다.'}))
  }
  if(op==='notice-details'&&req.method==='POST'){
    res.setHeader('Content-Type','application/json; charset=utf-8')
    if(!logged)return res.writeHead(401).end(JSON.stringify({error:'비밀번호를 입력해 다시 진입하세요.'}))
    if(req.headers.origin!=='https://'+req.headers.host)return res.writeHead(403).end(JSON.stringify({error:'요청 출처를 확인하세요.'}))
    const result=await noticeDetails(req.query?.id)
    return res.writeHead(result.status).end(JSON.stringify(result.body))
  }
  if(op==='company-bids'&&req.method==='GET'){
    res.setHeader('Content-Type','application/json; charset=utf-8')
    if(!logged)return res.writeHead(401).end(JSON.stringify({error:'비밀번호를 입력해 다시 진입하세요.'}))
    const result=companyBids(req.query?.bizno,snapshot().notices)
    return res.writeHead(result.status).end(JSON.stringify(result.body))
  }
  if(op==='company-references'&&req.method==='GET'){
    res.setHeader('Content-Type','application/json; charset=utf-8')
    if(!logged)return res.writeHead(401).end(JSON.stringify({error:'비밀번호를 입력해 다시 진입하세요.'}))
    const result=companyReferences(req.query?.bizno)
    return res.writeHead(result.status).end(JSON.stringify(result.body))
  }
  if(op==='company-info'&&req.method==='GET'){
    res.setHeader('Content-Type','application/json; charset=utf-8')
    if(!logged)return res.writeHead(401).end(JSON.stringify({error:'비밀번호를 입력해 다시 진입하세요.'}))
    const result=await lookupCompany(req.query?.bizno,{cacheOptions:process.env.VERCEL?{dir:'/tmp/bidpilot-cache'}:{}})
    return res.writeHead(result.status).end(JSON.stringify(result.body))
  }
  if(op==='analysis'&&['GET','POST'].includes(req.method)){
    res.setHeader('Content-Type','application/json; charset=utf-8')
    if(!logged)return res.writeHead(401).end(JSON.stringify({error:'비밀번호를 입력해 다시 진입하세요.'}))
    if(req.method==='POST'&&req.headers.origin!=='https://'+req.headers.host)return res.writeHead(403).end(JSON.stringify({error:'요청 출처를 확인하세요.'}))
    const result=await analysisFor(req.query?.id,{cachedOnly:req.method==='GET'})
    return res.writeHead(result.status).end(JSON.stringify(result.body))
  }
  if(req.method==='GET'){
    if(['notices','app','eligibility','company','company-script','estimate-view','estimate-script','estimate-math','guide','state-script'].includes(op)){
      if(!logged)return res.writeHead(401).end('로그인이 필요합니다.')
      res.setHeader('Content-Type',['company','estimate-view','guide'].includes(op)?'text/html; charset=utf-8':op!=='notices'?'text/javascript; charset=utf-8':'application/json; charset=utf-8')
      return res.end(op!=='notices'?readFileSync(join(process.cwd(),({eligibility:'eligibility.js',app:'app.js',company:'company.html','company-script':'company.js','estimate-view':'estimate.html','estimate-script':'estimate.js','estimate-math':'estimate-math.js',guide:'guide.html','state-script':'state.js'})[op]),'utf8'):JSON.stringify(readNotices()))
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
