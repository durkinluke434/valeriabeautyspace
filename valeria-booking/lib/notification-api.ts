import {reconcileWaitlist,messageQueue,type State,type Message} from "./salon.ts";
import {validConfig,dispatchTemplate,type WaConfig} from "./whatsapp.ts";
import {readStudio,saveStudio,MAX_ATTEMPTS} from "./studio-store.ts";
const response=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}});
function equal(a:string,b:string){if(a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0}
async function claim(db:D1Database):Promise<{state:State;message:Message}|null>{
 for(let i=0;i<MAX_ATTEMPTS;i++){
  const {state,version}=await readStudio(db),changed=reconcileWaitlist(state);
  const message=messageQueue(state).find(m=>m.due&&!m.sentAt&&!state.deliveryAttempts[m.key]);
  if(!message&&!changed)return null;
  if(message)state.deliveryAttempts[message.key]={status:"sending",at:new Date().toISOString()};
  if(await saveStudio(db,version,state))return message?{state,message}:null;
 }return null
}
async function record(db:D1Database,key:string,result:{status:"accepted"|"failed"|"uncertain";providerId?:string}){
 for(let i=0;i<MAX_ATTEMPTS;i++){const {state,version}=await readStudio(db);if(state.deliveryAttempts[key]?.status!=="sending")return false;state.deliveryAttempts[key]={...result,at:new Date().toISOString()};if(await saveStudio(db,version,state))return true}return false
}
export function createNotificationHandler(db:D1Database|undefined,c:WaConfig,send=dispatchTemplate){
 return async function POST(req:Request){
  // Separate machine credential: a staff/owner session alone never enables sending.
  if(!c.runToken||c.runToken.length<32||!equal(req.headers.get("authorization")??"","Bearer "+c.runToken))return response({error:"Not authorized."},403);
  if(!validConfig(c)||!db)return response({error:"WhatsApp delivery is not configured or enabled."},503);
  try{
   let accepted=0,failed=0,uncertain=0;for(let i=0;i<5;i++){const job=await claim(db);if(!job)break;const result=await send(job.message,job.state,c);const persisted=await record(db,job.message.key,result);if(!persisted||result.status==="uncertain")uncertain++;else if(result.status==="accepted")accepted++;else failed++}
   return response({accepted,failed,uncertain});
  }catch{console.error("Notification run failed");return response({error:"Notification run unavailable."},503)}
 }
}
