import {type State,publicState,bookingView,uid,slots,overlaps,localNow,addDays,type Staff,type Service,type Booking,type WaitEntry,waitView,activeOffers,internationalPhone,cleanPhone,customerKey,messageQueue,bookable,firstMatchingSlot,zonedStart,type Closure} from "./salon.ts";
import {RETENTION_CHOICES,eraseCustomer} from "./privacy.ts";
import {type Identity,type AccessConfig,resolveRole,activeRole,isOperator,isAdminAction,isStaffAction,canAdminAction,canStaffAction,operatorView} from "./permissions.ts";
import {readStudio,syncedStudio,mutateStudio,CalendarBusy,overlapError} from "./studio-store.ts";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"}});
const fail=(msg:string,status=400)=>json({error:msg},status);
const validDate=(d:unknown):d is string=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d+"T12:00:00Z"))&&new Date(d+"T12:00:00Z").toISOString().slice(0,10)===d;
const int=(n:unknown,min:number,max:number):n is number=>typeof n==="number"&&Number.isInteger(n)&&n>=min&&n<=max;
const clean=(x:unknown,max=160)=>typeof x==="string"?x.trim().slice(0,max):"";
const isEmail=(s:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const selectedServices=(s:State,ids:unknown)=>Array.isArray(ids)&&ids.length&&ids.length<=20&&new Set(ids).size===ids.length?s.services.filter(x=>ids.includes(x.id)&&bookable(x)).length===ids.length?s.services.filter(x=>ids.includes(x.id)&&bookable(x)):[]:[];
const validToken=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
function lookupBooking(s:State,token:unknown){const b=validToken(token)&&s.bookings.find(x=>x.token===token);return b?json(bookingView(b)):fail("Booking not found.",404)}
function lookupWait(s:State,token:unknown){const w=validToken(token)&&s.waitlist.find(x=>x.token===token);return w?json(waitView(w,s)):fail("Waiting list request not found.",404)}
function contact(p:any,previous?:Booking){const name=previous?.name??clean(p.name),email=previous?.email??clean(p.email),phone=cleanPhone(previous?.phone??clean(p.phone,40));if(!name||!isEmail(email)||phone.replace(/\D/g,"").length<6)return null;if(p.whatsappOptIn===true&&!internationalPhone(phone))return null;return {name,email,phone,notes:clean(p.notes,500),whatsappOptIn:p.whatsappOptIn===true,lang:p.lang==="es"?"es" as const:"en" as const}}
function makeBooking(s:State,staff:Staff,date:string,start:number,sv:Service[],c:{name:string;email:string;phone:string;notes:string;whatsappOptIn:boolean;lang:"en"|"es"},source:string):Booking{
 const end=start+sv.reduce((n,x)=>n+x.duration,0),b:Booking={id:uid(),token:uid(),code:uid().slice(0,8).toUpperCase(),staffId:staff.id,date,start,end,busyEnd:end+staff.buffer,services:sv.map(x=>({...x})),price:sv.reduce((n,x)=>n+x.price,0),...c,status:"confirmed",created:new Date().toISOString(),source};s.bookings.push(b);return b
}

export type SalonDependencies={db:D1Database|undefined;identity:()=>Promise<Identity|null>;access:AccessConfig;limit?:(action:string)=>Promise<boolean>;turnstile?:{siteKey:string;verify:(token:string)=>Promise<boolean>}};
const PUBLIC_ACTIONS=new Set(["book","join-waitlist","lookup-booking","lookup-waitlist","accept-offer","withdraw-waitlist","cancel-customer","reschedule-options","reschedule-customer"]);
export function createSalonHandlers(deps:SalonDependencies){
 async function GET(req:Request){try{
  const u=new URL(req.url);
  // Admin reads are exclusively owner-only, even for explicitly authorised staff.
  if(u.searchParams.has("admin")||u.searchParams.has("staff")||u.searchParams.has("access")){
   const r=resolveRole(await deps.identity(),deps.access);
   if(u.searchParams.has("admin")&&r.kind!=="owner")return fail("Administrator sign-in required.",403);
   if(u.searchParams.has("staff")&&r.kind!=="staff")return fail("Staff sign-in required.",403);
   if(!isOperator(r))return json({admin:false,role:"customer"});
   if(!deps.db)return fail("The calendar is temporarily unavailable.",503);
   const state=await syncedStudio(deps.db),role=activeRole(r,state);
   if(u.searchParams.has("admin"))return role.kind==="owner"?json(operatorView(state,role)):fail("Administrator sign-in required.",403);
   if(u.searchParams.has("staff"))return role.kind==="staff"?json(operatorView(state,role)):fail("Staff sign-in required.",403);
   return json({admin:role.kind==="owner",role:role.kind});
  }
  // Never accept bearer booking tokens in query strings (logs/history/referrers).
  if(u.searchParams.has("token"))return fail("Use the secure booking link to manage your appointment.",400);
  if(!deps.db)return fail("The calendar is temporarily unavailable.",503);
  return json({...publicState(await syncedStudio(deps.db,{tokens:[]})),...(deps.turnstile?{turnstileSiteKey:deps.turnstile.siteKey}:{})});
 }catch(e){console.error("Calendar read failed");return fail("The calendar is temporarily unavailable.",503)}}
 async function POST(req:Request){try{
  const origin=req.headers.get("origin");
  if((origin&&origin!==new URL(req.url).origin)||req.headers.get("sec-fetch-site")==="cross-site")return fail("Invalid origin.",403);
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type")??""))return fail("JSON request required.",415);
  if(Number(req.headers.get("content-length")||0)>16000)return fail("Request is too large.",413);
  const raw=await req.text();if(raw.length>16000)return fail("Request is too large.",413);
  let p:any;try{p=JSON.parse(raw)}catch{return fail("Invalid JSON.",400)}
  if(!p||typeof p.action!=="string")return fail("Unknown action.");
  const action=p.action as string,admin=action.startsWith("admin-"),staffAction=action.startsWith("staff-");
  const role=admin||staffAction?resolveRole(await deps.identity(),deps.access):{kind:"customer" as const};
  if(admin&&role.kind!=="owner")return fail("Administrator sign-in required.",403);
  if(staffAction&&role.kind!=="staff")return fail("Staff sign-in required.",403);
  if(!PUBLIC_ACTIONS.has(action)&&!isAdminAction(action)&&!isStaffAction(action))return fail("Unknown action.");
  if(!deps.db)return fail("The calendar is temporarily unavailable.",503);
  if(deps.limit&&!await deps.limit(action))return fail("Too many requests. Please wait a minute and try again.",429);
  if(deps.turnstile&&(action==="book"||action==="join-waitlist")&&!(typeof p.turnstileToken==="string"&&p.turnstileToken.length>0&&p.turnstileToken.length<=2048&&await deps.turnstile.verify(p.turnstileToken)))return fail("The security check failed. Please try again.",403);
  const scope=admin||staffAction?undefined:{tokens:[p.token,p.rebookToken]};
  if(p.action==="lookup-booking")return lookupBooking(await syncedStudio(deps.db,scope),p.token);
  if(p.action==="lookup-waitlist")return lookupWait(await syncedStudio(deps.db,scope),p.token);
  if(action==="reschedule-options"){
   const state=await syncedStudio(deps.db,scope),b=state.bookings.find(x=>validToken(p.token)&&x.token===p.token);
   if(!b)return fail("Booking not found.",404);
   const now=new Date(),st=state.staff.find(x=>x.id===b.staffId);
   if(b.status!=="confirmed"||zonedStart(b.date,b.start,state.timezone)<=now.getTime()||!st)return fail("This booking cannot be rescheduled.",409);
   if(!validDate(p.date))return fail("Choose a valid date.");
   return json({date:p.date,staffId:b.staffId,times:slots(state,st,p.date,b.services,b.id,now).filter(start=>p.date!==b.date||start!==b.start)});
  }
  const result=await mutateStudio<unknown>(deps.db,s=>{
   if((admin&&!canAdminAction(role,action,s,p))||(staffAction&&!canStaffAction(role,action,s,p)))return fail("Permission denied.",403);
 switch(staffAction?"admin-"+action.slice(6):action){
 case "book":{
 const sv=selectedServices(s,p.services),staff=s.staff.find(x=>x.id===p.staffId);
 if(!sv.length||!staff||!validDate(p.date)||!int(p.start,0,1439))return fail("Choose valid services, technician and time.");
 if(!slots(s,staff,p.date,sv).includes(p.start))return fail("That time is no longer available. Please choose another.",409);
 const previous=p.reuseContact===true&&validToken(p.rebookToken)?s.bookings.find(b=>b.token===p.rebookToken):undefined;if(p.reuseContact===true&&!previous)return fail("Booking not found.",404);
 const c=contact(p,previous);if(!c)return fail("Please enter your name, email and phone. Use international format (+34…) for WhatsApp.");
 const source=previous?"rebook":p.source==="instagram"?"instagram":"online";
 return bookingView(makeBooking(s,staff,p.date,p.start,sv,c,source))
 }
 case "join-waitlist":{
 const sv=selectedServices(s,p.services),c=contact(p),n=localNow(s.timezone),staffId=p.staffId==="any"?"any":s.staff.find(x=>x.id===p.staffId&&x.active)?.id;
 if(!sv.length||!c||!staffId||!validDate(p.from)||!validDate(p.until)||p.from<n.date||p.until<p.from||p.until>addDays(n.date,90)||p.until>addDays(p.from,30)||!["any","am","pm"].includes(p.period))return fail("Please select valid dates, services and contact details.");
 if(firstMatchingSlot(s,sv,staffId,p.from,p.until,p.period))return fail("Matching appointments are available. Choose an available time instead.",409);
 if(s.waitlist.some(w=>["waiting","offered"].includes(w.status)&&customerKey(w.email)===customerKey(c.email)&&w.from===p.from&&w.until===p.until&&w.services.slice().sort().join()===sv.map(x=>x.id).sort().join()))return fail("Unable to join this waiting list. Review your details or contact the salon.",409);
 const w:WaitEntry={id:uid(),token:uid(),name:c.name,email:c.email,phone:c.phone,lang:c.lang,services:sv.map(x=>x.id),staffId,from:p.from,until:p.until,period:p.period,whatsappOptIn:c.whatsappOptIn,created:new Date().toISOString(),status:"waiting"};s.waitlist.push(w);return ()=>waitView(w,s)
 }
 case "accept-offer":{
 const w=s.waitlist.find(x=>validToken(p.token)&&x.token===p.token),o=w?.offer;if(!w||w.status!=="offered"||!o||Date.parse(o.expires)<=Date.now())return fail("This offer has expired or is no longer available.",409);
 const st=s.staff.find(x=>x.id===o.staffId),sv=selectedServices(s,w.services);if(!st||sv.length!==w.services.length||!slots(s,st,o.date,sv,undefined,new Date(),w.id,0).includes(o.start))return fail("This offer has expired or is no longer available.",409);
 const b=makeBooking(s,st,o.date,o.start,sv,{name:w.name,email:w.email,phone:w.phone,lang:w.lang,whatsappOptIn:w.whatsappOptIn,notes:""},"waitlist");w.status="booked";w.bookingToken=b.token;return bookingView(b)
 }
 case "withdraw-waitlist":{const w=s.waitlist.find(x=>validToken(p.token)&&x.token===p.token);if(!w)return fail("Waiting list request not found.",404);if(!["waiting","offered"].includes(w.status))return fail("This request is no longer active.");w.status="withdrawn";return ()=>waitView(w,s)}
 case "cancel-customer":{const b=s.bookings.find(x=>validToken(p.token)&&x.token===p.token);if(!b)return fail("Booking not found.",404);if(b.status!=="confirmed")return fail("This booking cannot be cancelled.");const now=localNow(s.timezone);if(b.date<now.date||(b.date===now.date&&b.start<=now.minute))return fail("Past appointments cannot be cancelled.");b.status="cancelled";return bookingView(b)}
 case "reschedule-customer":{
 const b=s.bookings.find(x=>validToken(p.token)&&x.token===p.token);if(!b)return fail("Booking not found.",404);
 const now=new Date(),st=s.staff.find(x=>x.id===b.staffId);
 if(b.status!=="confirmed"||zonedStart(b.date,b.start,s.timezone)<=now.getTime()||!st)return fail("This booking cannot be rescheduled.",409);
 if(!validDate(p.date)||!int(p.start,0,1439))return fail("Choose a valid date and time.");
 if(p.date===b.date&&p.start===b.start)return fail("Choose a different appointment time.",409);
 if(!slots(s,st,p.date,b.services,b.id,now).includes(p.start))return fail("That time is no longer available. Please choose another.",409);
 b.date=p.date;b.start=p.start;b.end=p.start+b.services.reduce((n,x)=>n+x.duration,0);b.busyEnd=b.end+st.buffer;
 return bookingView(b);
 }
 case "admin-closure":{
 const staffId=p.staffId==="all"?"all":s.staff.find(x=>x.id===p.staffId)?.id,n=localNow(s.timezone);
 if(!staffId||!validDate(p.from)||!validDate(p.until)||p.from<n.date||p.until<p.from||p.until>addDays(p.from,365)||!["holiday","day-off"].includes(p.kind))return fail("Choose a valid closure range.");
 if(s.bookings.some(b=>b.status==="confirmed"&&(staffId==="all"||b.staffId===staffId)&&b.date>=p.from&&b.date<=p.until))return fail("This date range contains confirmed appointments. Reschedule or cancel them first.",409);
 if(s.closures.some(c=>(staffId==="all"||c.staffId==="all"||c.staffId===staffId)&&c.from<=p.until&&p.from<=c.until))return fail("This date range overlaps an existing closure.",409);
 const closure:Closure={id:uid(),staffId,from:p.from,until:p.until,kind:p.kind,reason:clean(p.reason)|| (p.kind==="holiday"?"Holiday":"Day off")};s.closures.push(closure);return ()=>operatorView(s,role);
 }
 case "admin-unclosure":{const c=s.closures.find(x=>x.id===p.id);if(!c)return fail("Closure not found.",404);s.closures=s.closures.filter(x=>x.id!==c.id);return ()=>operatorView(s,role)}
 case "admin-status":{const b=s.bookings.find(x=>x.id===p.id);if(!b||!["cancelled","completed","no-show"].includes(p.status))return fail("Invalid appointment.");if(b.status!=="confirmed")return fail("Only confirmed appointments can be updated.");b.status=p.status;return ()=>operatorView(s,role)}
 case "admin-reschedule":{const b=s.bookings.find(x=>x.id===p.id),staff=s.staff.find(x=>x.id===p.staffId);if(!b||b.status!=="confirmed"||!staff||!validDate(p.date)||!int(p.start,0,1439))return fail("Invalid appointment.");if(!slots(s,staff,p.date,b.services,b.id).includes(p.start))return fail("This time is unavailable.",409);b.staffId=staff.id;b.date=p.date;b.start=p.start;b.end=p.start+b.services.reduce((n,x)=>n+x.duration,0);b.busyEnd=b.end+staff.buffer;return ()=>operatorView(s,role)}
 case "admin-block":{const staff=s.staff.find(x=>x.id===p.staffId);if(!staff||!validDate(p.date)||!int(p.start,0,1439)||!int(p.end,1,1440)||p.end<=p.start)return fail("Select a valid time range.");if(s.bookings.some(b=>b.staffId===staff.id&&b.date===p.date&&b.status!=="cancelled"&&overlaps(b.start,b.busyEnd,p.start,p.end))||s.blocks.some(b=>b.staffId===staff.id&&b.date===p.date&&overlaps(b.start,b.end,p.start,p.end))||activeOffers(s).some(w=>w.offer!.staffId===staff.id&&w.offer!.date===p.date&&overlaps(w.offer!.start,w.offer!.busyEnd,p.start,p.end)))return fail("This overlaps an appointment, preparation buffer or waiting list offer.",409);s.blocks.push({id:uid(),staffId:staff.id,date:p.date,start:p.start,end:p.end,reason:clean(p.reason)||"Unavailable"});return ()=>operatorView(s,role)}
 case "admin-unblock":{s.blocks=s.blocks.filter(b=>b.id!==p.id);return ()=>operatorView(s,role)}
 case "admin-service":{const mode=p.priceMode==="consultation"?"consultation":p.priceMode==="from"?"from":"fixed";const x:Service={id:clean(p.id)||uid(),name:clean(p.name),es:clean(p.es),category:clean(p.category)||"Extras",duration:mode==="consultation"?0:p.duration,price:mode==="consultation"?0:p.price,active:p.active===true,priceMode:mode,durationProvisional:mode!=="consultation"&&p.durationProvisional===true};if(!x.name||!int(x.duration,mode==="consultation"?0:15,480)||!Number.isFinite(x.price)||x.price<0||x.price>5000)return fail("Enter a valid service name, duration and price.");x.es=x.es||x.name;const pos=s.services.findIndex(y=>y.id===x.id);if(pos<0)s.services.push(x);else s.services[pos]=x;return ()=>operatorView(s,role)}
 case "admin-staff":{const x:Staff={id:clean(p.id)||uid(),name:clean(p.name),buffer:p.buffer,days:Array.isArray(p.days)?p.days:[],start:p.start,end:p.end,lunchStart:p.lunchStart,lunchEnd:p.lunchEnd,active:p.active===true,services:Array.isArray(p.services)?p.services:[]};
 if(!x.name||!int(x.buffer,0,120)||!int(x.start,0,1439)||!int(x.end,1,1440)||x.start>=x.end||!x.days.every(d=>int(d,0,6))||!int(x.lunchStart,0,1440)||!int(x.lunchEnd,0,1440)||x.lunchEnd<x.lunchStart||!x.services.every(id=>s.services.some(y=>y.id===id)))return fail("Enter valid working hours and break settings.");const pos=s.staff.findIndex(y=>y.id===x.id);if(pos<0)s.staff.push(x);else s.staff[pos]=x;return ()=>operatorView(s,role)}
 case "admin-settings":{const name=clean(p.name);if(!name)return fail("Enter a studio name.");s.name=name;return ()=>operatorView(s,role)}
 case "admin-business":{const email=clean(p.email);if(email&&!isEmail(email))return fail("Enter a valid email address.");if(!RETENTION_CHOICES.includes(p.retentionMonths))return fail("Choose how long to keep client data.");s.business={legalName:clean(p.legalName),taxId:clean(p.taxId,40),address:clean(p.address,300),email};s.retentionMonths=p.retentionMonths;return ()=>operatorView(s,role)}
 case "admin-erase-customer":{const key=customerKey(clean(p.email)),now=Date.now();if(!key||![...s.bookings,...s.waitlist].some(x=>customerKey(x.email)===key))return fail("Customer not found.",404);if(s.bookings.some(b=>customerKey(b.email)===key&&b.status==="confirmed"&&zonedStart(b.date,b.end,s.timezone)>now))return fail("This client has an upcoming appointment. Cancel it first.",409);eraseCustomer(s,key);return ()=>operatorView(s,role)}
 case "admin-customer-note":{const key=customerKey(clean(p.email));if(!s.bookings.some(b=>customerKey(b.email)===key))return fail("Customer not found.",404);s.customerNotes[key]=clean(p.notes,1000);return ()=>operatorView(s,role)}
 case "admin-withdraw-waitlist":{const w=s.waitlist.find(x=>x.id===p.id);if(!w||!["waiting","offered"].includes(w.status))return fail("This request is no longer active.");w.status="withdrawn";return ()=>operatorView(s,role)}
 case "admin-message-sent":{const m=messageQueue(s).find(x=>x.key===p.key);if(!m||!m.due||m.delivery==="accepted"||m.delivery==="sending")return fail("This message is no longer due.",409);if(p.undo===true)delete s.sentMessages[m.key];else s.sentMessages[m.key]=new Date().toISOString();return ()=>operatorView(s,role)}
 default:return fail("Unknown action.");
 }
  },scope);
  return result instanceof Response?result:json(result);
 }catch(e){if(e instanceof CalendarBusy||overlapError(e))return fail("Calendar changed. Please retry.",409);console.error("Calendar write failed");return fail("Could not save. Please try again.",503)}}
 return {GET,POST}
}
