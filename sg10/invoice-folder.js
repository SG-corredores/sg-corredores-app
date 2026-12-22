// Carpeta de facturas: the Gmail invoices of each client. Show them in the client's Zona Clientes
// and send them by email from serranogagocopias@gmail.com.
(() => {
  const E = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const money = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
  const day = v => String(v ?? "").slice(0, 10).split("-").reverse().join("/");
  const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const now = new Date();
  const S = { client: "", from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now), rows: [], picked: new Set(), open: null, status: "", loading: false, mail: null };
  let checked = "", granted = false;
  const allowed = () => typeof user !== "undefined" && !!user && checked === user.id + ":" + workspace && granted;
  window.sg10CanUseInvoiceFolder = allowed;
  setInterval(async () => {
    if (typeof api === "undefined" || !api || typeof user === "undefined" || !user || typeof workspace === "undefined" || !workspace) return;
    const key = user.id + ":" + workspace;
    if (checked === key || checked === "…" + key) return;
    checked = "…" + key;
    let data = null, error = null;
    try { ({ data, error } = await api.rpc("sg10_can_use_invoice_folder", { space: workspace })); } catch (e) { error = e; }
    if (error) { checked = ""; return; }
    granted = data === true; checked = key;
    if (granted && typeof page !== "undefined" && page === "inicio" && typeof render === "function") render();
  }, 1500);

  const clients = () => (typeof records !== "undefined" ? records.clients : []).map(r => ({ id: r.id, name: r.data?.name || "Cliente", email: r.data?.email || "" }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  const root = () => document.getElementById("sgFolder");
  async function load(keep) {
    if (!S.client) return paint();
    S.loading = true; if (!keep) S.status = ""; paint();
    const { data, error } = await api.rpc("sg10_client_invoice_folder", { space: workspace, client: S.client, from_day: S.from, to_day: S.to });
    S.loading = false;
    if (error) { S.rows = []; S.status = "No se han podido leer las facturas: " + error.message; }
    else { S.rows = data; S.picked = new Set([...S.picked].filter(id => data.some(r => r.id === id))); if (!data.some(r => r.id === S.open)) S.open = data[0]?.id || null; }
    paint();
  }
  function paint() {
    const el = root(); if (!el) return;
    const list = S.rows.map(r => `<div class="sg-folder-row${S.open === r.id ? " open" : ""}" data-row="${E(r.id)}">
        <input type="checkbox" data-pick="${E(r.id)}"${S.picked.has(r.id) ? " checked" : ""} aria-label="Elegir factura ${E(r.number)}">
        <span><b>${E(day(r.date))} · ${E(r.supplier || "Asentador")}</b><br><small>${r.kind === "abono" ? "Abono" : "Factura"} n.º ${E(r.number || "—")}${r.total == null ? "" : " · " + E(money.format(r.total))}</small>
        <small class="sg-folder-tags">${r.shared ? "👁 En su Zona Clientes" : ""}${r.emailed_at ? " · ✉️ Enviada a " + E(r.emailed_to) + " el " + E(day(r.emailed_at)) : ""}${r.hash ? "" : " · sin PDF"}</small></span></div>`).join("");
    const c = clients().find(x => x.id === S.client);
    const n = S.picked.size;
    el.querySelector("[data-body]").innerHTML = !S.client ? '<p class="muted">Elige un cliente para ver sus facturas.</p>'
      : `<div class="sg-folder-actions"><button type="button" class="secondary" data-all>${n === S.rows.length && n ? "Quitar todas" : "Elegir todas"}</button>
          <button type="button" class="secondary" data-show ${n ? "" : "disabled"}>👁 Mostrar en su Zona Clientes</button>
          <button type="button" class="secondary" data-hide ${n ? "" : "disabled"}>Ocultar</button>
          <button type="button" class="primary" data-mail ${n ? "" : "disabled"}>✉️ Enviar por correo (${n})</button></div>
        <p class="sg-folder-status" role="status">${E(S.status)}</p>
        ${S.mail ? mailForm(c) : ""}
        <div class="sg-folder-panes"><div class="sg-folder-list">${S.loading ? '<p class="muted">Buscando facturas…</p>' : list || '<p class="muted">No hay facturas de este cliente en esas fechas.</p>'}</div>
        <div class="sg-folder-pdf" data-pdf>${S.open ? '<p class="muted">Abriendo factura…</p>' : ""}</div></div>`;
    if (S.open) void showPdf();
  }
  function mailForm(c) {
    const m = S.mail;
    return `<form class="sg-folder-mail" data-mail-form>
      <label>Para<input name="to" type="text" inputmode="email" required value="${E(m.to)}" placeholder="correo@cliente.es"></label>
      <label>Asunto<input name="subject" type="text" maxlength="300" value="${E(m.subject)}"></label>
      <label>Mensaje<textarea name="text" rows="5">${E(m.text)}</textarea></label>
      <label class="sg-folder-keep"><input type="checkbox" name="keep" checked> Guardar este correo en la ficha de ${E(c?.name || "cliente")}</label>
      <p class="muted">Se adjuntan ${S.picked.size} facturas en PDF y quedan visibles en su Zona Clientes. Sale desde serranogagocopias@gmail.com.</p>
      <div class="actions"><button type="submit" class="primary"${m.sending ? " disabled" : ""}>${m.sending ? "Enviando…" : "✉️ Enviar"}</button> <button type="button" class="secondary" data-mail-cancel>Cancelar</button></div></form>`;
  }
  async function showPdf() {
    const holder = root()?.querySelector("[data-pdf]"), id = S.open, row = S.rows.find(r => r.id === id);
    if (!holder || !row) return;
    if (!/^[0-9a-f]{64}$/.test(row.hash ?? "")) { holder.innerHTML = '<p class="muted">Esta factura no tiene el PDF original.</p>'; return; }
    const { data, error } = await api.storage.from("sg10-facturas-originales").createSignedUrl(workspace + "/" + row.hash + ".pdf", 900);
    if (S.open !== id || !root()) return;
    holder.innerHTML = error || !data?.signedUrl ? '<p class="muted">No se ha podido abrir el PDF.</p>'
      : `<iframe title="Factura" src="${E(data.signedUrl)}#navpanes=0&view=FitH&zoom=page-width"></iframe><a href="${E(data.signedUrl)}" target="_blank" rel="noopener noreferrer">Abrir en otra ventana</a>`;
  }
  async function share(visible) {
    S.status = visible ? "Poniendo visibles…" : "Ocultando…"; paint();
    for (const id of S.picked) {
      const { error } = await api.rpc("sg10_share_invoice", { space: workspace, invoice: id, client: S.client, visible });
      if (error) { S.status = "⚠ " + error.message; return load(true); }
    }
    S.status = visible ? "Ya las ve en su Zona Clientes." : "Ocultadas de su Zona Clientes.";
    await load(true);
  }
  async function sendMail(form) {
    const c = clients().find(x => x.id === S.client);
    Object.assign(S.mail, { to: form.elements.to.value.trim(), subject: form.elements.subject.value, text: form.elements.text.value, sending: true });
    const keep = form.elements.keep.checked;
    paint();
    const { data, error } = await api.functions.invoke("sg10-correos", { body: { action: "send", to: S.mail.to, subject: S.mail.subject, text: S.mail.text,
      client: S.client, invoices: [...S.picked].slice(0, 10) } });
    let message = data?.error;
    if (error) { try { message = (await error.context?.json())?.error; } catch (_) {} message ||= "No se ha podido enviar."; }
    if (message) { S.mail.sending = false; S.status = "⚠ " + message; return paint(); }
    if (keep && c && c.email !== S.mail.to) {
      const record = records.clients.find(r => r.id === c.id);
      if (record) {
        const { error: saveError } = await api.from("sg_clients").update({ data: { ...record.data, email: S.mail.to } }).eq("workspace_id", workspace).eq("id", c.id);
        if (!saveError) record.data = { ...record.data, email: S.mail.to };
      }
    }
    S.mail = null; S.picked.clear(); S.status = "Correo enviado.";
    (window.toast || (() => {}))("Facturas enviadas");
    await load(true);
  }
  function wire() {
    const el = root(); if (!el || el.dataset.wired) return;
    el.dataset.wired = "1";
    el.addEventListener("change", e => {
      if (e.target.matches("[data-client]")) { S.client = e.target.value; S.picked.clear(); S.open = null; S.mail = null; load(); }
      else if (e.target.matches("[data-from],[data-to]")) { S.from = el.querySelector("[data-from]").value; S.to = el.querySelector("[data-to]").value; if (S.from && S.to && S.from <= S.to) load(); }
      else if (e.target.dataset.pick) { e.target.checked ? S.picked.add(e.target.dataset.pick) : S.picked.delete(e.target.dataset.pick); if (S.picked.size > 10 && S.mail) S.status = "Por correo van como mucho 10 facturas de una vez."; paint(); }
    });
    el.addEventListener("click", e => {
      const t = e.target.closest("button,[data-row]"); if (!t) return;
      if (t.matches("[data-row]") && !e.target.closest("input")) { S.open = t.dataset.row; paint(); }
      else if (t.hasAttribute("data-all")) { S.picked = S.picked.size === S.rows.length ? new Set() : new Set(S.rows.map(r => r.id)); paint(); }
      else if (t.hasAttribute("data-show")) share(true);
      else if (t.hasAttribute("data-hide")) share(false);
      else if (t.hasAttribute("data-mail")) {
        if (S.picked.size > 10) { S.status = "Por correo van como mucho 10 facturas de una vez."; return paint(); }
        const c = clients().find(x => x.id === S.client);
        S.mail = { to: c?.email || "", subject: "Facturas " + (c?.name || "") + " · SG Corredores", text: "Buenos días,\n\nOs enviamos las facturas adjuntas.\n\nUn saludo,\nSG Corredores" };
        paint(); root()?.querySelector("[data-mail-form] [name=to]")?.focus();
      }
      else if (t.hasAttribute("data-mail-cancel")) { S.mail = null; paint(); }
    });
    el.addEventListener("submit", e => { if (e.target.matches("[data-mail-form]")) { e.preventDefault(); sendMail(e.target); } });
    if (S.client) load(); else paint();
  }
  window.sg10InvoiceFolder = () => {
    if (!allowed()) return '<div class="card"><h2>Facturas de clientes</h2><p>Esta cuenta no tiene permiso para la carpeta de facturas.</p></div>';
    setTimeout(wire, 0);
    return `<section id="sgFolder" class="card sg-folder"><h2>📁 Facturas de clientes</h2>
      <div class="sg-folder-bar"><label>Cliente<select data-client><option value="">Elige cliente</option>${clients().map(c => `<option value="${E(c.id)}"${c.id === S.client ? " selected" : ""}>${E(c.name)}</option>`).join("")}</select></label>
      <label>Desde<input type="date" data-from value="${E(S.from)}"></label><label>Hasta<input type="date" data-to value="${E(S.to)}"></label></div>
      <div data-body></div></section>`;
  };
  const style = document.createElement("style");
  style.id = "sg-folder-style";
  style.textContent = `
.sg-folder-bar{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:10px}.sg-folder-bar label{display:flex;flex-direction:column;min-width:180px;flex:1}
.sg-folder-actions{display:flex;flex-wrap:wrap;gap:6px}.sg-folder-status{min-height:1.2em;margin:6px 0}
.sg-folder-list{display:flex;flex-direction:column;border:1.5px solid #b99552;border-radius:14px;overflow:hidden;background:#fffdf7}
.sg-folder-row{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-bottom:1px solid #eadfca;cursor:pointer;margin:0}
.sg-folder-row:hover{background:#f6efe0}.sg-folder-row.open{background:#e6efe8;box-shadow:inset 4px 0 #103d2b}
.sg-folder-row input{margin-top:4px;width:20px;height:20px;flex:none}.sg-folder-tags{display:block;color:#087a38}
.sg-folder-pdf iframe{width:100%;height:65dvh;border:1px solid #b99552;border-radius:12px;background:#fff}
.sg-folder-pdf{margin-top:12px}
.sg-folder-mail{border:1.5px solid #103d2b;border-radius:14px;padding:12px 14px;margin:8px 0;background:#fffdf7}
.sg-folder-mail label{display:block;margin-top:6px}.sg-folder-mail input[type=text],.sg-folder-mail textarea{width:100%;box-sizing:border-box}
.sg-folder-keep{display:flex!important;gap:8px;align-items:center;justify-content:flex-start}.sg-folder-keep input{width:20px!important;height:20px;flex:none;margin:0}
@media screen and (min-width:960px) and (hover:hover) and (pointer:fine){
 .sg-folder-panes{display:grid;grid-template-columns:minmax(320px,38%) minmax(0,1fr);gap:16px;align-items:start}
 .sg-folder-list{max-height:calc(100dvh - 300px);overflow-y:auto}.sg-folder-pdf{margin-top:0}
 .sg-folder-pdf iframe{height:calc(100dvh - 300px);min-height:400px}
}`;
  document.head.append(style);
})();
