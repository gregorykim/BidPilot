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
test('낙찰하한 금액 범위: 예비가격 범위와 A값을 반영하고 빈 값은 0으로 바꾸지 않음',()=>{
 const {bidFloor}=require('../eligibility.js')
 const row={bssamt:'344046000',rsrvtnPrceRngBgnRate:'-3',rsrvtnPrceRngEndRate:'+3',bidPrceCalclAYn:'Y',npnInsrprm:'3665622',mrfnHealthInsrprm:'2774297',rtrfundNon:'1774933',odsnLngtrmrcprInsrprm:'364542',sftyMngcst:'6954388',sftyChckMngcst:'0',qltyMngcst:'0',qltyMngcstAObjYn:'Y',bssAmtPurcnstcst:'299027645'}
 const r=bidFloor({lowerRate:'89.745',details:{amounts:{rows:[row]}}})
 assert.equal(r.a,15533782);assert.deepEqual(r.prices,[333724620,354367380])
 // (333,724,620 − 15,533,782) × 0.89745 + 15,533,782 = 301,094,149.56 → 올림
 assert.deepEqual(r.floors,[301094150,319619995])
 assert.equal(bidFloor({lowerRate:'89.745',details:{amounts:{rows:[{...row,bidPrceCalclAYn:'N'}]}}}).floors[0],Math.ceil(333724620*0.89745))
 assert.match(bidFloor({lowerRate:'89.745',details:{amounts:{rows:[{...row,npnInsrprm:''}]}}}).reason,/A값/)
 assert.equal(bidFloor({lowerRate:'1',details:{amounts:{rows:[row]}}}).rate,null)
 assert.match(bidFloor({lowerRate:'89.745'}).reason,/조회하지/)
 assert.match(bidFloor({lowerRate:'89.745',details:{amounts:{rows:[{...row,bssamt:''}]}}}).reason,/공개되지/)
 // 순공사원가 98%: 299,027,645 × (예정가격/기초금액) 절상 × 0.98 절상
 assert.deepEqual(r.prices.map(r.floorAt),r.floors)
 assert.deepEqual(r.netFloors,[Math.ceil(Math.ceil(299027645*0.97)*0.98),Math.ceil(Math.ceil(299027645*1.03)*0.98)])
 const big=bidFloor({lowerRate:'87.495',estimatedPrice:12e9,details:{amounts:{rows:[row]}}});assert.equal(big.floors,undefined);assert.match(big.reason,/표준시장단가/)
 assert.equal(bidFloor({lowerRate:'89.745',awardMethod:'소액수의견적-소액수의견적(2인 이상 견적 제출)',details:{amounts:{rows:[row]}}}).smallContract,true)
})

test('plan price model: ±3% reserves follow the 8-below/7-above bins, draws stay in range, results are reproducible',()=>{
 const {planPrice,bidFloor}=require('../eligibility.js')
 const r=planPrice.reserves(-3,3,planPrice.rng(7)).sort((a,b)=>a-b)
 assert.equal(r.filter(x=>x<0).length,8)
 r.slice(0,8).forEach((x,i)=>assert.ok(x>=-3+i*3/8&&x<=-3+(i+1)*3/8))
 r.slice(8).forEach((x,i)=>assert.ok(x>=i*3/7&&x<=(i+1)*3/7))
 const a=planPrice.simulate({lo:-3,hi:3,runs:5000}),b=planPrice.simulate({lo:-3,hi:3,runs:5000})
 assert.deepEqual(a.ratios,b.ratios);assert.ok(a.ratios[0]>=97&&a.ratios.at(-1)<=103)
 assert.ok(Math.abs(planPrice.quantile(a.ratios,.5)-100)<0.2)
 assert.equal(planPrice.simulate({lo:-2,hi:2,runs:10}).structure,'uniform')
 const f=bidFloor({lowerRate:'89.745',details:{amounts:{rows:[{bssamt:'100000000',rsrvtnPrceRngBgnRate:'-3',rsrvtnPrceRngEndRate:'+3',bidPrceCalclAYn:'N'}]}}})
 assert.equal(planPrice.passProbability(f,f.floors[0]-1,a),0);assert.equal(planPrice.passProbability(f,f.floors[1],a),1)
 const mid=planPrice.passProbability(f,f.floorAt(100000000),a);assert.ok(mid>0.4&&mid<0.6)
 // 15개가 모두 같은 값이면 어떤 조합도 같은 평균 → 백분위 0.5
 assert.equal(planPrice.drawPercentile(Array(15).fill(100),100),0.5)
 const m=planPrice.summary(f);assert.deepEqual(m.floors,m.prices.map(f.floorAt))
})

test('win curve: zero below every floor, more competitors lower the best chance, no competitors means passing is winning',()=>{
 const {planPrice,bidFloor}=require('../eligibility.js')
 const f=bidFloor({lowerRate:'89.745',details:{amounts:{rows:[{bssamt:'100000000',rsrvtnPrceRngBgnRate:'-3',rsrvtnPrceRngEndRate:'+3',bidPrceCalclAYn:'N'}]}}})
 const quantiles=Array.from({length:201},(_,i)=>0.985+i*0.03/200)
 const cdf=planPrice.cdfFrom(quantiles);assert.equal(cdf(0.9),0);assert.equal(cdf(1.1),1);assert.ok(Math.abs(cdf(1)-0.5)<1e-9)
 const ten=planPrice.winCurve(f,{quantiles,bidders:10,runs:2000}),many=planPrice.winCurve(f,{quantiles,bidders:500,runs:2000})
 assert.ok(ten.best.win>many.best.win)
 const cases=planPrice.scenarios(f,{runs:500}),ctx={cases,cdf,f0:f.floorAt(f.base),bidders:0}
 assert.equal(planPrice.winProbability(Math.min(...cases.map(c=>c.F))-1,ctx),0)
 const B=f.floorAt(f.base);assert.equal(planPrice.winProbability(B,ctx),planPrice.passProbability(f,B,{ratios:cases.map(c=>c.P/f.base*100)}))
 // 유효 투찰이 하나도 없으면(유찰) 낙찰금액이 없으므로 상한은 1보다 작을 수 있다.
 const top=planPrice.winningAmountCdf(Infinity,{...ctx,bidders:5});assert.ok(top>0.5&&top<=1)
 assert.ok(planPrice.winningAmountCdf(Infinity,{...ctx,bidders:500})>top)
})

test('bidFloor qualification deficit matches 예규 393 price score at the won boundary',()=>{
 const {bidFloor}=require('../eligibility.js')
 const M='적격심사제-추정가격이 4억원 미만 2억원 이상인 입찰공사(실적제한 아님, 전문공사)'
 const notice=(method=M)=>({lowerRate:'89.745',awardMethod:method,details:{amounts:{rows:[{bssamt:'287654321',rsrvtnPrceRngBgnRate:'-2',rsrvtnPrceRngEndRate:'+2',bidPrceCalclAYn:'Y',qltyMngcstAObjYn:'N',npnInsrprm:'1234567',mrfnHealthInsrprm:'2345678',rtrfundNon:'345678',odsnLngtrmrcprInsrprm:'45678',sftyMngcst:'3456789',sftyChckMngcst:'0'}]}}})
 // 예규 별표 6 가격점수: 비율은 소수점 다섯째 자리에서 반올림, 90.25% 이상 예정가격 이하는 85점, 최저 2점. 통과 95점.
 const passes=(B,P,a,d)=>{if(B>P)return false;const r=Math.round((B-a)/(P-a)*1e4)/100,price=r>=90.25?85:Math.max(2,90-20*Math.abs(90-r));return 10-d+price>=95-1e-9}
 const base=bidFloor(notice())
 assert.deepEqual(bidFloor(notice(),{deficit:0}).floors,base.floors)
 for(const d of [0.2,0.5,1,2.5,4.9,1/1.2,0.1+0.2]){
  const f=bidFloor(notice(),{deficit:d})
  for(const P of [f.prices[0]|0,Math.floor((f.prices[0]+f.prices[1])/2),f.prices[1]|0]){
   const lo=f.floorAt(P),hi=f.ceilAt(P)
   assert.ok(lo<=hi,'window '+d)
   assert.ok(passes(lo,P,f.a,d)&&!passes(lo-1,P,f.a,d),'floor '+d)
   assert.ok(passes(hi,P,f.a,d)&&!passes(hi+1,P,f.a,d),'ceiling '+d)
   assert.equal(f.standardAt(P),base.floorAt(P))
  }
 }
 assert.ok(!bidFloor(notice(),{deficit:5}).floorAt)
 const other=bidFloor(notice('적격심사제-추정가격 3억원 미만 2억원 이상인 공사(전문공사)'),{deficit:2})
 assert.equal(other.deficit,0);assert.equal(other.ceilAt,null);assert.deepEqual(other.floors,base.floors)
 const small={...notice('소액수의견적'),lowerRate:'87.745'},sf=bidFloor(small,{deficit:2})
 assert.equal(sf.floorAt,sf.standardAt) // 하한율이 다른 공고는 그 하한율 그대로
})

test('bidFloor refuses unknown A flag and unknown 추정가격 over 100억',()=>{
 const {bidFloor}=require('../eligibility.js')
 const n=(row,extra={})=>({lowerRate:'89.745',...extra,details:{amounts:{rows:[{bssamt:'100000000',rsrvtnPrceRngBgnRate:'-2',rsrvtnPrceRngEndRate:'+2',...row}]}}})
 assert.match(bidFloor(n({})).reason,/A값 적용 여부/)
 assert.match(bidFloor(n({bidPrceCalclAYn:'Y',npnInsrprm:'1',mrfnHealthInsrprm:'1',rtrfundNon:'1',odsnLngtrmrcprInsrprm:'1',sftyMngcst:'1',sftyChckMngcst:'1'})).reason,/A값 적용 여부/)
 assert.ok(bidFloor(n({bidPrceCalclAYn:'N'})).floorAt)
 assert.match(bidFloor({...n({bidPrceCalclAYn:'N'}),details:{amounts:{rows:[{bssamt:'12000000000',rsrvtnPrceRngBgnRate:'-2',rsrvtnPrceRngEndRate:'+2',bidPrceCalclAYn:'N'}]}}}).reason,/100억/)
})
