// Calendar and historical load lookup, deterministic and read-only.
const normalize=s=>String(s??"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
const weekdays=["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
const weekdayPattern=/\b(?:(?:el|del|en) )?(?:(?:pasado|anterior) )?(domingo|lunes|martes|miercoles|jueves|viernes|sabado)(?: (?:pasado|anterior|de la semana pasada))?\b/;
const latestPattern=/\b(?:(?:el|del|en el|de la|la) )?(?:ultimo dia(?: de carga)?|ultima (?:jornada(?: de carga)?|carga)|dia anterior de carga|anterior dia de carga|anterior jornada de carga|ultima vez que se cargo)\b/;
const relativePattern=/\b(?:anteayer|antes de ayer|ayer|hoy)\b/;
const who=/\b(?:quien(?:es)?|que clientes|cuales clientes|cuales son los clientes)\b/;
const action=/\b(?:se (?:llevo|llevaron|cargo|cargaron)|llevo|llevaron|llevaba[n]?|lleva[n]?|cargo|cargaron|carga[n]?|ha[n]? llevado|ha[n]? cargado|salio|salieron|se envio|enviaron)\b/;
function shift(base,offset){const d=new Date(base+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);}
export function spokenDate(text,today){
 const explicit=String(text).match(/\b20\d{2}-\d{2}-\d{2}\b/)?.[0];if(explicit)return explicit;
 const q=normalize(text),m=q.match(weekdayPattern);
 if(m){const current=new Date(today+"T12:00:00Z").getUTCDay(),target=weekdays.indexOf(m[1]);let delta=(current-target+7)%7;if(delta===0)delta=7;return shift(today,-delta);}
 const relative=q.match(relativePattern)?.[0];
 return relative?shift(today,relative==="hoy"?0:relative==="ayer"?-1:-2):null;
}
export function parseLoadQuestion(text,today){
 const q=normalize(text),latest=q.match(latestPattern),weekday=q.match(weekdayPattern),relative=q.match(relativePattern),explicit=String(text).match(/\b20\d{2}-\d{2}-\d{2}\b/)?.[0];
 if(!latest&&!weekday&&!relative&&!explicit)return null;
 if(!latest&&!action.test(q))return null;
 if(/\b(?:pidio|pidieron|pide[n]?|pedido[s]?|compro|compraron|compra[n]?)\b/.test(q)&&!action.test(q))return null;
 if(relative?.[0]==="hoy"&&!latest&&!/\b(?:llevo|llevaron|cargo|cargaron|carga[n]?|ha[n]? llevado|ha[n]? cargado|salio|salieron|se envio|enviaron)\b/.test(q))return null;
 if(!who.test(q)&&! /\b(?:cuantos?|cuantas?|dime|consulta|resumen|que|cual)\b/.test(q))return null;
 if(/^(?:(?:oye )?aguacatin )?(?:registra|anota|apunta|confirma|modifica|cambia|elimina|anula|asigna|imprime)\b/.test(q))return null;
 let term=q.replace(latestPattern," ").replace(weekdayPattern," ").replace(relativePattern," ").replace(/\b20\d{2} \d{2} \d{2}\b/g," ").replace(who," ").replace(action," ").replace(/\b(?:oye|aguacatin|dime|por favor|consulta|resumen|quiero saber|me puedes decir)\b/g," ").replace(/\b(?:cuantos?|cuantas?|cantidad|total|clientes?|de|del|el|la|los|las|en|que|se|para|hubo|mercancia|productos?)\b/g," ").replace(/\s+/g," ").trim();
 const original=String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
 const displayTerm=term.split(" ").map(w=>original.find(o=>normalize(o)===w)||w).join(" ");
 return {term,displayTerm,day:latest?null:spokenDate(text,today),latest:Boolean(latest),previous:Boolean(latest&&/\banterior\b/.test(q))};
}
function forms(w){const s=new Set([w]);if(w.endsWith("s"))s.add(w.slice(0,-1));if(w.endsWith("es"))s.add(w.slice(0,-2));if(w.endsWith("ces"))s.add(w.slice(0,-3)+"z");return s;}
function matches(term,data){const words=normalize([data.product,data.variety].filter(Boolean).join(" ")).split(" ");return !term||term.split(" ").every(t=>words.some(w=>[...forms(t)].some(v=>forms(w).has(v))));}
const amount=v=>{if(v===null||v===undefined||v==="")return null;const n=Number(String(v).replace(",","."));return Number.isFinite(n)&&n>=0?n:null;};
const format=n=>n.toLocaleString("es-ES",{maximumFractionDigits:3});
function units(map){return [...map.entries()].filter(([,n])=>n>0).map(([u,n])=>format(n)+" "+(({cajas:n===1?"caja":"cajas",sacos:n===1?"saco":"sacos",pales:n===1?"palet":"palets",kg:"kg",bultos:n===1?"bulto":"bultos"})[u]||u)).join(" y ")||"cantidad no registrada";}
function sum(map,key,n){if(n!==null&&n>0)map.set(key,(map.get(key)||0)+n);}
export function summarizeLoad(rows,clients,term,day,displayTerm=term){
 const selected=rows.map(r=>r.data||{}).filter(x=>x.date===day&&x.status==="Cargado"&&matches(term,x));
 const display=day.split("-").reverse().join("/");
 if(!selected.length)return "El "+display+" no hay cargas confirmadas"+(displayTerm?" de "+displayTerm:"")+".";
 const names=new Map(clients.map(r=>[r.id,r.data?.name||"Cliente sin nombre"])),groups=new Map(),total=new Map();let totalKg=0;
 for(const x of selected){
  const key=x.clientId||"",g=groups.get(key)||{name:names.get(key)||"Cliente sin identificar",units:new Map(),kg:0};let u=x.quantityUnit||"cajas",n=amount(x.boxes);
  if(u==="pales"){const p=amount(x.sgBoughtPallets);if(p&&p>0)n=p;else if(n&&n>0)u="cajas";else n=null;}
  const kg=x.weightMode==="fixed"?(amount(x.boxes)||0)*(amount(x.kgPerBox)||0):amount(x.kg);
  if(u==="kg")n=kg&&kg>0?kg:n;
  sum(g.units,u,n);sum(total,u,n);if(u!=="kg"&&kg&&kg>0){g.kg+=kg;totalKg+=kg;}
  groups.set(key,g);
 }
 const list=[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,"es"));
 return "El "+display+", "+(displayTerm||"la mercancía")+" — carga confirmada para "+list.length+" "+(list.length===1?"cliente":"clientes")+":\n"+list.map(g=>g.name+": "+units(g.units)+(g.kg?" ("+format(g.kg)+" kg de peso registrado)":"")).join("\n")+"\nTotal: "+units(total)+(totalKg?" ("+format(totalKg)+" kg de peso registrado en cajas, sacos o palets)":"")+". Solo cargas confirmadas.";
}
export async function historicalLoad({api,workspace,today,query,clients}){
 let day=query.day;
 if(query.latest){
  let q=api.from("sg_purchases").select("data").eq("workspace_id",workspace).eq("data->>status","Cargado");
  q=query.previous?q.lt("data->>date",today):q.lte("data->>date",today);
  const latest=await q.order("data->>date",{ascending:false}).limit(1);
  if(latest.error)throw latest.error;day=latest.data?.[0]?.data?.date;
  if(!day)return "No encuentro ninguna jornada de carga confirmada.";
 }
 if(!day||day>today)return "Esa fecha todavía no tiene una carga histórica confirmada.";
 const rows=[];
 for(let offset=0;;offset+=500){
  const result=await api.from("sg_purchases").select("id,data").eq("workspace_id",workspace).eq("data->>date",day).eq("data->>status","Cargado").order("id",{ascending:true}).range(offset,offset+499);
  if(result.error)throw result.error;rows.push(...result.data);if(result.data.length<500)break;
 }
 return summarizeLoad(rows,clients,query.term,day,query.displayTerm);
}
