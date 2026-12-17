import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
let child,stopped=false,timer
function run(){
  child=spawn(process.execPath,[fileURLToPath(new URL('./collect.mjs',import.meta.url))],{stdio:'inherit'})
  child.on('error',()=>console.error('수집 프로세스를 시작하지 못했습니다.'))
  child.on('close',()=>{if(!stopped)timer=setTimeout(run,10*60*1000)})
}
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{stopped=true;clearTimeout(timer);child?.kill(signal)})
run()
