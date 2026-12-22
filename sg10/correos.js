// Correos: read-only Gmail inbox of the company for the owner (list, read, attachments).
(() => {
  const E = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const S = { folder: "inbox", q: "", items: [], next: null, loading: false, error: "", open: null, mail: null, images: false, seq: 0 };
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
    const { data, error } = await api.rpc("sg10_can_read_mail", { space: workspace }).catch(e => ({ error: e }));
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
  function readerHtml() {
    if (!S.open) return '<div class="sg-mail-placeholder"><span aria-hidden="true">✉️</span><p>Elige un correo para leerlo.</p></div>';
    const m = S.mail;
    if (!m) return '<p class="muted">Abriendo correo…</p>';
    if (m.error) return `<p class="sgnotice">⚠ ${E(m.error)}</p>`;
    const remote = m.html && /<img[^>]+src=["']?https?:/i.test(m.html);
    return `<button type="button" class="secondary sg-mail-back" data-back>← Volver a la lista</button>
      <h2 class="sg-mail-title">${E(m.subject || "(sin asunto)")}</h2>
      <p class="sg-mail-meta"><b>${E(who(m.from))}</b> <span class="muted">${E(m.from.match(/<([^>]+)>/)?.[1] || "")}</span><br>
      <span class="muted">Para: ${E(m.to)}${m.cc ? " · CC: " + E(m.cc) : ""}</span><br><span class="muted">${E(when(m.date, true))}</span></p>
      ${m.attachments.length ? `<div class="sg-mail-files">${m.attachments.map(a => `<button type="button" class="secondary" data-file="${E(a.part)}">📎 ${E(a.name)} <small>${E(size(a.size))}</small></button>`).join("")}</div>` : ""}
      ${remote && !S.images ? '<p class="sg-mail-images muted">Las imágenes de internet están ocultas. <button type="button" class="secondary" data-images>Mostrar imágenes</button></p>' : ""}
      ${frame(m)}`;
  }
  function paint() {
    const el = root(); if (!el) return;
    el.classList.toggle("reading", !!S.open);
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
      if (t.dataset.mail) open(t.dataset.mail);
      else if (t.dataset.folder) { S.folder = t.dataset.folder; S.open = null; S.mail = null; load(); }
      else if (t.hasAttribute("data-more")) load(true);
      else if (t.hasAttribute("data-back")) { S.open = null; S.mail = null; paint(); }
      else if (t.hasAttribute("data-refresh")) { cache.clear(); load(); }
      else if (t.hasAttribute("data-images")) { S.images = true; paint(); }
      else if (t.dataset.file) file(t.dataset.file, t);
    });
    el.querySelector("form").addEventListener("submit", e => { e.preventDefault(); S.q = e.target.elements.q.value.trim(); S.open = null; S.mail = null; load(); });
    if (!S.items.length) load(); else paint();
  }
  window.sg10Correos = () => {
    if (!allowed()) return '<div class="card"><h2>Correos</h2><p>Esta cuenta no tiene permiso para ver los correos de la empresa.</p></div>';
    setTimeout(wire, 0);
    return `<section id="sgMail" class="sg-mail">
      <div class="sg-mail-bar"><h2>✉️ Correos</h2>
        <div class="sg-mail-folders" role="tablist">${[["inbox", "Recibidos"], ["sent", "Enviados"], ["all", "Todos"]].map(([k, l]) => `<button type="button" class="secondary${S.folder === k ? " active" : ""}" data-folder="${k}">${l}</button>`).join("")}</div>
        <form class="sg-mail-search" role="search"><input name="q" type="search" placeholder="Buscar: cliente, factura, asunto…" value="${E(S.q)}" aria-label="Buscar correos"><button type="submit" class="secondary">Buscar</button></form>
        <button type="button" class="secondary" data-refresh title="Actualizar">🔄</button></div>
      <div class="sg-mail-panes"><div class="sg-mail-list" aria-label="Lista de correos"></div><div class="sg-mail-reader"></div></div>
      <p class="muted sg-mail-note">Solo lectura: desde aquí no se envía ni se borra nada.</p></section>`;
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
.sg-mail:not(.reading) .sg-mail-reader{display:none}.sg-mail.reading .sg-mail-list{display:none}
@media screen and (min-width:960px) and (hover:hover) and (pointer:fine){
 .sg-mail-panes{display:grid;grid-template-columns:minmax(320px,38%) minmax(0,1fr);gap:16px;align-items:start}
 .sg-mail .sg-mail-list{display:flex!important}
 .sg-mail .sg-mail-reader{display:block!important}
 .sg-mail-list{max-height:calc(100dvh - 210px);overflow-y:auto}
 .sg-mail-back{display:none!important}
 .sg-mail-body{height:calc(100dvh - 380px);min-height:360px}
}`;
  document.head.append(style);
})();
