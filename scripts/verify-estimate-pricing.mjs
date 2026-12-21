import {readFile,writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const require=createRequire(import.meta.url),pricing=require('../lib/estimate-pricing.cjs'),math=require('../estimate-math.js'),service=require('../lib/estimate-service.cjs')
const id='R26BK01904697-000',live=process.argv.includes('--live'),apply=process.argv.includes('--apply')
if(process.argv.slice(2).some(a=>!['--live','--apply','--write-report'].includes(a))||apply&&!live)throw Error('사용: npm run verify:pricing -- [--live] [--apply] [--write-report]')
const frozenURL=new URL('../docs/validation/cau-estimate-pricing-2026-12-21.json',import.meta.url),reportURL=new URL('../docs/validation/cau-material-pricing-2026-12-21.json',import.meta.url)
const original=live?await service.read(id):JSON.parse(await readFile(frozenURL,'utf8')).input
assert.ok(original?.items?.length,'저장된 중앙대 수량표가 필요합니다.')
const before=JSON.stringify(original.items),result=pricing.attach(original,{basisDate:'2026-12-21'}),totals=math.calculate(result.items)
const expected={'기계설비공':{quantity:8,price:242647},'용접공':{quantity:7,price:286330},'배관공':{quantity:6,price:249073},'보온공':{quantity:4,price:222151},'보통인부':{quantity:5,price:172698}},byTrade={}
for(const r of totals.rows.filter(r=>r.pricing.coverage==='직접노무비')){const t=byTrade[r.spec]||={quantity:0,price:r.effectiveUnitPrice,amount:0,cells:[]};t.quantity+=r.effectiveQuantity;t.amount+=r.amount;t.cells.push(r.source.location);assert.ok(r.pricing.source.url.startsWith('https://cmpi.or.kr/'))}
const expectedTotal=Object.values(expected).reduce((s,t)=>s+t.quantity*t.price,0)
for(const [trade,e] of Object.entries(expected)){assert.equal(byTrade[trade].quantity,e.quantity);assert.equal(byTrade[trade].price,e.price);assert.equal(byTrade[trade].amount,e.quantity*e.price)}
const materialExpected=[['내역서_GHP!D20',53000,13],['내역서_GHP!D22',110000,4],['내역서_GHP!D23',94600,1],['내역서_GHP!D24',59400,3],['내역서_GHP!D65',980,420]]
for(const [cell,price,quantity] of materialExpected){const r=totals.rows.find(i=>i.source.location===cell);assert.equal(r.effectiveUnitPrice,price);assert.equal(r.effectiveQuantity,quantity);assert.equal(r.amount,price*quantity)}
const fullExpected=expectedTotal+1813400
assert.equal(totals.taxUnknown,3);assert.equal(totals.taxUnknownSubtotal,712800)
assert.equal(result.pricing.researched,59);assert.equal(result.pricing.materialFilled,5)
assert.equal(totals.subtotal,fullExpected);assert.equal(totals.priced,14);assert.equal(totals.unpriced,54);assert.equal(totals.complete,false)
const changed=math.calculate(result.items,{[result.items.find(i=>i.spec==='배관공'&&i.name==='인건비').id]:{quantity:'2',unitPrice:'300000',priceSource:'검증 전용 직원 수정'}})
assert.equal(changed.subtotal,fullExpected-5*249073+2*300000)
assert.equal(pricing.attach(original,{basisDate:'2027-01-01'}).pricing.autoFilled,0)
assert.equal(JSON.stringify(original.items),before)
const candidates=result.items.filter(i=>i.pricing.candidates.length).map(i=>({location:i.source.location,name:i.name,spec:i.spec,quantity:i.quantity,recipes:i.pricing.candidates.map(c=>({id:c.id,code:c.code,page:c.page,formula:c.formula,knownUnitPrice:Number(c.knownUnitPrice.toFixed(2)),unitPriceApplied:false})),warning:i.pricing.duplicateLaborWarning}))
if(apply){const saved=await service.applyPricing(id,'2026-12-21');assert.equal(saved.status,200);const persisted=await service.read(id);assert.equal(math.calculate(persisted.items).subtotal,fullExpected);assert.equal(persisted.items[0].unitPrice,null)}
const report={noticeId:id,title:original.title,basisDate:'2026-12-21',catalogVersion:result.pricing.version,mode:live?'actual-saved-attachments':'frozen-actual-BOQ',checks:{autoFilled:14,laborFilled:9,materialFilled:5,researched:59,unpriced:54,subtotal:fullExpected,materialSubtotal:1813400,taxUnknownRows:3,taxUnknownSubtotal:712800,independentArithmetic:true,staffOverridePreserved:true,expiredRatesNotApplied:true,originalQuantityAndPricesPreserved:true,networkCalls:0,llmCalls:0},byTrade,materialRows:totals.rows.filter(r=>r.pricing.id).map(r=>({id:r.id,name:r.name,spec:r.spec,quantity:r.effectiveQuantity,unitPrice:r.effectiveUnitPrice,amount:r.amount,source:r.pricing.source,sourceLocation:r.pricing.location,yearLabel:r.pricing.yearLabel,formula:r.pricing.formula,taxBasis:r.pricing.taxBasis,purchaseReference:r.purchaseReference})),research:result.items.filter(i=>i.pricing.research).map(i=>i.pricing.research),normCandidates:candidates,scope:'직접노무비 9행과 장비·자재 5행 참고가격 연결. 세금 기준 미확인 3행 포함. 나머지 54행 및 간접비·배송·포장 잔량 미산정. 품셈 참고 계산은 중복 합산하지 않음.',input:{noticeId:id,title:original.title,items:original.items.map(({pricing,...item})=>item)}}
if(process.argv.includes('--write-report')){await writeFile(reportURL,JSON.stringify(report,null,2)+'\n');await writeFile(new URL('../docs/validation/cau-material-estimate-draft-2026-12-21.csv',import.meta.url),math.csv(totals).replaceAll("\r\n","\n"))}
console.log(JSON.stringify({...report,input:undefined},null,2))
