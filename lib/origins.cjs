function settings(env=process.env){
  const port=Number(env.PORT||8787)
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('PORT는 1~65535여야 합니다.')
  const local='http://127.0.0.1:'+port
  const publicOrigin=env.BIDPILOT_PUBLIC_ORIGIN||''
  if(publicOrigin){const u=new URL(publicOrigin);if(u.protocol!=='https:'||u.origin!==publicOrigin)throw Error('공개 주소는 경로 없는 HTTPS origin이어야 합니다.')}
  return {port,local,publicOrigin,allowedOrigins:[local,...(publicOrigin?[publicOrigin]:[])]}
}
module.exports={settings}
