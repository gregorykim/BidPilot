const fs=require('node:fs/promises'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto')
const MAX=20*1024*1024
const root=()=>path.resolve(process.env.BIDPILOT_CACHE_DIR||'data/cache','estimates')
const folder=id=>path.join(root(),createHash('sha256').update(id).digest('hex'))
function approved(value){
 const u=new URL(value)
 if(u.protocol!=='https:'||!['www.g2b.go.kr','g2b.go.kr'].includes(u.hostname)||u.port||u.username||u.password||!['/pn/pnp/pnpe/UntyAtchFile/downloadFile.do','/fs/fsc/fsca/fileUpload.do'].includes(u.pathname))throw Error('나라장터 첨부 다운로드 주소만 허용합니다.')
 return u
}
async function atomic(file,value){await fs.mkdir(path.dirname(file),{recursive:true,mode:0o700});const tmp=file+'.'+randomUUID()+'.tmp';await fs.writeFile(tmp,JSON.stringify(value),{mode:0o600});await fs.rename(tmp,file)}
function role(name){if(/내역|산출|물량|\.(?:xlsx?|csv)$/i.test(name))return 'bill';if(/도면/i.test(name))return 'drawing';if(/시방|규격|설명서/i.test(name))return 'specification';return 'other'}
function attachments(notice){
 const rows=notice.details?.attachments?.rows||[]
 const files=rows.length?rows.map(r=>({name:r.atchFileNm||r.atchDocDivNm||'첨부파일',url:r.atchFileUrl})):notice.attachmentsFallback||[]
 return [...new Map(files.filter(f=>f.url).map(f=>[f.url,{name:String(f.name||'첨부파일').slice(0,200),url:f.url,role:role(f.name||'')}])).values()]
}
async function download(noticeId,file,{fetcher=fetch}={}){
 let url=approved(file.url);const fileId=createHash('sha256').update(url.href).digest('hex'),dir=folder(noticeId),target=path.join(dir,fileId+'.bin'),meta=path.join(dir,fileId+'.json')
 try{const saved=JSON.parse(await fs.readFile(meta,'utf8'));const stat=await fs.stat(target);if(stat.size===saved.bytes)return {...saved,path:target,cacheHit:true}}catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e}
 let response
 for(let i=0;i<4;i++){
  response=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(45000)})
  if(response.status>=300&&response.status<400){const next=response.headers.get('location');if(!next)throw Error('첨부파일 이동 주소 없음');url=approved(new URL(next,url).href);continue}
  break
 }
 if(!response?.ok)throw Error('첨부 다운로드 HTTP '+response?.status)
 if(Number(response.headers.get('content-length'))>MAX)throw Error('첨부파일이 20MB를 초과합니다.')
 const chunks=[];let bytes=0
 for await(const chunk of response.body){bytes+=chunk.length;if(bytes>MAX)throw Error('첨부파일이 20MB를 초과합니다.');chunks.push(Buffer.from(chunk))}
 const buffer=Buffer.concat(chunks);if(!buffer.length||/^\s*<(?:!doctype html|html)/i.test(buffer.subarray(0,300).toString()))throw Error('첨부파일 대신 오류 페이지가 반환됐습니다.')
 const saved={id:fileId,name:file.name,role:file.role,url:file.url,bytes,sha256:createHash('sha256').update(buffer).digest('hex'),downloadedAt:new Date().toISOString()}
 await fs.mkdir(dir,{recursive:true,mode:0o700});const temp=target+'.'+randomUUID()+'.tmp';await fs.writeFile(temp,buffer,{mode:0o600});await fs.rename(temp,target);await atomic(meta,saved)
 return {...saved,path:target,cacheHit:false}
}
async function storedFile(id,fileId){if(!/^[a-f0-9]{64}$/.test(fileId||''))return null;try{const meta=JSON.parse(await fs.readFile(path.join(folder(id),fileId+'.json'),'utf8'));return {...meta,path:path.join(folder(id),fileId+'.bin')}}catch{return null}}
module.exports={root,folder,atomic,attachments,download,storedFile,approved}
