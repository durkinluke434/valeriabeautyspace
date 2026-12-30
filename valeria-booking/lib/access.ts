import {createRemoteJWKSet,jwtVerify,type JWTVerifyGetKey} from "jose";
import type {Identity} from "./permissions.ts";
export type AccessSettings={teamDomain?:string;audience?:string};
const keySets=new Map<string,JWTVerifyGetKey>();
export type AccessResult={identity:Identity|null;problem?:string};
const cookieToken=(req:Request)=>/(?:^|;\s*)CF_Authorization=([^;]+)/.exec(req.headers.get("cookie")??"")?.[1];
/**
 * Identity from Cloudflare Access. Only a signed token for this exact application counts, from the
 * Cf-Access-Jwt-Assertion header or the CF_Authorization cookie. Plain headers such as
 * Cf-Access-Authenticated-User-Email are never trusted. Anything missing, unsigned, expired or
 * misconfigured means "not signed in"; "problem" explains why without revealing any setting.
 */
export async function checkAccess(req:Request,{teamDomain,audience}:AccessSettings,keys?:JWTVerifyGetKey):Promise<AccessResult>{
 const no=(problem:string):AccessResult=>({identity:null,problem});
 const team=teamDomain?.trim().toLowerCase().replace(/^https:\/\//,"").replace(/\/$/,""),aud=audience?.trim();
 if(!team)return no("ACCESS_TEAM_DOMAIN is not set on the Worker.");
 if(!aud)return no("ACCESS_AUD is not set on the Worker.");
 if(!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team))return no("ACCESS_TEAM_DOMAIN should look like your-team.cloudflareaccess.com.");
 const token=req.headers.get("cf-access-jwt-assertion")||cookieToken(req);
 if(!token)return no("no Cloudflare login reached the app. Turn on Access for this Worker (All traffic), then sign in again.");
 const issuer="https://"+team;
 let jwks=keys??keySets.get(issuer);
 if(!jwks){jwks=createRemoteJWKSet(new URL(issuer+"/cdn-cgi/access/certs"));keySets.set(issuer,jwks)}
 try{
  const {payload}=await jwtVerify(token,jwks,{issuer,audience:aud,algorithms:["RS256"],requiredClaims:["exp","iat"]});
  const email=typeof payload.email==="string"?payload.email.trim().toLowerCase():"";
  if(payload.type==="org"||!email.includes("@"))return no("the Cloudflare login has no email address.");
  return {identity:{userId:email,email}};
 }catch(e){
  const {code,claim}=e as {code?:string;claim?:string};
  if(code==="ERR_JWT_EXPIRED")return no("your login has expired. Reload the page.");
  if(claim==="aud")return no("ACCESS_AUD does not match this Access application.");
  if(claim==="iss"||code==="ERR_JWKS_NO_MATCHING_KEY")return no("ACCESS_TEAM_DOMAIN does not match the team you signed in to.");
  if(code?.startsWith("ERR_JW"))return no("the Cloudflare login could not be verified.");
  return no("could not fetch the login keys. Check that ACCESS_TEAM_DOMAIN is your real team domain.");
 }
}
export const accessIdentity=async(req:Request,s:AccessSettings,keys?:JWTVerifyGetKey)=>(await checkAccess(req,s,keys)).identity;
