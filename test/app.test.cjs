const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
test('공고 문자열 이스케이프, 보류 사유 검증, 브라우저 저장 실패 처리',async()=>{
 const nodes=new Map(),storage=new Map()
 const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',innerHTML:'',textContent:'',selectedIndex:0,elements:{region:{},licenses:{},verifiedAt:{},specialties:{}}});return nodes.get(id)}
 const context=vm.createContext({BidEligibility:require('../eligibility.js'),console,URL,URLSearchParams,Date,Set,Map,JSON,Number,String,Infinity,
  document:{getElementById:node,addEventListener(){}},window:{addEventListener(){}},setInterval(){},
  localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  FormData:class{constructor(form){this.values=form.values}get(k){return this.values[k]}},
  fetch:async()=>({ok:true,json:async()=>({source:'sample',collectedAt:'2026-12-17T00:00:00+09:00',notices:[{id:'n-000',number:'n',order:'000',title:'<img src=x onerror=alert(1)>',org:'학교',type:'기계설비',price:null,url:'javascript:alert(1)',note:'확인',deadline:null,attachmentsFallback:[{name:'첨부문서',url:'javascript:alert(1)'}]}]})})})
 {const f=context.fetch;context.fetch=async(url,o)=>String(url)==='/state'?{ok:false,status:404}:f(url,o)}
 vm.runInContext(fs.readFileSync('state.js','utf8')+fs.readFileSync('app.js','utf8'),context)
 for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve))
 await new Promise(resolve=>setImmediate(resolve))
 vm.runInContext("tab='전체';render()",context)
 vm.runInContext("data.push({id:'expired-000',title:'마감된 테스트 공고',org:'학교',type:'기계설비',deadline:'2000-01-01T00:00:00Z'});render()",context)
 assert.ok(!node('list').innerHTML.includes('마감된 테스트 공고'))
 node('show-closed').checked=true;node('show-closed').onchange()
 assert.ok(node('list').innerHTML.includes('마감된 테스트 공고'))
 node('show-closed').checked=false;node('show-closed').onchange()
 assert.ok(!node('list').innerHTML.includes('마감된 테스트 공고'))
 assert.match(node('list').innerHTML,/&lt;img/);assert.ok(!node('list').innerHTML.includes('<img'))
 assert.match(node('list').innerHTML,/확인 필요/)
 node('prioritize').onclick()
 assert.equal(node('sort').selectedIndex,4)
 assert.ok(!node('list').innerHTML.includes('검토 우선순위 1위'),'적합 후보가 없으면 전체 목록에 추천 1위를 붙이지 않음')
 node('sort').selectedIndex=0
 vm.runInContext("tab='전체';render()",context)
 assert.match(node('feedback').textContent,/증빙 일치/)
 vm.runInContext("opened.add('n-000');render()",context)
 assert.match(node('list').innerHTML,/href="#"/)
 const form={values:{status:'보류',reason:''},elements:{reason:{focus(){}}},closest:()=>({dataset:{id:'n-000'}})}
 node('list').onsubmit({preventDefault(){},target:form});assert.equal(storage.has('bpReviews'),false)
 form.values.reason='실적 조건 확인 중';node('list').onsubmit({preventDefault(){},target:form});await new Promise(resolve=>setImmediate(resolve))
 assert.equal(JSON.parse(storage.get('bpReviews'))['n-000'].status,'보류')
 context.localStorage.setItem=()=>{throw Error('storage full')}
 form.values.status='제외';node('list').onsubmit({preventDefault(){},target:form});await new Promise(resolve=>setImmediate(resolve))
 assert.equal(JSON.parse(storage.get('bpReviews'))['n-000'].status,'보류');assert.match(node('feedback').textContent,/저장하지 못했습니다/)
 const before=node('list').innerHTML
 context.fetch=async(url,options)=>{
  assert.equal(options.method,'POST');assert.equal(options.body,undefined)
  return {ok:true,status:200,json:async()=>({available:true,cacheHit:true,expiresAt:'2099-01-01T00:00:00Z',result:{model:'<script>bad</script>',createdAt:'2026-12-17T00:00:00Z',scope:'공개 자료만',output:{facts:[{path:'/title',value:'<img src=x>'}],checklist:['원문 확인']}}})}
 }
 await vm.runInContext("loadAnalysis('n-000','POST')",context)
 assert.equal(node('list').innerHTML,before,'검토 중 폼을 다시 렌더링하지 않음')
 assert.match(node('llm-n-000').innerHTML,/저장된 결과 사용/)
 assert.match(node('llm-n-000').innerHTML,/&lt;script&gt;/)
 assert.ok(!node('llm-n-000').innerHTML.includes('<img'))
 context.fetch=async()=>({ok:true,status:200,json:async()=>({available:true,resultStale:false,sourceStale:true,stale:true,sourceWarnings:['면허 조건은 이전 저장값'],expiresAt:'2099-01-01T00:00:00Z',result:{model:'fixed',createdAt:'2026-12-17T00:00:00Z',scope:'저장값',output:{facts:[],checklist:[]}}})})
 await vm.runInContext("loadAnalysis('n-000','POST')",context)
 assert.match(node('llm-n-000').innerHTML,/면허 조건은 이전 저장값/);assert.ok(!node('llm-n-000').innerHTML.includes('이전 LLM 결과'),'원본 경과와 새 LLM 결과의 만료를 혼동하지 않음')
 context.fetch=async()=>({ok:true,status:200,json:async()=>({available:true,expiresAt:'2099-01-01T00:00:00Z',result:{model:'fixed',companyBasis:{name:'진현이엔지'},createdAt:'2026-12-21T00:00:00Z',scope:'AI 검토 의견',output:{facts:[],assessment:{verdict:'조건부 검토',summary:'서울 기계설비 공사로 견적 검토할 가치가 있습니다. <img src=x>',fit:[{text:'회사 주력분야와 부합',evidence:[0]}],risks:[{text:'주력분야 조건은 미조회',evidence:[0]}],nextSteps:[{text:'면허 상세만 보충해 견적 착수 여부 판단',evidence:[0]}]},evidence:[{label:'주공종',value:'기계설비',source:'저장 공고',reference:{id:'law',title:'공식 기준',url:'https://www.law.go.kr/admRulInfoP.do?admRulSeq=2100000287686',section:'별표 6',version:'제393호',effectiveFrom:'2026-11-02',verifiedAt:'2026-12-21',applicability:'공고 명시 기준 계열 대조'}}]}}})})
 await vm.runInContext("loadAnalysis('n-000','POST')",context)
 assert.match(node('llm-n-000').innerHTML,/회사와 맞는 점/);assert.match(node('llm-n-000').innerHTML,/지금 할 일/);assert.match(node('llm-n-000').innerHTML,/견적 착수 여부 판단/);assert.ok(!node('llm-n-000').innerHTML.includes('<img'));assert.ok(!node('llm-n-000').innerHTML.includes('BidPilot 고정 목록'));assert.match(node('llm-n-000').innerHTML,/판단에 인용한 참고문헌 1건/);assert.match(node('llm-n-000').innerHTML,/제393호/);assert.match(node('llm-n-000').innerHTML,/https:\/\/www.law.go.kr/)
 context.fetch=async()=>({ok:false,status:409,json:async()=>({error:'상세 조건 만료'})})
 await vm.runInContext("loadAnalysis('n-000','POST')",context)
 assert.match(node('llm-n-000').innerHTML,/상세 조건 만료/)

})
test('회사 후보는 목록 추천순 30건씩 표시하고 상세 펼치기는 저장본 GET만 사용',async()=>{
 const nodes=new Map(),calls=[]
 const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',innerHTML:'',textContent:'',selectedIndex:id==='sort'?5:0});return nodes.get(id)}
 const profile={region:'서울특별시 강서구',qualifications:[{code:'6202'}]}
 const notices=Array.from({length:35},(_,i)=>({id:'n'+i+'-000',number:'n'+i,order:'000',title:'학교 기계설비 공사 '+i,siteRegion:'서울특별시 송파구',type:'기계설비',estimatedPrice:1000+i,deadline:'2099-01-01T00:00:00Z'}))
 const context=vm.createContext({BidEligibility:require('../eligibility.js'),console,URL,URLSearchParams,Date,Set,Map,JSON,Number,String,Infinity,
 document:{getElementById:node,addEventListener(){}},window:{addEventListener(){}},setInterval(){},localStorage:{getItem:k=>k==='bpProfile'?JSON.stringify(profile):null},
 fetch:async(url,options)=>{calls.push({url,method:options.method||'GET'});return {ok:true,status:200,json:async()=>url==='/notices'?{source:'g2b',notices,collectedAt:new Date().toISOString()}:url.startsWith('/notice-details')?{storedOnly:true,notice:{...notices[0],info:[{label:'계약 방법',value:'제한경쟁'}]}}:url.startsWith('/analysis')?{available:false}:{running:false,due:false,supported:true}}}})
 {const f=context.fetch;context.fetch=async(url,o)=>String(url)==='/state'?{ok:false,status:404}:f(url,o)}
 vm.runInContext(fs.readFileSync('state.js','utf8')+fs.readFileSync('app.js','utf8'),context)
 for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve))
 await new Promise(resolve=>setImmediate(resolve))
 assert.match(node('count').textContent,/35건 · 상위 30건/);assert.equal((node('list').innerHTML.match(/<article /g)||[]).length,30)
 assert.match(node('list').innerHTML,/추천 이유/);assert.match(node('list').innerHTML,/추정가격 · 목록/)
 node('more-candidates').onclick();assert.equal((node('list').innerHTML.match(/<article /g)||[]).length,35)
 const button={dataset:{action:'detail'},closest:()=>({dataset:{id:'n0-000'}})}
 node('list').onclick({target:{closest:()=>button}})
 await new Promise(resolve=>setImmediate(resolve))
 assert.ok(calls.some(c=>c.url.startsWith('/notice-details')&&c.method==='GET'));assert.ok(!calls.some(c=>c.method==='POST'))
 assert.match(node('api-n0-000').innerHTML,/제한경쟁/);assert.match(node('api-n0-000').innerHTML,/저장 정보 표시/)
})
