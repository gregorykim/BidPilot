function llmConfig(env=process.env){
  const missing=['LLM_BASE_URL','LLM_API_KEY','LLM_MODEL'].filter(k=>!env[k]?.trim())
  if(missing.length)throw Error('설정 필요: '+missing.join(', '))
  let url
  try{url=new URL(env.LLM_BASE_URL)}catch{throw Error('LLM_BASE_URL 주소 형식을 확인하세요.')}
  if(url.username||url.password||url.search||url.hash)throw Error('LLM_BASE_URL에 인증정보·쿼리·해시를 넣지 마세요.')
  const loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname)
  if(url.protocol!=='https:'&&!(url.protocol==='http:'&&(loopback||env.LLM_ALLOW_HTTP==='true')))throw Error('외부 LLM 주소는 HTTPS를 사용하세요.')
  const model=env.LLM_MODEL.trim()
  if(/^(auto(?::.*)?|fusion)$/i.test(model))throw Error('LLM_MODEL에는 auto/fusion 대신 고정 모델 ID를 설정하세요.')
  return {baseURL:url.href.replace(/\/$/,''),apiKey:env.LLM_API_KEY,model}
}
module.exports={llmConfig}
