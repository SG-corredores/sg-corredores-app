import { authenticateWorker } from "../_shared/sg10-worker.ts";
import webpush from "npm:web-push@3.6.7";

type Job = { job_id: number; token: string; endpoint: string | null; p256dh: string; auth_key: string; kind: string; event_id: number; portal: boolean; client_name: string | null; article: string | null; actor_name: string | null; occurred_at: string };
const titles: Record<string, string> = {
  pedido_cliente: "Pedido nuevo de cliente", mensaje_cliente: "Mensaje nuevo de cliente", nuevo_pedido: "Nuevo pedido", nuevo_articulo: "Artículo añadido", articulo_comprado: "Artículo comprado",
  precio: "Precio actualizado", puesto: "Puesto actualizado", pedido_modificado: "Pedido modificado",
  pedido_eliminado: "Pedido eliminado", mercancia_cargada: "Mercancía cargada", factura_recibida: "Factura recibida",
  factura_discrepancia: "Diferencia en factura", factura_sin_pedido: "Factura sin pedido", incidencia: "Reclamación o incidencia", comision_revision: "Comisión para revisar", gmail_desconectado: "Gmail desconectado", ia_sin_saldo: "Las facturas no se están leyendo", gmail_atascado: "Correos sin leer",
  nueva_foto: "Nueva fotografía", actualizacion: "Nueva actualización",
};

const alerts: Record<string, string> = {
  gmail_desconectado: "Vuelve a conectarlo en Ajustes · Gmail de empresa",
  ia_sin_saldo: "OpenAI no responde o se ha quedado sin saldo. Recarga la cuenta y seguirá sola",
  gmail_atascado: "Hay correos con facturas que la app no consigue leer",
};
function allowedEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && !url.hash
      && (["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com",
        "android.googleapis.com", "notify.windows.com"].includes(url.hostname)
        || url.hostname.endsWith(".notify.windows.com"));
  } catch {
    return false;
  }
}


type NativeJob={job_id:number;lease_token:string;device_token:string|null;event_id:number;kind:string};
function b64url(bytes:Uint8Array){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");}
const enc=new TextEncoder();
let cachedFcm:{project:string;access:string;until:number}|null=null;
async function fcmAuth(){
 if(cachedFcm&&cachedFcm.until>Date.now()+60000)return cachedFcm;
 const raw=Deno.env.get("FCM_SERVICE_ACCOUNT_JSON");if(!raw)throw Error("fcm_not_configured");
 const a=JSON.parse(raw);if(a.type!=="service_account"||!a.private_key||!a.client_email||!/^[-a-z0-9]{4,80}$/.test(a.project_id))throw Error("fcm_bad_config");
 const now=Math.floor(Date.now()/1000);
 const unsigned=b64url(enc.encode(JSON.stringify({alg:"RS256",typ:"JWT"})))+"."+b64url(enc.encode(JSON.stringify({iss:a.client_email,scope:"https://www.googleapis.com/auth/firebase.messaging",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600})));
 const key=await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(a.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"")),c=>c.charCodeAt(0)),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
 const assertion=unsigned+"."+b64url(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,enc.encode(unsigned))));
 const res=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),signal:AbortSignal.timeout(8000)});
 if(!res.ok)throw Error("fcm_oauth_"+res.status);
 const value=await res.json();if(!value.access_token)throw Error("fcm_no_token");
 cachedFcm={project:a.project_id,access:value.access_token,until:Date.now()+Number(value.expires_in||3600)*1000};return cachedFcm;
}
async function sendNative(db:any){
 const stats={claimed:0,sent:0,failed:0,configured:!!Deno.env.get("FCM_SERVICE_ACCOUNT_JSON")};
 if(!stats.configured)return stats;
 const {data,error}=await db.rpc("sg10_claim_native_push",{p_limit:24});if(error){console.error("native claim",error.code);return {...stats,error:"claim"};}
 const jobs:NativeJob[]=data??[];stats.claimed=jobs.length;
 if(!jobs.length)return stats;
 let auth:Awaited<ReturnType<typeof fcmAuth>>|null=null;
 try{auth=await fcmAuth();}catch{console.error("FCM credential authentication failed");}
 for(let i=0;i<jobs.length;i+=8){
 await Promise.all(jobs.slice(i,i+8).map(async job=>{
 let result="done";
 if(job.device_token){
 result="retry";
 if(auth)try{
 const response=await fetch("https://fcm.googleapis.com/v1/projects/"+auth.project+"/messages:send",{method:"POST",headers:{Authorization:"Bearer "+auth.access,"Content-Type":"application/json"},body:JSON.stringify({message:{token:job.device_token,data:{kind:job.kind,event:String(job.event_id)},android:{priority:"HIGH",ttl:"3600s",notification:{title:alerts[job.kind]?titles[job.kind]:"SG Corredores",body:alerts[job.kind]??"Nuevo pedido recibido",channel_id:"sg_new_orders_v1",notification_priority:"PRIORITY_MAX",default_sound:true,default_vibrate_timings:true,visibility:"PRIVATE",proxy:"ALLOW",tag:"sg-order-"+job.event_id}}}}),signal:AbortSignal.timeout(8000)});
 if(response.ok){stats.sent++;result="done";}
 else{const body=await response.json().catch(()=>({}));if(body?.error?.details?.some((d:any)=>d.errorCode==="UNREGISTERED"))result="gone";console.error("FCM send status",response.status);}
 }catch{console.error("FCM transport failed");}
 if(result!=="done")stats.failed++;
 }
 const finish=await db.rpc("sg10_finish_native_push",{p_id:job.job_id,p_lease:job.lease_token,p_result:result});if(finish.error)console.error("native finish",finish.error.code);
 }));
 }
 return stats;
}

// Private staff messages. Runs after the order notices and never interrupts them.
type MessageJob={job_id:number;lease_token:string;endpoint:string|null;p256dh:string|null;auth_key:string|null;device_token:string|null;message_id:string;body:string;person:string|null;addressee:string|null;kind:"message"|"repeat"|"reply"|"alert"};
async function sendMessages(db:any,vapid:{subject:string;publicKey:string;privateKey:string}|null){
 const stats={claimed:0,sent:0,failed:0};
 try{
 const {data,error}=await db.rpc("sg10_claim_staff_message_push",{p_limit:24});
 if(error){console.error("message claim",error.code);return stats;}
 const jobs:MessageJob[]=data??[];stats.claimed=jobs.length;
 for(let i=0;i<jobs.length;i+=8)await Promise.all(jobs.slice(i,i+8).map(async job=>{
 let result="done";
 const who=job.person||"SG Corredores",call=(job.addressee?job.addressee+", tengo":"Tengo")+" una cosa importante que decirte",title=({message:call,repeat:call,reply:who+" contesta",alert:who+" no ha confirmado tu recado"})[job.kind].slice(0,80),body=((job.kind==="message"||job.kind==="repeat")?who+": "+job.body:job.body).slice(0,240);
 try{
 if(job.device_token){
 const auth=await fcmAuth();
 const response=await fetch("https://fcm.googleapis.com/v1/projects/"+auth.project+"/messages:send",{method:"POST",headers:{Authorization:"Bearer "+auth.access,"Content-Type":"application/json"},body:JSON.stringify({message:{token:job.device_token,data:{kind:"recado",message:job.message_id},android:{priority:"HIGH",ttl:"21600s",notification:{title,body,channel_id:"sg_new_orders_v1",notification_priority:"PRIORITY_MAX",default_sound:true,default_vibrate_timings:true,visibility:"PRIVATE",proxy:"ALLOW",tag:"sg-recado-"+job.message_id}}}}),signal:AbortSignal.timeout(8000)});
 if(response.ok)stats.sent++;
 else{const detail=await response.json().catch(()=>({}));result=detail?.error?.details?.some((d:any)=>d.errorCode==="UNREGISTERED")?"gone":"retry";console.error("message FCM",response.status);}
 }else if(job.endpoint&&vapid&&allowedEndpoint(job.endpoint)){
 await webpush.sendNotification({endpoint:job.endpoint,keys:{p256dh:job.p256dh!,auth:job.auth_key!}},JSON.stringify({kind:"recado",title,body,tag:"sg-recado-"+job.message_id,portal:false}),{TTL:21600,urgency:"high",timeout:7500,vapidDetails:vapid});
 stats.sent++;
 }
 }catch(error){const status=(error as {statusCode?:number}).statusCode;result=status===404||status===410?"gone":"retry";}
 if(result!=="done")stats.failed++;
 const finish=await db.rpc("sg10_finish_staff_message_push",{p_id:job.job_id,p_lease:job.lease_token,p_result:result});if(finish.error)console.error("message finish",finish.error.code);
 }));
 }catch(error){console.error("message push",error instanceof Error?error.name:"unknown");}
 return stats;
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const worker = await authenticateWorker(request);
  if (!worker) return new Response(null, { status: 401 });
  const vapid = {
    subject: Deno.env.get("VAPID_SUBJECT") ?? "",
    publicKey: Deno.env.get("VAPID_PUBLIC_KEY") ?? "",
    privateKey: Deno.env.get("VAPID_PRIVATE_KEY") ?? "",
  };
  
  const { db, checkOnly } = worker;
  if (!vapid.subject || !vapid.publicKey || !vapid.privateKey) {
    if(checkOnly)return Response.json({error:"Faltan secretos VAPID.",native_configured:!!Deno.env.get("FCM_SERVICE_ACCOUNT_JSON")},{status:503});
    return Response.json({web_error:"Faltan secretos VAPID.",native:await sendNative(db),messages:await sendMessages(db,null)});
  }
  if (checkOnly) {
    try {
      webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
      return Response.json({ ready: true, public_key: vapid.publicKey, native_configured: !!Deno.env.get("FCM_SERVICE_ACCOUNT_JSON") });
    } catch {
      return Response.json({ error: "Configuración VAPID no válida." }, { status: 503 });
    }
  }
  const native = await sendNative(db);
  const { data, error } = await db.rpc("sg10_claim_push", { p_limit: 24 });
  if (error) return Response.json({ error: error.code }, { status: 500 });
  const timestamp=new Intl.DateTimeFormat("es-ES",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Madrid"});
  let sent = 0, failed = 0;
  const jobs: Job[] = data;
  for (let offset = 0; offset < jobs.length; offset += 8) {
    await Promise.all(jobs.slice(offset, offset + 8).map(async (job) => {
      let result = "done";
      if (job.endpoint && allowedEndpoint(job.endpoint)) {
        try {
          await webpush.sendNotification({ endpoint: job.endpoint, keys: { p256dh: job.p256dh, auth: job.auth_key } },
            JSON.stringify({ title: titles[job.kind] ?? "SG Corredores", body: [job.client_name,job.kind === "mensaje_cliente" ? "" : job.article,job.actor_name,timestamp.format(new Date(job.occurred_at))].filter(Boolean).join(" · ").slice(0,240),
              tag: "sg-event-" + job.event_id, event: job.event_id, portal: job.portal }),
            { TTL: 21600, urgency: "high", timeout: 7500, vapidDetails: vapid });
          sent++;
        } catch (error) {
          failed++;
          const status = (error as { statusCode?: number }).statusCode;
          result = status === 404 || status === 410 ? "gone" : "retry";
        }
      }
      const finish = await db.rpc("sg10_finish_push", { p_id: job.job_id, p_token: job.token, p_result: result });
      if (finish.error) console.error("sg10-push completion", finish.error.code);
    }));
  }
  const messages = await sendMessages(db, vapid);
  return Response.json({ claimed: jobs.length, sent, failed, native, messages });
});
