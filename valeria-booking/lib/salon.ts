import {retentionMonths} from "./privacy.ts";
export type Service={id:string;name:string;es:string;category:string;duration:number;price:number;active:boolean;priceMode?:"fixed"|"from"|"consultation";durationProvisional?:boolean};
export type Staff={id:string;name:string;buffer:number;days:number[];start:number;end:number;lunchStart:number;lunchEnd:number;active:boolean;services:string[]};
export type Booking={id:string;code:string;token:string;staffId:string;date:string;start:number;end:number;busyEnd:number;services:Service[];price:number;name:string;email:string;phone:string;notes:string;status:"confirmed"|"cancelled"|"completed"|"no-show";created:string;lang?:"en"|"es";whatsappOptIn?:boolean;source?:string};
export type Block={id:string;staffId:string;date:string;start:number;end:number;reason:string};
export type Closure={id:string;staffId:string;from:string;until:string;kind:"holiday"|"day-off";reason:string};
export type Offer={offeredAt?:string;staffId:string;date:string;start:number;end:number;busyEnd:number;expires:string;services:Service[];price:number};
export type WaitEntry={id:string;token:string;name:string;email:string;phone:string;lang:"en"|"es";services:string[];staffId:string;from:string;until:string;period:"any"|"am"|"pm";whatsappOptIn:boolean;created:string;status:"waiting"|"offered"|"booked"|"withdrawn"|"expired";offer?:Offer;bookingToken?:string};
export type DeliveryAttempt={status:"sending"|"accepted"|"failed"|"uncertain";at:string;providerId?:string};
export type Business={legalName:string;taxId:string;address:string;email:string};
export type State={configurationVersion?:number;business?:Business;retentionMonths?:number;name:string;timezone:string;currency:string;services:Service[];staff:Staff[];bookings:Booking[];blocks:Block[];closures:Closure[];waitlist:WaitEntry[];customerNotes:Record<string,string>;sentMessages:Record<string,string>;deliveryAttempts:Record<string,DeliveryAttempt>};
export type BusyInterval={staffId:string;date:string;start:number;end:number};
export type PublicState=Pick<State,"name"|"timezone"|"currency"|"services"|"staff">&{busy:BusyInterval[];business:Business;retentionMonths:number;turnstileSiteKey?:string};
export const legacyDefaultState:State={name:"Bloom Studio",timezone:"Europe/Madrid",currency:"EUR",services:[
{id:"gel",name:"Gel manicure",es:"Manicura semipermanente",category:"Hands",duration:45,price:25,active:true},
{id:"classic",name:"Classic manicure",es:"Manicura clásica",category:"Hands",duration:30,price:18,active:true},
{id:"pedicure",name:"Spa pedicure",es:"Pedicura spa",category:"Feet",duration:60,price:35,active:true},
{id:"acrylic",name:"Acrylic extensions",es:"Uñas acrílicas",category:"Extensions",duration:90,price:45,active:true},
{id:"infill",name:"Acrylic infill",es:"Relleno acrílico",category:"Extensions",duration:60,price:30,active:true},
{id:"removal",name:"Gel removal",es:"Retirada de gel",category:"Extras",duration:15,price:10,active:true}],
staff:[{id:"valerie",name:"Valerie",buffer:15,days:[1,2,3,4,5,6],start:540,end:1080,lunchStart:780,lunchEnd:840,active:true,services:[]}],bookings:[],blocks:[],closures:[],waitlist:[],customerNotes:{},sentMessages:{},deliveryAttempts:{}};
// Valeria's supplied catalogue. Durations are provisional for private testing only.
const treatment=(id:string,name:string,es:string,category:string,duration:number,price:number,priceMode:Service["priceMode"]="fixed"):Service=>({id:"vbs-"+id,name,es,category,duration,price,priceMode,active:true,durationProvisional:priceMode!=="consultation"});
export const valeriaServices:Service[]=[
 treatment("classic-manicure","Classic Manicure","Manicura clásica","Hands",45,35),
 treatment("shellac-manicure","Shellac Manicure","Manicura Shellac","Hands",60,35),
 treatment("gel-infill","Gel Infill","Relleno de gel","Hands",90,45,"from"),
 treatment("gel-extensions","Gel Extensions","Extensiones de gel","Hands",120,55,"from"),
 treatment("shellac-removal","Shellac Removal","Retirada de Shellac","Hands",30,8,"from"),
 treatment("nail-repair","Nail Repair","Reparación de uña","Hands",15,3),
 treatment("nail-art","Nail Art","Decoración de uñas","Hands",0,0,"consultation"),
 treatment("normal-pedicure","Full Normal Pedicure","Pedicura completa tradicional","Feet",60,45),
 treatment("shellac-pedicure","Full Shellac Pedicure","Pedicura completa Shellac","Feet",75,45),
 treatment("eyebrow-shaping","Eyebrow Shaping","Diseño de cejas","Waxing",15,15),
 treatment("upper-lip","Upper Lip Waxing","Depilación de labio superior","Waxing",15,7),
 treatment("chin","Chin Waxing","Depilación de mentón","Waxing",15,7),
 treatment("full-face","Full Face Waxing","Depilación facial completa","Waxing",30,18),
 treatment("underarm","Underarm Waxing","Depilación de axilas","Waxing",15,15),
 treatment("full-arm","Full Arm Waxing","Depilación de brazos completos","Waxing",30,30),
 treatment("half-arm","Half Arm Waxing","Depilación de medios brazos","Waxing",30,18),
 treatment("full-leg","Full Leg Waxing","Depilación de piernas completas","Waxing",60,40),
 treatment("half-leg","Half Leg Waxing","Depilación de medias piernas","Waxing",30,20),
 treatment("bikini","Bikini Line Waxing","Depilación de ingles","Waxing",30,20),
 treatment("brazilian","Brazilian Waxing","Depilación brasileña","Waxing",45,40),
 treatment("back","Full Back Waxing","Depilación de espalda completa","Waxing",45,30,"from"),
 treatment("chest","Chest Waxing","Depilación de pecho","Waxing",30,25,"from"),
 treatment("korean-lash-lift","Korean Lash Lift","Lifting de pestañas coreano","Eyes",75,50),
 treatment("brow-lamination","Eyebrow Lamination & Tint","Laminado y tinte de cejas","Eyes",60,50),
 treatment("brow-tint","Eyebrow Tint","Tinte de cejas","Eyes",30,20),
 treatment("lash-tint","Eyelash Tint","Tinte de pestañas","Eyes",30,15),
];
export const BOOKING_CONFIGURATION_VERSION=4;
export const bookable=(s:Service)=>s.active&&s.priceMode!=="consultation";
export const hasStartingPrice=(services:Service[])=>services.some(s=>s.priceMode==="from");
export function configureValeria(s:State,now=new Date()):State {
 if((s.configurationVersion??0)>=BOOKING_CONFIGURATION_VERSION)return s;
 // Version 4 removes Valeria's preparation buffer without resetting any later catalogue or schedule edits.
 if((s.configurationVersion??0)>=3){
  const ids=new Set(s.staff.filter(x=>x.name.trim().toLowerCase()==="valeria"||x.id==="valerie").map(x=>x.id));
  const today=localNow(s.timezone,now).date;
  return {...s,configurationVersion:BOOKING_CONFIGURATION_VERSION,
   staff:s.staff.map(x=>ids.has(x.id)?{...x,buffer:0}:x),
   bookings:s.bookings.map(b=>ids.has(b.staffId)&&b.date>=today?{...b,busyEnd:b.end}:b),
   waitlist:s.waitlist.map(w=>w.status==="offered"&&w.offer&&ids.has(w.offer.staffId)?{...w,offer:{...w.offer,busyEnd:w.offer.end}}:w)};
 }
 // Preserve existing IDs and references; hide the old catalogue and inactive profiles.
 const technician=s.staff.find(x=>x.name.trim().toLowerCase()==="valeria")??s.staff.find(x=>x.id==="valerie");
 const valeria:Staff={id:technician?.id??"valeria",name:"Valeria",buffer:0,days:[1,2,3,4,5],start:600,end:1080,lunchStart:780,lunchEnd:780,active:true,services:[]};
 const old=s.services.filter(x=>!valeriaServices.some(v=>v.id===x.id)).map(x=>({...x,active:false}));
 return configureValeria({...s,configurationVersion:3,name:"Valeria Beauty Space",timezone:"Europe/Madrid",currency:"EUR",services:[...valeriaServices.map(x=>({...x})),...old],staff:[valeria,...s.staff.filter(x=>x.id!==valeria.id).map(x=>({...x,active:false}))]},now);
}
export const uid=()=>crypto.randomUUID();
export const fmt=(m:number)=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
export const parseTime=(s:string)=>{const [h,m]=s.split(":").map(Number);return h*60+m};
export const localNow=(tz="Europe/Madrid",now=new Date())=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now).map(p=>[p.type,p.value]));return {date:p.year+"-"+p.month+"-"+p.day,minute:Number(p.hour)*60+Number(p.minute)}};
export const defaultState:State=configureValeria(legacyDefaultState);
export const addDays=(d:string,n:number)=>{const x=new Date(d+"T12:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
export const dayOf=(d:string)=>new Date(d+"T12:00:00Z").getUTCDay();
export const dateLabel=(d:string,lang="en",opts:Intl.DateTimeFormatOptions={weekday:"long",month:"long",day:"numeric"})=>new Intl.DateTimeFormat(lang==="es"?"es-ES":"en-GB",{...opts,timeZone:"UTC"}).format(new Date(d+"T12:00:00Z"));
export const overlaps=(a:number,b:number,c:number,d:number)=>a<d&&c<b;
export function eligible(staff:Staff,ids:string[]){return staff.active&&ids.every(id=>staff.services.length===0||staff.services.includes(id))}
export function isClosed(state:State,staffId:string,date:string){return (state.closures??[]).some(c=>(c.staffId==="all"||c.staffId===staffId)&&c.from<=date&&date<=c.until)}
export function slots(state:PublicState|State,staff:Staff,date:string,services:Service[],ignore?:string,now=new Date(),ignoreHold?:string,leadMinutes=15){
 const n=localNow(state.timezone,now),duration=services.reduce((a,s)=>a+s.duration,0);
 if(!duration||services.some(s=>s.priceMode==="consultation")||date<n.date||date>addDays(n.date,90)||!staff.days.includes(dayOf(date))||("closures" in state&&isClosed(state,staff.id,date))||!eligible(staff,services.map(s=>s.id)))return [];
 const taken=busyIntervals(state,now,ignore,ignoreHold).filter(b=>b.staffId===staff.id&&b.date===date).map(b=>[b.start,b.end]);
 if(staff.lunchEnd>staff.lunchStart)taken.push([staff.lunchStart,staff.lunchEnd]);
 const res:number[]=[];for(let start=Math.ceil(staff.start/15)*15;start+duration+staff.buffer<=staff.end;start+=15){if(date===n.date&&zonedStart(date,start,state.timezone)<=now.getTime()+leadMinutes*60000)continue;if(!taken.some(([a,b])=>overlaps(start,start+duration+staff.buffer,a,b)))res.push(start)}return res;
}
export function activeOffers(s:State,now=new Date()){return (s.waitlist||[]).filter(w=>w.status==="offered"&&w.offer&&Date.parse(w.offer.expires)>now.getTime())}
export function normalizeState(s:State):State{return {...s,waitlist:s.waitlist??[],closures:s.closures??[],customerNotes:s.customerNotes??{},sentMessages:s.sentMessages??{},deliveryAttempts:s.deliveryAttempts??{}}}
// DOM/client availability gets only anonymous intervals. The full State stays server-side.
export function busyIntervals(s:State|PublicState,now=new Date(),ignoreBooking?:string,ignoreHold?:string):BusyInterval[]{
 if("busy" in s)return s.busy;
 return [...s.bookings.filter(b=>b.status!=="cancelled"&&b.id!==ignoreBooking).map(({staffId,date,start,busyEnd})=>({staffId,date,start,end:busyEnd})),
 ...s.blocks.map(({staffId,date,start,end})=>({staffId,date,start,end})),
 ...activeOffers(s,now).filter(w=>w.id!==ignoreHold).map(w=>({staffId:w.offer!.staffId,date:w.offer!.date,start:w.offer!.start,end:w.offer!.busyEnd}))];
}
export function publicServices(services:Service[]):Service[]{return services.map(({id,name,es,category,duration,price,active,priceMode,durationProvisional})=>({id,name,es,category,duration,price,active,priceMode,durationProvisional}))}
export function publicState(s:State,now=new Date()):PublicState{
 const today=localNow(s.timezone,now).date, staff=s.staff.filter(x=>x.active).map(({id,name,buffer,days,start,end,lunchStart,lunchEnd,active,services})=>({id,name,buffer,days,start,end,lunchStart,lunchEnd,active,services}));
 const ids=new Set(staff.map(x=>x.id)),closureBusy:BusyInterval[]=[];
 for(let i=0;i<=90;i++){const date=addDays(today,i);for(const st of staff)if(isClosed(s,st.id,date))closureBusy.push({staffId:st.id,date,start:0,end:1440})}
 const sorted=[...busyIntervals(s,now),...closureBusy].filter(b=>ids.has(b.staffId)&&b.date>=today&&b.date<=addDays(today,90)).sort((a,b)=>a.staffId.localeCompare(b.staffId)||a.date.localeCompare(b.date)||a.start-b.start||a.end-b.end),busy:BusyInterval[]=[];
 // Merge adjacent and overlapping intervals to avoid leaking individual appointment boundaries or types.
 for(const b of sorted){const last=busy.at(-1);if(last&&last.staffId===b.staffId&&last.date===b.date&&b.start<=last.end)last.end=Math.max(last.end,b.end);else busy.push({...b})}
 return {name:s.name,timezone:s.timezone,currency:s.currency,services:publicServices(s.services.filter(x=>x.active)),staff,busy,business:{legalName:s.business?.legalName??"",taxId:s.business?.taxId??"",address:s.business?.address??"",email:s.business?.email??""},retentionMonths:retentionMonths(s)};
}
// Capability-protected receipts disclose only the booking's own essential details, not contact PII.
export function bookingView(b:Booking){return {id:b.id,code:b.code,token:b.token,staffId:b.staffId,date:b.date,start:b.start,end:b.end,services:publicServices(b.services),price:b.price,status:b.status,whatsappOptIn:b.whatsappOptIn===true}}

export function nextSlots(s:PublicState|State,ids:string[],staffId:string,now=new Date()){
 const services=s.services.filter(x=>ids.includes(x.id)&&bookable(x)), today=localNow(s.timezone,now).date;const result:{date:string;staffId:string;start:number}[]=[];
 if(services.length!==ids.length||!ids.length)return result;
 for(let i=0;i<=90&&result.length<4;i++){const date=addDays(today,i);const daily=s.staff.filter(t=>staffId==="any"||t.id===staffId).flatMap(t=>slots(s,t,date,services,undefined,now).map(start=>({date,staffId:t.id,start}))).sort((a,b)=>a.start-b.start);result.push(...daily.slice(0,4-result.length))}return result;
}

export const cleanPhone=(p:string)=>p.replace(/[ ()-]/g,"").replace(/^00/,"+");
export const internationalPhone=(p:string)=>/^\+[1-9]\d{7,14}$/.test(cleanPhone(p));
export const customerKey=(email:string)=>email.trim().toLowerCase();
export function zonedStart(date:string,start:number,tz:string){
 const wall=Date.parse(date+"T00:00:00Z")+start*60000;let guess=wall;
 for(let i=0;i<3;i++){const p=localNow(tz,new Date(guess));const represented=Date.parse(p.date+"T00:00:00Z")+p.minute*60000;guess+=wall-represented}return guess;
}
type Candidate={date:string;staffId:string;start:number;score:number};
export function rankedSlots(s:State|PublicState,ids:string[],staffId:string,from:string,days=7,now=new Date()):Candidate[]{
 const sv=s.services.filter(x=>ids.includes(x.id)&&bookable(x));if(!ids.length||sv.length!==ids.length)return [];
 const dur=sv.reduce((a,x)=>a+x.duration,0),out:Candidate[]=[];
 for(let i=0;i<days;i++){const date=addDays(from,i);
  for(const st of s.staff.filter(x=>staffId==="any"||x.id===staffId)){
   const intervals=[[st.start,st.start],[st.end,st.end],...busyIntervals(s,now).filter(b=>b.staffId===st.id&&b.date===date).map(b=>[b.start,b.end])];
   if(st.lunchEnd>st.lunchStart)intervals.push([st.lunchStart,st.lunchEnd]);
   for(const start of slots(s,st,date,sv,undefined,now)){const end=start+dur+st.buffer,left=Math.max(st.start,...intervals.filter(a=>a[1]<=start).map(a=>a[1])),right=Math.min(st.end,...intervals.filter(a=>a[0]>=end).map(a=>a[0]));const gaps=[start-left,right-end];
    const fragments=gaps.reduce((a,g)=>a+(g>0&&g<45?1:0),0),touches=gaps.filter(g=>g===0).length;
    out.push({date,staffId:st.id,start,score:fragments*200-touches*30+i*3+Math.min(...gaps)/60});
   }
  }
 }return out.sort((a,b)=>a.score-b.score||a.date.localeCompare(b.date)||a.start-b.start||a.staffId.localeCompare(b.staffId));
}
// Opening-time clock: weekly schedule, recurring break, closures and manual time blocks.
// Customer appointments do not close the salon. Calculate in absolute time to handle DST.
export function openSegments(s:State,st:Staff,date:string):[number,number][] {
 if(!st.active||!st.days.includes(dayOf(date))||isClosed(s,st.id,date))return [];
 let segments:[number,number][]=[[st.start,st.end]];
 const unavailable=[...(st.lunchEnd>st.lunchStart?[[st.lunchStart,st.lunchEnd]]:[]),...s.blocks.filter(b=>b.staffId===st.id&&b.date===date).map(b=>[b.start,b.end])];
 for(const [a,b] of unavailable)segments=segments.flatMap(([l,r])=>!overlaps(l,r,a,b)?[[l,r]]:([[l,Math.min(r,a)],[Math.max(l,b),r]] as [number,number][]).filter(([x,y])=>x<y));
 return segments;
}
export function workingDeadline(s:State,st:Staff,from:Date,minutes=120):number|null{
 let remaining=minutes*60000;const first=localNow(s.timezone,from).date;
 for(let i=0;i<=366;i++){const date=addDays(first,i);for(const [a,b] of openSegments(s,st,date)){
  const start=Math.max(from.getTime(),zonedStart(date,a,s.timezone)),end=zonedStart(date,b,s.timezone);
  if(end<=start)continue;if(end-start>=remaining)return start+remaining;remaining-=end-start;
 }}return null;
}
export function offerDeadline(s:State,st:Staff,offeredAt:Date,date:string,start:number){
 // Never hold past the appointment itself. A near-term opening can have a shorter hold.
 return Math.min(workingDeadline(s,st,offeredAt,120)??Infinity,zonedStart(date,start,s.timezone));
}
export type WaitPeriod="any"|"am"|"pm";
export const matchesPeriod=(start:number,period:WaitPeriod)=>period==="am"?start<720:period==="pm"?start>=720:true;
export function firstMatchingSlot(s:State|PublicState,sv:Service[],staffId:string,from:string,until:string,period:WaitPeriod,now=new Date(),minLead=15):Candidate|undefined{
 const today=localNow(s.timezone,now).date,begin=from<today?today:from;
 const days=Math.min(31,Math.round((Date.parse(until)-Date.parse(begin))/86400000)+1);
 if(!sv.length||!Number.isFinite(days)||days<1)return undefined;
 for(let i=0;i<days;i++){const date=addDays(begin,i),found=s.staff.filter(st=>staffId==="any"||staffId===st.id).flatMap(st=>slots(s,st,date,sv,undefined,now,undefined,minLead).filter(t=>matchesPeriod(t,period)).map(start=>({date,staffId:st.id,start,score:0}))).sort((a,b)=>a.start-b.start||a.staffId.localeCompare(b.staffId))[0];if(found)return found}
 return undefined;
}
export function reconcileWaitlist(s:State,now=new Date()){
 let changed=false;const today=localNow(s.timezone,now).date;
 for(const w of s.waitlist){
  if(w.status==="offered"&&w.offer){
   const o=w.offer,st=s.staff.find(x=>x.id===o.staffId),sv=s.services.filter(x=>w.services.includes(x.id)&&bookable(x));
   if(Date.parse(o.expires)<=now.getTime()){w.status="expired";changed=true}
   else if(!st||sv.length!==w.services.length||sv.reduce((a,x)=>a+x.duration,0)!==o.end-o.start||sv.reduce((a,x)=>a+x.price,0)!==o.price||hasStartingPrice(sv)!==hasStartingPrice(o.services)||!slots(s,st,o.date,sv,undefined,now,w.id,0).includes(o.start)||o.busyEnd!==o.end+st.buffer){w.status="waiting";delete w.offer;changed=true}
   else{
    // Existing unexpired legacy offers get the new clock from their first reconciliation.
    const offeredAt=o.offeredAt??now.toISOString(),deadline=offerDeadline(s,st,new Date(offeredAt),o.date,o.start);
    if(deadline<=now.getTime()){w.status="expired";changed=true}
    else if(o.offeredAt!==offeredAt||o.expires!==new Date(deadline).toISOString()){o.offeredAt=offeredAt;o.expires=new Date(deadline).toISOString();changed=true}
   }
  }
  if(w.status==="waiting"&&w.until<today){w.status="expired";changed=true}
 }
 for(const w of [...s.waitlist].sort((a,b)=>a.created.localeCompare(b.created))){
  if(w.status!=="waiting")continue;
  const sv=s.services.filter(x=>w.services.includes(x.id)&&bookable(x));if(sv.length!==w.services.length)continue;
  // Only release-matched openings get offers; keep the queue FIFO. No new request can join while a matching regular slot is free.
  const found=firstMatchingSlot(s,sv,w.staffId,w.from,w.until,w.period,now,15);
  if(!found)continue;
  const st=s.staff.find(x=>x.id===found.staffId)!,end=found.start+sv.reduce((a,x)=>a+x.duration,0),expires=offerDeadline(s,st,now,found.date,found.start);
  if(expires<=now.getTime())continue;
  w.offer={staffId:st.id,date:found.date,start:found.start,end,busyEnd:end+st.buffer,offeredAt:now.toISOString(),expires:new Date(expires).toISOString(),services:sv.map(x=>({...x})),price:sv.reduce((a,x)=>a+x.price,0)};w.status="offered";changed=true;
 }
 return changed;
}
export function waitView(w:WaitEntry,s:State){return {token:w.token,status:w.status,from:w.from,until:w.until,period:w.period,services:publicServices(s.services.filter(x=>w.services.includes(x.id))),offer:w.status==="offered"&&w.offer?{staffId:w.offer.staffId,date:w.offer.date,start:w.offer.start,end:w.offer.end,busyEnd:w.offer.busyEnd,expires:w.offer.expires,services:publicServices(w.offer.services),price:w.offer.price}:undefined,bookingToken:w.status==="booked"?w.bookingToken:undefined}}
export type Message={key:string;kind:"reminder"|"offer";name:string;phone:string;lang:"en"|"es";date:string;start:number;staffId:string;token:string;due:boolean;sentAt?:string;expires?:string;delivery?:DeliveryAttempt["status"]};
export function messageQueue(s:State,now=new Date()):Message[]{
 const reminders=s.bookings.filter(b=>b.status==="confirmed"&&b.whatsappOptIn&&internationalPhone(b.phone)&&zonedStart(b.date,b.start,s.timezone)>now.getTime()).map(b=>{const key="reminder:"+b.id+":"+b.date+":"+b.start+":"+b.staffId;return {key,kind:"reminder" as const,name:b.name,phone:cleanPhone(b.phone),lang:b.lang??"en",date:b.date,start:b.start,staffId:b.staffId,token:b.token,due:zonedStart(b.date,b.start,s.timezone)-now.getTime()<=24*3600000,sentAt:s.sentMessages[key]}});
 const offers=activeOffers(s,now).filter(w=>w.whatsappOptIn&&internationalPhone(w.phone)).map(w=>{const o=w.offer!,key="offer:"+w.id+":"+o.expires;return {key,kind:"offer" as const,name:w.name,phone:cleanPhone(w.phone),lang:w.lang,date:o.date,start:o.start,staffId:o.staffId,token:w.token,due:true,sentAt:s.sentMessages[key],expires:o.expires}});
 return [...offers,...reminders].map(m=>{const a=s.deliveryAttempts?.[m.key];return {...m,delivery:a?.status,sentAt:m.sentAt||(a?.status==="accepted"?a.at:undefined)}}).sort((a,b)=>Number(!!a.sentAt)-Number(!!b.sentAt)||Number(b.due)-Number(a.due)||a.date.localeCompare(b.date)||a.start-b.start);
}
export function messageText(m:Message,s:State,origin:string){
 const date=dateLabel(m.date,m.lang),time=fmt(m.start),tech=s.staff.find(x=>x.id===m.staffId)?.name||s.name,link=origin+"?booking=1#"+(m.kind==="offer"?"wait=":"manage=")+encodeURIComponent(m.token);
 if(m.kind==="offer")return m.lang==="es"?`Hola ${m.name}, tenemos una cita disponible en ${s.name} el ${date} a las ${time} con ${tech}. La reserva temporal dura hasta 2 horas de apertura o hasta el inicio de la cita, lo que ocurra primero. Confirma aquí: ${link}`:`Hi ${m.name}, an appointment is available at ${s.name} on ${date} at ${time} with ${tech}. Your temporary hold lasts up to 2 opening hours or until the appointment starts, whichever comes first. Confirm here: ${link}`;
 return m.lang==="es"?`Hola ${m.name}, te recordamos tu cita en ${s.name} el ${date} a las ${time} con ${tech}. Gestiona tu cita aquí: ${link}`:`Hi ${m.name}, a reminder of your appointment at ${s.name} on ${date} at ${time} with ${tech}. Manage your appointment here: ${link}`;
}
