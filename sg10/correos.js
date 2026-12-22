// Correos: the company Gmail (serranogagocopias) inside the app: list, read, attachments, write, reply and forward.
(() => {
  const E = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const S = { folder: "inbox", q: "", items: [], next: null, loading: false, error: "", open: null, mail: null, images: false, seq: 0, compose: null };
  const cache = new Map();
  // Owner, or an account the database allows (sg10_can_read_mail). Asked once per account.
  let checked = "", granted = false;
  const allowed = () => typeof user !== "undefined" && !!user && checked === user.id + ":" + workspace && granted;
  window.sg10CanSeeMail = allowed;
  setInterval(async () => {
    if (typeof api === "undefined" || !api || typeof user === "undefined" || !user || typeof workspace === "undefined" || !workspace) return;
    const key = user.id + ":" + workspace;
    if (checked === key || checked === "…" + key) return;
    checked = "…" + key;
    let data = null, error = null;
    try { ({ data, error } = await api.rpc("sg10_can_read_mail", { space: workspace })); } catch (e) { error = e; }
    if (error) { checked = ""; return; }
    granted = data === true; checked = key;
    if (granted && typeof page !== "undefined" && page === "inicio" && typeof render === "function") render();
  }, 1500);
  async function call(body) {
    const { data, error } = await api.functions.invoke("sg10-correos", { body });
    if (error) { let d; try { d = await error.context?.json(); } catch (_) {} throw Error(d?.error || "No se han podido leer los correos."); }
    if (data?.error) throw Error(data.error);
    return data;
  }
  const who = v => { const m = String(v).match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>/); return m ? (m[1].trim() || m[2]) : String(v); };
  function when(ms, long) {
    if (!ms) return "";
    const d = new Date(ms), now = new Date();
    if (long) return d.toLocaleString("es-ES", { dateStyle: "full", timeStyle: "short" });
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleDateString("es-ES", { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
  }
  const size = n => n > 1e6 ? (n / 1e6).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB";
  const root = () => document.getElementById("sgMail");

  function listHtml() {
    if (S.error && !S.items.length) return `<p class="sgnotice">⚠ ${E(S.error)}</p>`;
    if (!S.items.length) return S.loading ? '<p class="muted sg-mail-empty">Cargando correos…</p>' : '<p class="muted sg-mail-empty">No hay correos.</p>';
    return S.items.map(m => `<button type="button" class="sg-mail-row${m.unread ? " unread" : ""}${S.open === m.id ? " open" : ""}" data-mail="${E(m.id)}">
      <span class="sg-mail-from">${E(who(S.folder === "sent" ? "Para: " + m.to : m.from))}</span><span class="sg-mail-date">${E(when(m.date))}</span>
      <span class="sg-mail-subject">${m.attachments ? "📎 " : ""}${E(m.subject || "(sin asunto)")}</span><span class="sg-mail-snippet">${E(m.snippet)}</span></button>`).join("")
      + (S.next ? `<button type="button" class="secondary sg-mail-more" data-more>${S.loading ? "Cargando…" : "Ver más correos"}</button>` : "");
  }
  function frame(m) {
    const csp = `default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:${S.images ? " https: http:" : ""};`;
    const body = m.html ?? `<pre style="white-space:pre-wrap;font:15px/1.5 system-ui,sans-serif;margin:0">${E(m.text)}</pre>`;
    const doc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank"><style>body{margin:14px;font:15px/1.5 system-ui,sans-serif;color:#182c20;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>${body}</body></html>`;
    // Sandbox without scripts or same-origin: the email cannot run code or reach the app.
    return `<iframe class="sg-mail-body" title="Contenido del correo" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" srcdoc="${E(doc)}"></iframe>`;
  }
  function composeHtml() {
    const c = S.compose;
    const files = c.files.map((f, i) => `<span class="sg-mail-chip">📎 ${E(f.name)} <small>${E(size(f.size))}</small> <button type="button" class="secondary" data-unfile="${i}" aria-label="Quitar ${E(f.name)}">✕</button></span>`).join("");
    return `<form class="sg-mail-compose" data-compose>
      <div class="sg-mail-actions"><button type="button" class="secondary" data-cancel>← Cancelar</button></div>
      <h2 class="sg-mail-title">${c.mode === "reply" ? "Responder" : c.mode === "forward" ? "Reenviar" : "Nuevo correo"}</h2>
      <p class="muted">Se envía desde ${E("serranogagocopias@gmail.com")}.</p>
      <label>Para<input name="to" type="text" inputmode="email" autocomplete="off" required placeholder="cliente@ejemplo.com, otro@ejemplo.com" value="${E(c.to)}"></label>
      <label>CC<input name="cc" type="text" inputmode="email" autocomplete="off" value="${E(c.cc)}"></label>
      <label>Asunto<input name="subject" type="text" maxlength="300" value="${E(c.subject)}"></label>
      <label>Mensaje<textarea name="text" rows="9">${E(c.text)}</textarea></label>
      ${c.forwarding ? `<p class="muted">Se reenvían también los ${c.forwarding} adjuntos del correo original.</p>` : ""}
      <div class="sg-mail-files">${files}<label class="secondary sg-mail-attach">📎 Adjuntar archivo<input type="file" multiple hidden data-attach></label></div>
      <p class="sg-mail-status" role="status">${E(c.status || "")}</p>
      <div class="actions"><button type="submit" class="primary" ${c.sending ? "disabled" : ""}>${c.sending ? "Enviando…" : "✉️ Enviar"}</button></div></form>`;
  }
  const plain = m => m.html ? (() => { const d = new DOMParser().parseFromString(m.html, "text/html"); d.querySelectorAll("style,script,head").forEach(x => x.remove()); return (d.body?.innerText || d.body?.textContent || "").replace(/\n{3,}/g, "\n\n").trim(); })() : String(m.text || "");
  const addr = v => String(v || "").match(/<([^>]+)>/)?.[1] || String(v || "").trim();
  function startCompose(mode) {
    const m = mode === "new" ? null : S.mail;
    const quote = m ? "\n\n----- " + (mode === "forward" ? "Mensaje reenviado" : "El " + when(m.date, true) + ", " + who(m.from) + " escribió") + " -----\n"
      + (mode === "forward" ? "De: " + m.from + "\nFecha: " + when(m.date, true) + "\nAsunto: " + (m.subject || "") + "\nPara: " + m.to + "\n\n" : "")
      + plain(m).split("\n").map(l => mode === "reply" ? "> " + l : l).join("\n") : "";
    const subject = m ? (mode === "reply" ? (/^re:/i.test(m.subject) ? m.subject : "Re: " + m.subject) : (/^(fwd?|rv):/i.test(m.subject) ? m.subject : "Rv: " + m.subject)) : "";
    S.compose = { mode, of: m?.id || null, to: mode === "reply" ? addr(m.replyTo || m.from) : "", cc: "", subject, text: quote, files: [], forwarding: mode === "forward" ? m.attachments.length : 0 };
    paint();
    setTimeout(() => root()?.querySelector(mode === "reply" ? "textarea" : "input[name=to]")?.focus(), 0);
  }
  function keep(form) { for (const k of ["to", "cc", "subject", "text"]) S.compose[k] = form.elements[k].value; }
  async function attach(input) {
    const form = input.closest("form"); keep(form);
    for (const f of input.files) {
      if (S.compose.files.reduce((n, x) => n + x.size, 0) + f.size > 18e6) { S.compose.status = "Los adjuntos no pueden pasar de 18 MB."; break; }
      const data = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = ko; r.readAsDataURL(f); });
      S.compose.files.push({ name: f.name, type: f.type || "application/octet-stream", size: f.size, data });
    }
    paint();
  }
  async function sendMail(form) {
    keep(form);
    const c = S.compose;
    if (!c.to.trim()) { c.status = "Pon al menos un destinatario."; return paint(); }
    c.sending = true; c.status = ""; paint();
    try {
      await call({ action: "send", to: c.to, cc: c.cc, subject: c.subject, text: c.text, mode: c.mode, of: c.of, files: c.files.map(({ name, type, data }) => ({ name, type, data })) });
      S.compose = null; (window.toast || (() => {}))("Correo enviado");
      if (S.folder === "sent") { cache.clear(); load(); } else paint();
    } catch (e) { c.sending = false; c.status = "⚠ " + e.message; paint(); }
  }
  function readerHtml() {
    if (S.compose) return composeHtml();
    if (!S.open) return '<div class="sg-mail-placeholder"><span aria-hidden="true">✉️</span><p>Elige un correo para leerlo.</p></div>';
    const m = S.mail;
    if (!m) return '<p class="muted">Abriendo correo…</p>';
    if (m.error) return `<p class="sgnotice">⚠ ${E(m.error)}</p>`;
    const remote = m.html && /<img[^>]+src=["']?https?:/i.test(m.html);
    return `<div class="sg-mail-actions"><button type="button" class="secondary sg-mail-back" data-back>← Volver a la lista</button>
      <button type="button" class="primary" data-reply>↩ Responder</button><button type="button" class="secondary" data-forward>↪ Reenviar</button></div>
      <h2 class="sg-mail-title">${E(m.subject || "(sin asunto)")}</h2>
      <p class="sg-mail-meta"><b>${E(who(m.from))}</b> <span class="muted">${E(m.from.match(/<([^>]+)>/)?.[1] || "")}</span><br>
      <span class="muted">Para: ${E(m.to)}${m.cc ? " · CC: " + E(m.cc) : ""}</span><br><span class="muted">${E(when(m.date, true))}</span></p>
      ${m.attachments.length ? `<div class="sg-mail-files">${m.attachments.map(a => `<button type="button" class="secondary" data-file="${E(a.part)}">📎 ${E(a.name)} <small>${E(size(a.size))}</small></button>`).join("")}</div>` : ""}
      ${remote && !S.images ? '<p class="sg-mail-images muted">Las imágenes de internet están ocultas. <button type="button" class="secondary" data-images>Mostrar imágenes</button></p>' : ""}
      ${frame(m)}`;
  }
  function paint() {
    const el = root(); if (!el) return;
    el.classList.toggle("reading", !!S.open || !!S.compose);
    el.querySelector(".sg-mail-list").innerHTML = listHtml();
    el.querySelector(".sg-mail-reader").innerHTML = readerHtml();
    el.querySelectorAll("[data-folder]").forEach(b => b.classList.toggle("active", b.dataset.folder === S.folder));
  }
  async function load(more) {
    if (S.loading) return;
    const seq = more ? S.seq : ++S.seq;
    S.loading = true; S.error = "";
    if (!more) { S.items = []; S.next = null; }
    paint();
    try {
      const r = await call({ action: "list", folder: S.folder, q: S.q, page: more ? S.next : null });
      if (seq !== S.seq) return;
      S.items = more ? S.items.concat(r.items) : r.items; S.next = r.next;
    } catch (e) { if (seq === S.seq) S.error = e.message; }
    finally { S.loading = false; if (seq === S.seq) paint(); }
  }
  async function open(id) {
    S.open = id; S.images = false; S.mail = cache.get(id) || null; paint();
    const row = S.items.find(m => m.id === id); if (row) row.unread = false;
    if (S.mail) return;
    try { const m = await call({ action: "read", message: id }); cache.set(id, m); if (S.open === id) S.mail = m; }
    catch (e) { if (S.open === id) S.mail = { error: e.message }; }
    if (S.open === id) paint();
  }
  async function file(part, button) {
    const tab = window.open("", "_blank");
    button.disabled = true;
    try {
      const a = await call({ action: "attachment", message: S.open, attachment: part });
      const bytes = Uint8Array.from(atob(a.data), c => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: a.type }));
      const viewable = /^(application\/pdf|image\/(png|jpe?g|gif|webp)|text\/plain)$/i.test(a.type);
      if (viewable && tab) tab.location.href = url;
      else { tab?.close(); const l = document.createElement("a"); l.href = url; l.download = a.name; document.body.append(l); l.click(); l.remove(); }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) { tab?.close(); (window.toast || alert)(e.message); }
    finally { button.disabled = false; }
  }
  function wire() {
    const el = root(); if (!el || el.dataset.wired) return;
    el.dataset.wired = "1";
    el.addEventListener("click", e => {
      const t = e.target.closest("button"); if (!t) return;
      if (t.dataset.mail) { S.compose = null; open(t.dataset.mail); }
      else if (t.dataset.folder) { S.folder = t.dataset.folder; S.open = null; S.mail = null; load(); }
      else if (t.hasAttribute("data-more")) load(true);
      else if (t.hasAttribute("data-back")) { S.open = null; S.mail = null; paint(); }
      else if (t.hasAttribute("data-new")) startCompose("new");
      else if (t.hasAttribute("data-reply")) startCompose("reply");
      else if (t.hasAttribute("data-forward")) startCompose("forward");
      else if (t.hasAttribute("data-cancel")) { S.compose = null; paint(); }
      else if (t.dataset.unfile) { keep(t.closest("form")); S.compose.files.splice(Number(t.dataset.unfile), 1); paint(); }
      else if (t.hasAttribute("data-refresh")) { cache.clear(); load(); }
      else if (t.hasAttribute("data-images")) { S.images = true; paint(); }
      else if (t.dataset.file) file(t.dataset.file, t);
    });
    el.addEventListener("submit", e => {
      e.preventDefault();
      if (e.target.matches("[data-compose]")) return sendMail(e.target);
      S.q = e.target.elements.q.value.trim(); S.open = null; S.mail = null; S.compose = null; load();
    });
    el.addEventListener("change", e => { if (e.target.matches("[data-attach]")) attach(e.target); });
    if (!S.items.length) load(); else paint();
  }
  window.sg10Correos = () => {
    if (!allowed()) return '<div class="card"><h2>Correos</h2><p>Esta cuenta no tiene permiso para ver los correos de la empresa.</p></div>';
    setTimeout(wire, 0);
    return `<section id="sgMail" class="sg-mail">
      <div class="sg-mail-bar"><h2>✉️ Correos</h2>
        <div class="sg-mail-folders" role="tablist">${[["inbox", "Recibidos"], ["sent", "Enviados"], ["all", "Todos"]].map(([k, l]) => `<button type="button" class="secondary${S.folder === k ? " active" : ""}" data-folder="${k}">${l}</button>`).join("")}</div>
        <form class="sg-mail-search" role="search"><input name="q" type="search" placeholder="Buscar: cliente, factura, asunto…" value="${E(S.q)}" aria-label="Buscar correos"><button type="submit" class="secondary">Buscar</button></form>
        <button type="button" class="secondary" data-refresh title="Actualizar">🔄</button><button type="button" class="primary" data-new>✏️ Redactar</button></div>
      <div class="sg-mail-panes"><div class="sg-mail-list" aria-label="Lista de correos"></div><div class="sg-mail-reader"></div></div>
      <p class="muted sg-mail-note">Desde aquí se lee, se responde y se envía. No se borra nada.</p></section>`;
  };
  const style = document.createElement("style");
  style.id = "sg-mail-style";
  style.textContent = `
.sg-mail-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}.sg-mail-bar h2{margin:0 auto 0 0}
.sg-mail-folders{display:flex;gap:4px}.sg-mail-folders button.active{background:#103d2b!important;color:#fff!important}
.sg-mail-search{display:flex;gap:6px;flex:1 1 260px;margin:0}.sg-mail-search input{flex:1;min-width:0}
.sg-mail-list{display:flex;flex-direction:column;background:#fffdf7;border:1.5px solid #b99552;border-radius:14px;overflow:hidden}
.sg-mail-row{display:grid!important;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;text-align:left!important;background:transparent!important;border:0!important;border-bottom:1px solid #eadfca!important;border-radius:0!important;padding:10px 14px!important;color:#182c20!important;box-shadow:none!important;min-height:0!important;height:auto!important;max-height:none!important;line-height:1.35!important;white-space:normal!important;font-size:15px!important;width:100%;flex:none!important}
.sg-mail-row>span{display:block;min-width:0}
.sg-mail-row:hover{background:#f6efe0!important}.sg-mail-row.open{background:#e6efe8!important;box-shadow:inset 4px 0 #103d2b!important}
.sg-mail-from,.sg-mail-subject,.sg-mail-snippet{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sg-mail-from{font-weight:600}.sg-mail-date{font-size:.85em;color:#738278}.sg-mail-subject{grid-column:1/-1}.sg-mail-snippet{grid-column:1/-1;font-size:.85em;color:#738278}
.sg-mail-row.unread .sg-mail-from,.sg-mail-row.unread .sg-mail-subject{font-weight:800;color:#0d3322}
.sg-mail-more{margin:10px!important}.sg-mail-empty{padding:16px}
.sg-mail-reader{background:#fffdf7;border:1.5px solid #b99552;border-radius:14px;padding:14px 18px;min-width:0}
.sg-mail-title{margin:4px 0 8px}.sg-mail-meta{margin:0 0 10px;line-height:1.5;overflow-wrap:anywhere}
.sg-mail-files{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}.sg-mail-files small{opacity:.7}
.sg-mail-body{width:100%;height:70dvh;border:1px solid #eadfca;border-radius:10px;background:#fff}
.sg-mail-placeholder{display:grid;place-items:center;text-align:center;color:#738278;min-height:300px}.sg-mail-placeholder span{font-size:54px}
.sg-mail-note{font-size:.85em;margin-top:8px}
.sg-mail-actions{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}
.sg-mail-compose label{display:block;margin-top:8px}.sg-mail-compose input[type=text],.sg-mail-compose textarea{width:100%;box-sizing:border-box}
.sg-mail-attach input{display:none!important}
.sg-mail-compose textarea{min-height:170px;font:inherit;line-height:1.45}
.sg-mail-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid #eadfca;border-radius:10px;padding:4px 6px 4px 10px;background:#fff}
.sg-mail-chip button{min-height:0!important;padding:2px 8px!important}
.sg-mail-attach{display:inline-flex!important;align-items:center;cursor:pointer;padding:8px 12px;border-radius:10px;margin:0!important}
.sg-mail-status{min-height:1.2em;color:#9e2525}
.sg-mail:not(.reading) .sg-mail-reader{display:none}.sg-mail.reading .sg-mail-list{display:none}
@media screen and (min-width:960px) and (hover:hover) and (pointer:fine){
 .sg-mail-panes{display:grid;grid-template-columns:minmax(320px,38%) minmax(0,1fr);gap:16px;align-items:start}
 .sg-mail .sg-mail-list{display:flex!important}
 .sg-mail .sg-mail-reader{display:block!important}
 .sg-mail-list{max-height:calc(100dvh - 210px);overflow-y:auto}
 .sg-mail .sg-mail-reader:has(.sg-mail-compose){max-height:calc(100dvh - 210px);overflow-y:auto}
 .sg-mail-back{display:none!important}
 .sg-mail-compose [data-cancel]{display:inline-flex!important}
 .sg-mail-body{height:calc(100dvh - 380px);min-height:360px}
}`;
  document.head.append(style);
})();
