import store from '../lib/data.cjs'
import llm from '../lib/analyze.cjs'
try{
 const id=process.argv[2]
 if(!id)throw Error('사용: npm run analyze -- 공고번호-차수')
 const data=store.readNotices(),notice=store.readNotice(id)
 if(!notice)throw Error('저장된 공고번호를 찾지 못했습니다.')
 const freshness=(await import('../lib/source-status.cjs')).default.sourceStatus(data,notice)
 const result=await llm.analyze(notice,{sourceStatus:freshness})
 console.log(JSON.stringify({cacheHit:result.hit,expiresAt:new Date(result.expiresAt).toISOString(),...result.value},null,2))
}catch(error){console.error(error.message);process.exitCode=1}
