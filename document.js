// Source viewer: shows a stored attachment extraction and highlights the referenced PDF line/box, sheet cell or text paragraph.
const $=id=>document.getElementById(id),escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
let params=new URLSearchParams(location.search),target={}
const id=params.get('id')||'',file=params.get('file')||''
function readTarget(p){
 target={page:Number(p.get('page'))||null,block:p.has('block')?Number(p.get('block')):null,box:(p.get('box')||'').split(',').map(Number),sheet:p.get('sheet'),row:Number(p.get('row'))||null,cell:p.get('cell')}
 if(target.box.length!==4||target.box.some(v=>!Number.isFinite(v)||v<0||v>1))target.box=null
}
readTarget(params)
let doc=null,page=1,lineOn=null,sheet=null
const fileURL=extra=>'/estimate-file?'+new URLSearchParams({id,file,...extra})
// Cell references are "D5" (xls/xlsx) or "col:row" (csv).
function cellPos(ref){const s=String(ref||''),m=s.match(/^([A-Z]+)(\d+)$/);if(m)return {col:[...m[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0),row:Number(m[2])};const c=s.match(/^(\d+):(\d+)$/);return c?{col:Number(c[1]),row:Number(c[2])}:null}
const colName=n=>{let s='';while(n>0){s=String.fromCharCode(65+(n-1)%26)+s;n=Math.floor((n-1)/26)}return s}
function renderPdf(){
 const size=doc.pageSizes?.[page],lines=doc.blocks.map((b,i)=>({...b,i})).filter(b=>b.page===page)
 const block=lineOn!==null?doc.blocks[lineOn]:null
 const box=block?.page===page&&block.bbox&&size?[block.bbox[0]/size[0],block.bbox[1]/size[1],block.bbox[2]/size[0],block.bbox[3]/size[1]]:lineOn===null&&page===target.page&&target.box?target.box:null
 $('tools').innerHTML='<button id="prev"'+(page<=1?' disabled':'')+'>◀ 이전</button><label><select id="page-pick" aria-label="페이지">'+Array.from({length:doc.pageCount||1},(_,i)=>'<option'+(i+1===page?' selected':'')+'>'+(i+1)+'</option>').join('')+'</select> / '+(doc.pageCount||'?')+'쪽</label><button id="next"'+(page>=(doc.pageCount||1)?' disabled':'')+'>다음 ▶</button><button id="zoom">크게/작게</button>'
 const current=$('view').querySelector('.page'),zoomed=current?current.classList.contains('zoom'):Boolean(box)
 $('view').innerHTML='<div class="pdf"><div class="page'+(zoomed?' zoom':'')+'"><div><img id="img" alt="'+page+'쪽 이미지" src="'+escape(fileURL({page:String(page),preview:'1',size:'2400'}))+'">'+(box?'<span class="hl" id="hl" style="left:'+box[0]*100+'%;top:'+box[1]*100+'%;width:'+(box[2]-box[0])*100+'%;height:'+(box[3]-box[1])*100+'%"></span>':'')+'</div></div><div class="lines"><small>이 쪽에서 추출한 글 '+lines.length+'줄 · 누르면 위치 표시</small>'+(lines.length?lines.map(b=>'<button data-line="'+b.i+'"'+(b.i===lineOn?' class="on"':'')+'>'+escape(b.text)+'</button>').join(''):'<p>추출된 글이 없습니다. 스캔·도형 페이지는 위치를 강조할 수 없습니다.</p>')+'</div></div>'
 if(box&&!size&&lineOn!==null)$('status').textContent='페이지 크기를 몰라 위치를 표시하지 못했습니다.'
 $('img').onload=()=>{$('hl')?.scrollIntoView({block:'center',inline:'center'});$('view').querySelector('.lines .on')?.scrollIntoView({block:'center'})}
 $('img').onerror=()=>{$('status').textContent='페이지 이미지를 만들지 못했습니다. 저장 원본 PDF를 열어 확인하세요.'}
 $('prev').onclick=()=>go(page-1);$('next').onclick=()=>go(page+1);$('page-pick').onchange=e=>go(Number(e.target.value))
 $('zoom').onclick=()=>{$('view').querySelector('.page').classList.toggle('zoom');$('hl')?.scrollIntoView({block:'center',inline:'center'})}
}
function go(p){page=Math.min(Math.max(1,p),doc.pageCount||1);lineOn=null;renderPdf()}
function renderSheet(){
 const tables=doc.tables;if(!tables.length){$('view').innerHTML='<p>표로 읽은 시트가 없습니다.</p>';return}
 const table=tables.find(t=>t.sheet===sheet)||tables[0];sheet=table.sheet
 const want=target.sheet===sheet?{row:target.row,cell:cellPos(target.cell)}:{}
 const cols=Math.min(60,Math.max(1,...table.rows.flatMap(r=>r.cells.map(c=>cellPos(c.cell)?.col||0)))),rows=table.rows.slice(0,5000)
 $('tools').innerHTML=''
 $('view').innerHTML='<div class="sheets">'+tables.map((t,i)=>'<button data-sheet="'+i+'"'+(t.sheet===sheet?' class="on"':'')+'>'+escape(t.sheet)+'</button>').join('')+'</div><div class="grid"><table><thead><tr><th></th>'+Array.from({length:cols},(_,i)=>'<th>'+colName(i+1)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>{
  const byCol=new Map(r.cells.map(c=>[cellPos(c.cell)?.col,c.value]))
  return '<tr'+(r.row===want.row?' class="row-on" id="row-on"':'')+'><td class="rn">'+r.row+'</td>'+Array.from({length:cols},(_,i)=>{const on=want.cell&&want.cell.row===r.row&&want.cell.col===i+1,v=byCol.get(i+1);return '<td'+(on?' class="cell-on" id="cell-on"':'')+' title="'+escape(v)+'">'+escape(typeof v==='number'?v.toLocaleString('ko-KR',{maximumFractionDigits:6}):v)+'</td>'}).join('')+'</tr>'}).join('')+'</tbody></table></div>'+(table.rows.length>rows.length?'<p>앞 5,000행만 표시했습니다.</p>':'')+'<p><small>빈 셀과 서식·병합은 표시하지 않습니다. 수식 셀은 파일에 저장된 계산값입니다.</small></p>'
 ;($('cell-on')||$('row-on'))?.scrollIntoView({block:'center',inline:'nearest'})
}
function renderText(){
 $('tools').innerHTML=''
 $('view').innerHTML='<div class="blocks">'+(doc.blocks.length?doc.blocks.map((b,i)=>'<button data-block="'+i+'"'+(i===lineOn?' class="on" id="block-on"':'')+'><small>'+escape(b.location)+'</small>'+escape(b.text)+'</button>').join(''):'<p>추출된 글이 없습니다.</p>')+'</div><p><small>한글·워드 문서는 글만 추출해 보여줍니다. 쪽 배치·표 모양은 원본에서 확인하세요.</small></p>'
 $('block-on')?.scrollIntoView({block:'center'})
}
function render(){if(doc.format==='pdf')renderPdf();else if(doc.tables.length&&(doc.format!=='hwp'&&doc.format!=='docx'))renderSheet();else renderText()}
$('view').onclick=e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.dataset.line){lineOn=Number(b.dataset.line);renderPdf()}
 else if(b.dataset.sheet){sheet=doc.tables[Number(b.dataset.sheet)].sheet;renderSheet()}
 else if(b.dataset.block){lineOn=Number(b.dataset.block);renderText()}
}
// Moves the highlight to the current target. The estimate page calls BidDocument.show(...) to reuse this tab for the same file.
function show(){
 const block=Number.isInteger(target.block)&&doc.blocks[target.block]?target.block:null
 lineOn=block;page=doc.blocks[block]?.page||target.page||1;sheet=target.sheet
 const quote=params.get('q'),where=block!==null?doc.blocks[block].location:target.sheet?target.sheet+'!'+(target.cell||target.row+'행'):target.page?target.page+'쪽':''
 $('target').textContent=where||quote?'참조 위치: '+[where,quote&&'“'+quote.slice(0,200)+'”'].filter(Boolean).join(' · '):''
 if(target.block!==null&&block===null)$('status').textContent='참조한 문단을 이번 추출본에서 찾지 못했습니다. 첨부를 다시 읽었으면 위치가 바뀌었을 수 있습니다.'
 render()
}
window.BidDocument={id,file,show(next){params=new URLSearchParams(next);readTarget(params);history.replaceState(null,'','?'+params);$('status').textContent='';if(doc)show();window.focus()}}
async function load(){
 try{
  const r=await fetch('/estimate-document?'+new URLSearchParams({id,file}),{cache:'no-store'}),data=await r.json().catch(()=>({}))
  if(!r.ok)throw Error(r.status===401?'로그인이 필요합니다.':data.error||'첨부를 찾지 못했습니다.')
  doc=data;document.title=data.name+' · 첨부 원문';$('name').textContent=data.name
  show()
 }catch(error){$('status').textContent=error.message}
}
void load()
