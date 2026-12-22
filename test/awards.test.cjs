const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
process.env.BIDPILOT_AWARDS_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'awards-'))
process.env.BIDPILOT_USAGE_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'awards-usage-'))
const awards=require('../lib/awards.cjs')
const row=i=>({bidNtceNo:'R'+i,bidNtceOrd:'000',bidClsfcNo:'0',rbidNo:'000',bidNtceNm:'공사'+i,sucsfbidRate:'89.9',bidwinnrCeoNm:'홍길동',bidwinnrTelNo:'010'})
const api=(total,{broken}={})=>{const calls=[];return {calls,fetcher:async url=>{const u=new URL(url),page=+u.searchParams.get('pageNo'),size=+u.searchParams.get('numOfRows');calls.push({page,size})
 if(broken&&page===2)throw Error('down')
 const items=Array.from({length:Math.max(0,Math.min(size,total-(page-1)*size))},(_,k)=>row((page-1)*size+k))
 return new Response(JSON.stringify({response:{header:{resultCode:'00'},body:{totalCount:total,items}}}),{status:200})}}}
const now=Date.parse('2026-12-22T12:00:00+09:00')

test('weekly windows are Monday-aligned in KST',()=>{
 const w=awards.windows(now,2)
 assert.deepEqual(w.map(x=>x.key),['2026-12-21','2026-12-14'])
 assert.equal(new Date(w[1].end).toISOString(),'2026-12-20T14:59:00.000Z')
})

test('collects with 999-row pages, drops personal fields, skips closed windows, refreshes open window once a day',async()=>{
 const a=api(1500)
 await awards.collect({key:'k',weeks:2,now,fetcher:a.fetcher})
 assert.deepEqual(a.calls.map(c=>c.size),[999,999,999,999])
 const saved=awards.all();assert.equal(saved.length,2);assert.equal(saved[0].rows.length,1500)
 assert.equal(saved[0].rows[0].bidwinnrCeoNm,undefined);assert.equal(saved[0].rows[0].bidwinnrTelNo,undefined)
 const b=api(1500);await awards.collect({key:'k',weeks:2,now:now+3600000,fetcher:b.fetcher})
 assert.equal(b.calls.length,0,'same day: no calls')
 const c=api(1500);await awards.collect({key:'k',weeks:2,now:now+86400000,fetcher:c.fetcher})
 assert.equal(c.calls.length,2,'next day: only the open week (12-14 week was fetched on 12-22, after it closed)')
 assert.equal(awards.all()[0].closed,true)
 const e=api(1500);await awards.collect({key:'k',weeks:2,now:now+86400000+60000,fetcher:e.fetcher})
 assert.equal(e.calls.length,0)
})

test('failure keeps previous window file',async()=>{
 const before=fs.readFileSync(path.join(process.env.BIDPILOT_AWARDS_DIR,'2026-12-21.json'),'utf8')
 await assert.rejects(awards.collect({key:'k',weeks:1,now:now+86400000*3,fetcher:api(1500,{broken:true}).fetcher}),/연결 실패/)
 assert.equal(fs.readFileSync(path.join(process.env.BIDPILOT_AWARDS_DIR,'2026-12-21.json'),'utf8'),before)
})

test('daily cap stops before calling',async()=>{
 process.env.BIDPILOT_AWARD_DAILY_LIMIT='1'
 try{const a=api(10);await assert.rejects(awards.fetchWindow({key:'k',start:now,end:now+1,fetcher:a.fetcher}),/상한/);assert.equal(a.calls.length,0)}
 finally{delete process.env.BIDPILOT_AWARD_DAILY_LIMIT}
})

test('repo-wide total cap also stops award calls',async()=>{
 process.env.BIDPILOT_DAILY_TOTAL_LIMIT='1'
 try{const a=api(10);await assert.rejects(awards.fetchWindow({key:'k',start:now,end:now+1,fetcher:a.fetcher}),/전체 호출/);assert.equal(a.calls.length,0)}
 finally{delete process.env.BIDPILOT_DAILY_TOTAL_LIMIT}
})

test('notice result keeps exact planned price and ranking without CEO names, and records empty results only as a retry marker',async()=>{
 const reply=items=>new Response(JSON.stringify({response:{header:{resultCode:'00'},body:{totalCount:items.length,items}}}),{status:200})
 const base={bidNtceNo:'R1',bidNtceOrd:'000',bidClsfcNo:'0',rbidNo:'000'}
 const reserve=Array.from({length:15},(_,i)=>({...base,compnoRsrvtnPrceSno:String(i+1),plnprc:'1000',bssamt:'1001',bsisPlnprc:String(990+i),drwtYn:i<4?'Y':'N',drwtNum:'2'}))
 const rank=[{...base,opengRank:'1',prcbdrBizno:'1',prcbdrNm:'A',prcbdrCeoNm:'홍길동',bidprcAmt:'900',rmrk:'정상'},{...base,opengRank:'',prcbdrBizno:'2',prcbdrNm:'B',prcbdrCeoNm:'김',bidprcAmt:'800',rmrk:'낙찰하한선 미달'},{...base,bidNtceOrd:'001',opengRank:'1',prcbdrBizno:'3',bidprcAmt:'1',rmrk:'정상'}]
 const r=await awards.fetchResult('R1-000',{key:'k',fetcher:async url=>reply(String(url).includes('PreparPcDetail')?reserve:rank)})
 assert.equal(r.saved,true);assert.equal(r.plannedPrice,1000);assert.equal(r.reserve.filter(x=>x.drawn).length,4)
 assert.equal(awards.readResult('R1-000').ranking.length,2,'other order is dropped');assert.equal(awards.readResult('R1-000').ranking[0].prcbdrCeoNm,undefined)
 const empty=await awards.fetchResult('R2-000',{key:'k',fetcher:async()=>reply([])})
 assert.equal(empty.saved,false);assert.deepEqual({...awards.readResult('R2-000'),fetchedAt:0},{id:'R2-000',fetchedAt:0,incomplete:true,tries:1})
})
