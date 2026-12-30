import {createSalonHandlers} from "../lib/salon-api.ts";
import {createNotificationHandler} from "../lib/notification-api.ts";
import {checkAccess,type AccessResult} from "../lib/access.ts";
import {resolveRole} from "../lib/permissions.ts";
import {purgeExpired} from "../lib/privacy.ts";
import {syncedStudio} from "../lib/studio-store.ts";
export interface Env {
 DB:D1Database;ASSETS:Fetcher;WRITE_LIMIT?:RateLimit;BOOK_LIMIT?:RateLimit;
 TURNSTILE_SITE_KEY?:string;TURNSTILE_SECRET?:string;ACCESS_TEAM_DOMAIN?:string;ACCESS_AUD?:string;OWNER_EMAILS?:string;STAFF_ACCESS?:string;DEV_OWNER_EMAIL?:string;
 SALON_WA_ENABLED?:string;SALON_WA_ACCESS_TOKEN?:string;SALON_WA_PHONE_ID?:string;SALON_WA_API_VERSION?:string;SALON_WA_REMINDER_TEMPLATE?:string;SALON_WA_OFFER_TEMPLATE?:string;SALON_WA_BOOKING_ORIGIN?:string;SALON_WA_RUN_TOKEN?:string;
}
const problem=(error:string,status:number)=>Response.json({error},{status,headers:{"Cache-Control":"no-store"}});
const run=(h:{GET:(r:Request)=>Promise<Response>;POST:(r:Request)=>Promise<Response>},req:Request)=>req.method==="GET"?h.GET(req):req.method==="POST"?h.POST(req):problem("Method not allowed.",405);
async function humanCheck(secret:string,response:string,ip:string|null){
 // Any failure, including Cloudflare being unreachable, refuses the booking.
 try{const r=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({secret,response,...(ip?{remoteip:ip}:{})}),signal:AbortSignal.timeout(8000)});return (await r.json() as {success?:boolean}).success===true}catch{return false}
}
export default {
 async fetch(req,env){
  const path=new URL(req.url).pathname.replace(/\/$/,"");
  if(path==="/api/salon"){
   // The public API never has an identity, so staff actions are always refused here.
   const ip=req.headers.get("cf-connecting-ip")??"unknown";
   const limit=async(action:string)=>(await env.WRITE_LIMIT?.limit({key:ip}))?.success!==false&&(!["book","join-waitlist"].includes(action)||(await env.BOOK_LIMIT?.limit({key:ip}))?.success!==false);
   // On only when both keys are set.
   const secret=env.TURNSTILE_SECRET?.trim(),siteKey=env.TURNSTILE_SITE_KEY?.trim();
   const turnstile=secret&&siteKey?{siteKey,verify:(token:string)=>humanCheck(secret,token,req.headers.get("cf-connecting-ip"))}:undefined;
   return run(createSalonHandlers({db:env.DB,identity:async()=>null,access:{},limit,turnstile}),req);
  }
  if(path==="/admin/api"){
   // Local development only. DEV_OWNER_EMAIL belongs in .dev.vars, and is ignored on any real hostname.
   const local=["localhost","127.0.0.1"].includes(new URL(req.url).hostname)?env.DEV_OWNER_EMAIL:undefined;
   const login:AccessResult=local?{identity:{userId:local,email:local}}:await checkAccess(req,{teamDomain:env.ACCESS_TEAM_DOMAIN,audience:env.ACCESS_AUD});
   const access={ownerEmail:local||env.OWNER_EMAILS,staffByUserId:env.STAFF_ACCESS};
   if(req.method==="GET"&&new URL(req.url).searchParams.has("admin")){
    // Say which setting is wrong instead of a generic refusal. Nothing here grants access.
    if(login.problem)return problem("Login check: "+login.problem,403);
    if(!env.OWNER_EMAILS&&!local)return problem("Login check: OWNER_EMAILS is not set on the Worker.",403);
    if(login.identity&&resolveRole(login.identity,access).kind==="customer")return problem("Login check: you are signed in as "+login.identity.email+", which is not in OWNER_EMAILS.",403);
   }
   return run(createSalonHandlers({db:env.DB,identity:async()=>login.identity,access}),req);
  }
  if(path==="/api/notifications/run"&&req.method==="POST")return createNotificationHandler(env.DB,{enabled:env.SALON_WA_ENABLED,token:env.SALON_WA_ACCESS_TOKEN,phoneId:env.SALON_WA_PHONE_ID,apiVersion:env.SALON_WA_API_VERSION,reminder:env.SALON_WA_REMINDER_TEMPLATE,offer:env.SALON_WA_OFFER_TEMPLATE,origin:env.SALON_WA_BOOKING_ORIGIN,runToken:env.SALON_WA_RUN_TOKEN})(req);
  if(path.startsWith("/api")||path.startsWith("/admin/api"))return problem("Not found.",404);
  return env.ASSETS.fetch(req);
 },
 async scheduled(event,env){
  await syncedStudio(env.DB,{tokens:[]});
  // Once a night: delete clients past the retention period.
  const at=new Date(event.scheduledTime);if(at.getUTCHours()===3&&at.getUTCMinutes()<15)await purgeExpired(env.DB,at);
 },
} satisfies ExportedHandler<Env>;
