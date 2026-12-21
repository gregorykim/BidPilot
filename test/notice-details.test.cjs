const {test}=require('node:test'),assert=require('node:assert/strict')
const {noticeDetails}=require('../lib/notice-details-service.cjs')
const {publicNotice,token}=require('../lib/notice-view.cjs')
test('상세는 선택 공고의 공개 정보와 첨부를 제공하고 다른 스냅샷의 결과는 무시',()=>{
 const raw={bidNtceNo:'n',bidNtceOrd:'000',bidNtceNm:'공사',bidClseDt:'2026-12-22 15:30:00',presmptPrce:'1000',ntceInsttNm:'기관',cntrctCnclsMthdNm:'제한경쟁'}
 const original={id:'n-000',number:'n',order:'000',title:'공사',raw}
 const entry=rows=>({rows,expiresAt:'2099-01-01T00:00:00Z',cacheHit:true})
 const overlay={token:token(original),details:{listing:entry([raw]),amounts:entry([{bssamt:'2000'}]),attachments:entry([{atchFileNm:'공고문',atchFileUrl:'https://example.test/file'}])}}
 const result=publicNotice(original,overlay,{full:true})
 assert.equal(result.price,2000);assert.equal(result.details.listing,undefined);assert.ok(result.info.some(row=>row.label==='추정가격'&&row.value===1000));assert.equal(result.detailSnapshotFresh,true)
 assert.equal(publicNotice({...original,raw:{...raw,bidNtceNm:'정정 공사'}},overlay).details,undefined)
})
test('같은 공고의 동시 상세 요청을 합치고 공고 변경 시 저장 차단',async()=>{
 let calls=0,saves=0,release
 const read=()=>({id:'n-000',number:'n',order:'000',detailToken:'same'})
 const gate=new Promise(resolve=>{release=resolve})
 const loader=async()=>{calls++;await gate;return {regions:{rows:[],expiresAt:'2099-01-01T00:00:00Z',cacheHit:true}}}
 const options={read,loader,save:async()=>{saves++}}
 const a=noticeDetails('n-000',options),b=noticeDetails('n-000',options);release();const results=await Promise.all([a,b]);assert.equal(calls,1);assert.equal(saves,1);assert.ok(results.every(r=>r.status===200))
 let changed=false
 const result=await noticeDetails('other',{read:()=>({detailToken:changed?'new':'old'}),loader:async()=>{changed=true;return {}},save:async()=>{throw Error('저장하면 안 됨')}})
 assert.equal(result.status,409)
})
