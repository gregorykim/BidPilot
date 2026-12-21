import {existsSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import docs from '../lib/document-parser.cjs'
import config from '../lib/llm-config.cjs'
const flags=process.argv.slice(2)
if(flags.some(flag=>!['--check-llm','--check-docs'].includes(flag))){console.error('사용: npm run doctor -- [--check-llm] [--check-docs]');process.exit(1)}
console.log('환경 파일: '+(existsSync('.env')?'있음':'없음 (.env.example을 복사하세요)'))
const account=join(process.env.BIDPILOT_ACCOUNT_DIR||join(homedir(),'.bidpilot'),'account.json')
console.log('미리보기 비밀번호: '+(existsSync(account)?'설정됨':'미설정 (./publish.sh 실행 시 설정)'))
console.log('공공데이터 인증키: '+(process.env.DATA_GO_KR_SERVICE_KEY?.trim()?'설정됨 — 실호출 미검증':'미설정'))
console.log('수집본: '+(existsSync(process.env.BIDPILOT_DATA_FILE||'data/collected.json')?'있음':'없음 — 화면은 샘플 공고 사용'))
let llm
try{llm=config.llmConfig();console.log('LLM 설정: 준비됨 — 연결 미검증')}catch(error){console.log('LLM 설정: '+error.message)}
if(flags.includes('--check-llm')){
 if(!llm){process.exitCode=1}else{
  try{
   const response=await fetch(llm.baseURL+'/models',{headers:{Authorization:'Bearer '+llm.apiKey},signal:AbortSignal.timeout(10000),redirect:'error'})
   if(!response.ok)throw Error('HTTP '+response.status)
   const payload=await response.json()
   if(!Array.isArray(payload.data)||!payload.data.some(item=>item.id===llm.model))throw Error('지정 모델 ID를 목록에서 찾지 못했습니다. FreeLLMAPI Models 화면을 확인하세요.')
   console.log('LLM 연결: 모델 목록 응답에서 지정 모델 확인. 추론 성공·잔여 쿼터는 아직 미검증.')
  }catch(error){console.error('LLM 연결 실패: '+(error.message.startsWith('HTTP ')||error.message.startsWith('지정 모델')?error.message:'주소·실행 상태·인증키를 확인하세요.'));process.exitCode=1}
 }
}else console.log('기본 점검은 네트워크 요청을 보내지 않습니다. LLM 연결 확인: npm run doctor -- --check-llm')

if(flags.includes('--check-docs')){
 try{
  const output=execFileSync(docs.python(),['-c',"import openpyxl, defusedxml, xlrd, olefile, cv2, shutil, sys; from pathlib import Path; print('내역서·한글 파서: 준비됨'); print('PDF 텍스트: '+('준비됨' if shutil.which('pdftotext') else 'pdftotext 필요')); print('PDF 전체 페이지 확인: '+('준비됨' if shutil.which('pdfinfo') or Path('/usr/bin/pdfinfo').exists() else 'pdfinfo 필요')); print('한글 추출기: '+('준비됨' if (Path(sys.executable).parent/'hwp5txt').exists() else 'pyhwp 필요'))"],{encoding:'utf8',timeout:10000});console.log(output.trim())
 }catch{console.error('문서 파서 설정 필요: requirements-docs.txt 설치와 Poppler를 확인하세요.');process.exitCode=1}
}
