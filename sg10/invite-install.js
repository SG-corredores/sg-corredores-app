(()=>{"use strict";
const ios=/iPad|iPhone|iPod/i.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
const customer=location.pathname.endsWith("/portal.html"),zone=customer?"clientes":"empleados";
if(!customer&&!ios)return;
const login=document.getElementById("login");if(!login)return;
const expected=new URL(customer?"./portal.html":"./Index.html",location.href);
const guide=new URL("./instalar.html",location.href);
const standalone=navigator.standalone===true||matchMedia("(display-mode: standalone)").matches;
function parseCustomerCode(value){
  const found=[...new Set(String(value).match(/\bSG[CE]-[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g)||[])];
  if(found.length!==1)return null;
  const code=found[0],encoded=code.slice(4),binary=atob(encoded.replace(/-/g,"+").replace(/_/g,"/")+"=");
  if(binary.length!==32||btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")!==encoded)return null;
  return {key:code.startsWith("SGC-")?"sg-acceso":"sg-invitacion",token:Array.from(binary,c=>c.charCodeAt(0).toString(16).padStart(2,"0")).join("")};
}
const details=document.createElement("details");details.style.cssText="margin:12px 0;padding:12px;border:1px solid #d5b66e;border-radius:12px";
if(customer)details.open=true;
const summary=document.createElement("summary");summary.textContent=customer?"Introducir código de cliente":"Tengo una invitación";summary.style.cssText="font-weight:700;cursor:pointer";
const p=document.createElement("p");p.textContent=customer?"Pega el código personal o el mensaje de WhatsApp completo.":"Pega el enlace personal que has copiado de WhatsApp.";
const input=document.createElement("textarea");input.rows=2;input.maxLength=4000;input.placeholder=customer?"Código de cliente":"Pegar enlace de invitación";input.setAttribute("aria-label",customer?"Código de cliente":"Enlace de invitación");input.autocomplete="off";input.autocapitalize="off";input.spellcheck=false;input.style.cssText="width:100%;font-size:16px";
const button=document.createElement("button");button.type="button";button.textContent=customer?"Activar acceso":"Activar mi invitación";button.style.cssText="display:block;width:100%;margin-top:8px";
const status=document.createElement("p");status.setAttribute("role","status");
if(customer&&ios&&!standalone){p.textContent="En iPhone, instala primero SG Clientes: Compartir > Añadir a pantalla de inicio. Abre el icono y pega allí tu código de cliente.";input.hidden=true;button.hidden=true;}
button.onclick=()=>{try{
 if(customer&&ios&&!standalone){status.textContent="Abre el icono instalado para activar tu código.";return;}
 let parsed=customer?parseCustomerCode(input.value):null;
 if(!parsed){
  const u=new URL(input.value.trim());
  if(u.origin!==expected.origin||u.username||u.password||!((u.pathname===expected.pathname)||(u.pathname===guide.pathname&&u.searchParams.get("zona")===zone)))throw Error();
  const h=new URLSearchParams(u.hash.slice(1));const keys=["sg-acceso","sg-invitacion"].filter(k=>h.has(k));
  if(keys.length!==1||! /^[a-f0-9]{64}$/.test(h.get(keys[0])||""))throw Error();
  parsed={key:keys[0],token:h.get(keys[0])};
 }
 const next=new URL(expected.href);next.searchParams.set("sg_invite","1");next.hash=parsed.key+"="+parsed.token;input.value="";location.replace(next.href);if(location.search===next.search&&location.hash===next.hash)location.reload();
}catch{status.textContent=customer?"Código no válido. Copia el código completo de WhatsApp o pega el mensaje entero.":"El enlace no es válido para esta aplicación. Copia la invitación completa y vuelve a pegarla.";}};details.append(summary,p,input,button,status);login.append(details);
})();