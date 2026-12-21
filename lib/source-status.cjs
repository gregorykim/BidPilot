function sourceStatus(data,notice,now=Date.now()){
 const labels={regions:'참가 가능 지역',licenses:'면허 조건',specialties:'주력분야',amounts:'기초금액',attachments:'첨부문서',changes:'변경이력'}
 const expiredDetails=Object.entries(notice.details||{}).filter(([,entry])=>!Number.isFinite(Date.parse(entry.expiresAt))||Date.parse(entry.expiresAt)<=now).map(([kind])=>kind)
 const collectionStale=data.source==='g2b'&&Boolean(data.stale)&&!notice.detailSnapshotFresh
 const warnings=[]
 if(collectionStale)warnings.push('공고 목록의 갱신 시각이 지났습니다. 마지막 저장본을 기준으로 검토했습니다.')
 if(expiredDetails.length)warnings.push('확인 기간이 지난 저장 항목: '+expiredDetails.map(kind=>labels[kind]||kind).join(', ')+'. 현재 조건과 달라질 수 있습니다.')
 return {sourceStale:collectionStale||expiredDetails.length>0,collectionStale,collectedAt:data.collectedAt||null,expiredDetails,warnings}
}
module.exports={sourceStatus}
