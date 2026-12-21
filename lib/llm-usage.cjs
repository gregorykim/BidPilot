function empty(){return {requests:0,promptTokens:0,completionTokens:0,totalTokens:0,unknownUsageRequests:0,calls:[]}}
function add(total,call){total.requests++;const u=call.usage,p=Number.isFinite(u?.prompt_tokens)?u.prompt_tokens:null,c=Number.isFinite(u?.completion_tokens)?u.completion_tokens:null;if(p!==null)total.promptTokens+=p;if(c!==null)total.completionTokens+=c;if(p===null||c===null)total.unknownUsageRequests++;total.totalTokens=total.promptTokens+total.completionTokens;if(total.calls.length<2000)total.calls.push(call)}
function meter(fetcher,onCall){return async(url,options)=>{
 const started=Date.now();let context={};try{const body=JSON.parse(options.body);context=JSON.parse(body.messages[1].content[0].text)}catch{}
 let response
 try{response=await fetcher(url,options)}catch(error){onCall({page:context.page??null,stage:context.stage||'request',status:'request-failed',durationMs:Date.now()-started,usage:null});throw error}
 let payload;try{payload=await response.clone().json()}catch{}
 const u=payload?.usage,usage=u?Object.fromEntries(['prompt_tokens','completion_tokens','total_tokens'].filter(k=>Number.isFinite(u[k])).map(k=>[k,u[k]])):null
 onCall({page:context.page??null,tableId:context.tableId??null,regionId:context.regionId??null,rows:context.rows??null,stage:context.stage||(context.rows?'table-rows':context.rowCount?'table-layout':'page-layout'),status:response.status,finishReason:payload?.choices?.[0]?.finish_reason??null,durationMs:Date.now()-started,usage})
 return response
}}
module.exports={empty,add,meter}
