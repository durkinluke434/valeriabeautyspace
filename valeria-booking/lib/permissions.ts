import {messageQueue,type State,type WaitEntry} from "./salon.ts";
export type Identity={userId:string;email:string};
export type Role={kind:"owner"}|{kind:"staff";staffId:string}|{kind:"customer"};
export type AccessConfig={ownerEmail?:string;staffByUserId?:string};
export function resolveRole(user:Identity|null,config:AccessConfig):Role {
 if(!user?.userId||!user.email)return {kind:"customer"};
 // ownerEmail may hold several addresses separated by commas.
 const owners=(config.ownerEmail??"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
 if(owners.includes(user.email.trim().toLowerCase()))return {kind:"owner"};
 try{const map=JSON.parse(config.staffByUserId??"{}") as unknown;if(map&&typeof map==="object"&&!Array.isArray(map)&&Object.hasOwn(map,user.userId)){const id=(map as Record<string,unknown>)[user.userId];if(typeof id==="string"&&id.length>0&&id.length<=160)return {kind:"staff",staffId:id}}}catch{}
 return {kind:"customer"};
}
export const isOperator=(r:Role)=>r.kind!=="customer";
export function activeRole(r:Role,s:State):Role{return r.kind==="staff"&&!s.staff.some(x=>x.id===r.staffId&&x.active)?{kind:"customer"}:r}
export const ownsStaff=(r:Role,staffId:unknown)=>r.kind==="owner"||(r.kind==="staff"&&staffId===r.staffId);
export function ownsWait(r:Role,w:WaitEntry){return ownsStaff(r,w.offer?.staffId??w.staffId)}
// Every admin-* operation is owner-only. Staff operations have a distinct namespace.
export const OWNER_ACTIONS=new Set(["admin-service","admin-staff","admin-settings","admin-customer-note","admin-status","admin-reschedule","admin-block","admin-unblock","admin-withdraw-waitlist","admin-message-sent","admin-closure","admin-unclosure","admin-business","admin-erase-customer"]);
export const STAFF_ACTIONS=new Set(["staff-status","staff-reschedule","staff-block","staff-unblock","staff-withdraw-waitlist","staff-message-sent","staff-closure","staff-unclosure"]);
export const isAdminAction=(action:string)=>OWNER_ACTIONS.has(action);
export const isStaffAction=(action:string)=>STAFF_ACTIONS.has(action);
export function canAdminAction(role:Role,action:string,_s:State,_p:Record<string,unknown>):boolean{return role.kind==="owner"&&isAdminAction(action)}
export function canStaffAction(role:Role,action:string,s:State,p:Record<string,unknown>):boolean{
 if(role.kind!=="staff"||activeRole(role,s).kind!=="staff"||!isStaffAction(action))return false;
 switch(action){
 case "staff-status":return ownsStaff(role,s.bookings.find(b=>b.id===p.id)?.staffId);
 case "staff-reschedule":return ownsStaff(role,s.bookings.find(b=>b.id===p.id)?.staffId)&&ownsStaff(role,p.staffId);
 case "staff-block":case "staff-closure":return ownsStaff(role,p.staffId);
 case "staff-unblock":return ownsStaff(role,s.blocks.find(b=>b.id===p.id)?.staffId);
 case "staff-unclosure":return ownsStaff(role,s.closures.find(c=>c.id===p.id)?.staffId);
 case "staff-withdraw-waitlist":{const w=s.waitlist.find(x=>x.id===p.id);return !!w&&ownsWait(role,w)}
 case "staff-message-sent":return ownsStaff(role,messageQueue(s).find(m=>m.key===p.key)?.staffId);
 default:return false;
 }
}
export function operatorView(s:State,r:Role){
 if(r.kind==="owner")return {...s,adminRole:"owner" as const};
 if(r.kind!=="staff"||activeRole(r,s).kind!=="staff")throw Error("operator authorization required");
 const id=r.staffId;
 const bookings=s.bookings.filter(b=>b.staffId===id),blocks=s.blocks.filter(b=>b.staffId===id),waitlist=s.waitlist.filter(w=>ownsWait(r,w));
 const keys=new Set(messageQueue(s).filter(m=>m.staffId===id).map(m=>m.key));
 return {configurationVersion:s.configurationVersion,name:s.name,timezone:s.timezone,currency:s.currency,services:s.services,staff:s.staff.filter(st=>st.id===id),bookings,blocks,waitlist,closures:s.closures.filter(c=>c.staffId==="all"||c.staffId===id),customerNotes:{},
 sentMessages:Object.fromEntries(Object.entries(s.sentMessages).filter(([k])=>keys.has(k))),
 deliveryAttempts:Object.fromEntries(Object.entries(s.deliveryAttempts).filter(([k])=>keys.has(k))),adminRole:"staff" as const};
}
