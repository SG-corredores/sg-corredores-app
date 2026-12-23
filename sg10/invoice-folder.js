// Facturas: every invoice in one place. Choose a client or see them all, open one, say whose it is,
// send it by email from serranogagocopias or let the client see it in their Zona Clientes.
(() => {
  const ui = window.sgSimple, E = ui.E;
  const DAYS = 7;
  const fresh = () => ({ client: "", review: false, from: "", to: "", shown: 2, rows: [], loading: false, at: 0, key: "", open: null, picking: false, picked: new Set(), mail: null, scan: null, change: false, status: "", bad: false });
  let S = fresh(), account = "", seq = 0, painted = "";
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
    if (granted && typeof page !== "undefined" && ["inicio","facturas"].includes(page) && typeof render === "function") render();
  }, 1500);

  const clients = () => (typeof records !== "undefined" ? records.clients : []).map(r => ({ id: r.id, name: r.data?.name || "Cliente", email: r.data?.email || "" }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  const root = () => document.getElementById("sgFolder");
  const range = () => ({ from: S.from || ui.addDays(today(), S.client ? -30 : 1 - DAYS), to: S.to || today() });
  const current = () => S.rows.find(r => r.id === S.open);
  const nameOf = id => clients().find(c => c.id === id)?.name || "";
  const say = (text, bad = false) => { S.status = text; S.bad = bad; paint(); };

  async function load(force) {
    const r = range(), key = [account, S.client, r.from, r.to].join("|");
    if (!force && S.key === key && (S.loading || Date.now() - S.at < 30_000)) return paint();
    const turn = ++seq;
    if (S.key !== key) S.rows = [];
    S.key = key; S.loading = true; paint();
    const { data, error } = S.client
      ? await api.rpc("sg10_client_invoice_folder", { space: workspace, client: S.client, from_day: r.from, to_day: r.to })
      : await api.rpc("sg10_invoice_tray", { space: workspace, from_day: r.from, to_day: r.to });
    if (turn !== seq) return;
    S.loading = false; S.at = Date.now();
    if (error) return say("No se han podido leer las facturas. " + error.message, true);
    S.rows = data.map(x => S.client ? { ...x, client: S.client } : x).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (S.open && !current()) S.open = null;
    S.picked = new Set([...S.picked].filter(id => S.rows.some(x => x.id === id)));
    paint();
  }
  const detail = r => {
    const who = r.supplier || "Asentador sin nombre";
    if (!r.client) return ["Toca para decir de quién es", "warn"];
    if (r.emailed_at) return [who + " · Ya enviada", "ok"];
    if (r.kind === "otro") return [who + " · Puede que no sea una factura", "warn"];
    if ((r.warnings || []).some(w => /repetida/i.test(w))) return [who + " · Puede estar repetida", "warn"];
    return [(r.kind === "abono" ? "Abono de " : "") + who, ""];
  };
  function rowHtml(r) {
    const [text, css] = detail(r), title = S.client ? r.supplier || "Asentador sin nombre" : nameOf(r.client) || r.supplier || "Sin cliente";
    const small = S.client ? [(r.kind === "abono" ? "Abono" : "Factura") + (r.number ? " n.º " + r.number : ""), r.emailed_at ? "Ya enviada" : ""].filter(Boolean).join(" · ") : text;
    const inside = `<span><b>${E(title)}</b><small class="${S.client ? r.emailed_at ? "ok" : "" : css}">${E(small)}</small></span><span class="sgs-num">${E(ui.euro(r.total))}${S.picking ? "" : ui.arrow}</span>`;
    return S.picking ? `<label class="sgs-row"><input type="checkbox" data-pick="${E(r.id)}"${S.picked.has(r.id) ? " checked" : ""}${r.hash ? "" : " disabled"}>${inside}</label>`
      : `<button type="button" class="sgs-row${S.open === r.id ? " open" : ""}" data-row="${E(r.id)}">${inside}</button>`;
  }
  function listHtml() {
    const lost = S.rows.filter(r => !r.client), rows = S.review ? lost : S.rows;
    const days = [...new Set(rows.map(r => r.date))], seen = S.client || S.review ? days : days.slice(0, S.shown), r = range();
    const top = `<div class="sgs-top"><h2>Facturas</h2><label>¿De qué cliente?<select data-client><option value="">Todos los clientes</option>${clients().map(c => `<option value="${E(c.id)}"${c.id === S.client ? " selected" : ""}>${E(c.name)}</option>`).join("")}</select></label>
      ${S.client ? "" : `<div class="sgs-tabs"><button type="button" data-tab="" aria-pressed="${!S.review}">Todas</button><button type="button" data-tab="1" aria-pressed="${S.review}">Sin cliente${S.loading && !S.rows.length ? "" : " (" + lost.length + ")"}</button></div>`}</div>`;
    const groups = seen.map((date, i) => `<div class="sgs-head"><h3>${E(ui.dayName(date, today()))}</h3>${i || S.review ? "" : `<button type="button" class="sgs-link" data-picking>${S.picking ? "Cancelar" : "Enviar varias"}</button>`}</div>
      <div class="sgs-list">${rows.filter(x => x.date === date).map(rowHtml).join("")}</div>`).join("");
    const empty = S.loading ? '<p class="sgs-muted">Buscando facturas…</p>' : `<p class="sgs-muted">${S.review ? "Todas las facturas de estos días tienen cliente." : "No hay facturas en estas fechas."}</p>`;
    const older = S.loading && rows.length ? '<p class="sgs-muted">Buscando más…</p>' : !S.client && !S.review && seen.length < days.length ? '<button type="button" class="sgs-link" data-older>Ver el día anterior</button>'
      : `<button type="button" class="sgs-link" data-older>Ver facturas de antes del ${E(r.from.slice(8) + "/" + r.from.slice(5, 7))}</button>`;
    const footer = S.picking ? `<button type="button" class="sgs-main" data-mail-picked${S.picked.size ? "" : " disabled"}>Enviar ${S.picked.size === 1 ? "1 factura" : S.picked.size + " facturas"}</button>`
      : '<button type="button" class="sgs-main" data-scan>Hacer foto a una factura</button>';
    return top + status(!S.open) + (S.scan ? scanHtml() : "") + (S.mail && !S.open ? mailHtml() : "") + (groups || empty) + `<div>${older}</div>
      <details class="sgs-more"><summary>Otras fechas y opciones</summary><div class="sgs-dates"><label>Desde<input type="date" data-from value="${E(r.from)}"></label><label>Hasta<input type="date" data-to value="${E(r.to)}"></label></div>
      <div><button type="button" class="sgs-link" data-dates>Ver esas fechas</button></div>
      ${typeof role !== "undefined" && role === "owner" ? '<div><button type="button" class="sgs-link" data-gmail>Buscar facturas nuevas en Gmail</button></div>' : ""}
      <div><button type="button" class="sgs-link" data-advanced>Aprobar facturas y ver abonos descontados</button></div></details>
      <div class="sgs-foot">${footer}</div>`;
  }
  const status = here => `<p class="sgs-status${S.bad ? " bad" : ""}" role="status">${here ? E(S.status) : ""}</p>`;
  const options = (selected = "") => '<option value="">Elige el cliente</option>' + clients().map(c => `<option value="${E(c.id)}"${c.id === selected ? " selected" : ""}>${E(c.name)}</option>`).join("");
  function scanHtml() {
    return `<div class="sgs-form"><label>¿De qué cliente es la factura?<select data-scan-client>${options(S.scan.client)}</select></label>
      ${S.scan.client ? `<label class="sgs-main" style="display:flex;align-items:center;justify-content:center;cursor:pointer;padding:12px">${S.scan.busy ? "Leyendo la factura…" : "Hacer foto o elegir archivo"}<input type="file" accept="image/*,application/pdf" multiple data-scan-file ${S.scan.busy ? "disabled" : ""} style="position:absolute;width:1px;height:1px;min-height:0;opacity:0;padding:0"></label>` : ""}
      <button type="button" class="sgs-link" data-scan-cancel>Cancelar</button></div>`;
  }
  function mailHtml() {
    const m = S.mail, name = nameOf(m.client), n = m.ids.length;
    return `<form class="sgs-form" data-mail-form><label>Correo de ${E(name)}<input name="to" type="text" inputmode="email" required autocomplete="off" placeholder="cliente@ejemplo.com" value="${E(m.to)}"></label>
      <label>Mensaje<textarea name="text" rows="4">${E(m.text)}</textarea></label>
      <label class="sgs-check"><input type="checkbox" name="keep"${m.keep ? " checked" : ""}> Recordar este correo para ${E(name)}</label>
      <small>${n === 1 ? "Va la factura en PDF" : "Van las " + n + " facturas en PDF"}, desde serranogagocopias. El cliente también ${n === 1 ? "la" : "las"} verá en su zona.</small>
      <div><button type="button" class="sgs-second" data-mail-cancel>Cancelar</button><button type="submit" class="sgs-main"${m.sending ? " disabled" : ""}>${m.sending ? "Enviando…" : "Enviar"}</button></div></form>`;
  }
  function openHtml(r) {
    const date = r.date ? ui.dayName(r.date, today()) : "", said = String(r.document_client || "").trim();
    const guess = !r.client && said ? ui.clientIn(said, clients()) : null;
    return `<div class="sgs-top">${ui.back("Facturas")}<h2>${E(r.supplier || "Asentador sin nombre")}</h2><span>${E([ui.euro(r.total), date].filter(Boolean).join(" · "))}</span>
      <small>${E((r.kind === "abono" ? "Abono" : "Factura") + (r.number ? " n.º " + r.number : "") + (r.client ? " · " + nameOf(r.client) : ""))}${r.emailed_at ? "<br>Enviada a " + E(r.emailed_to) + " el " + E(String(r.emailed_at).slice(0, 10).split("-").reverse().join("/")) : ""}</small></div>
      ${status(true)}
      ${!r.client || S.change ? `<div class="sgs-ask"><b>¿De qué cliente es?</b>${said ? `<span>En la factura pone: ${E(said)}</span>` : ""}
        ${guess ? `<button type="button" class="sgs-main" data-assign="${E(guess)}">${E(nameOf(guess))}</button>` : ""}
        <select data-assign-other aria-label="Elige el cliente">${options()}</select><button type="button" class="${guess ? "sgs-second" : "sgs-main"}" data-assign-go>Guardar cliente</button></div>` : ""}
      ${S.mail ? mailHtml() : ""}
      <div class="sgs-pdf" data-pdf></div>
      <label class="sgs-switch">El cliente la ve en su zona<input type="checkbox" role="switch" data-share${r.shared ? " checked" : ""}${r.client ? "" : " disabled"}></label>
      <div><button type="button" class="sgs-link" data-correct>Ver o corregir los datos</button></div>${r.client && !S.change ? '<div><button type="button" class="sgs-link" data-change>Es de otro cliente</button></div>' : ""}
      <div class="sgs-foot"><button type="button" class="sgs-main" data-mail${r.client && r.hash ? "" : " disabled"}>${r.client ? r.hash ? "Enviar al cliente" : "No tiene PDF para enviar" : "Elige antes el cliente"}</button></div>`;
  }
  function paint() {
    const el = root(); if (!el) return;
    keepMail(el);
    const row = current(), more = el.querySelector(".sgs-more")?.open, pdf = painted === row?.id ? el.querySelector("[data-pdf]") : null;
    el.innerHTML = `<div class="sgs-panes${row ? " open" : ""}"><div class="sgs-left">${listHtml()}</div><div class="sgs-right">${row ? openHtml(row) : '<div class="sgs-empty">Elige una factura para verla.</div>'}</div></div>`;
    if (more) el.querySelector(".sgs-more").open = true;
    if (!row) { painted = ""; return; }
    // The document already on screen stays where it is: only what surrounds it changes.
    if (pdf?.childNodes.length) el.querySelector("[data-pdf]").replaceWith(pdf);
    else { painted = row.id; const holder = el.querySelector("[data-pdf]"); void ui.invoicePdf(holder, row.hash, () => S.open === row.id && !!root()); }
  }
  function keepMail(el) {
    const form = el.querySelector("[data-mail-form]");
    if (form && S.mail) Object.assign(S.mail, { to: form.elements.to.value, text: form.elements.text.value, keep: form.elements.keep.checked });
  }
  function startMail(client, ids) {
    const name = nameOf(client);
    S.mail = { client, ids, to: clients().find(c => c.id === client)?.email || "", keep: true, sending: false,
      subject: (ids.length === 1 ? "Factura " : "Facturas ") + name + " · SG Corredores",
      text: "Buenos días,\n\nOs enviamos " + (ids.length === 1 ? "la factura adjunta" : "las facturas adjuntas") + ".\n\nUn saludo,\nSG Corredores" };
    S.status = ""; paint();
    const form = root()?.querySelector("[data-mail-form]");
    form?.scrollIntoView({ block: "center" }); form?.elements.to.focus({ preventScroll: true });
  }
  async function sendMail() {
    keepMail(root());
    const m = S.mail; m.to = m.to.trim(); m.sending = true; say("");
    const { data, error } = await api.functions.invoke("sg10-correos", { body: { action: "send", to: m.to, subject: m.subject, text: m.text, client: m.client, invoices: m.ids } });
    let message = data?.error;
    if (error) { try { message = (await error.context?.json())?.error; } catch (_) {} message ||= "No se ha podido enviar."; }
    if (message) { m.sending = false; return say(message, true); }
    const record = records.clients.find(r => r.id === m.client);
    if (m.keep && record && record.data?.email !== m.to) {
      const next = { ...record.data, email: m.to };
      const saved = await api.from("sg_clients").update({ data: next }).eq("workspace_id", workspace).eq("id", m.client);
      if (!saved.error) record.data = next;
    }
    if (S.mail === m) S.mail = null;
    S.picking = false; S.picked.clear();
    S.status = "Enviado a " + m.to + "."; S.bad = false;
    await load(true);
  }
  async function assign(client) {
    const row = current();
    if (!client || !row) return say("Elige el cliente en la lista.", true);
    const { error } = await api.rpc("sg10_assign_invoice_client", { space: workspace, invoice: row.id, client });
    if (error) return say("No se ha guardado. " + error.message, true);
    row.client = client; row.shared = false; S.change = false;
    if (S.client && S.client !== client) S.open = null;
    say("Guardado: es de " + nameOf(client) + ".");
    void load(true);
  }
  async function scan(input) {
    const files = [...input.files], client = S.scan.client;
    if (!files.length) return;
    S.scan.busy = true; say("Leyendo la factura, tarda unos segundos…");
    try {
      const { photosToPdf, toBase64 } = await import("./commission-manual.js?v=10.0.0-rc.180");
      const pdf = files.length === 1 && files[0].type === "application/pdf" ? files[0] : await photosToPdf(files.filter(f => f.type.startsWith("image/")));
      if (pdf.size > 10e6) throw Error("La factura pesa demasiado. Haz la foto con menos resolución.");
      const { data, error } = await api.functions.invoke("sg10-escanear-factura", { body: { pdf: await toBase64(pdf), client } });
      let message = data?.error;
      if (error) { try { message = (await error.context?.json())?.error; } catch (_) {} message ||= "No se ha podido guardar la factura."; }
      if (message) throw Error(message);
      S.scan = null; S.client = client; S.review = false;
      if (data.date && data.date < range().from) S.from = data.date;
      if (data.date && data.date > range().to) S.to = data.date;
      S.status = data.repeated ? "Esta factura ya estaba guardada." : data.read ? "Factura guardada." : "Factura guardada, pero no se ha podido leer sola. Revisa los datos."; S.bad = false;
      await load(true);
      if (S.rows.some(r => r.id === data.id)) { S.open = data.id; paint(); }
    } catch (error) { if (S.scan) S.scan.busy = false; say(error.message, true); }
  }
  function wire() {
    const el = root(); if (!el || el.dataset.wired) return;
    el.dataset.wired = "1";
    el.addEventListener("change", async e => {
      const t = e.target;
      if (t.matches("[data-client]")) { S = { ...fresh(), client: t.value }; void load(); }
      else if (t.matches("[data-scan-client]")) { S.scan.client = t.value; paint(); }
      else if (t.matches("[data-scan-file]")) void scan(t);
      else if (t.dataset.pick) {
        if (t.checked && S.picked.size >= 10) { t.checked = false; return say("Por correo van como mucho 10 facturas de una vez.", true); }
        t.checked ? S.picked.add(t.dataset.pick) : S.picked.delete(t.dataset.pick); S.status = ""; paint();
      }
      else if (t.matches("[data-share]")) {
        const row = current(), visible = t.checked; if (!row?.client) return;
        t.disabled = true;
        const { error } = await api.rpc("sg10_share_invoice", { space: workspace, invoice: row.id, client: row.client, visible });
        if (!error) row.shared = visible;
        if (S.open === row.id) say(error ? "No se ha podido cambiar. " + error.message : visible ? nameOf(row.client) + " ya la ve en su zona." : nameOf(row.client) + " ya no la ve.", !!error);
      }
    });
    el.addEventListener("click", async e => {
      const t = e.target.closest("button"); if (!t || t.disabled) return;
      const has = name => t.hasAttribute("data-" + name);
      if (has("row")) { S.open = t.dataset.row; S.mail = null; S.change = false; S.status = ""; paint(); el.scrollIntoView({ block: "start" }); }
      else if (has("back")) { const id = S.open; S.open = null; S.mail = null; S.change = false; S.status = ""; paint(); el.querySelector(`[data-row="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center" }); }
      else if (has("tab")) { S.review = !!t.dataset.tab; S.picking = false; S.picked.clear(); S.status = ""; paint(); }
      else if (has("older")) {
        if (!S.client && !S.review && S.shown < new Set(S.rows.map(r => r.date)).size) { S.shown++; return paint(); }
        const r = range(), span = Math.round((new Date(r.to) - new Date(r.from)) / 864e5);
        if (!S.client && span + DAYS > 62) { S.to = ui.addDays(r.from, -1); S.from = ui.addDays(S.to, 1 - DAYS); } else S.from = ui.addDays(r.from, S.client ? -30 : -DAYS);
        S.shown++; void load();
      }
      else if (has("dates")) {
        const from = el.querySelector("[data-from]").value, to = el.querySelector("[data-to]").value, span = (new Date(to) - new Date(from)) / 864e5;
        if (!from || !to || from > to) return say("Revisa las fechas: «Desde» tiene que ser antes que «Hasta».", true);
        if (span > (S.client ? 366 : 62)) return say(S.client ? "Como mucho un año de una vez." : "Con todos los clientes, como mucho 2 meses de una vez.", true);
        Object.assign(S, { from, to, shown: 2, status: "" }); void load();
      }
      else if (has("picking")) {
        if (!S.picking && !S.client) return say("Para enviar varias, elige antes el cliente arriba."), el.querySelector("[data-client]").focus();
        S.picking = !S.picking; S.picked.clear(); S.open = null; S.mail = null; S.status = ""; paint();
      }
      else if (has("mail-picked")) startMail(S.client, [...S.picked]);
      else if (has("mail")) startMail(current().client, [S.open]);
      else if (has("mail-cancel")) { S.mail = null; say(""); }
      else if (has("assign")) void assign(t.dataset.assign);
      else if (has("assign-go")) void assign(el.querySelector("[data-assign-other]").value);
      else if (has("change")) { S.change = true; paint(); }
      else if (has("correct")) window.sg10Ops?.("openInvoice", S.open);
      else if (has("scan")) { S.scan = { client: S.client, busy: false }; S.open = null; S.status = ""; paint(); el.scrollIntoView({ block: "start" }); }
      else if (has("scan-cancel")) { S.scan = null; say(""); }
      else if (has("advanced")) { window.sg10InvoiceApproval = true; render(); }
      else if (has("gmail")) {
        t.disabled = true;
        const { error } = await api.rpc("sg10_request_gmail_sync", { space: workspace });
        say(error ? error.message : "Buscando en Gmail. Lo nuevo irá apareciendo en unos minutos.", !!error);
      }
    });
    el.addEventListener("submit", e => { if (e.target.matches("[data-mail-form]")) { e.preventDefault(); void sendMail(); } });
  }
  window.addEventListener("sg10-invoice-saved", () => { if (root()) void load(true); });
  window.addEventListener("sg10-section", () => { Object.assign(S, { open: null, mail: null, scan: null, change: false, picking: false, status: "" }); S.picked.clear(); });
  // From Comisiones: the invoices of those dates that still have no client.
  window.sg10ReviewInvoices = ({ start, end }) => {
    const span = (new Date(end) - new Date(start)) / 864e5;
    S = { ...fresh(), review: true, from: span > 62 ? ui.addDays(end, -61) : start, to: end };
    window.sg10InvoiceApproval = false; go("facturas");
  };
  // From a notice: opens that invoice, whatever its date.
  window.sg10ShowInvoice = async id => {
    const { data } = await api.from("sg_invoices").select("invoice_data").eq("workspace_id", workspace).eq("id", id).maybeSingle();
    const date = String(data?.invoice_data?.fecha || "").slice(0, 10);
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) return;
    S = { ...fresh(), from: date, to: date };
    await load();
    if (S.rows.some(r => r.id === id)) { S.open = id; paint(); }
  };
  window.sg10InvoiceFolder = () => {
    if (!allowed()) return '<div class="card"><h2>Facturas</h2><p>Esta cuenta no tiene permiso para ver las facturas.</p></div>';
    const now = workspace + ":" + user.id;
    if (account !== now) { const kept = account ? fresh() : S; S = kept; account = now; }
    setTimeout(() => { const el = root(); if (!el || el.dataset.wired) return; wire(); painted = ""; void load(); }, 0);
    return '<section id="sgFolder" class="sgs"></section>';
  };
})();
