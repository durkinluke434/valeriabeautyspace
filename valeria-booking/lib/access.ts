import {createRemoteJWKSet,jwtVerify,type JWTVerifyGetKey} from "jose";
import type {Identity} from "./permissions.ts";
export type AccessSettings={teamDomain?:string;audience?:string};
const keySets=new Map<string,JWTVerifyGetKey>();
/**
 * Identity from Cloudflare Access. Only a signed token for this exact application counts;
 * plain headers such as Cf-Access-Authenticated-User-Email are never trusted.
 * Anything missing, unsigned, expired or misconfigured means "not signed in".
 */
export async function accessIdentity(req:Request,{teamDomain,audience}:AccessSettings,keys?:JWTVerifyGetKey):Promise<Identity|null>{
 const token=req.headers.get("cf-access-jwt-assertion"),team=teamDomain?.trim().toLowerCase().replace(/^https:\/\//,"").replace(/\/$/,"");
 if(!token||!audience?.trim()||!team||!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team))return null;
 const issuer="https://"+team;
 let jwks=keys??keySets.get(issuer);
 if(!jwks){jwks=createRemoteJWKSet(new URL(issuer+"/cdn-cgi/access/certs"));keySets.set(issuer,jwks)}
 try{
  const {payload}=await jwtVerify(token,jwks,{issuer,audience:audience.trim(),algorithms:["RS256"],requiredClaims:["exp","iat","email"]});
  const email=typeof payload.email==="string"?payload.email.trim().toLowerCase():"";
  return payload.type==="app"&&email.includes("@")?{userId:email,email}:null;
 }catch{return null}
}
