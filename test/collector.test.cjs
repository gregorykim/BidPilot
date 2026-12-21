const {test}=require('node:test')
const assert=require('node:assert/strict')
const {collect,normalize}=require('../lib/collector.cjs')
const args={key:'test-key',start:new Date('2026-12-11T00:00:00+09:00'),end:new Date('2026-12-17T00:00:00+09:00')}
const row=i=>({bidNtceNo:'R26BK'+String(i).padStart(8,'0'),bidNtceOrd:'000',bidNtceNm:'기계설비 공사',bidClseDt:'2026-12-22 11:00:00',presmptPrce:'1000000'})
function response(items,totalCount){return {ok:true,json:async()=>({response:{header:{resultCode:'00'},body:{items,totalCount}}})}}
for(const count of [0,100,101,300,301,532])test('모든 페이지 수집: '+count,async()=>{
  let calls=0
  const result=await collect({...args,fetcher:async url=>{calls++;assert.equal(url.searchParams.get('serviceKey'),'test-key');assert.equal(url.pathname,'/1230000/ad/BidPublicInfoService02/getBidPblancListInfoCnstwk02');const page=+url.searchParams.get('pageNo');return response(Array.from({length:Math.min(100,Math.max(0,count-(page-1)*100))},(_,i)=>row((page-1)*100+i)),count)}})
  assert.equal(result.notices.length,count);assert.equal(calls,Math.max(1,Math.ceil(count/100)))
})
test('빈 중간 페이지 실패',async()=>{let calls=0;await assert.rejects(collect({...args,fetcher:async()=>response(++calls===1?Array.from({length:100},(_,i)=>row(i)):[],101)}),/중간 페이지/)})
test('중간 페이지 네트워크 오류 실패',async()=>{let calls=0;await assert.rejects(collect({...args,fetcher:async()=>{if(++calls>1)throw Error('https://secret-key');return response(Array.from({length:100},(_,i)=>row(i)),101)}}),/연결 실패/)})
test('변동된 totalCount와 중복 페이지 거부',async()=>{
 let calls=0;await assert.rejects(collect({...args,fetcher:async()=>response([row(1)],++calls===1?2:3)}),/건수/)
 await assert.rejects(collect({...args,fetcher:async()=>response([row(1)],2)}),/중복/)
})
test('추정가격을 기초금액으로 사용하지 않음; 한국시간 변환; 차수 보존',()=>{
 const n=normalize({...row(1),bidNtceOrd:'1'});assert.equal(n.price,null);assert.equal(n.estimatedPrice,1000000);assert.equal(n.deadline,'2026-12-22T02:00:00.000Z');assert.equal(n.order,'001');assert.equal(n.region,null);assert.equal(n.license,null)
})
test('7일 초과 조회와 누락 키 거부',async()=>{
 await assert.rejects(collect({...args,key:''}),/SERVICE_KEY/)
 await assert.rejects(collect({...args,end:new Date(+args.start+8*86400000)}),/7일/)
})
test('게이트웨이 오류를 비밀 없이 안내',async()=>{
 for(const [code,message] of [['12',/폐기/],['30',/등록되지 않은 서비스키/]])await assert.rejects(collect({...args,fetcher:async()=>({ok:false,status:code==='12'?400:403,json:async()=>({OpenAPI_ServiceResponse:{cmmMsgHeader:{returnReasonCode:code}}})})}),message)
})
