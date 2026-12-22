import {readFile} from 'node:fs/promises'
import planning from '../lib/collection-plan.cjs'
import usage from '../lib/api-usage.cjs'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
try{const previous=JSON.parse(await readFile(process.env.BIDPILOT_DATA_FILE||'data/collected.json','utf8'));const p=planning.plan(previous);if(p.skip){console.log('저장본 사용 — 다음 수집 '+p.nextAt);process.exit(0)}}catch(error){if(error.code!=='ENOENT')throw error}
const pause=usage.summary().pauseUntil
if(pause){console.log('API 대기 중 — '+pause+'까지 저장본 사용');process.exit(0)}
let current
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{current?.kill(signal);process.exitCode=signal==='SIGINT'?130:143})
for(const script of ['collect.mjs']){
 const code=await new Promise((resolve,reject)=>{
  current=spawn(process.execPath,[fileURLToPath(new URL('./'+script,import.meta.url))],{stdio:'inherit'})
  current.on('error',reject);current.on('close',code=>resolve(code??1))
 })
 if(code!==0){process.exitCode=code;break}
}

// 공고 수집 뒤 낙찰 목록·개찰 결과를 하루 상한 안에서 이어 받는다. 실패해도 공고 수집 결과는 그대로 둔다.
if(!process.exitCode&&process.env.BIDPILOT_AWARDS!=='0'){
 const code=await new Promise(resolve=>{
  current=spawn(process.execPath,[fileURLToPath(new URL('./collect-awards.mjs',import.meta.url))],{stdio:'inherit'})
  current.on('error',()=>resolve(1));current.on('close',code=>resolve(code??1))
 })
 if(code!==0)console.error('낙찰 자료 수집은 실패했지만 공고 수집 결과는 유지합니다.')
}
