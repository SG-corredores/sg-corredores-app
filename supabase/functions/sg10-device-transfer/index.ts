import { createClient } from "npm:@supabase/supabase-js@2.89.0";
const origin="https://sg-corredores.github.io";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
const hash=async(code:string)=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code.toUpperCase()))));
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function sessionId(jwt:string){try{let part=jwt.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");part=part.padEnd(Math.ceil(part.length/4)*4,"=");return JSON.parse(atob(part)).session_id;}catch{return null;}}
function eligible(user:any){return user&&!user.is_anonymous&&typeof user.email==="string"&&user.email_confirmed_at&&!(user.factors??[]).some((factor:any)=>factor.status==="verified");}
Deno.serve(async(req)=>{
 const reply=(value:unknown,status=200)=>Response.json(value,{status,headers});
 if(req.method==="OPTIONS")return new Response(null,{headers});
 if(req.method!=="POST")return reply({error:"Método no permitido."},405);
 if(req.headers.get("origin")&&req.headers.get("origin")!==origin)return reply({error:"Origen no permitido."},403);
 try{
  if(Number(req.headers.get("content-length"))>1024)return reply({error:"Solicitud inválida."},400);
  const raw=await req.text();if(raw.length>1024)return reply({error:"Solicitud inválida."},400);
  let body;try{body=JSON.parse(raw);}catch{return reply({error:"Solicitud inválida."},400);}
  const url=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin=createClient(url,key,{auth});
  if(body?.action==="create"||body?.action==="cancel"){
   const jwt=req.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
   if(!jwt)return reply({error:"Inicia sesión."},401);
   const {data:{user},error}=await admin.auth.getUser(jwt);
   const sid=sessionId(jwt);
   if(error||!user||typeof sid!=="string"||!uuid.test(sid))return reply({error:"Inicia sesión de nuevo."},401);
   if(!eligible(user))return reply({error:"Esta cuenta requiere iniciar sesión con su PIN o correo habitual. Si no tienes acceso, solicita ayuda al administrador."},403);
   const active=await admin.rpc("sg10_device_source_active",{p_user:user.id,p_session:sid});
   if(active.error)throw active.error;
   if(active.data!==true)return reply({error:"Tu sesión no está autorizada."},403);
   if(body.action==="cancel"){
    const cancelled=await admin.from("sg10_device_transfer").delete().eq("user_id",user.id).eq("source_session",sid);
    if(cancelled.error)throw cancelled.error;
    return reply({ok:true});
   }
   const code=hex(crypto.getRandomValues(new Uint8Array(16))).toUpperCase(),expires=new Date(Date.now()+120000).toISOString();
   const saved=await admin.from("sg10_device_transfer").upsert({digest:await hash(code),user_id:user.id,source_session:sid,created_at:new Date().toISOString(),expires_at:expires},{onConflict:"user_id"});
   if(saved.error)throw saved.error;
   return reply({ok:true,code,expires});
  }
  if(body?.action!=="redeem"||typeof body.code!=="string"||!/^[a-f0-9]{32}$/i.test(body.code))return reply({error:"Código de cambio de dispositivo no válido."},400);
  const claimed=await admin.rpc("sg10_device_claim",{p_digest:await hash(body.code)});
  if(claimed.error)throw claimed.error;
  if(!claimed.data)return reply({error:"El código ha caducado, se ha utilizado o se ha cancelado."},403);
  const profile=await admin.auth.admin.getUserById(claimed.data);
  const account=profile.data.user;
  if(profile.error||!eligible(account))return reply({error:"Accede con tu PIN o correo habitual."},403);
  const client=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")??Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!,{auth});
  // Generate and redeem the Auth token entirely on the server. Never put Auth tokens in the QR.
  const link=await admin.auth.admin.generateLink({type:"magiclink",email:account!.email!});
  if(link.error||link.data.user?.id!==claimed.data||!link.data.properties?.hashed_token)throw Error("Unable to create independent session");
  const signed=await client.auth.verifyOtp({token_hash:link.data.properties.hashed_token,type:"email"});
  if(signed.error||!signed.data.session||signed.data.user?.id!==claimed.data)throw Error("Unable to establish independent session");
  return reply({ok:true,access_token:signed.data.session.access_token,refresh_token:signed.data.session.refresh_token});
 }catch(e){console.error("sg10-device-transfer",e instanceof Error?e.name:"error");return reply({error:"No se pudo cambiar de dispositivo. Genera un nuevo código o entra con tu acceso habitual."},502);}
});