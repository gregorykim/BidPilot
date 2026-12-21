// A processed image with no extracted quantities is not a successful quantity audit.
function assessCoverage(result){
 if(!result?.sheet||result.sheet.kind!=='schedule'||['before','existing'].includes(result.sheet.revision))return result
 const observations=result.observations||[],reports=result.tableReports||[]
 if(observations.some(o=>o.table&&o.verification?.quantityAgreed&&o.quantity!==null))return result
 const unsupported=reports.length>0&&reports.every(t=>t.type==='other')
 const warning=unsupported?'미지원 장비 일람표 · 현재 자동 수량 연결은 팬·후드·GHP 일람표 범위입니다. 미추출은 누락 없음·수량 일치를 뜻하지 않습니다.':'장비 일람표에서 검증 가능한 수량 행을 추출하지 못했습니다. 원문 확인이 필요합니다.'
 return {...result,coverage:'limited',incomplete:true,quantityCoverage:unsupported?'unsupported':'unconfirmed',warnings:[...new Set([...(result.warnings||[]),warning])]}
}
module.exports={assessCoverage}
