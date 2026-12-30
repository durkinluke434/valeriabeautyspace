import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {generateKeyPair,SignJWT} from "jose";
import {accessIdentity,checkAccess} from "../lib/access.ts";
import {monthsBefore,purgeExpired} from "../lib/privacy.ts";
import worker from "../worker/index.ts";
import {getPlatformProxy} from "wrangler";
import {createSalonHandlers} from "../lib/salon-api.ts";
import {createNotificationHandler} from "../lib/notification-api.ts";
import {resolveRole,type Identity} from "../lib/permissions.ts";
import {saveStudio,readStudio,insertState} from "../lib/studio-store.ts";
import {defaultState,addDays,dayOf,localNow,activeOffers,uid,configureValeria,workingDeadline,offerDeadline,zonedStart,type Booking,type State,type WaitEntry,type Staff} from "../lib/salon.ts";
import type {WaConfig} from "../lib/whatsapp.ts";
const mf=await getPlatformProxy<{DB:D1Database}>({configPath:fileURLToPath(new URL("../wrangler.jsonc",import.meta.url)),persist:false});
const db=mf.env.DB;
const schema=readFileSync(new URL("../migrations/0001_init.sql",import.meta.url),"utf8").replace(/^--.*$/gm,"");
for(const sql of schema.match(/CREATE TRIGGER[\s\S]*?\bEND;|CREATE (?:TABLE|INDEX)[\s\S]*?;/g)!)await db.prepare(sql).run();
const owner:Identity={userId:"owner-id",email:"owner@example.test"},staffUser:Identity={userId:"staff-id",email:"staff@example.test"},otherUser:Identity={userId:"other-id",email:"other@example.test"},viewer:Identity={userId:"viewer-id",email:"viewer@example.test"};
const valeria=defaultState.staff[0].id,other="technician-2",access={ownerEmail:owner.email,staffByUserId:JSON.stringify({[staffUser.userId]:valeria,[otherUser.userId]:other})};
const handlers=(identity:Identity|null=null,config=access)=>createSalonHandlers({db,identity:async()=>identity,access:config});
const origin="https://salon.test",svc=defaultState.services[0],date=(()=>{let d=addDays(localNow().date,2);while(![1,2,3,4,5].includes(dayOf(d)))d=addDays(d,1);return d})();
const fake=(i="sample")=>({name:"PRIVATE NAME "+i,email:i+"@example.test",phone:"+34000000000",notes:"SECRET CUSTOMER NOTE "+i,whatsappOptIn:false});
const booking=(id:string,staffId:string,start=600,buffer=0):Booking=>({id,token:uid(),code:"BOOKREF-"+id,staffId,date,start,end:start+svc.duration,busyEnd:start+svc.duration+buffer,services:[svc],price:svc.price,status:"confirmed",created:new Date().toISOString(),...fake(id)});
const waiting=(id:string,staffId:string,start:number,buffer=0,expires?:string):WaitEntry=>{const made=new Date(),state=fixture(),st=state.staff.find(x=>x.id===staffId)!;return {id,token:uid(),staffId,status:"offered",...fake(id),whatsappOptIn:true,created:made.toISOString(),lang:"en",services:[svc.id],from:date,until:date,period:"any",offer:{staffId,date,start,end:start+svc.duration,busyEnd:start+svc.duration+buffer,offeredAt:made.toISOString(),expires:expires??new Date(offerDeadline(state,st,made,date,start)).toISOString(),services:[svc],price:svc.price}}};

function fixture(){const s=structuredClone(defaultState);s.staff.push({...s.staff[0],id:other,name:"Other technician"});return s}
const TABLES=["studio","bookings","waitlist","blocks","closures","customer_notes","messages","calendar"];
async function seed(s=fixture()){await db.batch([...TABLES.map(t=>db.prepare("DELETE FROM "+t)),...insertState(db,s)])}
const get=(h:ReturnType<typeof handlers>,query="")=>h.GET(new Request(origin+"/api/salon"+query));
const post=(h:ReturnType<typeof handlers>,data:Record<string,unknown>,headers:Record<string,string>={})=>h.POST(new Request(origin+"/api/salon",{method:"POST",headers:{"Content-Type":"application/json",Origin:origin,...headers},body:JSON.stringify(data)}));
const regular=(i:string,staffId=valeria,start=600)=>({action:"book",staffId,date,start,services:[svc.id],...fake(i)});
const join=(i:string,staffId=valeria)=>({action:"join-waitlist",staffId,from:date,until:date,period:"any",services:[svc.id],...fake(i),whatsappOptIn:true});
function noPII(data:unknown){const raw=JSON.stringify(data);for(const forbidden of ["PRIVATE NAME","SECRET CUSTOMER NOTE","@example.test","+34000000000","BOOKREF-","customerNotes","sentMessages","deliveryAttempts","bookingToken","waitlist","reason"])assert(!raw.includes(forbidden),"leaked "+forbidden)}
async function snapshot(){return (await readStudio(db)).state}
const adminActions=["admin-status","admin-reschedule","admin-block","admin-unblock","admin-service","admin-staff","admin-settings","admin-customer-note","admin-withdraw-waitlist","admin-message-sent","admin-closure","admin-unclosure","admin-business","admin-erase-customer"];
try{
 await test("identity: fail closed with no trusted identity/config, explicitly mapped staff only",()=>{
  assert.equal(resolveRole(null,access).kind,"customer");assert.equal(resolveRole(owner,{ownerEmail:undefined}).kind,"customer");
  assert.equal(resolveRole(owner,access).kind,"owner");assert.deepEqual(resolveRole(staffUser,access),{kind:"staff",staffId:valeria});
  assert.equal(resolveRole(viewer,access).kind,"customer");assert.equal(resolveRole(staffUser,{ownerEmail:owner.email,staffByUserId:"invalid"}).kind,"customer");
  assert.equal(resolveRole({userId:"__proto__",email:"x@y.test"},access).kind,"customer");
 });
 await test("GET admin and every admin POST actions reject anonymous, viewer and mapped staff, including spoofed role",async()=>{
  await seed();for(const user of [null,viewer,staffUser,otherUser]){
   const h=handlers(user);assert.equal((await get(h,"?admin=1")).status,403);
   assert.equal((await (await get(h,"?access=1")).json() as any).admin,false);
   assert.equal((await get(h,"?admin=1&token=bogus")).status,403);
   for(const action of adminActions)assert.equal((await post(h,{action,role:"owner",admin:true,staffId:valeria},{"oai-authenticated-user-id":owner.userId,"oai-authenticated-user-email":owner.email})).status,403,action);
  }
  assert.equal((await readStudio(db)).version,0);
 });
 await test("owner-only actions: staff cannot edit catalogue, staff, settings or customer notes",async()=>{
  const s=fixture();s.bookings.push(booking("own",valeria));await seed(s);
  for(const action of ["admin-service","admin-staff","admin-settings","admin-customer-note"])assert.equal((await post(handlers(staffUser),{action,id:svc.id,name:"Changed",email:s.bookings[0].email,notes:"Changed"})).status,403,action);
  assert.equal((await post(handlers(owner),{action:"admin-settings",name:"Test salon"})).status,200);
  assert.equal((await post(handlers(owner),{action:"admin-service",...svc,price:37})).status,200);
  assert.equal((await post(handlers(owner),{action:"admin-staff",...s.staff[0],buffer:0})).status,200);
  assert.equal((await post(handlers(owner),{action:"admin-customer-note",email:s.bookings[0].email,notes:"Owner note"})).status,200);
  assert.equal((await snapshot()).name,"Test salon");
 });
 await test("staff record isolation for GET and mutation responses; cross-staff actions denied",async()=>{
  const s=fixture(),a=booking("own",valeria),b=booking("other",other);
  const own=waiting("own-hold",valeria,720),unowned=waiting("other-hold",other,720);
  s.bookings.push(a,b);s.waitlist.push(own,unowned);s.blocks.push({id:"own-block",staffId:valeria,date,start:900,end:930,reason:"own block"},{id:"other-block",staffId:other,date,start:900,end:930,reason:"other block"});s.customerNotes[b.email]="Other secret";await seed(s);
  const h=handlers(staffUser);const res=await (await get(h,"?staff=1")).json() as any;assert.equal(res.adminRole,"staff");assert.deepEqual(res.bookings.map((x:Booking)=>x.id),["own"]);assert.deepEqual(res.staff.map((x:Staff)=>x.id),[valeria]);assert.deepEqual(res.waitlist.map((x:WaitEntry)=>x.id),["own-hold"]);assert.deepEqual(res.customerNotes,{});assert(!JSON.stringify(res).includes(b.email));
  const otherMessage="offer:"+unowned.id+":"+unowned.offer!.expires, ownMessage="offer:"+own.id+":"+own.offer!.expires;
  for(const data of [{action:"staff-status",id:b.id,status:"cancelled"},{action:"staff-reschedule",id:b.id,staffId:valeria,date,start:780},{action:"staff-reschedule",id:a.id,staffId:other,date,start:780},{action:"staff-block",staffId:other,date,start:780,end:810},{action:"staff-unblock",id:"other-block"},{action:"staff-withdraw-waitlist",id:unowned.id},{action:"staff-message-sent",key:otherMessage}]){
   assert.equal((await post(h,data)).status,403,data.action)
  }
  for(const data of [{action:"staff-reschedule",id:a.id,staffId:valeria,date,start:780},{action:"staff-block",staffId:valeria,date,start:960,end:990},{action:"staff-unblock",id:"own-block"},{action:"staff-message-sent",key:ownMessage},{action:"staff-withdraw-waitlist",id:own.id},{action:"staff-status",id:a.id,status:"completed"}]){
   const response=await post(h,data);assert.equal(response.status,200,data.action);assert(!JSON.stringify(await response.json()).includes(b.email),data.action);
  }
  assert.equal((await snapshot()).bookings.find(x=>x.id===b.id)?.status,"confirmed");
  const ownerView=await (await get(handlers(owner),"?admin=1")).json() as any;assert.equal(ownerView.bookings.length,2);
  assert.equal((await post(handlers(owner),{action:"admin-staff",...s.staff[0],active:false})).status,200);
  assert.equal((await get(h,"?staff=1")).status,403);assert.equal((await post(h,{action:"staff-status",id:a.id,status:"cancelled"})).status,403);
 });
 await test("public availability returns exclusively merged anonymous busy intervals; no PII, tokens, status or refs",async()=>{
  const s=fixture(),b=booking("privacy",valeria);s.bookings.push(b);s.blocks.push({id:"private-block",staffId:valeria,date,start:645,end:660,reason:"SECRET CUSTOMER NOTE"});const w=waiting("privacy-hold",valeria,660);s.waitlist.push(w);s.customerNotes[b.email]="PRIVATE NAME";s.sentMessages["test"]="private";await seed(s);
  const response=await get(handlers());assert.equal(response.status,200);assert.equal(response.headers.get("cache-control"),"no-store");const value=await response.json() as any;
  assert.deepEqual(Object.keys(value).sort(),["business","busy","currency","name","retentionMonths","services","staff","timezone"]);
  assert.deepEqual(value.busy,[{staffId:valeria,date,start:600,end:705}]);
  noPII(value);assert(!JSON.stringify(value).includes(b.token));assert(!JSON.stringify(value).includes(w.token));assert(!JSON.stringify(value).includes(b.id));
 });
 await test("booking and waitlist receipts are capability-scoped; no contact data; tokens rejected in GET",async()=>{
  const s=fixture();const b=booking("privacy",valeria);s.bookings.push(b);const w=waiting("privacy-hold",valeria,780);s.waitlist.push(w);await seed(s);
  const h=handlers();
  assert.equal((await get(h,"?token="+b.token)).status,400);
  for(const token of ["bad",uid(),b.code])assert.equal((await post(h,{action:"lookup-booking",token})).status,404);
  assert.equal((await post(h,{action:"lookup-waitlist",token:uid()})).status,404);
  assert.equal((await post(h,{action:"cancel-customer",token:uid()})).status,404);
  assert.equal((await post(h,{action:"withdraw-waitlist",token:uid()})).status,404);
  assert.equal((await post(h,{action:"accept-offer",token:uid()})).status,409);
  const receipt=await (await post(h,{action:"lookup-booking",token:b.token})).json() as any;assert.equal(receipt.code,b.code);assert.equal(receipt.token,b.token);for(const key of ["name","email","phone","notes"])assert(!(key in receipt));
  const wait=await (await post(h,{action:"lookup-waitlist",token:w.token})).json() as any;assert.equal(wait.token,w.token);for(const key of ["name","email","phone","notes"])assert(!(key in wait));
  const rebook=await post(h,{...regular("rebook",valeria,720),reuseContact:true,rebookToken:b.token});assert.equal(rebook.status,200);const r=await rebook.json() as any;assert(!("name" in r));assert.equal((await snapshot()).bookings.find(x=>x.id===r.id)?.email,b.email);
  assert.equal((await post(h,{action:"cancel-customer",token:b.token})).status,200);
  assert.equal((await post(h,{action:"withdraw-waitlist",token:w.token})).status,200);
 });
 await test("protocol rejection: cross-site, wrong content type, malformed JSON, unknown actions and oversized body",async()=>{
  await seed();const h=handlers(owner);
  assert.equal((await post(h,{action:"admin-settings",name:"Hacked"},{Origin:"https://other.test"})).status,403);
  assert.equal((await post(h,{action:"admin-settings",name:"Hacked"},{"Content-Type":"text/plain"})).status,415);
  assert.equal((await h.POST(new Request(origin+"/api/salon",{method:"POST",headers:{"Content-Type":"application/json"},body:"{"}))).status,400);
  assert.equal((await post(h,{action:"admin-unknown"})).status,400);
  assert.equal((await post(h,{action:"admin-settings",name:"x".repeat(17000)})).status,413);
  assert.equal((await readStudio(db)).version,0);
 });
 await test("zero-buffer upgrade is one-time, preserves catalogue edits and permits adjacent appointments",async()=>{
  const s=fixture();s.configurationVersion=3;s.staff[0].buffer=15;s.services[0].price=39;const b=booking("existing",valeria,600,15);s.bookings.push(b);const w=waiting("existing-hold",valeria,720,15);w.offer!.services=[{...s.services[0]}];w.offer!.price=s.services[0].price;s.waitlist.push(w);await seed(s);
  const h=handlers();await get(h);const n=await snapshot();assert.equal(n.staff[0].buffer,0);assert.equal(n.services[0].price,39);assert.equal(n.bookings[0].busyEnd,b.end);assert.equal(n.waitlist[0].offer?.busyEnd,w.offer?.end);
  assert.equal((await post(h,regular("adjacent",valeria,645))).status,200);
  const version=(await readStudio(db)).version;await get(h);assert.equal((await readStudio(db)).version,version);
 });
 await test("24 concurrent requests for same slot: exactly one commit, others 409",async()=>{
  await seed();const results=await Promise.all(Array.from({length:24},(_,i)=>post(handlers(),regular("race-"+i))));assert.equal(results.filter(x=>x.status===200).length,1);assert.equal(results.filter(x=>x.status===409).length,23);assert.equal((await snapshot()).bookings.length,1);
 });
 await test("concurrent booking versus waiting-list join: no queue offer while a matching regular slot is free",async()=>{
  const s=fixture();s.staff[0].end=645;await seed(s);
  const [book,wait]=await Promise.all([post(handlers(),regular("race-book")),post(handlers(),join("race-wait"))]);assert.equal(book.status,200);assert([200,409].includes(wait.status));
  const state=await snapshot();assert.equal(state.bookings.length,1);assert.equal(activeOffers(state).length,0);if(wait.status===200)assert.equal(state.waitlist[0].status,"waiting");
 });
 await test("holding slot, acceptance race, buffer protection and adjacent boundary",async()=>{
  const s=fixture();s.staff[0].buffer=15;const held=waiting("offer",valeria,600,15);s.waitlist.push(held);await seed(s);
  const h=handlers(),newWait=await post(h,{action:"lookup-waitlist",token:held.token});assert.equal(newWait.status,200);const w=await newWait.json() as any;assert.equal(w.status,"offered");assert.equal(w.offer.busyEnd,660);
  assert.equal((await post(h,regular("buffer-overlap",valeria,645))).status,409);
  const results=await Promise.all([post(h,{action:"accept-offer",token:w.token}),post(h,{action:"accept-offer",token:w.token}),post(h,regular("direct"))]);
  assert.equal(results.filter(x=>x.status===200).length,1);assert.equal(results.filter(x=>x.status===409).length,2);
  assert.equal((await post(h,regular("edge",valeria,660))).status,200);assert.equal((await snapshot()).bookings.length,2);
 });
 await test("direct SQL guard rejects booking-booking, buffer-only, booking-hold, hold-hold, block collisions and malformed interval",async()=>{
  const s=fixture();s.staff[0].buffer=15;s.bookings.push(booking("base",valeria,600,15));await seed(s);
  const reject=async(change:(s:State)=>void)=>{const a=await readStudio(db);change(a.state);await assert.rejects(saveStudio(db,a.version,a.state),/salon_calendar_overlap|salon_invalid_interval/);assert.equal((await readStudio(db)).version,a.version)};
  await reject(x=>x.bookings.push(booking("direct-overlap",valeria,615)));
  await reject(x=>x.bookings.push(booking("buffer-only",valeria,645)));
  await reject(x=>x.waitlist.push(waiting("collision-hold",valeria,645)));
  await reject(x=>x.blocks.push({id:"collision-block",staffId:valeria,date,start:645,end:660,reason:"test"}));
  await reject(x=>{x.bookings[0].busyEnd=x.bookings[0].end-1});
  await reject(x=>x.waitlist.push(waiting("hold-a",valeria,720),waiting("hold-b",valeria,735)));
  await reject(x=>{x.blocks.push({id:"b1",staffId:valeria,date,start:900,end:960,reason:"test"});x.waitlist.push(waiting("hold-block",valeria,915))});
  await reject(x=>{x.blocks.push({id:"b2",staffId:valeria,date,start:900,end:960,reason:"test"},{id:"b3",staffId:valeria,date,start:930,end:990,reason:"test"})});
  const a=await readStudio(db);a.state.bookings.push(booking("touching",valeria,660));assert(await saveStudio(db,a.version,a.state));
  const b=await readStudio(db);assert.equal(await saveStudio(db,b.version-1,b.state),false);
  await assert.rejects(db.prepare("UPDATE studio SET state=? WHERE id=1").bind(JSON.stringify(b.state)).run(),/salon_version_required/);
  const invalid=fixture();invalid.bookings.push(booking("x",valeria,600),booking("y",valeria,615));await assert.rejects(seed(invalid),/salon_calendar_overlap/);
 });
 await test("SQL guard allows cancelled appointments, expired holds, other technician and adjacent intervals",async()=>{
  const s=fixture();const gone=booking("cancelled",valeria);gone.status="cancelled";s.bookings.push(gone,booking("active",valeria),booking("other-active",other));s.waitlist.push(waiting("expired",valeria,600,0,new Date(Date.now()-10000).toISOString()));await seed(s);
  const {state,version}=await readStudio(db);state.bookings.push(booking("adjacent",valeria,645));assert(await saveStudio(db,version,state));
 });
 await test("notification runner: missing/wrong/short token denied, disabled runner no sends, concurrent claim sends once",async()=>{
  const s=fixture();s.waitlist.push(waiting("due",valeria,780));await seed(s);
  const c:WaConfig={enabled:"true",token:"test-provider",phoneId:"12345",apiVersion:"v25.0",reminder:"salon_reminder",offer:"salon_offer",origin,runToken:"r".repeat(40)};
  let calls=0;const mocked=async()=>{calls++;return {status:"accepted" as const,providerId:"test-message"}};
  const rq=(token?:string)=>new Request(origin+"/api/notifications/run",{method:"POST",headers:token?{Authorization:"Bearer "+token}:{}});
  assert.equal((await createNotificationHandler(db,c,mocked)(rq())).status,403);
  assert.equal((await createNotificationHandler(db,c,mocked)(rq("bad"))).status,403);
  assert.equal((await createNotificationHandler(db,{...c,runToken:"short"},mocked)(rq("short"))).status,403);
  assert.equal((await createNotificationHandler(db,{...c,enabled:"false"},mocked)(rq(c.runToken))).status,503);assert.equal(calls,0);
  const enabled=createNotificationHandler(db,c,mocked);const results=await Promise.all([enabled(rq(c.runToken)),enabled(rq(c.runToken))]);assert(results.every(x=>x.status===200));assert.equal(calls,1);
  for(const response of results)noPII(await response.json());
 });

 await test("waiting list rejects matching free slots across date range, time preference and any technician",async()=>{
  const s=fixture();await seed(s);const h=handlers();
  assert.equal((await post(h,join("free"))).status,409);
  assert.equal((await post(h,{...join("range"),until:addDays(date,1)})).status,409);
  // One technician clearly booked out for the selected morning, another remains available.
  const full=fixture();full.staff[0].end=720;full.staff[0].start=600;full.blocks.push({id:"morning-block",staffId:valeria,date,start:600,end:720,reason:"private"});
  await seed(full);
  assert.equal((await post(h,{...join("any"),staffId:"any",period:"am"})).status,409);
  const r=await post(h,{...join("specific"),period:"am"});assert.equal(r.status,200);assert.equal((await r.json() as any).status,"waiting");
  assert.equal(activeOffers(await snapshot()).length,0);
 });
 await test("cancellation triggers a waiting-list offer atomically; regular customers cannot steal the released slot",async()=>{
  const s=fixture();s.staff[0].end=645;const b=booking("cancel-and-release",valeria,600);s.bookings.push(b);await seed(s);
  const h=handlers(),r=await post(h,join("no-slot"));assert.equal(r.status,200);const queued=await r.json() as any;assert.equal(queued.status,"waiting");
  assert.equal((await post(h,{action:"cancel-customer",token:b.token})).status,200);
  const state=await snapshot(),w=state.waitlist.find(x=>x.token===queued.token)!;assert.equal(w.status,"offered");assert.equal(w.offer?.start,600);assert.equal(w.offer?.date,date);
  assert.equal((await post(h,regular("cannot-steal"))).status,409);
  assert.equal((await post(h,{action:"accept-offer",token:w.token})).status,200);assert.equal((await snapshot()).bookings.filter(b=>b.status==="confirmed").length,1);
 });
 await test("hold clock counts only open hours; overnight, weekends, holidays, breaks and manual closures pause it",()=>{
  const s=fixture(),st=s.staff[0];st.lunchStart=780;st.lunchEnd=840;
  const fri="2027-01-08",mon="2027-01-11",tue="2027-01-12";
  s.closures.push({id:"holiday",staffId:"all",from:mon,until:mon,kind:"holiday",reason:"private"});
  const at=(d:string,m:number)=>new Date(zonedStart(d,m,s.timezone));
  assert.equal(workingDeadline(s,st,at(fri,1050)),zonedStart(tue,690,s.timezone)); // Fri 17:30 + 30m; Tue 10:00 + 90m
  assert.equal(workingDeadline(s,st,at("2027-01-09",720)),zonedStart(tue,720,s.timezone)); // Saturday -> Tue noon
  s.blocks.push({id:"break-block",staffId:valeria,date:tue,start:900,end:930,reason:"private"});
  assert.equal(workingDeadline(s,st,at(tue,750)),zonedStart(tue,960,s.timezone)); // 12:30 + 30m + 60m post lunch + 30m after block
  assert.equal(offerDeadline(s,st,at(tue,600),tue,630),zonedStart(tue,630,s.timezone)); // appointment-start cap
  const later=workingDeadline(s,st,at(fri,1080));assert.equal(later,zonedStart(tue,720,s.timezone)); // after close, duration pauses
 });
 await test("owner holiday and technician day-off routes; no booking or rescheduling on closures; private reasons redacted",async()=>{
  const s=fixture();await seed(s);const h=handlers(owner),c=handlers();
  const day2=addDays(date,1),day3=addDays(date,2);
  assert.equal((await post(h,{action:"admin-closure",staffId:"all",from:date,until:date,kind:"holiday",reason:"SECRET CUSTOMER NOTE"})).status,200);
  const holidayState=await snapshot(),holiday=holidayState.closures[0];
  assert.equal((await post(c,regular("holiday-denied"))).status,409);
  assert.equal((await post(c,regular("other-holiday",other))).status,409);
  const pub=await (await get(c)).json() as any;noPII(pub);assert(pub.busy.some((x:any)=>x.staffId===valeria&&x.date===date&&x.start===0&&x.end===1440));
  assert.equal((await post(h,{action:"admin-unclosure",id:holiday.id})).status,200);
  const personal=await post(h,{action:"admin-closure",staffId:valeria,from:date,until:day2,kind:"day-off",reason:"private"});assert.equal(personal.status,200);
  assert.equal((await post(c,regular("dayoff-denied"))).status,409);
  assert.equal((await post(c,regular("other-still-free",other))).status,200);
  const closures=(await snapshot()).closures;assert.equal((await post(handlers(staffUser),{action:"staff-closure",staffId:other,from:day3,until:day3,kind:"day-off"})).status,403);
  assert.equal((await post(handlers(staffUser),{action:"staff-unclosure",id:closures[0].id})).status,200);
  assert.equal((await post(c,regular("reopened"))).status,200);
  assert.equal((await post(h,{action:"admin-closure",staffId:"all",from:date,until:date,kind:"holiday"})).status,409);
 });
 await test("server rejects before opening, after closing, break overlap, weekend and manual-block bookings",async()=>{
  const s=fixture();s.staff[0].lunchStart=780;s.staff[0].lunchEnd=840;s.blocks.push({id:"manual",staffId:valeria,date,start:900,end:960,reason:"private"});await seed(s);const h=handlers();
  for(const start of [585,1050,750,780,825,885,900])assert.equal((await post(h,regular("invalid-"+start,valeria,start))).status,409,String(start));
  let weekend=addDays(date,1);while(dayOf(weekend)!==6)weekend=addDays(weekend,1);
  assert.equal((await post(h,{...regular("weekend"),date:weekend})).status,409);
  assert.equal((await post(h,regular("valid",valeria,840))).status,200);
 });
 await test("customer token rescheduling preserves booking identity, price and contact; rejected times leave original intact",async()=>{
  const s=fixture();s.staff[0].lunchStart=780;s.staff[0].lunchEnd=840;const b=booking("reschedule",valeria,600);s.bookings.push(b,booking("occupied",valeria,900));let closed=addDays(date,1);s.closures.push({id:"off",staffId:valeria,from:closed,until:closed,kind:"day-off",reason:"private"});await seed(s);const h=handlers();
  assert.equal((await post(h,{action:"reschedule-options",token:uid(),date})).status,404);
  assert.equal((await post(h,{action:"reschedule-customer",token:uid(),date,start:660})).status,404);
  const options=await (await post(h,{action:"reschedule-options",token:b.token,date})).json() as any;assert.deepEqual(Object.keys(options).sort(),["date","staffId","times"]);assert(options.times.includes(645));assert(!options.times.includes(585));assert(!options.times.includes(750));assert(!options.times.includes(900));assert(!options.times.includes(600));
  for(const [d,start] of [[date,585],[date,750],[date,900],[date,1050],[closed,600]] as [string,number][]){assert.equal((await post(h,{action:"reschedule-customer",token:b.token,date:d,start})).status,409);assert.equal((await snapshot()).bookings.find(x=>x.id===b.id)?.start,600)}
  const moved=await post(h,{action:"reschedule-customer",token:b.token,date,start:645,staffId:other,price:0,services:[]});assert.equal(moved.status,200);const r=await moved.json() as any;assert.equal(r.id,b.id);assert.equal(r.token,b.token);assert.equal(r.price,b.price);assert.equal(r.staffId,valeria);
  const saved=(await snapshot()).bookings.find(x=>x.id===b.id)!;assert.equal(saved.start,645);assert.equal(saved.email,b.email);assert.deepEqual(saved.services,b.services);assert.equal(saved.price,b.price);
  assert.equal((await post(h,regular("newly-freed",valeria,600))).status,200);
 });
 await test("two customer reschedules racing for the same opening: exactly one succeeds",async()=>{
  const s=fixture(),a=booking("res-a",valeria,600),b=booking("res-b",valeria,660);s.bookings.push(a,b);await seed(s);const h=handlers();
  const statuses=(await Promise.all([post(h,{action:"reschedule-customer",token:a.token,date,start:900}),post(h,{action:"reschedule-customer",token:b.token,date,start:900})])).map(x=>x.status).sort();
  assert.deepEqual(statuses,[200,409]);const saved=await snapshot();assert.equal(saved.bookings.filter(b=>b.start===900).length,1);assert.equal(saved.bookings.length,2);
 });
 await test("sign-in: only a valid Cloudflare Access token for this application is trusted",async()=>{
  const good=await generateKeyPair("RS256"),evil=await generateKeyPair("RS256"),settings={teamDomain:"salon.cloudflareaccess.com",audience:"aud-1"};
  const sign=(key=good.privateKey,o:{aud?:string;iss?:string;exp?:string;type?:string;email?:string}={})=>new SignJWT({email:o.email??"Owner@Example.test",type:o.type??"app"}).setProtectedHeader({alg:"RS256"}).setIssuedAt().setIssuer(o.iss??"https://salon.cloudflareaccess.com").setAudience(o.aud??"aud-1").setExpirationTime(o.exp??"5m").sign(key);
  const id=(token?:string,s:any=settings,extra:Record<string,string>={})=>accessIdentity(new Request(origin+"/admin/api",{headers:{...extra,...(token?{"cf-access-jwt-assertion":token}:{})}}),s,async()=>good.publicKey);
  assert.deepEqual(await id(await sign()),{userId:"owner@example.test",email:"owner@example.test"});
  assert.equal((await id(await sign(),{...settings,teamDomain:"https://salon.cloudflareaccess.com/"}))?.email,"owner@example.test");
  assert.equal(await id(),null);assert.equal(await id("junk"),null);assert.equal(await id(await sign(evil.privateKey)),null);
  assert.equal(await id(await sign(undefined,{aud:"other"})),null);assert.equal(await id(await sign(undefined,{iss:"https://evil.cloudflareaccess.com"})),null);
  assert.equal(await id(await sign(undefined,{exp:"-1m"})),null);assert.equal(await id(await sign(undefined,{type:"org"})),null);
  assert.equal(await id(await sign(),{}),null);assert.equal(await id(await sign(),{...settings,audience:""}),null);assert.equal(await id(await sign(),{...settings,teamDomain:"evil.test/x.cloudflareaccess.com"}),null);
  assert.equal(await id(undefined,settings,{"cf-access-authenticated-user-email":owner.email}),null);
  const why=async(token:string|undefined,st:any=settings,h:Record<string,string>={})=>(await checkAccess(new Request(origin+"/admin/api",{headers:{...h,...(token?{"cf-access-jwt-assertion":token}:{})}}),st,async()=>good.publicKey)).problem??"";
  assert.match(await why(undefined,{}),/ACCESS_TEAM_DOMAIN is not set/);assert.match(await why(undefined,{...settings,audience:" "}),/ACCESS_AUD is not set/);assert.match(await why(undefined),/no Cloudflare login/);
  assert.match(await why(await sign(undefined,{aud:"other"})),/ACCESS_AUD does not match/);assert.match(await why(await sign(undefined,{iss:"https://evil.cloudflareaccess.com"})),/ACCESS_TEAM_DOMAIN does not match/);assert.match(await why(await sign(undefined,{exp:"-1m"})),/expired/);
  assert.equal((await id(undefined,settings,{cookie:"a=b; CF_Authorization="+await sign()}))?.email,"owner@example.test");assert.equal(await id(undefined,settings,{cookie:"CF_Authorization="+await sign(evil.privateKey)}),null);
  assert.equal(resolveRole({userId:"b@x.test",email:"b@x.test"},{ownerEmail:"a@x.test, B@x.test"}).kind,"owner");assert.equal(resolveRole({userId:"c",email:"c@x.test"},{ownerEmail:",, "}).kind,"customer");
 });
 await test("deployed routes: faked identity headers never reach staff data on any path",async()=>{
  const s=fixture();s.bookings.push(booking("route",valeria));await seed(s);
  const env:any={DB:db,OWNER_EMAILS:owner.email,DEV_OWNER_EMAIL:owner.email,ACCESS_TEAM_DOMAIN:"salon.cloudflareaccess.com",ACCESS_AUD:"aud-1",ASSETS:{fetch:async()=>new Response("page")}};
  const fakes={"oai-authenticated-user-id":"x","oai-authenticated-user-email":owner.email,"cf-access-authenticated-user-email":owner.email,"cf-access-jwt-assertion":"a.b.c",cookie:"CF_Authorization=a.b.c"};
  const call=(path:string,init:RequestInit={})=>(worker as any).fetch(new Request(origin+path,{...init,headers:{...fakes,...init.headers}}),env,{});
  for(const path of ["/api/salon?admin=1","/api/salon?staff=1","/admin/api?admin=1","/admin/api/?admin=1"]){const r=await call(path);assert.equal(r.status,403,path);noPII(await r.json())}
  for(const path of ["/api/salon","/admin/api"])assert.equal((await call(path,{method:"POST",headers:{"Content-Type":"application/json",Origin:origin},body:JSON.stringify({action:"admin-settings",name:"Hacked"})})).status,403,path);
  assert.equal((await call("/api/salon")).status,200);assert.equal((await call("/api/other")).status,404);assert.equal((await call("/admin/api/x")).status,404);assert.equal((await call("/api/salon",{method:"DELETE"})).status,405);
  const limited={...env,BOOK_LIMIT:{limit:async()=>({success:false})}};
  const r=await (worker as any).fetch(new Request(origin+"/api/salon",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(regular("limited"))}),limited,{});assert.equal(r.status,429);
  assert.equal((await snapshot()).name,"Valeria Beauty Space");
 });
 await test("storage: full round trip, untouched history on customer saves, and failed saves leave nothing behind",async()=>{
  const s=fixture(),past=booking("past",valeria);past.date="2026-01-05";past.status="completed";const b=booking("live",valeria,720);
  s.bookings.push(past,b);s.blocks.push({id:"blk",staffId:valeria,date,start:900,end:930,reason:"r"});s.closures.push({id:"cl",staffId:other,from:date,until:date,kind:"day-off",reason:"r"});s.waitlist.push(waiting("w",other,600));s.customerNotes[b.email]="note";s.sentMessages["m1"]=new Date().toISOString();s.deliveryAttempts["m2"]={status:"failed",at:new Date().toISOString()};
  await seed(s);assert.deepEqual(await snapshot(),s);
  const h=handlers();assert.equal((await post(h,regular("new",valeria,600))).status,200);
  const after=await snapshot();assert.equal(after.bookings.length,3);assert.deepEqual(after.bookings.find(x=>x.id==="past"),past);assert.deepEqual(after.customerNotes,s.customerNotes);assert.deepEqual(after.sentMessages,s.sentMessages);assert.deepEqual(after.deliveryAttempts,s.deliveryAttempts);
  assert.equal((await (await post(h,{action:"lookup-booking",token:past.token})).json() as any).status,"completed");
  const a=await readStudio(db);a.state.name="Partial";a.state.bookings.push(booking("clash",valeria,615));await assert.rejects(saveStudio(db,a.version,a.state));assert.equal((await snapshot()).name,s.name);assert.equal((await readStudio(db)).version,a.version);
 });
 await test("scheduled job expires an overdue hold and offers the slot to the next person",async()=>{
  const s=fixture();s.staff[0].end=645;const first=waiting("first",valeria,600),second=waiting("second",valeria,600);first.offer!.offeredAt=new Date(Date.now()-30*86400000).toISOString();second.status="waiting";delete second.offer;s.waitlist.push(first,second);await seed(s);
  await (worker as any).scheduled({scheduledTime:Date.UTC(2027,0,1,12)},{DB:db});const w=(await snapshot()).waitlist;assert.equal(w.find(x=>x.id==="first")!.status,"expired");assert.equal(w.find(x=>x.id==="second")!.status,"offered");
 });
 await test("privacy: deleting one client removes every trace of them and nothing else",async()=>{
  const s=fixture(),old=booking("erase",valeria),next=booking("erase",valeria,720),keep=booking("keep",valeria,840),w=waiting("w-erase",other,600);
  old.id="old";old.date="2026-03-02";old.status="completed";next.id="next";w.email="ERASE@example.test";
  s.bookings.push(old,next,keep);s.waitlist.push(w);s.customerNotes["erase@example.test"]="x";s.customerNotes[keep.email]="y";s.sentMessages["reminder:old:2026-03-02:600:valerie"]=new Date().toISOString();s.sentMessages["reminder:keep:d:840:valerie"]=new Date().toISOString();s.deliveryAttempts["offer:w-erase:x"]={status:"accepted",at:new Date().toISOString()};
  await seed(s);const h=handlers(owner),erase=(email:string)=>post(h,{action:"admin-erase-customer",email});
  assert.equal((await erase("nobody@example.test")).status,404);assert.equal((await erase("")).status,404);
  assert.equal((await erase("Erase@example.test")).status,409); // upcoming appointment
  assert.equal((await post(h,{action:"admin-status",id:"next",status:"cancelled"})).status,200);assert.equal((await erase(" Erase@example.test ")).status,200);
  const dump=JSON.stringify((await db.batch(TABLES.map(t=>db.prepare("SELECT * FROM "+t)))).map(x=>x.results));assert(!/erase|"old"/i.test(dump));
  const after=await snapshot();assert.deepEqual(after.bookings.map(b=>b.id),["keep"]);assert.deepEqual(after.customerNotes,{[keep.email]:"y"});assert.equal(Object.keys(after.sentMessages).length,1);
 });
 await test("privacy: nightly clean-up deletes only clients past the retention period",async()=>{
  assert.equal(monthsBefore("2028-02-29",24),"2026-02-28");assert.equal(monthsBefore("2027-01-15",12),"2026-01-15");assert.equal(monthsBefore("2027-03-31",1),"2027-02-28");
  const at=new Date("2027-06-10T03:05:00Z"),make=(id:string,email:string,d:string)=>({...booking(id,valeria,600),email,date:d,status:"completed" as const});
  const s=fixture();s.bookings.push(make("gone","gone@x.test","2025-06-09"),make("edge","edge@x.test","2025-06-10"),make("regular-old","regular@x.test","2024-01-02"),make("regular-new","regular@x.test","2027-05-03"));
  const w={...waiting("w-old",other,600),email:"waitold@x.test",from:"2025-01-01",until:"2025-01-02",status:"expired" as const};delete w.offer;s.waitlist.push(w);s.customerNotes["gone@x.test"]="n";s.customerNotes["regular@x.test"]="n";s.sentMessages["reminder:gone:a:b:c"]="t";s.sentMessages["reminder:edge:a:b:c"]="t";
  await seed(s);const v=(await readStudio(db)).version;assert.equal(await purgeExpired(db,at),2);
  const a=await readStudio(db);assert.deepEqual(a.state.bookings.map(b=>b.id),["edge","regular-old","regular-new"]);assert.equal(a.state.waitlist.length,0);assert.deepEqual(Object.keys(a.state.customerNotes),["regular@x.test"]);assert.deepEqual(Object.keys(a.state.sentMessages),["reminder:edge:a:b:c"]);assert.equal(a.version,v+1);
  assert.equal((await db.prepare("SELECT count(*) n FROM calendar WHERE id='booking:gone'").first<{n:number}>())!.n,0);
  assert.equal(await purgeExpired(db,at),0);assert.equal((await readStudio(db)).version,v+1);
  assert.equal((await post(handlers(owner),{action:"admin-business",legalName:"L",taxId:"X",address:"A",email:"b@x.test",retentionMonths:60})).status,200);assert.equal(await purgeExpired(db,new Date("2028-06-10T03:05:00Z")),0);
  assert.equal((await post(handlers(owner),{action:"admin-business",retentionMonths:0})).status,400);assert.equal((await post(handlers(owner),{action:"admin-business",email:"bad",retentionMonths:24})).status,400);
  const pub=await (await get(handlers())).json() as any;assert.deepEqual(pub.business,{legalName:"L",taxId:"X",address:"A",email:"b@x.test"});assert.equal(pub.retentionMonths,60);
 });
 await test("bot check: bookings and waiting list need a valid token when it is on; other actions do not",async()=>{
  const s=fixture(),b=booking("human",valeria,720);s.bookings.push(b);await seed(s);const seen:string[]=[];
  const h=createSalonHandlers({db,identity:async()=>null,access:{},turnstile:{siteKey:"site",verify:async t=>{seen.push(t);return t==="good"}}});
  assert.equal((await (await get(h)).json() as any).turnstileSiteKey,"site");
  for(const extra of [{},{turnstileToken:""},{turnstileToken:"bad"},{turnstileToken:5},{turnstileToken:"x".repeat(2049)}])assert.equal((await post(h,{...regular("bot"),...extra})).status,403);
  assert.equal((await post(h,join("bot"))).status,403);assert.deepEqual(seen,["bad"]);
  assert.equal((await post(h,{...regular("ok"),turnstileToken:"good"})).status,200);assert.equal((await post(h,{action:"cancel-customer",token:b.token})).status,200);
 });
 await test("speed: a booking stays fast and cheap with 5,000 past appointments",async()=>{
  const s=fixture();for(let i=0;i<5000;i++){const start=600+(i%8)*60;s.bookings.push({...booking("old-"+i,valeria,start),date:addDays("2024-01-01",Math.floor(i/8)),status:"completed"})}
  await seed();const st=insertState(db,s).slice(1);for(let i=0;i<st.length;i+=500)await db.batch(st.slice(i,i+500));
  const t=performance.now();assert.equal((await post(handlers(),regular("fast"))).status,200);const ms=performance.now()-t;console.log("booking with 5,000 past appointments: "+ms.toFixed(0)+"ms");assert(ms<1000);
 });
}finally{await mf.dispose()}
