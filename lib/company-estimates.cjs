// Company past estimates: private files kept on this server only. Rows are offered as staff-choice candidates, never applied automatically or sent to an LLM.
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto')
const {parse}=require('./document-parser.cjs'),{extractQuantities}=require('./quantity.cjs'),pricing=require('./material-pricing.cjs')
const MAX=20*1024*1024,KINDS=['투찰 내역','계약 단가','매입 견적','기타'],TAX=['excluded','included','unknown']
// 로그인한 회사의 폴더만 쓴다. 회사 문맥이 없는 실행(스크립트·단위 시험)은 예전 공용 폴더를 쓴다.
const tenants=require('./tenants.cjs')
const root=()=>{const id=tenants.current();return id?path.join(tenants.companyDir(id),'company-estimates'):path.join(tenants.privateDir(),'company-estimates')}
const caches=new Map()
async function atomic(file,data,mode=0o600){await fsp.mkdir(path.dirname(file),{recursive:true,mode:0o700});const tmp=file+'.'+randomUUID()+'.tmp';await fsp.writeFile(tmp,data,{mode});await fsp.rename(tmp,file)}
function load(){
 if(caches.has(root()))return caches.get(root())
 const list=[]
 try{for(const f of fs.readdirSync(root()))if(/^[a-f0-9]{64}\.json$/.test(f))list.push(JSON.parse(fs.readFileSync(path.join(root(),f),'utf8')))}catch(e){if(e.code!=='ENOENT')throw e}
 const cache=list.sort((a,b)=>b.uploadedAt.localeCompare(a.uploadedAt)).map(e=>({...e,rows:e.rows.map(r=>({...r,...pricing.priceRow(r.name+' '+r.spec,r.name,r.unit),key:pricing.specKey(r.name+','+r.spec)+'|'+pricing.unit(r.unit)}))}))
 caches.set(root(),cache)
 return cache
}
const summary=({rows,...e})=>({...e,rowCount:rows.length})
function list(){return load().map(summary)}
function validate(buffer,meta){
 const name=String(meta.fileName||'').trim().slice(0,200),ext=name.match(/\.(xlsx?|XLSX?)$/)?.[1]?.toLowerCase()
 if(!ext)return '엑셀 파일(.xls/.xlsx)만 올릴 수 있습니다.'
 if(!buffer.length||buffer.length>MAX)return '파일이 비어 있거나 20MB를 초과합니다.'
 const magic=buffer.subarray(0,8).toString('hex')
 if(ext==='xlsx'&&!magic.startsWith('504b0304')||ext==='xls'&&magic!=='d0cf11e0a1b11ae1')return '파일 내용이 엑셀 형식이 아닙니다. 암호·배포 보호 문서는 처리하지 않습니다.'
 if(!KINDS.includes(meta.kind))return '단가 종류를 선택하세요.'
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(meta.month||'')))return '견적 기준 연월(YYYY-MM)을 입력하세요.'
 if(!TAX.includes(meta.taxBasis))return '부가세 기준을 선택하세요.'
 return null
}
async function add(buffer,meta,{parser=parse}={}){
 const error=validate(buffer,meta);if(error)return {status:400,body:{error}}
 const sha256=createHash('sha256').update(buffer).digest('hex'),file=path.join(root(),sha256+'.bin'),index=path.join(root(),sha256+'.json')
 if(fs.existsSync(index))return {status:409,body:{error:'이미 올린 파일입니다.'}}
 const name=String(meta.fileName).trim().slice(0,200)
 await atomic(file,buffer)
 let rows
 try{
  const parsed=await parser({path:file,name})
  rows=extractQuantities({id:sha256,name,parsed}).filter(i=>i.unitPrice>0).map(i=>({name:i.name,spec:i.spec,unit:i.unit,unitPrice:i.unitPrice,location:i.source.sheet+'!'+(i.source.cells.unitPrice||'')}))
 }catch(e){await fsp.rm(file,{force:true});return {status:422,body:{error:'견적 파일을 읽지 못했습니다: '+e.message}}}
 if(!rows.length){await fsp.rm(file,{force:true});return {status:422,body:{error:'품명·단위·수량·단가 열이 있고 단가가 0보다 큰 행을 찾지 못했습니다.'}}}
 const entry={id:sha256,fileName:name,label:String(meta.label||'').trim().slice(0,200),kind:meta.kind,month:meta.month,taxBasis:meta.taxBasis,uploadedAt:new Date().toISOString(),rows}
 await atomic(index,JSON.stringify(entry));caches.delete(root())
 return {status:200,body:{message:`${name}: 단가 있는 ${rows.length}행을 후보 자료로 저장했습니다.`,estimate:summary(entry)}}
}
async function remove(id){
 if(!/^[a-f0-9]{64}$/.test(String(id||'')))return {status:400,body:{error:'파일 ID 오류'}}
 if(!fs.existsSync(path.join(root(),id+'.json')))return {status:404,body:{error:'파일을 찾지 못했습니다.'}}
 await fsp.rm(path.join(root(),id+'.json'),{force:true});await fsp.rm(path.join(root(),id+'.bin'),{force:true});caches.delete(root())
 return {status:200,body:{message:'회사 견적 파일과 추출 단가를 삭제했습니다. 이미 직원 수정값으로 적용한 단가는 각 브라우저에 남습니다.'}}
}
// Same-text rows first, then the official candidate rule (numbers, item name and material must agree).
function candidates(item,{basisDate,limit=8}={}){
 if(/^(인건비|노무비)$/.test(String(item.name).replace(/\s/g,'')))return []
 const key=pricing.specKey(item.name+','+item.spec)+'|'+pricing.unit(item.unit),q=pricing.candidateQuery(item),out=[]
 for(const e of load())for(const r of e.rows){
  const exact=r.key===key,s=exact?null:q&&pricing.candidateScore(q,r)
  if(!exact&&!s)continue
  const age=basisDate?(Number(basisDate.slice(0,4))-Number(e.month.slice(0,4)))*12+Number(basisDate.slice(5,7))-Number(e.month.slice(5,7)):null
  out.push({ref:e.id+':'+r.location,name:r.name,spec:r.spec,unit:r.unit,price:r.unitPrice,fileName:e.fileName,label:e.label,kind:e.kind,month:e.month,taxBasis:e.taxBasis,location:r.location,exact,ageMonths:age,s:s||{sameMaterial:true,sameDiameter:true,head:2,shared:99,extra:0}})
 }
 return out.sort((a,b)=>b.exact-a.exact||pricing.byScore(a,b)||b.month.localeCompare(a.month)).slice(0,limit).map(({s,...c})=>c)
}
module.exports={root,list,add,remove,candidates,validate,KINDS}
