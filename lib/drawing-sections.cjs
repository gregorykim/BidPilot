const compact=s=>String(s||'').normalize('NFKC').replace(/\s/g,'')
const center=b=>[(b[0]+b[2])/2,(b[1]+b[3])/2]
const inside=(box,region)=>{const c=center(box);return c[0]>=region[0]&&c[0]<=region[2]&&c[1]>=region[1]&&c[1]<=region[3]}
function revisionRegions(lines,sheet={}){
 const anchors=lines.filter(l=>/^[\[<(]?변경(?:전|후)[\])>]?$/.test(compact(l.text))).map(l=>({...l,revision:compact(l.text).includes('변경후')?'after':'before'}))
 const before=anchors.find(a=>a.revision==='before'),after=anchors.find(a=>a.revision==='after')
 if(before&&after){
  const a=center(before.bbox),b=center(after.bbox)
  if(Math.abs(a[0]-b[0])<.15&&Math.abs(b[1]-a[1])>.15){const split=Math.max(0,(a[1]<b[1]?after:before).bbox[1]-.006);return [{id:'before',revision:'before',bbox:a[1]<b[1]?[0,0,1,split]:[0,split,1,1],anchor:before},{id:'after',revision:'after',bbox:a[1]<b[1]?[0,split,1,1]:[0,0,1,split],anchor:after}]}
  if(Math.abs(a[1]-b[1])<.2&&Math.abs(a[0]-b[0])>.2){const split=(a[0]+b[0])/2;return [{id:'before',revision:'before',bbox:a[0]<b[0]?[0,0,split,1]:[split,0,1,1],anchor:before},{id:'after',revision:'after',bbox:a[0]<b[0]?[split,0,1,1]:[0,0,split,1],anchor:after}]}
  return [{id:'uncertain',revision:'unknown',bbox:[0,0,1,1],warning:'변경 전·후 표지는 있으나 구역 경계를 확정하지 못함'}]
 }
 return [{id:'page',revision:anchors.length===1?anchors[0].revision:sheet.revision||'unknown',bbox:[0,0,1,1],anchor:anchors[0]}]
}
function splitSections(geometry,layout,sheet){
 const lines=layout?.lines||[],regions=revisionRegions(lines,sheet),sections=[]
 for(const region of regions){
  const captions=lines.filter(l=>inside(l.bbox,region.bbox)&&/가스히트펌프|GHP/i.test(compact(l.text))&&/실외기|실내기/.test(l.text)).sort((a,b)=>a.bbox[1]-b.bbox[1])
  if(!captions.length)continue
  for(let i=0;i<captions.length;i++){
   const caption=captions[i]
   const family=/실외기/.test(caption.text)?'ghp_outdoor':'ghp_indoor'
   for(const table of geometry.tables){
    const captionX=center(caption.bbox)[0];if(captionX<table.bbox[0]-.03||captionX>table.bbox[2]+.03)continue
    const next=captions.slice(i+1).find(c=>c.bbox[1]>caption.bbox[1]+.01&&center(c.bbox)[0]>=table.bbox[0]-.03&&center(c.bbox)[0]<=table.bbox[2]+.03),end=next?next.bbox[1]-.002:region.bbox[3]
    const rows=table.rows.filter(row=>inside(row,region.bbox)&&center(row)[1]>=caption.bbox[1]-.003&&center(row)[1]<end)
    if(!rows.length)continue
    const bbox=[table.bbox[0],rows[0][1],table.bbox[2],rows.at(-1)[3]]
    sections.push({id:table.id+'-'+region.id+'-'+i,sourceTableId:table.id,type:'ghp',family,revision:region.revision,regionId:region.id,caption:caption.text,captionBox:caption.bbox,bbox,rows})
   }
  }
 }
 return {regions,sections}
}
function rowEvidence(lines,bbox){return lines.filter(l=>inside(l.bbox,bbox)).sort((a,b)=>a.bbox[0]-b.bbox[0]).map(l=>({text:l.text,bbox:l.bbox}))}
module.exports={revisionRegions,splitSections,rowEvidence,inside,compact}
