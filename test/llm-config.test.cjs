const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const {llmConfig}=require('../lib/llm-config.cjs')
const base={LLM_BASE_URL:'http://127.0.0.1:3001/v1',LLM_API_KEY:'test-key-do-not-print',LLM_MODEL:'fixed-model'}
test('로컬·HTTPS 고정 모델 설정 허용',()=>{
 assert.equal(llmConfig(base).baseURL,base.LLM_BASE_URL)
 assert.equal(llmConfig({...base,LLM_BASE_URL:'http://172.16.30.205:11434/v1',LLM_ALLOW_HTTP:'true'}).baseURL,'http://172.16.30.205:11434/v1')
 assert.equal(llmConfig({...base,LLM_BASE_URL:'https://api.example/v1/'}).baseURL,'https://api.example/v1')
})
test('누락·자동 모델·비보안 외부 URL·URL 내 비밀 거부',()=>{
 assert.throws(()=>llmConfig({}),/설정 필요/)
 for(const LLM_MODEL of ['auto','auto:smart','fusion'])assert.throws(()=>llmConfig({...base,LLM_MODEL}),/고정 모델/)
 for(const LLM_BASE_URL of ['http://external.example/v1','https://user:secret@example.test/v1','https://example.test/v1?key=secret'])assert.throws(()=>llmConfig({...base,LLM_BASE_URL}))
})
test('설정 점검은 키와 모델·주소 값을 출력하지 않음',async()=>{
 const output=[]
 const source=fs.readFileSync('scripts/doctor.mjs','utf8').replace(/^import .*\n/gm,'')
 await vm.runInNewContext('(async()=>{'+source+'})()',{
  process:{argv:['node','doctor'],env:{...base,DATA_GO_KR_SERVICE_KEY:'procurement-secret-do-not-print'}},
  console:{log:value=>output.push(value),error:value=>output.push(value)},
  existsSync:()=>false,homedir:()=>'/test',join:require('node:path').join,
  config:{llmConfig:()=>llmConfig(base)}
 })
 const text=output.join('\n')
 for(const secret of [base.LLM_API_KEY,'procurement-secret-do-not-print',base.LLM_BASE_URL])assert.ok(!text.includes(secret))
 assert.match(text,/네트워크 요청을 보내지 않습니다/)
})
