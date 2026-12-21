const {test}=require('node:test'),assert=require('node:assert/strict'),{assess}=require('../eligibility.js')
const now=Date.parse('2026-12-17T00:00:00Z'),entry=rows=>({rows,expiresAt:new Date(now+600000).toISOString()})
const notice={details:{regions:entry([{prtcptPsblRgnNm:'서울특별시'}]),licenses:entry([{lmtGrpNo:'1',lcnsLmtNm:'면허/1234',permsnIndstrytyList:'[대안/5678]'},{lmtGrpNo:'2',lcnsLmtNm:'추가/9999'}]),specialties:entry([])}}
test('지역 상하위와 면허 그룹별 대안 코드의 부분 일치',()=>{
 const r=assess(notice,{region:'서울 강서구',licenses:'5678',verifiedAt:'2026-12-16'},now)
 assert.deepEqual(r.matches,['지역','면허 그룹 1']);assert.match(r.label,/추가 확인/);assert.ok(r.evidence.some(e=>e.includes('그룹 2')&&e.includes('확인 안 됨')))
})
test('만료·증빙 부재·미래 확인일은 일치 근거로 쓰지 않음',()=>{
 assert.equal(assess(notice,{region:'서울',licenses:'1234'},now).score,0)
 assert.equal(assess(notice,{region:'서울',licenses:'1234',verifiedAt:'2099-01-01'},now).score,0)
 assert.equal(assess(notice,{region:'서울',licenses:'1234',verifiedAt:'2026-12-16'},now+700000).score,0)
})
test('취소 공고는 검토 중단 안내',()=>assert.equal(assess({noticeKind:'취소공고'}, {},now).cancelled,true))
test('회사 관리 페이지의 증빙 미확인·만료 면허는 매칭에서 제외',()=>{
 const profile={version:2,region:'서울 강서구',verifiedAt:'2026-12-16',registryProof:'등록증',qualifications:[{code:'5678',proof:'면허증',verifiedAt:'2026-12-16',validity:'dated',validUntil:'2026-12-16'}]}
 assert.deepEqual(assess(notice,profile,now).matches,['지역'])
 profile.qualifications[0].validUntil='2027-01-01';assert.deepEqual(assess(notice,profile,now).matches,['지역','면허 그룹 1'])
 profile.qualifications[0].proof='';assert.deepEqual(assess(notice,profile,now).matches,['지역'])
})
test('직원 입력 기반 후보 필터는 선호 금액·지역·공종을 적용하고 미확인은 표시',()=>{
 const n={title:'급식실 환기 기계설비 공사',type:'기계설비',siteRegion:'서울특별시',deadline:'2026-12-22T00:00:00Z',price:300000000}
 const profile={region:'서울특별시 강서구',qualifications:[{code:'6202'}],preferredMinAmount:'200000000',preferredMaxAmount:'400000000'}
 const {candidate}=require('../eligibility.js')
 assert.equal(candidate(n,profile,now).include,true);assert.ok(candidate(n,profile,now).pending.length)
 assert.equal(candidate({...n,estimatedPrice:500000000},profile,now).include,false)
 assert.equal(candidate({...n,price:null},profile,now).include,true)
 assert.equal(candidate({...n,deadline:'2026-12-10T00:00:00Z'},profile,now).include,false)
 assert.equal(candidate({...n,supersededBy:'new'},profile,now).include,false)
 assert.equal(candidate({...n,siteRegion:'부산광역시'},{...profile,preferredRegions:'서울'},now).include,false)
 assert.equal(candidate(n,{},now).configured,false)
})
test('추천 순위는 증빙 일치·불확실성·등록 기한을 비교하고 공개 참고값을 무시',()=>{
 const {priority,comparePriority}=require('../eligibility.js')
 const profile={region:'서울',licenses:'1234',verifiedAt:'2026-12-16',preferredTrades:'기계설비'}
 const base={...notice,id:'a',title:'기계설비 공사',type:'기계설비',deadline:new Date(now+86400000*3).toISOString(),registrationDeadline:new Date(now+86400000).toISOString()}
 const full=priority(base,profile,now)
 const unknown=priority({...base,details:undefined},profile,now)
 assert.ok(comparePriority(full,unknown)<0,'증빙으로 대조된 조건 우선')
 assert.ok(comparePriority(full,priority({...base,registrationDeadline:new Date(now-1).toISOString()},profile,now))<0,'등록 기한 경과는 후순위')
 assert.ok(comparePriority(full,priority({...base,registrationDeadline:new Date(now+86400000*2).toISOString()},profile,now))<0,'조건이 같으면 가까운 기한 우선')
 assert.deepEqual(full,priority(base,{...profile,publicReferences:{capacity:999999999999}},now))
 assert.ok(full.reasons.some(r=>r.includes('증빙 기반 조건 일치')))
 assert.ok(full.reasons.some(r=>r.includes('주력분야')))
 assert.ok(comparePriority(full,priority({...base,noticeKind:'취소'},profile,now))<0)
})

test('마감 시각 경계와 누락된 시각을 구분',()=>{const {isClosed}=require('../eligibility.js');assert.equal(isClosed({deadline:new Date(now).toISOString()},now),true);assert.equal(isClosed({deadline:new Date(now+1).toISOString()},now),false);assert.equal(isClosed({deadline:null},now),false)})
test('목록만으로 소재 지역·전문 공종을 좁히고 상세가 없어도 같은 후보를 추천',()=>{
 const {candidate}=require('../eligibility.js'),profile={region:'서울특별시 강서구',qualifications:[{code:'6202'},{code:'0040'}]}
 const n={title:'학교 환기개선공사',siteRegion:'서울특별시 송파구',estimatedPrice:1000,deadline:'2026-12-22T00:00:00Z'}
 const a=candidate(n,profile,now);assert.equal(a.include,true);assert.ok(a.reasons.some(r=>r.includes('현장')))
 assert.equal(candidate({...n,siteRegion:'부산광역시'},profile,now).include,false)
 assert.equal(candidate({...n,title:'전기설비 개선공사',type:'기계설비'},profile,now).include,false)
 assert.deepEqual(candidate({...n,details:{licenses:entry([{lcnsLmtNm:'다른업종/9999'}])}},profile,now),a,'목록 후보는 추가 상세 조회 유무와 무관')
})
test('견적 준비 기간을 확보한 후보가 임박 후보보다 먼저 오며 부족한 후보는 삭제하지 않음',()=>{
 const {candidate,priority,comparePriority,preparation}=require('../eligibility.js')
 const p={region:'서울',qualifications:[{code:'6202'}]},base={title:'기계설비 공사',siteRegion:'서울특별시'}
 const enough={...base,deadline:new Date(now+5*86400000).toISOString()},urgent={...base,deadline:new Date(now+86400000).toISOString()}
 assert.equal(candidate(urgent,p,now).include,true)
 assert.ok(comparePriority({key:candidate(enough,p,now).rank},{key:candidate(urgent,p,now).rank})<0)
 assert.ok(comparePriority(priority(enough,p,now),priority(urgent,p,now))<0)
 assert.match(preparation(urgent,p,now).reason,/준비 기간 부족/)
 assert.equal(preparation(urgent,{preparationDays:'0'},now).tier,0)
 assert.equal(preparation(enough,{preparationDays:'7'},now).tier,1)
 assert.equal(preparation({...base,deadline:new Date(now+3*86400000).toISOString()},p,now).tier,0)
 assert.equal(preparation(base,p,now).tier,2)
})
