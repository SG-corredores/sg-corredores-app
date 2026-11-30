// Individual count tools. A product barcode is not a unique physical identifier.
export function installIndividualCount({form,dialog,changeTotal,resetConfirmation}){
 const host=form.querySelector("[data-individual]"), mode=form.elements.countMode;
 host.innerHTML='<section data-mark-panel hidden><p>Marca el centro de cada bulto visible una sola vez. No sumes fotografías de caras distintas: podrían mostrar las mismas cajas.</p><div data-mark-frame style="position:relative;width:100%;touch-action:manipulation"><img data-mark-image alt="Foto para numerar bultos" style="display:block;width:100%;height:auto"><div data-mark-overlay style="position:absolute;inset:0"></div></div><div class="sg10-tools"><button type="button" data-undo>Deshacer marca</button><button type="button" data-clear-marks>Borrar marcas</button></div></section><section data-scan-panel hidden><p>Haz primero la foto general de la carga. Usa un QR o código de serie distinto para cada unidad física. Los códigos de producto y lote repetidos no sirven.</p><label><input type="checkbox" data-serial-confirm> Confirmo que cada bulto tiene una única etiqueta individual y no reutilizada.</label><video data-video playsinline muted hidden style="width:100%;max-height:42dvh;background:#092c20"></video><div data-scan-status role="status"></div><div class="sg10-tools"><button type="button" data-start>Activar cámara</button><button type="button" data-stop>Detener cámara</button></div><label>Código individual leído o escrito<input data-code autocomplete="off" spellcheck="false" maxlength="160"></label><button type="button" data-add>Registrar este bulto</button><p data-code-feedback role="status"></p><details><summary>Ver etiquetas registradas</summary><ol data-codes></ol></details><button type="button" data-clear-codes>Borrar recuento individual</button></section><fieldset data-coverage hidden><legend>Comprobación de zonas</legend><p>Marca cada zona solo después de comprobarla o determinar que no aplica a esta carga. En mercancía apilada, revisa las unidades interiores durante la carga.</p><label><input type="checkbox" data-side> Frente</label><label><input type="checkbox" data-side> Parte trasera</label><label><input type="checkbox" data-side> Lateral izquierdo</label><label><input type="checkbox" data-side> Lateral derecho</label><label><input type="checkbox" data-side> Parte superior, capas interiores y unidades ocultas</label></fieldset><p data-total aria-live="polite"></p>';
 const q=s=>host.querySelector(s), markPanel=q("[data-mark-panel]"),scanPanel=q("[data-scan-panel]"),img=q("[data-mark-image]"),overlay=q("[data-mark-overlay]"),video=q("[data-video]"),serial=q("[data-serial-confirm]"),code=q("[data-code]"),status=q("[data-scan-status]"),feedback=q("[data-code-feedback]");
 let marks=[],codes=new Set(),stream=null,timer=null,detector=null,generation=0,url=null;
 const current=()=>mode.value==="marcas"?marks.length:codes.size;
 const report=()=>{q("[data-total]").textContent=mode.value==="ia"?"":current()+" bultos registrados en este recuento";if(mode.value!=="ia")changeTotal(current());resetConfirmation();};
 function draw(){
  overlay.replaceChildren(...marks.map(([x,y],i)=>{const dot=document.createElement("span");dot.textContent=String(i+1);dot.style.cssText="position:absolute;left:"+x*100+"%;top:"+y*100+"%;transform:translate(-50%,-50%);background:#126538;color:white;border:2px solid white;box-shadow:0 0 2px #000;border-radius:50%;min-width:24px;height:24px;padding:0 3px;text-align:center;line-height:20px;font:bold 12px/20px system-ui;pointer-events:none";return dot;}));
 }
 overlay.onclick=e=>{if(!url||!img.complete||!img.naturalWidth)return;const rect=overlay.getBoundingClientRect();if(!rect.width||!rect.height)return;const x=(e.clientX-rect.left)/rect.width,y=(e.clientY-rect.top)/rect.height;if(x<0||x>1||y<0||y>1)return;if(marks.some(([a,b])=>Math.hypot((a-x)*rect.width,(b-y)*rect.height)<15)){q("[data-total]").textContent="Ya hay una marca en este punto. Deshaz la última si necesitas corregirla.";return;}marks.push([x,y]);draw();report();};
 q("[data-undo]").onclick=()=>{marks.pop();draw();report();};
 q("[data-clear-marks]").onclick=()=>{if(marks.length&&!confirm("¿Borrar todas las marcas?"))return;marks=[];draw();report();};
 function drawCodes(){q("[data-codes]").replaceChildren(...Array.from(codes,(value,i)=>{const li=document.createElement("li"),remove=document.createElement("button");li.textContent=(i+1)+". "+value+" ";remove.type="button";remove.textContent="Quitar";remove.onclick=()=>{codes.delete(value);drawCodes();report();};li.append(remove);return li;}));}
 function stop(){generation++;if(timer!==null)clearTimeout(timer);timer=null;if(stream)for(const track of stream.getTracks())track.stop();stream=null;video.srcObject=null;video.hidden=true;}
 q("[data-stop]").onclick=()=>{stop();status.textContent="Cámara detenida."};
 serial.onchange=()=>{if(!serial.checked){stop();}resetConfirmation();};
 q("[data-start]").onclick=async()=>{
  if(!serial.checked){status.textContent="Confirma primero que las etiquetas son individuales.";return;}
  if(!navigator.mediaDevices?.getUserMedia||!("BarcodeDetector" in window)){status.textContent="Este dispositivo no admite lectura automática de códigos. Introduce el número de serie manualmente.";return;}
  stop();const g=generation;
  try{
   const formats=typeof BarcodeDetector.getSupportedFormats==="function"?await BarcodeDetector.getSupportedFormats():["qr_code","code_128","data_matrix"];
   const accepted=formats.filter(x=>["qr_code","code_128","data_matrix","aztec","pdf417"].includes(x));
   if(!accepted.length)throw Error("No hay formatos de códigos individuales compatibles.");
   detector=new BarcodeDetector({formats:accepted});
   const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1080}},audio:false});
   if(g!==generation||!dialog.open||mode.value!=="serie"||!serial.checked){camera.getTracks().forEach(t=>t.stop());return;}
   stream=camera;video.srcObject=stream;video.hidden=false;await video.play();
   const loop=async()=>{if(g!==generation||!stream)return;
    try{if(video.readyState>=2&&!code.value.trim()){const hits=await detector.detect(video);if(g!==generation)return;const unique=[...new Set(hits.map(x=>x.rawValue).filter(x=>typeof x==="string"&&x.length>0&&x.length<=160))];if(unique.length===1){code.value=unique[0];status.textContent=codes.has(unique[0])?"Etiqueta ya registrada. Aparta la cámara y borra el campo para continuar.":"Etiqueta detectada. Pulsa Registrar este bulto tras comprobarla.";}else if(unique.length>1)status.textContent="Hay varias etiquetas a la vista. Acerca la cámara a una sola.";else status.textContent="Apunta a una etiqueta individual.";}}
    catch{if(g===generation)status.textContent="No se pudo leer el código. Escríbelo manualmente.";}
    if(g===generation)timer=setTimeout(loop,400);
   };void loop();
  }catch(e){if(g===generation){stop();status.textContent=(e.message||"Cámara no disponible")+". Puedes escribir la etiqueta.";}}
 };
 q("[data-add]").onclick=()=>{const value=code.value.trim();if(!serial.checked||!value||value.length>160){feedback.textContent="Confirma las etiquetas individuales e introduce un código válido.";return;}if(codes.has(value)){feedback.textContent="Código duplicado: no se suma.";code.value="";return;}codes.add(value);code.value="";feedback.textContent="Bulto "+codes.size+" registrado.";drawCodes();report();};
 code.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();q("[data-add]").click();}});
 q("[data-clear-codes]").onclick=()=>{if(codes.size&&!confirm("¿Borrar todos los códigos registrados?"))return;codes.clear();drawCodes();report();};
 function reset(){stop();marks=[];codes.clear();for(const box of host.querySelectorAll("[data-side]"))box.checked=false;serial.checked=false;code.value="";draw();drawCodes();report();}
 mode.onchange=()=>{stop();markPanel.hidden=mode.value!=="marcas";scanPanel.hidden=mode.value!=="serie";q("[data-coverage]").hidden=mode.value==="ia";for(const box of host.querySelectorAll("[data-side]"))box.checked=false;report();};
 dialog.addEventListener("close",()=>{stop();if(url)URL.revokeObjectURL(url);},{once:true});
 return {reset,photo(file){if(url)URL.revokeObjectURL(url);url=file?URL.createObjectURL(file):null;if(url)img.src=url;else img.removeAttribute("src");marks=[];draw();if(mode.value==="marcas")report();},get count(){return current()},get labels(){return [...codes]},get valid(){const covered=[...host.querySelectorAll("[data-side]")].every(box=>box.checked);return mode.value==="marcas"?covered&&marks.length>0:mode.value==="serie"?covered&&serial.checked&&codes.size>0:true},stop,mode};
}
