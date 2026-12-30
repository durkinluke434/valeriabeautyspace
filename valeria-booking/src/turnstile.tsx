import React,{useEffect,useRef} from "react";
type Api={render:(el:HTMLElement,o:Record<string,unknown>)=>string;remove:(id:string)=>void};
const SRC="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading:Promise<Api>|undefined;
function load(){return loading??=new Promise<Api>((ok,no)=>{const s=document.createElement("script");s.src=SRC;s.async=true;s.onload=()=>ok((window as unknown as {turnstile:Api}).turnstile);s.onerror=()=>{loading=undefined;s.remove();no(new Error("blocked"))};document.head.appendChild(s)})}
/** Cloudflare's bot check. Tokens work once, so change "attempt" after every failed submission. */
export function BotCheck({siteKey,lang,attempt,onToken}:{siteKey?:string;lang:"en"|"es";attempt:number;onToken:(t:string)=>void}){
 const box=useRef<HTMLDivElement>(null),[blocked,setBlocked]=React.useState(false);
 useEffect(()=>{
  if(!siteKey)return;let id="",gone=false,api:Api|undefined;onToken("");setBlocked(false);
  load().then(a=>{if(gone||!box.current)return;api=a;id=a.render(box.current,{sitekey:siteKey,language:lang,theme:"light",size:"flexible",callback:onToken,"expired-callback":()=>onToken(""),"error-callback":()=>{onToken("");setBlocked(true);return true}})}).catch(()=>!gone&&setBlocked(true));
  return()=>{gone=true;if(id)api?.remove(id)};
 },[siteKey,lang,attempt]);
 if(!siteKey)return null;
 return <div className="bot-check"><div ref={box}/>{blocked&&<p className="warning" role="alert">{lang==="es"?"No se pudo cargar la comprobación de seguridad. Desactiva el bloqueador de contenido o recarga la página.":"The security check could not load. Turn off your content blocker or reload the page."}</p>}</div>;
}
