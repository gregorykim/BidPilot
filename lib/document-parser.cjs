const path=require('node:path'),fs=require('node:fs'),{execFile}=require('node:child_process'),{promisify}=require('node:util')
const run=promisify(execFile)
function python(){return process.env.BIDPILOT_DOC_PYTHON|| (fs.existsSync(path.join(__dirname,'../.venv/bin/python'))?path.join(__dirname,'../.venv/bin/python'):'python3')}
async function parse(file){
 try{
  const {stdout}=await run(python(),[path.join(__dirname,'../scripts/parse_attachment.py'),file.path,file.name],{timeout:90000,maxBuffer:24*1024*1024})
  const result=JSON.parse(stdout);if(result.error)throw Error(result.error);return result
 }catch(error){let message='첨부 문서 추출 실패';try{message=JSON.parse(error.stdout).error||message}catch{};throw Error(message)}
}
async function pageCount(file){
 const binary=process.env.BIDPILOT_PDFINFO||(fs.existsSync('/usr/bin/pdfinfo')?'/usr/bin/pdfinfo':'pdfinfo')
 const {stdout}=await run(binary,[file.path],{timeout:15000,maxBuffer:1024*1024})
 if(/^Encrypted:\s+yes/im.test(stdout))throw Error('보호 PDF는 전체 스캔하지 않습니다.')
 const pages=Number(stdout.match(/^Pages:\s+(\d+)/m)?.[1])
 if(!Number.isInteger(pages)||pages<1||pages>1000)throw Error('PDF 페이지 수 확인 실패 또는 1,000쪽 초과')
 return pages
}
async function preview(file,page,{size=1600}={}){
 if(!Number.isInteger(page)||page<1||page>1000)throw Error('PDF 페이지 범위는 1~1000입니다.')
 if(![1600,2400].includes(size))throw Error('PDF 이미지 크기를 확인하세요.')
 const prefix=path.join(path.dirname(file.path),file.id+'-page-'+page+(size===1600?'':'-s'+size)),target=prefix+'.png'
 if(!fs.existsSync(target))await run(process.env.BIDPILOT_PDFTOPPM||(fs.existsSync('/usr/bin/pdftoppm')?'/usr/bin/pdftoppm':'pdftoppm'),['-f',String(page),'-l',String(page),'-scale-to',String(size),'-singlefile','-png',file.path,prefix],{timeout:45000,maxBuffer:1024*1024})
 return target
}
async function regions(file,page){
 const image=await preview(file,page,{size:2400})
 const {stdout}=await run(python(),[path.join(__dirname,'../scripts/drawing_regions.py'),image],{timeout:20000,maxBuffer:4*1024*1024})
 return JSON.parse(stdout)
}
async function crop(file,page,bbox,{geometry,size=6000}={}){
 if(!Number.isInteger(page)||page<1||page>1000||!Array.isArray(bbox)||bbox.length!==4||bbox.some(v=>!Number.isFinite(v)||v<0||v>1)||bbox[0]>=bbox[2]||bbox[1]>=bbox[3])throw Error('도면 확대 영역 오류')
 geometry=geometry||await regions(file,page)
 const scale=size/Math.max(geometry.width,geometry.height),w=Math.round(geometry.width*scale),h=Math.round(geometry.height*scale)
 const x=Math.floor(bbox[0]*w),y=Math.floor(bbox[1]*h),cw=Math.ceil(bbox[2]*w)-x,ch=Math.ceil(bbox[3]*h)-y
 const key=require('node:crypto').createHash('sha256').update(JSON.stringify([file.sha256,page,bbox,size])).digest('hex').slice(0,24),prefix=path.join(path.dirname(file.path),file.id+'-crop-'+key),target=prefix+'.png'
 if(!fs.existsSync(target))await run(process.env.BIDPILOT_PDFTOPPM||(fs.existsSync('/usr/bin/pdftoppm')?'/usr/bin/pdftoppm':'pdftoppm'),['-f',String(page),'-l',String(page),'-scale-to',String(size),'-x',String(x),'-y',String(y),'-W',String(cw),'-H',String(ch),'-singlefile','-png',file.path,prefix],{timeout:45000,maxBuffer:1024*1024})
 return target
}
async function layout(file,page,{geometry}={}){
 geometry=geometry||await regions(file,page)
 const {stdout}=await run(python(),[path.join(__dirname,'../scripts/drawing_layout.py'),file.path,String(page),String(geometry.width),String(geometry.height)],{timeout:45000,maxBuffer:8*1024*1024})
 return JSON.parse(stdout)
}
// Page sizes as rendered (rotation applied), in the same points pdftotext uses for block bboxes.
async function pageSizes(file,last){
 const binary=process.env.BIDPILOT_PDFINFO||(fs.existsSync('/usr/bin/pdfinfo')?'/usr/bin/pdfinfo':'pdfinfo')
 const {stdout}=await run(binary,['-f','1','-l',String(last),file.path],{timeout:15000,maxBuffer:4*1024*1024}),sizes={},rot={}
 for(const m of stdout.matchAll(/^Page\s+(\d+) size:\s+([\d.]+) x ([\d.]+)/gm))sizes[m[1]]=[Number(m[2]),Number(m[3])]
 for(const m of stdout.matchAll(/^Page\s+(\d+) rot:\s+(\d+)/gm))rot[m[1]]=Number(m[2])
 return Object.fromEntries(Object.entries(sizes).map(([p,[w,h]])=>[p,rot[p]%180?[h,w]:[w,h]]))
}
module.exports={parse,preview,pageCount,pageSizes,python,regions,crop,layout}
