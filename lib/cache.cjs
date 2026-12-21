const fs=require('node:fs/promises')
const path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const inflight=new Map()
function ttlMs(env=process.env){const seconds=Number(env.BIDPILOT_CACHE_TTL_SECONDS||600);if(!Number.isFinite(seconds)||seconds<=0)throw Error('캐시 유효기간은 양수 초 단위로 설정하세요.');return seconds*1000}
async function cached(key,loader,{dir=process.env.BIDPILOT_CACHE_DIR||'data/cache',ttl=ttlMs(),now=()=>Date.now()}={}){
 const file=path.resolve(dir,createHash('sha256').update(key).digest('hex')+'.json')
 if(inflight.has(file))return inflight.get(file)
 const job=(async()=>{
  try{const entry=JSON.parse(await fs.readFile(file,'utf8'));if(entry.key===key&&entry.expiresAt>now())return {value:entry.value,hit:true,expiresAt:entry.expiresAt}}catch(error){if(error.code!=='ENOENT'&&!(error instanceof SyntaxError))throw error}
  const value=await loader(),expiresAt=now()+ttl
  await fs.mkdir(path.dirname(file),{recursive:true,mode:0o700})
  const temp=file+'.'+randomUUID()+'.tmp'
  await fs.writeFile(temp,JSON.stringify({key,expiresAt,value}),{mode:0o600});await fs.rename(temp,file)
  return {value,hit:false,expiresAt}
 })()
 inflight.set(file,job)
 try{return await job}finally{inflight.delete(file)}
}
async function peek(key,{dir=process.env.BIDPILOT_CACHE_DIR||'data/cache',now=()=>Date.now()}={}){
 const file=path.resolve(dir,createHash('sha256').update(key).digest('hex')+'.json')
 try{const entry=JSON.parse(await fs.readFile(file,'utf8'));return entry.key===key?{value:entry.value,hit:true,expiresAt:entry.expiresAt,stale:entry.expiresAt<=now()}:null}catch(error){if(error.code==='ENOENT'||error instanceof SyntaxError)return null;throw error}
}
module.exports={cached,ttlMs,peek}
