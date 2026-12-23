import {parseLoadQuestion,historicalLoad,spokenDate} from "./last-load.js?v=10.0.0-rc.180";
import { openDeviceDialog, installDeviceReceiver } from "./device-transfer.js?v=10.0.0-rc.180";
import { prepareWhatsAppInvite, attachInbox, detachPush, esc as html, formatPallets, invoke, isOrderRequest, matchCompany, orderUnitLabel, normalized, readPallets, readRelease, validNumber, version } from "./common.js?v=10.0.0-rc.180";
import { installWalkie } from "./walkie.js?v=10.0.0-rc.180";
import { installOperations } from "./operations.js?v=10.0.0-rc.180";
import { installCommissions } from "./commissions.js?v=10.0.0-rc.180";
import { installMessages } from "./recados.js?v=10.0.0-rc.180";
import { installLive } from "./aguacatin-live.js?v=10.0.0-rc.180";
import { priceOutlook } from "./market-outlook.js?v=10.0.0-rc.180";
import { clientHistory, matchLine, frequentProducts, usualMissing, formatPrice, shortDate } from "./order-hints.js?v=10.0.0-rc.180";

window.sg10PalletText = formatPallets;
window.sg10UsualMissing = (client,date) => usualMissing(records.orders,client,d,{date});
window.sg10ReadPallets = readPallets;
window.sgDemoPedido ??= () => false;
const header = document.querySelector("#app header");
const notices = document.createElement("button");
notices.type = "button";
notices.className = "secondary sg10-bell";
notices.textContent = "🔔 Avisos";
notices.setAttribute("aria-expanded","false");
const noticePanel = document.createElement("section");
noticePanel.className = "sg10-inbox";
noticePanel.hidden = true;
noticePanel.setAttribute("aria-label","Avisos");
header.append(notices,noticePanel);

const primaryRoutes = [
  ["Inicio","inicio"], ["Pedidos","hoja"], ["Compras","compras"], ["Más","more"],
];
const nav = $("nav");
const compactNavStyle=document.createElement("style");compactNavStyle.textContent=`#app #nav{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr));overflow:visible!important;gap:4px!important}#app #nav button{min-width:0!important;width:100%!important;max-width:100%!important;padding:12px 2px!important;font-size:clamp(11px,3.5vw,16px)!important;white-space:normal!important}body.sg-santi #app #nav{grid-template-columns:repeat(2,minmax(0,1fr))}body.sg-santi #app #nav button{font-size:clamp(13px,4vw,18px)!important}.sg10-more-menu{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.sg10-more-menu button{min-width:0;white-space:normal;min-height:48px}`;document.head.append(compactNavStyle);
nav.replaceChildren(...primaryRoutes.map(([label,route]) => {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.route = route;
  button.textContent = label;
  if (route === "resumenpedidos") button.setAttribute("aria-label","Resumen de pedidos");
  button.onclick = () => route === "more" ? openMore() : go(route);
  return button;
}));

function sgCommercialStats(orders,purchases,day,days=30){
  const n=v=>String(v??"").normalize("NFD").replace(/\p{M}/gu,"").trim().toLowerCase().replace(/\s+/g," ");
  const alive=x=>!["Cancelado","Anulado"].includes(x.status)&&x.sgNoCarga!==true;
  const product=x=>[x.product,x.variety,x.caliber||x.calibre].map(v=>String(v??"").trim()).filter(Boolean).join(" · ");
  const key=x=>JSON.stringify([n(x.product),n(x.variety),n(x.caliber||x.calibre)]);
  const unit=x=>x.quantityUnit||"cajas";
  const from=new Date(day+"T12:00:00Z");from.setUTCDate(from.getUTCDate()-days+1);
  const earliest=from.toISOString().slice(0,10);
  const history=x=>alive(x)&&/^\d{4}-\d{2}-\d{2}$/.test(x.date||"")&&x.date>=earliest&&x.date<day&&n(x.product);
  const links=new Map(),prices=[],groups=new Map(),demand=new Map(),clientDays=new Map(),existing=new Set();
  const done=new Set(["Comprado","Cargado","Preparado","Completado","Entregado"]);
  const weekday=v=>new Date(v+"T12:00:00Z").getUTCDay();
  for(const p of purchases){const x=p.data||{};if(!alive(x)||!x.orderId)continue;if(!links.has(x.orderId))links.set(x.orderId,[]);links.get(x.orderId).push(x);}
  function addPrice(x){
    const value=x.priceCents!=null?Number(x.priceCents)/100:x.price==null||x.price===""?NaN:Number(x.price);
    if(!alive(x)||!n(x.product)||!n(x.supplier)||!Number.isFinite(value)||value<0||!["kg","caja","pale"].includes(x.priceUnit)||!/^\d{4}-\d{2}-\d{2}$/.test(x.date||"")||x.date<earliest||x.date>day)return;
    prices.push({key:key(x),product:product(x),supplier:String(x.supplier).trim(),supplierKey:n(x.supplier),price:value,priceUnit:x.priceUnit,date:x.date});
  }
  for(const p of purchases)addPrice(p.data||{});
  for(const order of orders){
    const x=order.data||{}, linked=links.get(order.id)||[];
    if(!alive(x)||!n(x.product)||!x.clientId)continue;
    if(!linked.length)addPrice(x);
    const total=Number(x.boxes);if(!Number.isFinite(total)||total<=0)continue;
    const k=key(x),u=unit(x),gk=JSON.stringify([k,u]);
    if(x.date===day)existing.add(JSON.stringify([x.clientId,gk]));
    if(history(x)){
      if(!clientDays.has(x.clientId))clientDays.set(x.clientId,new Set());
      clientDays.get(x.clientId).add(x.date);
      if(!demand.has(gk))demand.set(gk,{key:k,gk,product:product(x),unit:u,clients:new Map()});
      const cs=demand.get(gk).clients,c=cs.get(x.clientId)||new Map();
      c.set(x.date,(c.get(x.date)||0)+total);cs.set(x.clientId,c);
    }
    if(x.date!==day||done.has(x.status))continue;
    const sourced=linked.filter(p=>unit(p)===u&&(done.has(p.status)||n(p.supplier))).reduce((sum,p)=>{
      const v=Number(u==="pales"?p.sgBoughtPallets:p.boxes);return sum+(Number.isFinite(v)&&v>0?v:0);
    },0);
    const pending=linked.length?Math.max(0,total-sourced):n(x.supplier)?0:total;
    if(pending<=1e-6)continue;
    if(!groups.has(gk))groups.set(gk,{product:product(x),unit:u,clients:new Map(),quantity:0});
    const g=groups.get(gk);g.quantity+=pending;g.clients.set(x.clientId,(g.clients.get(x.clientId)||0)+pending);
  }
  const predictions=[];
  for(const g of demand.values())for(const [id,dates] of g.clients){
    const all=[...(clientDays.get(id)||[])],same=all.filter(v=>weekday(v)===weekday(day)),matched=[...dates].filter(([v])=>weekday(v)===weekday(day));
    const eligible=same.length>=3,base=eligible?same:all,hits=eligible?matched:[...dates];
    if(base.length<3||hits.length<2||hits.length/base.length<0.5||existing.has(JSON.stringify([id,g.gk])))continue;
    predictions.push({id,product:g.product,unit:g.unit,typical:sgCommercialMedian(hits.map(([,q])=>q)),hits:hits.length,base:base.length,frequency:hits.length/base.length,sameWeekday:eligible});
  }
  return {prices,groups:[...groups.values()],demand:[...demand.values()],predictions,earliest,n};
}
function sgCommercialMedian(values){
  const sorted=[...values].sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
  return sorted.length?(sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2):null;
}

function sgMarketForecast(prices,day){
  const oneDay=86400000,dayNum=v=>Date.parse(v+"T00:00:00Z")/oneDay,asOf=dayNum(day);
  const groups=new Map();
  for(const p of prices){
    const t=dayNum(p.date);
    if(!Number.isFinite(t)||t>asOf||t<asOf-90||!Number.isFinite(p.price)||p.price<=0)continue;
    const k=JSON.stringify([p.key,p.priceUnit]);
    if(!groups.has(k))groups.set(k,{key:p.key,product:p.product,priceUnit:p.priceUnit,unitLabel:p.unitLabel,market:p.market||"Compras SG",details:p.details||"",source:p.source||"",days:new Map()});
    const g=groups.get(k);
    if(!g.days.has(t))g.days.set(t,new Map());
    const suppliers=g.days.get(t),supplier=p.supplierKey||p.supplier;
    if(!suppliers.has(supplier))suppliers.set(supplier,[]);
    suppliers.get(supplier).push(p.price);
  }
  function fit(series,at,horizon){
    const recent=series.filter(p=>p.t<=at&&p.t>=at-30),last=recent.at(-1);
    if(recent.length<5||!last||at-last.t>3||last.t-recent[0].t<5)return null;
    const slopes=[];
    for(let i=0;i<recent.length;i++)for(let j=i+1;j<recent.length;j++)slopes.push((Math.log(recent[j].value)-Math.log(recent[i].value))/(recent[j].t-recent[i].t));
    const slope=sgCommercialMedian(slopes),trend=last.value*Math.exp(slope*(at+horizon-last.t));
    if(!Number.isFinite(trend)||trend<=0)return null;
    return {last:last.value,latest:last.t,count:recent.length,trend,flat:last.value};
  }
  const output=[];
  for(const g of groups.values()){
    const series=[...g.days].map(([t,suppliers])=>({t,value:sgCommercialMedian([...suppliers.values()].map(sgCommercialMedian))})).sort((a,b)=>a.t-b.t);
    const byDate=new Map(series.map(p=>[p.t,p.value]));
    const horizons=[];
    for(const h of [1,2,3]){
      const current=fit(series,asOf,h);if(!current)continue;
      const trials=[];
      for(const point of series){
        if(point.t<asOf-60||point.t+h>asOf||!byDate.has(point.t+h))continue;
        const past=fit(series,point.t,h);if(!past)continue;
        const actual=byDate.get(point.t+h);
        trials.push({actual,trend:past.trend,flat:past.flat,last:past.last});
      }
      // Choose between trend and no change on older trials only; assess on later unseen trials.
      const split=Math.floor(trials.length*0.6),train=trials.slice(0,split),test=trials.slice(split);
      const mae=(rows,k)=>rows.length?rows.reduce((sum,r)=>sum+Math.abs(r.actual-r[k]),0)/rows.length:null;
      const method=train.length>=5&&mae(train,"trend")<mae(train,"flat")?"trend":"flat";
      const estimated=current[method],errors=test.map(r=>Math.abs(r.actual-r[method])/r[method]).sort((a,b)=>a-b);
      const radius=errors.length>=8?errors[Math.min(errors.length-1,Math.ceil(errors.length*0.9)-1)]:null;
      const change=estimated/current.last-1;
      const direction=x=>Math.abs(x)<0.035?"Estable":x>0?"Subida":"Bajada";
      const hits=test.filter(r=>direction(r[method]/r.last-1)===direction(r.actual/r.last-1)).length;
      horizons.push({h,estimated,change,direction:direction(change),method,checks:test.length,hits,mae:mae(test,method),relativeError:test.length?test.reduce((sum,r)=>sum+Math.abs(r.actual-r[method])/r.actual,0)/test.length:null,low:radius===null?null:Math.max(0,estimated*(1-radius)),high:radius===null?null:estimated*(1+radius),last:current.last,latest:current.latest,count:current.count});
    }
    output.push({...g,days:undefined,available:horizons.length>0,horizons,count:series.length,latest:series.at(-1)?.t});
  }
  return output.sort((a,b)=>Number(b.available)-Number(a.available)||a.product.localeCompare(b.product,"es")||a.market.localeCompare(b.market,"es"));
}

function sgExternalForecastPrices(briefs,day){
  const seen=new Set(),out=[];
  for(const brief of briefs)for(const q of Array.isArray(brief.report?.quotes)?brief.report.quotes:[]){
    if(!q||typeof q.product!=="string"||typeof q.market!=="string"||!q.market.trim()||typeof q.price!=="number"||!Number.isFinite(q.price)||q.price<=0||q.period_type!=="daily"||!/^\d{4}-\d{2}-\d{2}$/.test(q.date||"")||q.date>day||q.date>brief.report_date||(q.period_start&&q.period_start!==q.date)||(q.period_end&&q.period_end!==q.date)||typeof q.unit!=="string"||!q.unit.trim()||q.unit_confirmed===false||/no indicada|sin unidad|desconocida/i.test(q.unit)||!q.kind||!q.stage||typeof q.url!=="string"||!/^https:\/\//i.test(q.url))continue;
    const dims=[sgMarketIdentity(q),q.market,q.country,q.stage,q.unit,q.kind,q.origin,q.caliber||q.calibre,q.grade||q.quality].map(sgMarketNorm);
    const key=JSON.stringify(dims),dedup=JSON.stringify([key,q.date,q.price]);
    if(seen.has(dedup))continue;seen.add(dedup);
    out.push({key,product:sgMarketQuoteLabel(q),market:q.market,details:[sgMarketQuoteDetails(q),q.stage,q.kind].filter(Boolean).join(" · "),priceUnit:q.unit,unitLabel:q.unit,price:q.price,date:q.date,supplierKey:q.market,source:q.url});
  }
  return out;
}

function sgCanUseMarket(){return Boolean(user&&!user.is_anonymous&&workspace&&(role==="owner"||user.id==="f6254109-e393-4a01-9bc1-5f39a0230367"));}
function sgMarketNorm(v){return String(v??"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim();}
function sgMarketQuestion(text,day){
  const q=sgMarketNorm(text),aliases=[["mercabarna",/\b(mercabarna|barcelona)\b/],["mercamadrid",/\bmercamadrid\b/],["mercabilbao",/\bmercabilbao\b/],["mercavalencia",/\bmercavalencia\b/],["mercasevilla",/\bmercasevilla\b/],["mercalicante",/\bmercalicante\b/],["belgica",/\b(belga[s]?|belgica|belgium|belgie|belgique)\b/],["paises bajos",/\b(holanda|holandes[ae]s?|paises bajos|nederland)\b/],["francia",/\b(francia|frances[ae]s?|rungis)\b/],["italia",/\b(italia|italian[oa]s?)\b/],["marruecos",/\b(marruecos|marroqui(?:es)?)\b/],["alemania",/\b(alemania|aleman[ae]s?)\b/],["portugal",/\b(portugal|portugues[ae]s?)\b/],["agroejido",/\bagroejido\b/],["agroponiente",/\bagroponiente\b/],["belorta",/\bbelorta\b/],["vbt",/\bvbt\b/]];
  const market=aliases.find(([key,re])=>re.test(q)&&!(key==="italia"&&/\buvas?\s+italia\b/.test(q)&&! /\ben\s+italia\b/.test(q)));
  if(!market&&!/\b(origen|subastas?|alhondigas?|cooperativas?|mayoristas?|cotizaciones?|mercados? extranjeros?)\b/.test(q))return null;
  if(/^(anota|apunta|mete|anade|guarda|compra|modifica|cambia|elimina|anula)\b/.test(q)||(/\b(quien|quienes|cliente|clientes)\b/.test(q)&&/\b(llevo|llevaron|pide|pidio|cargado|carga|lleva)\b/.test(q)))return null;
  const stage=/\b(origen|subastas?|alhondigas?|cooperativas?)\b/.test(q)?"origin":/\bmayoristas?\b/.test(q)?"wholesale":"";
  const shift=offset=>{const d=new Date(day+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10)};
  const iso=q.match(/\b(\d{4}-\d{2}-\d{2})\b/),explicit=Boolean(iso||/\b(ayer|anteayer|hoy|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/.test(q));
  const date=iso?iso[1]:/\banteayer\b/.test(q)?shift(-2):/\bayer\b/.test(q)?shift(-1):spokenDate(text,day)||day;
  let product=q.replace(/\b\d{4}-\d{2}-\d{2}\b/g," ");
  for(const [key,re] of aliases){if(key==="italia"&&/\buvas?\s+italia\b/.test(q)&&! /\ben\s+italia\b/.test(q))continue;product=product.replace(re," ");}
  product=product.replace(/\b(como|esta|estan|cuanto|cuantos|cuanta|a|de|del|en|el|la|los|las|un|una|que|tal|me|dime|dame|precio|precios|cotizacion|cotizaciones|ayer|anteayer|hoy|estuvo|estuvieron|hizo|hicieron|vendio|vendieron|cotizo|cotizaron|salio|salieron|se|ha|han|vendido|origen|subasta|subastas|alhondiga|alhondigas|cooperativa|cooperativas|mayorista|mayoristas|mercado|mercados|dia|lunes|martes|miercoles|jueves|viernes|sabado|domingo|pasado|pasada)\b/g," ").replace(/[¿?¡!.,;()]/g," ").replace(/\s+/g," ").trim();
  return {date,market:market?.[0]||"",stage,product,explicit};
}
function sgMarketProductMatch(product,query){const normalize=v=>sgMarketNorm(v).replace(/\bconference\b/g,"conferencia");const p=normalize(product);return normalize(query).split(/\s+/).filter(Boolean).every(w=>p.includes(w)||(/s$/.test(w)&&p.includes(w.slice(0,-1)))||(/es$/.test(w)&&p.includes(w.slice(0,-2))));}
// Keep source designation and explicit varietal fields separate; never guess an unspecified variety.
function sgMarketVariety(q){
  const explicit=String(q.variety||q.variedad||q.cultivar||"").trim();
  if(explicit)return explicit;
  const product=String(q.product||"").trim();
  const match=product.match(/^(?:manzanas?|peras?|uvas?|mandarinas?|aguacates?|pimientos?|tomates?|naranjas?|patatas?|cebollas?|lim[oó]n(?:es)?|kiwis?|mangos?|fresas?|pepinos?|mel[oó]n(?:es)?|sand[ií]as?|kakis?|granadas?|pl[aá]tanos?)\s+(.+)$/i);
  return match?.[1]||"";
}
function sgMarketVarietyKey(q){return sgMarketNorm(sgMarketVariety(q)).replace(/\bconference\b/g,"conferencia");}
function sgMarketIdentity(q){return JSON.stringify([sgMarketNorm(q.product).replace(/\bconference\b/g,"conferencia"),sgMarketVarietyKey(q)]);}
function sgMarketQuoteLabel(q){const p=q.product||"",v=sgMarketVariety(q);return v&&!sgMarketNorm(p).includes(sgMarketNorm(v))?p+" · "+v:p;}
function sgMarketQuoteDetails(q){return [q.caliber||q.calibre,q.grade||q.quality,q.origin].filter(Boolean).join(" · ");}
function sgMarketQuoteMatch(q,query){return sgMarketProductMatch([sgMarketQuoteLabel(q),sgMarketVariety(q),q.caliber||q.calibre,q.grade||q.quality].filter(Boolean).join(" "),query);}
function sgMarketPeriodLabel(row){
  const type={daily:"diaria",weekly:"semanal",monthly:"mensual",publication:"fecha de referencia publicada",ten_day:"periodo de diez días",annual:"anual"}[row.period_type];
  return (type?type+" · ":"")+(row.period_start&&row.period_end&&row.period_start!==row.period_end?row.period_start+" a "+row.period_end:row.date);
}
function sgMarketQuoteRows(briefs,q){
  const seen=new Set(),out=[];
  for(const brief of briefs)for(const row of Array.isArray(brief.report?.quotes)?brief.report.quotes:[]){
    if(!row||typeof row.product!=="string"||typeof row.market!=="string"||typeof row.price!=="number"||!Number.isFinite(row.price)||row.price<0||typeof row.unit!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(row.date||"")||row.date>brief.report_date||row.date>q.date)continue;
    if(q.explicit&&(row.date!==q.date||!["daily","publication"].includes(row.period_type))||!sgMarketQuoteMatch(row,q.product))continue;
    const market=sgMarketNorm([row.market,row.country,row.origin].filter(Boolean).join(" ")),stage=sgMarketNorm(row.stage);
    const variants={"belgica":/belgica|belga|belgium|belgie|belgique|\bvbt\b|belorta/,"paises bajos":/paises bajos|holanda|nederland|netherlands/,"francia":/francia|france|rungis/,"italia":/italia|italy/,"marruecos":/marruecos|morocco|maroc/,"alemania":/alemania|germany|deutschland/,"portugal":/portugal/,"mercabarna":/mercabarna|barcelona/};
    if(q.market&&!(variants[q.market]?variants[q.market].test(market):market.includes(q.market)))continue;
    if(q.stage==="origin"&&!/origen|subasta|alhondiga|cooperativa|productor|farmgate/.test(stage))continue;
    if(q.stage==="wholesale"&&!/mayorista|wholesale/.test(stage))continue;
    const k=JSON.stringify([sgMarketIdentity(row),row.market,row.stage,row.origin,row.caliber||row.calibre,row.grade||row.quality,row.date,row.unit,row.kind,row.price]);if(seen.has(k))continue;seen.add(k);out.push(row);
  }
  out.sort((a,b)=>b.date.localeCompare(a.date)||a.product.localeCompare(b.product,"es")||a.market.localeCompare(b.market,"es"));
  if(!q.explicit){const latest=new Set();return out.filter(row=>{const k=JSON.stringify([sgMarketIdentity(row),row.market,row.stage,row.origin,row.caliber||row.calibre,row.grade||row.quality,row.unit,row.kind]);if(latest.has(k))return false;latest.add(k);return true;});}return out;
}
// Boards that do not allow an app to collect their prices: one tap opens them.
const sgAuctionBoards='<div class="card"><b>Todas las pizarras de hoy</b><p class="muted">Se abren en su página. Estos precios no entran en el radar.</p><p style="display:flex;flex-wrap:wrap;gap:14px">'+[["Almería","almeria"],["Granada","granada"],["Murcia","murcia"],["Alicante","alicante"]].map(([name,id])=>'<a target="_blank" rel="noopener noreferrer" style="padding:10px 0;font-weight:700" href="https://www.fhalmeria.com/pizarra-de-precios/'+id+'">'+name+'</a>').join("")+'</p></div>';
// What someone says as "market": a place, but also "origen", "subastas", "España" or "Almería".
function sgVoicePlace(said,day){
  const text=sgMarketNorm(said),stage=/\b(origen|subastas?|alhondigas?|lonjas?|corridas?|cooperativas?|productor(?:es)?|campo)\b/.test(text)?"origin":/\b(mayoristas?|destino)\b/.test(text)?"wholesale":/\b(almeria|el ejido|ejido|poniente|roquetas|agroejido|agroponiente|agrupa ?2|la union|casi|cehorpa|vega ?canada)\b/.test(text)?"origin":"";
  const almeria=/\b(almeria|andalucia|el ejido|ejido|poniente|roquetas)\b/.test(text);
  const rest=text.replace(/\b(origen|subastas?|alhondigas?|lonjas?|corridas?|cooperativas?|productor(?:es)?|campo|mayoristas?|destino|mercados?|precios?|almeria|andalucia|el ejido|ejido|poniente|roquetas|espana|espanol(?:es|as?)?|nacional(?:es)?|extranjer[oa]s?|europe[oa]s?|europa|internacional(?:es)?|fuera|tod[oa]s?|en|de|del|el|la|las|los|y|hoy|ahora)\b/g," ").replace(/[^a-z0-9 ]+/g," ").replace(/\s+/g," ").trim();
  return {stage,almeria,foreign:/\b(extranjer[oa]s?|europe[oa]s?|europa|internacional(?:es)?|fuera)\b/.test(text),spain:/\b(espana|espanol(?:es|as?)?|nacional(?:es)?)\b/.test(text),market:rest?sgMarketQuestion("precio origen en "+rest,day)?.market||rest:""};
}
const sgMarketSpoken=row=>/^UE · National average/.test(row.market)?"media de "+(row.country||row.market.slice(-3,-1)):row.market;
const sgIsSpanish=row=>/^(espana|spain|es|esp)$/.test(sgMarketNorm(row.country))||/\(es\)|^merca|agroejido/.test(sgMarketNorm(row.market));
const sgInPlace=(row,place)=>(!place.spain||sgIsSpanish(row))&&(!place.foreign||place.spain||!sgIsSpanish(row))&&(!place.almeria||/agroejido|agroponiente|agrupa ?2|la union|\bcasi\b|cehorpa|costa de almeria|vega ?canada|san isidro|almeria/.test(sgMarketNorm(row.market)));
const sgIsCut=row=>/subasta/.test(sgMarketNorm(row.stage)),sgKnown=value=>/\bno (especific|public|indic)/.test(sgMarketNorm(value))?"":value||"";
// Short figures for the voice assistant: no product means the biggest moves, or the whole last session at origin.
async function sgMarketForVoice({product,market,date}){
  if(!sgCanUseMarket())throw Error("Esta cuenta no tiene acceso al radar.");
  const place=sgVoicePlace(market,today()),q={product,market:place.market,stage:place.stage,date:date||today(),explicit:false};
  const start=new Date(q.date+"T12:00:00Z");start.setUTCDate(start.getUTCDate()-30);
  const {data:briefs,error}=await api.from("sg10_market_briefs").select("report_date,report").eq("workspace_id",workspace).gte("report_date",start.toISOString().slice(0,10)).lte("report_date",q.date).order("report_date",{ascending:false}).limit(31);
  if(error)throw Error("No he podido consultar el radar.");
  const groups=new Map();
  // One report at a time: together, only the latest quote of each would survive. The cuts of an auction are one price range.
  for(const brief of briefs||[])for(const row of sgMarketQuoteRows([brief],q)){
    if(!sgInPlace(row,place))continue;
    const key=JSON.stringify([sgMarketIdentity(row),row.market,sgIsCut(row)?"subasta":row.stage,sgKnown(row.origin),sgKnown(row.caliber||row.calibre),sgIsCut(row)?"":sgKnown(row.grade||row.quality),row.unit,sgIsCut(row)?"":row.kind]);
    if(!groups.has(key))groups.set(key,new Map());
    const dates=groups.get(key),seen=dates.get(row.date);
    dates.set(row.date,seen?{...seen,low:Math.min(seen.low,row.price),high:Math.max(seen.high,row.price)}:{row,low:row.price,high:row.price});
  }
  let list=[...groups.values()].map(byDate=>{
    const [last,before]=[...byDate.values()].sort((a,b)=>b.row.date.localeCompare(a.row.date));
    return {last,before,move:before&&before.high>0?(last.high/before.high-1)*100:null};
  });
  // At origin, what is sold in Spain comes first when there is any.
  if(place.stage==="origin"&&!place.market&&!place.foreign&&list.some(item=>sgIsSpanish(item.last.row)))list=list.filter(item=>sgIsSpanish(item.last.row));
  const total=list.length,newest=list.map(item=>item.last.row.date).sort().at(-1),session=!product&&place.stage==="origin";
  const since=place.foreign&&newest?new Date(Date.parse(newest+"T12:00:00Z")-14*86400000).toISOString().slice(0,10):newest;
  if(session)list=list.filter(item=>item.last.row.date>=since).sort((a,b)=>a.last.row.product.localeCompare(b.last.row.product,"es"));
  else if(product)list.sort((a,b)=>b.last.row.date.localeCompare(a.last.row.date)||a.last.low-b.last.low);
  else list=list.filter(item=>item.move!==null&&Math.abs(item.move)>=1).sort((a,b)=>Math.abs(b.move)-Math.abs(a.move));
  const unit=row=>/^€/.test(row.unit)?row.unit.slice(1):" ("+row.unit.toLowerCase()+")";
  return {consulta:[product||(session?"última sesión en origen":"mayores subidas y bajadas"),market].filter(Boolean).join(" en "),cotizaciones:total,ultimo_informe:briefs?.[0]?.report_date||"ninguno",
    ...(total&&newest<q.date?{fecha_de_lo_ultimo:newest,ojo:"Del "+q.date+" todavía no hay nada recogido. Da lo último y di de qué día es."}:{}),
    ...(place.stage==="origin"&&total?{mercados:[...new Set(list.map(item=>sgMarketSpoken(item.last.row)))].join(", "),cobertura:"Solo estos mercados. Las demás pizarras de Almería, Granada, Murcia y Alicante se abren en la app: Radar, Precios en origen. Dilo solo si pregunta por otra subasta o no hay lo que busca."}:{}),
    precios:list.slice(0,session?35:product?20:12).map(({last:{row,low,high},before,move})=>({producto:sgMarketQuoteLabel(row),mercado:sgMarketSpoken(row),fase:row.stage||"",precio:(low<high?"de "+fmt(low)+" a ":"")+fmt(high)+unit(row),fecha:row.date,...(move!==null?{variacion:(move>0?"sube ":move<0?"baja ":"")+Math.abs(move).toFixed(1).replace(".",",")+" % desde el "+before.row.date}:{})})),
    ...(total?{}:{aviso:"El radar no tiene ese precio. Di que no te ha llegado, no que no se haya publicado, y no lo inventes."})};
}
// "Will it go up or down?" for the voice assistant.
let sgOutlookCache=null;
async function sgOutlookForVoice({product,market}){
  if(!sgCanUseMarket())throw Error("Esta cuenta no tiene acceso al radar.");
  const day=today(),scope=workspace+day;
  if(sgOutlookCache?.scope!==scope||Date.now()-sgOutlookCache.at>600000){
    const start=new Date(day+"T12:00:00Z");start.setUTCDate(start.getUTCDate()-90);
    const {data:briefs,error}=await api.from("sg10_market_briefs").select("report_date,report").eq("workspace_id",workspace).gte("report_date",start.toISOString().slice(0,10)).lte("report_date",day).order("report_date",{ascending:false}).limit(91);
    if(error)throw Error("No he podido consultar el radar.");
    sgOutlookCache={scope,at:Date.now(),briefs:briefs||[]};
  }
  const base={product:"",market:"",stage:"",date:day,explicit:false},place=sgVoicePlace(market,day),wanted={...base,product,market:place.market,stage:place.stage},quotes=[];
  for(const brief of sgOutlookCache.briefs){
    const target=new Set(sgMarketQuoteRows([brief],wanted).filter(row=>sgInPlace(row,place)));
    for(const row of sgMarketQuoteRows([brief],base))quotes.push({key:JSON.stringify([sgMarketIdentity(row),row.market,sgIsCut(row)?"subasta":row.stage,sgKnown(row.origin),sgKnown(row.caliber||row.calibre),row.grade||row.quality,row.unit,row.kind]),label:sgMarketQuoteLabel(row),market:sgMarketSpoken(row),unit:row.unit,type:row.period_type,date:row.date,price:row.price,target:target.has(row),spanish:sgIsSpanish(row)});
  }
  const r=priceOutlook(quotes,day),move=v=>v===null?"sin dato anterior para comparar":Math.abs(v)<0.03?"casi igual":(v>0?"ha subido ":"ha bajado ")+Math.round(Math.abs(v)*100)+" %",ten=v=>Math.round(v*10);
  if(!r.items.length)return {producto:product,aviso:"El radar no tiene precios recientes de ese producto. No inventes una previsión."};
  return {producto:product,cotizaciones_comparadas:r.measured,ultima_semana:move(r.week),...(r.month!==null?{ultimo_mes:move(r.month)}:{}),...(r.measured>1?{suben:r.rising,bajan:r.falling}:{}),
    proxima_semana:!r.next?"No hay datos suficientes para orientar.":({up:"lo más probable es que suba",down:"lo más probable es que baje",same:"lo más probable es que siga más o menos igual"})[r.next.likely]||"no hay una dirección clara",
    ...(r.next?{de_cada_diez_veces_parecidas:{sube:ten(r.next.up),igual:ten(r.next.same),baja:ten(r.next.down)},casos_mirados:r.next.cases}:{}),
    precios:r.items.slice(0,6).map(x=>({producto:x.label,mercado:x.market,precio:fmt(x.price)+(/^€/.test(x.unit)?x.unit.slice(1):" ("+x.unit.toLowerCase()+")"),fecha:x.date,semana:move(x.week)})),
    nota:"Orientación según precios publicados, no una garantía. No tiene en cuenta el tiempo ni las cosechas."};
}
async function sgMarketReadQuestion(q){
  if(!sgCanUseMarket())return "El radar de mercado es privado y esta cuenta no tiene acceso.";
  if(q.date>today())return "Esa fecha todavía no ha llegado.";
  const d=new Date(q.date+"T12:00:00Z");if(!Number.isFinite(d.getTime()))return "Revisa la fecha de consulta.";
  const start=new Date(d),end=new Date(d);start.setUTCDate(start.getUTCDate()-(q.explicit?0:30));end.setUTCDate(end.getUTCDate()+14);
  const {data:briefs,error}=await api.from("sg10_market_briefs").select("report_date,report").eq("workspace_id",workspace).gte("report_date",start.toISOString().slice(0,10)).lte("report_date",end.toISOString().slice(0,10)).order("report_date",{ascending:false}).limit(46);
  if(error)throw error;
  const rows=sgMarketQuoteRows(briefs||[],q),context=[q.product,q.market,q.stage==="origin"?"en origen":"",q.date].filter(Boolean).join(" · ");
  if(!rows.length)return "No tengo una cotización verificada para "+context+". Puede que aún no se haya publicado o recopilado. No voy a inventar un precio.";
  return (q.explicit?"Cotizaciones del "+q.date:"Últimas cotizaciones disponibles")+":\n"+rows.slice(0,12).map(row=>{
    const variation=typeof row.previous_price==="number"&&row.previous_price>0&&row.previous_date<row.date?((row.price/row.previous_price-1)*100).toFixed(1):null;
    return sgMarketQuoteLabel(row)+(sgMarketQuoteDetails(row)?" · "+sgMarketQuoteDetails(row):"")+", "+row.market+" ("+(row.stage||"eslabón no indicado")+"): "+fmt(row.price)+" "+row.unit+", "+sgMarketPeriodLabel(row)+" · "+(row.kind||"tipo no indicado")+(variation!==null?", variación "+variation+" % respecto al "+row.previous_date:"")+(typeof row.volume_kg==="number"&&row.volume_kg>=0?", volumen "+qty(row.volume_kg)+" kg":"")+(typeof row.url==="string"&&/^https:\/\/[^\s]+$/i.test(row.url)?". Fuente: "+row.url:"")+".";
  }).join("\n");
}


const sgMarketHomeItems=[
  ["compare","Dónde está más barato","Compara precios de mercados y subastas"],
  ["report","Informe diario","Resumen de precios y noticias verificadas"],
  ["national","Mercados nacionales","Mercabarna, Mercamadrid y otros"],
  ["origin","Precios en origen","Cooperativas, lonjas y subastas"],
  ["international","Mercados extranjeros","Bélgica, Francia, Países Bajos y más"],
  ["market","Previsión de precios","Tendencias a 72 horas"],
  ["season","Histórico y climatología","Campañas anteriores y tiempo"],
  ["prices","Comparador de puestos","Precios de nuestras compras"],
  ["groups","Compra agrupada","Mercancía pendiente por producto"],
  ["radar","Oportunidades","Compara una oferta con el historial"],
  ["predict","Predicción de pedidos","Demanda habitual de los clientes"]
];
function sgMarketQuoteCategory(q,tab){
  const stage=sgMarketNorm(q.stage),country=sgMarketNorm(q.country),market=sgMarketNorm(q.market),origin=sgMarketNorm(q.origin);
  const local=/^(espana|spain|es|esp)$/.test(country)||(!country&&/\b(mercamadrid|mercabarna|mercabilbao|mercavalencia|mercasevilla|mercalicante|almeria|agroejido|agroponiente|casi|vegacaniada|agrupa2|cehorpa|pizarra almeria|andalucia|mapa|mercasa)\b/.test(market));
  const foreign=Boolean(country&&!local)||(!country&&/\b(belgica|belga|belgium|belorta|vbt|francia|france|rungis|holanda|netherlands|paises bajos|italia|italy|marruecos|morocco|alemania|germany|portugal)\b/.test(market+" "+origin));
  if(tab==="national")return local&&/mayorista|wholesale|merca/.test(stage+" "+market)&&!/origen|subasta|farmgate/.test(stage);
  if(tab==="international")return foreign;
  if(tab==="origin")return /origen|subasta|alhondiga|cooperativa|productor|farmgate|central|acondicionamiento/.test(stage);
  return true;
}
const sgRadarItems=sgMarketHomeItems.filter(([tab])=>!["groups","predict"].includes(tab));
const sgRadarSections=[
  ["Cotizaciones y mercados",["report","national","origin","international","compare"]],
  ["Análisis y tendencias",["market","season"]],
  ["Nuestras compras",["prices","radar"]]
];
function sgRadarLayout(dialog){
  dialog.classList.add("sg-radar-refined");
  if(document.getElementById("sg-radar-refined-style"))return;
  const style=document.createElement("style");style.id="sg-radar-refined-style";
  style.textContent=`
.sg-radar-refined{width:min(calc(100vw - 20px),680px)!important;max-width:calc(100vw - 20px)!important;max-height:calc(100dvh - 26px)!important;box-sizing:border-box!important;margin:auto!important;padding:12px!important;font-size:14px!important;line-height:1.45!important;overflow-y:auto!important;overflow-x:hidden!important;color:#163b27;background:#f4f8f4}
.sg-radar-refined :where(*){box-sizing:border-box;min-width:0;overflow-wrap:anywhere}
.sg-radar-refined [data-content],.sg-radar-refined [data-output]{width:100%;max-width:100%;min-width:0}
.sg-radar-refined h2{font-size:20px!important;margin:0 0 10px!important;line-height:1.2}
.sg-radar-refined h3{font-size:15px!important;margin:8px 0 5px!important;line-height:1.35}
.sg-radar-refined p{font-size:13px!important;line-height:1.45!important;margin:4px 0 7px!important;white-space:normal!important}
.sg-radar-refined small,.sg-radar-refined .muted{font-size:12px!important;line-height:1.4!important}
.sg-radar-refined button{font-size:13px!important;line-height:1.3!important;min-height:44px!important;white-space:normal!important;margin:0!important;padding:8px 10px!important;max-width:100%;border-radius:10px}
.sg-radar-refined label{font-size:12px!important;font-weight:650;margin:0!important;line-height:1.4}
.sg-radar-refined input:not([type=checkbox]),.sg-radar-refined select{font-size:16px!important;line-height:1.3!important;width:100%!important;max-width:100%!important;min-height:44px!important;padding:8px!important;margin:3px 0 0!important;min-width:0!important}
.sg-radar-refined [hidden]{display:none!important}
.sg-radar-refined .sg-radar-section{margin:12px 0 6px}
.sg-radar-refined .sg-radar-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.sg-radar-refined .sg-radar-grid button{background:#fff!important;color:#174b35!important;border:1px solid #d4dfd4!important;min-height:76px!important;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;text-align:left;gap:4px}
.sg-radar-refined .sg-radar-grid b{font-size:14px!important;line-height:1.3!important}
.sg-radar-refined .sg-radar-grid small{font-weight:400;color:#526b5b}
.sg-radar-refined .sg-radar-nav{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;margin-bottom:8px}
.sg-radar-refined .sg-radar-nav button{text-align:left}
.sg-radar-refined .sg-radar-filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:10px;background:#fff;border:1px solid #d4dfd4;border-radius:12px}
.sg-radar-refined .sg-radar-wide{grid-column:1/-1}
.sg-radar-refined [data-offer]:not([hidden]){display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.sg-radar-refined [data-market-history-label]:not([hidden]){display:flex!important;flex-wrap:nowrap!important;align-items:center;gap:7px}
.sg-radar-refined [data-market-history]{flex:0 0 20px;margin:0!important}
.sg-radar-refined [data-status]{font-size:12px!important;color:#536c5c}
.sg-radar-refined [data-output] .card{padding:10px!important;margin:8px 0!important;border:1px solid #d7e2d7;border-radius:12px;box-shadow:none!important;max-width:100%}
.sg-radar-refined [data-output] .card>.card{border:0;padding:0!important}
.sg-radar-refined [data-output] .item{padding:8px 0!important;max-width:100%}
.sg-radar-refined [data-output] .item>b,.sg-radar-refined [data-output] .card>b{font-size:15px!important;line-height:1.35!important}
.sg-radar-refined .sg-radar-line{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:4px 10px}
.sg-radar-refined .sg-radar-line>span:first-child{flex:1 1 105px;font-weight:650}
.sg-radar-refined .sg-radar-amount{font-size:18px!important;font-weight:800;color:#174b35;white-space:normal!important}
.sg-radar-refined .sg-radar-best{font-size:12px;font-weight:700;color:#17683a}
.sg-radar-refined details{max-width:100%;margin:8px 0}
.sg-radar-refined summary{font-size:13px!important;line-height:1.4!important}
.sg-radar-refined > form{margin-top:10px}
.sg-radar-refined > form button{width:100%}
@media(max-width:340px){.sg-radar-refined .sg-radar-grid,.sg-radar-refined .sg-radar-filters{grid-template-columns:minmax(0,1fr)}}
`;
  document.head.append(style);
}
function sgOpenRadarMenu(){
  if(!sgCanUseMarket())return;
  const dialog=operations.dialog("Radar de mercado"),content=dialog.querySelector("[data-content]");
  sgRadarLayout(dialog);
  const sub=document.createElement("p");sub.className="muted";sub.textContent="Precios y tendencias de frutas y hortalizas";
  content.append(sub);
  for(const [heading,keys] of sgRadarSections){
    const title=document.createElement("h3");title.className="sg-radar-section";title.textContent=heading;
    const grid=document.createElement("div");grid.className="sg-radar-grid";
    for(const key of keys){
      const [tab,label,description]=sgRadarItems.find(item=>item[0]===key);
      const button=document.createElement("button");button.type="button";
      const b=document.createElement("b");b.textContent=label;
      const small=document.createElement("small");small.textContent=description;
      button.append(b,small);button.onclick=()=>{if(sgCanUseMarket())sgOpenCommercial(tab,true)};grid.append(button);
    }
    content.append(title,grid);
  }
}
function sgRenderMarketHome(){
  const content=$("content"),existing=document.getElementById("sgMarketHome");
  if(page!=="inicio"||!sgCanUseMarket()){existing?.remove();return;}
  if(!content||existing)return;
  const panel=document.createElement("section");panel.id="sgMarketHome";panel.style.marginTop="12px";
  const button=document.createElement("button");button.type="button";button.className="sgtile";
  button.style.cssText="width:100%;min-height:58px;display:flex;align-items:center;justify-content:space-between;text-align:left;border:1px solid #c8b477;border-radius:14px;padding:10px 12px;gap:10px";
  button.setAttribute("aria-haspopup","dialog");
  const title=document.createElement("b");title.textContent="Radar de mercado";title.style.fontSize="16px";
  const arrow=document.createElement("span");arrow.textContent="›";arrow.setAttribute("aria-hidden","true");arrow.style.fontSize="24px";
  button.append(title,arrow);button.onclick=sgOpenRadarMenu;panel.append(button);content.append(panel);
}

function sgOpenCommercial(initialTab="prices",radarOnly=false){
  if(!sgCanUseMarket())return;
  const scope=workspace+":"+user.id,dialog=operations.dialog(radarOnly?"Radar de mercado":"Herramientas comerciales"),content=dialog.querySelector("[data-content]");
  content.innerHTML='<div class="sg10-more-menu"><button type="button" data-tab="prices">Comparar puestos</button><button type="button" data-tab="groups">Compra agrupada</button><button type="button" data-tab="radar">Oportunidades</button><button type="button" data-tab="predict">Predicción de pedidos</button><button type="button" data-tab="report">Informe diario</button><button type="button" data-tab="national">Mercados nacionales</button><button type="button" data-tab="origin">Precios en origen</button><button type="button" data-tab="international">Mercados extranjeros</button><button type="button" data-tab="market">Previsión de precios · 72 h</button><button type="button" data-tab="season">Histórico y climatología</button></div><label>Producto<input type="search" data-query placeholder="Ej. aguacate calibre 14"></label><label>Fecha de consulta<input type="date" data-day></label><label>Historial<select data-days><option value="30">30 días</option><option value="90">90 días</option></select></label><div data-offer hidden style="display:none!important"><label>Precio ofrecido<input data-amount inputmode="decimal" placeholder="Ej. 1,60"></label><label>Unidad de precio<select data-unit><option value="kg">€/kg</option><option value="caja">€/caja</option><option value="pale">€/palet</option></select></label></div><label data-client-label hidden style="display:none!important">Cliente<select data-client><option value="">Todos</option></select></label><button type="button" class="secondary" data-refresh>Actualizar datos</button><p data-status role="status"></p><div data-output></div>';
  if(radarOnly){
    const menu=content.querySelector(".sg10-more-menu");
    sgRadarLayout(dialog);
    menu.replaceChildren();menu.className="sg-radar-nav";
    const back=document.createElement("button");back.type="button";back.className="secondary";back.textContent="‹ Opciones del radar";back.onclick=sgOpenRadarMenu;
    const nav=document.createElement("select");nav.dataset.radarNav="";nav.setAttribute("aria-label","Cambiar apartado del radar");
    for(const [heading,keys] of sgRadarSections){const group=document.createElement("optgroup");group.label=heading;for(const key of keys){const item=sgRadarItems.find(x=>x[0]===key);group.append(new Option(item[1],key));}nav.append(group);}
    menu.append(back,nav);
  }
  const historic=document.createElement("label");historic.dataset.marketHistoryLabel="";historic.style.cssText="display:flex;align-items:center;gap:8px;flex-wrap:wrap";
  const historicCheck=document.createElement("input");historicCheck.type="checkbox";historicCheck.dataset.marketHistory="";historicCheck.style.cssText="width:20px;min-width:20px;height:20px";
  historic.append(historicCheck,document.createTextNode("Mostrar referencias anteriores y semanales (no son precios del día)"));
  const latestLabel=document.createElement("label");latestLabel.dataset.latestDateLabel="";latestLabel.style.cssText="display:flex;align-items:center;gap:8px;flex-wrap:wrap";
  const latestCheck=document.createElement("input");latestCheck.type="checkbox";latestCheck.checked=true;latestCheck.dataset.latestDate="";latestCheck.style.cssText="width:20px;min-width:20px;height:20px";
  latestLabel.append(latestCheck,document.createTextNode("Última cotización disponible (automático)"));
  content.querySelector("[data-day]").closest("label").after(latestLabel,historic);
  const varietyLabel=document.createElement("label");varietyLabel.dataset.varietyLabel="";varietyLabel.textContent="Variedad";
  const varietySelect=document.createElement("select");varietySelect.dataset.variety="";varietySelect.add(new Option("Todas las variedades",""));varietyLabel.append(varietySelect);
  content.querySelector("[data-query]").closest("label").after(varietyLabel);
  const el=sel=>content.querySelector(sel),output=el("[data-output]"),status=el("[data-status]");
  if(radarOnly){
    const filters=document.createElement("div");filters.className="sg-radar-filters";
    const fields=[el("[data-query]").closest("label"),el("[data-variety-label]"),el("[data-day]").closest("label"),el("[data-days]").closest("label"),el("[data-market-history-label]"),el("[data-offer]"),el("[data-client-label]"),el("[data-refresh]"),latestLabel];
    for(const field of fields){if(field!==fields[2]&&field!==fields[3])field.classList.add("sg-radar-wide");filters.append(field);}
    content.insertBefore(filters,status);
  }
  el("[data-day]").value=today();el("[data-day]").min="2000-01-01";el("[data-day]").max=today();
  if(!radarOnly)for(const row of records.clients){const opt=document.createElement("option");opt.value=row.id;opt.textContent=name(row.id);el("[data-client]").append(opt);}
  let tab=(radarOnly?sgRadarItems:sgMarketHomeItems).some(x=>x[0]===initialTab)?initialTab:"prices",data=null,cacheKey="",orderSource,purchaseSource,marketBrief=null,marketHistory=[],marketBriefDay="",marketBriefLoading=false,marketBriefError="",marketRequest=0;
  const e=html,number=v=>qty(Math.round(v*1000)/1000),money=v=>fmt(v),unit=u=>u==="pales"?"palets":u,pu=u=>u==="pale"?"palet":u;
  const active=()=>sgCanUseMarket()&&workspace+":"+user?.id===scope;
  const quoteTab=()=>["compare","report","national","origin","international"].includes(tab);
  const externalTab=()=>quoteTab()||["market","season"].includes(tab);
  const autoQuote=()=>quoteTab()&&latestCheck.checked;
  const queryDay=()=>autoQuote()?today():el("[data-day]").value||today();
  function validQuote(q,day){
    return q&&typeof q.product==="string"&&typeof q.market==="string"&&typeof q.price==="number"&&Number.isFinite(q.price)&&q.price>=0&&typeof q.unit==="string"&&typeof q.date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(q.date)&&q.date<=day&&sgMarketQuoteCategory(q,tab)&&sgMarketQuoteMatch(q,el("[data-query]").value);
  }
  function quotePool(day){
    const unique=new Map();
    for(const b of marketHistory)for(const q of Array.isArray(b.report?.quotes)?b.report.quotes:[]){
      if(!validQuote(q,day)||q.date>b.report_date)continue;
      const key=JSON.stringify([sgMarketIdentity(q),sgMarketNorm(q.market),sgMarketNorm(q.country),sgMarketNorm(q.stage),sgMarketNorm(q.unit),sgMarketNorm(q.kind),sgMarketNorm(q.origin),sgMarketNorm(q.caliber||q.calibre),sgMarketNorm(q.grade||q.quality),q.date,q.period_type,q.period_start,q.period_end]);
      if(!unique.has(key))unique.set(key,q);
    }
    return [...unique.values()];
  }
  const isDaily=q=>q.period_type==="daily"&&(!q.period_start||q.period_start===q.date)&&(!q.period_end||q.period_end===q.date);
  const isPublication=q=>q.period_type==="publication";
  const isPeriod=q=>["weekly","monthly","ten_day","annual"].includes(q.period_type);
  const match=product=>data.n(el("[data-query]").value).split(" ").every(word=>data.n(product).includes(word));
  async function loadMarketBrief(day,force=false){
    if(!active()||!dialog.open||(!force&&marketBriefDay===day))return;
    marketBriefLoading=true;marketBriefDay=day;marketBrief=null;marketHistory=[];marketBriefError="";const request=++marketRequest;
    try{
      const start=new Date(day+"T12:00:00Z");start.setUTCDate(start.getUTCDate()-90);const {data:briefs,error}=await api.from("sg10_market_briefs").select("report_date,headline,report,updated_at").eq("workspace_id",workspace).gte("report_date",start.toISOString().slice(0,10)).lte("report_date",day).order("report_date",{ascending:false}).limit(91);
      if(error)throw error;
      if(active()&&dialog.open&&request===marketRequest){marketHistory=briefs||[];marketBrief=marketHistory.find(b=>b.report_date===day)||null;}
    }catch(error){if(request===marketRequest)marketBriefError="No se pudo consultar el informe externo.";}
    finally{if(request===marketRequest){marketBriefLoading=false;if(active()&&dialog.open&&externalTab())paint();}}
  }
  function renderMarketBrief(day){
    if(marketBriefLoading)return '<div class="card"><p>Consultando informe diario…</p></div>';
    const pool=quoteTab()?quotePool(day):[];
    const chosen=el("[data-variety]").value;
    const matching=chosen?pool.filter(q=>sgMarketIdentity(q)===chosen):pool;
    let automaticPeriod=false;
    if(autoQuote()){
      const daily=matching.filter(q=>isDaily(q)||isPublication(q)),periods=matching.filter(isPeriod);
      const candidates=daily.length?daily:periods;
      automaticPeriod=!daily.length&&periods.length>0;
      const latest=candidates.reduce((date,q)=>q.date>date?q.date:date,"");
      day=latest||today();
      el("[data-day]").value=day;
    }
    const brief=(quoteTab()?marketHistory.find(b=>b.report_date===day)||marketHistory.find(b=>Array.isArray(b.report?.quotes)&&b.report.quotes.some(q=>validQuote(q,day)&&q.date===day)):marketBrief)||{report_date:day,headline:"Sin informe para la fecha elegida",report:{}},report=brief.report||{};
    const sourceLinks='<details><summary>Consultar fuentes de mercados</summary><p><a target="_blank" rel="noopener noreferrer" href="https://www.mercasa.es/red-de-mercas/">España · toda la red Mercasa</a></p><p><a target="_blank" rel="noopener noreferrer" href="https://www.mercamadrid.es/buscador-estadisticas/">Mercamadrid</a> · <a target="_blank" rel="noopener noreferrer" href="https://www.mercabarna.es/serveis/estadistiques-productes.php/">Mercabarna</a></p><p><a target="_blank" rel="noopener noreferrer" href="https://rnm.franceagrimer.fr/rnm/">Francia · RNM / Rungis</a></p><p><a target="_blank" rel="noopener noreferrer" href="https://www.boerenbond.be/markten/fruit/peren/peren-conference">Bélgica · pera Conferencia VBT</a></p><p><a target="_blank" rel="noopener noreferrer" href="https://www.bmel-statistik.de/preise/obst-und-gemuese">Alemania · BLE</a></p><p><a target="_blank" rel="noopener noreferrer" href="https://www.bmti.it/app-prezzi-ortofrutta-ingrosso/">Italia · BMTI</a></p><p><a target="_blank" rel="noopener noreferrer" href="https://regsima.gpp.pt/regsima/consulta/mercados/consultamercados">Portugal · SIMA</a></p><p><a target="_blank" rel="noopener noreferrer" href="https://agridata.ec.europa.eu/extensions/Dataportal/fruit-and-vegetables.html">Unión Europea · histórico de precios</a></p><p><a target="_blank" rel="noopener noreferrer" href="https://www.gov.uk/government/statistical-data-sets/wholesale-fruit-and-vegetable-prices-weekly-average">Reino Unido · DEFRA</a></p></details>';
    const sources=Array.isArray(report.sources)?report.sources:[];
    const safeSource=url=>{try{const u=new URL(url);return u.protocol==="https:"&&["mercamadrid.es","mercasa.es","mapa.gob.es","aemet.es","mercasevilla.com","mercalicante.com","mercabarna.es","mercabilbao.eus","mercavalencia.es","juntadeandalucia.es","hortoinfo.es","pizarraalmeria.es","cultivot.com","valenciafruits.com","agroponiente.com","agroejido.com","casi.es","launion.es","vegacaniada.com","agrupa2.com","europa.eu","vlaanderen.be","vbt.eu","belorta.be","boerenbond.be","franceagrimer.fr","rnm.franceagrimer.fr","rungisinternational.com","indexbox.io","data.gouv.fr","bmel-statistik.de","govdata.de","data.gov.de","bmti.it","prezzietariffe.it","gpp.pt","agricultura.gov.pt","gov.uk","datos.madrid.es"].some(domain=>u.hostname===domain||u.hostname.endsWith("."+domain))?u.href:"";}catch{return "";}};
    const signals=Array.isArray(report.signals)?report.signals:[];
    const filterQuote=q=>validQuote(q,day);
    const exactDaily=q=>q.date===day&&q.period_type==="daily"&&(!q.period_start||q.period_start===day)&&(!q.period_end||q.period_end===day);
    const exactPublished=q=>q.date===day&&q.period_type==="publication";
    const exactPeriod=q=>q.date===day&&["weekly","monthly","ten_day","annual"].includes(q.period_type);
    const allDay=quoteTab()?pool.filter(filterQuote):(Array.isArray(report.quotes)?report.quotes:[]).filter(filterQuote);
    let quotes=allDay.filter(q=>exactDaily(q)||exactPublished(q)||((automaticPeriod||el("[data-market-history]").checked)&&exactPeriod(q)));
    let historyNotice=quotes.some(exactPublished)?'<p class="muted"><b>Referencias de Mercasa del '+e(day)+'.</b> La fecha es la publicada por la fuente; Mercamadrid se actualiza semanalmente. Consulta unidad y tipo de precio.</p>':"";
    if(quotes.some(exactPeriod))historyNotice+='<p class="muted">Se incluyen periodos semanales o de otra duración terminados en la fecha elegida. No son precios diarios.</p>';
    if(el("[data-market-history]").checked&&["compare","national","origin","international","report"].includes(tab)){
      const previous=new Map();
      for(const b of marketHistory)for(const q of Array.isArray(b.report?.quotes)?b.report.quotes:[]){
        if(!filterQuote(q)||exactDaily(q)||exactPublished(q)||exactPeriod(q)||q.date>day)continue;
        const key=JSON.stringify([sgMarketIdentity(q),sgMarketNorm(q.market),sgMarketNorm(q.country),sgMarketNorm(q.stage),sgMarketNorm(q.unit),sgMarketNorm(q.kind),sgMarketNorm(q.origin),sgMarketNorm(q.caliber||q.calibre),sgMarketNorm(q.grade||q.quality),q.period_type||""]);
        if(!previous.has(key)||previous.get(key).date<q.date)previous.set(key,q);
      }
      const older=[...previous.values()];
      if(!quotes.length){quotes=older;historyNotice='<p class="muted"><b>Sin cotización diaria del '+e(day)+'.</b> '+(older.length?'Se muestran referencias anteriores o semanales, NO precios del día.':'Tampoco hay referencias anteriores en los últimos 90 días.')+'</p>'+sourceLinks;}
      else if(!historyNotice)historyNotice='<p class="muted">Se muestran las cotizaciones de la fecha elegida.</p>';
    }
    const selectedVariety=el("[data-variety]").value,availableVarieties=new Map();
    for(const q of quotes){const key=sgMarketIdentity(q);availableVarieties.set(key,sgMarketQuoteLabel(q)+(sgMarketVariety(q)?"":" · Sin variedad indicada"));}
    const vselect=el("[data-variety]");vselect.replaceChildren(new Option("Todas las variedades",""));
    for(const [key,label] of [...availableVarieties].sort((a,b)=>a[1].localeCompare(b[1],"es")))vselect.add(new Option(label,key));
    if(availableVarieties.has(selectedVariety)){vselect.value=selectedVariety;quotes=quotes.filter(q=>sgMarketIdentity(q)===selectedVariety);}
    if(!quotes.length&&!marketBriefError&&!historyNotice)historyNotice='<p><b>No hay cotizaciones diarias importadas para '+e(day)+'.</b> Activa las referencias anteriores o consulta el mercado original.</p>'+sourceLinks;
    if(autoQuote()&&quotes.length)historyNotice='<p class="muted"><b>Última cotización disponible: '+e(day)+'.</b> '+(day<today()?'Aún no hay una referencia más reciente para este filtro. ':'')+(automaticPeriod?'Referencia de periodo, no precio diario. ':'')+'</p>'+historyNotice;
    if(marketBriefError)historyNotice='<p>'+e(marketBriefError)+'</p>'+sourceLinks;
    
    if(tab==="compare"){
      const comparable=new Map();
      for(const q of quotes){
        const key=JSON.stringify([sgMarketIdentity(q),sgMarketNorm(q.stage),sgMarketNorm(q.unit),sgMarketNorm(q.kind),sgMarketNorm(q.origin),sgMarketNorm(q.grade||q.quality),sgMarketNorm(q.caliber||q.calibre),q.period_type||"",q.period_start||q.date,q.period_end||q.date]);
        if(!comparable.has(key))comparable.set(key,[]);
        comparable.get(key).push(q);
      }
      const cards=[...comparable.values()].sort((a,b)=>a[0].product.localeCompare(b[0].product,"es")).map(rows=>{
        const unitKnown=rows.every(q=>q.unit_confirmed!==false&&!/no indicada|sin unidad|desconocida/i.test(q.unit));
        rows.sort((a,b)=>unitKnown?a.price-b.price||a.market.localeCompare(b.market,"es"):a.market.localeCompare(b.market,"es"));
        const unique=new Set(rows.map(q=>sgMarketNorm(q.market))),min=rows[0].price,rankable=unitKnown&&unique.size>1;
        return '<div class="card"><b>'+e(sgMarketQuoteLabel(rows[0]))+'</b><p>'+e(sgMarketQuoteDetails(rows[0]))+'</p><p>'+e(rows[0].stage||"Eslabón no indicado")+' · '+e(rows[0].kind||"Tipo no indicado")+' · '+e(rows[0].unit)+'</p><p class="muted">'+(!unitKnown?'Unidad no confirmada: se muestran los valores publicados sin establecer cuál es más barato.':rankable?(rows[0].period_type==="daily"?'Precio más bajo entre ':rows[0].period_type==="publication"?'Referencias publicadas de ':'Referencia histórica entre ')+unique.size+' mercados con datos comparables':'Solo una referencia: no se puede comparar')+'</p>'+rows.map(q=>{
          const link=safeSource(q.url),difference=q.price-min;
          return '<div class="item"><div class="sg-radar-line"><span>'+e(q.market)+'</span><span class="sg-radar-amount">'+e(money(q.price))+' '+e(q.unit)+'</span></div>'+(rankable&&difference===0&&(rows[0].period_type==="daily"||rows[0].period_type==="publication")?' <span style="color:#17683a;font-weight:700">'+(rows[0].period_type==="publication"?'Menor referencia publicada':'Más barato')+'</span>':rankable&&difference>0?'<p>+'+e(money(difference))+' '+e(q.unit)+' respecto al menor</p>':'')+'<p>'+e(sgMarketPeriodLabel(q))+'</p>'+(link?'<a target="_blank" rel="noopener noreferrer" href="'+e(link)+'">Fuente</a>':'')+'</div>';
        }).join("")+'</div>';
      }).join("");
      return '<h3>Comparador de mercados · '+e(day)+'</h3>'+historyNotice+'<p class="muted">Misma variedad, fecha, unidad, tipo de precio y eslabón. Cotizaciones publicadas, no ofertas garantizadas. No incluyen transporte ni gastos.</p>'+(cards||'<p>No hay cotizaciones para ese producto y fecha.</p>');
    }
    const groups=new Map();
    for(const q of quotes){const key=JSON.stringify([sgMarketIdentity(q),sgMarketNorm(q.caliber||q.calibre),sgMarketNorm(q.grade||q.quality),sgMarketNorm(q.origin),q.stage||"Sin clasificar",q.unit,q.period_type||"",q.period_start||q.date,q.period_end||q.date]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(q);}
    const quoteCards=[...groups.values()].sort((a,b)=>a[0].product.localeCompare(b[0].product,"es")).map(rows=>{
      rows.sort((a,b)=>b.date.localeCompare(a.date)||a.price-b.price);
      return '<section class="item" style="min-width:0;max-width:100%;box-sizing:border-box;overflow-wrap:anywhere;padding:10px 0"><b style="font-size:16px;line-height:1.3">'+e(sgMarketQuoteLabel(rows[0]))+'</b><div style="font-size:12px;line-height:1.4;margin:3px 0">'+e(sgMarketQuoteDetails(rows[0]))+'</div><div style="font-size:12px;line-height:1.4;margin:3px 0 7px">'+e(rows[0].stage||"Eslabón sin identificar")+' · '+e(rows[0].unit)+'</div>'+rows.map(q=>{
        const url=safeSource(q.url),previous=typeof q.previous_price==="number"&&q.previous_price>0&&typeof q.previous_date==="string"&&q.previous_date<q.date?(q.price/q.previous_price-1)*100:null;
        const market=url?'<a target="_blank" rel="noopener noreferrer" href="'+e(url)+'" style="color:inherit;text-decoration:underline">'+e(q.market)+'</a>':e(q.market);
        const variation=previous===null?'Variación: sin dato':'Variación: '+e((previous>0?"+":"")+previous.toFixed(1)+" %")+' · '+e(q.previous_date);
        return '<div style="border:1px solid rgba(100,130,110,.25);border-radius:10px;padding:8px 10px;margin:6px 0;min-width:0;max-width:100%;box-sizing:border-box"><div style="display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 12px"><span style="font-size:14px;font-weight:600;flex:1 1 105px;min-width:0">'+market+'</span><b style="font-size:19px;line-height:1.2;white-space:nowrap;max-width:100%">'+e(money(q.price))+'</b></div><div style="font-size:12px;line-height:1.45;margin-top:5px">'+e(sgMarketPeriodLabel(q))+' · '+e(q.kind||"Tipo no indicado")+'</div><div style="font-size:12px;line-height:1.45">'+variation+(typeof q.volume_kg==="number"&&Number.isFinite(q.volume_kg)&&q.volume_kg>=0?' · Volumen: '+e(number(q.volume_kg))+' kg':'')+'</div></div>';
      }).join("")+'</section>';
    }).join("");
    const quoteSection='<h3>Cotizaciones publicadas</h3>'+historyNotice+'<p class="muted">Separadas por eslabón y unidad. El precio de origen no es el precio de venta mayorista. Consulta fecha, tipo de precio y fuente antes de comparar.</p>'+(quoteCards||'<p>No hay cotizaciones verificadas para este informe o filtro.</p>');
    if(tab==="season"){
      const rows=(Array.isArray(report.seasonality)?report.seasonality:[]).filter(x=>x&&sgMarketProductMatch([x.product,x.market].filter(Boolean).join(" "),el("[data-query]").value));
      return '<div class="card"><b>Histórico y climatología · '+e(brief.report_date)+'</b><p class="muted">Comparación de campañas anteriores. Datos insuficientes no equivalen a una previsión.</p>'+(rows.map(x=>'<div class="item"><b>'+e(x.product||"Producto")+' · '+e(x.market||"Mercado")+'</b><p>'+e(x.window||"Periodo no indicado")+' · '+e(x.stage||"")+' · '+e(x.unit||"")+'</p><p>Años: '+e(Array.isArray(x.years)?x.years.join(", "):x.years??"Sin dato")+' · Observaciones: '+e(x.observations??"Sin dato")+'</p>'+(typeof x.median_change_pct==="number"&&Number.isFinite(x.median_change_pct)?'<p>Variación mediana histórica: '+e(x.median_change_pct.toFixed(1))+' %</p>':'')+'<p>Alza: '+e(x.up_years??"—")+' · Baja: '+e(x.down_years??"—")+' · Estable: '+e(x.stable_years??"—")+'</p><p>'+e(x.weather_context||"Sin evidencia climática suficiente.")+'</p><p class="muted">'+e(Array.isArray(x.limitations)?x.limitations.join(" · "):x.limitations||"")+'</p>'+(safeSource(x.url)?'<p><a target="_blank" rel="noopener noreferrer" href="'+e(safeSource(x.url))+'">Fuente</a></p>':'')+'</div>').join("")||'<p>No hay series históricas verificadas disponibles para este filtro todavía.</p>')+'</div>';
    }
    if(["national","origin","international"].includes(tab)){
      const label=sgMarketHomeItems.find(x=>x[0]===tab)[1];
      return '<div class="card"><b>'+e(label)+' · Informe '+e(brief.report_date)+'</b>'+(brief.report_date!==day?'<p class="muted">Último informe anterior a la fecha elegida.</p>':'')+quoteSection+'</div>';
    }
    return '<div class="card"><b>Informe de mercado · '+e(brief.report_date)+'</b><p>'+e(brief.headline)+'</p>'+(brief.report_date!==day?'<p class="muted">Informe anterior a la fecha seleccionada.</p>':'')+quoteSection+signals.slice(0,30).map(item=>'<div class="item"><b>'+e(item.product||"Mercado")+'</b><p>'+e(item.observation||"")+'</p><p>'+e(item.implication||"")+'</p><small>'+e(item.period||"")+'</small></div>').join("")+(Array.isArray(report.limitations)?'<p class="muted">'+e(report.limitations.join(" · "))+'</p>':'')+sources.slice(0,20).map(item=>{const url=safeSource(item.url);return url?'<p><a target="_blank" rel="noopener noreferrer" href="'+e(url)+'">'+e(item.label||url)+'</a></p>':'';}).join("")+'</div>';
  }
  function paint(){
    if(!active()){dialog.close();return;}
    if(!quoteTab()&&latestCheck.checked)el("[data-day]").value=today();
    const day=queryDay(),days=Number(el("[data-days]").value),ck=day+":"+days;
    if(!data||ck!==cacheKey||orderSource!==records.orders||purchaseSource!==records.purchases){
      data=sgCommercialStats(records.orders,records.purchases,day,days);cacheKey=ck;orderSource=records.orders;purchaseSource=records.purchases;
    }
    // Explicit display override: shared label/grid styles can override the native hidden attribute.
    const showFilter=(node,show)=>{
      node.hidden=!show;
      if(show)node.style.removeProperty("display");
      else node.style.setProperty("display","none","important");
    };
    showFilter(latestLabel,quoteTab());
    showFilter(el("[data-variety-label]"),["compare","report","national","origin","international","market"].includes(tab));
    showFilter(el("[data-market-history-label]"),["compare","report","national","origin","international"].includes(tab));
    showFilter(el("[data-offer]"),tab==="radar");
    showFilter(el("[data-client-label]"),tab==="predict");
    showFilter(el("[data-days]").closest("label"),!["groups","compare","report","national","origin","international","season"].includes(tab));
    for(const b of content.querySelectorAll("[data-tab]")){b.classList.toggle("primary",b.dataset.tab===tab);b.setAttribute("aria-pressed",String(b.dataset.tab===tab));}
    if(radarOnly){
      el("[data-radar-nav]").value=tab;
      dialog.querySelector("h2").textContent=sgRadarItems.find(x=>x[0]===tab)?.[1]||"Radar de mercado";
      showFilter(el("[data-days]").closest("label"),["prices","radar"].includes(tab));
      el("[data-day]").closest("label").classList.toggle("sg-radar-wide",!["prices","radar"].includes(tab));
    }
    if(externalTab()&&tab!=="market"){
      if(marketBriefDay!==day)void loadMarketBrief(day);
      status.textContent="Consulta de cotizaciones publicadas y series verificadas. Revisa las fechas de cada dato.";
      output.innerHTML=(tab==="origin"?sgAuctionBoards:"")+renderMarketBrief(day);return;
    }
    if(tab==="market"){
      if(marketBriefDay!==day)void loadMarketBrief(day);
      const internal=sgCommercialStats(records.orders,records.purchases,day,90).prices;
      const external=sgExternalForecastPrices(marketHistory,day);
      const all=[...sgMarketForecast(internal,day),...sgMarketForecast(external,day)];
      const query=el("[data-query]").value,matching=all.filter(g=>sgMarketProductMatch([g.product,g.market,g.details].join(" "),query));
      const select=el("[data-variety]"),chosen=select.value,options=new Map();
      const varietyKey=g=>sgMarketNorm(g.product);
      for(const g of matching)options.set(varietyKey(g),g.product);
      select.replaceChildren(new Option("Todos los productos y variedades",""));
      for(const [key,label] of [...options].sort((a,b)=>a[1].localeCompare(b[1],"es")))select.add(new Option(label,key));
      if(options.has(chosen))select.value=chosen;
      const rows=matching.filter(g=>!select.value||varietyKey(g)===select.value),usable=rows.filter(g=>g.available);
      status.textContent="Previsión a 24, 48 y 72 horas · series diarias comparables · precios estimados, no garantizados.";
      const dateLabel=t=>new Date(t*86400000).toISOString().slice(0,10),asOf=Date.parse(day+"T00:00:00Z")/86400000;
      const amount=(v,u)=>e(money(v))+" "+e(u);
      const cards=usable.slice(0,100).map(g=>{
        const u=g.unitLabel||"€/"+pu(g.priceUnit),first=g.horizons[0],sourceLabel=g.source?"Cotizaciones publicadas":"Compras registradas en SG";
        const head='<div class="card"><b>'+e(g.product)+' · '+e(g.market)+'</b><p>'+e(g.details||sourceLabel)+'</p><p>Último precio registrado: <b>'+amount(first.last,u)+'</b> · '+e(dateLabel(first.latest))+' · '+first.count+' jornadas recientes</p>';
        const forecasts=g.horizons.map(p=>{
          const color=p.direction==="Subida"?"#a13131":p.direction==="Bajada"?"#17683a":"#655719",change=(p.change>=0?"+":"")+(p.change*100).toFixed(1)+" %";
          const reliable=p.checks>=8&&p.relativeError!==null&&p.relativeError<=0.05;
          const range=p.low===null?"Intervalo no calculable: faltan pruebas históricas.":"Rango histórico orientativo: "+amount(p.low,u)+" – "+amount(p.high,u);
          return '<div class="item"><div class="sg-radar-line"><span>'+p.h*24+' h · '+e(dateLabel(asOf+p.h))+'</span><span class="sg-radar-amount">'+amount(p.estimated,u)+'</span></div><p style="color:'+color+';font-weight:700">'+e(p.direction)+' · '+e(change)+'</p><p>'+range+'</p><small>'+e(reliable?"Error histórico bajo":"Fiabilidad limitada")+' · '+p.checks+' pruebas posteriores al ajuste'+(p.mae!==null?' · Error medio '+amount(p.mae,u)+' ('+e((p.relativeError*100).toFixed(1))+' %)':'')+(p.checks?' · Dirección acertada '+p.hits+'/'+p.checks:'')+' · '+e(p.method==="trend"?"Tendencia":"Último precio como referencia")+'</small></div>';
        }).join("");
        return head+forecasts+'<p class="muted">'+e(sourceLabel)+' · No incorpora ajustes climáticos sin validar.</p></div>';
      }).join("");
      const missing=rows.filter(g=>!g.available);
      output.innerHTML=(marketBriefLoading?'<p>Consultando series externas…</p>':marketBriefError?'<p>'+e(marketBriefError)+'</p>':"")+
        '<p class="muted">No se mezclan mercados, variedades, calibres, unidades ni tipos de precio externos. Se compara la tendencia con el último precio y se mide el error en fechas posteriores al ajuste. Los rangos no garantizan la cotización futura.</p>'+
        (cards||'<p>No hay suficientes cotizaciones diarias recientes para una previsión numérica verificable. Se necesitan al menos cinco jornadas comparables y una referencia de los últimos tres días.</p>')+
        (missing.length?'<details><summary>Series sin datos suficientes ('+missing.length+')</summary>'+missing.slice(0,100).map(g=>'<p>'+e(g.product)+' · '+e(g.market)+' · '+g.count+' jornadas</p>').join("")+'</details>':'')+
        '<div class="card"><b>Datos utilizados</b><p>'+internal.length+' registros internos · '+external.length+' cotizaciones diarias externas comparables. Los precios semanales y las referencias sin fecha diaria no se convierten artificialmente en previsiones a 24 horas.</p></div>';
      return;
    }
    if(tab==="groups"){
      const rows=data.groups.filter(g=>g.clients.size>1&&match(g.product)).sort((a,b)=>a.product.localeCompare(b.product,"es"));
      status.textContent="Pendientes de la fecha elegida · solo productos y unidades equivalentes.";
      output.innerHTML=rows.map(g=>'<div class="card"><b>'+e(g.product)+' · '+e(number(g.quantity)+" "+unit(g.unit))+'</b><p>'+g.clients.size+' clientes</p>'+[...g.clients].map(([id,q])=>'<p>'+e(name(id))+' · '+e(number(q)+" "+unit(g.unit))+'</p>').join("")+'</div>').join("")||"<p>No hay coincidencias pendientes de varios clientes.</p>";return;
    }
    if(tab==="predict"){
      const client=el("[data-client]").value;
      const rows=data.predictions.filter(g=>(!client||client===g.id)&&match(g.product)).sort((a,b)=>b.frequency-a.frequency||b.hits-a.hits||name(a.id).localeCompare(name(b.id),"es"));
      status.textContent="Previsión orientativa: frecuencia en jornadas anteriores del cliente, sin incluir pedidos ya anotados para esa fecha. No es una probabilidad garantizada.";
      output.innerHTML=rows.slice(0,100).map(g=>'<div class="card"><b>'+e(name(g.id))+' · '+e(g.product)+'</b><p>Cantidad habitual: '+e(number(g.typical)+" "+unit(g.unit))+'</p><p>'+g.hits+' de '+g.base+' jornadas con pedido ('+Math.round(g.frequency*100)+' % histórico)'+(g.sameWeekday?' · mismo día de la semana':' · todas las jornadas')+'</p></div>').join("")||"<p>No hay suficientes pedidos repetidos para hacer una previsión fiable con estos filtros.</p>";return;
    }
    const sets=new Map();
    for(const row of data.prices){if(!match(row.product))continue;const k=JSON.stringify([row.key,row.priceUnit]);if(!sets.has(k))sets.set(k,[]);sets.get(k).push(row);}
    if(tab==="prices"){
      status.textContent="Precios registrados desde "+data.earliest+" · no son ofertas actuales.";
      output.innerHTML=[...sets.values()].sort((a,b)=>a[0].product.localeCompare(b[0].product,"es")).slice(0,80).map(rows=>{
        const bySupplier=new Map();for(const row of rows){if(!bySupplier.has(row.supplierKey))bySupplier.set(row.supplierKey,[]);bySupplier.get(row.supplierKey).push(row);}
        const suppliers=[...bySupplier.values()].map(rs=>({name:rs[0].supplier,median:sgCommercialMedian(rs.map(r=>r.price)),min:Math.min(...rs.map(r=>r.price)),count:rs.length,last:[...rs].sort((a,b)=>b.date.localeCompare(a.date))[0]})).sort((a,b)=>a.median-b.median);
        return '<div class="card"><b>'+e(rows[0].product)+' · €/'+e(pu(rows[0].priceUnit))+'</b>'+suppliers.map(v=>'<div class="item"><div class="sg-radar-line"><span>'+e(v.name)+'</span><span class="sg-radar-amount">'+e(money(v.last.price))+'</span></div><p>Última compra: '+e(v.last.date)+' · '+v.count+' registros</p><p>Mediana '+e(money(v.median))+' · Mín. '+e(money(v.min))+'</p></div>').join("")+'</div>';
      }).join("")||"<p>No hay precios comparables en este periodo.</p>";return;
    }
    const raw=el("[data-amount]").value.trim().replace(/\s/g,"").replace(",","."),amount=raw===""?NaN:Number(raw),priceUnit=el("[data-unit]").value;
    if(!el("[data-query]").value.trim()||!Number.isFinite(amount)||amount<0){status.textContent="Escribe el producto y el precio ofrecido.";output.innerHTML="";return;}
    status.textContent="Estimaciones históricas, no pedidos confirmados. No se envían ofertas automáticamente.";
    const opportunities=[...sets.values()].filter(rs=>rs[0].priceUnit===priceUnit);
    output.innerHTML=opportunities.map(rs=>{
      const ref=sgCommercialMedian(rs.map(r=>r.price)),diff=ref>0?(ref-amount)/ref*100:null;
      const clients=data.demand.filter(g=>g.key===rs[0].key).flatMap(g=>[...g.clients].map(([id,ds])=>({id,unit:g.unit,hits:ds.size,typical:sgCommercialMedian([...ds.values()])}))).sort((a,b)=>b.hits-a.hits);
      return '<div class="card"><b>'+e(rs[0].product)+'</b><p>Oferta '+e(money(amount))+'/'+e(pu(priceUnit))+' · Mediana histórica '+e(money(ref))+' ('+rs.length+' registros)</p><p>'+(diff===null?'Sin porcentaje comparable':e(Math.abs(diff).toFixed(1))+' % '+(diff>=0?'por debajo':'por encima')+' de la mediana')+'</p>'+(radarOnly?'':'<b>Clientes con historial</b>'+clients.slice(0,20).map(c=>'<p>'+e(name(c.id))+' · '+c.hits+' jornadas · habitual '+e(number(c.typical)+" "+unit(c.unit))+'</p>').join("")+(clients.length?'':'<p>Sin demanda histórica coincidente.</p>'))+'</div>';
    }).join("")||"<p>No hay referencias de precio con esa unidad y producto. No se puede estimar el descuento.</p>";
  }
  for(const b of content.querySelectorAll("[data-tab]"))b.onclick=()=>{tab=b.dataset.tab;paint();};
  if(radarOnly)el("[data-radar-nav]").onchange=event=>{tab=event.target.value;el("[data-variety]").value="";paint();};
  let timer;content.addEventListener("input",event=>{if(event.target===el("[data-day]"))latestCheck.checked=false;clearTimeout(timer);timer=setTimeout(paint,120);});content.addEventListener("change",event=>{if(event.target===el("[data-day]"))latestCheck.checked=false;clearTimeout(timer);paint();});
  el("[data-refresh]").onclick=async()=>{if(!active())return;const b=el("[data-refresh]");b.disabled=true;try{await sync(true);data=null;if(externalTab())await loadMarketBrief(queryDay(),true);paint();if(!$("status").textContent.startsWith("●"))status.textContent="No se ha podido confirmar la actualización. Se muestran los datos disponibles.";}finally{b.disabled=false;}};
  dialog.addEventListener("close",()=>clearTimeout(timer),{once:true});paint();
}

function openMore() {
  const dialog = operations.dialog("Más");
  const menu = document.createElement("div");
  menu.className = "sg10-more-menu";
  const sections = [["¿Quién pide hoy?","quienpidehoy"],["Resumen de pedidos","resumenpedidos"],["Cargas","cargas"],["Formatos de palet","formatos"],["Clientes","clientes"],["Comisiones","comisiones"],["Facturas","facturas"],["Correos","correos"],["Listas de compra","micompra"],
    ["Buscar producto","consultar"],["Herramientas comerciales","commercial"],["Fotos de productos","galeria"],["Walkie-talkie","walkie"],["Zona Clientes","portal"],["Modo coche","car"],["Ajustes","ajustes"]];
  for (const [label,target] of sections) {
    if (target==="portal" && (role !== "owner" || user?.is_anonymous)) continue;
    if (target==="correos" && !window.sg10CanSeeMail?.()) continue;
    if (target==="commercial" && !sgCanUseMarket()) continue;
    const button=document.createElement("button");
    button.type="button";
    button.className="secondary";
    button.dataset.route=target;
    button.textContent=label;
    button.onclick=()=>{
      dialog.close();
      if(target==="portal") operations.previewClients();
      else if(target==="walkie") walkie.open();
      else if(target==="commercial") sgOpenCommercial();
      else if(target==="car") sgSetCarMode(!sgCarMode);
      else go(target);
    };
    menu.append(button);
  }
  dialog.querySelector("[data-content]").append(menu);
}
// Optional parked-car layout; use the existing authenticated staff routes and order editor.
 const sgCarUrl = new URL(location.href);
 let sgCarMode = sgCarUrl.searchParams.get("modo")==="coche" || (sgCarUrl.searchParams.get("modo")!=="normal" && localStorage.getItem("sg10-car-mode")==="on");
 let sgCarLastInput="Sin señal todavía";
 function sgCarFullscreen(on){
   if(/SGNativeImmersive\/1/.test(navigator.userAgent)){location.href="./native-car-fullscreen?enabled="+(on?"1":"0");return;}
   if(/SGCorredoresAndroid/.test(navigator.userAgent)){
     if(on)toast("Pantalla completa nativa: actualiza la APK a RC58 o posterior.");
     return;
   }
   if(on){if(!document.fullscreenElement&&document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(()=>toast("El navegador no permite pantalla completa."));}
   else if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});
 }
 function sgCarReportInput(label){sgCarLastInput=label;const out=document.querySelector("[data-car-input]");if(out)out.textContent=label;}
 window.sgCarNativeInput=(key)=>{
   if(!sgCarMode)return;
   sgCarReportInput("Mando Android: "+key);
   if(key!=="KEYCODE_DPAD_CENTER"||!/SGNativeCarVoice\/1/.test(navigator.userAgent)||!sgCarConfirmed||!user||!workspace||document.hidden||!document.body.classList.contains("sg-car"))return;
   if(document.querySelector("dialog[open]")||editing||document.activeElement?.matches("input,textarea,select,[contenteditable=true]")||document.getElementById("sgImport")?.style.display==="block")return;
   window.sgCarPressVoice?.();
 };
 function sgCarDirection(key){
   if(!sgCarMode||!sgCarConfirmed||!document.body.classList.contains("sg-car"))return false;
   const current=document.activeElement;
   if(current?.matches("input,textarea,select,[contenteditable=true]"))return false;
   const scope=document.querySelector("dialog[open]")||document.getElementById("app");
   if(!scope)return false;
   const items=[...scope.querySelectorAll("button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex='0']")].filter(el=>el.getClientRects().length&&!el.closest("[hidden],[inert]")&&getComputedStyle(el).visibility!=="hidden");
   if(!items.length)return false;
   if(!items.includes(current)){items[0].focus({preventScroll:true});items[0].scrollIntoView({block:"nearest",inline:"nearest"});return true;}
   const a=current.getBoundingClientRect(),ax=a.left+a.width/2,ay=a.top+a.height/2;
   let best=null,score=Infinity;
   for(const el of items){if(el===current)continue;const b=el.getBoundingClientRect(),dx=b.left+b.width/2-ax,dy=b.top+b.height/2-ay;
     const forward=key==="ArrowRight"?dx:key==="ArrowLeft"?-dx:key==="ArrowDown"?dy:-dy;
     if(forward<=2)continue;
     const cross=key==="ArrowRight"||key==="ArrowLeft"?Math.abs(dy):Math.abs(dx);
     const value=forward+cross*3;if(value<score){score=value;best=el;}
   }
   if(best){best.focus({preventScroll:true});best.scrollIntoView({block:"nearest",inline:"nearest"});}
   return true;
 }
 document.addEventListener("keydown",event=>{
   if(!sgCarMode||!sgCarConfirmed)return;
   if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Enter","Escape","Tab"].includes(event.key))sgCarReportInput("Tecla: "+event.key);
   if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(event.key)&&sgCarDirection(event.key))event.preventDefault();
 },true);
 document.addEventListener("pointermove",e=>{if(sgCarMode&&e.pointerType==="mouse")sgCarReportInput("Puntero recibido");},{passive:true});
 document.addEventListener("wheel",()=>{if(sgCarMode)sgCarReportInput("Desplazamiento recibido");},{passive:true});
 
 let sgCarConfirmed = false;
 const sgCarCss = document.createElement("style");
 sgCarCss.textContent = `
 body.sg-car #app #nav button {min-height:60px!important;font-size:clamp(16px,2.4vw,23px)!important}
 body.sg-car #content .sg-car-home {padding:16px;background:#103b29;color:#fff;border-radius:16px;margin:8px 0 16px}
 body.sg-car #content:has(>.sg-car-home)>:not(.sg-car-home){display:none!important}
 body.sg-car .sg-car-heading {font-size:clamp(24px,4vw,36px);margin:0 0 8px;color:#fff}
 body.sg-car .sg-car-grid {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:12px}
 body.sg-car .sg-car-grid button {min-height:90px;padding:14px!important;font-size:clamp(19px,3vw,26px)!important;background:#fff;color:#103b29;border:2px solid #d5b66e;border-radius:14px;font-weight:700;white-space:normal}
 body.sg-car .sg-car-home p {color:#f3e5c4;line-height:1.4;margin:8px 0 14px}
 body.sg-car .sg-car-exit {min-height:48px;color:#fff;background:#285640;border:1px solid #d5b66e;border-radius:8px;padding:10px;font-size:16px}
 body.sg-car #content input,body.sg-car #content select {min-height:44px}
 body.sg-car :focus-visible {outline:3px solid #e6b83e!important;outline-offset:3px!important}
 body.sg-car #app {max-width:none!important;width:100%!important}
 @media (orientation:landscape) and (max-height:650px){body.sg-car #app header{padding:6px 12px!important}body.sg-car .sg-car-home{padding:10px!important}body.sg-car .sg-car-grid button{min-height:60px!important}}
 `;
 document.head.append(sgCarCss);
 function sgSetCarMode(enabled){
   window.sgCarWakeStop?.();sgCarMode=enabled;sgCarConfirmed=false;localStorage.setItem("sg10-car-mode",enabled?"on":"off");
   const url=new URL(location.href);
   if(enabled)url.searchParams.set("modo","coche");else url.searchParams.delete("modo");
   window.history.replaceState(window.history.state,"",url.href);go("inicio");if(!enabled)sgCarFullscreen(false);
 }
 function sgRenderCarHome(){
   const enabled=sgCarMode&&Boolean(user&&workspace)&&$("app").style.display!=="none";
   document.body.classList.toggle("sg-car",enabled);
   if(!enabled||page!=="inicio"){window.sgCarWakeStop?.();return;}
   const content=$("content");if(!content)return;
   content.querySelector(".sg-car-home")?.remove();
   const panel=document.createElement("section");panel.className="sg-car-home";
   const title=document.createElement("h2");title.className="sg-car-heading";title.textContent="Modo coche · SG Corredores";
   const note=document.createElement("p");note.textContent="Utiliza esta pantalla únicamente con el vehículo estacionado. Pulsa el centro del mando para hablar con Aguacatín (APK RC59).";
   const grid=document.createElement("div");grid.className="sg-car-grid";
   const add=(label,action)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=action;grid.append(b);};
   panel.append(title,note,grid);
   if(!sgCarConfirmed){add("Estoy estacionado · Entrar",()=>{sgCarConfirmed=true;localStorage.setItem("sg10-car-mode","on");sgRenderCarHome();sgCarFullscreen(true);});}
   else {
     const santi=Boolean(window.sgIsSanti?.());
     add("Pedidos",()=>go("hoja"));
     add("Dictar pedido",()=>{window.sgCarWakeStop?.();dictateOrder("",today());});
     add("¿Quién pide hoy?",()=>go("quienpidehoy"));
     if(!santi){add("Compras",()=>go("compras"));add("Consultar producto",()=>go("consultar"));}
     else {add("Consultar precio",()=>go("consultarprecio"));}
     add("Aguacatín",()=>{window.sgCarWakeStop?.();document.getElementById("aguAvatar")?.click();});
     const wake=document.createElement("button");wake.type="button";wake.dataset.carWake="";wake.setAttribute("aria-pressed",String(Boolean(window.sgCarWakeActive?.())));
     wake.textContent=window.sgCarWakeActive?.()?"Micrófono activo · Desactivar":"Activar «Oye, Aguacatín»";
     wake.onclick=()=>{if(window.sgCarWakeActive?.())window.sgCarWakeStop?.();else if(!window.sgCarWakeStart?.())note.textContent="No se pudo activar la escucha. Comprueba el permiso del micrófono.";};
     grid.append(wake);
     const privacy=document.createElement("p");privacy.dataset.carWakeStatus="";privacy.setAttribute("role","status");privacy.textContent=window.sgCarWakeActive?.()?"Escuchando: di «Oye, Aguacatín» y tu consulta.":"La escucha es voluntaria. El navegador puede procesar audio para reconocer la frase; no se envían consultas a Aguacatín sin activación.";panel.append(privacy);
     add("Clientes",()=>go("clientes"));
     add("Pantalla completa",()=>sgCarFullscreen(true));
     add("Probar mando táctil",()=>{
       const dialog=operations.dialog("Prueba del mando táctil");
       const out=document.createElement("p");out.dataset.carInput="";out.setAttribute("role","status");out.textContent=sgCarLastInput;
       const intro=document.createElement("p");intro.textContent="Desliza el mando en las cuatro direcciones y pulsa sobre él. Si Android entrega señales, verás su nombre. El botón Atrás sigue funcionando normalmente.";
       const test=document.createElement("button");test.type="button";test.textContent="Probar pulsación";test.onclick=()=>sgCarReportInput("Pulsación confirmada");
       const close=document.createElement("button");close.type="button";close.textContent="Cerrar prueba";close.onclick=()=>dialog.close();
       dialog.querySelector("[data-content]").append(intro,out,test,close);test.focus();
     });
   }
   const exit=document.createElement("button");exit.type="button";exit.className="sg-car-exit";exit.textContent="Salir del modo coche";exit.onclick=()=>sgSetCarMode(false);panel.append(exit);
   content.prepend(panel);
   // Suppress the conventional dashboard only in car mode, retaining the original DOM.
   for(const node of content.children)if(node!==panel)node.hidden=true;
 }
 window.addEventListener("sg-car-wake-change",()=>{
 const active=Boolean(window.sgCarWakeActive?.()),button=document.querySelector("[data-car-wake]"),status=document.querySelector("[data-car-wake-status]");
 if(button){button.textContent=active?"Micrófono activo · Desactivar":"Activar «Oye, Aguacatín»";button.setAttribute("aria-pressed",String(active));}
 if(status)status.textContent=active?"Escuchando: di «Oye, Aguacatín» y tu consulta.":"Escucha desactivada. Pulsa el botón para volver a activarla.";
});
function updateNav() {
  const santi = Boolean(window.sgIsSanti?.());
  document.body.classList.toggle("sg-santi", santi);
  if (nav.dataset.santi !== String(santi)) {
    nav.dataset.santi = String(santi);
    const routes = santi ? [["Pedidos","hoja"],["Quién pide hoy","quienpidehoy"],["Clientes","clientes"],["Consultar precio","consultarprecio"]] : primaryRoutes;
    nav.replaceChildren(...routes.map(([label,route]) => {
      const b = document.createElement("button");
      b.type="button"; b.dataset.route=route; b.textContent=label;
      if(santi) b.style.fontSize="1.15rem";
      b.onclick=()=>route==="more"?openMore():go(route);
      return b;
    }));
  }
  if(santi && page==="inicio") {
    $("content").innerHTML='<div class="sgtiles"><button class="sgtile" onclick="go(\'hoja\')"><b>Pedidos</b></button><button class="sgtile" onclick="go(\'quienpidehoy\')"><b>¿Quién pide hoy?</b></button><button class="sgtile" onclick="go(\'clientes\')"><b>Clientes</b></button><button class="sgtile" onclick="go(\'consultarprecio\')"><b>Consultar precio</b></button></div>';
  }
  if(santi && page==="consultarprecio") {
    $("content").innerHTML='<div class="card"><h2>Consultar precio</h2><input id="sgSantiPrice" type="search" placeholder="Buscar producto" style="font-size:1.15rem"><div id="sgSantiPrices"></div></div>';
    const input=$("sgSantiPrice"), output=$("sgSantiPrices");
    input.oninput=()=>{
      const q=normalized(input.value.trim());
      output.innerHTML=q?records.purchases.map(d).filter(x=>x.date===today() && normalized([x.product,x.variety,x.caliber||x.calibre].filter(Boolean).join(" ")).includes(q) && (x.price!=null||x.priceCents!=null) && !/anulado|cancelado/i.test(x.status||"")).map(x=>'<div class="item"><b>'+html(x.product)+' · '+html(fmt(price(x)))+'/'+html(x.priceUnit==="pale"?"palet":x.priceUnit||"kg")+'</b><p>'+html(x.supplier||"")+'</p></div>').join("")||"Sin precios registrados hoy.":"";
    };
  }
  const current = santi && ["clientes","consultarprecio","quienpidehoy"].includes(page) ? page : ["hoja","pedidos"].includes(page) ? "hoja"
    : ["cargas","pales","recepcion","formatos"].includes(page) ? "more"
    : ["inicio","compras"].includes(page) ? page : "more";
  for (const button of nav.querySelectorAll("button")) {
    button.classList.remove("active");
    if (button.dataset.route === current) button.setAttribute("aria-current","page");
    else button.removeAttribute("aria-current");
  }
  $("sgBackBar")?.classList.toggle("sg10-back",Boolean(editing) || page !== "inicio");
}


// Read-only history: fetched only on explicit request; no notifications.
window.sg10ShowOrderAudit = async function(orderIds,clientId,day) {
  if(!api||!user||!workspace)return;
  const connection=api,space=workspace,actor=user.id;
  const ids=[...new Set(orderIds || records.orders.filter(r=>d(r).clientId===clientId && d(r).date===day).map(r=>r.id))];
  const modal=document.createElement("dialog");
  modal.className="sg-work-team";
  modal.style.cssText="width:min(94vw,560px);max-height:85dvh;overflow:auto;padding:14px;box-sizing:border-box";
  modal.innerHTML='<h2>Historial de cambios</h2><p data-context></p><button type="button" data-close>Cerrar</button><p role="status">Consultando historial…</p><div data-history></div><button type="button" data-more hidden>Ver más</button>';
  const context=modal.querySelector("[data-context]"), status=modal.querySelector('[role="status"]'), history=modal.querySelector("[data-history]"), more=modal.querySelector("[data-more]");
  context.textContent=[clientId?name(clientId):"",day||""].filter(Boolean).join(" · ");
  modal.querySelector("[data-close]").onclick=()=>modal.close();
  modal.onclose=()=>modal.remove();
  document.body.append(modal);modal.showModal();
  if(!ids.length){status.textContent="No hay pedidos para este cliente y fecha.";return;}
  const chunks=[];for(let i=0;i<ids.length;i+=75)chunks.push(ids.slice(i,i+75));
  const results=[];let shown=0;const limit=50;
  function paint(){
    for(const entry of results.slice(shown,shown+limit)){
      const line=document.createElement("div");line.className="item";line.style.cssText="padding:8px 0;border-bottom:1px solid #d6e2d9";
      const title=document.createElement("strong"), detail=document.createElement("div"), when=document.createElement("small");
      const order=get("orders",entry.order_id);
      title.textContent=entry.field+" · "+(entry.actor_name||"Usuario sin nombre registrado");
      detail.textContent=[order?d(order).product:"Pedido "+entry.order_id,entry.source==="compra"?"Compra":entry.source==="asignacion"?"Asignación":"Pedido"].filter(Boolean).join(" · ");
      when.textContent=new Date(entry.created_at).toLocaleString("es-ES",{timeZone:"Europe/Madrid"});
      line.append(title,detail,when);history.append(line);
    }
    shown=Math.min(shown+limit,results.length);more.hidden=shown>=results.length;
  }
  more.onclick=paint;
  try {
    for(const chunk of chunks){
      for(let offset=0;;offset+=500){
        const result=await connection.from("sg10_order_audit").select("id,order_id,field,source,actor_name,created_at").eq("workspace_id",space).in("order_id",chunk).order("created_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset+499);
        if(!modal.open||workspace!==space||user?.id!==actor){if(modal.open)modal.close();return;}
        if(result.error)throw result.error;
        results.push(...result.data);if(result.data.length<500)break;
      }
    }
    results.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||String(b.id).localeCompare(String(a.id)));
    status.textContent=results.length?results.length+" cambios registrados":"No hay cambios registrados todavía. Los cambios anteriores al historial no se pueden reconstruir por campo.";
    paint();
  } catch(error){if(modal.open)status.textContent="No se pudo consultar el historial: "+(error.message||String(error));}
};

function decorateDaily() {
  const sheet = $("dailySheet");
  if (!sheet || sheet.querySelector(".sg10-order-grid")) return;

  const company = $("dailyClient"), day = $("dailyDate");
  const filters = document.createElement("div");
  filters.className = "sg10-order-grid";
  sheet.querySelector("h2").after(filters);
  for (const [label, control] of [["Cliente",company],["Fecha",day]]) {
    const tile = document.createElement("label");
    tile.textContent = label;
    tile.append(control);
    filters.append(tile);
  }
  const summary = page === "resumenpedidos", pendingToday = page === "quienpidehoy";
  const keepSelection = () => {
    sgNavDate = day.value || today();
    sgNavClient = company.value;
  };
  function addButton(label, action, parent = filters) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.textContent = label;
    button.onclick = action;
    parent.append(button);
  }
  if (summary || pendingToday) {
    addButton("Hoy", () => { sgNavDate = today(); render(); });
    if (summary && role === "owner" && !user?.is_anonymous) addButton("Gestionar compradores", () => window.sg10ManageBuyers?.());
  } else {
    addButton("+ Nuevo pedido", () => {
      keepSelection();
      window.sg10OpenNewOrder?.();
    });
    addButton("🎙 Voz", () => { keepSelection(); dictateOrder(company.value, sgNavDate); });
    addButton("Importar pedido", () => { keepSelection(); window.sgImportOpen(); });

  }

  const moveDate = $("dailyMoveDate");
  if (moveDate) { moveDate.hidden = false; moveDate.style.gridColumn = "1/-1"; filters.append(moveDate); }
  const more = document.createElement("details");
  more.className = "sg10-order-more";
  more.innerHTML = '<summary>Más opciones</summary><div class="sg10-order-grid"></div>';
  filters.append(more);
  const options = more.lastElementChild;
  const previous = $("dailyPrev"), next = $("dailyNext");
  for (const button of [previous,next]) button.hidden = true;
  addButton("Cliente anterior", () => previous.click(), options);
  addButton("Cliente siguiente", () => next.click(), options);
  addButton("Imprimir cliente / PDF", () => { keepSelection(); window.sgPrint82(); }, options);
  addButton("Imprimir todos los clientes", () => { keepSelection(); window.sg10PrintAllClients?.(); }, options);
  addButton("Imprimir por comprador", () => { keepSelection(); window.sg10PrintByBuyer?.(); }, options);
  addButton("Historial de cambios", () => window.sg10ShowOrderAudit(null,company.value,day.value), options);
  if (!pendingToday) addButton("¿Quién pide hoy?", () => { sgNavDate = today(); go("quienpidehoy"); }, options);
  else addButton("Ver pedidos completos", () => {sgNavDate=today();go("hoja");}, options);
  options.append($("dailyRefresh")); if(summary)options.append($("dailyAll").closest("label"));else $("dailyAll").closest("label").hidden=true;
  const instruction = [...sheet.children].find(node => node.classList.contains("muted") && node.textContent.includes("Desliza"));
  if (instruction) instruction.hidden = true;

  for (const row of sheet.querySelectorAll("[data-order-id]")) {
    addSplitButton(row.dataset.orderId, row.querySelector('[data-field="product"]')?.parentElement);
  }
  for (const cell of sheet.querySelectorAll('[data-order-id] [data-field="supplier"]')) {
    bindSplitHold(cell,cell.closest("[data-order-id]").dataset.orderId);
  }
}
function addSplitButton(orderId, container) {
  if (!container || operations.splitPalletsRemaining(orderId) <= 0) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "secondary sg10-split-shortcut";
  button.textContent = "Repartir palets";
  button.onclick = () => window.sg10Ops("splitPurchase",orderId);
  container.append(button);
}
function bindSplitHold(cell,orderId) {
  if (d(get("orders",orderId)).quantityUnit !== "pales") return;
  cell.title = "Toca para editar. Mantén pulsado para repartir entre puestos.";
  let timer,x,y;
  cell.addEventListener("pointerdown",event=>{
    if (event.button!==0||cell.closest("table")?.dataset.sgSelecting==="1") return;
    cell.dataset.sg10Held="0";
    x=event.clientX;y=event.clientY;clearTimeout(timer);
    timer=setTimeout(()=>{
      cell.dataset.sg10Held="1";
      window.sg10Ops("splitPurchase",orderId);
      setTimeout(()=>{cell.dataset.sg10Held="0";},1400);
    },620);
  });
  cell.addEventListener("pointermove",event=>{
    if (Math.hypot(event.clientX-x,event.clientY-y)>12) clearTimeout(timer);
  });
  for (const name of ["pointercancel","pointerleave","pointerup"]) cell.addEventListener(name,()=>clearTimeout(timer));
  cell.addEventListener("contextmenu",event=>event.preventDefault());
}
new MutationObserver(decorateDaily).observe($("content"),{childList:true});
function simpleOrderForm() {
  if(page!=="pedidos")return;
  const form=$("oProduct")?.closest(".card");
  if(!form)return;
  if(form.querySelector(".sg10-advanced"))return;
  const advanced=document.createElement("details");
  advanced.className="sg10-advanced";
  advanced.innerHTML="<summary>Variedad, observaciones, precio y estado</summary>";
  const fields=["oVariety","oPrice","oPriceUnit","oStatus"].map(id=>$(id)?.parentElement).filter(Boolean);
  for(const field of fields) advanced.append(field);
  const notes=$("oNotes"),label=notes?.previousElementSibling;
  if(label)advanced.append(label);
  if(notes)advanced.append(notes);
  form.querySelector(".actions")?.before(advanced);
}

const signOut = logout;
logout = async () => {
  window.sgCarWakeStop?.();
  if (api && user) {
    try { await detachPush(api,user.id); }
    catch (error) { toast(error.message);return; }
  }
  await walkie.close();
  return signOut();
};

let scope = "";
let inbox;
let liveChannel;
let liveApi;
let syncTimer;
let history = [];
let orderDraft;
let busy = false;
const currentScope = () => user?.id && workspace ? user.id + ":" + workspace : "";
const operations = installOperations({
  connection: () => ({api,workspace,user,role,records}),
  refresh: () => render(),
  date: () => sgClientDate(),
  formatPallets,
});

window.sg10PalletsRemainingToSplit = operations.splitPalletsRemaining;

// Live voice for the owner; everyone else keeps the current assistant.
const classicAgu = window.openAgu;
let staffNames = new Map();
// owner, manager or employee; decided by the server and null until it answers.
let aguLevel = null;
const aguReady = () => aguLevel || (role === "owner" && user && !user.is_anonymous ? "owner" : null);
function staffName(id) { return staffNames.get(id); }
window.sgStaffName = staffName;
const live = installLive({
  connection:() => ({api,workspace,user,level:aguReady() || "employee"}),
  data:{ market:sgMarketForVoice, outlook:sgOutlookForVoice, update:row => save("orders",row.data,row.id,row.stamp),
    purchases:row => records.purchases.filter(item => d(item).orderId === row.id && !["Anulado","Cancelado"].includes(d(item).status)),
    bought:row => records.purchases.some(item => d(item).orderId === row.id && !["Anulado","Cancelado"].includes(d(item).status)), orders:() => records.orders, clients:() => records.clients, read:d, today, pending:row => window.sg10QuantityToSource(row), fruit:value => window.sgFruitProduct(value), names:staffName },
  sync:() => sync(true),
  saved:() => { if (!editing && !document.querySelector("dialog[open], #dailyDialog:not([hidden])")) render(); },
  openClassic:() => classicAgu?.(),
});
window.sg10CanTeachPallets = () => ["owner","manager"].includes(aguReady());
window.sg10AguLiveSettings = () => { if (["owner","manager"].includes(aguReady())) live.showSettings(); };
// An app left open for hours keeps its old code, while Aguacatín's server side is always the latest.
let newerRelease = null;
const lookForRelease = () => { if (!document.hidden) readRelease().then(release => { newerRelease = release.version !== version ? release.version : null; }).catch(() => {}); };
setTimeout(lookForRelease,15_000);
setInterval(lookForRelease,5 * 60_000);
document.addEventListener("visibilitychange",lookForRelease);
function updateBeforeCall() {
  // Never over unsaved work, and only once per version in case the published files lag behind.
  if (!newerRelease || editing || document.querySelector("dialog[open], #dailyDialog:not([hidden])")) return false;
  try {
    if (sessionStorage.getItem("sg10-agu-update") === newerRelease) return false;
    sessionStorage.setItem("sg10-agu-update",newerRelease);
  } catch { return false; }
  toast("Hay una versión nueva. Se actualiza sola: vuelve a tocar a Aguacatín en unos segundos.");
  setTimeout(() => window.sg10ReloadWeb(),1500);
  return true;
}
window.openAgu = () => {
  if (!aguReady() || !user || document.body.classList.contains("sg-car")) return classicAgu?.();
  if (!live.active() && updateBeforeCall()) return;
  live.start();
};

const messages = installMessages({ say:text => inbox?.say(text), live, names:staffName, pushReady:() => inbox?.pushReady() ?? true, enablePush:() => inbox?.enablePush() });

const walkie=installWalkie({connection:()=>({api,workspace,user}),dialog:operations.dialog});

async function goToNotice(row) {
  if (row.kind === "mensaje_cliente") {
    const dialog = operations.dialog("Mensaje de " + (row.client_name || "cliente"));
    const text = document.createElement("p");
    text.style.whiteSpace = "pre-wrap";
    text.style.overflowWrap = "anywhere";
    text.textContent = row.article || "";
    dialog.querySelector("[data-content]").append(text);
    return;
  }
  const targets = { pedidos:"orders", compras:"purchases" };
  if (!["pedidos","compras","facturas","comisiones","galeria"].includes(row.target)) return go("ajustes");
  const collection = targets[row.target];
  if (collection && (row.kind === "pedido_cliente" || row.kind === "precio") && !get(collection,row.record_id)) await sync(true);
  if (collection && get(collection,row.record_id)) {
    const item = d(get(collection,row.record_id));
    sgNavDate = item.date || today();
    sgNavClient = item.clientId;
    go(collection === "orders" ? "hoja" : row.target);
    if (editing) return;
    const card = [...document.querySelectorAll("[data-sg10-record],[data-order-id]")].find(node => (node.dataset.sg10Record ?? node.dataset.orderId) === row.record_id);
    if (card) {
      card.classList.add("sg10-highlight");
      card.scrollIntoView({block:"center"});
    } else if(collection === "orders"){go("pedidos");edit(collection,row.record_id);}
    else edit(collection,row.record_id);
    return;
  }
  const isInvoice = /^[0-9a-f-]{36}$/i.test(row.record_id ?? "");
  // A claim arrives as a mail, not as an invoice: it opens in Correos.
  if (row.kind === "incidencia" && !isInvoice && window.sg10CanSeeMail?.()) return window.sg10ShowMail(row.record_id);
  operations.setTarget(row.record_id);
  go(row.target);
  if (row.target === "comisiones" && row.client_id) { sgComClient = row.client_id; render(); }
  if (row.target === "facturas" && isInvoice && window.sg10CanUseInvoiceFolder?.()) await window.sg10ShowInvoice(row.record_id);
  if (row.kind === "pedido_eliminado") toast("Este pedido fue eliminado.");
}

let sgRenderedRevision=-1;
function connectScope() {
  const key = currentScope();
  if (key === scope) return;
  scope = key;
  inbox?.close();
  inbox = null;
  clearTimeout(syncTimer);
  if (liveChannel) liveApi.removeChannel(liveChannel);
  liveChannel = null;
  liveApi = null;
  history = [];
  orderDraft = null;
  // On a computer there is no walkie button, so it must not listen either. Same rule as in Index.html.
  walkie.setScope(matchMedia("(min-width:960px) and (hover:hover) and (pointer:fine)").matches ? "" : key);
  messages.setScope();
  aguLevel = null;
  if (!key) return;
  api.rpc("sg10_agu_level",{space:workspace}).then(({ data: level }) => { if (key === scope && ["owner","manager","employee"].includes(level)) aguLevel = level; });
  inbox = attachInbox({api,space:workspace,user:user.id,button:notices,panel:noticePanel,onOpen:goToNotice,
  });
  // Names first, so the card says who it is from.
  api.from("sg10_staff_names").select("user_id,display_name").eq("workspace_id",workspace).then(({ data }) => {
    if (key !== scope) return;
    staffNames = new Map((data || []).map(row => [row.user_id,row.display_name]));
    messages.setScope(api,workspace,user.id);
  });
  liveApi = api;
  liveChannel = api.channel("sg10-staff-" + crypto.randomUUID());
  let pendingPalletRender=false;
  for (const table of ["sg_orders","sg_purchases","sg_clients","sg_pallets"]) {
    liveChannel.on("postgres_changes",{event:"*",schema:"public",table,filter:"workspace_id=eq."+workspace},() => {
      if(table==="sg_pallets")pendingPalletRender=true;
      clearTimeout(syncTimer);
      syncTimer = setTimeout(async () => {
        if (key !== scope || document.hidden) return;
        const palletChanged=pendingPalletRender;pendingPalletRender=false;
        const changed=await sync(true);
        if(changed===false&&!palletChanged&&typeof sgSyncRevision!=="undefined"&&sgRenderedRevision===sgSyncRevision)return;
        const active = document.activeElement;
        if (!editing && !document.querySelector("dialog[open], #dailyDialog:not([hidden])") &&
            !active?.matches("input:not([type=checkbox]),select,textarea") && ["inicio","pedidos","hoja","compras","cargas","consultar","micompra","recepcion","resumenpedidos","quienpidehoy"].includes(page) &&
            !hasDraft()) render();
      },380);
    });
  }
  window.sgLiveHealthy = false;
  liveChannel.subscribe(status => { if (liveChannel && key === scope) window.sgLiveHealthy = status === "SUBSCRIBED"; });
}
function hasDraft() {
  if (page === "pedidos") return Boolean(val("oProduct") || val("oBoxes") || val("oNotes"));
  if (page === "compras") return Boolean(val("pOrder") || val("pSupplier") || val("pNotes"));
  return false;
}
setInterval(connectScope,700);
document.addEventListener("visibilitychange",() => {
  if (!document.hidden && currentScope()) sync();
});

const activeLine = row => !["Cancelado","Anulado"].includes(row.data.status);
const donePurchase = data => ["Comprado","Cargado","Preparado","Completado","Entregado"].includes(data.status);
let newPurchase = false;
const purchaseForm = purchases;
function remainingOrder(order) {
  if (window.sg10PendingQuantity) return window.sg10PendingQuantity(order);
  const data = order.data;
  const key = data.quantityUnit === "pales" ? "sgBoughtPallets" : "boxes";
  const reserved = records.purchases.filter(row=>activeLine(row)&&row.data.orderId===order.id)
    .reduce((sum,row)=>sum+(Number(row.data[key])||0),0);
  return Math.max(0,(Number(data.boxes)||0)-reserved);
}
function pendingPurchaseOrders(day=sgClientDate()) {
  return records.orders.filter(row=>row.data.date===day&&activeLine(row)&&window.sg10QuantityToSource(row)>0&&window.sg10CanSeePendingOrder?.(row.id));
}
window.sg10PendingPurchaseClientIds=day=>new Set(pendingPurchaseOrders(day).map(row=>row.data.clientId));
window.sg10PurchaseListActive=()=>page==="compras"&&!newPurchase&&editing?.t!=="purchases";
function purchaseQuantity(data,isPurchase,amount) {
  const pallets = data.quantityUnit === "pales";
  const actualUnit = isPurchase && pallets && !(Number(data.sgBoughtPallets)>0) ? "cajas" : data.quantityUnit;
  const value = isPurchase ? (actualUnit==="pales" ? data.sgBoughtPallets : data.boxes) : amount;
  if (Number(value)>0) return (actualUnit==="pales" ? formatPallets(value) : qty(value)) + " " + sgUnitLabel({quantityUnit:actualUnit},value);
  return isPurchase && kilos(data)>0 ? qty(kilos(data))+" kg" : "";
}
purchases = () => {
  if (newPurchase || editing?.t==="purchases") return purchaseForm();
  const pending=pendingPurchaseOrders();
  const pendingClients=new Set(pending.map(row=>row.data.clientId));
  if(sgNavClient&&!pendingClients.has(sgNavClient))sgNavClient="";
  const chosen = sgSelectedClient();
  const groups = new Map();
  function add(row,kind,amount) {
    const data = row.data;
    const isPurchase = kind === "purchase";
    const status = isPurchase && donePurchase(data) ? "done" : "pending";
    const quantity = purchaseQuantity(data,isPurchase,amount);
    const unit = data.priceUnit === "caja" ? "caja" : data.priceUnit === "pale" ? "palet" : "kg";
    const cost = data.priceCents==null&&data.price==null ? "—" : fmt(price(data))+"/"+unit;
    const displayUnit=isPurchase&&data.quantityUnit==="pales"&&!(Number(data.sgBoughtPallets)>0)?"cajas":data.quantityUnit||"cajas";
    const label = [quantity,window.sgDisplayProduct(data,displayUnit)].filter(Boolean).join(" ");
    const line = '<tr class="'+status+'" data-kind="'+kind+'" data-purchase-line="'+html(row.id)+'"'
      + (isPurchase?' data-sg10-record="'+html(row.id)+'"':'') + '>'
      + '<td><button type="button" class="dailyCell" data-focus="pProduct">'+html(label)+'</button></td>'
      + '<td><button type="button" class="dailyCell" data-focus="pPrice">'+html(cost)+'</button></td>'
      + '<td><button type="button" class="dailyCell" data-focus="pSupplier">'+html(data.supplier||"—")+'</button></td></tr>';
    if (!groups.has(data.clientId)) groups.set(data.clientId,[]);
    groups.get(data.clientId).push({line,data,displayUnit});
  }
  for (const row of pending.filter(row=>!chosen||row.data.clientId===chosen)) {
    const amount = window.sg10QuantityToSource(row);
    if (amount>0) add(row,"order",amount);
  }
  const body = [...groups].sort(([a],[b])=>name(a).localeCompare(name(b),"es")).map(([id,rows])=>
    (chosen ? "" : '<tr class="purchase-company"><th colspan="3" scope="rowgroup">'+html(name(id))+'</th></tr>')+rows.sort((a,b)=>sgCompareMerchandise(a.data,b.data,a.displayUnit,b.displayUnit)).map(r=>r.line).join("")).join("");
  return '<div class="card" id="purchaseSheet"><h2>Pendiente de compra</h2><p class="muted">'+pendingClients.size+' clientes · '+pending.length+' artículos pendientes en esta fecha</p><div class="sg10-page-tools"><button type="button" class="primary" data-new-purchase>+ Nueva compra</button></div>'
    + '<table><thead><tr><th>Producto</th><th>Precio</th><th>Puesto</th></tr></thead><tbody>'+body+'</tbody></table>'
    + (body?"":"<p>No queda mercancía pendiente de comprar en esta fecha.</p>")+'</div>';
};

function fillPurchaseOrder(order) {
  const countLabel = document.querySelector('label[for="pBoxes"]');
  countLabel.textContent = order?.data.quantityUnit === "sacos" ? "Sacos" : order?.data.quantityUnit === "kg" ? "Kilos comprados" : "Cajas";
  if (!order) return;
  const data = order.data;
  $("pClient").value=data.clientId;
  $("pDate").value=data.date;
  $("pOrder").value=order.id;
  $("pProduct").value=data.product;
  $("pVariety").value=data.variety||"";
  $("pSupplier").value=data.supplier||"";
  $("pPrice").value=priceInput(data);
  $("pPriceUnit").value=data.priceUnit||"kg";
  const toSource=window.sg10QuantityToSource(order);
  const pending=toSource>0?toSource:remainingOrder(order);
  $("pBoxes").value=data.quantityUnit==="pales"?0:pending;
  const pallets=$("sg10PurchasePallets");
  if (pallets) pallets.value=data.quantityUnit==="pales"?formatPallets(pending):"";
}
function focusPurchase(field) {
  const input = $(field);
  if (!input) return;
  const details = input.closest("details");
  if (details) details.open=true;
  input.focus();
}
let purchaseReturn;
window.sg10OpenPurchaseForm = (orderId,field,confirmPurchase = false) => {
  purchaseReturn = page === "micompra" ? { day: sgClientDate(), client: sgNavClient } : null;
  const order=get("orders",orderId);
  if (order) {
    sgNavDate=order.data.date;
    sgNavClient=order.data.clientId;
  }
  newPurchase=true;
  originalGo("compras");
  if (!$("pOrder")) return;
  sgRefreshOrderChoices();
  fillPurchaseOrder(order);
  $("pOrder").dispatchEvent(new Event("change"));
  if (confirmPurchase && order) $("pStatus").value = "Comprado";
  focusPurchase(field || (order ? "pSupplier" : "pProduct"));
};
window.sg10AfterPurchase = () => {
  if (!purchaseReturn) return false;
  const original = purchaseReturn;
  purchaseReturn = null;
  sgNavDate = original.day;
  sgNavClient = original.client;
  window.sg10Back?.();
  if (page !== "micompra") go("micompra");
  return true;
};

function decoratePurchaseSheet() {
  const sheet=$("purchaseSheet");
  if (!sheet) return;
  const newButton = sheet.querySelector("[data-new-purchase]");
  newButton.onclick=()=>window.sg10OpenPurchaseForm();
  const lists = document.createElement("button");
  lists.type = "button";
  lists.className = "secondary";
  lists.textContent = "Listas de compra";
  lists.onclick = () => go("micompra");
  newButton.after(lists);
  for (const button of sheet.querySelectorAll("[data-focus]")) {
    const {kind,purchaseLine}=button.closest("tr").dataset;
    const existing=kind==="purchase";
    const orderId=existing?d(get("purchases",purchaseLine)).orderId:purchaseLine;
    if (button.dataset.focus==="pSupplier") bindSplitHold(button,orderId);
    if (!existing && button.dataset.focus==="pProduct") addSplitButton(orderId,button.parentElement);
    button.onclick=()=>{
      if (button.dataset.sg10Held==="1") { button.dataset.sg10Held="0"; return; }
      if (button.dataset.focus === "pPrice" || button.dataset.focus === "pSupplier") {
        const field = button.dataset.focus === "pPrice" ? "price" : "supplier";
        window.sg10EditPriceOrSupplier(get(existing?"purchases":"orders",purchaseLine),field,existing,button);
      } else if (existing) { edit("purchases",purchaseLine); focusPurchase("pProduct"); }
      else window.sg10OpenPurchaseForm(purchaseLine,"pSupplier",true);
    };
  }
}
function decoratePurchaseForm() {
  const picker=$("pOrder");
  if (!picker) return;
  const original=get("purchases",editing?.id);
  const card=picker.closest(".card");
  card.querySelector("h2").textContent=original?"Editar compra":"Nueva compra";
  operations.decoratePurchase();
  sg10FocusSupplierAfterPrice($("pPrice"),$("pSupplier"));
  picker.addEventListener("change",()=>{
    if (!original) fillPurchaseOrder(get("orders",picker.value));
  });
  if (original?.data.orderId) {
    $("pProduct").readOnly=true;
    $("pVariety").readOnly=true;
  }
  const extra=document.createElement("details");
  extra.className="sg10-advanced";
  extra.innerHTML="<summary>Carga, peso, IVA y observaciones</summary>";
  extra.append($("pMode").parentElement,$("realWeight"),$("fixedWeight"),
    $("sg10Tara").parentElement,$("sg10Vat").parentElement,$("sg10FixedWeightButton"));
  const notes=$("pNotes");
  extra.append(notes.previousElementSibling,notes);
  card.querySelector(".actions").before(extra);
  const exit=document.createElement("button");
  exit.type="button";exit.className="secondary";exit.textContent="Volver a compras";
  exit.onclick=()=>{ if (!window.sg10AfterPurchase()) go("compras"); };
  const actions=card.querySelector(".actions");
  actions.querySelector('button[onclick="cancel()"]')?.remove();
  actions.append(exit);
  if (original) {
    const load=document.createElement("button");
    load.type="button";load.textContent="Registrar carga";
    load.onclick=()=>{extra.open=true;$("pStatus").value="Cargado";focusPurchase(val("pMode")==="fixed"?"pKgBox":"pKg");};
    const removeButton=document.createElement("button");
    removeButton.type="button";removeButton.className="danger";removeButton.textContent="Eliminar compra";
    removeButton.onclick=()=>remove("purchases",original.id);
    actions.append(load,removeButton);
  }
}

function decorate() {
  if (page === "compras") {
    decoratePurchaseSheet();
    decoratePurchaseForm();
    return;
  }
  if (page !== "pedidos" || !$("oUnit")) return;
  const half = document.createElement("button");
  half.type = "button";
  half.className = "secondary";
  half.textContent = "½ palet";
  half.onclick = () => { $("oBoxes").value = "½"; $("oUnit").value = "pales"; $("oUnit").dataset.manual = "1"; };
  $("oUnit").after(half);
  const date = $("oDate");
  const tomorrow = document.createElement("button");
  tomorrow.type = "button";
  tomorrow.textContent = "Mañana";
  tomorrow.onclick = () => {
    const next = new Date(today()+"T12:00:00Z");
    next.setUTCDate(next.getUTCDate()+1);
    date.value=next.toISOString().slice(0,10);
  };
  date.after(tomorrow);
}

function loadSheet() {
  const day = val("sg10LoadDate");
  const client = val("sg10LoadCompany");
  const orders = records.orders.filter(row => {
    const x = d(row);
    return x.date === day && (!client || client === x.clientId) && (!["Cancelado","Anulado"].includes(x.status)||(x.sgNoCarga===true&&x.status==="Cancelado"));
  });
  const purchases = records.purchases.filter(row => {
    const x = d(row);
    return x.date === day && (!client || client === x.clientId) && !["Cancelado","Anulado"].includes(x.status);
  });
  const companies = new Map();
  function add(data, n, unit) {
    const groups = companies.get(data.clientId) ?? new Map();
    const supplier = data.sgNoCarga===true ? "NO SE CARGA" : data.supplier || "Sin puesto";
    const list = groups.get(unit) ?? [];
    list.push({data,cells:[(unit === "pales" ? formatPallets(n) : qty(n)) + " " + sgUnitLabel({quantityUnit:unit},n),
      window.sgDisplayProduct(data,unit),supplier]});
    groups.set(unit,list);
    companies.set(data.clientId,groups);
  }
  for (const row of purchases) {
    const x = d(row);
    if (x.quantityUnit === "pales" && Number(x.sgBoughtPallets) > 0) add(x,Number(x.sgBoughtPallets),"pales");
    else if (Number(x.boxes) > 0) add(x,Number(x.boxes),x.quantityUnit === "pales" ? "cajas" : x.quantityUnit || "cajas");
  }
  for (const row of orders) {
    const x = d(row);
    if(x.sgNoCarga===true&&x.status==="Cancelado"){add(x,Number(x.boxes),x.quantityUnit||"cajas");continue;}
    const linked = purchases.filter(p => d(p).orderId === row.id).map(d);
    if (x.quantityUnit === "pales") {
      if (!linked.length) add(x,Number(x.boxes),"pales");
      continue;
    }
    const remaining = Number(x.boxes) - linked.reduce((n,p) => n + (Number(p.boxes) || 0),0);
    if (remaining > 0) add(x,remaining,x.quantityUnit);
  }
  if (!companies.size) return toast("No hay mercancía en esa selección.");
  if ($('sgReception')?.hasAttribute('data-loads') && typeof nativeLoadPrint==='function') return nativeLoadPrint();
  const unitLabel = unit => ({pales:"PALETS",cajas:"cajas",sacos:"sacos",kg:"kg"})[unit]||unit;
  const docs = [...companies].sort(([a],[b])=>name(a).localeCompare(name(b),"es")).map(([id, groups]) => {
    const rows = [];
    for (const [unit,list] of [...groups].sort(([a],[b]) => sgCompareMerchandise({}, {}, a,b))) {
      rows.push('<tr class="sg-work-print-group"><th colspan="4">' + html(unitLabel(unit)) + '</th></tr>');
      for (const {cells,data} of list.sort((a,b)=>sgCompareMerchandise(a.data,b.data,unit,unit)))
        rows.push('<tr>' + cells.map((cell,i) => '<td>' + (data.sgNoCarga===true&&i<2?'<s>'+html(cell)+'</s>':html(cell)) + '</td>').join("") + (data.sgNoCarga===true?'<td>NO SE CARGA</td>':'<td>☐</td>') + '</tr>');
    }
    return {rows, open: cont => '<table><colgroup><col style="width:17%"><col style="width:50%"><col style="width:23%"><col style="width:10%"></colgroup><thead><tr class="sg-print-client"><th colspan="4"><h2>' + html(name(id)) + (cont?' (sigue)':'') + '</h2><p>' + html(day) + '</p></th></tr><tr><th>Cant.</th><th>Producto</th><th>Puesto</th><th aria-label="Verificado">✓</th></tr></thead><tbody>'};
  });
  const target=$("sg-work-print")||document.body.appendChild(Object.assign(document.createElement("main"),{id:"sg-work-print"}));
  if (typeof window.sg10PackPrintColumns !== "function") return toast("Recarga la app para imprimir.");
  const sections = window.sg10PackPrintColumns(docs);
  target.innerHTML=sections;return window.sg10PrintPrepared(target,"SG Corredores · Hoja de carga");
}
const nativeLoadPrint=window.sg10PrintLoad;
window.sg10PrintLoad = loadSheet;

const originalExtra = window.sgExtra;
window.sgExtra = function (target) {
  // One section for all the invoices. Accounts without that permission keep the list they had.
  if (target === "facturas" || target === "carpeta") return window.sg10CanUseInvoiceFolder?.() && !window.sg10InvoiceApproval ? window.sg10InvoiceFolder() : operations.invoiceView();
  if (target === "cargas") return window.sg10Reception(true);
  if (target === "formatos") return window.sg10PalletFormats?.() || "";
  if (target === "correos") return window.sg10Correos?.() || "";
  return originalExtra(target);
};

window.sg10InviteStaffWhatsApp = async (button) => {
  if (role !== "owner" || !user || user.is_anonymous) return;
  const result = $("sgWhatsAppInviteStatus");
  button.disabled = true;
  try {
    await prepareWhatsAppInvite(api,workspace,null,null,result);
  } catch (error) {
    result.textContent = error.message;
  } finally {
    button.disabled = false;
  }
};

let availableVersion;
window.sg10ChangeDevice = () => openDeviceDialog(api,"empleados");
installDeviceReceiver({
 host:document.querySelector("#login > .card"),getApi:()=>{if(!api)connect();return api;},surface:"empleados",
 pendingInvite:()=>Boolean(localStorage.getItem("sg10-staff-invite")||localStorage.getItem("sg10-portal-invite")),
 onSession:async(session)=>{user=session.user;try{await enter();if($("app").style.display!=="block")throw Error("No se pudo abrir la cuenta de empleado.");}catch(e){user=null;workspace=null;throw e;}}
});
const apkDownloadUrl = "https://github.com/SG-corredores/sg-corredores-app/releases/latest/download/SG-Corredores.apk";
window.sg10DownloadApk = () => { window.location.assign(apkDownloadUrl); };
window.sg10CopyApkLink = async () => {
  const status = document.getElementById("sg10ApkStatus");
  try { await navigator.clipboard.writeText(apkDownloadUrl); if(status)status.textContent="Enlace copiado. Ábrelo en Chrome en el móvil o tablet de destino."; }
  catch { if(status){const field=document.createElement("input");field.readOnly=true;field.value=apkDownloadUrl;status.replaceChildren(field);field.focus();field.select();} }
};
const originalSettings = settings;
settings = () => originalSettings() + '<div class="card"><h2>Cambiar de dispositivo</h2><p>Utiliza tu misma cuenta en otro móvil o tablet.</p><button class="primary" type="button" onclick="sg10ChangeDevice()">Cambiar de dispositivo</button></div>' + (["owner","manager"].includes(aguReady()) ? '<div class="card"><h2>Voz de Aguacatín en directo</h2><p>Elige y escucha voces GPT.</p><button class="primary" type="button" onclick="sg10AguLiveSettings()">Elegir voz</button></div>' : '') + '<div class="card"><h2>Voz de lectura y avisos</h2><div id="sgAguVoiceSettings"></div></div>' + '<div class="card"><h2>Actualizaciones</h2><p>' + (navigator.userAgent.includes('SGCorredoresAndroid/') ? 'Versión web: ' : 'Instalada: ') + '<strong>' + version
  + '</strong></p><button type="button" onclick="sg10ReloadWeb(this)">Recargar versión web</button><button onclick="sg10CheckRelease(this)">Buscar actualizaciones</button><div class="actions"><button type="button" class="primary" onclick="sg10DownloadApk()">Descargar APK</button><button type="button" class="secondary" onclick="sg10CopyApkLink()">Copiar enlace APK</button></div><p class="muted">Descarga el instalador Android completo, incluso si ya tienes la última versión.</p><div id="sg10ApkStatus" role="status"></div><p id="sg10ReleaseStatus" role="status"></p>'
  + '<ul id="sg10ReleaseNews"></ul><button id="sg10Update" onclick="sg10ApplyRelease(this)" hidden>Actualizar aplicación</button></div>'
  + operations.settingsView();
window.sg10CheckRelease = async (button) => {
  if (navigator.userAgent.includes("SGCorredoresAndroid/")) { location.href = "./native-update"; return; }
  button.disabled = true;
  const result = $("sg10ReleaseStatus");
  try {
    const release = await readRelease();
    availableVersion = release.version;
    result.textContent = "Publicada: " + release.version;
    $("sg10ReleaseNews").replaceChildren(...release.news.map(text => {
      const line = document.createElement("li"); line.textContent = text; return line;
    }));
    $("sg10Update").hidden = availableVersion === version;
  } catch (error) { result.textContent = error.message; }
  finally { button.disabled = false; }
};
window.sg10ApplyRelease = async (button) => {
  if (navigator.userAgent.includes("SGCorredoresAndroid/")) { location.href = "./native-update"; return; }
  if (!availableVersion || availableVersion === version) return;
  button.disabled = true;
  if (!confirm("¿Actualizar ahora? Las ediciones sin guardar en esta ventana se perderán.")) {
    button.disabled = false;
    return;
  }
  try {
    const registration = await navigator.serviceWorker?.register("./sw.js");
    await registration?.update();
    const worker = registration?.waiting || registration?.installing;
    if (worker && worker.state === "installing") await Promise.race([
      new Promise(resolve => worker.addEventListener("statechange",() => { if (worker.state !== "installing") resolve(); })),
      new Promise(resolve => setTimeout(resolve,6000)),
    ]);
    registration?.waiting?.postMessage({type:"SG_SKIP_WAITING"});
    const next = new URL("./Index.html",location.href);
    next.searchParams.set("v",availableVersion);
    location.replace(next.href);
  } catch (error) {
    toast(error.message);
    button.disabled = false;
  }
};

const builtInRate = rate;
rate = (client,product) => operations.configureRate(client,product) ?? builtInRate(client,product);
const dailyCommissions = installCommissions({
  connection: () => ({api,workspace,user,role}),
  today,
  selected: () => sgComClient,
  changeSelection: client => { sgComClient = client; },
  portalControls: operations.commissionStatus,
});
commissions = dailyCommissions.view;
const originalRender = render;
render = function (...args) {
  if(window.sg10InlineEditActive?.())return;
  const result = originalRender.apply(this,args);
  decorate();
  decorateDaily();
  simpleOrderForm();
  updateNav();
  operations.afterRender(page);
  sgRenderMarketHome();
  sgRenderCarHome();
  if(typeof sgSyncRevision!=="undefined")sgRenderedRevision=sgSyncRevision;
  if (page === "comisiones") void dailyCommissions.load();
  return result;
};
const originalGo = go;
const originalSection = sgGo;
// Coming from another section starts at the list, not at what was left open the last time.
const enterSection = target => { if(target===page) return; $("content").scrollTop=0; sgComClient=""; window.dispatchEvent(new CustomEvent("sg10-section",{detail:target})); };
sgGo = function (target) { enterSection(target); newPurchase = false; return originalSection(target); };
go = function (target) {
  if(target==="carpeta")target="facturas";
  if(target==="facturas"&&page!=="facturas")window.sg10InvoiceApproval=false;
  if(target==="quienpidehoy")sgNavDate=today();
  enterSection(target);
  newPurchase = false;
  purchaseReturn = null;
  if(target==="consultarprecio" && window.sgIsSanti?.()){page=target;editing=null;updateNav();return;}
  if (target === "galeria" || target === "facturas" || target === "pales") {
    page = target;
    editing = null;
    $("content").innerHTML = target === "galeria" ? operations.galleryView() : window.sgExtra(target);
    updateNav();
    operations.afterRender(page);
  if (page === "comisiones") void dailyCommissions.load();
    return;
  }
  return originalGo(target);
};

function answer(text, voice = true) {
  $("aguBubble").textContent = text;
  if (voice && typeof window.aguSay === "function") window.aguSay(text);
}
// Suggestions from the selected client's own history: fills only the product name and
// unit (marked in yellow), and offers the last price and supplier as buttons.
function installDraftHints(form, rows) {
  if (!document.getElementById("sg-hints-style")) {
    const style = document.createElement("style");
    style.id = "sg-hints-style";
    style.textContent = ".sg-suggested{background:#fff6c7!important;border-color:#d9b200!important}"
      + ".sg-hint{font-size:14px;color:#425a4a;margin:4px 0 2px;display:flex;flex-wrap:wrap;gap:5px;align-items:center}"
      + ".sg-hint button{font-size:14px;min-height:34px;padding:3px 10px;background:#eef6ef;color:#174b35;border:1px solid #b9d3bf;border-radius:16px}"
      + ".sg-hint-note{font-size:14px;background:#fff6c7;border-radius:6px;padding:6px 8px;margin:6px 0}";
    document.head.append(style);
  }
  const fieldsets = [...form.querySelectorAll("fieldset")];
  const note = document.createElement("p");
  note.className = "sg-hint-note";
  note.hidden = true;
  note.textContent = "En amarillo, lo que Aguacatín ha completado con lo que suele pedir este cliente. Revísalo antes de guardar.";
  form.querySelector("fieldset")?.before(note);
  const setField = (field, value) => { field.value = value; field.classList.add("sg-suggested"); field.dispatchEvent(new Event("change",{bubbles:true})); };
  function apply() {
    const clientId = form.elements.client.value;
    const history = clientHistory(records.orders, clientId, d, { today: form.elements.date.value || today() });
    let suggested = false;
    fieldsets.forEach((fieldset, index) => {
      const row = rows[index] || {};
      const product = fieldset.querySelector('[name="product"]');
      const unit = fieldset.querySelector('[name="unit"]');
      const price = fieldset.querySelector('[name="price"]');
      const supplier = fieldset.querySelector('[name="supplier"]');
      fieldset.querySelector(".sg-hint")?.remove();
      // Undo earlier suggestions that the user has not touched (client changed).
      for (const field of [product, unit]) if (field.classList.contains("sg-suggested")) {
        field.classList.remove("sg-suggested");
        field.value = field === product ? row.product || "" : row.unit || "";
      }
      const { best, alternatives } = matchLine({ product: product.value, variety: fieldset.querySelector('[name="variety"]').value }, history);
      if (best && !product.dataset.userSet && normalized(best.product) !== normalized(product.value)) { setField(product, best.product); suggested = true; }
      if (best && !row.unit && !unit.value && !unit.dataset.manual) { setField(unit, best.unit); suggested = true; }
      const hint = document.createElement("div");
      hint.className = "sg-hint";
      const add = (label, action) => { const button = document.createElement("button"); button.type = "button"; button.textContent = label; button.onclick = action; hint.append(button); };
      if (best && product.classList.contains("sg-suggested") && row.product) add("Dejar «" + row.product + "»", () => { product.value = row.product; product.dataset.userSet = "1"; product.classList.remove("sg-suggested"); apply(); });
      for (const option of alternatives) add(option.product, () => { product.value = option.product; product.dataset.userSet = "1"; product.classList.remove("sg-suggested"); if (!unit.value || unit.classList.contains("sg-suggested")) { unit.value = option.unit; unit.classList.remove("sg-suggested"); } apply(); });
      const last = (best || (normalized(product.value) && history.find(entry => normalized(entry.product) === normalized(product.value))))?.last;
      if (last) {
        const label = document.createElement("span");
        label.textContent = "Última vez (" + shortDate(last.date) + "):";
        hint.prepend(label);
        const lastPrice = formatPrice(last);
        if (lastPrice && !price.value) add("Precio " + lastPrice, () => {
          price.value = String(last.price).replace(".", ",");
          const select = fieldset.querySelector('[name="priceUnit"]');
          if (last.priceUnit) select.value = last.priceUnit;
        });
        if (last.supplier && !supplier.value) add("Puesto " + last.supplier, () => { supplier.value = last.supplier; });
      }
      if (hint.childElementCount) fieldset.querySelector("legend").after(hint);
    });
    note.hidden = !suggested;
  }
  form.elements.client.addEventListener("change", apply);
  apply();
}

function assistantDraft(rows, selectedClient, date, sourceMessage) {
  const dialog = operations.dialog("Revisar pedido de Aguacatín");
  const form = document.createElement("form");
  form.innerHTML = '<label>Cliente <select name="client" required><option value="">Seleccionar</option>' + options(selectedClient)
    + '</select></label><label>Fecha <input name="date" type="date" value="' + html(date) + '" required></label>'
    + rows.map((row,index) => '<fieldset><legend>Artículo ' + (index+1) + '</legend><label>Producto <input name="product" maxlength="120" required value="'
      + html(row.product) + '"></label><label>Variedad (opcional) <input name="variety" maxlength="120" value="' + html(row.variety)
      + '"></label><label>Cantidad <input name="quantity" required inputmode="decimal" value="' + html(row.quantity)
      + '"></label><label>Unidad <select name="unit" required>'
      + sgUnitOptions(row.unit) + '</select></label><label>Precio <input name="price" inputmode="decimal" value="' + html(row.price ?? "")
      + '"></label><label>Unidad del precio <select name="priceUnit">' + [["kg","€/kg"],["caja","€/caja"],["pale","€/palet"]].map(([unit,label]) => '<option value="' + unit + '"'
        + (row.priceUnit === unit ? " selected" : "") + ">" + label + "</option>").join("")
      + '</select></label><label>Puesto <input name="supplier" maxlength="160" value="' + html(row.supplier || "") + '"></label>'
      + (row.doubt ? "<p>" + html(row.doubt) + "</p>" : "") + "</fieldset>").join("")
    + '<button type="submit">Confirmar y guardar</button><p role="status"></p>';
  dialog.querySelector("[data-content]").append(form);
  const context = currentScope();
  let requestId = crypto.randomUUID();
  installDraftHints(form, rows);
  form.oninput = event => {
    requestId = crypto.randomUUID();
    event.target.classList?.remove("sg-suggested");
    if (event.target.name === "product") event.target.dataset.userSet = "1";
    const unit = event.target.closest("fieldset")?.querySelector('[name="unit"]');
    if (event.target.name === "unit") event.target.dataset.manual = "1";
    if (event.target.name === "quantity" && unit) sgUnitAuto(event.target,unit);
  };
  orderDraft = {dialog, form};
  dialog.onclose = () => { orderDraft = null; dialog.remove(); };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (context !== currentScope()) return dialog.close();
    const clientId = form.elements.client.value;
    const date = window.sgConfirmDeliveryDate(form.elements.date.value);
    if(!date)return;
    if(form.elements.date.value!==date){form.elements.date.value=date;requestId=crypto.randomUUID();}
    const lines = [...form.querySelectorAll("fieldset")].map(row => {
      const field = name => row.querySelector('[name="' + name + '"]').value.trim();
      const quantityUnit = field("unit");
      return {
        clientId, date, product: window.sgFruitProduct(field("product")), variety: field("variety"), quantityUnit,
        boxes: quantityUnit === "pales" ? readPallets(field("quantity")) : validNumber(field("quantity")),
        price: field("price") ? (/^\d+(?:[.,]\d{1,2})?$/.test(field("price")) ? validNumber(field("price")) : NaN) : null,
        priceUnit: field("priceUnit"), supplier: field("supplier"), sourceMessage, status: "Pendiente",
      };
    });
    const output = form.querySelector("[role=status]");
    if (lines.some(row => !row.product || !Number.isFinite(row.boxes) || row.boxes <= 0 || Number.isNaN(row.price))) return output.textContent = "Revisa los artículos.";
    const duplicateLines=typeof sgDuplicateMatches==="function"?sgDuplicateMatches(lines,records.orders,records.purchases):[];
    event.submitter.disabled = true;
    try {
      const { error } = await api.rpc("sg10_staff_order", {space:workspace,request:requestId,lines});
      if (error) throw error;
      await sync(true);
      if (context !== currentScope()) return dialog.close();
      sgNavDate = date;
      sgNavClient = clientId;
      dialog.close();
      go("hoja");
      answer(lines.length === 1 ? "Pedido guardado en Supabase." : lines.length + " artículos guardados en Supabase.");
      toast("Pedido guardado.");
      if(typeof sgShowDuplicateWarning==="function")sgShowDuplicateWarning(duplicateLines);
    } catch (error) { output.textContent = error.message; }
    finally { event.submitter.disabled = false; }
  };
}

async function orderDraftLines(text) {
  const result = await invoke(api,"sg-interpretar",{workspace,texto:text});
  if (result.truncado) throw Error("Puedes confirmar hasta 30 artículos por pedido. Dicta el pedido en dos partes.");
  if (!result.lineas?.length) throw Error("No he encontrado artículos. Indica el producto y su cantidad.");
  return result.lineas.map(line => ({
    product: window.sgFruitProduct([line.producto,line.variedad,line.calibre].filter(Boolean).reduce((out,part)=>(" "+out.toLowerCase()+" ").includes(" "+part.toLowerCase()+" ")?out:[out,part].filter(Boolean).join(" "),"")), variety: "", quantity: line.cantidad ?? "",
    unit: line.unidad, price: line.precio, priceUnit: line.unidadPrecio, supplier: line.puesto, doubt: line.duda,
  }));
}
function dictateOrder(client, selectedDate) {
  const account = currentScope();
  const box = operations.dialog("Añadir pedido por voz");
  const form = document.createElement("form");
  form.innerHTML = '<p class="muted" data-for></p><label>Pedido dictado<textarea name="orderText" rows="4" required placeholder="Ej.: 20 cajas de tomate pera, 3 palets de patata agria a 0,40 el kilo"></textarea></label>'
    + '<div class="sg-hint" data-usual></div>'
    + '<div class="sg10-tools"><button type="button" data-record>Dictar</button>'
    + '<button type="submit">Revisar pedido</button></div><p data-status role="status"></p>';
  box.querySelector("[data-content]").append(form);
  const clientRow = records.clients.find(row => row.id === client);
  form.querySelector("[data-for]").textContent = clientRow ? "Pedido para " + d(clientRow).name + ". Puedes decir otro cliente al dictar." : "Di el cliente y los productos.";
  const usual = frequentProducts(clientHistory(records.orders, client, d, { today: selectedDate || today() }), 10);
  const usualBox = form.querySelector("[data-usual]");
  if (usual.length) {
    usualBox.append(Object.assign(document.createElement("span"), { textContent: "Suele pedir:" }));
    for (const entry of usual) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.textContent = entry.product;
      chip.onclick = () => {
        const text = form.elements.orderText.value.trim();
        form.elements.orderText.value = (text ? text.replace(/[,.]?$/, ", ") : "") + entry.product + " ";
        form.elements.orderText.focus();
      };
      usualBox.append(chip);
    }
  } else usualBox.hidden = true;
  const field = form.elements.orderText;
  const recordButton = form.querySelector("[data-record]");
  const submitButton = form.querySelector('[type="submit"]');
  const status = form.querySelector("[data-status]");
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let mic, listening = false, interpreting = false;
  recordButton.onclick = () => {
    if (listening) { mic.stop(); return; }
    if (!Recognition || interpreting) return;
    mic = new Recognition();
    mic.lang = "es-ES";
    mic.continuous = true;
    mic.interimResults = true;
    let heard = "";
    listening = true;
    recordButton.textContent = "Terminar dictado";
    submitButton.disabled = true;
    status.textContent = "Escuchando…";
    mic.onresult = event => {
      // Rebuild from the whole session each time: avoids repeated words on Android.
      const all = Array.from(event.results);
      heard = all.filter(result => result.isFinal).map(result => result[0]?.transcript || "").join(" ").replace(/\s+/g," ").trim();
      const live = all.filter(result => !result.isFinal).map(result => result[0]?.transcript || "").join(" ").trim();
      status.textContent = "Escuchando… " + [heard, live].filter(Boolean).join(" ");
    };
    mic.onerror = event => {
      status.textContent = event.error === "not-allowed" || event.error === "service-not-allowed"
        ? "Permite el micrófono para dictar el pedido." : "No se ha podido transcribir. Vuelve a dictar o escribe el pedido.";
    };
    const stopped = () => {
      listening = false;
      recordButton.textContent = "Dictar";
      submitButton.disabled = false;
      if (!heard.trim() || !box.open) {
        if (box.open && status.textContent.startsWith("Escuchando…")) status.textContent = "No se ha oído el pedido. Vuelve a dictar.";
        return;
      }
      field.value = [field.value.trim(),heard.trim()].filter(Boolean).join(" ");
      status.textContent = "Revisa lo dictado y pulsa «Revisar pedido».";
    };
    mic.onend = stopped;
    try { mic.start(); }
    catch {
      status.textContent = "No se pudo abrir el micrófono. Vuelve a pulsar «Dictar».";
      stopped();
    }
  };
  box.addEventListener("close",() => { if (listening) mic.abort(); },{once:true});
  form.onsubmit = async event => {
    event.preventDefault();
    const text = field.value.trim();
    if (!text || listening || interpreting || account !== currentScope()) return;
    interpreting = true;
    recordButton.disabled = submitButton.disabled = true;
    status.textContent = "Preparando el borrador…";
    try {
      const rows = await orderDraftLines(text);
      if (!box.open || account !== currentScope()) return;
      const namedClient = matchCompany(text,records.clients.map(row => ({id:row.id,name:d(row).name})));
      const date = window.sg10WorkDate?.(text,selectedDate) || selectedDate;
      box.close();
      assistantDraft(rows,namedClient || client,date,text);
    } catch (error) {
      status.textContent = error.message || "No se pudo interpretar el pedido.";
    } finally {
      interpreting = false;
      recordButton.disabled = submitButton.disabled = false;
    }
  };
  if (Recognition) recordButton.click();
  else {
    recordButton.disabled = true;
    status.textContent = "Este navegador no admite dictado. Puedes escribir el pedido aquí.";
    field.focus();
  }
}

let assignmentCommandBusy = false;
const legacySend = window.aguSend;
window.aguSend = async function () {
  const input = $("aguFloatInput");
  const text = input?.value.trim();
  if (!text || !workspace || !user) return legacySend?.();
  const query = normalized(text);
  if (busy || assignmentCommandBusy) return;
  const marketQuestion=sgMarketQuestion(text,today());
  if(marketQuestion){
    const account=currentScope();busy=true;input.value="";
    $("aguBubble").textContent="Consultando cotizaciones publicadas…";
    try{const response=await sgMarketReadQuestion(marketQuestion);if(account===currentScope())answer(response);}
    catch(error){if(account===currentScope())answer("No se pudieron consultar las cotizaciones: "+error.message);}
    finally{busy=false;}
    return;
  }
  const historical=parseLoadQuestion(text,today());
  if(historical){
    const account=currentScope();busy=true;input.value="";
    $("aguBubble").textContent="Consultando cargas confirmadas…";
    try{
      const response=await historicalLoad({api,workspace,today:today(),query:historical,clients:records.clients});
      if(account===currentScope()) {answer(response);history=[...history,{role:"user",content:text},{role:"assistant",content:response}].slice(-6);}
    }catch(error){if(account===currentScope())answer("No se pudieron consultar las cargas: "+error.message);}
    finally{busy=false;}
    return;
  }
  assignmentCommandBusy = true;
  try {
    if (await window.sg10WorkVoice?.(text, answer)) {
      input.value = "";
      return;
    }
  } finally { assignmentCommandBusy = false; }
  if (/^(modifica|cambia|confirma|anula|elimina|carga)\b/.test(query)) return legacySend?.();
  busy = true;
  input.value = "";
  const account = currentScope();
  const mode = isOrderRequest(text) ? "pedido" : "consulta";
  const date = (mode==="consulta"?spokenDate(text,today()):null) || window.sg10WorkDate?.(text,mode === "pedido" ? sgClientDate() : today()) || today();
  $("aguBubble").textContent = mode === "pedido" ? "Preparando el borrador…" : "Consultando los datos…";
  try {
    const result = mode === "pedido"
      ? await orderDraftLines(text)
      : await invoke(api,"sg10-aguacatin",{
        workspace,mode,text,date,history,deep:/\b(analiza|compara|incoherencia|discrepancia|explica|a fondo|detallado|resumen complejo)\b/.test(query),
      });
    if (account !== currentScope() || $("aguControls").hidden) return;
    if (mode === "pedido") {
      const company = matchCompany(text,records.clients.map(row => ({id:row.id,name:d(row).name})));
      const rows = result;
      assistantDraft(rows,company,date,text);
      answer("He preparado " + rows.length + (rows.length === 1 ? " artículo." : " artículos.") + " Revisa el borrador y confirma para guardarlo.");
    } else {
      answer(result.respuesta);
      history = [...history,{role:"user",content:text},{role:"assistant",content:result.respuesta}].slice(-6);
    }
  } catch (error) { if (account === currentScope()) answer(error.message); }
  finally { busy = false; }
};

window.sg10AssistantBusy = () => busy || assignmentCommandBusy;
window.sg10FormPurchase = (data) => {
  if ($("sg10Tara") && $("sg10Vat") && page === "compras") {
    for (const [id,key,max] of [["sg10Tara","tara",10000],["sg10Vat","vatRate",100]]) {
      const raw = val(id);
      const value = raw ? validNumber(raw) : null;
      if (value !== null && (!Number.isFinite(value) || value > max)) throw Error("Revisa los valores de tara e IVA.");
      data[key] = value;
    }
    delete data.ivaRate;
  }
  const raw = val("sg10PurchasePallets");
  if (data.quantityUnit === "pales" && $("sg10PurchasePallets") && !$("sg10PurchasePallets").closest("label").hidden) {
    const amount = readPallets(raw);
    if (!Number.isFinite(amount)) throw Error("Introduce palets completos o medios, por ejemplo 1, ½ o 2½.");
    data.sgBoughtPallets = amount;
  }
  return data;
};
window.sg10ValidatePurchase = (data) => {
  if (data.status !== "Cargado") return;
  if (!(kilos(data) > 0)) throw Error("Para confirmar la carga faltan los kilos netos o el peso fijo por caja.");
};

window.sg10ReloadWeb = async function (button) {
  const status = $("sg10ReleaseStatus");
  if (button?.disabled) return;
  if (button) button.disabled = true;
  if (status) status.textContent = "Buscando la última versión web…";
  const timeout = (promise,ms) => Promise.race([promise,new Promise((_,reject)=>setTimeout(()=>reject(Error("Tiempo de espera agotado")),ms))]);
  try {
    let latest = version;
    try { latest = (await timeout(readRelease(),3500)).version; } catch {}
    try {
      const registration = await timeout(navigator.serviceWorker?.getRegistration(),1200);
      if (registration) {
        await timeout(registration.update(),2500);
        registration.waiting?.postMessage({type:"SG_SKIP_WAITING"});
      }
    } catch {}
    const target = new URL("./Index.html",location.href);
    if(sgCarMode)target.searchParams.set("modo","coche");
    target.searchParams.set("v",latest);
    target.searchParams.set("refresh",String(Date.now()));
    if (status) status.textContent = "Recargando versión web " + latest + "…";
    location.replace(target.href);
    setTimeout(()=>{if(button)button.disabled=false;if(status?.isConnected)status.textContent="Si no se ha recargado, pulsa de nuevo o cierra y abre la aplicación.";},8000);
  } catch(error) {
    if(status)status.textContent="No se pudo recargar: "+error.message;
    if(button)button.disabled=false;
  }
};
// Compact editor migration, also supports a cached older HTML shell.
function compactDailyEditor() {
  const box = $("dailyDialog");
  const q = $("dailyQty"), unit = $("dailyUnit"), product = $("dailyProduct"), customer = $("dailyEditClient");
  if (!box || box.hidden || !q || !unit || !product || !customer || q.dataset.compact33) return;
  // Modern entry already has its own layout and unit controls. Do not migrate its grid.
  if (q.closest(".sg-entry-table")) {
    q.dataset.compact33 = "1";
    if (unit.options[0]?.value === "") unit.options[0].textContent = "Auto";
    return;
  }
  const grid = q.closest(".sg-order-line")?.parentElement;
  const row = q.closest(".sg-order-fields");
  if (!grid || !row) return;
  q.dataset.compact33 = "1";
  const line = row.parentElement;
  line.querySelector(".sg-order-head")?.remove();
  row.style.setProperty("grid-template-columns","minmax(0,1fr) minmax(0,1fr)","important");
  product.style.gridColumn = "1/-1";
  q.placeholder = "Cantidad"; q.setAttribute("aria-label","Cantidad"); q.enterKeyHint = "next";
  product.placeholder = "Producto, variedad y calibre"; product.enterKeyHint = "next";
  if (unit.options[0]?.value === "") unit.options[0].textContent = "Auto";
  if (!customer.value && $("dailyClient")?.value) customer.value = $("dailyClient").value;
  let details = grid.querySelector("details");
  if (!details) {
    details = document.createElement("details");
    details.style.gridColumn = "1/-1";
    const summary = document.createElement("summary"); summary.textContent = "+ Más opciones";
    const inner = document.createElement("div"); inner.className = "grid";
    details.append(summary,inner);
    for (const id of ["dailyEditClient","dailyEditDate","dailyEditPrice","dailyEditPriceUnit","dailyEditSupplier"]) {
      const field = $(id); const label = field?.closest("label");
      if (label) inner.append(label);
    }
    const notes = $("dailyNotes");
    if (notes) { const previous = notes.closest("details"); const label = document.createElement("label"); label.textContent = "Observaciones"; label.style.gridColumn = "1/-1"; label.append(notes); inner.append(label); previous?.remove(); }
    const half = [...line.querySelectorAll("button")].find(b => b.textContent.includes("palet"));
    if (half) inner.append(half);
    grid.append(details);
  }
  grid.prepend(line);
  grid.classList.add("sg-order-main");
  grid.style.setProperty("grid-template-columns","minmax(0,1fr)","important");
  const customerLabel = customer.closest("label");
  const supplier = $("dailyEditSupplier");
  const supplierLabel = supplier?.closest("label");
  const price = $("dailyEditPrice"), priceUnit = $("dailyEditPriceUnit");
  if(price&&priceUnit&&!price.closest(".sg-order-price-row")){
    const priceRow=document.createElement("div");priceRow.className="sg-order-price-row";
    priceRow.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;grid-column:1/-1";
    const priceLabel=price.closest("label"),unitLabel=priceUnit.closest("label");
    if(priceLabel&&unitLabel){priceRow.append(priceLabel,unitLabel);grid.insertBefore(priceRow,details);}
  }
  if (customerLabel) { customerLabel.classList.add("sg-order-client"); details.querySelector(".grid")?.prepend(customerLabel); if(customer.value){customerLabel.hidden=true;customerLabel.style.setProperty("display","none","important");} }
  if (supplierLabel) { supplierLabel.classList.add("sg-order-supplier"); supplierLabel.style.setProperty("grid-column","1/-1","important"); supplierLabel.style.setProperty("width","100%","important"); supplier.style.setProperty("width","100%","important"); supplier.placeholder="Puesto (opcional)"; supplier.enterKeyHint="done"; grid.insertBefore(supplierLabel,details); }
  details.classList.add("sg-order-extras");
  details.querySelector("summary").textContent = "Más opciones";
  details.open = false;
  $("dailySave").textContent = !$("dailyDelete") && page==="hoja" ? "Guardar y seguir" : "Guardar";
  sgUnitAuto(q,unit);
}
new MutationObserver(compactDailyEditor).observe(document.body,{childList:true,subtree:true});
compactDailyEditor();
