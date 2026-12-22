'use strict'
// 회사 공용 저장. 로컬 서버는 로그인한 회사 단위로 서버(/state)에 저장하고, /state가 없는 배포(Vercel)는 이 브라우저에만 저장한다.
// key: profile(회사 정보) | reviews(공고별 검토) | saved(관심 공고) | estimates(견적 수정값, id는 bpEstimateDraft:…)
const BidState=(()=>{
 const LOCAL={profile:'bpProfile',reviews:'bpReviews',saved:'jhBids'}
 const read=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))??fallback}catch{return fallback}}
 const isObject=v=>Boolean(v)&&typeof v==='object'&&!Array.isArray(v)
 let mode='local',company=null,state=null
 function localState(){
  const estimates={}
  for(const k of Object.keys(localStorage))if(k.startsWith('bpEstimateDraft:')){const v=read(k,null);if(isObject(v))estimates[k]=v}
  const profile=read(LOCAL.profile,{}),reviews=read(LOCAL.reviews,{}),saved=read(LOCAL.saved,[])
  return {profile:isObject(profile)?profile:{},reviews:isObject(reviews)?reviews:{},saved:Array.isArray(saved)?saved:[],estimates}
 }
 async function post(body){
  // keepalive(페이지를 닫아도 전송)는 64KB 이하 본문만 허용된다.
  const json=JSON.stringify(body)
  try{const r=await fetch('/state',{method:'POST',keepalive:json.length<60000,headers:{'Content-Type':'application/json'},body:json});return r.ok?await r.json():null}catch{return null}
 }
 // 다시 부르면 서버의 최신 값을 읽는다(다른 직원이 바꾼 값 반영).
 async function init(){
  const r=await fetch('/state',{cache:'no-store'})
  if(r.status===404){mode='local';company=null;state=localState();return {mode,company,state}}
  if(!r.ok)throw Error(r.status===401?'로그인이 만료되었습니다. 다시 로그인하세요.':'회사 저장값을 불러오지 못했습니다.')
  ;({company,state}=await r.json());mode='server'
  // 예전에 이 브라우저에만 저장한 값은 처음 한 번 서버로 옮긴다(서버 값을 덮어쓰지 않음, 브라우저 값은 지우지 않음).
  const flag='bpImported:'+company.id
  if(company.legacyImport&&!localStorage.getItem(flag)){
   const local=localState()
   if(Object.keys(local.profile).length||Object.keys(local.reviews).length||local.saved.length||Object.keys(local.estimates).length){
    const result=await post({key:'import',value:local})
    if(result?.state)state=result.state;else return {mode,company,state}
   }
   try{localStorage.setItem(flag,new Date().toISOString())}catch{}
  }
  return {mode,company,state}
 }
 // value가 null이면 지운다. 저장에 성공하면 true.
 async function save(key,value,id){
  if(!state)return false
  if(mode==='server'){if(!await post({key,id,value}))return false}
  else try{
   if(key==='estimates')value===null?localStorage.removeItem(id):localStorage.setItem(id,JSON.stringify(value))
   else{
    const next=key==='profile'?value:key==='reviews'?{...state.reviews}:state.saved.filter(x=>x!==id)
    if(key==='reviews'){if(value===null)delete next[id];else next[id]=value}
    if(key==='saved'&&value)next.push(id)
    localStorage.setItem(LOCAL[key],JSON.stringify(next))
   }
  }catch{return false}
  if(key==='profile')state.profile=value
  else if(key==='reviews'){state.reviews={...state.reviews};if(value===null)delete state.reviews[id];else state.reviews[id]=value}
  else if(key==='saved'){state.saved=state.saved.filter(x=>x!==id);if(value)state.saved.push(id)}
  else if(key==='estimates'){state.estimates={...state.estimates};if(value===null)delete state.estimates[id];else state.estimates[id]=value}
  return true
 }
 return {init,save,get mode(){return mode},get company(){return company},get state(){return state}}
})()
