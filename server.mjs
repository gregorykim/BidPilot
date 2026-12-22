import {createServer} from 'node:http'
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'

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
import companyEstimates from './lib/company-estimates.cjs'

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
      if(path==='/status')return send(200,JSON.stringify({setup:!existsSync(account)}),'application/json')
      if(['/notices','/app.js','/eligibility.js','/company','/company.html','/company.js','/estimate-view','/estimate.html','/estimate.js','/estimate-math.js','/document-view','/document.js','/guide'].includes(path)){
        if(!loggedIn)return send(401,'로그인이 필요합니다.')
        if(path==='/notices')return send(200,JSON.stringify(dataStore.readNotices()),'application/json')
        const asset={'/app.js':'app.js','/eligibility.js':'eligibility.js','/company':'company.html','/company.html':'company.html','/company.js':'company.js','/estimate-view':'estimate.html','/estimate.html':'estimate.html','/estimate.js':'estimate.js','/estimate-math.js':'estimate-math.js','/document-view':'document.html','/document.js':'document.js','/guide':'guide.html'}[path]
        return send(200,readFileSync(new URL(asset,import.meta.url)),asset.endsWith('.html')?'text/html':'text/javascript')
      }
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
server.on('close',()=>collectionService.stop())
server.listen(port,'127.0.0.1',()=>{console.log('BidPilot '+origin);collectionService.start()})
