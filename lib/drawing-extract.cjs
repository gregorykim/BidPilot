const parser=require('./document-parser.cjs'),tables=require('./drawing-tables.cjs'),{assessCoverage}=require('./drawing-coverage.cjs')
const VERSION='drawing-extract-v3'
async function extract(file,page,{previous,env=process.env,signal,...options}={}){
 const geometry=await parser.regions(file,page),opts={...options,env,signal}
 let sheet=previous?.sha256===file.sha256?previous.sheet:null,context=[]
 if(!sheet){
  const image=await parser.preview(file,page,{size:1600})
  const r=(await tables.ask([VERSION,file.sha256,page,'sheet'],'페이지의 종류·공종·변경 판본만 판별한다. 모든 기호를 나열하거나 세지 마라. JSON {"sheet":{"kind":"cover|legend|plan|schedule|detail|schematic|mixed|unknown","discipline":"mechanical|fire|electrical|mixed|unknown","number":"도면번호","revision":"before|after|existing|proposed|unknown","area":"구역"}}.',[{path:image,label:'도면 페이지'}],{fileName:file.name,page},opts)).value
  sheet=r.sheet
 }
 if(!sheet||!['cover','legend','plan','schedule','detail','schematic','mixed','unknown'].includes(sheet.kind)||!['mechanical','fire','electrical','mixed','unknown'].includes(sheet.discipline)||!['before','after','existing','proposed','unknown'].includes(sheet.revision))throw Error('도면 페이지 분류 오류')
 const sectionsApi=require('./drawing-sections.cjs'),ghp=require('./drawing-ghp.cjs');let layout={lines:[]},textFailure=false
 try{layout=await parser.layout(file,page,{geometry})}catch{textFailure=true}
 const partition=sectionsApi.splitSections(geometry,layout,sheet),regionReports=partition.regions.map(r=>({...r,status:['before','existing'].includes(r.revision)?'excluded':'review'}))
 const observations=[],warnings=[],tableReports=[]
 const excluded=['cover','legend','detail'].includes(sheet.kind)||partition.regions.every(r=>['before','existing'].includes(r.revision))
 if(!excluded){
  const ghpSections=partition.sections.filter(t=>!['before','existing'].includes(t.revision)),handled=new Set(ghpSections.map(t=>t.sourceTableId))
  for(const section of ghpSections.slice(0,8)){
   signal?.throwIfAborted()
   try{const r=await ghp.readSection(file,page,section,geometry,sheet,layout,opts);observations.push(...r.observations);tableReports.push({id:section.id,bbox:section.bbox,type:'ghp',family:r.family,regionId:section.regionId,revision:section.revision,rows:r.observations.length,status:r.incomplete?'partial':'complete',totals:r.totals,failures:r.failures})}
   catch(error){if(signal?.aborted)throw error;warnings.push('GHP 표 '+section.id+' 판독 미완료');tableReports.push({id:section.id,bbox:section.bbox,type:'ghp',status:'failed'})}
  }
  const plain=[]
  for(const table of geometry.tables.filter(t=>!handled.has(t.id)))for(const region of partition.regions){
   if(['before','existing'].includes(region.revision))continue
   const rows=table.rows.filter(row=>sectionsApi.inside(row,region.bbox));if(!rows.length)continue
   plain.push({...table,id:partition.regions.length===1?table.id:table.id+'-'+region.id,rows,bbox:[table.bbox[0],rows[0][1],table.bbox[2],rows.at(-1)[3]],regionId:region.id,revision:region.revision})
  }
  for(const table of plain.slice(0,Math.max(0,8-ghpSections.length))){
   signal?.throwIfAborted()
   try{const r=await tables.readTable(file,page,table,geometry,{...sheet,revision:table.revision},opts);observations.push(...r.observations);tableReports.push({id:table.id,bbox:table.bbox,type:r.type,regionId:table.regionId,revision:table.revision,rows:r.observations.length,status:'complete'})}
   catch(error){if(signal?.aborted)throw error;warnings.push('표 '+table.id+' 확대 판독 미완료 · 저장된 다른 표와 원본은 유지');tableReports.push({id:table.id,bbox:table.bbox,status:'failed'})}
  }
  if(geometry.tables.length>8)warnings.push('표 영역 8개 상한 · 나머지 표 미판독')
  // Old broad image counts never enter the new quantity matcher. Retain non-equipment context as unquantified references only.
  for(const o of previous?.observations||[]){
   if(o.table||o.attributes||/GHP|실내기|실외기|팬|fan|후드|공사위치|공사 위치|평면도 참조|하제높이|풍량 합계|급기 OA/i.test(o.name))continue
   context.push({...o,quantity:null,basis:'unreadable',verification:{method:'기존 페이지의 참고 표기 · 확대 수량 미확인',quantityAgreed:false},status:'도면 참고 표기 · 수량·범위 미확인'})
  }
  if(!previous&&['plan','schematic','mixed'].includes(sheet.kind))warnings.push('표 밖 기호·길이·면적은 수량 미산출 · 상세 원문 확인 필요')
 }
 if(!excluded&&sheet.kind!=='schedule')warnings.push('확대 수량 판독은 발견한 일람표 범위 · 평면 형상 수량·축척 산출은 미확인')
 if(textFailure)warnings.push('PDF 텍스트 구역 근거 없음 · 이미지 판독 범위만 사용')
 if(observations.some(o=>!o.verification.agreed))warnings.push('일부 속성은 독립 재판독 불일치 · 해당 값은 미확인으로 보류')
 const value={version:VERSION,fileId:file.id,fileName:file.name,sha256:file.sha256,page,sheet,observations:[...observations,...context],coverage:excluded||sheet.kind==='schedule'&&!warnings.length?'clear':'limited',warnings,regionReports,tableReports,coordinateEvidence:{pdfTextAvailable:layout.lines.length>0,rotationAdjusted:layout.originalDimensions?.[0]!==layout.width},incomplete:tableReports.some(t=>['failed','partial'].includes(t.status))||geometry.tables.length>8,metadataReused:Boolean(previous?.sha256===file.sha256),model:env.LLM_MODEL,createdAt:new Date().toISOString()}
 return {value:assessCoverage(value),hit:false}
}
module.exports={extract,VERSION}
