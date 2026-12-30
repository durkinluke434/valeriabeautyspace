import {createSalonHandlers} from "../lib/salon-api.ts";
import {createNotificationHandler} from "../lib/notification-api.ts";
import {accessIdentity} from "../lib/access.ts";
import {syncedStudio} from "../lib/studio-store.ts";
export interface Env {
 DB:D1Database;ASSETS:Fetcher;WRITE_LIMIT?:RateLimit;BOOK_LIMIT?:RateLimit;
 ACCESS_TEAM_DOMAIN?:string;ACCESS_AUD?:string;OWNER_EMAILS?:string;STAFF_ACCESS?:string;DEV_OWNER_EMAIL?:string;
 SALON_WA_ENABLED?:string;SALON_WA_ACCESS_TOKEN?:string;SALON_WA_PHONE_ID?:string;SALON_WA_API_VERSION?:string;SALON_WA_REMINDER_TEMPLATE?:string;SALON_WA_OFFER_TEMPLATE?:string;SALON_WA_BOOKING_ORIGIN?:string;SALON_WA_RUN_TOKEN?:string;
}
const problem=(error:string,status:number)=>Response.json({error},{status,headers:{"Cache-Control":"no-store"}});
const run=(h:{GET:(r:Request)=>Promise<Response>;POST:(r:Request)=>Promise<Response>},req:Request)=>req.method==="GET"?h.GET(req):req.method==="POST"?h.POST(req):problem("Method not allowed.",405);
export default {
 async fetch(req,env){
  const path=new URL(req.url).pathname.replace(/\/$/,"");
  if(path==="/api/salon"){
   // The public API never has an identity, so staff actions are always refused here.
   const ip=req.headers.get("cf-connecting-ip")??"unknown";
   const limit=async(action:string)=>(await env.WRITE_LIMIT?.limit({key:ip}))?.success!==false&&(!["book","join-waitlist"].includes(action)||(await env.BOOK_LIMIT?.limit({key:ip}))?.success!==false);
   return run(createSalonHandlers({db:env.DB,identity:async()=>null,access:{},limit}),req);
  }
  if(path==="/admin/api"){
   // Local development only. DEV_OWNER_EMAIL belongs in .dev.vars, and is ignored on any real hostname.
   const local=["localhost","127.0.0.1"].includes(new URL(req.url).hostname)?env.DEV_OWNER_EMAIL:undefined;
   const identity=async()=>{
    if(local)return {userId:local,email:local};
    return accessIdentity(req,{teamDomain:env.ACCESS_TEAM_DOMAIN,audience:env.ACCESS_AUD});
   };
   return run(createSalonHandlers({db:env.DB,identity,access:{ownerEmail:local||env.OWNER_EMAILS,staffByUserId:env.STAFF_ACCESS}}),req);
  }
  if(path==="/api/notifications/run"&&req.method==="POST")return createNotificationHandler(env.DB,{enabled:env.SALON_WA_ENABLED,token:env.SALON_WA_ACCESS_TOKEN,phoneId:env.SALON_WA_PHONE_ID,apiVersion:env.SALON_WA_API_VERSION,reminder:env.SALON_WA_REMINDER_TEMPLATE,offer:env.SALON_WA_OFFER_TEMPLATE,origin:env.SALON_WA_BOOKING_ORIGIN,runToken:env.SALON_WA_RUN_TOKEN})(req);
  if(path.startsWith("/api")||path.startsWith("/admin/api"))return problem("Not found.",404);
  return env.ASSETS.fetch(req);
 },
 async scheduled(_event,env){await syncedStudio(env.DB,{tokens:[]})},
} satisfies ExportedHandler<Env>;
