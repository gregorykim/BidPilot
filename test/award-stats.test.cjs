const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
process.env.BIDPILOT_AWARDS_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'award-stats-'))
const stats=require('../lib/award-stats.cjs')
const M='적격심사제-추정가격이 4억원 미만 2억원 이상인 입찰공사(실적제한 아님, 전문공사)'
const award=(no,rate,amt,ppl,ord='000')=>({bidNtceNo:no,bidNtceOrd:ord,sucsfbidRate:String(rate),sucsfbidAmt:String(amt),prtcptCnum:String(ppl),rlOpengDt:'2026-12-1'+no.slice(-1)+' 10:00:00'})
fs.writeFileSync(path.join(process.env.BIDPILOT_AWARDS_DIR,'2026-12-14.json'),JSON.stringify({start:'2026-12-13T15:00:00.000Z',end:'2026-12-20T14:59:00.000Z',rows:[award('N1',90.2,90200000,300),award('N2',90.4,180800000,500),award('N3',91,91000000,10),award('N4',89,1,1,'001')]}))
const notice=(no,method,ord='000')=>({id:no+'-'+ord,number:no,order:ord,title:no,raw:{sucsfbidMthdNm:method,sucsfbidLwltRate:'89.745'}})
const notices=[notice('N1',M),notice('N2',M),notice('N3','적격심사제-추정가격이 10억원 미만 4억원 이상인 입찰공사(실적제한 아님)'),notice('N4',M),notice('N5',M)]

test('groups same method, keeps family fallback, matches number and order, derives planned price',()=>{
 const r=stats.forNotice(notices[4],notices)
 assert.equal(r.self,null)
 const [exact,family]=r.groups
 assert.equal(exact.count,2,'N4 award is for order 001, the stored notice is 000')
 assert.deepEqual(exact.rate,{p10:90.2,median:90.4,p90:90.4})
 assert.equal(exact.gap.below,0);assert.equal(exact.gap.median,0.655)
 assert.equal(family.count,3)
 const self=stats.forNotice(notices[0],notices).self
 assert.equal(self.plannedPrice,100000000);assert.equal(self.floorRate,89.745)
})

test('floor gaps buckets only notices with saved opening results and a computable floor',()=>{
 const r=stats.forNotice(notices[4],notices)
 assert.deepEqual(r.floorGaps.map(b=>b.count),[0,0,0,0])
 assert.deepEqual(r.floorGaps.map(b=>b.label),['50곳 미만','50~200곳','200~500곳','500곳 이상'])
})

test('list competition: method median with family fallback, probability only for methods with a floor rate',()=>{
 const list={exact:new Map([[M,{bidders:400,sample:5}],['수의시담-수의시담',{bidders:1,sample:9}]]),family:new Map([['적격심사제',{bidders:300,sample:20}]]),table:[[1,0.5],[10,0.1],[100,0.02],[1000,0.01]]}
 assert.deepEqual(stats.competitionFor(notices[0],list),{bidders:400,sample:5,scope:'같은 결정방법·구간',win:stats.winAt(list.table,400)})
 assert.equal(stats.competitionFor(notices[2],list).scope,'같은 결정방법 계열')
 assert.equal(stats.competitionFor({raw:{sucsfbidMthdNm:'수의시담-수의시담'}},list).win,null)
 assert.equal(stats.competitionFor({raw:{sucsfbidMthdNm:'기타'}},list),null)
 assert.ok(Math.abs(stats.winAt(list.table,10)-0.1)<1e-12);assert.ok(stats.winAt(list.table,31.6)<0.1&&stats.winAt(list.table,31.6)>0.02)
 assert.equal(stats.winAt(list.table,5000),0.01);assert.equal(stats.winAt(null,10),null)
})
