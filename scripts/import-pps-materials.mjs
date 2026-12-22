// Converts a saved 조달청 정기자재단가 list (getPerdMtrlList.do JSON) into the compact catalog file read by lib/material-pricing.cjs.
import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
const [raw,announced,sourceId]=process.argv.slice(2)
if(!raw||!/^\d{4}-\d{2}-\d{2}$/.test(announced||'')||!sourceId)throw Error('사용: node scripts/import-pps-materials.mjs <저장한 목록 JSON> <발표일 YYYY-MM-DD> <materials.json sourceId>')
const bytes=await readFile(raw),list=JSON.parse(bytes).list1,head=list?.[0]
const col=name=>{const i=head?.indexOf(name);if(!(i>=0))throw Error('열 없음: '+name);return i}
const [code,spec,unit,price,note]=['rsce_cd','rsce_spec_nm','unit','mtrlcst_uprc','rmrk_cntnts'].map(col)
const rows=[],skipped={deleted:0,noPrice:0}
for(const r of list.slice(1)){
 if(String(r[note]).includes('삭제')){skipped.deleted++;continue}
 if(!(Number.isFinite(r[price])&&r[price]>0)){skipped.noPrice++;continue}
 rows.push([String(r[code]),String(r[spec]),String(r[unit]),r[price]])
}
const out={sourceId,announced,rawSha256:createHash('sha256').update(bytes).digest('hex'),rawRows:list.length-1,skipped,columns:['code','spec','unit','price'],rows}
const file=new URL(`../data/pricing/pps-perd-${announced}.json`,import.meta.url)
await writeFile(file,JSON.stringify(out)+'\n')
console.log(JSON.stringify({file:file.pathname,rows:rows.length,skipped,rawSha256:out.rawSha256}))
