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

test('companyBids finds our bid in saved results only',()=>{
 assert.equal(stats.companyBids('12-3',notices).status,400)
 const dir=path.join(process.env.BIDPILOT_AWARDS_DIR,'notices');fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(path.join(dir,'N1-000.json'),JSON.stringify({id:'N1-000',plannedPrice:100000000,baseAmount:100000000,ranking:[
  {opengRank:'1',prcbdrBizno:'9999999999',bidprcAmt:'90200000',rmrk:'정상'},{opengRank:'2',prcbdrBizno:'1234567890',bidprcAmt:'90300000',rmrk:'정상'}]}))
 const r=stats.companyBids('123-45-67890',notices)
 assert.equal(r.status,200)
 assert.equal(r.body.bids.length,1)
 const b=r.body.bids[0]
 assert.equal(b.id,'N1-000');assert.equal(b.rank,2);assert.equal(b.won,false);assert.equal(b.overWinner,100000);assert.equal(b.ofBase,90.3)
 assert.equal(b.floor,null) // 기초금액·A값 없는 테스트 공고: 탈락선을 지어내지 않는다
 assert.deepEqual(stats.companyBids('1111111111',notices).body.bids,[])
})

test('최저가낙찰제 university notices use the low-rate proxy group, others stay unknown',()=>{
 const uni=(no,rt,ppl,org='가나대학교 산학협력단')=>({bidNtceNo:no,bidNtceOrd:'000',sucsfbidRate:String(rt),sucsfbidAmt:'1000',prtcptCnum:String(ppl),dminsttNm:org,rlOpengDt:'2026-11-03 10:00:00'})
 fs.writeFileSync(path.join(process.env.BIDPILOT_AWARDS_DIR,'2026-11-02.json'),JSON.stringify({start:'2026-11-01T15:00:00.000Z',end:'2026-11-08T14:59:00.000Z',rows:[uni('U1',70,5),uni('U2',75,9),uni('U3',60,21),uni('U4',89.9,400),uni('U5',70,8,'다라시청')]}))
 const list=stats.listCompetition(notices)
 assert.equal(list.proxy.sample,3) // 85% 이상·대학 외 기관은 빠진다
 assert.equal(list.proxy.bidders.median,9)
 const lowest={org:'가나대학교',raw:{sucsfbidMthdNm:'최저가낙찰제-최저가낙찰자'}}
 const c=stats.competitionFor(lowest,list)
 assert.equal(c.bidders,9);assert.equal(c.win,null);assert.match(c.scope,/추정 분류/)
 assert.equal(stats.competitionFor({...lowest,org:'다라시청'},list),null)
 assert.equal(stats.competitionFor({org:'가나대학교',raw:{sucsfbidMthdNm:'제한적최저가(낙찰하한율)-제한적최저가(낙찰하한율)'}},list),null)
})
