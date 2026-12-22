// 회사 계정과 회사별 서버 저장값.
// 계정(이름·사업자번호·비밀번호 해시)은 저장소 밖 계정 폴더의 companies.json, 관리자 비밀번호는 account.json에 둔다.
// 회사별 저장값(회사 정보·검토 상태·관심 공고·견적 수정값)은 data/private/companies/<사업자번호>/state.json에 둔다.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomBytes,randomUUID,scryptSync,timingSafeEqual}=require('node:crypto'),{AsyncLocalStorage}=require('node:async_hooks')

const context=new AsyncLocalStorage()
const accountDir=()=>process.env.BIDPILOT_ACCOUNT_DIR||path.join(os.homedir(),'.bidpilot')
const adminFile=()=>path.join(accountDir(),'account.json')
const registryFile=()=>path.join(accountDir(),'companies.json')
const privateDir=()=>path.resolve(process.env.BIDPILOT_PRIVATE_DIR||'data/private')
const companyDir=id=>path.join(privateDir(),'companies',id)
const digits=v=>String(v??'').replace(/\D/g,'')
const formatBizno=id=>id.slice(0,3)+'-'+id.slice(3,5)+'-'+id.slice(5)

function writeAtomic(file,value){
 fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700})
 const tmp=file+'.'+randomUUID()+'.tmp'
 fs.writeFileSync(tmp,JSON.stringify(value),{mode:0o600});fs.renameSync(tmp,file)
}
const readJSON=file=>JSON.parse(fs.readFileSync(file,'utf8'))
function hashPassword(pw){const salt=randomBytes(32).toString('hex');return {salt,hash:scryptSync(pw,salt,64).toString('hex')}}
function matches(record,pw){
 if(!record?.salt||!record?.hash||typeof pw!=='string')return false
 const expected=Buffer.from(record.hash,'hex'),actual=scryptSync(pw,record.salt,64)
 return expected.length===actual.length&&timingSafeEqual(actual,expected)
}

// 관리자: 예전 단일 비밀번호 파일(account.json)을 그대로 관리자 비밀번호로 쓴다.
const adminExists=()=>fs.existsSync(adminFile())
function setupAdmin(pw){fs.mkdirSync(accountDir(),{recursive:true,mode:0o700});fs.writeFileSync(adminFile(),JSON.stringify(hashPassword(pw)),{flag:'wx',mode:0o600})}
const verifyAdmin=pw=>adminExists()&&matches(readJSON(adminFile()),pw)
function changeAdmin(pw){if(!pw)return {status:400,body:{error:'새 관리자 비밀번호를 입력하세요.'}};writeAtomic(adminFile(),hashPassword(pw));return {status:200,body:{ok:true}}}

// 처음 실행할 때: 예전 단일 비밀번호로 쓰던 회사(공개 참고자료의 회사)를 같은 비밀번호로 등록한다.
function seed(){
 const registry={version:1,companies:[]}
 if(!adminExists())return registry
 const ref=require('../data/company-references.json'),id=digits(ref.businessNumber)
 if(/^\d{10}$/.test(id)){
  const {salt,hash}=readJSON(adminFile()),address=String(ref.identity?.address||'').split(/\s+/)
  registry.companies.push({id,name:ref.companyName,businessNumber:formatBizno(id),region:address.slice(0,2).join(' '),salt,hash,legacyImport:true,createdAt:new Date().toISOString()})
  const legacy=path.join(privateDir(),'company-estimates'),target=path.join(companyDir(id),'company-estimates')
  if(fs.existsSync(legacy)&&!fs.existsSync(target)){fs.mkdirSync(companyDir(id),{recursive:true,mode:0o700});fs.renameSync(legacy,target)}
 }
 writeAtomic(registryFile(),registry)
 return registry
}
function registry(){try{return readJSON(registryFile())}catch(e){if(e.code==='ENOENT')return seed();throw e}}
const find=id=>registry().companies.find(c=>c.id===id)
const publicCompany=({salt,hash,...c})=>c
const list=()=>registry().companies.map(publicCompany)
function verifyCompany(id,pw){const c=find(String(id||''));return Boolean(c)&&matches(c,pw)}
function adminList(){
 const admin=adminExists()?readJSON(adminFile()):null
 return registry().companies.map(c=>({...publicCompany(c),sameAsAdmin:Boolean(admin)&&c.hash===admin.hash}))
}
// action: add(이름·사업자번호·지역·비밀번호) | update(이름·지역) | password(비밀번호)
function manage(fields={}){
 const reg=registry(),id=digits(fields.businessNumber||fields.id),name=String(fields.name||'').trim(),region=String(fields.region||'').trim()
 if(!/^\d{10}$/.test(id))return {status:400,body:{error:'사업자등록번호 10자리를 확인하세요.'}}
 const existing=reg.companies.find(c=>c.id===id)
 if(fields.action==='add'){
  if(existing)return {status:409,body:{error:'이미 등록된 사업자등록번호입니다.'}}
  if(!name||name.length>120)return {status:400,body:{error:'회사명을 입력하세요.'}}
  if(!fields.password)return {status:400,body:{error:'회사 비밀번호를 입력하세요.'}}
  reg.companies.push({id,name,businessNumber:formatBizno(id),region:region.slice(0,60),...hashPassword(String(fields.password)),createdAt:new Date().toISOString()})
 }else{
  if(!existing)return {status:404,body:{error:'등록되지 않은 회사입니다.'}}
  if(fields.action==='update'){if(!name||name.length>120)return {status:400,body:{error:'회사명을 입력하세요.'}};existing.name=name;existing.region=region.slice(0,60)}
  else if(fields.action==='password'){if(!fields.password)return {status:400,body:{error:'새 비밀번호를 입력하세요.'}};Object.assign(existing,hashPassword(String(fields.password)),{passwordChangedAt:new Date().toISOString()})}
  else return {status:400,body:{error:'알 수 없는 작업입니다.'}}
 }
 writeAtomic(registryFile(),reg)
 return {status:200,body:{companies:adminList()}}
}

// 회사별 저장값
const stateFile=id=>path.join(companyDir(id),'state.json')
const empty=()=>({profile:{},reviews:{},saved:[],estimates:{}})
const isObject=v=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v)
function readState(id){try{return {...empty(),...readJSON(stateFile(id))}}catch(e){if(e.code==='ENOENT')return empty();throw e}}
const validId=(v,max=100)=>typeof v==='string'&&v.length>0&&v.length<=max
// 한 항목씩 바꿔 같은 회사 직원이 동시에 다른 공고를 저장해도 서로 덮어쓰지 않는다.
function updateState(companyId,{key,id,value}={}){
 if(!find(companyId))return {status:404,body:{error:'회사를 찾지 못했습니다.'}}
 const state=readState(companyId),bad={status:400,body:{error:'저장할 값을 확인하세요.'}}
 if(key==='profile'){if(!isObject(value))return bad;state.profile=value}
 else if(key==='reviews'){if(!validId(id)||value!==null&&!isObject(value))return bad;if(value===null)delete state.reviews[id];else state.reviews[id]=value}
 else if(key==='saved'){if(!validId(id)||typeof value!=='boolean')return bad;state.saved=state.saved.filter(x=>x!==id);if(value)state.saved.push(id)}
 else if(key==='estimates'){if(!validId(id,200)||!id.startsWith('bpEstimateDraft:')||value!==null&&!isObject(value))return bad;if(value===null)delete state.estimates[id];else state.estimates[id]=value}
 else if(key==='import'){
  // 예전 브라우저 저장값을 옮긴다. 서버에 이미 있는 값은 덮어쓰지 않는다.
  if(!isObject(value))return bad
  if(isObject(value.profile)&&!Object.keys(state.profile).length)state.profile=value.profile
  if(isObject(value.reviews))for(const [k,v] of Object.entries(value.reviews))if(validId(k)&&isObject(v)&&!state.reviews[k])state.reviews[k]=v
  if(Array.isArray(value.saved))for(const k of value.saved)if(validId(k)&&!state.saved.includes(k))state.saved.push(k)
  if(isObject(value.estimates))for(const [k,v] of Object.entries(value.estimates))if(validId(k,200)&&k.startsWith('bpEstimateDraft:')&&isObject(v)&&!state.estimates[k])state.estimates[k]=v
 }
 else return bad
 state.updatedAt=new Date().toISOString()
 writeAtomic(stateFile(companyId),state)
 return {status:200,body:{ok:true,updatedAt:state.updatedAt,...(key==='import'?{state}:{})}}
}

// 요청을 처리하는 동안의 회사. 회사별 비공개 파일(회사 과거 견적)은 이 값으로 폴더를 나눈다.
const current=()=>context.getStore()?.company||null

module.exports={context,current,companyDir,privateDir,list,find,adminList,manage,verifyCompany,adminExists,setupAdmin,verifyAdmin,changeAdmin,readState,updateState}
