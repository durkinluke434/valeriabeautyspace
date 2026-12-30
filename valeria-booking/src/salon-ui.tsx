"use client";
import React from "react";
import {X} from "lucide-react";
import {hasStartingPrice,type Service,type bookingView} from "@/lib/salon";
export type Lang="en"|"es";
export type Receipt=ReturnType<typeof bookingView>;
// The dashboard lives under /admin, which Cloudflare Access protects. Customers use the public API.
export const onAdmin=location.pathname.startsWith("/admin");
export const siteUrl=location.origin+"/";
export async function api(p?:any,query=""){const r=await fetch((onAdmin?"/admin/api":"/api/salon")+query,{redirect:"manual",...(p?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(p)}:{cache:"no-store" as const})});if(r.type==="opaqueredirect")throw Error("Your session has expired. Reload the page to sign in again.");const d=await r.json() as any;if(!r.ok)throw Error(d.error||"Something went wrong");return d}
export const money=(n:number,lang:Lang="en")=>new Intl.NumberFormat(lang==="es"?"es-ES":"en-IE",{style:"currency",currency:"EUR",maximumFractionDigits:2,minimumFractionDigits:0}).format(n);
export const svcName=(s:Service,lang:Lang)=>lang==="es"?s.es:s.name;
export const categoryName=(c:string,l:Lang)=>l==="en"?({Hands:"Nails",Feet:"Pedicure",Eyes:"Brows & lashes"}[c]||c):({Hands:"Uñas",Feet:"Pedicura",Extensions:"Extensiones",Extras:"Extras",Waxing:"Depilación",Eyes:"Cejas y pestañas"}[c]||c);
export const servicePrice=(s:Service,l:Lang)=>s.priceMode==="consultation"?(l==="es"?"Consulta":"Consultation"):(s.priceMode==="from"?(l==="es"?"Desde ":"From "):"")+money(s.price,l);
export const appointmentPrice=(services:Service[],l:Lang,total=services.reduce((n,s)=>n+s.price,0))=>(hasStartingPrice(services)?(l==="es"?"Desde ":"From "):"")+money(total,l);
export const initials=(n:string)=>n.split(" ").map(x=>x[0]).slice(0,2).join("").toUpperCase();
const statuses:Record<string,string>={confirmed:"Confirmada",cancelled:"Cancelada",completed:"Completada","no-show":"No asistió",waiting:"En espera",offered:"Ofrecida",booked:"Reservada",withdrawn:"Retirada",expired:"Caducada"};
export const statusLabel=(s:string,l:Lang)=>l==="es"?(statuses[s]||s):s.replace("-"," ");
const errors:Record<string,string>={
 "The security check failed. Please try again.":"La comprobación de seguridad ha fallado. Inténtalo de nuevo.",
 "This client has an upcoming appointment. Cancel it first.":"Este cliente tiene una cita pendiente. Cancélala primero.",
 "Enter a valid email address.":"Introduce un correo válido.",
 "Choose how long to keep client data.":"Elige cuánto tiempo conservar los datos.",
 "Your session has expired. Reload the page to sign in again.":"Tu sesión ha caducado. Recarga la página para volver a entrar.",
 "Too many requests. Please wait a minute and try again.":"Demasiadas solicitudes. Espera un minuto e inténtalo de nuevo.",
 "Matching appointments are available. Choose an available time instead.":"Hay citas compatibles disponibles. Elige un horario disponible.",
 "This booking cannot be rescheduled.":"No se puede cambiar esta cita.",
 "Choose a valid date.":"Elige una fecha válida.",
 "Choose a valid date and time.":"Elige fecha y hora válidas.",
 "Choose a different appointment time.":"Elige otro horario.",
 "Staff sign-in required.":"Se requiere acceso de profesional.",
 "Choose a valid closure range.":"Elige un intervalo de cierre válido.",
 "This date range contains confirmed appointments. Reschedule or cancel them first.":"Hay citas confirmadas en este intervalo. Cámbialas o cancélalas primero.",
 "This date range overlaps an existing closure.":"Este intervalo coincide con un cierre existente.",
 "Closure not found.":"No se ha encontrado el cierre.",
 "Permission denied.":"Permiso denegado.",
 "JSON request required.":"Se requiere una solicitud JSON.",
 "Use the secure booking link to manage your appointment.":"Usa el enlace seguro para gestionar tu cita.",
 "Unable to join this waiting list. Review your details or contact the salon.":"No se pudo acceder a la lista de espera. Revisa tus datos o contacta con el salón.",
 "Administrator sign-in required.":"Se requiere acceso de administrador.",
 "The calendar is temporarily unavailable.":"El calendario no está disponible temporalmente.",
 "Could not save. Please try again.":"No se pudo guardar. Inténtalo de nuevo.",
 "Choose valid services, technician and time.":"Elige tratamientos, profesional y horario válidos.",
 "That time is no longer available. Please choose another.":"Ese horario ya no está disponible. Elige otro.",
 "Please enter your name, email and phone. Use international format (+34…) for WhatsApp.":"Introduce nombre, correo y teléfono. Usa el formato internacional (+34…) para WhatsApp.",
 "Booking not found.":"No se ha encontrado la reserva.",
 "This booking cannot be cancelled.":"Esta cita no se puede cancelar.",
 "Past appointments cannot be cancelled.":"No se pueden cancelar citas pasadas.",
 "Please select valid dates, services and contact details.":"Selecciona fechas, servicios y datos de contacto válidos.",
 "Waiting list request not found.":"No se ha encontrado la solicitud de lista de espera.",
 "You already have a matching waiting list request. Use your saved link.":"Ya tienes una solicitud igual. Usa el enlace guardado.",
 "This offer has expired or is no longer available.":"Esta oferta ha caducado o ya no está disponible.",
 "This request is no longer active.":"Esta solicitud ya no está activa.",
 "This time is unavailable.":"Este horario no está disponible.",
 "Select a valid time range.":"Selecciona un intervalo de tiempo válido.",
 "This overlaps an appointment, preparation buffer or waiting list offer.":"Coincide con una cita, tiempo de preparación u oferta de lista de espera.",
 "Enter a valid service name, duration and price.":"Introduce nombre, duración y precio válidos.",
 "Enter valid working hours and break settings.":"Introduce un horario y descansos válidos.",
 "Enter a studio name.":"Introduce el nombre del salón.",
 "Invalid appointment.":"Cita no válida.",
 "Only confirmed appointments can be updated.":"Solo se pueden modificar citas confirmadas.",
 "Customer not found.":"No se ha encontrado el cliente.",
 "This message is no longer due.":"El mensaje ya no está pendiente.",
 "Calendar changed. Please retry.":"El calendario ha cambiado. Inténtalo de nuevo.",
};
export const errorText=(e:unknown,l:Lang)=>{const s=e instanceof Error?e.message:String(e);if(s.startsWith("Login check: "))return s;return l==="es"?(errors[s]||"Ha ocurrido un error. Inténtalo de nuevo."):s};
export function TextField({label,...props}:React.InputHTMLAttributes<HTMLInputElement>&{label:string}){return <label className="field"><span>{label}</span><input {...props}/></label>}
export function Modal({title,children,close,lang="en"}:{title:string;children:React.ReactNode;close:()=>void;lang?:Lang}){React.useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape")close()};document.addEventListener("keydown",onKey);return()=>document.removeEventListener("keydown",onKey)},[close]);return <div className="modal-backdrop" onClick={close}><div role="dialog" aria-modal="true" aria-label={title} className="modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><h2>{title}</h2><button className="icon-btn" aria-label={lang==="es"?"Cerrar":"Close"} onClick={close}><X size={22}/></button></div>{children}</div></div>}
