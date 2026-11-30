// QR version 5-L, byte mode, mask 0. No external service receives the transfer secret.
export function qrMatrix(text){
 const size=37,dataLen=108,eccLen=26,bytes=new TextEncoder().encode(text);if(bytes.length>106)throw Error("QR demasiado largo");
 const bits=[];const add=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push((v>>>i)&1);};add(4,4);add(bytes.length,8);for(const b of bytes)add(b,8);add(0,Math.min(4,dataLen*8-bits.length));while(bits.length%8)bits.push(0);
 const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>(a<<1)|b,0));for(let i=0;data.length<dataLen;i++)data.push(i%2?17:236);
 const mul=(a,b)=>{let r=0;while(b){if(b&1)r^=a;b>>>=1;a<<=1;if(a&256)a^=285;}return r;};let divisor=[1],root=1;for(let i=0;i<eccLen;i++){const next=new Array(divisor.length+1).fill(0);divisor.forEach((v,j)=>{next[j]^=v;next[j+1]^=mul(v,root);});divisor=next;root=mul(root,2);}
 const rs=new Array(eccLen).fill(0);for(const b of data){const factor=b^rs.shift();rs.push(0);for(let i=0;i<eccLen;i++)rs[i]^=mul(divisor[i+1],factor);}
 const payload=data.concat(rs),m=Array.from({length:size},()=>new Array(size).fill(null));const set=(x,y,v)=>{if(x>=0&&x<size&&y>=0&&y<size)m[y][x]=v?1:0;};
 for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
 for(const [cx,cy] of [[3,3],[size-4,3],[3,size-4]])for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){let d=Math.max(Math.abs(x),Math.abs(y));set(cx+x,cy+y,d!==2&&d!==4);}
 for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)set(30+x,30+y,Math.max(Math.abs(x),Math.abs(y))!==1);
 const fmt=0x77c4,bit=i=>(fmt>>>i)&1;for(let i=0;i<=5;i++)set(8,i,bit(i));set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));for(let i=9;i<15;i++)set(14-i,8,bit(i));for(let i=0;i<8;i++)set(size-1-i,8,bit(i));for(let i=8;i<15;i++)set(8,size-15+i,bit(i));set(8,size-8,1);
 let k=0;for(let right=size-1;right>=1;right-=2){if(right===6)right=5;const up=((right+1)&2)===0;for(let v=0;v<size;v++){const y=up?size-1-v:v;for(let j=0;j<2;j++){const x=right-j;if(m[y][x]!==null)continue;const b=k<payload.length*8?(payload[k>>>3]>>>(7-(k&7)))&1:0;k++;set(x,y,b^((x+y)%2===0?1:0));}}}return m;
}
const BASE="https://sg-corredores.github.io/sg-corredores-app/";
const tokenPattern=/^[a-f0-9]{32}$/i;
const linkFor=(surface,code)=>BASE+(surface==="clientes"?"portal.html":"Index.html")+"#sg-d="+code;
const button=(text,action)=>{const b=document.createElement("button");b.type="button";b.textContent=text;b.onclick=action;return b;};
const para=(text)=>{const p=document.createElement("p");p.textContent=text;return p;};
async function call(api,body){
 if(!api)throw Error("No se pudo conectar.");
 const r=await api.functions.invoke("sg10-device-transfer",{body});
 if(r.error){const j=await r.error.context?.json?.().catch(()=>null);throw Error(j?.error||"No se pudo cambiar de dispositivo.");}
 if(!r.data?.ok)throw Error("No se confirmó la operación.");
 return r.data;
}
function drawQR(canvas,link){
 const m=qrMatrix(link),scale=7;canvas.width=canvas.height=(m.length+8)*scale;canvas.style.cssText="display:block;width:min(100%,290px);height:auto;margin:12px auto;image-rendering:pixelated";const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle="#000";m.forEach((row,y)=>row.forEach((v,x)=>{if(v)ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale);}));
}
export function openDeviceDialog(api,surface){
 if(document.getElementById("sgDeviceDialog"))return;
 const dialog=document.createElement("dialog");dialog.id="sgDeviceDialog";dialog.className="sg10-dialog";dialog.style.cssText="width:min(94vw,440px);max-height:90dvh;overflow:auto";
 const h=document.createElement("h2");h.textContent="Cambiar de dispositivo";
 const info=para("Genera un QR personal y escanéalo con la cámara del dispositivo nuevo. Caduca en 2 minutos y se utiliza una sola vez. No lo compartas por WhatsApp.");
 const output=document.createElement("div"),status=para("");status.setAttribute("role","status");
 let activeCode=null,timer=null,busy=false,closed=false;
 function clear(){activeCode=null;if(timer!==null)clearInterval(timer);timer=null;output.replaceChildren();}
 const generate=button("Generar QR de acceso",async()=>{
  if(busy)return;if(!confirm("¿Autorizar otro dispositivo a acceder con tu misma cuenta?"))return;
  busy=true;generate.disabled=true;clear();status.textContent="Generando código privado…";
  try{
   const result=await call(api,{action:"create"});
   if(closed){await call(api,{action:"cancel"}).catch(()=>{});return;}
   if(!tokenPattern.test(result.code)||!Number.isFinite(Date.parse(result.expires)))throw Error("No se recibió un código válido.");
   activeCode=result.code;const link=linkFor(surface,result.code),canvas=document.createElement("canvas");canvas.setAttribute("aria-label","QR personal de cambio de dispositivo");drawQR(canvas,link);
   const expires=para(""),code=para(result.code.match(/.{1,4}/g).join(" "));code.style.cssText="font-family:monospace;overflow-wrap:anywhere;user-select:all;text-align:center";
   const copy=button("Copiar enlace de acceso",async()=>{if(!activeCode)return;try{await navigator.clipboard.writeText(link);status.textContent="Enlace copiado. Pégalo en el dispositivo nuevo.";}catch{status.textContent="Copia el código que aparece debajo del QR.";}});
   const cancel=button("Cancelar código",async()=>{try{await call(api,{action:"cancel"});clear();status.textContent="Código cancelado.";}catch(e){status.textContent=e.message;}});
   output.replaceChildren(canvas,expires,para("También puedes introducir este código en la pantalla de acceso del dispositivo nuevo:"),code,copy,cancel);
   const tick=()=>{const left=Math.max(0,Math.ceil((Date.parse(result.expires)-Date.now())/1000));expires.textContent="Caduca en "+left+" segundos";if(!left){clear();status.textContent="El código ha caducado o ya se ha utilizado.";}};timer=setInterval(tick,250);tick();status.textContent="En el nuevo dispositivo, confirma el acceso. Si usas la APK o el icono instalado, pega allí el código o enlace.";
  }catch(e){status.textContent=e.message;}
  finally{busy=false;generate.disabled=false;}
 });
 const others=button("Cerrar las demás sesiones",async()=>{
  if(!confirm("¿Cerrar todas las demás sesiones de esta cuenta, manteniendo este dispositivo? Los demás dispositivos dejarán de renovar su sesión."))return;
  others.disabled=true;try{const result=await api.auth.signOut({scope:"others"});if(result.error)throw result.error;status.textContent="Las otras sesiones se han revocado. Los accesos ya emitidos pueden durar hasta que caduquen.";}catch(e){status.textContent=e.message;}finally{others.disabled=false;}
 });
 const close=button("Cerrar",()=>dialog.close());dialog.append(h,info,generate,output,status,others,para("Para mantener los dos dispositivos, no cierres las demás sesiones."),close);document.body.append(dialog);dialog.showModal();
 dialog.addEventListener("close",()=>{closed=true;clear();dialog.remove();},{once:true});
}
function codeFrom(text,surface){
 const raw=text.trim().replace(/\s/g,"");if(tokenPattern.test(raw))return raw.toUpperCase();
 try{const u=new URL(text.trim()),expected=new URL(linkFor(surface,""));if(u.origin!==expected.origin||u.pathname!==expected.pathname||u.username||u.password)return null;const p=new URLSearchParams(u.hash.slice(1));const code=p.get("sg-d");return tokenPattern.test(code||"")?code.toUpperCase():null;}catch{return null;}
}
export function installDeviceReceiver({host,getApi,surface,onSession,pendingInvite}){
 if(!host||host.querySelector("[data-sg-device-receiver]"))return;
 const details=document.createElement("details");details.dataset.sgDeviceReceiver="1";details.style.cssText="margin:15px 0;padding:12px;border:1px solid #b99a60;border-radius:12px";
 const summary=document.createElement("summary");summary.textContent="Cambiar de dispositivo";summary.style.cssText="font-weight:700;cursor:pointer";
 const input=document.createElement("textarea");input.rows=2;input.maxLength=220;input.placeholder="Código o enlace del dispositivo anterior";input.setAttribute("aria-label","Código personal de cambio de dispositivo");input.autocomplete="off";input.spellcheck=false;input.style.cssText="width:100%;font-size:16px;resize:vertical";
 const status=para("");status.setAttribute("role","status");
 const submit=button("Activar este dispositivo",async()=>{
  const code=codeFrom(input.value,surface);if(!code){status.textContent="Introduce un código válido de esta aplicación.";return;}
  if(pendingInvite?.()){status.textContent="Hay una invitación pendiente. Completa ese acceso o pide ayuda al administrador.";return;}
  submit.disabled=true;
  try{
   const api=getApi();if(!api)throw Error("No se pudo conectar.");
   const current=await api.auth.getSession();if(current.error)throw current.error;if(current.data.session)throw Error("Ya hay una cuenta abierta. Cierra su sesión antes de activar otro acceso.");
   status.textContent="Activando acceso…";
   const result=await call(api,{action:"redeem",code});
   input.value="";
   const signed=await api.auth.setSession({access_token:result.access_token,refresh_token:result.refresh_token});if(signed.error||!signed.data.session)throw signed.error||Error("No se inició la sesión.");
   try{await onSession(signed.data.session);}catch(e){await api.auth.signOut({scope:"local"}).catch(()=>{});throw e;}
   status.textContent="Dispositivo activado. Puedes conservar ambos accesos o cerrar los demás desde Ajustes.";
  }catch(e){status.textContent=e.message;}finally{submit.disabled=false;}
 });
 details.append(summary,para("Desde el dispositivo antiguo, abre Cambiar de dispositivo y genera un QR. Escanéalo o pega aquí el código de un solo uso."),input,submit,status);host.append(details);
 const fragment=new URLSearchParams(location.hash.slice(1));const code=fragment.get("sg-d");
 if(tokenPattern.test(code||"")&&fragment.size===1){history.replaceState(null,"",location.pathname+location.search);details.open=true;input.value=code.toUpperCase();status.textContent="Confirma para activar este dispositivo.";}
}
