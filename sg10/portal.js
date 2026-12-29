import { openDeviceDialog, installDeviceReceiver } from "./device-transfer.js?v=10.0.0-rc.181";
import { installAguacatin } from "./portal-aguacatin.js?v=foco";
import { installCarousel } from "./portal-carousel.js";
import { customerInviteMessage, openInvitation, directInviteToken, redeemDirectInvite, publicConfig, esc, madridDate, deliveryDate, longDate, validNumber, isOrderRequest, orderUnits, orderUnitLabel, invoke, attachInbox, detachPush, version } from "./common.js?v=10.0.0-rc.181";

const element = (id) => document.getElementById(id);
const status = (message) => { element("status").textContent = message; };
const orderStatus = (message) => { element("order-status").textContent = message; };
const sections = [...document.querySelectorAll("[data-portal-section]")];
function showSection(moveFocus = false) {
  const section = sections.find(item => "#"+item.id === location.hash && (item.id!=="empresa-equipo" || element("team-tile").dataset.allowed==="yes"));
  for (const item of sections) item.hidden = item !== section;
  element("portal-home").hidden = Boolean(section);
  element("portal-back").hidden = !section;
  if (!moveFocus || element("portal").hidden) return;
  const heading = section ? section.querySelector("h2") : element("company-name");
  heading.tabIndex = -1;
  heading.focus({preventScroll:true});
  window.scrollTo(0,0);
}
window.addEventListener("hashchange",() => {showSection(true);if(location.hash==="#compras-hoy")void refreshToday();});
showSection();
function goToSection(id) {
  const hash = "#" + id;
  if (location.hash === hash) showSection(true);
  else { location.hash = hash; showSection(); }
}
const refreshCarousel = installCarousel(element("gallery-list"),element("gallery-track"),element("gallery-items"),element("gallery-motion"));
const params = new URLSearchParams(location.search);
const previewMode = params.has("vista") || params.has("empresa");
if (previewMode) {
  element("contact-tile").hidden = true;
  element("contact-form").remove();
  if (location.hash === "#contacto") goToSection("inicio");
}
const previewMembership = previewMode ? {client_id:params.get("vista"),workspace_id:params.get("empresa")} : null;
const directToken = previewMode ? null : directInviteToken();
let invitation = previewMode || directToken ? null : openInvitation("portal");
let config = publicConfig;
if (previewMode) {
  try { config = { ...publicConfig, ...JSON.parse(localStorage.getItem("sg_config_v7")) }; } catch {}
  element("login").hidden = true;
  element("admin-preview").hidden = false;
}
const api = window.supabase?.createClient(config.url, config.key, {
  auth: { ...(previewMode ? {} : {storageKey:"sg10-customer-session"}), persistSession:true,
    detectSessionInUrl:!previewMode, autoRefreshToken:true },
});
if (invitation?.token) status("Invitación de cliente. Introduce el correo al que va dirigida.");
let user, membership, memberships = [], inbox, request, gallery = [], galleryVersion = 0, refreshVersion = 0;
let gallerySignature = "";
let lineCounter = 0;
let assistantContext = {history:[], busy:false};
const selected = () => membership ? { workspace: membership.workspace_id, company: membership.client_id } : null;
const priorDate = (days) => {
  const date = new Date(madridDate() + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0,10);
};

let orderDateChosen = false;
function suggestOrderDate() {
  const field = element("order-date"), today = madridDate();
  field.min = today;
  field.max = priorDate(30);
  if (orderDateChosen && field.value >= today) return;
  const next = deliveryDate();
  if (field.value !== next) { field.value = next; request = null; }
}

function addLine(draft = {}) {
  const fieldset = document.createElement("fieldset");
  fieldset.innerHTML = '<legend>Artículo ' + ++lineCounter + '</legend><div class="line-grid">'
    + '<label>Producto <input name="product" required maxlength="120" value="' + esc(draft.product) + '"></label>'
    + '<label>Variedad (opcional) <input name="variety" maxlength="120" value="' + esc(draft.variety) + '"></label>'
    + '<label>Cantidad <input name="quantity" inputmode="decimal" required value="' + esc(draft.quantity) + '"></label>'
    + '<label>Unidad <select name="unit" required><option value="">Seleccionar</option><option value="cajas">Cajas</option><option value="pales">Palets</option><option value="sacos">Sacos</option></select></label>'
    + '<label class="line-note">Observaciones <textarea name="notes" rows="2" maxlength="750">' + esc(draft.notes) + '</textarea></label></div>'
    + '<button type="button">Quitar artículo</button>';
  fieldset.querySelector("select").value = draft.unit ?? "";
  fieldset.querySelector("button").onclick = () => { fieldset.remove(); request = null; };
  element("lines").append(fieldset);
  request = null;
}

if (!previewMode) {
  suggestOrderDate();
  document.addEventListener("visibilitychange",() => { if (!document.hidden) suggestOrderDate(); });
  element("add-line").onclick = () => addLine();
  element("order-form").oninput = () => { request = null; };
  element("order-date").oninput = () => { orderDateChosen = true; request = null; };
  addLine();
}
element("from-date").value = priorDate(-14);
element("to-date").value = madridDate();
element("version").textContent = version;

let todayRevision=0;
async function refreshToday(){
  if(!membership)return;
  const revision=++todayRevision, scope=selected(), day=madridDate(), output=element("today-purchases");
  element("today-date").textContent=day.split("-").reverse().join("/");
  try{
    const {data,error}=await api.rpc(previewMembership?"sg10_admin_portal_snapshot":"sg10_portal_snapshot",{space:scope.workspace,company:scope.company,from_date:day,to_date:day});
    if(revision!==todayRevision||selected()?.company!==scope.company||selected()?.workspace!==scope.workspace)return;
    if(error||!data)throw error||Error("No se pudo consultar la lista.");
    const purchases=data.purchases||[], orders=data.orders||[], linked=new Set(purchases.map(p=>p.order_id).filter(Boolean));
    const active=o=>!["Cancelado","Anulado"].includes(o.status);
    const sourced=orders.filter(o=>active(o)&&o.sourced&&!linked.has(o.id));
    const pending=orders.filter(o=>active(o)&&!o.sourced&&!linked.has(o.id));
    const skipped=orders.filter(o=>o.no_load);
    const line=(row,label,showPurchase=false)=>{
      let details="";
      if(showPurchase){
        const raw=row.price_cents!=null&&String(row.price_cents).trim()!==""?Number(row.price_cents)/100:row.price!=null&&String(row.price).trim()!==""?Number(String(row.price).replace(",",".")):NaN;
        const unit=({kg:"kg",caja:"caja",pale:"palet",palet:"palet"})[row.price_unit]||"";
        const amount=Number.isFinite(raw)?euro.format(raw)+(unit?"/"+unit:""):"Pendiente";
        details='<small style="display:block"><b>Precio:</b> '+esc(amount)+' · <b>Puesto:</b> '+esc(String(row.supplier??"").trim()||"Pendiente")+'</small>';
      }
      return '<div class="row"><b>'+esc(row.quantity??row.boxes)+' '+esc(orderUnitLabel(row.unit,row.quantity??row.boxes))+' '+esc([row.product,row.variety].filter(Boolean).join(" "))+'</b>'+details+'<small>'+esc(label)+'</small></div>';
    };
    const sorted=rows=>[...rows].sort((a,b)=>Number(b.unit==="pales")-Number(a.unit==="pales")||String(a.product).localeCompare(String(b.product),"es"));
    output.innerHTML='<h3>Compras anotadas ('+(purchases.length+sourced.length)+')</h3>'+
      (sorted([...purchases,...sourced]).map(row=>line(row,["Cargado","Entregado"].includes(row.status)?row.status:"Compra anotada",true)).join("")||"<p>Aún no hay compras anotadas hoy.</p>")+
      (pending.length?'<h3>Pendientes ('+pending.length+')</h3>'+sorted(pending).map(row=>line(row,"Pendiente de compra")).join(""):"")+
      (skipped.length?'<h3>No se carga</h3>'+sorted(skipped).map(row=>'<div class="row" style="color:#9e2525"><s>'+esc(row.quantity)+' '+esc(orderUnitLabel(row.unit,row.quantity))+' '+esc([row.product,row.variety].filter(Boolean).join(" "))+'</s><small><b>NO SE CARGA</b>'+ (row.no_load_reason?' · '+esc(row.no_load_reason):'')+'</small></div>').join(""):"");
  }catch(error){if(revision===todayRevision)output.textContent="No se pudo actualizar la lista. Pulsa Actualizar.";}
}
element("refresh-today").onclick=()=>refreshToday();
setInterval(()=>{if(!document.hidden&&location.hash==="#compras-hoy")void refreshToday();},12000);
async function refresh() {
  if (!membership) return;
  const number = ++refreshVersion;
  const from_date = element("from-date").value;
  const to_date = element("to-date").value;
  const { workspace:space, company } = selected();
  const period = { space, company, from_date, to_date };
  const { data, error } = await api.rpc(previewMembership ? "sg10_admin_portal_snapshot" : "sg10_portal_snapshot",period);
  if (number !== refreshVersion) return;
  if (error || !data) throw error ?? Error("Esta empresa no está disponible.");
  element("company-name").textContent = data.company;
  if(location.hash==="#compras-hoy")void refreshToday();
  element("history-list").innerHTML = '<h3>Pedidos</h3>'
    + (data.orders.map(row => record(row, row.quantity, orderUnitLabel(row.unit,row.quantity))).join("") || "<p>Sin pedidos en este periodo.</p>")
    + '<h3>Compras y cargas</h3>'
    + (data.purchases.map(row => record(row,row.quantity ?? row.boxes,orderUnitLabel(row.unit,row.quantity ?? row.boxes))).join("") || "<p>Sin compras en este periodo.</p>");
  element("invoice-list").innerHTML = data.invoices.map(row =>
    '<div class="row"><b>' + esc(row.number) + '</b> · ' + esc(row.supplier) + ' <small>' + esc(row.date)
    + ' · ' + esc(row.total == null ? "Importe pendiente" : row.total + " €") + '</small></div>').join("") || "<p>Sin facturas autorizadas en este periodo.</p>";
  void loadCommissions(period,number);
  void loadInvoiceFiles(period,number,data.invoices);
}
// Invoices shared from the app's folder, each with its PDF to download.
async function loadInvoiceFiles(period,revision,authorized) {
  const list = element("invoice-list");
  try {
    const {data,error} = await api.rpc("sg10_portal_invoice_files",{space:period.space,company:period.company,from_day:period.from_date,to_day:period.to_date});
    if (revision !== refreshVersion || error || !data?.length) return;
    list.innerHTML = data.map(row => '<div class="row"><b>' + esc(row.kind === "abono" ? "Abono " : "Factura ") + esc(row.number || "") + '</b> · ' + esc(row.supplier || "")
      + ' <small>' + esc(shortDate(row.date || "")) + (row.total == null ? "" : ' · ' + esc(euro.format(row.total))) + '</small>'
      + (row.file ? ' <button type="button" class="secondary" data-invoice-file="' + esc(row.id) + '">Descargar PDF</button>' : "") + '</div>').join("")
      + (authorized.length ? '<h3>Otras facturas autorizadas</h3>' + authorized.map(row => '<div class="row"><b>' + esc(row.number) + '</b> · ' + esc(row.supplier) + ' <small>' + esc(row.date) + '</small></div>').join("") : "");
    for (const button of list.querySelectorAll("[data-invoice-file]")) button.onclick = async () => {
      const tab = window.open("", "_blank");
      button.disabled = true;
      try {
        const {data:link,error:fail} = await api.functions.invoke("sg10-factura-cliente",{body:{space:period.space,company:period.company,invoice:button.dataset.invoiceFile}});
        if (fail || !link?.url) throw fail ?? Error();
        if (tab) tab.location.href = link.url; else location.href = link.url;
      } catch { tab?.close(); status("No se ha podido abrir la factura."); }
      finally { button.disabled = false; }
    };
  } catch {}
}
const euro = new Intl.NumberFormat("es-ES",{style:"currency",currency:"EUR"});
const kg = new Intl.NumberFormat("es-ES",{maximumFractionDigits:3});
const shortDate = (date) => date.split("-").reverse().join("/");
async function loadCommissions(period,revision) {
  const section = element("commission-list");
  try {
    const {data,error} = await api.rpc("sg10_portal_commissions",period);
    if (revision !== refreshVersion) return;
    if (error) throw error;
    section.innerHTML = data.map(row => {
      const dates = shortDate(row.date_from) + (row.date_to === row.date_from ? "" : " – " + shortDate(row.date_to));
      return '<div class="portal-commission"><div><b>' + esc(dates) + '</b><small>'
        + (row.weight == null ? 'Informe enviado' : esc(kg.format(row.weight)) + ' kg cargados')
        + '</small></div>' + (row.total == null ? '' : '<strong>' + esc(euro.format(row.total)) + '</strong>') + '</div>';
    }).join("") || "<p>No hay comisiones publicadas en el periodo seleccionado en Historial.</p>";
  } catch {
    if (revision === refreshVersion) section.textContent = "No se pudieron cargar las comisiones.";
  }
}
function record(row, quantity, unit) {
  if(row.no_load)return '<div class="row" style="color:#9e2525"><s>'+esc(row.product)+' '+esc(row.variety)+' · '+esc(quantity)+' '+esc(unit)+'</s><small>NO SE CARGA'+(row.no_load_reason?' · '+esc(row.no_load_reason):'')+'</small></div>';
  return '<div class="row ' + (row.status === "Pendiente" ? "sg10-pending" : /Comprado|Cargado|Preparado/.test(row.status) ? "sg10-done" : "")
    + '" data-record="' + esc(row.id) + '"><b>' + esc(row.product) + '</b> ' + esc(row.variety)
    + '<small>' + esc(row.date) + ' · ' + esc(quantity) + ' ' + esc(unit) + ' · ' + esc(row.status) + '</small></div>';
}
element("filter").onsubmit = (event) => { event.preventDefault(); refresh().catch(error => status(error.message)); };

async function loadGallery() {
  if (!membership) return;
  const revision = ++galleryVersion;
  const { workspace, company } = selected();
  const { data,error } = await api.from("sg10_gallery").select("id,client_id,product,description,image_path,price,unit")
    .eq("workspace_id",workspace).or("client_id.is.null,client_id.eq." + '"' + company.replace(/["\\]/g,"\\$&") + '"')
    .order("updated_at",{ascending:false}).limit(40);
  if (revision !== galleryVersion) return;
  if (error) throw error;
  const paths = [...new Set(data.map(row => row.image_path))];
  const signed = paths.length ? await api.storage.from("sg10-productos").createSignedUrls(paths,180) : {data:[]};
  if (revision !== galleryVersion) return;
  if (signed.error) throw signed.error;
  const urls = new Map(signed.data.map(item => [item.path,item.signedUrl]));
  gallery = data.flatMap(row => urls.get(row.image_path) ? [{...row,url:urls.get(row.image_path)}] : []);
  element("gallery-message").textContent = gallery.length ? "" : data.length ? "No se pudieron cargar las fotografías." : "Aún no hay fotografías publicadas.";
  element("gallery-list").hidden = !gallery.length;
  const signature = JSON.stringify(gallery.map(({url,...row}) => row));
  if (signature === gallerySignature) {
    const galleryUrls = new Map(gallery.map(row => [row.id,row.url]));
    for (const item of element("gallery-track").querySelectorAll("[data-photo] img")) {
      const url = galleryUrls.get(item.closest("[data-photo]").dataset.photo);
      if (url) item.src = url;
    }
    return;
  }
  gallerySignature = signature;
  element("gallery-items").innerHTML = gallery.map(row => {
    const name = row.product?.trim();
    return '<article><button type="button" data-photo="' + esc(row.id) + '" aria-label="' + esc(name || "Ver fotografía")
      + '"><img alt="" decoding="async" src="' + esc(row.url) + '">'
      + (name ? '<strong>' + esc(name) + '</strong>' : '')
      + (row.price == null ? '' : '<small>' + esc(euro.format(row.price) + "/" + row.unit) + '</small>') + '</button></article>';
  }).join("");
  refreshCarousel();
}
element("gallery-list").onclick = ({target}) => {
  const row = gallery.find(row => row.id === target.closest("button")?.dataset.photo);
  if (!row) return;
  const name = row.product?.trim();
  const dialog = element("photo");
  dialog.setAttribute("aria-label",name || "Fotografía");
  element("photo-content").innerHTML = (row.url ? '<img src="' + esc(row.url) + '" alt="' + esc(name || "Fotografía") + '">' : '')
    + (name ? '<h2>' + esc(name) + '</h2>' : '')
    + (row.description ? '<p>' + esc(row.description) + '</p>' : '')
    + (row.price == null ? '' : '<p>' + esc(row.price + " €/" + row.unit) + '</p>')
    + (!previewMode && name ? '<button type="button">Pedir este producto</button>' : '');
  const orderButton = element("photo-content").querySelector("button");
  if (orderButton) orderButton.onclick = () => {
    const blank = [...element("lines").querySelectorAll("fieldset")].find(row => !row.querySelector('[name="product"]').value);
    if (blank) blank.querySelector('[name="product"]').value = row.product;
    else addLine({product:row.product});
    request = null;
    element("photo").close();
    goToSection("pedidos");
  };
  element("photo").showModal();
};
let preparingOrder = false;
let orderPhoto=null, orderPhotoURL="";
async function prepareOrderPhoto(file){
  let source,temporaryUrl;
  try{
    if(typeof createImageBitmap==='function')source=await createImageBitmap(file).catch(()=>null);
    if(!source){
      temporaryUrl=URL.createObjectURL(file);
      source=new Image();
      await new Promise((resolve,reject)=>{source.onload=resolve;source.onerror=()=>reject(Error('Este navegador no puede leer '+file.name+'. Adjunta una foto JPEG, PNG o una captura.'));source.src=temporaryUrl;});
    }
    const scale=Math.min(1,3600/Math.max(source.width,source.height)),canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));
    const context=canvas.getContext('2d');
    context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(source,0,0,canvas.width,canvas.height);
    let encoded=canvas.toDataURL('image/jpeg',.9);
    for(const quality of [.82,.74,.66,.58]){if(encoded.length<=1_300_000)break;encoded=canvas.toDataURL('image/jpeg',quality);}
    while(encoded.length>1_300_000&&Math.max(canvas.width,canvas.height)>1000){const smaller=document.createElement('canvas');smaller.width=Math.max(1,Math.round(canvas.width*.8));smaller.height=Math.max(1,Math.round(canvas.height*.8));smaller.getContext('2d').drawImage(canvas,0,0,smaller.width,smaller.height);canvas.width=smaller.width;canvas.height=smaller.height;canvas.getContext('2d').drawImage(smaller,0,0);encoded=canvas.toDataURL('image/jpeg',.78);}
    if(encoded.length>1_300_000||!encoded.startsWith('data:image/jpeg;base64,'))throw Error('No se pudo preparar '+file.name+'. Prueba con una captura o una foto JPEG.');
    return encoded;
  }finally{source?.close?.();if(temporaryUrl)URL.revokeObjectURL(temporaryUrl)}
}
function setOrderPhoto(file){
  if(orderPhotoURL)URL.revokeObjectURL(orderPhotoURL);
  orderPhoto=null;orderPhotoURL="";
  const preview=element("order-photo-preview");
  if(!preview)return;
  preview.replaceChildren();element("clear-order-photo").hidden=true;
  if(!file)return;
  if(!file.type.startsWith("image/")||file.size>25*1024*1024){orderStatus("Selecciona una imagen de hasta 25 MB.");return;}
  orderPhoto=file;orderPhotoURL=URL.createObjectURL(file);
  const img=document.createElement("img");img.src=orderPhotoURL;img.alt="Foto del pedido";img.style.cssText="max-height:160px;max-width:100%;object-fit:contain;border-radius:8px";
  preview.append(img);element("clear-order-photo").hidden=false;
  orderStatus("Foto preparada. Pulsa Interpretar pedido.");
}
function setPhotoControls(busy){
  for(const id of ["paste-order-photo","select-order-photo","order-photo-file","clear-order-photo","dictate"])if(element(id))element(id).disabled=busy;
  if(element("source"))element("source").readOnly=busy;
  const submit=element("order-form")?.querySelector('button[type="submit"],button:not([type])');
  if(submit)submit.disabled=busy;
}
if(!previewMode){
  const picker=element("order-photo-file");
  element("select-order-photo").onclick=()=>picker.click();
  picker.onchange=()=>{const file=picker.files?.[0];if(file)setOrderPhoto(file);picker.value="";};
  element("clear-order-photo").onclick=()=>{setOrderPhoto(null);orderStatus("");};
  element("pedidos").addEventListener("paste",e=>{
    if(preparingOrder)return;
    const file=[...(e.clipboardData?.files||[])].find(f=>f.type.startsWith("image/"))||[...(e.clipboardData?.items||[])].find(item=>item.kind==="file"&&item.type.startsWith("image/"))?.getAsFile();
    if(file){e.preventDefault();setOrderPhoto(file);}
  });
  element("paste-order-photo").onclick=async()=>{
    if(preparingOrder)return;
    try{
      if(!navigator.clipboard?.read)throw Error();
      const items=await navigator.clipboard.read();
      for(const item of items){const type=item.types.find(t=>t.startsWith("image/"));if(type){const blob=await item.getType(type);if(!preparingOrder)setOrderPhoto(new File([blob],"pedido."+type.split("/")[1],{type}));return;}}
      orderStatus("No hay una foto copiada. Copia una imagen o pulsa Seleccionar foto.");
    }catch{element("source").focus();orderStatus("Mantén pulsado el campo de texto y pulsa Pegar. Si no aparece la foto, usa Seleccionar foto.");}
  };
}
async function prepareOrder(text, file=null) {
  const scope = selected();
  const context = assistantContext;
  if (!scope || (!text&&!file)) throw Error("Escribe, dicta o adjunta una foto del pedido.");
  if (preparingOrder) throw Error("Espera a que se prepare el pedido en curso.");
  const button = element("interpret");
  preparingOrder = true;
  button.disabled = true;
  setPhotoControls(true);
  orderStatus(file?"Preparando foto…":"Interpretando el pedido…");
  try {
    const image=file?await prepareOrderPhoto(file):null;
    if(context!==assistantContext)return;
    if(file)orderStatus("Leyendo foto con Aguacatín…");
    const result = await invoke(api,"sg10-aguacatin",{...scope,mode:"pedido",text:text||"Lee el pedido de la foto.",...(image?{image}:{})});
    if (context !== assistantContext) return;
    if (!Array.isArray(result.articulos) || !result.articulos.length) throw Error(result.respuesta || "No he identificado artículos.");
    const rows = [...element("lines").querySelectorAll("fieldset")];
    const unused = rows.filter(row => [...row.querySelectorAll("input,textarea,select")].every(input => !input.value));
    if (rows.length - unused.length + result.articulos.length > 30) throw Error("Puedes confirmar hasta 30 artículos por pedido. Guarda el borrador antes de añadir más.");
    for (const row of unused) row.remove();
    const date = element("order-date");
    if (typeof result.fecha === "string" && result.fecha >= date.min && result.fecha <= date.max && /^20\d{2}-\d{2}-\d{2}$/.test(result.fecha)) {
      date.value = result.fecha;
      orderDateChosen = true;
      request = null;
    }
    result.articulos.forEach(addLine);
    if(file&&file===orderPhoto){setOrderPhoto(null);if(element("source").value.trim()===text)element("source").value="";}
    const message = result.articulos.length === 1 ? "He preparado un artículo. Revísalo y confirma para guardarlo."
      : "He preparado " + result.articulos.length + " artículos. Revísalos y confirma para guardarlos.";
    orderStatus(message);
    return message;
  } catch (error) {
    if (context === assistantContext) throw error;
  } finally {
    if (context === assistantContext) {
      preparingOrder = false;
      button.disabled = false;
      setPhotoControls(false);
    }
  }
}
if (!previewMode) element("interpret").onclick = () => {
  prepareOrder(element("source").value.trim(),orderPhoto).catch(error => orderStatus(error.message));
};
if (!previewMode) element("dictate").onclick = () => {
  const Recognizer = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Recognizer) return orderStatus("Usa el micrófono del teclado para dictar en este dispositivo.");
  const recognizer = new Recognizer();
  recognizer.lang = "es-ES";
  recognizer.onresult = ({results}) => { element("source").value += (element("source").value ? "\n" : "") + results[0][0].transcript; };
  recognizer.onerror = () => orderStatus("No se pudo iniciar el dictado. Revisa el permiso del micrófono.");
  try { recognizer.start(); } catch (error) { orderStatus(error.message); }
};
if (!previewMode) element("order-form").onsubmit = async (event) => {
  event.preventDefault();
  const scope = selected();
  const date = element("order-date");
  if (!scope || !date.reportValidity() || preparingOrder) return;
  if(orderPhoto)return orderStatus("Interpreta o retira la foto antes de confirmar.");
  const lines = [...element("lines").querySelectorAll("fieldset")].map(row => {
    const value = (name) => row.querySelector('[name="' + name + '"]').value.trim();
    return { product:value("product"), variety:value("variety"), quantity:validNumber(value("quantity")), unit:value("unit"), notes:value("notes") };
  });
  if (!lines.length || lines.length > 30 || lines.some(row => !row.product || !Number.isFinite(row.quantity) || row.quantity <= 0 || !Object.hasOwn(orderUnits,row.unit))) {
    return orderStatus("Introduce de 1 a 30 artículos con nombre, cantidad positiva y unidad.");
  }
  const duplicate = new Set(lines.map(row => JSON.stringify([row.product.toLowerCase(),row.variety.toLowerCase(),row.unit,row.quantity])));
  if (duplicate.size !== lines.length) return orderStatus("Hay líneas repetidas. Revísalas y confirma una vez corregidas.");
  if (!confirm("¿Confirmar el pedido para el " + longDate(date.value) + "?\nSi no es ese día, pulsa Cancelar y cambia la fecha de entrega.")) return orderStatus("Cambia la fecha de entrega y vuelve a confirmar.");
  const submit = event.submitter;
  submit.disabled = true;
  const key = request ??= crypto.randomUUID();
  try {
    const { error } = await api.rpc("sg10_portal_order",{space:scope.workspace,company:scope.company,request:key,day:date.value,lines});
    if (error) throw error;
    if (selected()?.company !== scope.company || selected()?.workspace !== scope.workspace) return;
    orderStatus("Pedido confirmado en SG Corredores para el " + longDate(date.value) + ".");
    orderDateChosen = false;
    suggestOrderDate();
    element("source").value = "";
    element("lines").replaceChildren();
    lineCounter = 0;
    addLine();
    refresh().catch(error => status(error.message));
  } catch (error) { orderStatus(error.message); }
  finally { submit.disabled = false; }
};
async function askAguacatin(text) {
  const scope = selected();
  const context = assistantContext;
  if (previewMode || !scope) return;
  if (context.busy) throw Error("Espera a que termine la consulta en curso.");
  context.busy = true;
  try {
    const result = await invoke(api,"sg10-aguacatin",{...scope,mode:"consulta",text,history:context.history});
    if (context !== assistantContext) return;
    context.history = [...context.history,{role:"user",content:text},{role:"assistant",content:result.respuesta}].slice(-6);
    return result.respuesta;
  } finally { context.busy = false; }
}
const resetFloatingAguacatin = installAguacatin(previewMode,async text => {
  if (!isOrderRequest(text)) return askAguacatin(text);
  const message = await prepareOrder(text);
  if (message) goToSection("pedidos");
  return message;
});
if (!previewMode) element("assistant-form").onsubmit = async (event) => {
  event.preventDefault();
  const context = assistantContext;
  const text = element("question").value.trim();
  if (!text) return;
  const button = event.currentTarget.querySelector("button");
  const answer = element("assistant-answer");
  button.disabled = true;
  answer.textContent = "Consultando…";
  try {
    const response = await askAguacatin(text);
    if (context === assistantContext) answer.textContent = response;
  } catch (error) {
    if (context === assistantContext) answer.textContent = error.message;
  } finally {
    if (context === assistantContext) button.disabled = false;
  }
};
if (previewMode) {
  element("pedidos").innerHTML = '<h2>Pedidos</h2><p>Desde aquí, el cliente puede escribir o dictar un pedido.</p><a href="#history">Consultar pedidos existentes</a>';
  element("assistant-section").innerHTML = '<h2>Consultar producto</h2><p>Desde aquí, el cliente puede preguntar a Aguacatín por sus pedidos y compras.</p>';
}
const teamAllowed=()=>!previewMode&&membership?.company_role==="admin";
const teamStatus=message=>{element("team-status").textContent=message;};
function configureTeam(){
  const allowed=teamAllowed(), tile=element("team-tile");
  tile.hidden=!allowed;tile.style.display=allowed?"":"none";tile.dataset.allowed=allowed?"yes":"no";
  element("team-list").replaceChildren();element("team-share").hidden=true;element("team-link").value="";element("team-name").value="";teamStatus("");
  if(location.hash==="#empresa-equipo"){showSection();if(allowed)void loadTeam();}
}
let teamRevision=0;
async function loadTeam(){
  if(!teamAllowed())return;
  const rev=++teamRevision, scope=selected(), same=()=>rev===teamRevision&&teamAllowed()&&selected()?.company===scope.company&&selected()?.workspace===scope.workspace;
  const {data,error}=await api.rpc("sg10_company_team",{space:scope.workspace,company:scope.company});
  if(!same())return;
  if(error){teamStatus(error.message);return;}
  const host=element("team-list");host.replaceChildren();
  const heading=document.createElement("h3");heading.textContent="Usuarios activos";host.append(heading);
  const action=(parent,label,callback)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await callback();}catch(e){teamStatus(e.message);}finally{b.disabled=false;}};parent.append(b);};
  for(const item of data.members||[]){
    const row=document.createElement("div");row.className="row";
    const name=document.createElement("b");name.textContent=item.name+(item.self?" (tú)":"");row.append(name);
    const role=document.createElement("small");role.textContent=item.role==="admin"?"Administrador":"Empleado";row.append(role);
    if(item.role==="employee"&&!item.self)action(row,"Retirar acceso",async()=>{if(!same()||!confirm("¿Retirar el acceso de "+item.name+"?"))return;const {error}=await api.rpc("sg10_company_remove",{space:scope.workspace,company:scope.company,employee:item.id});if(error)throw error;await loadTeam();});
    host.append(row);
  }
  const pending=document.createElement("h3");pending.textContent="Invitaciones pendientes";host.append(pending);
  if(!data.pending?.length){const p=document.createElement("p");p.textContent="No hay invitaciones pendientes.";host.append(p);}
  for(const item of data.pending||[]){
    const row=document.createElement("div");row.className="row";const name=document.createElement("b");name.textContent=item.name;row.append(name);
    action(row,"Cancelar invitación",async()=>{if(!same()||!confirm("¿Cancelar esta invitación?"))return;const {error}=await api.rpc("sg10_company_cancel_invite",{space:scope.workspace,company:scope.company,invite_id:item.id});if(error)throw error;element("team-share").hidden=true;await loadTeam();});host.append(row);
  }
}
element("team-invite").onsubmit=async event=>{
  event.preventDefault();if(!teamAllowed())return;
  const scope=selected(), name=element("team-name").value.trim(), button=event.submitter;button.disabled=true;
  try{
    const {data,error}=await api.rpc("sg10_company_invite",{space:scope.workspace,company:scope.company,employee:name});if(error)throw error;
    if(!teamAllowed()||selected()?.company!==scope.company||selected()?.workspace!==scope.workspace)return;
    if(!/^[a-f0-9]{64}$/.test(data||""))throw Error("No se pudo crear la invitación.");
    const message="Hola "+name+",\n"+customerInviteMessage(data,true);
    element("team-link").value=message;
    element("team-whatsapp").href="https://wa.me/?text="+encodeURIComponent(message);
    element("team-share").hidden=false;element("team-name").value="";teamStatus("Invitación preparada.");await loadTeam();
  }catch(e){teamStatus(e.message);}finally{button.disabled=false;}
};
element("team-copy").onclick=async()=>{try{await navigator.clipboard.writeText(element("team-link").value);teamStatus("Invitación copiada.");}catch{element("team-link").focus();element("team-link").select();teamStatus("Selecciona y copia el enlace.");}};
window.addEventListener("hashchange",()=>{if(location.hash==="#empresa-equipo"&&teamAllowed())void loadTeam();});
async function openCompany(index) {
  inbox?.close();
  membership = memberships[index];
  configureTeam();
  setOrderPhoto(null);setPhotoControls(false);
  todayRevision++;element("today-purchases").textContent="Cargando compras de hoy…";
  assistantContext = {history:[], busy:false};
  resetFloatingAguacatin();
  preparingOrder = false;
  element("interpret").disabled = false;
  element("question").value = "";
  element("assistant-form").querySelector("button").disabled = false;
  request = null;
  element("company-name").textContent = "Mi empresa";
  element("history-list").replaceChildren();
  element("invoice-list").replaceChildren();
  element("commission-list").replaceChildren();
  gallerySignature = "";
  element("gallery-items").replaceChildren();
  refreshCarousel();
  element("assistant-answer").replaceChildren();
  inbox = attachInbox({
    api,space:membership.workspace_id,user:user.id,button:element("open-inbox"),panel:element("inbox"),portal:true,
    onOpen:async row => {
      if (row.target === "galeria") return goToSection("inicio");
      goToSection(row.target === "comisiones" ? "comisiones" : row.target === "facturas" ? "facturas" : "history");
      const recordElement = [...document.querySelectorAll("[data-record]")].find(item => item.dataset.record === row.record_id);
      if (recordElement && !element("history").hidden) requestAnimationFrame(() => {
        recordElement.classList.add("sg10-highlight");
        recordElement.scrollIntoView({block:"center"});
      });
    },
    onChange:() => Promise.all([refresh(),loadGallery()]).catch(error => status(error.message)),
  });
  await Promise.all([refresh(),loadGallery()]);
}
async function connect() {
  if (!api) throw Error("No se pudo cargar la conexión. Comprueba Internet.");
  const result = await api.auth.getSession();
  if (result.error) throw result.error;
  user = result.data.session?.user;
  if (previewMode) {
    if (!user || user.is_anonymous) throw Error("Vuelve a SG Corredores y entra con tu correo de administrador.");
    const { client_id, workspace_id } = previewMembership;
    if (!client_id || !/^[0-9a-f-]{36}$/i.test(workspace_id ?? "")) throw Error("Vuelve a SG Corredores y elige una empresa.");
    membership = previewMembership;
    try {
      await refresh();
    } catch (error) {
      membership = null;
      if (error.code === "42501") throw Error("Esta vista está reservada a la cuenta de administrador.");
      throw error;
    }
    element("portal").hidden = false;
    document.querySelector(".portal-entry").hidden = true;
    try { await loadGallery(); } catch {
      element("gallery-message").textContent = "No se pudieron cargar las fotografías.";
    }
    return;
  }
  if (!user) {
    element("login").hidden = false;
    return;
  }
  const loadLinks = () => api.from("sg10_company_users").select("workspace_id,client_id,company_role").eq("user_id",user.id);
  let links = await loadLinks();
  if (links.error) throw links.error;
  if (invitation?.token) {
    const {error} = await api.rpc("sg10_redeem_whatsapp_invite",{p_token:invitation.token,p_customer:true});
    if (error && !links.data?.length) throw error;
    if (!error) {
      links = await loadLinks();
      if (links.error) throw links.error;
    }
    localStorage.removeItem(invitation.key);
    invitation = null;
    status(error ? "Tu acceso habitual sigue activo. No se pudo activar la nueva invitación." : "");
  }
  memberships = links.data || [];
  if (!memberships.length) {
    await api.auth.signOut({scope:"local"});
    throw Error("Esta cuenta aún no está vinculada a una empresa.");
  }
  element("login").hidden = true;
  element("client-invitation").hidden = true;
  element("session-tools").hidden = false;
  element("portal").hidden = false;
  document.querySelector(".portal-entry").hidden = true;
  element("spaces-label").hidden = memberships.length < 2;
  element("spaces").replaceChildren(...memberships.map((row,index) => new Option("Empresa " + (index + 1),index)));
  for (let index = 0; index < memberships.length; index++) {
    const row = memberships[index];
    api.rpc("sg10_portal_snapshot",{space:row.workspace_id,company:row.client_id,from_date:madridDate(),to_date:madridDate()}).then(result => {
      if (result.data?.company) element("spaces").options[index].textContent = result.data.company;
    });
  }
  await openCompany(0);
}
let contactDraft;
if (!previewMode) element("contact-form").onsubmit = async event => {
  event.preventDefault();
  const account = selected();
  const input = element("contact-message");
  const output = element("contact-status");
  const body = input.value.trim();
  if (!account || !body || body.length > 800) { output.textContent = "Escribe un mensaje de hasta 800 caracteres."; return; }
  const submit = event.submitter;
  if (submit.disabled) return;
  const signature = JSON.stringify([account.workspace,account.company,body]);
  if (contactDraft?.signature !== signature) contactDraft = { signature, id: crypto.randomUUID() };
  submit.disabled = true;
  input.readOnly = true;
  output.textContent = "Enviando…";
  try {
    const { error } = await api.rpc("sg10_submit_client_message", {
      space:account.workspace, company:account.company, request:contactDraft.id, body,
    });
    if (error) throw error;
    contactDraft = null;
    input.value = "";
    output.textContent = "Mensaje enviado a SG Corredores.";
  } catch (error) { output.textContent = error.message; }
  finally { submit.disabled = false; input.readOnly = false; }
};
element("spaces").onchange = ({target}) => openCompany(Number(target.value)).catch(error => status(error.message));
element("login-form").onsubmit = async (event) => {
  event.preventDefault();
  if (previewMode) return;
  if (!api) return status("No se pudo cargar la conexión.");
  const submit = event.submitter;
  submit.disabled = true;
  try {
    const { error } = await api.auth.signInWithOtp({email:element("email").value.trim(),options:{
      shouldCreateUser:Boolean(invitation?.token),emailRedirectTo:new URL("./portal.html",location.href).href,
    }});
    if (error) throw error;
    status("Abre el enlace recibido en el correo de tu empresa.");
  } catch (error) { status(error.message); }
  finally { submit.disabled = false; }
};
element("sign-out").onclick = async () => {
  if (previewMode) return;
  try {
    await detachPush(api,user.id);
    const result = await api.auth.signOut({scope:"local"});
    if (result.error) throw result.error;
    location.replace("./portal.html");
  } catch (error) { status(error.message); }
};
setInterval(() => {
  if (!document.hidden && membership) Promise.all([refresh(),loadGallery()]).catch(error => status(error.message));
},45_000);
navigator.serviceWorker?.register("./sw.js").catch(() => {});
if(!previewMode){
 element("change-device").onclick=()=>openDeviceDialog(api,"clientes");
 installDeviceReceiver({host:element("login"),getApi:()=>api,surface:"clientes",
  pendingInvite:()=>Boolean(invitation?.token||directToken),
  onSession:async()=>{await connect();if(element("portal").hidden)throw Error("No se pudo abrir la cuenta de cliente.");}
 });
}
// Android: offer the icon with a single tap once the customer is inside.
window.addEventListener("beforeinstallprompt", event => {
  if (previewMode) return;
  event.preventDefault();
  const button = element("install-icon");
  button.hidden = false;
  button.onclick = async () => { button.hidden = true; await event.prompt(); };
});
// iPhone: the icon keeps its own data, so it gets its own access before showing the steps.
if (!previewMode && /iPad|iPhone|iPod/i.test(navigator.userAgent) && navigator.standalone !== true) {
  const button = element("install-icon");
  button.hidden = false;
  button.onclick = async () => {
    const place = selected();
    if (button.disabled || !place) return;
    button.disabled = true;
    try {
      const {data,error} = await api.rpc("sg10_client_icon_invite",{space:place.workspace,company:place.company});
      if (error) throw error;
      if (!/^[a-f0-9]{64}$/.test(data || "")) throw Error("No se pudo preparar el icono.");
      location.href = "./instalar.html?zona=clientes&icono=1#sg-acceso=" + data;
    } catch (error) { status(error.message); }
    finally { button.disabled = false; }
  };
}
window.addEventListener("appinstalled", () => { element("install-icon").hidden = true; });
function clearInviteUrl() {
  const url = new URL(location.href);
  url.hash = "";
  url.searchParams.delete("sg_invite");
  url.searchParams.delete("auto");
  history.replaceState(null,"",url.pathname + url.search);
}
async function startPortal() {
  if (!previewMode) element("login").hidden = true;
  if (directToken) {
    const session = await api.auth.getSession();
    if (session.error) throw session.error;
    if (session.data.session?.user) {
      const links = await api.from("sg10_company_users").select("client_id").eq("user_id",session.data.session.user.id);
      if (links.error) throw links.error;
      if (links.data?.length && !params.has("sg_invite")) {
        clearInviteUrl();
        await connect();
        return;
      }
    }
  const button = element("activate-client");
  element("client-invitation").hidden = false;
  button.onclick = async () => {
    if (button.disabled) return;
    if (!api) return status("No se pudo cargar la conexión.");
    button.disabled = true;
    status("Activando acceso…");
    try {
      await redeemDirectInvite(api,directToken,true);
      localStorage.removeItem("sg10-portal-invite");
      clearInviteUrl();
      await connect();
      status("");
    } catch (error) {
      status(error.message);
    } finally {
      button.disabled = false;
    }
  };
  // Opened from the iPhone icon: the invitation belongs to this app, no extra tap.
  // A link opened by the customer also goes straight in. On a phone of the team it waits, so nobody spends it by mistake.
  let staff = null;
  try { staff = localStorage.getItem("sb-zyzcnosaavvcijsmcowq-auth-token"); } catch {}
  if (staff) status("Este enlace es para el cliente. Si lo activas tú, él ya no podrá usarlo.");
  else if (params.has("auto")) button.click();
  } else {
    await connect();
  }
}
let starting = false;
async function restorePortal() {
  if (starting || !element("portal").hidden) return;
  starting = true;
  try {
    await startPortal();
  } catch (error) {
    if (!previewMode && !directToken) element("login").hidden = false;
    status(error.message || "No se pudo recuperar el acceso. Comprueba Internet.");
  } finally { starting = false; }
}
window.addEventListener("online",restorePortal);
void restorePortal();
