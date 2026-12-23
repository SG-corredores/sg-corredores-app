import { installIndividualCount } from "./individual-count.js?v=10.0.0-rc.180";
import { prepareWhatsAppInvite, esc, invoke, normalized, readPallets, validNumber } from "./common.js?v=10.0.0-rc.180";

const formatting = new Intl.NumberFormat("es-ES",{style:"currency",currency:"EUR"});
const number = (value) => typeof value === "number" && Number.isFinite(value);
const renderOptions = (clients, selected = "") => clients.map(row => '<option value="' + esc(row.id) + '"'
  + (selected === row.id ? " selected" : "") + '>' + esc(row.data.name) + '</option>').join("");
const todayMatch = (value) => /^20\d{2}-\d{2}-\d{2}$/.test(value ?? "");
const canonicalProduct = (value) => normalized(value).replace(/\bpat\b/g,"patata").replace(/\bceb\b/g,"cebolla")
  .split(" ").map(word => word.length > 4 ? word.replace(/s$/,"") : word).join(" ");
const bytesHex = (array) => [...new Uint8Array(array)].map(value => value.toString(16).padStart(2,"0")).join("");
async function digest(value) {
  const buffer = typeof value === "string" ? new TextEncoder().encode(value) : await value.arrayBuffer();
  return bytesHex(await crypto.subtle.digest("SHA-256",buffer));
}

async function prepareGalleryPhoto(file) {
  if (file.size > 31_457_280) throw Error("La foto supera 30 MB. Elige una versión más pequeña.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try { await image.decode(); }
    catch { throw Error("El móvil no pudo abrir esta imagen. Prueba con una foto JPEG, PNG o WebP."); }
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth,image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1,Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1,Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d",{alpha:false});
    if (!context) throw Error("No se pudo preparar la fotografía.");
    context.fillStyle = "#fff";
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    const imageBlob = await new Promise(resolve => canvas.toBlob(resolve,"image/jpeg",.87));
    if (!imageBlob || imageBlob.size > 5_242_880) throw Error("No se pudo reducir el tamaño de la fotografía.");
    return imageBlob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function openDialog(title) {
  document.querySelector("dialog.sg10-dialog[open]")?.close();
  const dialog = document.createElement("dialog");
  dialog.className = "sg10-dialog";
  dialog.setAttribute("aria-label",title);
  dialog.innerHTML = '<h2>' + esc(title) + '</h2><div data-content></div><form method="dialog"><button class="secondary">Cerrar</button></form>';
  dialog.addEventListener("close",() => dialog.remove(),{once:true});
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

function invoiceKey(doc) {
  const supplier = normalized(doc.cif_proveedor).replace(/ /g,"");
  const invoice = normalized(doc.numero).replace(/ /g,"");
  return supplier && invoice && todayMatch(doc.fecha) ? supplier + "|" + doc.fecha.slice(0,4) + "|" + invoice : null;
}

export function installOperations({ connection, refresh, date, formatPallets }) {
  let galleryRows = [];
  let invoiceRows = [];
  let reviewMap = new Map();
  let invoiceDay = "";
  let invoiceOwner = "";
  let target = "";
  let fetchingPanel;
  let importing = false;
  let invoiceError = "";
  const state = connection;
  const roleOwner = () => state().role === "owner" && !state().user?.is_anonymous;
  const canTrainPallet = () => { const s=state(); return !!s.user && (roleOwner() || (s.role==="employee" && s.workspace==="abcdbeef-08b8-4d42-ac70-07ac691ae59a" && s.user.id==="540ef131-2520-45ba-813f-df5111fe0697")); };
  const scope = () => (state().workspace ?? "") + ":" + (state().user?.id ?? "");
  let galleryPhotoRequest = null;
  const previousNativePhotoReceive = window.sgNativePhotoReceive;
  window.sgNativePhotoReceive = function(id,kind,value) {
    const req=galleryPhotoRequest;
    if(!req || req.id!==id) return previousNativePhotoReceive?.call(this,id,kind,value) ?? false;
    if(req.scope!==scope() || !req.dialog.open){galleryPhotoRequest=null;return false;}
    try {
      if(kind==="start"){req.chunks=[];req.status.textContent="Recibiendo fotografía…";}
      else if(kind==="chunk"){req.chunks.push(value);}
      else if(kind==="end"){const raw=atob(req.chunks.join(""));const bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);req.photos.push(new File([bytes],"galeria-"+(req.photos.length+1)+".jpg",{type:"image/jpeg"}));req.chunks=[];}
      else if(kind==="done"){galleryPhotoRequest=null;if(req.photos.length===1){req.select(req.photos[0]);}else{req.status.textContent=req.photos.length?"Selecciona una sola foto por publicación.":"No se seleccionó ninguna foto.";}}
      else if(kind==="error"){galleryPhotoRequest=null;req.status.textContent=String(value||"No se pudo leer la foto. Usa Otros archivos.");}
      return true;
    }catch(error){galleryPhotoRequest=null;req.status.textContent="No se pudo recibir la foto: "+error.message;return false;}
  };
  function setTarget(id) { target = id; }

  async function loadGallery() {
    const context = scope();
    const {api,workspace} = state();
    if (!workspace) return;
    const result = await api.from("sg10_gallery").select("*").eq("workspace_id",workspace).order("updated_at",{ascending:false}).limit(200);
    if (context !== scope()) return;
    if (result.error) {
      const status = document.getElementById("sg10GalleryStatus");
      if (status) status.textContent = result.error.message;
      return;
    }
    galleryRows = result.data;
    const list = document.getElementById("sg10GalleryList");
    if (!list) return;
    list.innerHTML = galleryRows.map(row => {
      const label = row.product || "Fotografía";
      const details = [row.description, row.price == null ? "" : formatting.format(row.price) + "/" + row.unit].filter(Boolean);
      const audience = row.client_id ? state().records.clients.find(c => c.id === row.client_id)?.data.name : "Todos los clientes";
      return '<div class="item" data-item="' + esc(row.id) + '"><div class="sg10-gallery-entry">'
        + '<img class="sg10-poster" hidden loading="lazy" alt="' + esc(label) + '"><div><b>' + esc(label)
        + '</b>' + (details.length ? '<p>' + esc(details.join(" · ")) + '</p>' : '') + '<p>' + esc(audience) + '</p></div></div>'
        + '<button onclick="sg10Ops(\'editPhoto\',this.closest(\'[data-item]\').dataset.item)">Editar</button> '
        + '<button class="danger" onclick="sg10Ops(\'removePhoto\',this.closest(\'[data-item]\').dataset.item)">Eliminar</button></div>';
    }).join("") || "<p>Sin publicaciones.</p>";
    if (target) list.querySelector('[data-item="' + CSS.escape(target) + '"]')?.classList.add("sg10-highlight");
    const paths = new Set(result.data.map(row => row.image_path));
    if (!paths.size) return;
    const signed = await api.storage.from("sg10-productos").createSignedUrls([...paths], 300);
    if (context !== scope() || !list.isConnected || galleryRows !== result.data || signed.error) return;
    const urls = new Map(signed.data.map(item => [item.path, item.signedUrl]));
    for (const row of result.data) {
      const source = urls.get(row.image_path);
      const image = list.querySelector('[data-item="' + CSS.escape(row.id) + '"] img');
      if (!image || !source) continue;
      image.src = source;
      image.hidden = false;
    }
  }

  function galleryView() {
    return '<div class="card"><h2>Galería de productos</h2><button onclick="sg10Ops(\'editPhoto\')">Publicar fotografía</button>'
      + '<p id="sg10GalleryStatus" role="status"></p><div id="sg10GalleryList"></div></div>';
  }

  function photoForm(id) {
    const existing = galleryRows.find(row => row.id === id);
    const dialog = openDialog(existing ? "Editar publicación" : "Publicar fotografía");
    const content = dialog.querySelector("[data-content]");
    const clientOptions = renderOptions(state().records.clients,existing?.client_id);
    const nativeGallery=/SGCorredoresAndroid\/1\.[2-6]\b/.test(navigator.userAgent);
    content.innerHTML = '<form>' + (nativeGallery ? '<button type="button" class="secondary" data-gallery-pick>🖼 Elegir de la galería</button><details><summary>Otros archivos o cámara</summary>' : '') + '<label>Elegir una foto de la galería <input name="image" type="file" accept="image/*"></label>' + (nativeGallery ? '</details>' : '') + '<img class="sg10-photo-preview" alt="Vista previa de la foto" hidden>'
      + '<button type="submit" class="primary">' + (existing ? 'Guardar cambios' : 'Publicar foto') + '</button><p role="status" aria-live="polite"></p>'
      + '<details' + (existing ? ' open' : '') + '><summary>Detalles y visibilidad</summary>'
      + '<label>Producto (opcional) <input name="product" maxlength="120" value="' + esc(existing?.product)
      + '"></label><label>Descripción (opcional) <textarea name="description" maxlength="1000">' + esc(existing?.description)
      + '</textarea></label><label>Precio (opcional) <input name="price" inputmode="decimal" value="' + esc(existing?.price)
      + '"></label><label>Unidad <select name="unit"><option value="">Seleccionar</option><option>kg</option><option>caja</option><option>palé</option><option>unidad</option></select></label>'
      + '<label>Visibilidad <select name="clients"' + (existing ? '' : ' multiple size="4"') + '><option value=""'
      + (!existing?.client_id ? ' selected' : '') + '>Todos los clientes</option>' + clientOptions + '</select></label></details></form>';
    const form = content.querySelector("form");
    form.elements.unit.value = existing?.unit ?? "";
    const preview = form.querySelector(".sg10-photo-preview");
    let previewUrl, selectedPhoto=null, saving=false;
    const status=form.querySelector("[role=status]");
    const started = scope();
    function releasePreview() { if (previewUrl) URL.revokeObjectURL(previewUrl);previewUrl=null; }
    dialog.addEventListener("close",()=>{releasePreview();if(galleryPhotoRequest?.dialog===dialog)galleryPhotoRequest=null;},{once:true});
    function selectPhoto(file) {
      if(!file || saving || started!==scope() || !dialog.open)return;
      releasePreview();selectedPhoto=file;
      previewUrl=URL.createObjectURL(file);preview.hidden=true;
      preview.onload=()=>{preview.hidden=false;};preview.onerror=()=>{preview.hidden=true;status.textContent="Foto seleccionada. Se comprobará al publicar.";};
      preview.src=previewUrl;status.textContent="Foto seleccionada. Pulsa Publicar foto para continuar.";
    }
    form.elements.image.onchange=()=>selectPhoto(form.elements.image.files[0]);
    const galleryPick=form.querySelector("[data-gallery-pick]");
    if(galleryPick)galleryPick.onclick=()=>{if(saving||started!==scope())return;const id=crypto.randomUUID();galleryPhotoRequest={id,scope:started,dialog,status,select:selectPhoto,photos:[],chunks:[]};status.textContent="Selecciona una fotografía de tu móvil.";location.href="./native-photos?id="+encodeURIComponent(id);};
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (started !== scope()) return;
      const {api,workspace} = state();
      const get = (key) => form.elements[key].value.trim();
      const raw = get("price");
      const price = raw ? validNumber(raw) : null;
      const unit = price == null ? null : get("unit");
      const file = selectedPhoto;
      if(!existing&&!file){status.textContent="Elige una fotografía antes de publicar.";return;}
      const selected = [...form.elements.clients.selectedOptions].map(option => option.value);
      const companyIds = selected.includes("") || !selected.length ? [null] : selected;
      const feedback = form.querySelector("[role=status]");
      if (raw && (!Number.isFinite(price) || !unit || !/^\d+(?:[.,]\d{1,2})?$/.test(raw))) {
        return feedback.textContent = "Revisa el precio y elige una unidad.";
      }
      let path = existing?.image_path;
      let uploaded = false;
      saving=true;event.submitter.disabled = true;
      if(galleryPick)galleryPick.disabled=true;form.elements.image.disabled=true;
      feedback.textContent = file ? "Preparando la fotografía…" : "Guardando los cambios…";
      try {
        if (file) {
          const photo = await prepareGalleryPhoto(file);
          if (!dialog.open || started !== scope()) return;
          path = workspace + "/" + crypto.randomUUID() + ".jpg";
          feedback.textContent = "Subiendo la fotografía…";
          const upload = await api.storage.from("sg10-productos").upload(path,photo,{contentType:photo.type,upsert:false});
          if (upload.error) throw Error("No se pudo subir la foto. " + upload.error.message);
          uploaded = true;
        }
        const fields = {workspace_id:workspace,product:get("product"),description:get("description"),image_path:path,
          price,unit,updated_at:new Date().toISOString()};
        const response = existing
          ? await api.from("sg10_gallery").update({...fields,client_id:companyIds[0]}).eq("workspace_id",workspace).eq("id",existing.id)
            .eq("updated_at",existing.updated_at).select("id")
          : await api.from("sg10_gallery").insert(companyIds.map(client_id => ({...fields,client_id}))).select("id");
        if (response.error || !response.data?.length) throw response.error ?? Error("La publicación ha cambiado. Recarga y revisa.");
        uploaded = false;
        if (existing && path !== existing.image_path) await removeOrphan(api,workspace,existing.image_path);
        dialog.close();
        toast(existing ? "Publicación actualizada." : "Foto publicada en la Zona Clientes.");
        await loadGallery();
      } catch (error) {
        if (uploaded) await removeOrphan(api,workspace,path);
        feedback.textContent = error.message;
      } finally { saving=false;event.submitter.disabled = false;if(galleryPick)galleryPick.disabled=false;form.elements.image.disabled=false; }
    };
  }

  async function removeOrphan(api,workspace,path) {
    const references = await api.from("sg10_gallery").select("id",{count:"exact",head:true}).eq("workspace_id",workspace).eq("image_path",path);
    if (!references.error && references.count === 0) await api.storage.from("sg10-productos").remove([path]);
  }
  async function removePhoto(id) {
    const row = galleryRows.find(row => row.id === id);
    if (!row || !confirm("¿Eliminar esta publicación?")) return;
    const {api,workspace} = state();
    const result = await api.from("sg10_gallery").delete().eq("workspace_id",workspace).eq("id",id).eq("updated_at",row.updated_at).select("id");
    if (result.error || !result.data?.length) throw result.error ?? Error("La publicación cambió.");
    await removeOrphan(api,workspace,row.image_path);
    await loadGallery();
  }

  function cameraForm(training=false,article=null) {
    if(training&&!canTrainPallet())throw Error("No tienes permiso para enseñar formatos de palets.");
    if(article&&!["orders","purchases"].includes(article.source))throw Error("Artículo no válido.");
    const sourceRow=article?state().records[article.source].find(r=>r.id===article.id):null;
    const item=sourceRow?.data;
    if(article&&(!item||!["cajas","sacos","bultos","pales"].includes(article.unit)||!Number.isFinite(article.expected)||article.expected<=0))throw Error("Artículo no disponible.");
    const articleProduct=item?[item.product,item.variety,item.caliber].filter(Boolean).join(" · ").slice(0,160):"";
    const productKey=normalized(articleProduct);
    const dialog = openDialog(article?"Contar · "+articleProduct:training?"Enseñar a la IA · formatos de palets":"Recuento preciso de mercancía");
    const {records} = state();
    const context = scope();
    const content = dialog.querySelector("[data-content]");
    content.innerHTML = '<form><label>Cliente <select name="company" required><option value="">Seleccionar</option>'
      + renderOptions(records.clients) + '</select></label><label>Fecha <input name="date" type="date" required value="' + esc(date())
      + '"></label><label>Material a contar <select name="kind"><option>cajas</option><option>bultos</option><option value="pales">palés</option></select></label>'
      + '<p>Fotografía toda la mercancía con buena luz, sin recortar los extremos. Si hay cajas ocultas, comprueba físicamente el total.</p>'
      + '<div class="sg10-tools"><button type="button" class="primary" data-open-camera>📷 Abrir cámara</button></div><div class="sg10-tools" data-native-capture hidden><button type="button" class="primary" data-native-photo>Hacer foto con cámara</button><button type="button" data-native-video>Grabar vídeo con cámara</button><input name="nativePhoto" type="file" accept="image/*" capture="environment" hidden><input name="nativeVideo" type="file" accept="video/*" capture="environment" hidden></div><section data-live-camera hidden><video data-live-video autoplay muted playsinline style="width:100%;max-height:55vh;object-fit:contain;background:#111;border-radius:12px"></video><div class="sg10-tools"><button type="button" class="primary" data-take-photo>Hacer foto</button><button type="button" data-record-video>Grabar vídeo</button><button type="button" data-stop-camera>Cerrar cámara</button></div></section><p data-camera-status role="status" aria-live="polite"></p><details data-media-files><summary>Elegir foto o vídeo guardado</summary><label>Foto <input name="photo" type="file" accept="image/*"></label><label>Vídeo <input name="clip" type="file" accept="video/*"></label></details><section data-video-review hidden><video data-recorded-video controls muted playsinline preload="metadata" style="width:100%;max-height:45vh;object-fit:contain;background:#111;border-radius:12px"></video><p>Pausa el vídeo cuando se vea toda la mercancía y utiliza ese fotograma para el recuento. No se suman los fotogramas.</p><button type="button" class="primary" data-use-frame>Usar imagen del vídeo</button></section>'
      + '<a data-photo-link target="_blank" rel="noopener noreferrer" hidden><img class="sg10-photo-preview" data-preview alt="Foto del recuento"></a>'
      + '<label>Método de recuento <select name="countMode"><option value="ia">Estimación IA (doble análisis)</option><option value="marcas">Numerar bultos sobre la foto</option><option value="serie">Escanear etiquetas únicas en directo</option></select></label>'
      + '<div data-individual></div><div data-ai><button type="button" data-analyze>Realizar doble recuento</button><div data-vision role="status" aria-live="polite"></div></div>'
      + '<section class="sgnotice"><strong>Producto detectado por Aguacatín</strong><p data-product-detection role="status" aria-live="polite">Realiza el doble recuento para identificar el producto.</p><label>Producto exacto <input name="profileProduct" list="sg10ProfileProducts" maxlength="160" placeholder="Producto, variedad y calibre"></label><p>Confirma o corrige el nombre. Para enseñar su capacidad, marca Aprender formato del palet únicamente si es un palet completo y homogéneo.</p></section>'
      + '<label>Etiqueta o código <input name="labels" maxlength="300"></label>'
      + '<label>Esperado (confirmable) <input name="expected" inputmode="decimal"></label>'
      + '<label>Recuento físico verificado <input name="counted" inputmode="decimal" required></label>'
      + '<details><summary>Aprender formato del palet (opcional)</summary><p>Solo para un palet completo, homogéneo y físicamente comprobado. No uses fotos de palets a medio montar ni de mercancía mixta.</p><label class="sg10-check"><input type="checkbox" name="learnPallet"> Registrar este recuento como capacidad real de un palet completo</label><datalist id="sg10ProfileProducts">'+[...new Set(records.orders.concat(records.purchases).map(r=>String(r.data?.product||"").trim()).filter(Boolean))].sort().map(p=>'<option value="'+esc(p)+'"></option>').join("")+'</datalist><label>Puesto <input name="profileSupplier" maxlength="120" placeholder="Puesto (si se conoce)"></label><label>Unidad de embalaje <select name="profileUnit"><option value="cajas">Cajas</option><option value="sacos">Sacos</option></select></label><label>Base del palet <select name="profileBase"><option value="120x100">120 × 100</option><option value="120x80">Europalet 120 × 80</option></select></label><label>Formato de caja o saco <input name="profilePackaging" maxlength="160" placeholder="Ej. cartón 40 × 30, 10 kg"></label><label>Cajas por capa (opcional) <input name="profileLayer" type="number" min="1" step="1"></label><label>Número de capas (opcional) <input name="profileLayers" type="number" min="1" step="1"></label></details>'
      + '<p data-difference></p><label class="sg10-check"><input name="confirmed" type="checkbox" required> He comprobado físicamente el número total, incluidas las unidades ocultas, y confirmo este recuento.</label>'
      + '<button data-submit>Confirmar y guardar recuento</button><p data-save role="status"></p></form>';
    const form = content.querySelector("form"), values = form.elements;
    if(article){
      values.company.value=item.clientId;values.date.value=item.date;values.kind.value=article.unit==="sacos"?"bultos":article.unit;
      values.expected.value=String(article.expected);values.profileProduct.value=articleProduct;values.profileSupplier.value=item.supplier||"";values.profileUnit.value=article.unit==="sacos"?"sacos":"cajas";
      for(const field of [values.company,values.date,values.kind])field.disabled=true;
      values.expected.readOnly=true;values.profileProduct.required=true;
      const tip=document.createElement("section");tip.className="sgnotice";tip.textContent="Artículo seleccionado: "+articleProduct+" · "+article.expected+" "+article.unit+". Fotografía solo esta mercancía. Confirma la cantidad REAL, aunque sea distinta de la pedida. No confirma la recepción automáticamente.";form.prepend(tip);
      values.learnPallet.closest("details").hidden=true;values.learnPallet.checked=false;
      form.querySelector("[data-submit]").textContent="Guardar recuento y aprendizaje";
    }
    if(training){
      values.learnPallet.checked=true;
      values.learnPallet.disabled=true;
      values.learnPallet.closest("details").open=true;
      values.profileProduct.required=true;
      values.kind.value="cajas";
      const tip=document.createElement("p");tip.className="sgnotice";tip.textContent="Fotografía un palet homogéneo completo. Selecciona un cliente de referencia, identifica el producto y formato, y confirma el total real. Cada ejemplo mejora el historial compartido.";
      form.prepend(tip);
      form.querySelector("[data-submit]").textContent="Guardar ejemplo de aprendizaje";
      const questions=document.createElement("section");questions.className="sgnotice";questions.setAttribute("aria-live","polite");questions.innerHTML='<strong>Preguntas de Aguacatín</strong><p data-training-question></p><button type="button" data-training-next>Responder siguiente pregunta</button>';
      form.querySelector("[data-difference]").before(questions);
      const fields=[
        ["profileProduct","¿Qué producto, variedad y calibre es exactamente?"],
        ["profileSupplier","¿De qué puesto procede? Si es común a todos, escribe Todos."],
        ["profilePackaging","¿Qué tipo de caja o saco es? Indica largo × ancho × alto en cm y peso por bulto si lo sabes."],
        ["profileLayer","¿Cuántas cajas o sacos entran en cada capa?"],
        ["profileLayers","¿Cuántas capas montáis normalmente?"],
        ["counted","¿Cuántos bultos tiene realmente el palet completo, incluidos los ocultos?"]
      ];
      const nextQuestion=()=>fields.find(([id])=>!String(values[id].value||"").trim());
      const paint=()=>{const next=nextQuestion();questions.querySelector("[data-training-question]").textContent=next?next[1]:"Comprueba la base, las cantidades y confirma el recuento físico. Si cambia el formato, registra otro ejemplo.";questions.querySelector("[data-training-next]").hidden=!next;};
      questions.querySelector("[data-training-next]").onclick=()=>{const next=nextQuestion();if(next){const field=values[next[0]];field.focus();field.scrollIntoView({block:"center"});}};
      form.addEventListener("input",paint);form.addEventListener("change",paint);paint();
    }
    const feedback=form.querySelector("[data-vision]"), analyze=form.querySelector("[data-analyze]"), productFeedback=form.querySelector("[data-product-detection]");
    const detectedProduct=result=>{const line=String(result?.respuesta||"").match(/^\s*PRODUCTO:\s*([^\r\n]+)/im);const raw=typeof result?.producto==="string"?result.producto:line?.[1]||"";const name=raw.trim().slice(0,160);return /^(?:desconocido|indeterminado|no identificable|no se distingue|mixto|varios|null|ninguno)(?:\b|$)/i.test(name)?"":name;};
    let hash=null, analyzedFile=null, photoUrl=null, revision=0, analyzing=false, observations=null;
    const preview=form.querySelector("[data-preview]"), photoLink=form.querySelector("[data-photo-link]");
    const amount=(value,kind)=>typeof value==="number"&&Number.isFinite(value)&&value>=0&&(kind==="pales"?Number.isInteger(value*2):Number.isSafeInteger(value))?value:null;
    async function expectedCount(client,day,kind) {
      if (!client || !day) return null;
      if (kind === "pales") {
        const {api,workspace} = state();
        const result = await api.from("sg_pallets").select("data").eq("workspace_id",workspace).eq("data->>clientId",client).eq("data->>date",day);
        if (result.error) throw result.error;
        return result.data.reduce((n,{data}) => n + (data.size === "half" ? .5 : 1),0);
      }
      return state().records.orders.filter(({data}) => data.clientId === client && data.date === day
        && (kind==="cajas" ? (data.quantityUnit||"cajas")==="cajas" : ["cajas","sacos","bultos"].includes(data.quantityUnit||"cajas"))
        && !["Cancelado","Anulado"].includes(data.status)).reduce((n,{data}) => n+(Number(data.boxes)||0),0);
    }
    const individual=installIndividualCount({form,dialog,changeTotal:n=>{values.counted.value=String(n);compare();},resetConfirmation:()=>{values.confirmed.checked=false;}});
    const switchMode=individual.mode.onchange;
    individual.mode.onchange=()=>{
      if(analyzing){revision++;}
      values.counted.value="";values.labels.value="";values.confirmed.checked=false;observations=null;feedback.textContent="";
      const ai=individual.mode.value==="ia";
      values.counted.readOnly=!ai;form.querySelector("[data-ai]").hidden=!ai;
      switchMode();compare();
    };
    function compare() {
      const a=validNumber(values.expected.value), b=validNumber(values.counted.value);
      form.querySelector("[data-difference]").textContent=Number.isFinite(a)&&Number.isFinite(b)
        ? a===b ? "Coincide con el esperado (no garantiza que el recuento sea correcto)." : Math.abs(a-b) + (a>b ? " faltantes." : " sobrantes.") : "";
    }
    function invalidate(clearCount=true){
      revision++;hash=null;analyzedFile=null;observations=null;values.confirmed.checked=false;
      if(clearCount){values.counted.value="";values.labels.value="";}
      feedback.textContent="";compare();
    }
    form.oninput=(event)=>{if(event.target!==values.confirmed)values.confirmed.checked=false;compare();};
    let selectedPhoto=null,stream=null,recorder=null,recordTimer=null,clipUrl=null,cameraGeneration=0,recordParts=[];
    const liveSection=form.querySelector("[data-live-camera]"),live=form.querySelector("[data-live-video]"),recorded=form.querySelector("[data-recorded-video]"),review=form.querySelector("[data-video-review]"),cameraStatus=form.querySelector("[data-camera-status]"),openCamera=form.querySelector("[data-open-camera]"),takePhoto=form.querySelector("[data-take-photo]"),recordButton=form.querySelector("[data-record-video]");
    const validDialog=()=>dialog.open&&context===scope();
    const nativeCapture=/SGCorredoresAndroid\/1\.6\b/.test(navigator.userAgent);
    const nativeControls=form.querySelector("[data-native-capture]");nativeControls.hidden=!nativeCapture;
    function selectCountPhoto(photo){
      selectedPhoto=photo;invalidate();values.profileProduct.value=article?articleProduct:"";productFeedback.textContent="Realiza el doble recuento para identificar el producto.";individual.reset();if(photo)individual.photo(photo);
      if(photoUrl)URL.revokeObjectURL(photoUrl);photoUrl=photo?URL.createObjectURL(photo):null;
      photoLink.hidden=!photoUrl;
      if(photoUrl){preview.src=photoUrl;photoLink.href=photoUrl;cameraStatus.textContent="Imagen preparada. Realiza el doble recuento y confirma el total físico.";if(article&&individual.mode.value==="ia"&&!analyzing)queueMicrotask(()=>{if(validDialog()&&selectedPhoto===photo&&!analyzing)void analyze.onclick();});}else{preview.removeAttribute("src");photoLink.removeAttribute("href");}
    }
    function clearClip(){recorded.pause();recorded.removeAttribute("src");recorded.load();if(clipUrl)URL.revokeObjectURL(clipUrl);clipUrl=null;review.hidden=true;}
    function stopCamera(discard=true){cameraGeneration++;clearTimeout(recordTimer);recordTimer=null;if(recorder&&recorder.state!=="inactive"){if(discard){recorder.onstop=null;recorder.ondataavailable=null;}try{recorder.stop();}catch{}}recorder=null;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;live.srcObject=null;liveSection.hidden=true;recordButton.textContent="Grabar vídeo";takePhoto.disabled=false;openCamera.disabled=false;}
    async function startCamera(){if(!validDialog()||analyzing||stream)return;const generation=++cameraGeneration;openCamera.disabled=true;cameraStatus.textContent="Abriendo cámara trasera…";try{if(!navigator.mediaDevices?.getUserMedia)throw Error("Cámara en directo no disponible");const result=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1080}},audio:false});if(!validDialog()||generation!==cameraGeneration){result.getTracks().forEach(t=>t.stop());return;}stream=result;live.srcObject=result;liveSection.hidden=false;await live.play().catch(()=>{});cameraStatus.textContent="Elige hacer una foto o grabar vídeo.";recordButton.disabled=typeof MediaRecorder==="undefined";}catch(error){if(validDialog()&&generation===cameraGeneration){cameraStatus.textContent=nativeCapture?"No se abrió el visor interno ("+(error.name||"error")+"). Utiliza Hacer foto con cámara o Grabar vídeo con cámara.":"No se pudo abrir el visor interno ("+(error.name||"error")+"). Comprueba el acceso a cámara de Android o selecciona un archivo.";form.querySelector("[data-media-files]").open=true;}}finally{if(generation===cameraGeneration)openCamera.disabled=false;}}
    async function frameFrom(video){if(!video.videoWidth||!video.videoHeight)throw Error("La cámara o el vídeo aún no tiene una imagen disponible.");const canvas=document.createElement("canvas"),scale=Math.min(1,2400/Math.max(video.videoWidth,video.videoHeight));canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));canvas.getContext("2d").drawImage(video,0,0,canvas.width,canvas.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.94));if(!blob)throw Error("No se pudo obtener la imagen.");return new File([blob],"recuento-"+Date.now()+".jpg",{type:"image/jpeg"});}
    function showClip(file){if(!validDialog()||!file?.size)return;clearClip();selectCountPhoto(null);clipUrl=URL.createObjectURL(file);recorded.src=clipUrl;review.hidden=false;cameraStatus.textContent="Vídeo listo. Busca la imagen más clara y pulsa Usar imagen del vídeo.";}
    openCamera.onclick=startCamera;form.querySelector("[data-stop-camera]").onclick=()=>{stopCamera();cameraStatus.textContent="Cámara cerrada.";};
    takePhoto.onclick=async()=>{if(!stream||analyzing)return;try{const generation=cameraGeneration;const photo=await frameFrom(live);if(!validDialog()||generation!==cameraGeneration)return;clearClip();stopCamera();selectCountPhoto(photo);}catch(error){cameraStatus.textContent=error.message;}};
    recordButton.onclick=()=>{if(!stream||analyzing)return;if(recorder?.state==="recording"){clearTimeout(recordTimer);recorder.stop();recordButton.disabled=true;return;}try{const activeStream=stream;recordParts=[];const types=["video/webm;codecs=vp8","video/webm","video/mp4"];const mime=types.find(t=>MediaRecorder.isTypeSupported(t));const instance=mime?new MediaRecorder(activeStream,{mimeType:mime}):new MediaRecorder(activeStream);recorder=instance;instance.ondataavailable=e=>{if(e.data.size)recordParts.push(e.data);};instance.onerror=()=>{stopCamera();cameraStatus.textContent="Error al grabar. Prueba con una foto.";};instance.onstop=()=>{if(recorder!==instance||!validDialog())return;const clip=new Blob(recordParts,{type:instance.mimeType||"video/webm"});stopCamera(false);recordButton.disabled=false;showClip(clip);};instance.start(250);recordButton.textContent="Detener vídeo";takePhoto.disabled=true;cameraStatus.textContent="Grabando vídeo sin sonido (máximo 30 segundos).";recordTimer=setTimeout(()=>{if(instance.state==="recording"){instance.stop();recordButton.disabled=true;}},30000);}catch(error){cameraStatus.textContent="No se pudo grabar: "+error.message;}};
    form.querySelector("[data-use-frame]").onclick=async()=>{if(analyzing||!validDialog())return;try{recorded.pause();const currentClip=clipUrl;const frame=await frameFrom(recorded);if(validDialog()&&currentClip===clipUrl)selectCountPhoto(frame);}catch(error){cameraStatus.textContent=error.message;}};
    values.photo.onchange=()=>{if(values.photo.files[0]){stopCamera();clearClip();selectCountPhoto(values.photo.files[0]);}};
    values.clip.onchange=()=>{if(values.clip.files[0]){stopCamera();showClip(values.clip.files[0]);}};
    if(nativeCapture){form.querySelector("[data-native-photo]").onclick=()=>{if(analyzing)return;stopCamera();values.nativePhoto.value="";values.nativePhoto.click();};form.querySelector("[data-native-video]").onclick=()=>{if(analyzing)return;stopCamera();values.nativeVideo.value="";values.nativeVideo.click();};values.nativePhoto.onchange=()=>{if(values.nativePhoto.files[0]){clearClip();selectCountPhoto(values.nativePhoto.files[0]);}};values.nativeVideo.onchange=()=>{if(values.nativeVideo.files[0])showClip(values.nativeVideo.files[0]);};}
    values.kind.onchange=()=>{invalidate();individual.reset();values.expected.value="";compare();};
    for(const field of [values.company,values.date])field.onchange=()=>{invalidate(false);individual.reset();values.expected.value="";compare();};
    dialog.addEventListener("close",()=>{revision++;stopCamera();clearClip();if(photoUrl)URL.revokeObjectURL(photoUrl);},{once:true});
    function imageData(bitmap){
      const canvas=document.createElement("canvas");
      let factor=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
      for(let attempt=0;attempt<7;attempt++){
        canvas.width=Math.max(1,Math.round(bitmap.width*factor));canvas.height=Math.max(1,Math.round(bitmap.height*factor));
        const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw Error("No se pudo preparar la fotografía.");
        ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
        for(const quality of [.94,.86,.75]){const data=canvas.toDataURL("image/jpeg",quality);if(data.length<2_450_000)return data;}
        factor*=.8;
      }
      throw Error("No se pudo preparar la foto. Haz otra fotografía.");
    }
    analyze.onclick=async()=>{
      const photo=selectedPhoto, kind=values.kind.value;
      if(!photo||photo.size>16_000_000){feedback.textContent="Elige una foto de hasta 16 MB.";return;}
      if(analyzing)return;
      invalidate();const current=revision,client=values.company.value,day=values.date.value,productBefore=values.profileProduct.value;
      const active=()=>current===revision&&dialog.open&&context===scope()&&photo===selectedPhoto&&kind===values.kind.value;
      analyze.disabled=true;analyzing=true;feedback.textContent="Preparando fotografía de alta resolución…";
      try{
        const bitmap=await createImageBitmap(photo);
        try{
          const image=imageData(bitmap);
          const {api,workspace}=state();
          const barcode="BarcodeDetector" in window?new BarcodeDetector().detect(bitmap).catch(()=>[]):Promise.resolve([]);
          let samples=[],corrections=0,hint="";
          if(article){try{const history=await api.from("sg10_camera_counts").select("measured,article_feedback").eq("workspace_id",workspace).eq("kind",kind).eq("article_feedback->>product_key",productKey).order("confirmed_at",{ascending:false}).limit(30);if(!active())return;if(!history.error){samples=history.data.filter(r=>Array.isArray(r.article_feedback?.counts)&&r.article_feedback.counts.some(n=>typeof n==="number"));const under=samples.filter(r=>r.article_feedback.counts.some(n=>typeof n==="number"&&n<Number(r.measured))).length;const over=samples.filter(r=>r.article_feedback.counts.some(n=>typeof n==="number"&&n>Number(r.measured))).length;corrections=samples.filter(r=>r.article_feedback.counts.some(n=>typeof n==="number"&&n!==Number(r.measured))).length;if(under)hint+=" En recuentos previos de mercancía comparable se omitieron bultos: revisa los límites, filas posteriores y capas parcialmente visibles sin extrapolar ocultos.";if(over)hint+=" En recuentos previos hubo duplicados: revisa que no cuentes dos caras de una misma caja.";}}catch{}}
          if(!active())return;
          const countMaterial=article?.unit==="sacos"?"sacos":kind;
          const request=async(method)=>invoke(api,"sg10-aguacatin",{workspace,mode:"imagen",text:"Cuenta exclusivamente "+countMaterial+" visibles, "+method+". Cuenta cada objeto físico una sola vez. No cuentes etiquetas, huecos, listones ni caras distintas de la misma caja. No extrapoles cajas ocultas. Si no puedes distinguirlas, devuelve cantidad null y explica por qué. Detalla subtotales por filas o capas. Además identifica la fruta o verdura visible, sin inventar variedad ni calibre y sin usar el pedido como prueba. Si hay productos diferentes, responde MIXTO; si no es posible distinguirlo, DESCONOCIDO. Empieza el campo respuesta con una línea PRODUCTO: seguida solo del nombre genérico del producto o MIXTO/DESCONOCIDO, luego un salto de línea y los detalles del recuento."+hint,image});
          feedback.textContent="Primer recuento: filas y capas…";
          const a=await request("de arriba hacia abajo, separando las filas y capas");
          if(!active())return;
          feedback.textContent="Segundo recuento independiente: de derecha a izquierda…";
          const b=await request("de abajo hacia arriba y de derecha a izquierda, agrupando sin solapamientos");
          if(!active())return;
          const labels=await barcode, photoHash=await digest(photo);
          if(!active())return;
          hash=photoHash;analyzedFile=photo;
          const aCount=amount(a.cantidad,kind),bCount=amount(b.cantidad,kind);
          values.labels.value=[...new Set([...labels.map(x=>x.rawValue),...(Array.isArray(a.etiquetas)?a.etiquetas:[]),...(Array.isArray(b.etiquetas)?b.etiquetas:[])].filter(x=>typeof x==="string"))].join(", ").slice(0,300);
          const agreed=aCount!==null&&aCount===bCount;
          const pa=detectedProduct(a),pb=detectedProduct(b),same=pa&&pb&&normalized(pa)===normalized(pb);
          observations={counts:[aCount,bCount],detected:[pa,pb],details:[String(a.respuesta||"").slice(0,1400),String(b.respuesta||"").slice(0,1400)]};
          productFeedback.textContent=same?"Producto probable: "+pa+". Confirma o corrige.":pa||pb?"Identificación no concluyente: "+(pa||"desconocido")+" / "+(pb||"desconocido")+". Indica el producto manualmente.":"Producto no identificado o mercancía mixta. Indica el producto manualmente.";
          if(same&&!productBefore.trim()&&values.profileProduct.value===productBefore)values.profileProduct.value=pa;
          const title=document.createElement("strong");
          title.textContent=agreed?"Ambos análisis coinciden: "+aCount+" visibles. Estimación, no certificación.":"Recuento no fiable: "+(aCount??"indeterminado")+" / "+(bCount??"indeterminado")+". Revisa físicamente o toma otra foto.";
          const detail=document.createElement("details"), summary=document.createElement("summary");summary.textContent="Ver los dos análisis";
          const first=document.createElement("p"),second=document.createElement("p");first.textContent="Análisis 1: "+(a.respuesta||"Sin detalle");second.textContent="Análisis 2: "+(b.respuesta||"Sin detalle");detail.append(summary,first,second);
          feedback.replaceChildren(title,detail);
          if(agreed)values.counted.value=String(aCount);
          if(article&&samples.length){const note=document.createElement("p");note.textContent="Aprendizaje previo de este artículo: "+samples.length+" recuentos con IA, "+corrections+" con diferencias frente al total físico."+(corrections?" Se han aplicado avisos de revisión aprendidos.":"");feedback.append(note);}
          if(!article&&!training&&client&&!values.expected.value){
            try{const expected=await expectedCount(client,day,kind);if(active()&&expected!==null&&!values.expected.value)values.expected.value=String(expected);}catch{if(active()){const note=document.createElement("p");note.textContent="No se pudo consultar el esperado.";feedback.append(note);}}
          }
          if(active()){values.confirmed.checked=false;compare();if(training)form.dispatchEvent(new Event("change"));}
        }finally{bitmap.close();}
      }catch(error){if(active())feedback.textContent=error.message+" Repite la foto o verifica físicamente el total antes de guardar.";}
      finally{analyze.disabled=false;analyzing=false;}
    };
    form.onsubmit=async(event)=>{
      event.preventDefault();
      if(context!==scope()||analyzing)return;
      individual.stop();
      const photo=selectedPhoto,kind=values.kind.value,measured=amount(validNumber(values.counted.value),kind),expected=validNumber(values.expected.value);
      const message=form.querySelector("[data-save]");
      const mode=individual.mode.value;
      if(mode!=="ia"&&(!individual.valid||measured!==individual.count))return message.textContent="Completa el recuento individual antes de guardar.";
      if(mode==="serie"&&kind==="pales")return message.textContent="El escaneo individual cuenta unidades completas. Para medio palet utiliza el recuento físico.";
      if(mode!=="ia"&&kind==="pales"&&measured!==individual.count)return message.textContent="Para fracciones de palet utiliza el recuento físico.";
      if(!photo||photo.size>16_000_000||measured===null||!values.confirmed.checked)return message.textContent="Comprueba físicamente la mercancía, indica una cantidad válida y confirma la casilla.";
      const current=revision,company=values.company.value,day=values.date.value,labels=mode==="serie"?individual.labels:[...new Set(values.labels.value.split(",").map(x=>x.trim()).filter(Boolean))];
      const readProfile=()=>values.learnPallet.checked?{product:values.profileProduct.value.trim(),supplier:/^todos$/i.test(values.profileSupplier.value.trim())?"":values.profileSupplier.value.trim(),unit:values.profileUnit.value,base:values.profileBase.value,capacity:measured,packaging:values.profilePackaging.value.trim(),perLayer:Number(values.profileLayer.value)||null,layers:Number(values.profileLayers.value)||null}:null;
      const profile=readProfile();
      if(profile&&(!profile.product||!Number.isSafeInteger(measured)||measured<1||kind==="pales"||(kind==="cajas"&&profile.unit!=="cajas")))return message.textContent="Para aprender indica el producto y cuenta las cajas o sacos de un único palet completo.";
      if(profile?.perLayer&&profile?.layers&&profile.perLayer*profile.layers!==measured)return message.textContent="Las cajas por capa × capas deben coincidir con el recuento real; corrige o deja estos campos vacíos.";
      if(training&&!canTrainPallet())return message.textContent="No tienes permiso para enseñar formatos de palets.";
      const profileSnapshot=JSON.stringify(profile);
      const confirmedProduct=values.profileProduct.value.trim();
      if(article&&!confirmedProduct)return message.textContent="Confirma o corrige el nombre del producto.";
      const articleFeedback=article?{source:article.source,record_id:article.id,ordered_product:articleProduct,product:confirmedProduct,product_key:normalized(confirmedProduct),unit:article.unit,supplier:String(item.supplier||"").slice(0,120),mode,counts:observations?.counts||[],detected:observations?.detected||[],details:observations?.details||[]}:null;
      event.submitter.disabled=true;
      try{
        const {api,workspace}=state();
        const originalHash=analyzedFile===photo&&hash?hash:await digest(photo);
        const photoHash=originalHash;
        if(current!==revision||!dialog.open||context!==scope()||photo!==selectedPhoto||company!==values.company.value||day!==values.date.value||kind!==values.kind.value||measured!==amount(validNumber(values.counted.value),kind)||!values.confirmed.checked||mode!==individual.mode.value||(mode!=="ia"&&(!individual.valid||measured!==individual.count))||(mode==="serie"&&JSON.stringify(labels)!==JSON.stringify(individual.labels)))throw Error("El recuento cambió; vuelve a verificarlo.");
        if(JSON.stringify(readProfile())!==profileSnapshot)throw Error("El formato del palet cambió; vuelve a verificarlo.");
        if(article&&confirmedProduct!==values.profileProduct.value.trim())throw Error("El producto cambió; vuelve a verificarlo.");
        const {error}=await api.from("sg10_camera_counts").insert({workspace_id:workspace,client_id:company,day,kind,measured,expected:Number.isFinite(expected)?expected:null,image_hash:photoHash,barcode_labels:labels,pallet_profile:profile,...(articleFeedback?{article_feedback:articleFeedback}:{})});
        if(error?.code==="23505")throw Error("Esta misma fotografía ya tiene un recuento confirmado para este cliente y fecha.");
        if(error)throw error;
        values.confirmed.checked=false;message.textContent=profile?"Recuento guardado. Capacidad aprendida: "+measured+" "+profile.unit+" por palet "+profile.base+".":article?"Recuento guardado como ejemplo del artículo. "+(measured===expected?"Coincide con lo pedido.":measured<expected?"Faltan "+(expected-measured)+" "+article.unit+".":"Sobran "+(measured-expected)+" "+article.unit+"."):"Recuento verificado y registrado.";
        if(profile)window.sgTransportInvalidate?.();
      }catch(error){message.textContent=error.message;}
      finally{event.submitter.disabled=false;}
    };
    if(!training)void startCamera();
  }

  function invoiceView() {
    return (window.sg10CanUseInvoiceFolder?.() ? '<p><button class="secondary" onclick="sg10InvoiceApproval=false;render()">‹ Volver a Facturas</button></p>' : '')
      + '<div class="card"><h2>Revisar facturas</h2><div class="sg10-tools">'
      + '<label>Fecha de factura<input type="date" id="sg10InvoiceDate" value="' + esc(invoiceDay) + '" onchange="sg10Ops(\'invoiceDate\',this.value)"></label>'
      + (roleOwner() ? '<button onclick="sg10Ops(\'importInvoices\',this)">Buscar nuevas facturas en Gmail</button>' : '')
      + '<button onclick="sg10Ops(\'loadInvoices\')">Actualizar</button></div><p id="sg10InvoiceStatus" role="status">'
      + esc(invoiceError || "Se muestran las incidencias verificadas de los últimos 30 días. Elige una fecha para consultar otro día.")
      + '</p><div id="sg10InvoiceBalances"></div><div id="sg10InvoiceList"></div></div>';
  }
  async function loadInvoices() {
    const context=scope();
    if (invoiceOwner!==context) { invoiceOwner=context; invoiceRows=[]; reviewMap=new Map(); }
    const {api,workspace}=state();
    const selected=invoiceDay;
    const fallback=new Date(today()+"T00:00:00Z");
    fallback.setUTCDate(fallback.getUTCDate()-29);
    const panel=document.getElementById("sg10InvoiceList");
    const [incidents,recent,balances]=await Promise.all([
      api.rpc("sg10_invoice_findings",{space:workspace,from_day:selected||fallback.toISOString().slice(0,10),to_day:selected||today()}),
      api.from("sg_invoices").select("*").eq("workspace_id",workspace).order("created_at",{ascending:false}).limit(100),
      api.from("sg10_invoice_balances").select("id,invoice_number,customer_name,day,gross,credit,net").eq("workspace_id",workspace)
        .gt("credit",0).order("day",{ascending:false}).limit(50),
    ]);
    if (context!==scope()||selected!==invoiceDay||!panel?.isConnected) return;
    if (incidents.error || recent.error || balances.error) throw incidents.error ?? recent.error ?? balances.error;
    const rows=new Map(recent.data.map(row=>[row.id,row]));
    const extra=[...incidents.data.map(row=>row.id),target].filter(id=>id&&!rows.has(id));
    for (let offset=0;offset<extra.length;offset+=50) {
      const {data,error}=await api.from("sg_invoices").select("*").eq("workspace_id",workspace).in("id",extra.slice(offset,offset+50));
      if(error)throw error;
      for(const row of data) rows.set(row.id,row);
    }
    if (context!==scope()||selected!==invoiceDay||!panel.isConnected) return;
    invoiceRows=[...rows.values()].sort((a,b)=>String(b.invoice_data.fecha).localeCompare(String(a.invoice_data.fecha)));
    reviewMap=new Map(incidents.data.map(row=>[row.id,row.findings]));
    const summary=document.getElementById("sg10InvoiceBalances");
    if(summary)summary.innerHTML=balances.data.length?'<h3>Facturas con abonos descontados</h3>'+balances.data.map(row=>
      '<p>'+esc(row.customer_name)+' · '+esc(row.invoice_number)+' · '+esc(formatting.format(row.gross))
      +' − '+esc(formatting.format(row.credit))+' = <strong>'+esc(formatting.format(row.net))+'</strong></p>').join(""):"";
    const pending = [];
    const history = [];
    for (const row of invoiceRows) {
      const findings=reviewMap.get(row.id)??[];
      const x=row.invoice_data;
      const needsReview = findings.length>0;
      const label = row.approved_at ? "Aprobada" : needsReview ? "Pendiente de revisión" : "En historial";
      const markup = '<div class="item" data-invoice="' + esc(row.id) + '"><b>' + (x.tipo==="abono" ? "Abono · " : "")+esc(row.invoice_number || "Sin número")
        + '</b> · ' + esc(row.customer_name || "Cliente por identificar") + '<p>' + esc(x.fecha) + ' · ' + esc(x.proveedor)
        + ' · ' + esc(label) + '</p><p>' + esc(x.total==null ? "Sin importe" : formatting.format(x.total))
        + '</p>' + (findings.length ? '<ul>' + findings.map(item=>'<li>'+esc(item)+'</li>').join("")+'</ul>' : '')
        + '<button onclick="sg10Ops(\'reviewInvoice\',this.closest(\'[data-invoice]\').dataset.invoice)">Ver PDF'
        + (needsReview && roleOwner() ? ' y revisar' : '') + '</button></div>';
      (needsReview ? pending : history).push(markup);
    }
    panel.innerHTML = '<h3>Incidencias verificadas</h3>'
      + (pending.length ? pending.join("") : "<p>Sin incidencias verificadas para este periodo.</p>")
      + (history.length ? '<details><summary>Historial reciente</summary>'+history.join("")+'</details>' : "");
    const open=target&&panel.querySelector('[data-invoice="'+CSS.escape(target)+'"]');
    if(open) { const section=open.closest("details"); if(section)section.open=true; open.classList.add("sg10-highlight");open.scrollIntoView({block:"center"});target=""; }
  }

  async function setInvoiceDate(value) {
    invoiceDay=value;
    await loadInvoices();
  }

  async function importInvoices(button) {
    if (!roleOwner() || importing) return;
    importing=true;
    button.disabled=true;
    const feedback=document.getElementById("sg10InvoiceStatus");
    const {api,workspace}=state();
    feedback.textContent="Solicitando sincronización…";
    try {
      const {error}=await api.rpc("sg10_request_gmail_sync",{space:workspace});
      if(error)throw error;
      feedback.textContent="Sincronización solicitada. Los documentos aparecerán al terminar la importación.";
    }catch(error){feedback.textContent=error.message;}
    finally{importing=false;button.disabled=false;}
  }

  async function showInvoicePdf(row, section, dialog) {
    const notice = section.querySelector("[data-original-status]");
    if (!/^[0-9a-f]{64}$/.test(row.sg10_pdf_hash ?? "")) {
      notice.textContent = "El PDF original no está disponible para esta factura.";
      return;
    }
    const { api, workspace } = state();
    const storage = api.storage.from("sg10-facturas-originales");
    const { data, error } = await storage.createSignedUrl(workspace + "/" + row.sg10_pdf_hash + ".pdf", 300);
    if (!dialog.open) return;
    if (error || !data?.signedUrl) {
      notice.textContent = "El PDF original de esta factura todavía no está disponible.";
      return;
    }
    const source = document.createElement("a");
    source.href = data.signedUrl;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    source.textContent = "Abrir PDF original";
    section.append(source);
    let documentTask;
    dialog.addEventListener("close", () => { documentTask?.destroy().catch(() => {}); }, {once:true});
    try {
      const cdn = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/";
      const pdfjs = await import(cdn + "pdf.mjs");
      if (!dialog.open) return;
      pdfjs.GlobalWorkerOptions.workerSrc = cdn + "pdf.worker.mjs";
      documentTask = pdfjs.getDocument({ url:data.signedUrl, isEvalSupported:false, enableXfa:false });
      const pdf = await documentTask.promise;
      if (!dialog.open) return;
      const canvas = section.querySelector("canvas");
      const controls = section.querySelector("[data-pdf-controls]");
      const previous = controls.querySelector("[data-prev]");
      const next = controls.querySelector("[data-next]");
      let current = 1;
      async function renderPage(number) {
        previous.disabled = next.disabled = true;
        try {
          const page = await pdf.getPage(number);
          if (!dialog.open) return;
          const width = Math.max(200, section.clientWidth - 4);
          const resolution = Math.min(devicePixelRatio || 1, 2);
          const viewport = page.getViewport({scale: Math.min(width / page.getViewport({scale:1}).width, 1.6) * resolution});
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          await page.render({canvasContext:canvas.getContext("2d"),viewport}).promise;
          current = number;
          notice.textContent = "Página " + number + " de " + pdf.numPages;
          canvas.hidden = false;
        } finally {
          previous.disabled = current <= 1;
          next.disabled = current >= pdf.numPages;
        }
      }
      const show = (number) => renderPage(number).catch(() => {
        if(dialog.open) notice.textContent = "No se pudo mostrar la página. Abre el PDF original.";
      });
      previous.onclick = () => show(current - 1);
      next.onclick = () => show(current + 1);
      controls.hidden = pdf.numPages < 2;
      await show(1);
    } catch {
      if (dialog.open) notice.textContent = "La vista previa no está disponible. Puedes abrir el PDF original.";
    }
  }

  function invoiceObservationBox(row, editable) {
    const box = document.createElement("section");
    box.className = "sg10-invoice-observations";
    box.innerHTML = '<h3>Observaciones</h3><textarea aria-label="Observaciones" rows="3" maxlength="2000" placeholder="Añadir observaciones…"></textarea>';
    const field = box.querySelector("textarea");
    field.value = row.invoice_data.observaciones ?? "";
    field.readOnly = !editable;
    const findings = reviewMap.get(row.id) ?? [];
    if (findings.length) {
      const list = document.createElement("ul");
      for (const finding of findings) {
        const item = document.createElement("li");
        item.textContent = finding;
        list.append(item);
      }
      box.append(list);
    }
    if(editable){
      const save = document.createElement("button");
      save.type = "button";
      save.textContent = "Guardar observaciones";
      const feedback = document.createElement("p");
      feedback.setAttribute("role","status");
      save.onclick=async()=>{
        const notes = field.value.trim();
        save.disabled=true;
        try {
          const {api,workspace}=state();
          const {data,error}=await api.rpc("sg10_save_invoice_observations",{
            p_workspace:workspace,p_invoice:row.id,p_notes:notes,p_previous:row.invoice_data.observaciones??"",
          });
          if(error||!data)throw error??Error("Las observaciones cambiaron. Vuelve a abrir la factura.");
          row.invoice_data.observaciones=notes;
          feedback.textContent="Observaciones guardadas.";
        }catch(error){feedback.textContent=error.message;}
        finally{save.disabled=false;}
      };
      box.append(save,feedback);
    }
    return box;
  }

  // Opens one invoice from the Facturas list, where only the summary has been read.
  async function openInvoice(id) {
    const {api,workspace}=state(),context=scope();
    if(invoiceOwner!==context){invoiceOwner=context;invoiceRows=[];reviewMap=new Map();}
    const {data:row,error}=await api.from("sg_invoices").select("*").eq("workspace_id",workspace).eq("id",id).maybeSingle();
    if(error||!row)throw error??Error("No se ha encontrado la factura.");
    const found=new Map(invoiceRows.map(item=>[item.id,item]));
    if(row.invoice_data.tipo==="abono"){
      // A credit note is approved against its original invoice: the approved ones of the same supplier are offered.
      const originals=await api.from("sg_invoices").select("*").eq("workspace_id",workspace).not("approved_at","is",null)
        .eq("invoice_data->>proveedor",row.invoice_data.proveedor??"").order("created_at",{ascending:false}).limit(100);
      if(originals.error)throw originals.error;
      for(const item of originals.data)found.set(item.id,item);
    }
    if(context!==scope())return;
    found.set(row.id,row);
    invoiceRows=[...found.values()];
    reviewInvoice(id);
  }

  function reviewInvoice(id) {
    const row=invoiceRows.find(item=>item.id===id);
    if(!row)return;
    const x=row.invoice_data;
    const editable=roleOwner(), context=scope();
    const dialog=openDialog("Revisión de factura");
    const form=document.createElement("form");
    const lines=Array.isArray(x.lineas)?x.lineas:[];
    const candidates=invoiceRows.filter(item=>item.id!==id&&item.approved_at&&item.invoice_data.tipo==="factura");
    const suggested=candidates.filter(item=>normalized(item.invoice_number)===normalized(x.numero_original)
      && normalized(item.invoice_data.cif_proveedor)===normalized(x.cif_proveedor)&&item.invoice_data.client_id===x.client_id);
    const original=row.sg10_original_id??(suggested.length===1?suggested[0].id:null);
    const selector=x.tipo==="abono"?'<label>Factura original <select name="original"><option value="">Seleccionar factura aprobada</option>'
      +candidates.map(item=>'<option value="'+esc(item.id)+'"'+(item.id===original?' selected':'')+'>'
      +esc([item.invoice_number,item.customer_name,item.invoice_data.fecha,item.invoice_data.proveedor].join(" · "))+'</option>').join("")
      +'</select></label>':"";
    form.innerHTML='<label>Empresa <select name="company"><option value="">Seleccionar</option>'+renderOptions(state().records.clients,x.client_id)+'</select></label>'
      + selector + '<div class="grid"><label>Número <input name="invoice" value="'+esc(row.invoice_number)+'"></label>'
      + '<label>Fecha <input name="day" type="date" value="'+esc(x.fecha)+'"></label>'
      + '<label>Asentador <input name="supplier" value="'+esc(x.proveedor)+'"></label>'
      + '<label>CIF del asentador <input name="tax" value="'+esc(x.cif_proveedor)+'"></label>'
      + '<label>Importe <input name="total" inputmode="decimal" value="'+esc(x.total)+'"></label></div>'
      + lines.map(line=>'<fieldset><label>Producto <input name="product" value="'+esc(line.producto)+'"></label>'
        + '<div class="grid"><label>Bultos <input name="boxes" inputmode="decimal" value="'+esc(line.bultos??line.cajas)+'"></label>'
        + '<label>Kilos <input name="kg" inputmode="decimal" value="'+esc(line.kilos_netos)+'"></label>'
        + '<label>Precio <input name="price" inputmode="decimal" value="'+esc(line.precio)+'"></label></div></fieldset>').join("")
      + (editable?'<label class="sg10-check"><input type="checkbox" name="visible"'+(x.visible_cliente?" checked":"")+'> Publicar para la empresa al aprobar</label>'
        + '<button name="mode" value="save">Guardar correcciones</button> <button name="mode" value="approve">Aprobar</button>'
        + '<p data-review role="status"></p>':'');
    const content = dialog.querySelector("[data-content]");
    const originalPdf = document.createElement("section");
    originalPdf.className = "sg10-invoice-pdf";
    originalPdf.innerHTML = '<div role="status" data-original-status>Cargando PDF original…</div>'
      + '<canvas aria-label="Imagen de la factura original" hidden></canvas>'
      + '<div data-pdf-controls class="sg10-tools" hidden><button type="button" data-prev>Página anterior</button>'
      + '<button type="button" data-next>Página siguiente</button></div>';
    const fields = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = editable ? "Revisar o corregir los datos extraídos" : "Ver los datos extraídos";
    fields.append(summary,form);
    content.append(originalPdf,invoiceObservationBox(row,editable),fields);
    void showInvoicePdf(row,originalPdf,dialog).catch(() => {
      originalPdf.querySelector("[data-original-status]").textContent = "No se pudo cargar el PDF original.";
    });
    if(!editable) { for(const field of form.elements)field.disabled=true;return; }
    form.onsubmit=async(event)=>{
      event.preventDefault();
      if(context!==scope()||!roleOwner())return;
      const feedback=form.querySelector("[data-review]");
      const value=(key)=>form.elements[key].value.trim();
      let total;
      const decimal=(input)=>{
        const raw=input.trim();
        if(!raw)return null;
        const result=Number(raw.replace(",","."));
        if(!/^-?\d+(?:[,.]\d{1,4})?$/.test(raw)||!Number.isFinite(result))throw Error("Usa números válidos en las líneas y el importe.");
        return result;
      };
      let edited;
      try {
        total=decimal(value("total"));
        edited=[...form.querySelectorAll("fieldset")].map((field,index)=>{
          const get=(name)=>field.querySelector('[name="'+name+'"]').value;
          return {...lines[index],producto:get("product").trim(),bultos:decimal(get("boxes")),cajas:decimal(get("boxes")),kilos_netos:decimal(get("kg")),precio:decimal(get("price"))};
        });
      }catch(error){return feedback.textContent=error.message;}
      const company=state().records.clients.find(c=>c.id===value("company"));
      const doc={...x,client_id:company?.id??null,cliente:company?.data.name??x.cliente,
        proveedor:value("supplier"),cif_proveedor:value("tax"),numero:value("invoice"),fecha:value("day"),total,lineas:edited};
      const approve=event.submitter.value==="approve";
      if(approve&&(!company||!invoiceKey(doc)||!edited.length||edited.some(line=>!line.producto)||!number(total)))
        return feedback.textContent="Antes de aprobar verifica empresa, número, fecha, CIF, importe y líneas.";
      const originalId=form.elements.original?.value||null;
      if(approve&&doc.tipo==="abono"&&!originalId)return feedback.textContent="Selecciona primero la factura original.";
      const findings=reviewMap.get(row.id)??[];
      if(approve&&!confirm((findings.length ? findings.join("\n")+"\n\n":"")+"¿Confirmas la aprobación tras revisar los datos?"))return;
      const fields={invoice_number:doc.numero||null,customer_name:doc.cliente||"",sg10_fiscal_key:invoiceKey(doc),
        invoice_data:{...doc,visible_cliente:approve&&form.elements.visible.checked},original_id:originalId,
        status:approve?"approved":"pending",approved_by:approve?state().user.id:null,approved_at:approve?new Date().toISOString():null};
      event.submitter.disabled=true;
      try {
        const {data,error}=await state().api.rpc("sg10_invoice_review",{space:state().workspace,invoice_id:id,
          old_data:row.invoice_data,old_status:row.status,fields});
        if(error||!data)throw error??Error("La factura cambió. Abre la versión actual antes de revisar.");
        dialog.close();
        window.dispatchEvent(new Event("sg10-invoice-saved"));
        await loadInvoices();
      }catch(error){feedback.textContent=error.message;}
      finally{event.submitter.disabled=false;}
    };
  }

  function settingsView() {
    return '<div class="card"><h2>Zona Clientes</h2><div class="sg10-tools"><button onclick="go(\'galeria\')">Gestionar fotografías</button>'
      + (roleOwner()?'<button onclick="sg10Ops(\'previewClients\')">Ver Zona Clientes</button><button onclick="sg10Ops(\'clients\')">Gestionar accesos por empresa</button><button onclick="sg10Ops(\'rules\')">Tarifas, pesos e identificación fiscal</button><button onclick="sg10Ops(\'trainPallet\')">📷 Enseñar a la IA · palets</button>':'')
      + '</div></div>';
  }

  function previewClients() {
    if (!roleOwner()) return;
    const { workspace, records } = state();
    const dialog = openDialog("Zona Clientes · Solo lectura");
    const content = dialog.querySelector("[data-content]");
    if (!records.clients.length) {
      content.textContent = "Todavía no hay empresas para consultar.";
      return;
    }
    const form = document.createElement("form");
    form.innerHTML = '<label>Empresa <select name="company" required><option value="">Elige una empresa</option>'
      + renderOptions(records.clients) + '</select></label><div class="sg10-tools"><button type="submit">Ver Zona Clientes</button>'
      + '<button type="button" data-whatsapp>Invitar por WhatsApp</button></div><p data-status role="status"></p>';
    content.append(form);
    const message = form.querySelector("[data-status]");
    setupClientWhatsApp(form,message);
    form.elements.company.onchange = () => {message.textContent = "";};
    form.onsubmit = (event) => {
      event.preventDefault();
      if (!roleOwner() || state().workspace !== workspace || form.elements.company.disabled) return;
      const target = new URL("./portal.html",location.href);
      target.searchParams.set("vista",form.elements.company.value);
      target.searchParams.set("empresa",workspace);
      location.assign(target.href);
    };
  }
  function setupClientWhatsApp(form,message) {
    const companyField = form.elements.company;
    const button = form.querySelector("[data-whatsapp]");
    button.onclick = async () => {
      if (!roleOwner() || !companyField.reportValidity()) return;
      const {api,workspace} = state();
      const company = companyField.value;
      button.disabled = true;
      companyField.disabled = true;
      try {
        await prepareWhatsAppInvite(api,workspace,null,company,message,state().records.clients.find(row => row.id === company)?.data?.phone);
      } catch (error) {
        message.textContent = error.message;
      } finally {
        companyField.disabled = false;
        button.disabled = false;
      }
    };
  }

  // One tap from the customer's card: the message is ready and, with a phone saved, so is the chat.
  async function inviteClient(id) {
    if (!roleOwner()) return;
    const {api,workspace,records} = state(), row = records.clients.find(item => item.id === id);
    if (!row) return;
    const dialog = openDialog("Invitar a " + (row.data?.name || "cliente")), message = document.createElement("div");
    message.setAttribute("role","status");
    dialog.querySelector("[data-content]").append(message);
    try { await prepareWhatsAppInvite(api,workspace,null,id,message,row.data?.phone); }
    catch (error) { message.textContent = error.message; }
  }

  function clientForm() {
    if(!roleOwner())return;
    const dialog=openDialog("Accesos de la empresa");
    const content=dialog.querySelector("[data-content]");
    content.innerHTML='<form><label>Empresa <select name="company" required><option value="">Seleccionar</option>'+renderOptions(state().records.clients)
      + '</select></label><label>Correo individual <input name="email" type="email" required></label><button>Invitar por correo</button> '
      + '<button type="button" data-whatsapp>Invitar por WhatsApp</button></form>'
      + '<p data-status role="status"></p><div data-members></div>';
    const form=content.querySelector("form");
    const message=content.querySelector("[data-status]");
    const members=content.querySelector("[data-members]");
    const access=(action,additional={})=>invoke(state().api,"sg10-client-admin",{workspace_id:state().workspace,
      client_id:form.elements.company.value,action,...additional});
    async function membersList(){
      const company=form.elements.company.value;
      members.replaceChildren();
      if(!company)return;
      try{
        const {users}=await access("list");
        if(form.elements.company.value!==company)return;
        for(const record of users){
          const line=document.createElement("p");
          line.textContent=(record.email??"Cuenta sin correo")+" ";
          const remove=document.createElement("button");
          remove.type="button";remove.textContent="Quitar acceso";remove.className="danger";
          remove.onclick=async()=>{
            if(form.elements.company.value!==company||!confirm("¿Quitar a esta persona el acceso a la empresa?"))return;
            try{await access("remove",{user_id:record.user_id});await membersList();}catch(error){message.textContent=error.message;}
          };
          line.append(remove);members.append(line);
        }
      }catch(error){message.textContent=error.message;}
    }
    form.elements.company.onchange=()=>{
      message.textContent="";
      void membersList();
    };
    setupClientWhatsApp(form,message);
    form.onsubmit=async event=>{
      event.preventDefault();
      if(form.elements.company.disabled)return;
      const email=form.elements.email.value.trim();
      if(!confirm("¿Autorizar el acceso de "+email+" a la empresa seleccionada?"))return;
      event.submitter.disabled=true;form.elements.company.disabled=true;
      try{
        const result=await access("invite",{email});
        message.textContent=result.invited?"Invitación enviada.":"Cuenta vinculada a esta empresa.";
        form.elements.email.value="";
        await membersList();
      }catch(error){message.textContent=error.message;}
      finally{event.submitter.disabled=false;form.elements.company.disabled=false;}
    };
  }

  function ruleForm() {
    if(!roleOwner())return;
    const {records}=state();
    const dialog=openDialog("Tarifas, pesos e identificación fiscal");
    const content=dialog.querySelector("[data-content]");
    content.innerHTML='<form><label>Cliente <select name="company" required><option value="">Seleccionar</option>'+renderOptions(records.clients)
      + '</select></label><label>CIF/NIF <input name="tax" maxlength="24"></label>'
      + '<label>Otros nombres en las facturas (uno por línea)<textarea name="aliases" rows="3" maxlength="1000"></textarea></label><div data-rules></div><button type="button" data-add>Añadir regla</button> <button>Guardar reglas</button><p role="status"></p></form>';
    const form=content.querySelector("form");
    const rules=form.querySelector("[data-rules]");
    const feedback=form.querySelector("[role=status]");
    let stamp;
    const add=(row={})=>{
      const element=document.createElement("fieldset");
      element.innerHTML='<label>Producto (nombre exacto)<input name="product" required maxlength="120" value="'+esc(row.product)
        + '"></label><label>Tarifa €/kg <input name="rate" inputmode="decimal" value="'+esc(row.rate)
        + '"></label><label>Kg fijos por caja <input name="weight" inputmode="decimal" value="'+esc(row.weight)
        + '"></label><button type="button">Quitar regla</button>';
      element.querySelector("button").onclick=()=>element.remove();rules.append(element);
    };
    form.querySelector("[data-add]").onclick=()=>add();
    form.elements.company.onchange=()=>{
      rules.replaceChildren();feedback.textContent="";
      const row=records.clients.find(row=>row.id===form.elements.company.value);
      stamp=row?.updated_at;
      form.elements.tax.value=row?.data.cif??row?.data.nif??"";
      form.elements.aliases.value=(row?.data.invoiceAliases??[]).join("\n");
      (row?.data.sg10Rules??[]).forEach(add);
    };
    form.onsubmit=async event=>{
      event.preventDefault();
      const {api,workspace,records}=state();
      const id=form.elements.company.value;
      const row=records.clients.find(row=>row.id===id);
      if(!row||!stamp)return;
      const tax=form.elements.tax.value.trim();
      const aliases=[...new Set(form.elements.aliases.value.split("\n").map(value=>value.trim()).filter(Boolean))];
      const list=[...rules.querySelectorAll("fieldset")].map(field=>{
        const get=(key)=>field.querySelector('[name="'+key+'"]').value.trim();
        return {product:get("product"),rate:get("rate")?validNumber(get("rate")):null,weight:get("weight")?validNumber(get("weight")):null};
      });
      if(list.some(item=>!item.product||(item.rate===null&&item.weight===null)||(item.rate!==null&&(!number(item.rate)||item.rate>9))
        ||(item.weight!==null&&(!number(item.weight)||item.weight<=0)))||new Set(list.map(item=>canonicalProduct(item.product))).size!==list.length)
        return feedback.textContent="Revisa los valores y deja una sola regla por producto.";
      event.submitter.disabled=true;
      try{
        const {data,error}=await api.from("sg_clients").update({data:{...row.data,cif:tax,invoiceAliases:aliases,sg10Rules:list}}).eq("workspace_id",workspace).eq("id",id)
          .eq("updated_at",stamp).select("id,data,updated_at");
        if(error||!data?.length)throw error??Error("El cliente cambió. Vuelve a abrirlo.");
        Object.assign(row,data[0]);stamp=row.updated_at;
        feedback.textContent="Reglas sincronizadas.";
      }catch(error){feedback.textContent=error.message;}
      finally{event.submitter.disabled=false;}
    };
  }

  function configureRate(client,product) {
    const rows=state().records.clients.filter(({data})=>normalized(data.name)===normalized(client));
    if(rows.length!==1 || /\bcotelo\b/.test(normalized(client)))return null;
    return (rows[0].data.sg10Rules??[]).find(item=>canonicalProduct(item.product)===canonicalProduct(product))?.rate??null;
  }
  function splitPalletsRemaining(orderId) {
    const {records}=state();
    const order=records.orders.find(row=>row.id===orderId);
    if(!order||order.data.quantityUnit!=="pales"||["Cancelado","Anulado"].includes(order.data.status))return 0;
    const used=records.purchases.filter(row=>row.data.orderId===orderId&&!["Anulado","Cancelado"].includes(row.data.status))
      .reduce((total,row)=>total+(Number(row.data.sgBoughtPallets)||0),0);
    return Math.max(0,(Number(order.data.boxes)||0)-used);
  }
  function splitPurchase(orderId) {
    const {records,api,workspace}=state();
    const order=records.orders.find(row=>row.id===orderId);
    if(!order||order.data.quantityUnit!=="pales"||["Cancelado","Anulado"].includes(order.data.status))
      return toast("Selecciona un pedido activo en palés.");
    const pending=splitPalletsRemaining(orderId);
    if(pending<=0)return toast("Este pedido ya tiene todos sus palés asignados.");
    const dialog=openDialog("Repartir entre puestos");
    const root=dialog.querySelector("[data-content]");
    const context=scope();
    root.innerHTML='<p><b>'+esc([order.data.product,order.data.variety].filter(Boolean).join(" "))+'</b> · Pendientes: '
      +esc(formatPallets(pending))+' palés</p><form><div data-lines></div><div class="sg10-tools"><button type="button" data-add>Añadir puesto</button>'
      +'<button type="submit" class="primary">Guardar reparto</button></div><p role="status" aria-live="polite"></p></form>';
    const form=root.querySelector("form");
    form.noValidate=true;
    const lines=form.querySelector("[data-lines]");
    const feedback=form.querySelector("[role=status]");
    let request=crypto.randomUUID();
    form.oninput=()=>{request=crypto.randomUUID();};
    function add(){
      if(lines.children.length>=12)return;
      const row=document.createElement("fieldset");
      row.innerHTML='<legend>Puesto</legend><label>Nombre <input name="supplier" required maxlength="160"></label>'
        +'<div class="grid"><label>Palés <input name="amount" inputmode="decimal" required placeholder="1, ½, 2½"></label>'
        +'<label>Precio <input name="price" inputmode="decimal"></label><label>Unidad del precio <select name="unit"><option value="kg">€/kg</option>'
        +'<option value="caja">€/caja</option><option value="pale">€/palé</option></select></label></div>'
        +'<details><summary>Bultos y peso</summary><div class="grid"><label>Bultos reales <input name="boxes" inputmode="decimal"></label>'
        +'<label>Kilos netos <input name="kg" inputmode="decimal"></label></div></details>'
        +'<div class="sg10-tools"><button type="button" data-half>½ palé</button><button type="button" data-remove>Quitar puesto</button></div>';
      row.querySelector("[data-half]").onclick=()=>{
        row.querySelector('[name="amount"]').value="½";request=crypto.randomUUID();
      };
      row.querySelector("[data-remove]").onclick=()=>{row.remove();request=crypto.randomUUID();};
      lines.append(row);request=crypto.randomUUID();
    }
    add();form.querySelector("[data-add]").onclick=add;
    const rest=window.sg10RestToDrop?.(orderId)||0;
    if(rest>0){
      const drop=document.createElement("button");
      drop.type="button";drop.className="danger";drop.dataset.dropRest="";
      drop.textContent="No echar el resto ("+formatPallets(rest)+")";
      drop.onclick=async()=>{
        if(context!==scope())return;
        drop.disabled=true;
        try{
          if(!await window.sg10DropRest(orderId))return;
          dialog.close();refresh();toast("Resto quitado. El pedido queda en lo comprado.");
        }catch(error){feedback.textContent=error.message;}
        finally{drop.disabled=false;}
      };
      drop.style.cssText="width:100%;margin-top:8px";
      form.querySelector("[data-add]").parentElement.after(drop);
    }
    form.onsubmit=async event=>{
      event.preventDefault();
      if(context!==scope())return;
      const payload=[...lines.children].filter(row=>["supplier","amount","boxes","kg","price"].some(key=>row.querySelector('[name="'+key+'"]').value.trim())).map(row=>{
        const get=key=>row.querySelector('[name="'+key+'"]').value.trim();
        return {supplier:get("supplier"),amount:readPallets(get("amount")),boxes:get("boxes")?validNumber(get("boxes")):null,
          kg:get("kg")?validNumber(get("kg")):null,price:get("price")&&/^\d+(?:[.,]\d{1,2})?$/.test(get("price"))?validNumber(get("price")):get("price")?NaN:null,
          priceUnit:get("unit")};
      });
      if(!payload.length||payload.some(row=>!row.supplier||!number(row.amount)||[row.boxes,row.kg,row.price].some(Number.isNaN)))
        return feedback.textContent="Introduce al menos un puesto y una cantidad válida. Completa o quita las filas parcialmente rellenadas.";
      if(new Set(payload.map(row=>normalized(row.supplier))).size!==payload.length)
        return feedback.textContent="Agrupa en una sola línea las compras del mismo puesto.";
      if(payload.reduce((sum,row)=>sum+row.amount,0)>pending)return feedback.textContent="El reparto supera los palés pendientes.";
      event.submitter.disabled=true;
      try{
        const {error}=await api.rpc("sg10_split_purchase",{space:workspace,order_id:orderId,request,lines:payload});
        if(error)throw error;
        await sync(true);dialog.close();refresh();const left=splitPalletsRemaining(orderId);toast(left>0?"Compra guardada. Quedan "+formatPallets(left)+" palés pendientes.":"Compra guardada. Pedido completo.");
      }catch(error){feedback.textContent=error.message;}
      finally{event.submitter.disabled=false;}
    };
  }

  function appendSplitControl(field) {
    if (!field) return;
    const action=()=>splitPurchase(document.getElementById("pOrder")?.value);
    const button=document.createElement("button");
    button.type="button";button.className="secondary";button.textContent="Repartir entre puestos";
    button.onclick=action;field.after(button);
    let timer,initialX,initialY;
    field.addEventListener("pointerdown",event=>{
      if(event.button!==0)return;
      clearTimeout(timer);initialX=event.clientX;initialY=event.clientY;
      timer=setTimeout(()=>{field.blur();action();},600);
    });
    field.addEventListener("pointermove",event=>{
      if(Math.hypot(event.clientX-initialX,event.clientY-initialY)>12)clearTimeout(timer);
    });
    for(const name of ["pointercancel","pointerleave","pointerup","blur"])field.addEventListener(name,()=>clearTimeout(timer));
  }
  function decoratePurchase() {
    const input=document.getElementById("pPrice");
    if (document.getElementById("sg10Tara")) return;
    appendSplitControl(document.getElementById("pSupplier"));
    const tara=document.createElement("label");
    const iva=document.createElement("label");
    const row=editing?.t==="purchases"?state().records.purchases.find(row=>row.id===editing.id):null;
    tara.innerHTML='Tara (kg) <input id="sg10Tara" inputmode="decimal" value="'+esc(row?.data.tara)+'">';
    iva.innerHTML='IVA registrado (%) <input id="sg10Vat" inputmode="decimal" value="'+esc(row?.data.vatRate??row?.data.ivaRate)+'">';
    input.parentElement.after(tara,iva);
    const label=document.createElement("label");
    label.innerHTML='Palés de este puesto <input id="sg10PurchasePallets" placeholder="Ej. ½ o 2½" value="'
      +esc(row?.data.sgBoughtPallets?formatPallets(row.data.sgBoughtPallets):"")+'">';
    label.hidden=true;
    input.parentElement.after(label);
    const picker=document.getElementById("pOrder");
    const showPallets=()=>{
      const order=state().records.orders.find(item=>item.id===picker?.value);
      label.hidden=(order?.data.quantityUnit??row?.data.quantityUnit)!=="pales";
    };
    picker?.addEventListener("change",showPallets);
    showPallets();
    const button=document.createElement("button");
    button.type="button";button.id="sg10FixedWeightButton";button.className="secondary";button.textContent="Usar el peso fijo configurado";
    button.onclick=()=>{
      const company=state().records.clients.find(row=>row.id===document.getElementById("pClient")?.value);
      const product=document.getElementById("pProduct")?.value;
      const weight=(company?.data.sg10Rules??[]).find(row=>canonicalProduct(row.product)===canonicalProduct(product))?.weight;
      if(!weight){toast("No hay un peso fijo para este producto y cliente.");return;}
      document.getElementById("pMode").value="fixed";document.getElementById("pKgBox").value=weight;toggleWeight();
    };
    iva.after(button);
  }

  async function commissionStatus(container, group, range, existingPanel) {
    const {api,workspace}=state();
    const {id:client,lines}=group;
    const {start,end}=range;
    const panel=existingPanel??document.createElement("div");
    panel.setAttribute("role","status");
    if(!existingPanel)container.append(panel);
    panel.textContent="Consultando revisión de la liquidación…";
    const fingerprint=await digest(JSON.stringify([group.kg,group.commission,lines]));
    const {data,error}=await api.from("sg10_commission_reviews").select("status,fingerprint,updated_at").eq("workspace_id",workspace)
      .eq("client_id",client).eq("date_from",start).eq("date_to",end).maybeSingle();
    if(!panel.isConnected)return;
    if(error){panel.textContent=error.message;return;}
    const status=data?.fingerprint===fingerprint?data.status:"pendiente";
    panel.textContent="Estado: "+status+(data&&data.fingerprint!==fingerprint?" · El informe cambió desde la última revisión.":"");
    if(!roleOwner())return;
    for(const next of (status==="revisada"?["pendiente","enviada"]:status==="enviada"?["pendiente"]:["pendiente","revisada"])){
      const button=document.createElement("button");
      button.textContent={pendiente:"Preparar para revisión",revisada:"Confirmar revisión",enviada:"Publicar en Zona Clientes"}[next];
      button.onclick=async()=>{
        if(next==="enviada"&&!confirm("¿Publicar los kilos y la comisión de este periodo en la Zona Clientes de esta empresa?"))return;
        button.disabled=true;
        const row={workspace_id:workspace,client_id:client,date_from:start,date_to:end,fingerprint,status:next,
          published_kg:next==="enviada"?group.kg:null,
          published_total:next==="enviada"?group.commission:null,
          updated_by:state().user.id,updated_at:new Date().toISOString()};
        const result=data
          ? await api.from("sg10_commission_reviews").update(row).eq("workspace_id",workspace).eq("client_id",client)
            .eq("date_from",start).eq("date_to",end).eq("updated_at",data.updated_at).select("status")
          : await api.from("sg10_commission_reviews").insert(row).select("status");
        if(result.error||!result.data?.length){panel.textContent=result.error?.message??"El estado cambió. Vuelve a abrir el informe.";return;}
        await commissionStatus(container,group,range,panel);
      };
      panel.append(" ",button);
    }
  }

  function afterRender(page) {
    if(page==="galeria")loadGallery().catch(error=>toast(error.message));
    if(page==="facturas"){
      const panel=document.getElementById("sg10InvoiceStatus");
      if(panel&&fetchingPanel!==panel){
        fetchingPanel=panel;
        loadInvoices().catch(error=>{if(panel.isConnected)panel.textContent=error.message;})
          .finally(()=>{if(fetchingPanel===panel)fetchingPanel=null;});
      }
    }
  }
  const actions={inviteClient,editPhoto:photoForm,removePhoto,camera:()=>cameraForm(false),cameraArticle:article=>cameraForm(false,article),trainPallet:()=>cameraForm(true),loadInvoices,invoiceDate:setInvoiceDate,importInvoices,reviewInvoice,openInvoice,clients:clientForm,previewClients,rules:ruleForm,splitPurchase};
  window.sg10Ops=(action,...args)=>Promise.resolve().then(()=>actions[action]?.(...args)).catch(error=>toast(error.message));
  return {dialog:openDialog,splitPalletsRemaining,previewClients,settingsView,invoiceView,galleryView,commissionStatus,configureRate,decoratePurchase,afterRender,setTarget};
}
