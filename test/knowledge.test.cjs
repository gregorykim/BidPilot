const {test}=require('node:test'),assert=require('node:assert/strict'),{retrieve}=require('../lib/knowledge.cjs'),{reviewContext}=require('../lib/review-context.cjs')
const notice={title:'급식실 환기 기계설비 공사',siteRegion:'서울특별시',estimatedPrice:249190519,price:274109570,deadline:'2026-12-24T01:00:00Z',registrationDeadline:'2026-12-23T09:00:00Z',info:[{label:'적용 심사기준',value:'지방자치단체 입찰시 낙찰자 결정기준'},{label:'공고 게시',value:'2026-12-14T01:00:00Z'}]}
test('공고 기준 계열·공고일·추정가격 구간으로 관련 문단을 검색',()=>{
 const r=retrieve(notice)
 assert.equal(r.family,'local');assert.ok(r.passages.some(p=>p.id==='local-annex6'));assert.ok(!r.passages.some(p=>p.document.family==='national'))
 assert.ok(r.passages.every(p=>p.document.verifiedAt&&p.section&&p.text))
 assert.ok(!retrieve({...notice,estimatedPrice:450000000}).passages.some(p=>p.id==='local-annex6'))
 const old=retrieve({...notice,info:[notice.info[0],{label:'공고 게시',value:'2026-10-01T01:00:00Z'}]})
 assert.ok(!old.passages.some(p=>p.document.id==='mois393'));assert.ok(old.warnings.some(w=>w.includes('판본')))
})
test('적용 기준을 모르면 국가·지방 규정의 직접 적용을 추정하지 않음',()=>{
 const r=retrieve({...notice,info:[]})
 assert.equal(r.family,'unknown');assert.ok(r.passages.every(p=>p.document.family==='general'));assert.ok(r.warnings.some(w=>w.includes('적용 법령')))
})
test('근거 번호·공식 출처·한국시간을 함께 제공하고 준비 상태 숫자 오해를 방지',()=>{
 const context=reviewContext(notice,{warnings:[]})
 assert.ok(context.evidence.some(e=>e.reference?.id==='local-annex6'))
 assert.ok(context.evidence.some(e=>e.label==='참가자격 등록 마감'&&e.value==='2026-12-23 18:00 (한국시간)'))
 assert.ok(context.evidence.every((e,i)=>e.index===i));assert.equal(context.preparationTier,undefined)
 assert.ok(context.preparation.status)
})
