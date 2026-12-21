'use strict'
const $=id=>document.getElementById(id),escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const id=new URLSearchParams(location.search).get('id')||''
let result=null,overrides={},signature='',limit=50,scanLimit=30,key=''
const money=v=>v===null?'미산정':Number(v).toLocaleString('ko-KR',{maximumFractionDigits:2})
const fileURL=(fileId,page,preview=false)=>'/estimate-file?'+new URLSearchParams({id,file:fileId,...(page?{page:String(page)}:{}),...(preview?{preview:'1'}:{})})+(page&&!preview?'#page='+page:'')
function source(r){return '<li><a target="_blank" rel="noopener" href="'+escape(fileURL(r.fileId,r.page))+'">'+escape(r.fileName)+' · '+escape(r.location)+'</a>'+(r.page?' · <a target="_blank" rel="noopener" href="'+escape(fileURL(r.fileId,r.page,true))+'">이 페이지 이미지</a>':'')+(r.status?.includes('AI 이미지')?'<small>AI가 읽은 표기 · 미검증</small>':'')+'<blockquote>'+escape(r.quote)+'</blockquote></li>'}
function visionMarkup(v){
 if(!v)return ''
 const box=v.bbox?'<span style="position:absolute;border:3px solid #d94c18;left:'+v.bbox[0]*100+'%;top:'+v.bbox[1]*100+'%;width:'+(v.bbox[2]-v.bbox[0])*100+'%;height:'+(v.bbox[3]-v.bbox[1])*100+'%;pointer-events:none"></span>':''
 return '<p><b>'+escape(v.status)+'</b><br>'+(v.quantity===null?'수량 미제안':'제안 수량 '+escape(v.quantity)+' '+escape(v.unit))+'</p><p>'+escape(v.summary)+'</p><details><summary>도면 이미지 근거 · '+escape(v.location)+'</summary><ul>'+source(v)+'</ul><div style="position:relative;width:550px;max-width:100%"><img loading="lazy" alt="'+escape(v.fileName)+' '+v.page+'쪽" style="width:100%;display:block" src="'+escape(fileURL(v.fileId,v.page,true))+'">'+box+'</div></details>'
}
function pricingMarkup(r){
 const p=r.pricing;if(!p)return ''
 const auto=p.source?'<p><b>'+escape(p.status)+' · '+escape(p.coverage)+'</b><br>'+escape(p.year)+'년 · 기준일 '+escape(p.basisDate)+'<br>'+escape(p.formula)+'<br><a target="_blank" rel="noopener" href="'+escape(p.source.url)+'">'+escape(p.source.publisher)+' 원문</a><br><small>'+escape(p.note)+'</small></p>':'<small>'+escape(p.note)+'</small>'
 const o=overrides[r.id]||{},recipes=p.candidates||[]
 if(!recipes.length)return auto
 const selected=recipes.find(c=>c.id===o.normRecipe)||recipes[0],calc=BidEstimate.normCost(selected,o.normInputs||{})
 return auto+(r.normBasis?'<details><summary>직원이 적용한 계산 근거</summary><p>'+escape(r.normBasis)+'</p></details>':'')+'<details><summary>품셈 후보·단가 계산</summary><select data-norm-recipe aria-label="품셈 선택">'+recipes.map(c=>'<option value="'+c.id+'"'+(c.id===selected.id?' selected':'')+'>'+escape(c.name)+'</option>').join('')+'</select><p>'+escape(selected.code)+' · '+selected.source.year+'년 · <a target="_blank" rel="noopener" href="'+escape(selected.source.url+'#page='+selected.page)+'">PDF '+selected.page+'쪽 (인쇄 '+selected.printedPage+'쪽)</a></p><p>'+escape(selected.conditions)+'</p><p><b>'+escape(p.duplicateLaborWarning||'동일 작업이 다른 행에 포함되지 않았는지 확인하세요.')+'</b></p>'+selected.materials.map(m=>{const v=o.normInputs?.[m.name]||{};return '<p>'+escape(m.name)+' '+m.quantity+' '+escape(m.unit)+' / '+escape(selected.unit)+'<br><input type="number" min="0" step="any" data-norm-material="'+escape(m.name)+'" data-norm-field="price" placeholder="재료 단가" aria-label="'+escape(m.name)+' 재료 단가" value="'+escape(v.price??'')+'"><input type="text" maxlength="300" data-norm-material="'+escape(m.name)+'" data-norm-field="source" placeholder="견적 출처·번호" aria-label="'+escape(m.name)+' 견적 출처" value="'+escape(v.source||'')+'"><input type="number" min="1900" max="2200" data-norm-material="'+escape(m.name)+'" data-norm-field="year" placeholder="기준연도" aria-label="'+escape(m.name)+' 기준연도" value="'+escape(v.year||'')+'"></p>'}).join('')+'<p data-norm-result>'+escape(calc.formula)+'<br>산정 가능 부분 '+money(calc.knownUnitPrice)+'원 / '+escape(selected.unit)+(calc.complete?' · 재료·직접노무·공구손료 입력 완료':' · 재료 가격·출처·연도 미입력, 항목 전체 단가 미완성')+'</p><p>별도: '+escape(selected.exclusions.join(', '))+'</p><label><input type="checkbox" data-norm-confirm> 규격·시공 조건과 견적 모델 일치, 본체·커버·인건비·공구손료가 다른 행에 중복되지 않음 확인</label><br><button data-norm-apply="'+escape(selected.id)+'" type="button">계산한 단가를 직원 확인값으로 적용</button><p>참고 계산은 소계에 합산하지 않습니다. 적용 버튼을 눌러야 해당 행 단가가 바뀝니다.</p></details>'
}
function renderPricing(){
 const p=result.pricing;if(!p)return
 $('pricing-date').value=p.basisDate;$('pricing-apply').disabled=Boolean(result.running)||!result.items?.length
 $('pricing-status').textContent=p.autoFilled+'항목 공개 노임 연결 · '+p.normCandidates+'항목 품셈 후보 · '+p.scope
 $('pricing-sources').innerHTML='<p>카탈로그 '+escape(p.version)+' · 원문 확인 '+escape(p.checkedAt)+'</p>'+p.sources.map(s=>'<p><a target="_blank" rel="noopener" href="'+escape(s.url)+'">'+escape(s.title)+'</a> · '+s.year+'년 · '+escape(s.publisher)+'<br>자동 적용 범위 '+escape(s.validFrom)+' ~ '+escape(s.validTo)+(s.sha256?'<br><small>원문 SHA-256 '+escape(s.sha256)+'</small>':'')+'</p>').join('')
}
function totals(){const t=BidEstimate.calculate(result?.items||[],overrides);$('summary').textContent='산정 소계 '+money(t.subtotal)+'원 · 단가 적용 '+t.priced+'건 / 미산정 '+t.unpriced+'건'+(!t.complete?' · 미산정 항목이 있어 총액으로 사용할 수 없습니다.':' · 간접비 등 별도 비용 미포함');$('scope').textContent=t.scope;return t}
function render(){
 if(!result)return
 $('title').textContent=(result.title||id)+' · '+id
 const drawings=(result.files||[]).filter(f=>f.role==='drawing'&&f.format==='pdf'),selectedDrawing=$('drawing').value
 $('drawing').innerHTML=drawings.map(f=>'<option value="'+f.id+'">'+escape(f.name)+(f.pageCount?' ('+f.pageCount+'쪽)':'')+'</option>').join('')
 if(drawings.some(f=>f.id===selectedDrawing))$('drawing').value=selectedDrawing
 const pageCount=drawings.find(f=>f.id===$('drawing').value)?.pageCount||1000;$('page').max=pageCount;if(Number($('page').value)>pageCount)$('page').value=Math.min(3,pageCount)
 $('vision').disabled=Boolean(result.running)||!drawings.length||!result.items?.length
 $('files').innerHTML=(result.files||[]).map(f=>'<p><b>'+escape(f.name)+'</b> · '+escape(f.status||'읽기 전')+(f.format?' · '+escape(f.format):'')+(f.id?' · <a target="_blank" rel="noopener" href="'+escape(fileURL(f.id))+'">저장 원본</a>':'')+(f.error?' · '+escape(f.error):'')+(f.downloadedAt?' · 원본 저장 '+escape(new Date(f.downloadedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})):'')+(f.sheets?.length?' · 시트: '+escape(f.sheets.join(', ')):'')+'</p>'+((f.warnings||[]).map(w=>'<small>'+escape(w)+'</small>').join('<br>'))).join('')||'저장된 첨부 없음'
 $('warnings').innerHTML=(result.warnings||[]).map(w=>'<li>'+escape(w)+'</li>').join('')
 renderScan();renderPricing()
 const t=totals(),q=$('query').value.trim().toLowerCase(),filter=$('filter').value
 const rows=t.rows.filter(r=>(r.name+' '+r.spec).toLowerCase().includes(q)&&(!filter||filter==='unpriced'&&r.amount===null||filter==='difference'&&r.comparison.status==='명시 수량 차이'||filter==='unchecked'&&!r.comparison.status.startsWith('명시 수량')))
 $('count').textContent=rows.length+'항목 · AI 대조 '+(result.comparisonReviewed||0)+'항목';$('more').hidden=rows.length<=limit
 $('items').innerHTML=rows.slice(0,limit).map(r=>'<tr data-id="'+r.id+'"><td><b>'+escape(r.name)+'</b><br>'+escape(r.spec)+'<br><small>내역 원수량 '+escape(r.quantity??'미제공')+' '+escape(r.unit)+'</small><details><summary>수량 출처: '+escape(r.source.location)+'</summary><ul class="sources">'+source({...r.source,location:r.source.location})+'</ul>'+r.notes.map(n=>'<p>'+escape(n)+'</p>').join('')+'</details></td><td><input type="number" min="0" step="any" data-field="quantity" aria-label="'+escape(r.name)+' 수량" value="'+escape(r.effectiveQuantity??'')+'"> '+escape(r.unit)+'<br><small id="edited-'+r.id+'">'+(r.quantityEdited?'직원 수정 · 원수량 보존':'내역서 수량')+'</small></td><td><input type="number" min="0" step="any" data-field="unitPrice" aria-label="'+escape(r.name)+' 단가" placeholder="미입력" value="'+escape(r.effectiveUnitPrice??'')+'">'+(r.unitPriceEdited?'<small>직원 수정값 적용</small>':'')+pricingMarkup(r)+'</td><td><input type="text" maxlength="500" data-field="priceSource" aria-label="'+escape(r.name)+' 단가 출처" placeholder="거래처 견적·단가표 등" value="'+escape(r.priceSource)+'"><br><input type="text" maxlength="500" data-field="quantityReason" aria-label="'+escape(r.name)+' 수량 수정 사유" placeholder="수량 수정 시 근거" value="'+escape(r.quantityReason)+'"><br><button type="button" data-reset="'+r.id+'">수정 취소·원문/공개 단가로</button></td><td id="amount-'+r.id+'">'+money(r.amount)+'</td><td><span class="tag">'+escape(r.comparison.status)+'</span><p>'+escape(r.comparison.note)+'</p>'+(r.comparison.model?'<small>AI: '+escape(r.comparison.model)+'</small>':'')+visionMarkup(r.comparison.visionSuggestion)+(r.comparison.references.length?'<details><summary>원문 근거 '+r.comparison.references.length+'건</summary><ul class="sources">'+r.comparison.references.map(source).join('')+'</ul></details>':'')+'</td></tr>').join('')||'<tr><td colspan="6">표시할 내역 항목이 없습니다.</td></tr>'
 $('compare').disabled=Boolean(result.running)||!result.items?.some(i=>!i.comparison.ai&&i.comparison.references.length)
 $('export').disabled=!result.items?.length
}
function persist(){try{localStorage.setItem(key,JSON.stringify(overrides))}catch{$('feedback').textContent='브라우저 저장에 실패했습니다. 작성한 값은 CSV로 내보내세요.'}}
$('items').oninput=e=>{
 if(e.target.dataset.normField){
  const row=e.target.closest('[data-id]'),itemId=row.dataset.id,m=e.target.dataset.normMaterial,f=e.target.dataset.normField,o=overrides[itemId]||{}
  overrides[itemId]={...o,normInputs:{...o.normInputs,[m]:{...o.normInputs?.[m],[f]:e.target.value}}};persist()
  const item=result.items.find(i=>i.id===itemId),recipe=item.pricing.candidates.find(c=>c.id===row.querySelector('[data-norm-recipe]').value),c=BidEstimate.normCost(recipe,overrides[itemId].normInputs)
  row.querySelector('[data-norm-result]').textContent=c.formula+' · '+(c.complete?'적용 가능 단가 '+money(c.unitPrice)+'원':'미완성 · 산정 가능 부분 '+money(c.knownUnitPrice)+'원');row.querySelector('[data-norm-confirm]').checked=false;return
 }
 const field=e.target.dataset.field,row=e.target.closest('[data-id]');if(!field||!row)return
 const itemId=row.dataset.id;overrides[itemId]={...overrides[itemId],[field]:e.target.value,updatedAt:new Date().toISOString()};if(field==='unitPrice')delete overrides[itemId].normBasis;persist();const t=totals(),r=t.rows.find(r=>r.id===itemId);if(r)$('amount-'+itemId).textContent=money(r.amount);if(field==='quantity')$('edited-'+itemId).textContent='직원 수정 · 원수량 보존'
}
$('items').onchange=e=>{if(e.target.hasAttribute('data-norm-recipe')){const itemId=e.target.closest('[data-id]').dataset.id;overrides[itemId]={...overrides[itemId],normRecipe:e.target.value};persist();render()}}
$('items').onclick=e=>{
 if(e.target.dataset.normApply){
  const row=e.target.closest('[data-id]'),itemId=row.dataset.id,recipe=result.items.find(i=>i.id===itemId).pricing.candidates.find(c=>c.id===e.target.dataset.normApply),c=BidEstimate.normCost(recipe,overrides[itemId]?.normInputs)
  if(!c.complete||!row.querySelector('[data-norm-confirm]').checked){$('feedback').textContent='재료 단가·견적 출처·연도를 입력하고 시공 조건과 중복 여부를 확인하세요.';return}
  const basis=recipe.code+' · '+recipe.source.year+'년 · '+recipe.source.url+'#page='+recipe.page+' · '+c.formula+' · 노임 '+result.pricing.basisDate+' · '+recipe.conditions+' · 별도 '+recipe.exclusions.join(', ')
  overrides[itemId]={...overrides[itemId],unitPrice:String(c.unitPrice),priceSource:'직원 조건 확인 · '+recipe.code+' · '+recipe.source.year+'년',normBasis:basis,updatedAt:new Date().toISOString()};persist();$('feedback').textContent='품셈 계산 단가를 직원 확인값으로 저장했습니다.';render();return
 }
 if(e.target.dataset.reset){delete overrides[e.target.dataset.reset];persist();render()}}
async function load(){
 try{
 const r=await fetch('/estimate?'+new URLSearchParams({id}),{cache:'no-store'}),data=await r.json();if(!r.ok)throw Error(data.error||'수량표 조회 실패')
 $('status').textContent=(data.running?'진행 중 · ':'')+(data.phase||'저장된 수량표가 없습니다. 첨부를 읽으면 시작합니다.')+(data.status==='interrupted'?' · 이전 작업 중단됨. 저장 자료로 다시 시작할 수 있습니다.':'');$('read').disabled=Boolean(data.running);$('compare').disabled=Boolean(data.running)||!data.items?.some(i=>!i.comparison.ai&&i.comparison.references.length);$('vision').disabled=Boolean(data.running)||!data.items?.length||!data.files?.some(f=>f.role==='drawing'&&f.format==='pdf')
 if(data.error)$('feedback').textContent=data.error;else if(result?.error)$('feedback').textContent=''
 const next=JSON.stringify([data.fingerprint,data.status,data.comparisonReviewed,data.visionReviewed,data.drawingScan?.status,data.drawingScan?.completedPages,data.drawingScan?.failedPages,data.updatedAt,data.pricing?.version,data.pricing?.basisDate,data.files?.map(f=>f.status),data.items?.length,data.error])
 if(next!==signature&&!document.activeElement?.matches('[data-field], [data-norm-field], [data-norm-recipe], #pricing-date')){
  result=data;signature=next;const nextKey='bpEstimateDraft:'+id+':'+(data.fingerprint||'idle')
  if(key!==nextKey){key=nextKey;try{overrides=JSON.parse(localStorage.getItem(key)||'{}');if(!overrides||typeof overrides!=='object'||Array.isArray(overrides))overrides={}}catch{overrides={}}}
  render()
 }
 }catch(error){$('feedback').textContent=error.message}
}
async function run(url,payload){try{$('feedback').textContent='';const r=await fetch(url+'?'+new URLSearchParams({id}),{method:'POST',...(payload?{headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})}),data=await r.json();if(!r.ok)throw Error(data.error||'실행 실패');if(data.message)$('feedback').textContent=data.message;await load()}catch(error){$('feedback').textContent=error.message}}
$('pricing-apply').onclick=()=>run('/estimate-pricing',{basisDate:$('pricing-date').value})
$('scan').onclick=()=>run('/estimate-scan',{action:'start'})
$('pause-scan').onclick=()=>run('/estimate-scan',{action:'pause'})
$('retry-scan').onclick=()=>run('/estimate-scan',{action:'retry-failed'})
$('scan-filter').onchange=()=>{scanLimit=30;renderScan()}
$('scan-more').onclick=()=>{scanLimit+=30;renderScan()}
$('vision').onclick=()=>run('/estimate-vision',{file:$('drawing').value,page:Number($('page').value)})
$('drawing').onchange=()=>{$('page').value=1}
$('read').onclick=()=>run('/estimate');$('compare').onclick=()=>run('/estimate-compare');$('refresh').onclick=load
$('query').oninput=$('filter').onchange=()=>{limit=50;render()};$('more').onclick=()=>{limit+=50;render()}
$('export').onclick=()=>{const blob=new Blob([BidEstimate.csv(totals())],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='견적초안-'+id+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
if(!id)$('feedback').textContent='공고번호가 없습니다.';else{void load();setInterval(load,3000)}

function drawingReference(r){
 const box=r.bbox?'<span style="position:absolute;border:3px solid #d94c18;left:'+r.bbox[0]*100+'%;top:'+r.bbox[1]*100+'%;width:'+(r.bbox[2]-r.bbox[0])*100+'%;height:'+(r.bbox[3]-r.bbox[1])*100+'%;pointer-events:none"></span>':''
 const basis={explicit:'명시 수량',counted:'기호 계수',unreadable:'수량 판독 불가',length_requires_scale:'축척 측정 필요'}[r.basis]||r.basis
 return '<details><summary>'+escape(r.fileName)+' · '+r.page+'쪽 · '+escape(String(r.location||'').replace(/^\d+쪽\s*·\s*/,''))+' · '+escape(basis)+'</summary><ul>'+source(r)+'</ul><p>수량 '+escape(r.quantity??'미확인')+' '+escape(r.unit)+' · 기기번호 '+escape((r.tags||[]).join(', ')||'없음')+' · '+(r.verification?.modelVerified?'PDF 모델명 대조 · 수량 열 '+escape({number:'숫자',dash:'대시(설치 수량 미표시)',blank:'빈칸',unreadable:'미확인'}[r.verification.sourceQuantityMark]||'미확인')+(r.verification.capacityVerified?' · 냉난방 용량 열 대조':' · 용량 미확인'):r.textCorroborated?'인용 표기를 PDF 텍스트에서도 발견 (범위 검증 아님)':'이미지 판독만 사용 · 인용 표기 미검증')+'</p><div style="position:relative;width:750px;max-width:100%"><img loading="lazy" style="display:block;width:100%" src="'+escape(fileURL(r.fileId,r.page,true))+'" alt="도면 '+r.page+'쪽 근거 위치">'+box+'</div><small>'+escape(r.bboxSource||'모델 제안 위치')+' · 직원 확인 필요</small><p>'+escape(r.verification?.method||'이미지 판독')+(r.quantityExcluded?' · '+escape(r.duplicateOf?.reason)+' · '+escape(r.duplicateOf?.page)+'쪽 정상 판독 수량 사용':'')+(r.verification?.conflicts?.length?' · 재판독 불일치: '+escape(r.verification.conflicts.join(', ')):'')+'</p></details>'
}
function renderScan(){
 const scan=result?.drawingScan,busy=Boolean(result?.running)
 $('scan').disabled=busy||!result?.items?.length||!result.files?.some(f=>f.role==='drawing'&&f.format==='pdf');$('pause-scan').disabled=!(busy&&scan?.status==='running');$('retry-scan').disabled=busy||!(scan?.failedPages||scan?.pages?.some(p=>p.result?.incomplete));$('export-scan').disabled=!scan
 $('scan').textContent=scan?'저장 페이지 유지하고 이어서 추출':'전체 도면 추출·대조'
 if(!scan)return
 const statuses={running:'진행 중',paused:'일시중지',partial:'일부 처리 · 미처리 범위 있음',complete:'계획된 전체 페이지 처리 완료 · 직원 검증 전'}
 const usage=scan.usage;$('scan-usage').innerHTML=usage?'<p>기록된 모델 호출 '+usage.requests+'회 · 입력 '+usage.promptTokens.toLocaleString()+' + 출력 '+usage.completionTokens.toLocaleString()+' = '+usage.totalTokens.toLocaleString()+'토큰 · 사용량 미확인 '+usage.unknownUsageRequests+'회</p><p>모델 서버가 반환한 usage 기준입니다. 이미지 연산·GPU 비용과 다를 수 있습니다. 마지막 실행의 새 호출 '+(scan.lastRunUsage?.requests??'미기록')+'회.</p>'+(usage.calls||[]).map(c=>'<p>'+escape(c.page)+'쪽 · '+escape({before:'변경전',after:'변경후',page:'페이지'}[c.regionId]||'페이지')+' · '+escape({'ghp-rows':'GHP 행 판독','table-rows':'표 행 판독','table-layout':'표 분류','page-layout':'페이지 분류'}[c.stage]||'모델 요청')+' · 입력 '+escape(c.usage?.prompt_tokens??'미확인')+' / 출력 '+escape(c.usage?.completion_tokens??'미확인')+' · '+escape(c.status)+'</p>').join(''):'이전 분석에는 LLM 토큰 기록이 없습니다.'
 $('scan-status').textContent=(statuses[scan.status]||scan.status)+' · 전체 '+scan.totalPages+'쪽 중 성공 '+scan.completedPages+' / 실패 '+scan.failedPages+' / 제한적 판독 '+scan.limitedPages+' · 표 판독 미완료 '+(scan.pages||[]).filter(p=>p.result?.incomplete).length+'쪽 · 모델 '+scan.model+(scan.limitReached?' · 페이지 상한으로 일부 제외':'')+(scan.fileErrors?.length?' · 페이지 수 확인 실패 파일 '+scan.fileErrors.length+'개':'')
 const findings=(scan.findings||[]).filter(f=>!$('scan-filter').value||$('scan-filter').value==='spec'&&f.specStatus==='규격 차이·미확인'||$('scan-filter').value==='model'&&f.specStatus?.startsWith('동일 모델 내역 없음')||f.status===$('scan-filter').value)
 $('scan-findings').innerHTML=findings.slice(0,scanLimit).map(f=>'<article style="border-top:1px solid #dce4ed;padding:12px 0"><span class="tag">'+escape(f.status)+'</span> '+(f.specStatus?'<span class="tag">'+escape(f.specStatus)+'</span> ':'')+'<b>'+escape(f.name)+'</b> '+escape(f.spec)+'<p>도면 수량 제안 '+escape(f.drawingQuantity??'미확인')+' '+escape(f.unit)+' · 내역 수량 '+escape(f.billQuantity??'연결·수량 미확인')+(f.delta!==null?' · 차이 '+escape(f.delta):'')+' · '+escape({install:'신설',remove:'철거',unknown:'범위 미확인'}[f.scope]||f.scope)+'</p><p>'+escape(f.note)+' · 도면과 내역의 대상 구역·집계 범위도 확인하세요.</p>'+(f.billSources||[]).map(b=>'<details><summary>내역 연결: '+escape(b.name)+' '+escape(b.spec)+' · '+escape(b.quantity)+' '+escape(b.unit)+'</summary><ul>'+source(b.source)+'</ul></details>').join('')+(f.candidateSources?.length?'<details><summary>다른 모델의 내역 참고 · 자동 연결 아님</summary>'+f.candidateSources.map(b=>'<p>'+escape(b.name)+' · '+escape(b.spec)+' · '+escape(b.quantity)+' '+escape(b.unit)+'</p><ul>'+source(b.source)+'</ul>').join('')+'</details>':'')+f.references.map(drawingReference).join('')+'</article>').join('')||'<p>현재 필터에서 비교 후보가 없습니다. 페이지별 읽기 범위와 제외 사유도 확인하세요.</p>'
 $('scan-more').hidden=findings.length<=scanLimit
 $('scan-pages').innerHTML=(scan.fileErrors||[]).map(f=>'<p>'+escape(f.fileName)+' · '+escape(f.error)+'</p>').join('')+(scan.pages||[]).map(p=>'<details><summary>'+escape(p.fileName)+' '+p.page+'쪽 · '+escape({complete:'처리 완료',failed:'실패',pending:'대기'}[p.status]||p.status)+(p.result?' · '+escape(p.result.coverage)+' · '+p.result.observations.length+'표기':'')+'</summary><p>'+escape(p.error||'')+'</p>'+(p.result?'<p>도면 종류 '+escape(p.result.sheet.kind)+' · 공종 '+escape(p.result.sheet.discipline)+' · 판본 '+escape(p.result.sheet.revision)+' · 구역 '+escape(p.result.sheet.area)+'</p>'+(p.result.regionReports||[]).map(r=>'<p>구역 '+escape({before:'변경전',after:'변경후',unknown:'판본 미확인',existing:'기존',proposed:'신설'}[r.revision]||r.revision)+' · '+escape({excluded:'신설 비교 제외',review:'분석 대상'}[r.status]||r.status)+'</p>').join('')+p.result.warnings.map(w=>'<p>'+escape(w)+'</p>').join('')+(p.result.tableReports||[]).map(t=>'<p>표 '+escape(t.id)+' · '+escape({ghp_indoor:'GHP 실내기',ghp_outdoor:'GHP 실외기',fan:'팬 일람표',hood:'후드 일람표',ghp:'GHP 일람표',other:'기타 표'}[t.family||t.type]||'미판독')+' · '+escape({complete:'처리 완료',partial:'일부 미확인',failed:'판독 실패'}[t.status]||t.status)+' · '+escape(t.rows??0)+'행'+(t.totals?' · 원문 합계 '+escape(t.totals.printed??'미표시')+' / 판독 합계 '+escape(t.totals.readSum)+' · '+(t.totals.matches?'일치':'확인 필요'):'')+'</p>').join(''):'')+'</details>').join('')
 $('scan-excluded').innerHTML='<p>비교 제외 '+(scan.excluded||[]).length+'표기</p>'+(scan.excluded||[]).map(r=>'<details><summary>'+escape(r.name)+' · '+escape(r.reason)+'</summary>'+drawingReference(r)+'</details>').join('')+'<p>도면 근거를 연결하지 못한 내역 '+(scan.unmatchedBill||[]).length+'개. 추출 누락·별도 시방·다른 명칭일 수 있으며 과다계상을 뜻하지 않습니다.</p>'+(scan.unmatchedBill||[]).map(r=>'<details><summary>'+escape(r.name)+' '+escape(r.spec)+'</summary><ul>'+source(r.source)+'</ul></details>').join('')
}
$('export-scan').onclick=()=>{
 const scan=result.drawingScan,cell=v=>'"'+String(v??'').replace(/^[=+@-]/,"'"+'$&').replace(/"/g,'""')+'"'
 const rows=[['판정','품명','규격','단위','도면수량제안','내역수량','차이','집계유의','연결 내역 출처','파일','페이지','위치','bbox','방법','인용','모델','전체처리상태','규격확인','연결근거','기기번호','영역근거','재판독','합산제외사유','장비모델','변경판본','원문수량표기','용량원문대조'],...(scan.findings||[]).flatMap(f=>f.references.map(r=>[f.status,f.name,f.spec,f.unit,f.drawingQuantity,f.billQuantity,f.delta,f.note,f.billSources.map(b=>b.source.fileName+' · '+b.source.location).join(' | '),r.fileName,r.page,r.location,JSON.stringify(r.bbox),r.basis,r.quote,r.model,scan.status,f.specStatus,(f.identityMatch?.reasons||[]).join(' | '),(r.tags||[]).join(' | '),r.bboxSource,r.verification?.method,r.duplicateOf?.reason,r.attributes?.model,r.region?.revision,r.quantityMark,r.verification?.capacityVerified]))]
 const blob=new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='도면대조-'+id+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
