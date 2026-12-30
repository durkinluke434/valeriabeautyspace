import {dateLabel,fmt,type Message,type State} from "./salon.ts";
export type WaConfig={enabled?:string;token?:string;phoneId?:string;apiVersion?:string;reminder?:string;offer?:string;origin?:string;runToken?:string};
export function validConfig(c:WaConfig){return c.enabled==="true"&&!!c.token&&/^\d+$/.test(c.phoneId||"")&&/^v\d+\.\d+$/.test(c.apiVersion||"")&&/^[a-z0-9_]+$/.test(c.reminder||"")&&/^[a-z0-9_]+$/.test(c.offer||"")&&!!c.runToken&&c.runToken.length>=32&&/^https:\/\/[^/]+\/?$/.test(c.origin||"")}
export function templatePayload(m:Message,s:State,c:WaConfig){
 const date=dateLabel(m.date,m.lang),time=fmt(m.start),tech=s.staff.find(x=>x.id===m.staffId)?.name||s.name,link=c.origin!.replace(/\/$/,"")+"/?booking=1#"+(m.kind==="offer"?"wait=":"manage=")+encodeURIComponent(m.token);
 const values=[m.name,s.name,date+" "+time,tech,link];
 if(m.kind==="offer")values.splice(4,0,new Intl.DateTimeFormat(m.lang==="es"?"es-ES":"en-GB",{timeZone:s.timezone,day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(m.expires!)));
 return {messaging_product:"whatsapp",to:m.phone.replace(/\D/g,""),type:"template",template:{name:m.kind==="offer"?c.offer:c.reminder,language:{code:m.lang==="es"?"es":"en_GB"},components:[{type:"body",parameters:values.map(text=>({type:"text",text}))}]}};
}
export async function dispatchTemplate(m:Message,s:State,c:WaConfig,request:typeof fetch=fetch):Promise<{status:"accepted"|"failed"|"uncertain";providerId?:string}>{
 if(!validConfig(c))return {status:"failed"};
 try{const response=await request("https://graph.facebook.com/"+c.apiVersion+"/"+c.phoneId+"/messages",{method:"POST",headers:{Authorization:"Bearer "+c.token,"Content-Type":"application/json"},body:JSON.stringify(templatePayload(m,s,c)),redirect:"error",signal:AbortSignal.timeout(12000)});
  if(!response.ok)return {status:response.status>=500?"uncertain":"failed"};
  const result=await response.json() as {messages?:{id?:string}[]};return result.messages?.[0]?.id?{status:"accepted",providerId:result.messages[0].id}:{status:"uncertain"};
 }catch{return {status:"uncertain"}}
}
