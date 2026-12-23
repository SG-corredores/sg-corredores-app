// Comisiones a mano: the client's invoices on one half of the screen, and on the other half
// the lines typed by hand (género, puesto, kg) with the commission worked out from the client's rate.
import { esc } from "./common.js?v=10.0.0-rc.170";

const money = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
const kilos = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 3 });
const spanishDate = v => String(v ?? "").slice(0, 10).split("-").reverse().join("/");
const num = v => { let t = String(v ?? "").trim().replace(/\s/g, ""); if (t.includes(",")) t = t.replace(/\./g, "").replace(",", "."); const n = t ? Number(t) : NaN; return Number.isFinite(n) ? n : NaN; };

// Puts the hand-made lines into the report: for an invoice with lines by hand, those replace the automatic ones.
export function mergeManual(data, manual) {
  if (!manual?.length) return data;
  const byClient = new Map();
  for (const m of manual) { if (!byClient.has(m.client)) byClient.set(m.client, []); byClient.get(m.client).push(m); }
  for (const group of data.clients) {
    // The office's sheet is already the whole day: hand-written lines are not added on top of it.
    const mine = byClient.get(group.id)?.filter(m => !group.sheet_days?.includes(m.day));
    if (!mine?.length) continue;
    const replaced = new Set(mine.map(m => m.invoice_id).filter(Boolean));
    group.lines = group.lines.filter(l => !replaced.has(l.invoice_id)).concat(mine.map(m => ({
      item: m.product, variety: "", supplier: m.stall || "Asentador sin indicar", kg: Number(m.kg), boxes: m.boxes, tare: m.tare,
      price: m.price, unit: m.price == null ? null : "kg", net: m.net, gross: m.gross, day: m.day, kind: "factura", invoice_id: m.invoice_id,
      invoice_number: "", commission: m.commission == null ? null : Number(m.commission), manual: true })));
    const ok = group.lines.filter(l => l.commission != null);
    group.kg = ok.reduce((n, l) => n + Number(l.kg ?? 0), 0);
    group.net = ok.reduce((n, l) => n + Number(l.net ?? 0), 0);
    group.gross = ok.reduce((n, l) => n + Number(l.gross ?? 0), 0);
    group.commission = Math.round(group.lines.reduce((n, l) => n + Number(l.commission ?? 0), 0) * 100) / 100;
    group.active = true;
  }
  return data;
}

// Photos of a paper invoice → one PDF (a JPEG page each), so it is kept and shown like the Gmail invoices.
export async function photosToPdf(files) {
  const pages = [];
  for (const file of files) {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
    if (!bitmap) throw Error("No se puede leer la foto " + file.name + ".");
    const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    const g = canvas.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, canvas.width, canvas.height); g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(done => canvas.toBlob(done, "image/jpeg", 0.82));
    pages.push({ w: canvas.width, h: canvas.height, jpeg: new Uint8Array(await blob.arrayBuffer()) });
  }
  const enc = new TextEncoder(), parts = [], offsets = [];
  let length = 0;
  const add = chunk => { const b = typeof chunk === "string" ? enc.encode(chunk) : chunk; parts.push(b); length += b.length; };
  const object = (n, body) => { offsets[n] = length; add(n + " 0 obj\n"); for (const piece of body) add(piece); add("\nendobj\n"); };
  add("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const kids = pages.map((_, i) => (3 + i * 3) + " 0 R").join(" ");
  object(1, ["<< /Type /Catalog /Pages 2 0 R >>"]);
  object(2, ["<< /Type /Pages /Kids [" + kids + "] /Count " + pages.length + " >>"]);
  pages.forEach((p, i) => {
    const page = 3 + i * 3, image = page + 1, content = page + 2;
    const pw = 595, ph = Math.round(595 * p.h / p.w);
    const draw = "q " + pw + " 0 0 " + ph + " 0 0 cm /Im0 Do Q";
    object(page, ["<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + pw + " " + ph + "] /Resources << /XObject << /Im0 " + image + " 0 R >> >> /Contents " + content + " 0 R >>"]);
    object(image, ["<< /Type /XObject /Subtype /Image /Width " + p.w + " /Height " + p.h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + p.jpeg.length + " >>\nstream\n", p.jpeg, "\nendstream"]);
    object(content, ["<< /Length " + draw.length + " >>\nstream\n" + draw + "\nendstream"]);
  });
  const xref = length, count = 3 + pages.length * 3;
  add("xref\n0 " + count + "\n0000000000 65535 f \n" + offsets.slice(1).map(o => String(o).padStart(10, "0") + " 00000 n \n").join(""));
  add("trailer\n<< /Size " + count + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
  return new Blob(parts, { type: "application/pdf" });
}
export const toBase64 = blob => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = ko; r.readAsDataURL(blob); });

export async function manualDesk({ panel, api, workspace, range: shown, data, manual, clientId, onSaved }) {
  // Own dates: they start as the ones in Comisiones (today for the daily commissions) and can be changed here.
  const range = { start: shown.start, end: shown.end };
  // Every client, not only those with activity in the period.
  const all = await api.from("sg_clients").select("id,data").eq("workspace_id", workspace);
  const clients = (all.error ? data.clients : all.data.map(r => ({ id: r.id, name: r.data?.name || "Cliente" })))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), "es"));
  const box = document.createElement("section");
  box.className = "sg-com-desk";
  // Full window: the invoice on the left half and the form on the right half.
  document.querySelector(".sg-com-desk")?.remove();
  document.body.append(box);
  const close = () => { box.remove(); document.removeEventListener("keydown", esc_); onSaved(); };
  const esc_ = e => { if (e.key === "Escape" && !e.target.closest?.("input,textarea,select")) close(); };
  document.addEventListener("keydown", esc_);
  // "*" is the tray: every invoice of the dates, of all clients, the ones still to fill first.
  const TRAY = "*";
  let client = clientId && clients.some(g => g.id === clientId) ? clientId : TRAY;
  let invoice = null, invoices = [], tray = [], rates = new Map();
  const who = () => client === TRAY ? invoice?.client || "" : client;
  const filled = i => manual.some(m => m.invoice_id === i.id);

  async function loadInvoices() {
    const { data: rows, error } = await api.rpc("sg10_invoice_tray", { space: workspace, from_day: range.start, to_day: range.end });
    if (error) throw error;
    tray = rows.map(r => ({ id: r.id, number: r.number || "sin número", supplier: r.supplier || "", day: r.date || "", total: r.total,
      hash: r.hash, client: r.client, clientName: r.client_name || "", documentClient: r.document_client || "", kind: r.kind,
      warnings: r.warnings || [], lineCount: r.lines, lines: null }));
    invoices = client === TRAY
      ? [...tray].sort((a, b) => filled(a) - filled(b) || a.clientName.localeCompare(b.clientName, "es") || a.day.localeCompare(b.day))
      : tray.filter(i => i.client === client).sort((a, b) => a.day.localeCompare(b.day) || a.supplier.localeCompare(b.supplier));
    const same = invoices.find(i => i.id === invoice?.id);
    invoice = same || invoices.find(i => !filled(i)) || invoices[0] || null;
    await loadLines();
  }
  // The lines the AI read from the invoice, loaded when the invoice is shown.
  async function loadLines() {
    if (!invoice || invoice.lines) return;
    const { data: row } = await api.from("sg_invoices").select("invoice_data").eq("workspace_id", workspace).eq("id", invoice.id).maybeSingle();
    const n = v => v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
    invoice.lines = (Array.isArray(row?.invoice_data?.lineas) ? row.invoice_data.lineas : []).map(l => ({
      product: [l.producto, l.variedad].filter(Boolean).join(" ").trim(), kg: n(l.kilos_netos), boxes: n(l.bultos), tare: n(l.tara),
      price: String(l.unidad_precio || "kg").toLowerCase() === "kg" ? n(l.precio) : null, net: n(l.importe), gross: n(l.importe_con_iva) ?? n(l.importe) }));
  }
  async function rate(product) {
    const key = who() + "|" + product.trim().toLowerCase();
    if (!product.trim() || !who()) return null;
    if (!rates.has(key)) {
      const { data: value, error } = await api.rpc("sg10_commission_rate_for", { space: workspace, client: who(), product });
      rates.set(key, error ? null : value);
    }
    return rates.get(key);
  }
  const position = () => invoices.findIndex(i => i.id === invoice?.id);
  // Next invoice still without lines by hand, else simply the next one.
  const go = async step => {
    const at = position();
    if (step > 0) invoice = invoices.slice(at + 1).find(i => !filled(i)) || invoices.find(i => !filled(i) && i !== invoice) || invoices[at + 1] || invoice;
    else invoice = invoices[Math.max(0, at - 1)] || invoice;
    await loadLines();
    draw();
    box.querySelector("[data-desk-add] [name=boxes]")?.focus();
  };
  const mine = () => manual.filter(m => invoice ? m.invoice_id === invoice.id : m.client === client && !m.invoice_id);
  function draw() {
    const lines = mine();
    const total = lines.reduce((n, m) => n + Number(m.commission ?? 0), 0);
    const allClient = manual.filter(m => m.client === who()).reduce((n, m) => n + Number(m.commission ?? 0), 0);
    const left = tray.filter(i => !filled(i)).length;
    const own = invoice ? manual.filter(m => m.invoice_id === invoice.id) : [];
    box.innerHTML = `<div class="sg-com-bar"><button type="button" class="secondary" data-close>← Volver a liquidaciones</button>
      <label>Cliente <select data-desk-client><option value="${TRAY}"${client === TRAY ? " selected" : ""}>📥 Bandeja: todas (${left} por rellenar)</option>${clients.map(g => `<option value="${esc(g.id)}"${g.id === client ? " selected" : ""}>${esc(g.name)}</option>`).join("")}</select></label>
      <label>Factura <select data-desk-invoice>${invoices.map(i => `<option value="${esc(i.id)}"${i.id === invoice?.id ? " selected" : ""}>${esc((filled(i) ? "✓ " : i.warnings.length ? "⚠ " : "") + (client === TRAY ? (i.clientName || "SIN CLIENTE") + " · " : "") + spanishDate(i.day) + " · " + i.supplier + " · n.º " + i.number)}</option>`).join("")}
        ${client === TRAY ? "" : `<option value=""${invoice ? "" : " selected"}>Sin factura (ajuste suelto)</option>`}</select></label>
      <span class="sg-com-nav"><button type="button" class="secondary" data-desk-prev ${position() > 0 ? "" : "disabled"} aria-label="Factura anterior">← Anterior</button>
      <b>${invoice ? (position() + 1) + " de " + invoices.length : ""}</b>
      <button type="button" class="secondary" data-desk-next ${invoice && position() < invoices.length - 1 ? "" : "disabled"} aria-label="Factura siguiente">Siguiente →</button></span>
      <label class="secondary sg-com-scan">📷 Escanear factura<input type="file" accept="image/*,application/pdf" multiple hidden data-desk-scan></label>
      <label>Desde<input type="date" data-desk-from value="${esc(range.start)}"></label><label>Hasta<input type="date" data-desk-to value="${esc(range.end)}"></label>
      <span class="muted">${invoices.length ? (client === TRAY ? "Faltan " + left + " de " + invoices.length : invoices.length + " facturas de este cliente") : (client === TRAY ? "No hay facturas en estas fechas." : "Este cliente aún no tiene facturas en estas fechas.") + " Las de hoy van entrando según llegan a Gmail (se miran cada minuto)."}</span></div>
      <div class="sg-com-halves">
        <div class="sg-com-pdf">${invoice ? `<p class="muted" data-pdf-note>Abriendo factura…</p>` : `<p class="muted">Ajuste sin factura: escribe las líneas a la derecha.</p>`}</div>
        <div class="sg-com-form">
          <h3>${invoice ? esc((invoice.clientName ? invoice.clientName + " · " : "") + invoice.supplier + " · n.º " + invoice.number) : "Ajuste suelto"}</h3>
          ${invoice?.warnings?.length ? `<ul class="sg-com-warn">${invoice.warnings.map(w => `<li>⚠ ${esc(w)}</li>`).join("")}</ul>` : ""}
          ${invoice && !invoice.client ? `<div class="sg-com-assign"><b>¿De qué cliente es?</b>${invoice.documentClient ? ` <span class="muted">En la factura pone: ${esc(invoice.documentClient)}</span>` : ""}
            <select data-desk-assign><option value="">Elige cliente</option>${clients.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("")}</select>
            <button type="button" class="primary" data-desk-assign-go>Asignar</button></div>` : ""}
          ${invoice?.lines?.length ? `<details><summary>Líneas leídas de la factura (${invoice.lines.length})</summary><ul>${invoice.lines.map(l => `<li>${esc(l.product || "—")}${l.kg != null ? " · " + esc(kilos.format(l.kg)) + " kg" : ""}</li>`).join("")}</ul></details>` : ""}
          ${invoice?.client && invoice?.lines?.some(l => l.kg > 0 && l.product) && !own.length ? `<button type="button" class="primary sg-com-uselines" data-desk-uselines>⤵ Usar ${(n => n === 1 ? "la línea" : "las " + n + " líneas")(invoice.lines.filter(l => l.kg > 0 && l.product).length)} de la factura (revisa y corrige después)</button>` : ""}
          <form data-desk-add class="sg-com-row" autocomplete="off">
            <label>Bultos<input name="boxes" inputmode="decimal"></label>
            <label>Tara<input name="tare" inputmode="decimal"></label>
            <label>Kg<input name="kg" required inputmode="decimal" placeholder="0,00"></label>
            <label class="span3">Mercancía<input name="product" required maxlength="120" placeholder="Cereza" list="sgComProducts"></label>
            <label class="span2">Asentador<input name="stall" maxlength="120" value="${esc(invoice?.supplier || "")}"></label>
            <label>Fecha<input name="day" type="date" required value="${esc(invoice?.day || range.start)}" min="${esc(range.start)}" max="${esc(range.end)}"></label>
            <label>Precio €/kg<input name="price" inputmode="decimal"></label>
            <label>Importe<input name="net" inputmode="decimal" data-auto></label>
            <label>Importe + IVA<input name="gross" inputmode="decimal" data-auto></label>
            <label>Comisión<input name="commission" inputmode="decimal" data-auto></label>
            <p class="sg-com-preview muted span2" data-preview>La comisión sale sola con la tarifa del cliente; si la escribes, manda la tuya.</p>
            <button type="submit" class="primary">+ Añadir línea</button>
            ${invoice ? `<button type="button" class="secondary sg-com-done" data-desk-done>${position() < invoices.length - 1 ? "✓ Factura terminada · pasar a la siguiente →" : "✓ Factura terminada · era la última"}</button>` : ""}
          </form>
          <datalist id="sgComProducts">${[...new Set(invoice?.lines?.map(l => l.product).filter(Boolean) ?? [])].map(p => `<option value="${esc(p)}">`).join("")}</datalist>
          <p data-desk-status role="status" class="sg-com-status"></p>
          <div style="overflow:auto"><table class="sg-com-table"><thead><tr><th>Bultos</th><th>Tara</th><th>Kg</th><th>Mercancía</th><th>Asentador</th><th>Precio</th><th>Importe</th><th>Imp. + IVA</th><th>Comisión</th><th></th></tr></thead><tbody>
          ${lines.map(m => `<tr><td>${m.boxes == null ? "" : esc(kilos.format(m.boxes))}</td><td>${m.tare == null ? "" : esc(kilos.format(m.tare))}</td><td>${esc(kilos.format(m.kg))}</td><td>${esc(m.product)}</td><td>${esc(m.stall)}</td><td>${m.price == null ? "" : esc(money.format(m.price))}</td><td>${m.net == null ? "" : esc(money.format(m.net))}</td><td>${m.gross == null ? "" : esc(money.format(m.gross))}</td><td title="${m.manual_commission ? "Escrita a mano" : m.rate == null ? "Sin tarifa" : "Tarifa " + String(m.rate).replace(".", ",") + " €/kg"}">${m.commission == null ? "sin tarifa" : esc(money.format(m.commission))}${m.manual_commission ? " ✍️" : ""}</td><td><button type="button" class="secondary" data-desk-del="${esc(m.id)}" aria-label="Borrar línea">✕</button></td></tr>`).join("") || '<tr><td colspan="10" class="muted">Todavía no hay líneas a mano.</td></tr>'}
          </tbody><tfoot><tr><th colspan="8">Total ${invoice ? "de esta factura" : "suelto"}</th><th>${esc(money.format(total))}</th><th></th></tr>
          <tr><th colspan="8">Total a mano del cliente en el periodo</th><th>${esc(money.format(allClient))}</th><th></th></tr></tfoot></table></div>
          <p class="muted">Las líneas a mano de una factura sustituyen a las que la app calculó sola para esa factura.</p>
        </div></div>`;
    wire();
    if (invoice) void showPdf();
  }
  async function showPdf() {
    const holder = box.querySelector(".sg-com-pdf"), current = invoice;
    if (!/^[0-9a-f]{64}$/.test(current.hash ?? "")) { holder.innerHTML = '<p class="muted">El PDF original de esta factura no está disponible.</p>'; return; }
    const { data: signed, error } = await api.storage.from("sg10-facturas-originales").createSignedUrl(workspace + "/" + current.hash + ".pdf", 900);
    if (current !== invoice || !box.isConnected) return;
    if (error || !signed?.signedUrl) { holder.innerHTML = '<p class="muted">No se ha podido abrir el PDF.</p>'; return; }
    holder.innerHTML = `<iframe title="Factura" src="${esc(signed.signedUrl)}#navpanes=0&view=FitH&zoom=page-width"></iframe><a href="${esc(signed.signedUrl)}" target="_blank" rel="noopener noreferrer">Abrir en otra ventana</a>`;
  }
  function wire() {
    const status = box.querySelector("[data-desk-status]");
    box.querySelector("[data-close]").onclick = close;
    box.querySelector("[data-desk-client]").onchange = async e => { client = e.target.value; invoice = null; await loadInvoices().catch(err => { status.textContent = err.message; }); draw(); };
    box.querySelector("[data-desk-invoice]").onchange = async e => { invoice = invoices.find(i => i.id === e.target.value) || null; await loadLines(); draw(); };
    const assign = box.querySelector("[data-desk-assign-go]");
    if (assign) assign.onclick = async () => {
      const chosen = box.querySelector("[data-desk-assign]").value;
      if (!chosen) { status.textContent = "Elige el cliente."; return; }
      assign.disabled = true;
      const { error } = await api.rpc("sg10_assign_invoice_client", { space: workspace, invoice: invoice.id, client: chosen });
      if (error) { assign.disabled = false; status.textContent = "No se ha asignado: " + error.message; return; }
      await loadInvoices(); draw();
      const note = box.querySelector("[data-desk-status]"); note.style.color = "#103d2b"; note.textContent = "Cliente asignado. La app lo recordará para las próximas facturas parecidas.";
    };
    const use = box.querySelector("[data-desk-uselines]");
    if (use) use.onclick = async () => {
      use.disabled = true; use.textContent = "Copiando líneas…";
      let made = 0, failed = 0;
      for (const l of invoice.lines.filter(l => l.kg > 0 && l.product)) {
        const { error } = await api.rpc("sg10_add_manual_commission", { space: workspace, invoice: invoice.id, client: who(), day: invoice.day || range.start,
          product: l.product.slice(0, 120), stall: invoice.supplier.slice(0, 120), kg: l.kg, boxes: l.boxes, tare: l.tare, price: l.price,
          net: l.net, gross: l.gross, commission: null });
        if (error) failed++; else made++;
      }
      await refresh(); draw();
      const note = box.querySelector("[data-desk-status]"); note.style.color = failed ? "" : "#103d2b";
      note.textContent = made + " líneas copiadas" + (failed ? ", " + failed + " no se han podido copiar" : "") + ". Revisa kilos y comisión; borra con ✕ lo que no vaya.";
    };
    for (const input of box.querySelectorAll("[data-desk-from],[data-desk-to]")) input.onchange = async () => {
      const from = box.querySelector("[data-desk-from]").value, to = box.querySelector("[data-desk-to]").value;
      if (!from || !to || from > to) return;
      range.start = from; range.end = to; invoice = null;
      try { await refresh(); await loadInvoices(); } catch (err) { status.textContent = err.message; }
      draw();
    };
    box.querySelector("[data-desk-scan]").onchange = async e => {
      const files = [...e.target.files]; e.target.value = "";
      if (!files.length) return;
      status.style.color = "#103d2b"; status.textContent = "Leyendo la factura escaneada… (unos segundos)";
      try {
        const pdf = files.length === 1 && files[0].type === "application/pdf" ? files[0] : await photosToPdf(files.filter(f => f.type.startsWith("image/")));
        if (pdf.size > 10e6) throw Error("La factura pesa demasiado. Haz la foto con menos resolución.");
        if (!who()) throw Error("Elige arriba el cliente de la factura antes de escanearla.");
        const { data: made, error } = await api.functions.invoke("sg10-escanear-factura", { body: { pdf: await toBase64(pdf), client: who() } });
        let message = made?.error;
        if (error) { try { message = (await error.context?.json())?.error; } catch (_) {} message ||= "No se ha podido guardar la factura."; }
        if (message) throw Error(message);
        if (made.date && (made.date < range.start || made.date > range.end)) { if (made.date < range.start) range.start = made.date; else range.end = made.date; }
        await refresh(); await loadInvoices();
        invoice = invoices.find(i => i.id === made.id) || invoice;
        await loadLines();
        draw();
        const note = box.querySelector("[data-desk-status]");
        note.style.color = "#103d2b";
        note.textContent = made.repeated ? "Esta factura ya estaba guardada." : made.read ? "Factura guardada y leída: " + (made.supplier || "") + " n.º " + (made.number || "—") + ", " + made.lines + " líneas leídas. Revisa y apunta las comisiones." : "Factura guardada. No se ha podido leer sola: apunta las líneas a mano.";
      } catch (err) { status.style.color = ""; status.textContent = "⚠ " + err.message; }
    };
    box.querySelector("[data-desk-prev]").onclick = () => go(-1);
    box.querySelector("[data-desk-next]").onclick = () => go(1);
    const done = box.querySelector("[data-desk-done]");
    if (done) done.onclick = () => { if (invoices.some(i => i !== invoice && !filled(i)) || position() < invoices.length - 1) go(1); else box.querySelector("[data-desk-status]").textContent = client === TRAY ? "¡Bandeja vacía! Todas las facturas de estas fechas están rellenadas." : "Era la última factura de este cliente. Elige otro cliente arriba."; };
    const form = box.querySelector("[data-desk-add]"), preview = box.querySelector("[data-preview]");
    let seq = 0;
    const typed = new Set();
    form.addEventListener("input", e => { if (e.target.hasAttribute("data-auto")) { if (e.target.value.trim()) typed.add(e.target.name); else typed.delete(e.target.name); } });
    const put = (name, value) => { if (!typed.has(name)) form.elements[name].value = Number.isFinite(value) ? String(Math.round(value * 100) / 100).replace(".", ",") : ""; };
    form.oninput = async e => {
      const mark = ++seq, kg = num(form.elements.kg.value), price = num(form.elements.price.value), product = form.elements.product.value;
      if (!e || e.target.name !== "net") put("net", kg > 0 && price >= 0 ? kg * price : NaN);
      if (!e || !["gross"].includes(e.target.name)) put("gross", num(form.elements.net.value));
      if (!product.trim() || !(kg > 0)) { preview.textContent = "La comisión sale sola con la tarifa del cliente; si la escribes, manda la tuya."; return; }
      const r = await rate(product);
      if (mark !== seq) return;
      if (r != null) put("commission", kg * r);
      preview.textContent = typed.has("commission") ? "Comisión escrita a mano." : r == null ? "Este género no tiene tarifa para el cliente: escribe la comisión a mano." : kilos.format(kg) + " kg × " + String(r).replace(".", ",") + " €/kg = " + money.format(Math.round(kg * r * 100) / 100);
    };
    form.onsubmit = async e => {
      e.preventDefault();
      const kg = num(form.elements.kg.value);
      if (!(kg > 0)) { status.textContent = "Los kilos tienen que ser un número mayor que 0."; return; }
      const button = form.querySelector("[type=submit]"); button.disabled = true;
      const opt = name => { const v = num(form.elements[name].value); return Number.isFinite(v) ? v : null; };
      if (!who()) { status.textContent = "Primero asigna el cliente de esta factura."; return; }
      const { error } = await api.rpc("sg10_add_manual_commission", { space: workspace, invoice: invoice?.id ?? null, client: who(),
        day: form.elements.day.value, product: form.elements.product.value.trim(), stall: form.elements.stall.value.trim(), kg,
        boxes: opt("boxes"), tare: opt("tare"), price: opt("price"), net: opt("net"), gross: opt("gross"),
        commission: typed.has("commission") ? opt("commission") : null });
      button.disabled = false;
      if (error) { status.textContent = "No se ha guardado: " + error.message; return; }
      await refresh(); draw();
      box.querySelector("[data-desk-add] [name=product]")?.focus();
    };
    for (const b of box.querySelectorAll("[data-desk-del]")) b.onclick = async () => {
      if (!(await (window.sgAsk?.("¿Borrar esta línea a mano?") ?? Promise.resolve(confirm("¿Borrar esta línea a mano?"))))) return;
      const { error } = await api.rpc("sg10_delete_manual_commission", { space: workspace, line: b.dataset.deskDel });
      if (error) { status.textContent = error.message; return; }
      await refresh(); draw();
    };
  }
  async function refresh() {
    const { data: rows, error } = await api.rpc("sg10_manual_commissions", { space: workspace, from_day: range.start, to_day: range.end });
    if (error) throw error;
    manual.splice(0, manual.length, ...rows);
  }
  if (!clients.length) { box.innerHTML = '<p>No hay clientes con facturas en este periodo.</p><button type="button" class="secondary" data-close>← Volver</button>'; box.querySelector("[data-close]").onclick = close; return; }
  try { await refresh(); await loadInvoices(); } catch (e) { box.textContent = "No se han podido leer las facturas: " + e.message; return; }
  draw();
}

export const deskCss = `
.sg-com-desk{position:fixed;inset:0;z-index:9000;background:#f7f3ea;overflow:auto;padding:12px 16px;box-sizing:border-box}
.sg-com-bar{display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin-bottom:10px}
.sg-com-bar label{display:flex;flex-direction:column;gap:2px;min-width:220px}.sg-com-bar label:has([type=date]){min-width:150px}
.sg-com-halves{display:grid;grid-template-columns:1fr;gap:14px}
.sg-com-pdf iframe{width:100%;height:70dvh;border:1px solid #b99552;border-radius:12px;background:#fff}
.sg-com-pdf a{display:inline-block;margin-top:4px}
.sg-com-form{background:#fffdf7;border:1.5px solid #b99552;border-radius:14px;padding:14px 16px;min-width:0}
.sg-com-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 10px;align-items:end}
.sg-com-row .span3{grid-column:1/-1}.sg-com-row .span2{grid-column:span 2}
.sg-com-row label{margin:0}
.sg-com-row input{width:100%;box-sizing:border-box}
.sg-com-row .sg-com-preview{margin:0;align-self:center}.sg-com-row button{grid-column:1/-1}
.sg-com-status{color:#9e2525;min-height:1.2em}
.sg-com-nav{display:flex;gap:8px;align-items:center}
.sg-com-warn{margin:4px 0 8px;padding:8px 12px 8px 26px;background:#fff4d8;border:1px solid #e0b84f;border-radius:10px;color:#5a3d00}
.sg-com-assign{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:6px 0 10px;padding:10px 12px;background:#fce7e7;border-radius:10px}
.sg-com-assign select{min-width:200px}
.sg-com-uselines{width:100%;margin:6px 0 10px}
.sg-com-scan{display:inline-flex!important;flex-direction:row!important;align-items:center;cursor:pointer;padding:10px 14px;border-radius:10px;min-width:0!important;font-weight:600}
.sg-com-scan input{display:none!important}
.sg-com-row .sg-com-done{grid-column:1/-1}
.sg-com-table{width:100%;border-collapse:collapse;margin-top:6px;font-size:15px}
.sg-com-table th,.sg-com-table td{border-bottom:1px solid #eadfca;padding:6px 5px;text-align:left}
.sg-com-table td:nth-child(n+3),.sg-com-table th:nth-child(n+3){text-align:right}
.sg-com-table button{min-height:0!important;padding:3px 9px!important}
@media screen and (min-width:960px){
 .sg-com-desk{overflow:hidden;display:flex;flex-direction:column}
 .sg-com-halves{grid-template-columns:minmax(0,1.35fr) minmax(420px,1fr);flex:1;min-height:0}
 .sg-com-pdf{display:flex;flex-direction:column;min-height:0}
 .sg-com-pdf iframe{flex:1;height:auto;min-height:0}
 .sg-com-form{overflow:auto;min-height:0}
}
@media (max-width:700px){.sg-com-row{grid-template-columns:1fr 1fr}.sg-com-row .span3,.sg-com-row .span2,.sg-com-row .sg-com-preview,.sg-com-row button{grid-column:1/-1}}
`;
