// Correos: the company Gmail (serranogagocopias) inside the app: list, read, attachments, write, reply and forward.
// Incidencias: the credit notes and claims of each client, to tick off when they are solved.
(() => {
  const ui = window.sgSimple, E = ui.E;
  const S = { folder: "inbox", q: "", items: [], next: null, loading: false, error: "", open: null, mail: null, images: false, seq: 0, compose: null,
    cases: null, casesAt: 0, casesBusy: false, casesError: "", days: 15, done: false, undo: null, credit: null, say: "" };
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
    if (S.folder === "cases") return casesHtml();
    if (S.error && !S.items.length) return `<p class="sgs-status bad" role="status">${E(S.error)}</p><button type="button" class="sgs-second" data-refresh>Volver a intentarlo</button>`;
    if (!S.items.length) return `<p class="sgs-muted">${S.loading ? "Cargando correos…" : S.q ? "No hay ningún correo con «" + E(S.q) + "»." : "No hay correos."}</p>`;
    return `<div class="sgs-list">${S.items.map(m => `<button type="button" class="sgs-row sg-mail-row${m.unread ? " unread" : ""}${S.open === m.id ? " open" : ""}" data-mail="${E(m.id)}">
      <span><span class="sg-mail-line"><b>${E(who(S.folder === "sent" ? m.to : m.from))}</b><small>${E(when(m.date))}</small></span><small>${E(m.subject || "(sin asunto)")}${m.attachments ? " · Con archivo" : ""}</small></span></button>`).join("")}</div>`
      + (S.next ? `<button type="button" class="sgs-link" data-more>${S.loading ? "Cargando…" : "Ver más correos"}</button>` : "");
  }

  // ---- Incidencias por cliente ----
  const clients = () => (typeof records !== "undefined" ? records.clients : []).map(r => ({ id: r.id, name: r.data?.name || "Cliente", email: r.data?.email || "" })).sort((a, b) => a.name.localeCompare(b.name, "es"));
  const subject = v => String(v || "").replace(/^(\s*(re|rv|fw|fwd|ref)\s*:\s*)+/i, "").trim();
  function kindOf(text) {
    const t = ui.plain(text);
    if (/\b(falta|faltan|faltante|faltantes|peso)\b/.test(t)) return "Falta mercancía";
    if (/\b(mal estado|danad[ao]s?|averia|averiad[ao]s?|calidad|podrid[ao]s?)\b/.test(t)) return "Género en mal estado";
    return /\breclamacion/.test(t) ? "Reclamación" : "Incidencia";
  }
  // One entry per matter: the replies and forwards of a claim are the same claim.
  function groupCases(rows, mails, people) {
    const cases = new Map();
    for (const row of rows) {
      const key = row.source === "abono" ? "abono " + row.ref : "correo " + ui.plain(subject(row.title));
      if (!cases.has(key)) cases.set(key, { key, source: row.source, refs: [], client: null, day: row.day, title: subject(row.title), total: row.total, number: row.number, hash: row.hash, resolved: true });
      const item = cases.get(key), mail = mails.get(row.ref);
      item.refs.push(row.ref);
      if (row.day > item.day) item.day = row.day;
      item.resolved &&= row.resolved;
      item.client ||= row.client;
      if (mail && !item.guess) {
        const known = people.find(c => c.email && [mail.from, mail.to].some(v => String(v).toLowerCase().includes(c.email.toLowerCase())));
        item.guess = known?.id || ui.clientIn([mail.subject, mail.from, mail.to, mail.snippet].join(" "), people);
      }
      item.guess ||= row.source === "correo" ? ui.clientIn(row.title, people) : null;
    }
    return [...cases.values()].map(item => ({ ...item, client: item.client || item.guess || null })).sort((a, b) => b.day.localeCompare(a.day));
  }
  window.sg10GroupCases = groupCases;
  const casesNow = () => (S.cases || []).filter(c => c.resolved === S.done);
  const pending = () => (S.cases || []).filter(c => !c.resolved).length;
  function casesHtml() {
    if (!S.cases) return S.casesError ? `<p class="sgs-status bad" role="status">${E(S.casesError)}</p><button type="button" class="sgs-second" data-refresh>Volver a intentarlo</button>` : '<p class="sgs-muted">Buscando abonos y reclamaciones…</p>';
    const people = clients(), groups = new Map();
    for (const item of casesNow()) { const id = people.some(c => c.id === item.client) ? item.client : ""; if (!groups.has(id)) groups.set(id, []); groups.get(id).push(item); }
    const nameOf = id => people.find(c => c.id === id)?.name || "¿De qué cliente es?";
    const order = [...groups.keys()].sort((a, b) => !a - !b || nameOf(a).localeCompare(nameOf(b), "es"));
    const undo = `<p class="sgs-status${S.casesError ? " bad" : ""}" role="status">${E(S.casesError || S.say)}${S.undo ? ' <button type="button" class="sgs-link" data-undo>Deshacer</button>' : ""}</p>`;
    return undo + order.map(id => { const items = groups.get(id); return `<section class="sgs-list"><div class="sg-case-head"><h3>${E(nameOf(id))}</h3><span>${S.done ? (items.length === 1 ? "1 resuelta" : items.length + " resueltas") : items.length === 1 ? "1 pendiente" : items.length + " pendientes"}</span></div>
      ${items.map(item => { const credit = item.source === "abono";
        const title = credit ? "Abono" + (item.total == null ? "" : " de " + ui.euro(Math.abs(Number(item.total)))) : kindOf(item.title);
        const text = [credit ? item.title || "Asentador sin nombre" : item.title, ui.dayName(item.day, today()).toLowerCase()].join(" · ");
        return `<div class="sgs-row sg-case"><button type="button" class="sg-case-open" data-case="${E(item.key)}"><b>${E(title)}</b><small>${E(text)}</small></button>
          ${id ? `<button type="button" class="sgs-second sgs-small" data-solve="${E(item.key)}">${S.done ? "Reabrir" : "Resuelto"}</button>` : `<select data-give="${E(item.key)}" aria-label="Cliente de ${E(title)}"><option value="">Elegir</option>${people.map(c => `<option value="${E(c.id)}">${E(c.name)}</option>`).join("")}</select>`}</div>`; }).join("")}</section>`; }).join("")
      + (order.length ? "" : `<p class="sgs-muted">${S.done ? "Todavía no hay ninguna resuelta" : "No hay nada pendiente"} en los últimos ${S.days} días.</p>`)
      + `<div><button type="button" class="sgs-link" data-done>${S.done ? "Ver las pendientes" : "Ver las resueltas"}</button></div>`
      + (S.days < 180 ? '<div><button type="button" class="sgs-link" data-longer>Ver las más antiguas</button></div>' : "");
  }
  let caseTurn = 0;
  async function loadCases() {
    const turn = ++caseTurn, days = S.days;
    S.casesBusy = true;
    const { data, error } = await api.rpc("sg10_client_cases", { space: workspace, from_day: ui.addDays(today(), -days) });
    if (turn !== caseTurn) return;
    S.casesBusy = false; S.casesAt = Date.now();
    if (error) { S.casesError = "No se han podido leer las incidencias. " + error.message; return paint(true); }
    S.casesError = "";
    const people = clients();
    S.cases = groupCases(data, new Map(), people); paint(true);
    // The sender says whose claim it is when the subject does not.
    if (data.some(row => row.source === "correo" && !row.client)) try {
      const found = await call({ action: "list", folder: "all", q: "newer_than:" + (days + 1) + "d subject:(reclamación OR reclamacion OR incidencia OR faltante OR faltantes OR avería)", page: null });
      if (turn === caseTurn) { S.cases = groupCases(data, new Map(found.items.map(m => [m.id, m])), people); paint(true); }
    } catch (_) { /* Without it they stay under «¿De qué cliente es?». */ }
  }
  async function setCase(item, change) {
    const before = { client: item.client, resolved: item.resolved };
    if (item.source === "abono" && change.client) {
      // The credit note itself takes the client, so it also counts in Facturas and Comisiones.
      const given = await api.rpc("sg10_assign_invoice_client", { space: workspace, invoice: item.refs[0], client: change.client });
      if (given.error) { S.casesError = "No se ha guardado. " + given.error.message; return paint(); }
    }
    Object.assign(item, change); S.casesError = ""; paint();
    const { error } = await api.rpc("sg10_set_client_case", { space: workspace, source: item.source, refs: item.refs.slice(0, 50), resolved: "resolved" in change ? change.resolved : null, client: item.client || null });
    if (error) { Object.assign(item, before); S.undo = null; S.say = ""; S.casesError = "No se ha guardado. " + error.message; paint(); }
    return !error;
  }
  async function solve(item, resolved) {
    S.undo = { item, resolved: !resolved }; S.say = resolved ? "Marcada como resuelta." : "Vuelve a estar pendiente.";
    await setCase(item, { resolved });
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
    const files = c.files.map((f, i) => `<span class="sg-mail-chip">${E(f.name)} <small>${E(size(f.size))}</small> <button type="button" class="secondary" data-unfile="${i}" aria-label="Quitar ${E(f.name)}">✕</button></span>`).join("");
    return `<form class="sg-mail-compose" data-compose>
      <h2 class="sg-mail-title">${c.mode === "reply" ? "Responder" : c.mode === "forward" ? "Reenviar" : "Nuevo correo"}</h2>
      <p class="sgs-muted">Se envía desde ${E("serranogagocopias@gmail.com")}.</p>
      <label>Para<input name="to" type="text" inputmode="email" autocomplete="off" required placeholder="cliente@ejemplo.com, otro@ejemplo.com" value="${E(c.to)}"></label>
      <label>Copia a (si hace falta)<input name="cc" type="text" inputmode="email" autocomplete="off" value="${E(c.cc)}"></label>
      <label>Asunto<input name="subject" type="text" maxlength="300" value="${E(c.subject)}"></label>
      <label>Mensaje<textarea name="text" rows="9">${E(c.text)}</textarea></label>
      ${c.forwarding ? `<p class="muted">Se reenvían también los ${c.forwarding} adjuntos del correo original.</p>` : ""}
      <div class="sg-mail-files">${files}<label class="secondary sg-mail-attach">Añadir un archivo<input type="file" multiple hidden data-attach></label></div>
      <p class="sg-mail-status" role="status">${E(c.status || "")}</p>
      <div class="sgs-foot"><button type="button" class="sgs-second" data-cancel>Cancelar</button><button type="submit" class="sgs-main" ${c.sending ? "disabled" : ""}>${c.sending ? "Enviando…" : "Enviar"}</button></div></form>`;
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
    const back = `<div class="sgs-top sg-mail-head">${ui.back(S.folder === "cases" ? "Incidencias" : S.folder === "sent" ? "Enviados" : "Recibidos")}</div>`;
    if (S.credit) return back + `<h2 class="sg-mail-title">Abono de ${E(S.credit.title || "asentador sin nombre")}</h2><p class="sgs-muted">${E([S.credit.number ? "N.º " + S.credit.number : "", ui.euro(S.credit.total), ui.dayName(S.credit.day, today())].filter(Boolean).join(" · "))}</p><div class="sgs-pdf" data-credit></div>`;
    if (!S.open) return `<div class="sgs-empty">${S.folder === "cases" ? "Toca una incidencia para ver el correo o el abono." : "Elige un correo para leerlo."}</div>`;
    const m = S.mail;
    if (!m) return back + '<p class="sgs-muted">Abriendo correo…</p>';
    if (m.error) return back + `<p class="sgs-status bad">${E(m.error)}</p>`;
    const remote = m.html && /<img[^>]+src=["']?https?:/i.test(m.html);
    return `${back}
      <h2 class="sg-mail-title">${E(m.subject || "(sin asunto)")}</h2>
      <p class="sg-mail-meta"><b>${E(who(m.from))}</b> <span class="muted">${E(m.from.match(/<([^>]+)>/)?.[1] || "")}</span><br>
      <span class="muted">Para: ${E(m.to)}${m.cc ? " · CC: " + E(m.cc) : ""}</span><br><span class="muted">${E(when(m.date, true))}</span></p>
      ${m.attachments.length ? `<div class="sg-mail-files">${m.attachments.map(a => `<button type="button" class="secondary" data-file="${E(a.part)}">${E(a.name)} <small>${E(size(a.size))}</small></button>`).join("")}</div>` : ""}
      ${remote && !S.images ? '<p class="sg-mail-images muted">Las imágenes de internet están ocultas. <button type="button" class="secondary" data-images>Mostrar imágenes</button></p>' : ""}
      ${frame(m)}
      <div class="sgs-foot"><button type="button" class="sgs-second" data-forward>Reenviar</button><button type="button" class="sgs-main" data-reply>Responder</button></div>`;
  }
  function paint(listOnly) {
    const el = root(); if (!el) return;
    el.querySelector(".sgs-panes").classList.toggle("open", !!S.open || !!S.compose || !!S.credit);
    el.querySelector("[data-list]").innerHTML = listHtml();
    const reader = el.querySelector(".sgs-right"), showing = S.compose ? "" : S.credit ? "abono " + S.credit.key : S.mail ? S.open + S.images : "";
    // What is being read is not reloaded when only the list changes.
    if (!(listOnly === true && S.compose) && (!showing || reader.dataset.showing !== showing)) {
      reader.innerHTML = readerHtml(); reader.dataset.showing = showing;
      const credit = S.credit;
      if (credit && !S.compose) void ui.invoicePdf(reader.querySelector("[data-credit]"), credit.hash, () => S.credit === credit && !!root());
    }
    const count = S.cases ? pending() : 0;
    el.querySelector("[data-folder=cases]").textContent = "Incidencias" + (count ? " (" + count + ")" : "");
    el.querySelectorAll("[data-folder]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.folder === S.folder)));
    el.querySelector(".sg-mail-search").hidden = S.folder === "cases";
  }
  async function load(more) {
    if (S.loading) return;
    const seq = more ? S.seq : ++S.seq;
    S.loading = true; S.error = "";
    if (!more) { S.items = []; S.next = null; }
    paint();
    try {
      const r = await call({ action: "list", folder: S.q && S.folder === "inbox" ? "all" : S.folder, q: S.q, page: more ? S.next : null });
      if (seq !== S.seq) return;
      S.items = more ? S.items.concat(r.items) : r.items; S.next = r.next;
    } catch (e) { if (seq === S.seq) S.error = e.message; }
    finally { S.loading = false; if (seq === S.seq) paint(); }
  }
  async function open(id) {
    S.open = id; S.credit = null; S.images = false; S.mail = cache.get(id) || null; paint();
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
      const item = S.cases?.find(c => c.key === (t.dataset.case || t.dataset.solve));
      if (t.dataset.mail) { S.compose = null; open(t.dataset.mail); el.scrollIntoView({ block: "start" }); }
      else if (t.dataset.folder) { S.folder = t.dataset.folder; S.open = S.mail = S.credit = S.compose = null; S.say = ""; S.undo = null; if (S.folder === "cases") { paint(); if (!S.casesBusy) loadCases(); } else load(); }
      else if (t.dataset.case && item) { S.compose = null; if (item.source === "correo") open(item.refs[0]); else { S.open = S.mail = null; S.credit = item; paint(); } el.scrollIntoView({ block: "start" }); }
      else if (t.dataset.solve && item) void solve(item, !item.resolved);
      else if (t.hasAttribute("data-undo") && S.undo) { const last = S.undo; S.undo = null; S.say = "Deshecho."; void setCase(last.item, { resolved: last.resolved }); }
      else if (t.hasAttribute("data-done")) { S.done = !S.done; S.say = ""; S.undo = null; paint(); }
      else if (t.hasAttribute("data-longer")) { S.days = S.days < 60 ? 60 : 180; S.cases = null; paint(); loadCases(); }
      else if (t.hasAttribute("data-more")) load(true);
      else if (t.hasAttribute("data-back")) { S.open = S.mail = S.credit = null; paint(); }
      else if (t.hasAttribute("data-new")) startCompose("new");
      else if (t.hasAttribute("data-reply")) startCompose("reply");
      else if (t.hasAttribute("data-forward")) startCompose("forward");
      else if (t.hasAttribute("data-cancel")) { S.compose = null; paint(); }
      else if (t.dataset.unfile) { keep(t.closest("form")); S.compose.files.splice(Number(t.dataset.unfile), 1); paint(); }
      else if (t.hasAttribute("data-refresh")) { cache.clear(); if (S.folder === "cases") loadCases(); else load(); }
      else if (t.hasAttribute("data-images")) { S.images = true; paint(); }
      else if (t.dataset.file) file(t.dataset.file, t);
    });
    el.addEventListener("submit", e => {
      e.preventDefault();
      if (e.target.matches("[data-compose]")) return sendMail(e.target);
      S.q = e.target.elements.q.value.trim(); S.open = S.mail = S.credit = S.compose = null; load();
    });
    el.addEventListener("change", async e => {
      if (e.target.matches("[data-attach]")) return attach(e.target);
      const item = e.target.dataset.give && e.target.value && S.cases?.find(c => c.key === e.target.dataset.give);
      if (item) { S.say = "Guardado."; S.undo = null; await setCase(item, { client: e.target.value }); }
    });
    el.addEventListener("input", e => { const form = e.target.closest("[data-compose]"); if (form && S.compose && e.target.type !== "file") keep(form); });
    if (S.folder === "cases" || S.items.length) paint(); else load();
    if (!S.casesBusy && Date.now() - S.casesAt > 60_000) loadCases();
  }
  window.sg10Correos = () => {
    if (!allowed()) return '<div class="card"><h2>Correos</h2><p>Esta cuenta no tiene permiso para ver los correos de la empresa.</p></div>';
    setTimeout(wire, 0);
    return `<section id="sgMail" class="sgs sg-mail"><div class="sgs-panes"><div class="sgs-left">
      <div class="sgs-top"><h2>Correos</h2>
        <div class="sgs-tabs">${[["inbox", "Recibidos"], ["sent", "Enviados"], ["cases", "Incidencias"]].map(([k, l]) => `<button type="button" data-folder="${k}" aria-pressed="${S.folder === k}">${l}</button>`).join("")}</div>
        <form class="sg-mail-search" role="search"><input name="q" type="search" enterkeyhint="search" placeholder="Buscar cliente o puesto" value="${E(S.q)}" aria-label="Buscar correos"><button type="submit" class="sgs-second sgs-small">Buscar</button></form></div>
      <div data-list></div><button type="button" class="sgs-link" data-refresh>Actualizar</button>
      <div class="sgs-foot"><button type="button" class="sgs-main" data-new>Escribir correo</button></div></div><div class="sgs-right"></div></div></section>`;
  };
  window.addEventListener("sg10-section", () => { S.open = S.mail = S.credit = S.undo = null; S.say = ""; });
  // From a notice: opens that mail.
  window.sg10ShowMail = id => { S.folder = "cases"; S.compose = null; go("correos"); void open(id); };
  const style = document.createElement("style");
  style.id = "sg-mail-style";
  style.textContent = `
.sg-mail-search{display:flex;gap:8px;margin:0;align-items:center}.sg-mail-search[hidden]{display:none}.sg-mail-search input{flex:1;min-width:0;margin:0}
.sg-mail-line{display:flex;justify-content:space-between;gap:10px;align-items:baseline}.sg-mail-line small{white-space:nowrap}
.sg-mail .sg-mail-row b{font-weight:500}.sg-mail .sg-mail-row.unread b{font-weight:800}.sg-mail .sg-mail-row.unread{background:#f0f6f1!important}
.sg-mail .sg-mail-row small{overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.sg-case-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;background:#eef4ee;border-bottom:1px solid var(--line)}.sg-case-head h3{font-size:19px}.sg-case-head span{font-size:15px;font-weight:700;color:#8a4b00;white-space:nowrap}
.sgs .sg-case-open{flex:1;min-width:0;min-height:52px!important;display:flex;flex-direction:column;justify-content:center;gap:2px;text-align:left!important;border:0!important;background:transparent!important;color:#202b25!important;padding:0!important;box-shadow:none!important;white-space:normal!important;font-weight:400!important}
.sg-case-open small{overflow-wrap:anywhere}.sg-case select{width:124px;flex:none;min-height:44px;margin:0;padding:6px;font-size:16px;font-weight:700;border:2px solid var(--g);border-radius:12px;color:var(--g);background:#fff}
.sg-mail-title{margin:4px 0 8px}.sg-mail-meta{margin:0 0 10px;line-height:1.5;overflow-wrap:anywhere}
.sg-mail-files{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}.sg-mail-files small{opacity:.7}
.sg-mail-body{width:100%;height:70dvh;border:1px solid #eadfca;border-radius:10px;background:#fff}
.sg-mail-compose label{display:block;margin-top:8px}.sg-mail-compose input[type=text],.sg-mail-compose textarea{width:100%;box-sizing:border-box}
.sg-mail-attach input{display:none!important}
.sg-mail-compose textarea{min-height:170px;font:inherit;line-height:1.45}
.sg-mail-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid #eadfca;border-radius:10px;padding:4px 6px 4px 10px;background:#fff}
.sg-mail-chip button{min-height:0!important;padding:2px 8px!important}
.sg-mail-attach{display:inline-flex!important;align-items:center;cursor:pointer;padding:8px 12px;border-radius:10px;margin:0!important}
.sg-mail-status{min-height:1.2em;color:#9e2525}
@media screen and (min-width:960px) and (hover:hover) and (pointer:fine){.sg-mail-body{height:calc(100dvh - 330px);min-height:360px}.sg-mail-head{display:none}}`;
  document.head.append(style);
})();
