const fs=require('node:fs/promises'),{createHash}=require('node:crypto'),files=require('./attachment-store.cjs'),parser=require('./document-parser.cjs'),pageReader=require('./drawing-extract.cjs'),{reconcile}=require('./drawing-reconcile.cjs')
async function run(manifest,notice,{signal,onSave=async()=>{},extract=pageReader.extract,getFile=files.storedFile,countPages=parser.pageCount,env=process.env,retryFailed=false,fetcher=fetch}={}){
 const drawings=manifest.files.filter(f=>f.role==='drawing'&&f.format==='pdf'&&f.status==='parsed')
 if(!drawings.length)throw Error('읽을 수 있는 PDF 도면이 없습니다.')
 const max=Number(env.BIDPILOT_DRAWING_MAX_PAGES||200)
 if(!Number.isInteger(max)||max<1||max>1000)throw Error('전체 스캔 페이지 제한은 1~1,000으로 설정하세요.')
 const model=env.LLM_MODEL||'',planned=[],fileErrors=manifest.files.filter(f=>f.role==='drawing'&&(f.format!=='pdf'||f.status!=='parsed')).map(f=>({fileId:f.id,fileName:f.name,error:'PDF로 읽지 못한 도면 파일 · 전체 추출 대상에서 제외됨'}));let total=0
 for(const attachment of files.attachments(notice).filter(f=>f.role==='drawing'))if(!manifest.files.some(f=>f.url===attachment.url))fileErrors.push({fileName:attachment.name,error:'첨부 읽기 범위에 포함되지 않은 도면 · 전체 추출에 포함되지 않음'})
 for(const drawing of drawings){
  signal?.throwIfAborted()
  try{
   const file=await getFile(manifest.noticeId,drawing.id),count=await countPages(file);drawing.pageCount=count
   for(let page=1;page<=count;page++){total++;if(planned.length<max)planned.push({fileId:drawing.id,sha256:file.sha256,page,fileName:drawing.name,status:'pending'})}
  }catch(error){fileErrors.push({fileId:drawing.id,fileName:drawing.name,error:'PDF 전체 페이지 수를 확인하지 못했습니다.'})}
 }
 const fingerprint=createHash('sha256').update(JSON.stringify([pageReader.VERSION||'drawing-scan-v2',model,planned.map(p=>[p.sha256,p.page])])).digest('hex')
 const prior=manifest.drawingScan,scan=prior?.fingerprint===fingerprint?prior:{fingerprint,status:'running',pages:planned,startedAt:new Date().toISOString()}
 if(retryFailed)for(const p of scan.pages)if(p.status==='failed'||p.result?.incomplete){p.status='pending';delete p.error}
 const usage=require('./llm-usage.cjs'),runUsage=usage.empty();scan.usage=scan.usage||usage.empty();const meteredFetch=usage.meter(fetcher,call=>{usage.add(scan.usage,call);usage.add(runUsage,call)})
 scan.totalPages=total;scan.plannedPages=planned.length;scan.fileErrors=fileErrors;scan.limitReached=total>planned.length;scan.status='running';scan.model=model;manifest.drawingScan=scan;manifest.status='running';delete manifest.error
 const save=async()=>{
  for(const p of scan.pages)if(p.result)p.result=require('./drawing-coverage.cjs').assessCoverage(p.result)
  scan.completedPages=scan.pages.filter(p=>p.status==='complete').length;scan.failedPages=scan.pages.filter(p=>p.status==='failed').length;scan.limitedPages=scan.pages.filter(p=>p.result&&p.result.coverage!=='clear').length
  const compared=reconcile(scan.pages,manifest.items,notice);Object.assign(scan,compared);manifest.updatedAt=new Date().toISOString();await onSave(manifest)
 }
 await save()
 for(const page of scan.pages){
  if(page.status!=='pending')continue
  if(signal?.aborted){scan.status='paused';break}
  scan.currentFile=page.fileName;scan.currentPage=page.page;manifest.phase='전체 도면 추출 '+(scan.completedPages+scan.failedPages+1)+'/'+scan.plannedPages+' · '+page.fileName+' '+page.page+'쪽';await save()
  try{
   const file=await getFile(manifest.noticeId,page.fileId);let pageText=''
   try{const parsed=JSON.parse(await fs.readFile(file.path+'.parsed.json','utf8'));pageText=(parsed.blocks||[]).filter(b=>b.page===page.page).map(b=>b.text).join('\n')}catch{}
   const previous=prior?.pages?.find(p=>p.fileId===page.fileId&&p.page===page.page)?.result;const response=await extract(file,page.page,{env,signal,pageText,previous,fetcher:meteredFetch});page.result=response.value;page.cacheHit=response.hit;page.status='complete';delete page.error
  }catch(error){if(signal?.aborted){page.status='pending';scan.status='paused';break}page.status='failed';page.error='이 페이지 추출 실패 · 부분 결과와 원본을 유지합니다.'}
  await save()
 }
 if(scan.status!=='paused')scan.status=scan.limitReached||scan.fileErrors.length||scan.pages.some(p=>p.status!=='complete'||p.result?.incomplete)?'partial':'complete'
 scan.lastRunUsage=runUsage;scan.finishedAt=new Date().toISOString();delete scan.currentFile;delete scan.currentPage
 manifest.status='complete';manifest.phase=scan.status==='complete'?'전체 도면 추출·내역 대조 완료 (직원 검증 전)':scan.status==='paused'?'전체 도면 추출 일시중지 · 저장된 페이지부터 이어서 가능':'전체 도면 일부만 처리됨 · 실패·제한 범위 확인 필요'
 await save();return manifest
}
module.exports={run}
