import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'

import analysisService from './lib/analysis-service.cjs'
import referenceStore from './lib/company-references.cjs'
import companyRegistry from './lib/company-registry.cjs'
import noticeDetailService from './lib/notice-details-service.cjs'
import estimateService from './lib/estimate-service.cjs'
import attachmentStore from './lib/attachment-store.cjs'
import documentParser from './lib/document-parser.cjs'
import recommendationService from './lib/recommendation-service.cjs'
import collectionService from './lib/collection-service.cjs'
import apiUsage from './lib/api-usage.cjs'
import dataStore from './lib/data.cjs'
import awardStats from './lib/award-stats.cjs'
import originConfig from './lib/origins.cjs'
import tenants from './lib/tenants.cjs'
import companyEstimates from './lib/company-estimates.cjs'

const {port,local:origin,publicOrigin,allowedOrigins}=originConfig.settings()
const secret=()=>randomBytes(32).toString('hex')
// 로그인마다 세션을 따로 둔다(다른 사람이 로그인해도 먼저 들어온 사람이 쫓겨나지 않음). 값: {company|admin, expires}
const sessions=new Map()
let attempts=[]
function sessionOf(req){
  const token=(req.headers.cookie||'').split(/; */).find(c=>c.startsWith('bp='))?.slice(3)
  const s=token&&sessions.get(token)
  if(s&&Date.now()>=s.expires){sessions.delete(token);return null}
  return s?{...s,token}:null
}
// 공개 회사 참고자료(AI 검토·AI 순위의 입력)가 있는 회사만 AI 기능을 쓴다. 다른 회사에 이 회사 자료로 만든 결과를 보여주지 않는다.
const referenceCompany=String(JSON.parse(readFileSync(new URL('data/company-references.json',import.meta.url),'utf8')).businessNumber||'').replace(/\D/g,'')
const aiAllowed=company=>company===referenceCompany
const server=createServer((req,res)=>{const s=sessionOf(req);return tenants.context.run({company:s?.company||null},()=>handle(req,res,s))})
async function handle(req,res,current){{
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
    const loggedIn=Boolean(current?.company),admin=Boolean(current?.admin)
    const path=new URL(req.url,origin).pathname
    const readJSON=async(limit)=>{let body='';for await(const chunk of req){body+=chunk;if(body.length>limit)return {tooLarge:true}};try{return {value:JSON.parse(body)}}catch{return {}}}
    if(path==='/state'&&['GET','POST'].includes(req.method)){
      if(!loggedIn)return send(401,JSON.stringify({error:'로그인이 필요합니다.'}),'application/json')
      if(req.method==='GET'){const c=tenants.find(current.company);return send(c?200:404,JSON.stringify(c?{company:{id:c.id,name:c.name,businessNumber:c.businessNumber,region:c.region,legacyImport:Boolean(c.legacyImport),ai:aiAllowed(c.id)},state:tenants.readState(c.id)}:{error:'회사를 찾지 못했습니다.'}),'application/json')}
      if(!allowedOrigins.includes(req.headers.origin))return send(403)
      const body=await readJSON(2*1024*1024);if(body.tooLarge)return send(413);if(!body.value)return send(400)
      const result=tenants.updateState(current.company,body.value)
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(path==='/admin'||path.startsWith('/admin/')){
      // 회사로 로그인한 채 /admin을 열어도 관리자 로그인 화면을 보여 준다(조용히 목록으로 돌려보내지 않음).
      if(!admin)return path==='/admin'&&req.method==='GET'?send(200,readFileSync(new URL('index.html',import.meta.url)),'text/html'):send(401,JSON.stringify({error:'관리자 로그인이 필요합니다.'}),'application/json')
      if(req.method==='GET'&&path==='/admin')return send(200,readFileSync(new URL('admin.html',import.meta.url)),'text/html')
      if(req.method==='GET'&&path==='/admin/companies')return send(200,JSON.stringify({companies:tenants.adminList()}),'application/json')
      if(req.method!=='POST'||!allowedOrigins.includes(req.headers.origin))return send(403)
      const body=await readJSON(4096);if(body.tooLarge)return send(413);if(!body.value)return send(400)
      const result=path==='/admin/companies'?tenants.manage(body.value):path==='/admin/password'?tenants.changeAdmin(String(body.value.password||'')):{status:404,body:{}}
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(path==='/collection-status'&&['GET','POST'].includes(req.method)){
      if(!loggedIn)return send(401)
      if(req.method==='POST'&&!allowedOrigins.includes(req.headers.origin))return send(403)
      return send(200,JSON.stringify(req.method==='POST'?collectionService.refresh():collectionService.status()),'application/json')
    }
    if(req.method==='GET'&&path==='/estimate'){
      if(!loggedIn)return send(401,JSON.stringify({error:'비밀번호를 입력하세요.'}),'application/json')
      const result=await estimateService.state(new URL(req.url,origin).searchParams.get('id'))
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(req.method==='GET'&&(path==='/estimate-file'||path==='/estimate-document')){
      if(!loggedIn)return send(401)
      const query=new URL(req.url,origin).searchParams,id=query.get('id'),fileId=query.get('file')
      if(!id||id.length>100||!dataStore.readNotice(id))return send(404)
      const file=await attachmentStore.storedFile(id,fileId),manifest=await estimateService.read(id),entry=manifest?.files?.find(f=>f.id===fileId)
      if(!file||!entry)return send(404)
      if(path==='/estimate-document'){const result=await estimateService.documentView(file,entry);return send(result.status,JSON.stringify(result.body),'application/json')}
      res.setHeader('Content-Security-Policy',"sandbox; default-src 'none'")
      if(query.get('preview')==='1'){if(entry.format!=='pdf')return send(400);const page=Number(query.get('page'));if(!Number.isInteger(page)||page<1||page>1000||entry.pageCount&&page>entry.pageCount)return send(400,'PDF 페이지를 확인하세요.');try{const preview=await documentParser.preview(file,page,{size:query.get('size')==='2400'?2400:1600});return send(200,readFileSync(preview),'image/png')}catch{return send(503,'페이지 이미지를 만들지 못했습니다. 저장 원본 PDF를 열어 확인하세요.')}}
      // Original files are not downloadable; staff read them in /document-view.
      return send(404,'원본 내려받기는 지원하지 않습니다. 견적 화면의 원문 보기를 사용하세요.')
    }
    if(req.method==='GET'&&path==='/notice-details'){
      if(!loggedIn)return send(401)
      const notice=dataStore.readNotice(new URL(req.url,origin).searchParams.get('id'),{awards:true})
      return send(notice?200:404,JSON.stringify(notice?{notice,storedOnly:true}:{error:'공고를 찾지 못했습니다.'}),'application/json')
    }
    if(req.method==='GET'&&path==='/api-usage'){
      if(!loggedIn)return send(401)
      return send(200,JSON.stringify(apiUsage.summary()),'application/json')
    }
    if(req.method==='GET'&&path==='/company-references'){
      if(!loggedIn)return send(401,JSON.stringify({error:'비밀번호를 입력해 다시 진입하세요.'}),'application/json')
      const result=referenceStore.companyReferences(new URL(req.url,origin).searchParams.get('bizno'))
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(req.method==='GET'&&path==='/company-bids'){
      if(!loggedIn)return send(401,JSON.stringify({error:'비밀번호를 입력해 다시 진입하세요.'}),'application/json')
      const result=awardStats.companyBids(new URL(req.url,origin).searchParams.get('bizno'),dataStore.snapshot().notices)
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(req.method==='GET'&&path==='/company-info'){
      if(!loggedIn)return send(401,JSON.stringify({error:'비밀번호를 입력해 다시 진입하세요.'}),'application/json')
      const result=await companyRegistry.lookupCompany(new URL(req.url,origin).searchParams.get('bizno'))
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if((path==='/analysis'||path==='/recommendations')&&loggedIn&&!aiAllowed(current.company))return send(403,JSON.stringify({error:'이 회사의 공개 참고자료가 아직 없어 AI 검토·AI 순위를 제공하지 않습니다.'}),'application/json')
    if(req.method==='GET'&&path==='/analysis'){
      if(!loggedIn)return send(401,JSON.stringify({error:'비밀번호를 입력해 다시 진입하세요.'}),'application/json')
      const result=await analysisService.analysisFor(new URL(req.url,origin).searchParams.get('id'),{cachedOnly:true})
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(req.method==='GET'&&path==='/company-estimates'){
      if(!loggedIn)return send(401,JSON.stringify({error:'비밀번호를 입력하세요.'}),'application/json')
      return send(200,JSON.stringify({estimates:companyEstimates.list(),kinds:companyEstimates.KINDS}),'application/json')
    }
    if(req.method==='GET'){
      if(path==='/status')return send(200,JSON.stringify({setup:!tenants.adminExists(),companies:tenants.list().map(c=>({id:c.id,name:c.name}))}),'application/json')
      if(['/notices','/app.js','/eligibility.js','/company','/company.html','/company.js','/estimate-view','/estimate.html','/estimate.js','/estimate-math.js','/document-view','/document.js','/guide','/state.js'].includes(path)){
        if(!loggedIn)return send(401,'로그인이 필요합니다.')
        if(path==='/notices')return send(200,JSON.stringify(dataStore.readNotices()),'application/json')
        const asset={'/app.js':'app.js','/eligibility.js':'eligibility.js','/company':'company.html','/company.html':'company.html','/company.js':'company.js','/estimate-view':'estimate.html','/estimate.html':'estimate.html','/estimate.js':'estimate.js','/estimate-math.js':'estimate-math.js','/document-view':'document.html','/document.js':'document.js','/guide':'guide.html','/state.js':'state.js'}[path]
        return send(200,readFileSync(new URL(asset,import.meta.url)),asset.endsWith('.html')?'text/html':'text/javascript')
      }
      if(admin&&['/','/dashboard.html','/index.html'].includes(path))return redirect('/admin')
      if(path==='/dashboard.html'&&!loggedIn)return redirect()
      if(!['/','/dashboard.html','/index.html'].includes(path))return send(404)
      const file=loggedIn?'dashboard.html':'index.html'
      return send(200,readFileSync(new URL(file,import.meta.url),'utf8').replace('이 PC에서만 접속 가능',publicOrigin?'비밀번호로 보호된 임시 미리보기':'이 PC에서만 접속 가능'),'text/html')
    }
    if(req.method!=='POST'||!allowedOrigins.includes(req.headers.origin))return send(403)
    if(path==='/estimate-pricing'){
      if(!loggedIn)return send(401,JSON.stringify({error:'비밀번호를 입력하세요.'}),'application/json')
      let body='';for await(const chunk of req){body+=chunk;if(body.length>4096)return send(413)}
      let fields;try{fields=JSON.parse(body)}catch{return send(400)}
      const result=await estimateService.applyPricing(new URL(req.url,origin).searchParams.get('id'),fields?.basisDate)
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(path==='/company-estimates'||path==='/company-estimates-delete'){
      if(!loggedIn)return send(401,JSON.stringify({error:'비밀번호를 입력하세요.'}),'application/json')
      const query=new URL(req.url,origin).searchParams
      if(path==='/company-estimates-delete'){const result=await companyEstimates.remove(query.get('id'));return send(result.status,JSON.stringify(result.body),'application/json')}
      if(Number(req.headers['content-length'])>20*1024*1024)return send(413,JSON.stringify({error:'파일이 20MB를 초과합니다.'}),'application/json')
      const chunks=[];let bytes=0
      for await(const chunk of req){bytes+=chunk.length;if(bytes>20*1024*1024)return send(413,JSON.stringify({error:'파일이 20MB를 초과합니다.'}),'application/json');chunks.push(chunk)}
      const result=await companyEstimates.add(Buffer.concat(chunks),{fileName:query.get('name'),label:query.get('label'),kind:query.get('kind'),month:query.get('month'),taxBasis:query.get('tax')})
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(path==='/estimate-scan'){
      if(!loggedIn)return send(401,JSON.stringify({error:'비밀번호를 입력하세요.'}),'application/json')
      let body='';for await(const chunk of req){body+=chunk;if(body.length>4096)return send(413)}
      let fields={};try{if(body)fields=JSON.parse(body)}catch{return send(400)}
      const result=await estimateService.startDrawingScan(new URL(req.url,origin).searchParams.get('id'),fields?.action||'start')
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(path==='/estimate-vision'){
      if(!loggedIn)return send(401,JSON.stringify({error:'비밀번호를 입력하세요.'}),'application/json')
      let body='';for await(const chunk of req){body+=chunk;if(body.length>4096)return send(413)}
      let fields;try{fields=JSON.parse(body)}catch{return send(400)}
      const result=await estimateService.startVision(new URL(req.url,origin).searchParams.get('id'),fields?.file,Number(fields?.page))
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(path==='/estimate'||path==='/estimate-compare'){
      if(!loggedIn)return send(401,JSON.stringify({error:'비밀번호를 입력하세요.'}),'application/json')
      const id=new URL(req.url,origin).searchParams.get('id')
      const result=await (path==='/estimate'?estimateService.start(id):estimateService.startComparison(id))
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(path==='/recommendations'){
      if(!loggedIn)return send(401)
      let body='';for await(const chunk of req){body+=chunk;if(body.length>4096)return send(413)}
      let fields;try{fields=JSON.parse(body)}catch{return send(400)}
      const result=await recommendationService.recommend(fields?.ids)
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(path==='/notice-details'){
      if(!loggedIn)return send(401,JSON.stringify({error:'비밀번호를 입력해 다시 진입하세요.'}),'application/json')
      const result=await noticeDetailService.noticeDetails(new URL(req.url,origin).searchParams.get('id'))
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(path==='/analysis'){
      if(!loggedIn)return send(401,JSON.stringify({error:'비밀번호를 입력해 다시 진입하세요.'}),'application/json')
      const result=await analysisService.analysisFor(new URL(req.url,origin).searchParams.get('id'))
      return send(result.status,JSON.stringify(result.body),'application/json')
    }
    if(path==='/logout'){
      if(current)sessions.delete(current.token)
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
    const pw=fields.get('pw')||'',company=fields.get('company')||''
    let next
    // 처음 한 번은 관리자 비밀번호를 정한다. 그 뒤 회사는 관리자 페이지에서 추가한다.
    if(path==='/setup'){
      if(tenants.adminExists())return send(403)
      if(!pw)return redirect('/?setup')
      tenants.setupAdmin(pw)
      next={admin:true}
    }else{
      if(!tenants.adminExists())return redirect()
      if(company==='admin'){if(!tenants.verifyAdmin(pw))return redirect('/?invalid');next={admin:true}}
      else{if(!tenants.verifyCompany(company,pw))return redirect('/?invalid');next={company}}
    }
    attempts=[]
    if(current)sessions.delete(current.token)
    for(const [t,v] of sessions)if(Date.now()>=v.expires)sessions.delete(t)
    const token=secret()
    sessions.set(token,{...next,expires:Date.now()+8*3600000})
    res.setHeader('Set-Cookie','bp='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800'+secure)
    redirect(next.admin?'/admin':'/')
  }catch{send(500,'계정 파일 또는 페이지를 확인하세요.')}
}}
server.on('error',err=>{console.error(err.message);process.exitCode=1})
server.on('close',()=>collectionService.stop())
server.listen(port,'127.0.0.1',()=>{console.log('BidPilot '+origin);collectionService.start()})
