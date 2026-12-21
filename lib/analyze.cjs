const {llmConfig}=require('./llm-config.cjs')
const {cached,peek}=require('./cache.cjs')
const {createHash}=require('node:crypto')
async function analyze(notice,{env=process.env,fetcher=fetch,cacheOptions={},cachedOnly=false,sourceStatus}={}){
 const config=llmConfig(env)
 const timeout=Number(env.LLM_TIMEOUT_SECONDS||45)*1000
 if(!Number.isFinite(timeout)||timeout<1000||timeout>600000)throw Error('LLM_TIMEOUT_SECONDS는 1~600초입니다.')
 // Explicit allowlist: never include company profile, internal review, or arbitrary caller properties.
 const input={id:notice.id,title:notice.title,org:notice.org,deadline:notice.deadline,registrationDeadline:notice.registrationDeadline,price:notice.price}
 if(notice.details)input.conditions=Object.fromEntries(['regions','licenses','specialties'].map(kind=>[kind,notice.details[kind]?.rows||[]]))
 input.sourceStatus=sourceStatus||require('./source-status.cjs').sourceStatus({},notice)
 input.reviewContext=require('./review-context.cjs').reviewContext(notice,input.sourceStatus)
 const text=JSON.stringify(input),fingerprint=createHash('sha256').update(text).digest('hex')
 const key=JSON.stringify(['review-v7-rag',config.baseURL,config.model,fingerprint])
 if(cachedOnly)return peek(key,cacheOptions)
 return cached(key,async()=>{
  const modelInput={id:input.id,sourceStatus:input.sourceStatus,reviewContext:{...input.reviewContext,evidence:input.reviewContext.evidence.map(({index,label,value,reference})=>({index,label,value,...(reference?{reference:{id:reference.id,kind:reference.kind,title:reference.title,section:reference.section,version:reference.version,effectiveFrom:reference.effectiveFrom,applicability:reference.applicability}}:{})}))}}
  const response=await fetcher(config.baseURL+'/chat/completions',{method:'POST',redirect:'error',signal:AbortSignal.timeout(timeout),headers:{Authorization:'Bearer '+config.apiKey,'Content-Type':'application/json'},body:JSON.stringify({model:config.model,temperature:0,max_tokens:2400,response_format:{type:'json_object'},reasoning_effort:'low',messages:[{role:'system',content:require('./review-prompt.cjs')},{role:'user',content:JSON.stringify(modelInput)}]})})
  if(!response.ok)throw Error('LLM HTTP '+response.status)
  let result
  try{const payload=await response.json();const raw=payload.choices?.[0]?.message?.content;result={output:JSON.parse(raw),model:payload.model||'확인 불가',routedVia:response.headers.get('x-routed-via')||'확인 불가'}}catch{throw Error('LLM 응답이 예상 JSON 형식이 아닙니다.')}
  const {assessment}=result.output
  const facts=result.output.facts??['id','title','org','deadline','registrationDeadline','price'].filter(k=>input[k]!==undefined).map(k=>({path:'/'+k,value:input[k]}))
  if(!Array.isArray(facts)||facts.length>8||!assessment)throw Error('LLM 결과 구조를 확인하세요.')
  for(const fact of facts){
    if(typeof fact.path!=='string'||!fact.path.startsWith('/'))throw Error('LLM 필드 경로 오류')
    let value=input
    for(const key of fact.path.slice(1).split('/').map(k=>k.replaceAll('~1','/').replaceAll('~0','~'))){
      if(!value||typeof value!=='object'||!Object.hasOwn(value,key))throw Error('LLM이 입력에 없는 필드를 반환했습니다.')
      value=value[key]
    }
    if(value!==null&&typeof value==='object')throw Error('LLM 근거는 개별 값이어야 합니다.')
    if(JSON.stringify(value)!==JSON.stringify(fact.value))throw Error('LLM 필드 값이 원본과 다릅니다.')
  }
  const validText=(text,max)=>typeof text==='string'&&text.trim().length>0&&text.length<=max
  if(!['견적 검토 추천','조건부 검토','후순위'].includes(assessment.verdict)||!validText(assessment.summary,900))throw Error('LLM 결과 구조 오류')
  if(!input.reviewContext.candidate&&assessment.verdict!=='후순위')throw Error('LLM 근거와 검토 결론 불일치')
  const clean={verdict:assessment.verdict,summary:assessment.summary}
  for(const kind of ['fit','risks','nextSteps']){
   const rows=assessment[kind],maximum=kind==='nextSteps'?3:4
   if(!Array.isArray(rows)||rows.length>maximum||(kind==='nextSteps'&&!rows.length))throw Error('LLM 결과 구조 오류')
   clean[kind]=rows.map(row=>{
    if(!validText(row.text,700)||!Array.isArray(row.evidence)||!row.evidence.length||row.evidence.length>6||row.evidence.some(i=>!Number.isInteger(i)||i<0||i>=input.reviewContext.evidence.length))throw Error('LLM 근거 참조 오류')
    return {text:row.text,evidence:[...new Set(row.evidence)]}
   })
  }
  const referenced=Object.values(clean).filter(Array.isArray).flatMap(rows=>rows.flatMap(row=>row.evidence))
  if(input.reviewContext.evidence.some(e=>e.reference&&e.reference.kind!=='internal-policy')&&!referenced.some(i=>input.reviewContext.evidence[i]?.reference&&input.reviewContext.evidence[i].reference.kind!=='internal-policy'))throw Error('LLM 참고문헌 근거 누락')
  result.output={facts:facts.map(({path,value})=>({path,value})),assessment:clean,evidence:input.reviewContext.evidence,checklist:[]}
  return {...result,requestedModel:config.model,noticeId:notice.id,fingerprint,promptVersion:'review-v7-rag',createdAt:new Date().toISOString(),sourceStatus:input.sourceStatus,companyBasis:input.reviewContext.company,knowledge:input.reviewContext.knowledge,scope:'공개 회사 자료와 저장된 공고를 비교한 AI 견적 검토 의견입니다. 원본 값·근거 참조는 검사했으며 추론의 정확성이나 참가 자격을 보증하지 않습니다. 첨부문서 본문은 읽지 않았습니다.'}
 },cacheOptions)
}
module.exports={analyze}
