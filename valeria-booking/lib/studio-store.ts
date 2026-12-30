import {BOOKING_CONFIGURATION_VERSION,addDays,configureValeria,customerKey,defaultState,localNow,normalizeState,reconcileWaitlist,type State} from "./salon.ts";
export const MAX_ATTEMPTS=12;
export class CalendarBusy extends Error {constructor(){super("Calendar busy")}}
const mentions=(e:unknown,...codes:string[])=>{let v:unknown=e;for(let i=0;i<5&&v;i++){const s=String(v);if(codes.some(c=>s.includes(c)))return true;v=typeof v==="object"&&v!==null&&"cause" in v?v.cause:null}return false};
export const overlapError=(e:unknown)=>mentions(e,"salon_calendar_overlap","salon_invalid_interval");

// Customer requests load only upcoming appointments plus the ones they hold a token for.
// Without a scope everything is loaded, which only signed-in staff need.
export type Scope={tokens:unknown[]};
type Row={table:string;id:string;cols:Record<string,string|number|null>};
type Snapshot=Map<string,{row:Row;print:string}>;
const COLLECTIONS=["bookings","blocks","closures","waitlist","customerNotes","sentMessages","deliveryAttempts"] as const;
const loaded=new WeakMap<State,Snapshot>();

function settings(s:State){const x:Record<string,unknown>={...s};for(const k of COLLECTIONS)delete x[k];return JSON.stringify(x)}
function rows(s:State):Snapshot{
 const out:Snapshot=new Map(),add=(table:string,id:string,cols:Row["cols"])=>out.set(table+":"+id,{row:{table,id,cols},print:JSON.stringify(cols)});
 for(const b of s.bookings){
  add("bookings",b.id,{token:b.token,staff_id:b.staffId,date:b.date,start_min:b.start,end_min:b.end,busy_end:b.busyEnd,status:b.status,email:customerKey(b.email),data:JSON.stringify(b)});
  if(b.status!=="cancelled")add("calendar","booking:"+b.id,{staff_id:b.staffId,date:b.date,start_min:b.start,end_min:b.busyEnd,expires:null});
 }
 for(const b of s.blocks){add("blocks",b.id,{date:b.date,data:JSON.stringify(b)});add("calendar","block:"+b.id,{staff_id:b.staffId,date:b.date,start_min:b.start,end_min:b.end,expires:null})}
 for(const c of s.closures)add("closures",c.id,{data:JSON.stringify(c)});
 for(const w of s.waitlist){
  add("waitlist",w.id,{token:w.token,status:w.status,email:customerKey(w.email),data:JSON.stringify(w)});
  if(w.status==="offered"&&w.offer)add("calendar","hold:"+w.id,{staff_id:w.offer.staffId,date:w.offer.date,start_min:w.offer.start,end_min:w.offer.busyEnd,expires:w.offer.expires});
 }
 for(const [k,v] of Object.entries(s.customerNotes))add("customer_notes",k,{data:v});
 for(const k of new Set([...Object.keys(s.sentMessages),...Object.keys(s.deliveryAttempts)]))add("messages",k,{data:JSON.stringify({sentAt:s.sentMessages[k],attempt:s.deliveryAttempts[k]})});
 return out;
}
function upsert(db:D1Database,{table,id,cols}:Row){
 const names=Object.keys(cols);
 return db.prepare(`INSERT INTO ${table} (id,${names.join()}) VALUES (?${",?".repeat(names.length)})`+(table==="calendar"?"":` ON CONFLICT(id) DO UPDATE SET ${names.map(n=>n+"=excluded."+n).join()}`)).bind(id,...Object.values(cols));
}
/** Statements that write a complete state into an empty database. */
export const insertState=(db:D1Database,s:State,version=0)=>[db.prepare("INSERT INTO studio (id,version,state) VALUES (1,?,?)").bind(version,settings(s)),...[...rows(s).values()].map(x=>upsert(db,x.row))];

/** One transaction: version check, removals, then changed rows. Returns false if someone else saved first. */
export async function saveStudio(db:D1Database,version:number,state:State,origin:State=state):Promise<boolean>{
 const before=loaded.get(origin);if(!before)throw Error("State was not loaded from the database");
 const after=rows(state),remove:D1PreparedStatement[]=[],write:D1PreparedStatement[]=[];
 for(const [key,x] of before){const next=after.get(key);if(!next||(x.row.table==="calendar"&&next.print!==x.print))remove.push(db.prepare(`DELETE FROM ${x.row.table} WHERE id=?`).bind(x.row.id))}
 for(const [key,x] of after)if(before.get(key)?.print!==x.print)write.push(upsert(db,x.row));
 try{await db.batch([db.prepare("UPDATE studio SET version=?,state=? WHERE id=1").bind(version+1,settings(state)),...remove,...write]);return true}
 catch(e){if(mentions(e,"salon_version_required"))return false;throw e}
}
export async function readStudio(db:D1Database,scope?:Scope):Promise<{state:State;version:number}>{
 const text=(v:unknown)=>typeof v==="string"?v:"",[a,b]=[text(scope?.tokens[0]),text(scope?.tokens[1])],since=addDays(localNow().date,-1);
 for(let i=0;i<MAX_ATTEMPTS;i++){
  // A batch is a transaction, so all tables are read at the same version.
  const [studio,bookings,waitlist,blocks,closures,notes,messages]=await db.batch<any>([
   db.prepare("SELECT version,state FROM studio WHERE id=1"),
   scope?db.prepare("SELECT data FROM bookings WHERE date>=? UNION SELECT data FROM bookings WHERE token IN (?,?)").bind(since,a,b):db.prepare("SELECT data FROM bookings ORDER BY rowid"),
   scope?db.prepare("SELECT data FROM waitlist WHERE status IN ('waiting','offered') UNION SELECT data FROM waitlist WHERE token IN (?,?)").bind(a,b):db.prepare("SELECT data FROM waitlist ORDER BY rowid"),
   scope?db.prepare("SELECT data FROM blocks WHERE date>=? ORDER BY rowid").bind(since):db.prepare("SELECT data FROM blocks ORDER BY rowid"),
   db.prepare("SELECT data FROM closures ORDER BY rowid"),
   db.prepare("SELECT id,data FROM customer_notes WHERE ?").bind(scope?0:1),
   db.prepare("SELECT id,data FROM messages WHERE ?").bind(scope?0:1),
  ]);
  const row=studio.results[0];
  if(!row){await db.prepare("INSERT OR IGNORE INTO studio (id,version,state) VALUES (1,0,?)").bind(settings(defaultState)).run();continue}
  const parse=(r:D1Result<any>)=>r.results.map(x=>JSON.parse(x.data)),sent=messages.results.map(x=>[x.id,JSON.parse(x.data)] as const);
  const state=normalizeState({...JSON.parse(row.state),bookings:parse(bookings),waitlist:parse(waitlist),blocks:parse(blocks),closures:parse(closures),
   customerNotes:Object.fromEntries(notes.results.map(x=>[x.id,x.data])),
   sentMessages:Object.fromEntries(sent.filter(([,m])=>m.sentAt).map(([k,m])=>[k,m.sentAt])),
   deliveryAttempts:Object.fromEntries(sent.filter(([,m])=>m.attempt).map(([k,m])=>[k,m.attempt]))} as State);
  loaded.set(state,rows(state));
  if((state.configurationVersion??0)>=BOOKING_CONFIGURATION_VERSION)return {state,version:row.version};
  if(scope){await readStudio(db);continue} // Settings upgrades must see every appointment.
  await saveStudio(db,row.version,configureValeria(state),state);
 }
 throw new CalendarBusy()
}
export async function syncedStudio(db:D1Database,scope?:Scope):Promise<State>{
 for(let i=0;i<MAX_ATTEMPTS;i++){const {state,version}=await readStudio(db,scope);if(!reconcileWaitlist(state))return state;if(await saveStudio(db,version,state))return state}
 throw new CalendarBusy()
}
export async function mutateStudio<T>(db:D1Database,fn:(s:State)=>T|Response|(()=>T),scope?:Scope):Promise<T|Response>{
 for(let i=0;i<MAX_ATTEMPTS;i++){
  const {state,version}=await readStudio(db,scope);
  reconcileWaitlist(state);
  const result=fn(state);
  if(result instanceof Response)return result;
  reconcileWaitlist(state);
  if(await saveStudio(db,version,state))return typeof result==="function"?(result as ()=>T)():result;
 }
 throw new CalendarBusy()
}
