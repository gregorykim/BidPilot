const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
test('공고 문자열 이스케이프, 보류 사유 검증, 브라우저 저장 실패 처리',async()=>{
 const nodes=new Map(),storage=new Map()
 const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',innerHTML:'',textContent:'',selectedIndex:0,elements:{region:{},licenses:{},verifiedAt:{}}});return nodes.get(id)}
 const context=vm.createContext({console,URL,URLSearchParams,Date,Set,Map,JSON,Number,String,Infinity,
  document:{getElementById:node},window:{addEventListener(){}},setInterval(){},
  localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  FormData:class{constructor(form){this.values=form.values}get(k){return this.values[k]}},
  fetch:async()=>({ok:true,json:async()=>({source:'sample',collectedAt:'2026-12-17T00:00:00+09:00',notices:[{id:'n-000',number:'n',order:'000',title:'<img src=x onerror=alert(1)>',org:'학교',type:'기계설비',price:null,url:'javascript:alert(1)',note:'확인',deadline:null}]})})})
 vm.runInContext(fs.readFileSync('app.js','utf8'),context)
 await new Promise(resolve=>setImmediate(resolve))
 assert.match(node('list').innerHTML,/&lt;img/);assert.ok(!node('list').innerHTML.includes('<img'))
 assert.match(node('list').innerHTML,/확인 필요/)
 vm.runInContext("opened.add('n-000');render()",context)
 assert.match(node('list').innerHTML,/href="#"/)
 const form={values:{status:'보류',reason:''},elements:{reason:{focus(){}}},closest:()=>({dataset:{id:'n-000'}})}
 node('list').onsubmit({preventDefault(){},target:form});assert.equal(storage.has('bpReviews'),false)
 form.values.reason='실적 조건 확인 중';node('list').onsubmit({preventDefault(){},target:form})
 assert.equal(JSON.parse(storage.get('bpReviews'))['n-000'].status,'보류')
 context.localStorage.setItem=()=>{throw Error('storage full')}
 form.values.status='제외';node('list').onsubmit({preventDefault(){},target:form})
 assert.equal(JSON.parse(storage.get('bpReviews'))['n-000'].status,'보류');assert.match(node('feedback').textContent,/저장하지 못했습니다/)
})
