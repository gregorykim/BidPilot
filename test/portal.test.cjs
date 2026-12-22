const {test}=require('node:test')
const assert=require('node:assert/strict')
const portal=require('../api/portal.js')
function res(){return {headers:{},status:200,setHeader(k,v){this.headers[k]=v},writeHead(code,headers={}){this.status=code;Object.assign(this.headers,headers);return this},end(body){this.body=body;return this}}}
test('로그인 전 공고·스크립트 차단 및 로그인 후 제공',async()=>{
 process.env.BIDPILOT_DATA_FILE=require('node:path').join(__dirname,'../data/notices.json')
 Object.assign(process.env,{BIDPILOT_PASSWORD:'1',BIDPILOT_SECRET:'separate-secret-for-testing-1234567890'})
 {const denied=res();await portal({method:'POST',headers:{host:'example.test',origin:'https://example.test'},query:{op:'notice-details',id:'n'}},denied);assert.equal(denied.status,401)}
 for(const method of ['GET','POST']){const denied=res();await portal({method,headers:{host:'example.test',origin:'https://example.test'},query:{op:'analysis',id:'n'}},denied);assert.equal(denied.status,401)}
 for(const op of ['notices','app','eligibility','company','company-script','company-info','company-references','company-bids','guide','state-script']){const r=res();await portal({method:'GET',headers:{host:'example.test'},query:{op}},r);assert.equal(r.status,401)}
 const login=res();await portal({method:'POST',headers:{host:'example.test',origin:'https://example.test','content-type':'application/x-www-form-urlencoded'},query:{op:'login'},body:'pw=1'},login)
 assert.equal(login.status,303)
 const cookie=login.headers['Set-Cookie'].split(';')[0]
 const data=res();await portal({method:'GET',headers:{host:'example.test',cookie},query:{op:'notices'}},data)
 assert.equal(data.status,200);assert.equal(JSON.parse(data.body).notices.length,4);assert.ok(!data.body.includes('"raw"'))
 const script=res();await portal({method:'GET',headers:{host:'example.test',cookie},query:{op:'app'}},script);assert.equal(script.status,200);assert.match(script.body,/검토/)
 const eligibility=res();await portal({method:'GET',headers:{host:'example.test',cookie},query:{op:'eligibility'}},eligibility);assert.equal(eligibility.status,200);assert.match(eligibility.body,/assess/)
 const denied=res();await portal({method:'GET',headers:{host:'example.test',cookie:cookie.replace(/.$/,'z')},query:{op:'notices'}},denied);assert.equal(denied.status,401)
})
