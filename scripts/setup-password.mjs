import {scryptSync,randomBytes} from 'node:crypto'
import {mkdirSync,writeFileSync,existsSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
const dir=process.env.BIDPILOT_ACCOUNT_DIR||join(homedir(),'.bidpilot')
const file=join(dir,'account.json')
if(existsSync(file))process.exit(0)
let input='';for await(const chunk of process.stdin){input+=chunk;if(input.length>4096)throw Error('입력이 너무 깁니다.')}
const pw=JSON.parse(input)
if(typeof pw!=='string'||!pw)throw Error('비밀번호를 입력하세요.')
const salt=randomBytes(32).toString('hex'),hash=scryptSync(pw,salt,64).toString('hex')
mkdirSync(dir,{recursive:true,mode:0o700})
writeFileSync(file,JSON.stringify({salt,hash}),{flag:'wx',mode:0o600})
