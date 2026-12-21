import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import planning from '../lib/collection-plan.cjs'
import {readFileSync} from 'node:fs'
import usage from '../lib/api-usage.cjs'
let child,stopped=false,timer
function delay(){
 let wait=planning.intervalMs()
 try{const saved=JSON.parse(readFileSync(process.env.BIDPILOT_DATA_FILE||'data/collected.json','utf8'));const p=planning.plan(saved);if(p.skip)wait=Math.max(60000,Date.parse(p.nextAt)-Date.now())}catch{}
 return Math.max(wait,Date.parse(usage.summary().pauseUntil||'')-Date.now()||0)
}
function run(){
  child=spawn(process.execPath,[fileURLToPath(new URL('./refresh.mjs',import.meta.url))],{stdio:'inherit'})
  child.on('error',()=>console.error('수집 프로세스를 시작하지 못했습니다.'))
  child.on('close',()=>{if(!stopped)timer=setTimeout(run,delay())})
}
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{stopped=true;clearTimeout(timer);child?.kill(signal)})
run()
