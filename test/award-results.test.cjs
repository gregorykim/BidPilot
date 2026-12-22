const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'award-results-'))
process.env.BIDPILOT_AWARDS_DIR=path.join(tmp,'awards');process.env.BIDPILOT_USAGE_DIR=path.join(tmp,'usage');process.env.BIDPILOT_CACHE_DIR=path.join(tmp,'cache')
fs.mkdirSync(process.env.BIDPILOT_AWARDS_DIR,{recursive:true})
const results=require('../lib/award-results.cjs'),awards=require('../lib/awards.cjs')
const M='적격심사제-추정가격이 4억원 미만 2억원 이상인 입찰공사(실적제한 아님, 전문공사)'
const notice=(no,type,method=M)=>({id:no+'-000',number:no,order:'000',title:no,type,raw:{sucsfbidMthdNm:method,sucsfbidLwltRate:'89.745'}})
const notices=[notice('A1','기타'),notice('A6','기타','소액수의견적-소액수의견적(2인 이상 견적 제출)'),notice('A2','기계설비'),notice('A3','소방','수의시담-수의시담'),notice('A4','소방','소액수의견적-소액수의견적(2인 이상 견적 제출)'),notice('A5','기타','최저가낙찰제-최저가낙찰자')]
fs.writeFileSync(path.join(process.env.BIDPILOT_AWARDS_DIR,'2026-12-14.json'),JSON.stringify({start:'2026-12-13T15:00:00.000Z',end:'2026-12-20T14:59:00.000Z',rows:notices.map((n,i)=>({bidNtceNo:n.number,bidNtceOrd:'000',sucsfbidRate:'90.1',sucsfbidAmt:'901',prtcptCnum:'3',rlOpengDt:'2026-12-1'+i}))}))
const reply=items=>new Response(JSON.stringify({response:{header:{resultCode:'00'},body:{totalCount:items.length,items}}}),{status:200})
const calls=[]
const fetcher=async url=>{const u=new URL(url),op=u.pathname.split('/').pop(),no=u.searchParams.get('bidNtceNo');calls.push(op+':'+no)
 const base={bidNtceNo:no,bidNtceOrd:'000',bidClsfcNo:'0',rbidNo:'000'}
 if(no==='A2'&&op.includes('Prepar'))return reply([]) // 결과가 아직 비어 있는 공고
 if(op.includes('Prepar'))return reply([{...base,compnoRsrvtnPrceSno:'1',plnprc:'1000',bssamt:'1000',bsisPlnprc:'1000',drwtYn:'Y',drwtNum:'1'}])
 if(op.includes('OpengCompt'))return reply([{...base,opengRank:'1',prcbdrBizno:'1',bidprcAmt:'901',rmrk:'정상'}])
 return reply([{...base,bssamt:'1000'}])}
const reader={notices,read:id=>({...notices.find(n=>n.id===id),detailToken:'t',details:id==='A4-000'?{amounts:{rows:[]}}:{}})}

test('accumulates our trades first, marks empty results, fills base amount once, skips 수의시담, takes 최저가 without base amount',async()=>{
 assert.deepEqual(results.candidates(notices).map(c=>c.id),['A2-000','A4-000','A1-000','A5-000','A6-000'])
 const done=await results.accumulate({key:'k',reader,fetcher})
 assert.deepEqual(done,{results:4,incomplete:1,amounts:2,stopped:''})
 assert.equal(awards.readResult('A2-000').incomplete,true)
 assert.ok(calls.includes('getBidPblancListInfoCnstwkBsisAmount02:A1'));assert.ok(!calls.some(c=>c.endsWith(':A3')))
 assert.ok(calls.includes('getOpengResultListInfoOpengCompt:A5')&&!calls.includes('getBidPblancListInfoCnstwkBsisAmount02:A5'),'최저가: 순위는 받고 기초금액은 부르지 않는다')
 calls.length=0
 assert.deepEqual(await results.accumulate({key:'k',reader,fetcher}),{results:0,incomplete:0,amounts:0,stopped:''},'saved and recently-empty notices are not called again')
 assert.equal(calls.length,0)
})

test('stops before the daily cap, keeping room for the weekly award list',async()=>{
 fs.rmSync(path.join(process.env.BIDPILOT_AWARDS_DIR,'notices'),{recursive:true})
 process.env.BIDPILOT_AWARD_DAILY_LIMIT=String(awards.usedToday()+7) // 남은 7회 중 5회는 남겨 둔다 → 3회가 필요한 공고는 못 받는다
 try{calls.length=0;const done=await results.accumulate({key:'k',reader,fetcher});assert.equal(done.results+done.incomplete,0);assert.match(done.stopped,/상한/);assert.equal(calls.length,0)}
 finally{delete process.env.BIDPILOT_AWARD_DAILY_LIMIT}
})
