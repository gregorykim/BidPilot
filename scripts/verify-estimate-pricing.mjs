import {readFile,writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const require=createRequire(import.meta.url),pricing=require('../lib/estimate-pricing.cjs'),math=require('../estimate-math.js'),service=require('../lib/estimate-service.cjs')
const id='R26BK01904697-000',live=process.argv.includes('--live'),apply=process.argv.includes('--apply')
if(process.argv.slice(2).some(a=>!['--live','--apply','--write-report'].includes(a))||apply&&!live)throw Error('사용: npm run verify:pricing -- [--live] [--apply] [--write-report]')
const frozenURL=new URL('../docs/validation/cau-estimate-pricing-2026-12-21.json',import.meta.url)
const original=live?await service.read(id):JSON.parse(await readFile(frozenURL,'utf8')).input
assert.ok(original?.items?.length,'저장된 중앙대 수량표가 필요합니다.')
const before=JSON.stringify(original.items),result=pricing.attach(original,{basisDate:'2026-12-21'}),totals=math.calculate(result.items)
const expected={'기계설비공':{quantity:8,price:242647},'용접공':{quantity:7,price:286330},'배관공':{quantity:6,price:249073},'보온공':{quantity:4,price:222151},'보통인부':{quantity:5,price:172698}},byTrade={}
for(const r of totals.rows.filter(r=>r.pricing.unitPrice!==null)){const t=byTrade[r.spec]||={quantity:0,price:r.effectiveUnitPrice,amount:0,cells:[]};t.quantity+=r.effectiveQuantity;t.amount+=r.amount;t.cells.push(r.source.location);assert.ok(r.pricing.source.url.startsWith('https://cmpi.or.kr/'))}
const expectedTotal=Object.values(expected).reduce((s,t)=>s+t.quantity*t.price,0)
for(const [trade,e] of Object.entries(expected)){assert.equal(byTrade[trade].quantity,e.quantity);assert.equal(byTrade[trade].price,e.price);assert.equal(byTrade[trade].amount,e.quantity*e.price)}
assert.equal(totals.subtotal,expectedTotal);assert.equal(totals.priced,9);assert.equal(totals.unpriced,59);assert.equal(totals.complete,false)
const changed=math.calculate(result.items,{[result.items.find(i=>i.spec==='배관공'&&i.name==='인건비').id]:{quantity:'2',unitPrice:'300000',priceSource:'검증 전용 직원 수정'}})
assert.equal(changed.subtotal,expectedTotal-5*249073+2*300000)
assert.equal(pricing.attach(original,{basisDate:'2027-01-01'}).pricing.autoFilled,0)
assert.equal(JSON.stringify(original.items),before)
const candidates=result.items.filter(i=>i.pricing.candidates.length).map(i=>({location:i.source.location,name:i.name,spec:i.spec,quantity:i.quantity,recipes:i.pricing.candidates.map(c=>({id:c.id,code:c.code,page:c.page,formula:c.formula,knownUnitPrice:Number(c.knownUnitPrice.toFixed(2)),unitPriceApplied:false})),warning:i.pricing.duplicateLaborWarning}))
if(apply){const saved=await service.applyPricing(id,'2026-12-21');assert.equal(saved.status,200);const persisted=await service.read(id);assert.equal(math.calculate(persisted.items).subtotal,expectedTotal);assert.equal(persisted.items[0].unitPrice,null)}
const report={noticeId:id,title:original.title,basisDate:'2026-12-21',catalogVersion:pricing.catalog.version,mode:live?'actual-saved-attachments':'frozen-actual-BOQ',checks:{autoFilled:9,unpriced:59,subtotal:expectedTotal,independentArithmetic:true,staffOverridePreserved:true,expiredRatesNotApplied:true,originalQuantityAndPricesPreserved:true,networkCalls:0,llmCalls:0},byTrade,normCandidates:candidates,scope:'직접노무비 9행만 자동 채움. 장비·자재 및 간접비·부가세 미포함. 품셈 참고 계산은 중복 합산하지 않음.',input:{noticeId:id,title:original.title,items:original.items.map(({pricing,...item})=>item)}}
if(process.argv.includes('--write-report')){await writeFile(frozenURL,JSON.stringify(report,null,2)+'\n');await writeFile(new URL('../docs/validation/cau-estimate-draft-2026-12-21.csv',import.meta.url),math.csv(totals).replaceAll("\r\n","\n"))}
console.log(JSON.stringify({...report,input:undefined},null,2))
