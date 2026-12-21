const data=require('../data/company-references.json')
function companyReferences(bizno){
 const number=String(bizno||'').replaceAll('-','')
 if(!/^\d{10}$/.test(number))return {status:400,body:{error:'사업자번호 10자리를 입력하세요.'}}
 if(number!==data.businessNumber)return {status:404,body:{error:'이 사업자번호의 조사된 공개 참고자료가 없습니다.'}}
 return {status:200,body:data}
}
module.exports={companyReferences}
