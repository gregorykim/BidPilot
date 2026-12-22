const fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto')
const files=require('./attachment-store.cjs'),parser=require('./document-parser.cjs'),quantity=require('./quantity.cjs'),store=require('./data.cjs')
const jobs=new Map(),scanControllers=new Map(),VERSION='estimate-v2'
const manifestFile=id=>path.join(files.folder(id),'manifest.json')
async function read(id){try{return JSON.parse(await fs.readFile(manifestFile(id),'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}}
function publicResult(result){result=require('./estimate-pricing.cjs').attach(result,{companyCandidates:require('./company-estimates.cjs').candidates});return {...result,files:(result.files||[]).map(({path,parsed,...f})=>f),running:jobs.has(result.noticeId),status:result.status==='running'&&!jobs.has(result.noticeId)?'interrupted':result.status}}
async function state(id){if(typeof id!=='string'||id.length>100||!store.readNotice(id))return {status:404,body:{error:'공고를 찾지 못했습니다.'}};const result=await read(id);return {status:200,body:result?publicResult(result):{noticeId:id,status:'idle',running:false,files:files.attachments(store.readNotice(id)),items:[]}}}
async function build(id,{notice=store.readNotice(id),download=files.download,parse=parser.parse,onProgress=()=>{}}={}){
 if(!notice)throw Error('공고를 찾지 못했습니다.')
 const selected=files.attachments(notice).filter(f=>f.role!=='other').sort((a,b)=>(a.role==='bill'?0:1)-(b.role==='bill'?0:1)).slice(0,8)
 if(!selected.some(f=>f.role==='bill'))throw Error('저장된 첨부 링크에 내역서가 없습니다. 공고 상세에서 부족한 첨부 정보만 보충하세요.')
 const previous=await read(id),fingerprint=createHash('sha256').update(JSON.stringify([VERSION,selected.map(f=>[f.url,f.name])])).digest('hex')
 if(previous?.fingerprint===fingerprint&&previous.status==='complete'&&previous.items?.length&&previous.files.every(f=>f.status==='parsed'))return {...previous,cacheHit:true}
 const result={version:VERSION,noticeId:id,title:notice.title,status:'running',phase:'첨부파일 준비',fingerprint,createdAt:new Date().toISOString(),files:[],items:[],warnings:[],comparisonReviewed:0}
 const save=async()=>{await files.atomic(manifestFile(id),result);onProgress(result.phase)}
 await save();const docs=[]
 for(const a of selected){
  result.phase=a.name+' 읽는 중';await save()
  try{
   const file=await download(id,a);let parsed
   try{parsed=JSON.parse(await fs.readFile(file.path+'.parsed.json','utf8'))}catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e;parsed=await parse(file);await files.atomic(file.path+'.parsed.json',parsed)}
   docs.push({...file,parsed});result.files.push({...file,format:parsed.format,blockCount:parsed.blocks?.length||0,pageCount:Math.max(0,...(parsed.blocks||[]).map(b=>b.page||0)),sheets:parsed.tables?.map(t=>t.sheet)||[],warnings:parsed.warnings||[],status:'parsed'})
  }catch(error){result.files.push({...a,status:'error',error:error.message});result.warnings.push(a.name+': '+error.message)}
 }
 result.phase='내역 수량 추출 및 도면·시방서 표기 연결';await save()
 let items=docs.filter(d=>d.role==='bill').flatMap(d=>quantity.extractQuantities(d))
 if(items.length>2000){items=items.slice(0,2000);result.warnings.push('항목 2,000건 제한으로 나머지 내역은 포함하지 않았습니다.')}
 if(!items.length&&previous?.items?.length){const retained={...previous,status:'complete',phase:'새 내역서 추출 실패 · 기존 수량표 유지',error:'이번 첨부에서 수량표를 만들지 못해 이전 저장본을 표시합니다.',warnings:[...(previous.warnings||[]),...result.warnings]};await files.atomic(manifestFile(id),retained);return retained}
 result.items=quantity.applyComparisons(items,docs)
 if(!items.length)result.warnings.push('품명·단위·수량 열이 있는 내역표를 찾지 못했습니다. PDF 내역서는 현재 자동 수량표 추출 대상이 아닙니다.')
 for(const doc of docs.filter(d=>d.role==='drawing'))if(/소방/.test(doc.name)&&!/소방/.test(notice.title))result.warnings.push('도면 파일명에 소방이 표시되어 있습니다. 기계공사와 같은 범위인지 확인해야 하며 표기 발견만으로 수량을 확정하지 않습니다.')
 if(!docs.some(d=>d.role==='drawing'))result.warnings.push('읽을 수 있는 도면이 없어 도면 수량 대조는 미확인입니다.')
 Object.assign(result,require('./estimate-pricing.cjs').attach(result));result.status='complete';result.phase='저장된 내역 수량표 준비 완료';result.completedAt=new Date().toISOString();result.cacheHit=docs.every(d=>d.cacheHit);await save()
 return result
}
async function start(id){
 if(process.env.VERCEL)return {status:503,body:{error:'첨부 문서 처리는 Python·Poppler가 있는 로컬 서버에서 실행합니다.'}}
 const notice=typeof id==='string'&&id.length<=100?store.readNotice(id):null
 if(!notice)return {status:404,body:{error:'공고를 찾지 못했습니다.'}}
 if(jobs.has(id))return {status:202,body:{running:true}}
 if(jobs.size)return {status:429,body:{error:'다른 첨부 분석이 진행 중입니다. 잠시 후 실행하세요.'}}
 const promise=build(id,{notice}).catch(async error=>{const old=await read(id)||{noticeId:id,files:[],items:[]};await files.atomic(manifestFile(id),{...old,status:'error',error:error.message,phase:'이전 저장 자료 유지'})}).finally(()=>jobs.delete(id))
 jobs.set(id,promise);void promise.catch(()=>{});return {status:202,body:{running:true}}
}
async function startComparison(id){
 if(process.env.VERCEL)return {status:503,body:{error:'문서 대조는 로컬 서버에서 실행합니다.'}}
 if(typeof id!=='string'||id.length>100||!store.readNotice(id))return {status:404,body:{error:'공고를 찾지 못했습니다.'}}
 const result=await read(id)
 if(!result?.items?.length)return {status:409,body:{error:'먼저 첨부 내역서를 읽어 수량표를 만드세요.'}}
 if(jobs.size)return {status:429,body:{error:'다른 문서 작업이 진행 중입니다.'}}
 const selected=result.items.filter(i=>!i.comparison.ai&&i.comparison.references.length).slice(0,8)
 if(!selected.length)return {status:200,body:{message:'대조할 관련 텍스트가 남아 있지 않습니다. 미확인 수량은 원문 도면에서 확인해야 합니다.'}}
 const job=(async()=>{
  result.phase='AI가 관련 원문을 대조하는 중 (최대 8항목)';result.status='running';delete result.error;await files.atomic(manifestFile(id),result)
  try{
   const response=await require('./estimate-compare.cjs').compare(selected)
   for(const c of response.value){const item=result.items.find(i=>i.id===c.id);item.comparison={...c,relatedReferences:item.comparison.references};delete item.comparison.id}
   result.comparisonReviewed=result.items.filter(i=>i.comparison.ai).length;result.phase='AI 대조 완료 · 내역 수량은 그대로 유지';result.status='complete';result.updatedAt=new Date().toISOString()
  }catch{result.error='AI 원문 대조에 실패했습니다. 기존 수량과 근거는 유지합니다.';result.status='complete';result.phase='저장된 수량표 표시'}
  await files.atomic(manifestFile(id),result)
 })().finally(()=>jobs.delete(id))
 jobs.set(id,job);void job.catch(()=>{});return {status:202,body:{running:true}}
}
async function startVision(id,fileId,page){
 if(process.env.VERCEL)return {status:503,body:{error:'도면 이미지 대조는 로컬 서버에서 실행합니다.'}}
 if(typeof id!=='string'||id.length>100||!store.readNotice(id))return {status:404,body:{error:'공고를 찾지 못했습니다.'}}
 const result=await read(id),entry=result?.files?.find(f=>f.id===fileId&&f.format==='pdf'&&f.role==='drawing')
 if(!entry||!Number.isInteger(page)||page<1||page>1000||entry.pageCount&&page>entry.pageCount)return {status:400,body:{error:'도면 파일과 유효한 페이지를 선택하세요.'}}
 if(jobs.size)return {status:429,body:{error:'다른 문서 작업이 진행 중입니다.'}}
 const selected=result.items.filter(i=>!(i.comparison.visionSuggestions||[i.comparison.visionSuggestion].filter(Boolean)).some(v=>v.fileId===fileId&&v.page===page)).slice(0,8)
 if(!selected.length)return {status:200,body:{message:'이미지 대조 대상이 없습니다.'}}
 const job=(async()=>{
  result.status='running';result.phase='도면 '+page+'쪽 이미지 판독 중 · 수량은 원문 검증 전 제안';delete result.error;await files.atomic(manifestFile(id),result)
  try{
   const file=await files.storedFile(id,fileId),response=await require('./estimate-vision.cjs').inspect(file,page,selected)
   for(const obs of response.value.observations){const item=result.items.find(i=>i.id===obs.id);item.comparison.visionSuggestions=[...(item.comparison.visionSuggestions||[item.comparison.visionSuggestion].filter(Boolean)),obs];item.comparison.visionSuggestion=obs}
   result.visionReviewed=result.items.filter(i=>i.comparison.visionSuggestion).length;result.phase='이미지 판독 제안 저장 · 내역서 원수량 유지';result.updatedAt=new Date().toISOString()
  }catch{result.error='도면 이미지 대조에 실패했습니다. 모델의 이미지 지원·연결 상태를 확인하세요. 기존 수량표는 유지합니다.';result.phase='저장된 수량표 표시'}
  result.status='complete';await files.atomic(manifestFile(id),result)
 })().finally(()=>jobs.delete(id))
 jobs.set(id,job);void job.catch(()=>{});return {status:202,body:{running:true}}
}
async function startDrawingScan(id,action='start'){
 if(process.env.VERCEL)return {status:503,body:{error:'전체 도면 추출은 로컬 서버에서 실행합니다.'}}
 if(typeof id!=='string'||id.length>100||!store.readNotice(id))return {status:404,body:{error:'공고를 찾지 못했습니다.'}}
 if(!['start','pause','retry-failed'].includes(action))return {status:400,body:{error:'스캔 작업을 확인하세요.'}}
 if(action==='pause'){const c=scanControllers.get(id);if(c)c.abort();return {status:200,body:{message:c?'현재 페이지 작업을 중단하고 처리된 페이지를 보관합니다.':'진행 중인 전체 스캔이 없습니다.'}}}
 if(jobs.size)return {status:429,body:{error:'다른 문서 작업이 진행 중입니다.'}}
 const result=await read(id)
 if(!result?.items?.length)return {status:409,body:{error:'먼저 첨부 내역서를 읽어 수량표를 만드세요.'}}
 if(!result.files.some(f=>f.role==='drawing'&&f.format==='pdf'))return {status:409,body:{error:'읽을 수 있는 PDF 도면이 없습니다.'}}
 const controller=new AbortController();scanControllers.set(id,controller)
 const job=require('./drawing-scan.cjs').run(result,store.readNotice(id),{signal:controller.signal,retryFailed:action==='retry-failed',onSave:m=>files.atomic(manifestFile(id),m)}).catch(async()=>{
  const old=await read(id)||result;old.status='complete';old.phase=controller.signal.aborted?'전체 도면 추출 일시중지 · 저장 결과 유지':'전체 도면 추출 중 오류 · 저장 결과 유지'
  if(old.drawingScan)old.drawingScan.status=controller.signal.aborted?'paused':'partial'
  old.error=controller.signal.aborted?undefined:'전체 도면 추출을 끝내지 못했습니다. 처리 범위를 확인하고 이어서 실행하세요.';old.updatedAt=new Date().toISOString();await files.atomic(manifestFile(id),old)
 }).finally(()=>{jobs.delete(id);scanControllers.delete(id)})
 jobs.set(id,job);void job.catch(()=>{});return {status:202,body:{running:true}}
}
async function applyPricing(id,basisDate){
 if(typeof id!=='string'||id.length>100||!store.readNotice(id))return {status:404,body:{error:'공고를 찾지 못했습니다.'}}
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(basisDate))||!Number.isFinite(Date.parse(basisDate))||new Date(basisDate).toISOString().slice(0,10)!==basisDate)return {status:400,body:{error:'올바른 산정 기준일을 입력하세요.'}}
 if(jobs.has(id))return {status:409,body:{error:'첨부 분석이 끝난 뒤 적용하세요.'}}
 const previous=await read(id);if(!previous?.items?.length)return {status:409,body:{error:'첨부를 읽고 수량표를 먼저 만드세요.'}}
 const result=require('./estimate-pricing.cjs').attach(previous,{basisDate});result.updatedAt=new Date().toISOString();await files.atomic(manifestFile(id),result)
 return {status:200,body:{message:`공개 단가 ${result.pricing.autoFilled}항목 연결 (노임 ${result.pricing.laborFilled} / 재료 ${result.pricing.materialFilled}). 직원 입력 단가는 유지됩니다.`,pricing:result.pricing}}
}
// Stored extraction only (no download, no external call): text blocks, sheet cells and PDF page sizes for the source viewer.
async function documentView(file,entry){
 let parsed;try{parsed=JSON.parse(await fs.readFile(file.path+'.parsed.json','utf8'))}catch{return {status:404,body:{error:'이 첨부는 아직 읽지 않았습니다. 수량표 만들기를 먼저 실행하세요.'}}}
 const body={name:file.name,format:parsed.format,blocks:parsed.blocks||[],tables:parsed.tables||[],warnings:parsed.warnings||[]}
 if(parsed.format==='pdf'){
  try{body.pageCount=entry.pageCount||await parser.pageCount(file);body.pageSizes=await parser.pageSizes(file,body.pageCount)}
  catch(error){body.pageCount=entry.pageCount||0;body.pageSizes={};body.warnings.push('페이지 크기를 읽지 못해 위치 강조를 표시하지 않습니다: '+error.message)}
 }
 return {status:200,body}
}
module.exports={documentView,applyPricing,state,start,startComparison,startVision,startDrawingScan,build,read,manifestFile,publicResult,jobs}
