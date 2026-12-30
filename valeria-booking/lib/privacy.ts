import {customerKey,localNow,type State} from "./salon.ts";
export const DEFAULT_RETENTION_MONTHS=24;
export const RETENTION_CHOICES=[12,24,36,48,60];
export const retentionMonths=(s:Pick<State,"retentionMonths">)=>RETENTION_CHOICES.includes(s.retentionMonths??0)?s.retentionMonths!:DEFAULT_RETENTION_MONTHS;
export function monthsBefore(date:string,months:number){
 const [y,m,d]=date.split("-").map(Number),total=y*12+m-1-months,year=Math.floor(total/12),month=total%12;
 return new Date(Date.UTC(year,month,Math.min(d,new Date(Date.UTC(year,month+1,0)).getUTCDate()))).toISOString().slice(0,10);
}
/** Removes one client from the calendar history, waiting list, notes and message log. */
export function eraseCustomer(s:State,email:string):number{
 const key=customerKey(email),mine=(x:{email:string})=>customerKey(x.email)===key;
 const ids=new Set([...s.bookings.filter(mine),...s.waitlist.filter(mine)].map(x=>x.id));
 s.bookings=s.bookings.filter(x=>!mine(x));s.waitlist=s.waitlist.filter(x=>!mine(x));delete s.customerNotes[key];
 for(const log of [s.sentMessages,s.deliveryAttempts] as Record<string,unknown>[])for(const k of Object.keys(log))if(ids.has(k.split(":")[1]))delete log[k];
 return ids.size;
}
/** Deletes every client whose last appointment or waiting list date is older than the retention period. */
export async function purgeExpired(db:D1Database,now=new Date()):Promise<number>{
 const row=await db.prepare("SELECT state FROM studio WHERE id=1").first<{state:string}>();if(!row)return 0;
 const s=JSON.parse(row.state) as State,cutoff=monthsBefore(localNow(s.timezone,now).date,retentionMonths(s));
 const recent="(SELECT email FROM bookings WHERE date>=?1 UNION SELECT email FROM waitlist WHERE json_extract(data,'$.until')>=?1)";
 const due=await db.prepare(`SELECT count(*) AS n FROM (SELECT email FROM bookings UNION SELECT email FROM waitlist) WHERE email NOT IN ${recent}`).bind(cutoff).first<{n:number}>();
 if(!due?.n)return 0;
 // The version step makes any change being saved at the same moment reload first.
 await db.batch([
  db.prepare("UPDATE studio SET version=version+1 WHERE id=1"),
  db.prepare(`DELETE FROM customer_notes WHERE id NOT IN ${recent}`).bind(cutoff),
  // Work out who is recent once, before any rows disappear.
  db.prepare(`DELETE FROM calendar WHERE id IN (SELECT 'booking:'||id FROM bookings WHERE email NOT IN ${recent}) OR id IN (SELECT 'hold:'||id FROM waitlist WHERE email NOT IN ${recent})`).bind(cutoff),
  db.prepare(`DELETE FROM bookings WHERE email NOT IN ${recent}`).bind(cutoff),
  db.prepare(`DELETE FROM waitlist WHERE email NOT IN ${recent}`).bind(cutoff),
  db.prepare("DELETE FROM messages WHERE instr(id,':')>0 AND substr(substr(id,instr(id,':')+1),1,instr(substr(id,instr(id,':')+1)||':',':')-1) NOT IN (SELECT id FROM bookings UNION SELECT id FROM waitlist)"),
 ]);
 return due.n;
}
