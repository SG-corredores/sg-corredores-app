import { esc } from "./common.js?v=10.0.0-rc.190";
import { mergeManual, manualDesk, deskCss } from "./commission-manual.js?v=10.0.0-rc.190";

const money = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", useGrouping: "always" });
const price = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 4 });
const quantity = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 3, useGrouping: "always" });
const euro = value => value == null ? "—" : money.format(value);
const amount = value => value == null ? "—" : quantity.format(value);
const spanishDate = value => value?.split("-").reverse().join("/") ?? "";
const unit = { kg: "kg", caja: "caja", bulto: "bulto", pale: "palet" };

const printCss = `
.sg-liquidation{padding:14px;color:#172720;background:#fff;font:14px system-ui,Arial,sans-serif}
.sg-liquidation header{display:flex;gap:12px;align-items:center;background:#fff!important;color:#123b27!important;padding:0!important;margin:0 0 14px!important;box-shadow:none!important;border:0!important;border-radius:0!important;position:static!important;min-height:0!important}
.sg-liquidation header b{color:#123b27!important}
.sg-liquidation header img{width:50px;height:50px;object-fit:contain}
.sg-liquidation header h2{margin:2px 0;color:#123b27;font-size:20px}
.sg-liquidation table{width:100%;border-collapse:collapse;font-size:13px}
.sg-liquidation th,.sg-liquidation td{padding:5px 4px;border:1px solid #729181;text-align:right}
.sg-liquidation th{background:#123b27;color:#fff}
.sg-liquidation td:nth-child(4),.sg-liquidation td:nth-child(5){text-align:left}
.sg-liquidation .subtotal{background:#e4efe7;font-weight:700}
.sg-liquidation .unconfirmed{background:#fff4d8;color:#493a11}
.sg-liquidation .totals{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:12px}
.sg-liquidation .status{font-weight:700}
.sg-liquidation .coverage{margin-top:18px}
.sg-liquidation .coverage summary{cursor:pointer;font-weight:700;color:#123b27}
.sg-liquidation .coverage ul{padding-inline-start:20px}
.sg-liquidation .coverage li{margin:5px 0;break-inside:avoid}
@media print{
  @page{size:A4 portrait;margin:10mm}
  body{margin:0}
  .sg-liquidation{padding:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}
  .sg-liquidation+.sg-liquidation{break-before:page;page-break-before:always}
  .sg-liquidation table{font-size:10pt}
  .sg-liquidation thead{display:table-header-group}
  .sg-liquidation tr,.sg-liquidation header,.sg-liquidation .totals{break-inside:avoid}
}
`;
const headings = ["Bultos", "Tara", "Kg", "Mercancía", "Asentador", "Precio", "Importe", "Importe + IVA", "Comisión"];
const row = (cells, css = "") => '<tr class="' + css + '">' + cells.map(value => "<td>" + esc(value) + "</td>").join("") + "</tr>";
const sum = (rows, key) => rows.reduce((total, entry) => total + Number(entry[key] ?? 0), 0);
const incomplete = group => Number(group.pending_invoices) + Number(group.pending_orders) + Number(group.pending_purchases) > 0;

const orderUnit = { cajas: "cajas", kg: "kg", pales: "palets", capas: "capas", sacos: "sacos", unidades: "unidades" };
const documentLabel = document => [document.kind === "abono" ? "Abono" : "Factura",
  document.number ? "n.º " + document.number : "sin número", document.document_client, document.supplier,
  document.total == null ? "" : euro(document.total), document.line_count ? document.line_count + " líneas" : "sin líneas extraídas",
  document.processed ? "Conciliada" : "Pendiente"].filter(Boolean).join(" · ");
const operationLabel = item => [
  [item.product, item.variety].filter(Boolean).join(" "),
  item.quantity == null ? "" : amount(item.quantity) + " " + (orderUnit[item.unit] ?? item.unit ?? ""),
  item.supplier, item.kg == null ? "" : amount(item.kg) + " kg", item.status,
].filter(Boolean).join(" · ");
function coverageList(label, entries, format) {
  if (!entries?.length) return "";
  return '<details class="coverage"><summary>' + esc(label) + ' (' + entries.length + ')</summary><ul>'
    + entries.map(entry => "<li>" + esc(format(entry)) + "</li>").join("") + "</ul></details>";
}
function unassignedSheet(data, range) {
  if (!data.unassigned_documents?.length) return "";
  const docs = data.unassigned_documents.map(document => {
    const lines = document.lines?.map(line => [line.item, line.variety, line.boxes == null ? "" : amount(line.boxes) + " bultos",
      line.invoice_kg == null ? "" : amount(line.invoice_kg) + " kg facturados", line.gross == null ? "" : euro(line.gross)].filter(Boolean).join(" · ")) ?? [];
    return "<li>" + esc(documentLabel(document))
      + (lines.length ? "<ul>" + lines.map(line => "<li>" + esc(line) + "</li>").join("") + "</ul>" : "") + "</li>";
  });
  return '<section class="sg-liquidation"><h2>Facturas y abonos sin cliente identificado</h2><p>'
    + esc(spanishDate(range.start)) + '</p><ul>' + docs.join("") + '</ul></section>';
}

function sheet(group, range, logo) {
  const suppliers = new Map();
  for (const line of group.lines) {
    const supplier = line.supplier || "Asentador sin identificar";
    if (!suppliers.has(supplier)) suppliers.set(supplier, []);
    suppliers.get(supplier).push(line);
  }
  let details = "";
  for (const [supplier, lines] of suppliers) {
    for (const line of lines) {
      const product = [line.item, line.variety].filter(Boolean).join(" ");
      const description = [product, line.manual ? "A mano" : "", line.kind === "hoja" ? "Hoja de la oficina" : "", line.kind === "abono" ? "Abono" : "", line.commission == null ? "Pendiente" : "",
        line.kg == null && line.invoice_kg != null ? amount(line.invoice_kg) + " kg facturados" : "",
        line.invoice_number ? "N.º " + line.invoice_number : "", range.start !== range.end ? spanishDate(line.day) : ""].filter(Boolean).join(" · ");
      const cost = line.price == null ? "—" : price.format(line.price) + " €" + (unit[line.unit] ? "/" + unit[line.unit] : "");
      details += row([amount(line.boxes), amount(line.tare), amount(line.kg), description, supplier, cost, euro(line.net), euro(line.gross), euro(line.commission)],
        line.commission == null ? "unconfirmed" : "");
    }
    const confirmed = lines.filter(line => line.commission != null);
    details += row(["", "", amount(sum(confirmed,"kg")), "", "Subtotal " + supplier, "", euro(sum(confirmed,"net")),
      euro(sum(confirmed,"gross")), euro(sum(confirmed,"commission"))], "subtotal");
  }
  const dates = spanishDate(range.start) + (range.start === range.end ? "" : " – " + spanishDate(range.end));
  const reasons = [group.pending_invoices ? group.pending_invoices + " facturas o abonos por conciliar" : "",
    group.pending_orders ? group.pending_orders + " pedidos sin compra asociada" : "",
    group.pending_purchases ? group.pending_purchases + " compras sin conciliar" : ""].filter(Boolean);
  return '<section class="sg-liquidation"><header><img src="' + esc(logo) + '" alt="Serrano Gago"><div><b>SERRANO GAGO</b><h2>'
    + esc(group.name) + '</h2><b>' + dates + '</b></div></header><p class="status">'
    + (group.active === false ? "Sin actividad registrada" : incomplete(group) ? "Liquidación pendiente · totales parciales" : "Liquidación conciliada") + '</p>'
    + (group.sheet_days?.length ? '<p>' + esc("Con la hoja de compra de la oficina: " + (range.start === range.end ? "este día" : group.sheet_days.length === 1 ? "1 día" : group.sheet_days.length + " días")) + '</p>' : "")
    + (reasons.length ? '<p>' + esc(reasons.join(" · ")) + '</p>' : "")
    + (details ? '<table><thead><tr>' + headings.map(label => "<th>" + esc(label) + "</th>").join("") + '</tr></thead><tbody>'
      + details + '</tbody></table>' : '<p>Sin facturas conciliadas para este cliente en el periodo.</p>')
    + '<div class="totals"><b>Kilos confirmados: ' + amount(group.kg) + '</b><b>Comisión confirmada: ' + euro(group.commission)
    + '</b><b>Compras conciliadas: ' + euro(group.net) + '</b><b>Compras con IVA: ' + euro(group.gross) + '</b></div>'
    + coverageList("Facturas y abonos del cliente", group.documents, documentLabel)
    + coverageList("Compras y recepciones del cliente", group.purchases, operationLabel)
    + coverageList("Líneas de pedido del cliente", group.orders, operationLabel)
    + '</section>';
}

function periodStart(day, kind) {
  if (kind === "year") return day.slice(0,4) + "-01-01";
  if (kind === "month") return day.slice(0,7) + "-01";
  if (kind !== "week") return day;
  const monday = new Date(day + "T00:00:00Z");
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  return monday.toISOString().slice(0,10);
}

function printSheets(sections) {
  const preview = window.open("", "_blank");
  if (!preview) throw Error("Permite las ventanas emergentes para imprimir o guardar en PDF.");
  const printContents = sections.map(section => {
    const copy = section.cloneNode(true);
    for (const detail of copy.querySelectorAll("details")) detail.open = true;
    return copy.outerHTML;
  }).join("");
  preview.document.open();
  preview.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>SG Corredores · Liquidaciones</title>'
    + '<style>' + printCss + '</style></head><body>' + printContents + '</body></html>');
  preview.document.close();
  const print = () => { if (!preview.closed) { preview.focus(); preview.print(); } };
  if (preview.document.readyState === "complete") print();
  else preview.addEventListener("load", print, { once: true });
}

// What each day of a client rests on: the office's sheet, or only the invoices.
export function clientDays(group, today) {
  const sheets = new Set(group.sheet_days ?? []), days = new Map();
  for (const day of sheets) days.set(day, { day, sheet: true, lines: [], commission: 0, kg: 0 });
  for (const line of group.lines ?? []) {
    if (!days.has(line.day)) days.set(line.day, { day: line.day, sheet: sheets.has(line.day), lines: [], commission: 0, kg: 0 });
    const entry = days.get(line.day);
    entry.lines.push(line);
    if (line.commission != null) { entry.commission += Number(line.commission); entry.kg += Number(line.kg ?? 0); }
  }
  return [...days.values()].map(entry => ({ ...entry, missing: !entry.sheet && entry.day < today }))
    .sort((a, b) => String(b.day).localeCompare(String(a.day)));
}
export function clientState(group, today) {
  const days = clientDays(group, today), missing = days.filter(entry => entry.missing).length;
  if (!days.length) return { missing: 0, ok: false, text: group.pending_invoices ? "Facturas sin comisión todavía" : "Sin compras" };
  if (missing && !group.sheet_days?.length) return { missing, ok: false, text: "Sin hojas de compra" };
  if (missing) return { missing, ok: false, text: missing === 1 ? "Falta 1 hoja" : "Faltan " + missing + " hojas" };
  if (days.some(entry => !entry.sheet)) return { missing: 0, ok: false, text: "Falta la hoja de hoy" };
  return { missing: 0, ok: true, text: "Todo correcto" };
}

export function installCommissions({ connection, today, selected, changeSelection, portalControls }) {
  const ui = window.sgSimple;
  const periods = { day: ["Hoy", "el día"], week: ["Esta semana", "la semana"], month: ["Este mes", "el mes"] };
  const fresh = () => ({ period: "month", start: "", end: "", day: "", full: false, missing: false, mail: null, status: "", bad: false });
  let S = fresh(), account = "", report = null, seq = 0;
  const logo = new URL("./logotipo.png?v=188", import.meta.url).href;
  const range = () => S.period === "other" ? { start: S.start, end: S.end } : { start: periodStart(today(), S.period), end: today() };
  const keyOf = r => account + "|" + r.start + "|" + r.end;
  window.addEventListener("sg10-section", () => Object.assign(S, { day: "", full: false, missing: false, mail: null, status: "" }));
  const panelOf = () => document.getElementById("sgDailyCommissions");
  const say = (text, bad = false) => { S.status = text; S.bad = bad; paint(); };

  function view() {
    const { user, workspace } = connection(), now = workspace + ":" + user?.id;
    if (now !== account) { account = now; S = fresh(); report = null; }
    return '<section class="sgs" id="sgDailyCommissions"><style>' + printCss + deskCss + '</style><div data-body>' + body() + '</div></section>';
  }
  function row(attribute, title, detail, value, css, open) {
    return '<button type="button" class="sgs-row' + (open ? " open" : "") + '" ' + attribute + '><span><b>' + esc(title) + '</b><small class="' + css + '">' + esc(detail)
      + '</small></span><span class="sgs-num">' + esc(value) + ui.arrow + '</span></button>';
  }
  const periodTitle = r => r.start === r.end ? ui.dayName(r.start, today())
    : S.period === "month" ? new Date(r.start + "T12:00:00Z").toLocaleDateString("es-ES", { month: "long", timeZone: "UTC" }).replace(/^./, c => c.toUpperCase())
      : "Del " + spanishDate(r.start) + " al " + spanishDate(r.end);

  function body() {
    const r = range(), ready = report?.key === keyOf(r), data = ready ? report.data : null, failed = ready && report.error;
    const { role, user } = connection();
    const clients = (data?.clients ?? []).filter(g => g.active !== false && (g.lines?.length || g.sheet_days?.length || Number(g.pending_invoices)))
      .sort((a, b) => Number(b.commission) - Number(a.commission) || String(a.name).localeCompare(String(b.name), "es"));
    const states = new Map(clients.map(g => [g.id, clientState(g, today())]));
    const chosen = data?.clients.find(g => g.id === selected());
    const partial = clients.filter(g => g.sheet_days?.length && states.get(g.id).missing), none = clients.filter(g => !g.sheet_days?.length && states.get(g.id).missing);
    const lost = partial.reduce((n, g) => n + states.get(g.id).missing, 0);
    const warning = [lost ? (lost === 1 ? "Falta 1 hoja de compra" : "Faltan " + lost + " hojas de compra") : "",
      none.length ? (none.length === 1 ? "1 cliente sin ninguna hoja" : none.length + " clientes sin ninguna hoja") : ""].filter(Boolean).join(" · ");
    const top = '<div class="sgs-top"><h2>Comisiones</h2><div class="sgs-tabs">'
      + Object.entries(periods).map(([key, [label]]) => '<button type="button" data-period="' + key + '" aria-pressed="' + (S.period === key) + '">' + label + '</button>').join("")
      + '</div><div><span>Has ganado</span><div class="sgs-total">' + (data ? esc(euro(sum(clients, "commission"))) : failed ? "—" : "…") + '</div><small>'
      + esc(periodTitle(r)) + (data ? " · " + esc(amount(Math.round(sum(clients, "kg")))) + " kg" : failed ? "" : " · Calculando, tarda unos segundos") + '</small></div></div>';
    const list = !data ? (failed ? '<p class="sgs-status bad" role="status">' + esc(report.error) + '</p><button type="button" class="sgs-second" data-refresh>Volver a intentarlo</button>' : "")
      : (warning ? '<button type="button" class="sgs-warn" data-missing aria-expanded="' + S.missing + '"><span>' + warning + '</span><u>' + (S.missing ? "Cerrar" : "Ver cuáles") + '</u></button>' : "")
        + (S.missing ? missingList(partial, none, data) : "")
        + (data.unassigned ? '<button type="button" class="sgs-warn" data-unassigned><span>' + (data.unassigned === 1 ? "1 factura sin cliente" : data.unassigned + " facturas sin cliente") + '</span><u>Decir de quién son</u></button>' : "")
        + (clients.length ? '<div class="sgs-list">' + clients.map(g => row('data-client="' + esc(g.id) + '"', g.name, states.get(g.id).text, euro(g.commission), states.get(g.id).ok ? "ok" : "warn", g.id === chosen?.id)).join("") + '</div>'
          : '<p class="sgs-muted">No hay compras en estas fechas.</p>');
    const more = '<details class="sgs-more"' + (S.period === "other" ? " open" : "") + '><summary>Otras fechas y opciones</summary><div class="sgs-dates"><label>Desde<input type="date" data-start max="' + today() + '" value="' + esc(r.start) + '"></label>'
      + '<label>Hasta<input type="date" data-end value="' + esc(r.end) + '"></label></div>'
      + '<div><button type="button" class="sgs-link" data-dates>Ver esas fechas</button></div><div><button type="button" class="sgs-link" data-year>Ver el año entero</button></div>'
      + (report?.editor ? '<div><button type="button" class="sgs-link" data-desk>Rellenar facturas a mano</button></div>' : "")
      + (role === "owner" && !user?.is_anonymous ? '<div><button type="button" class="sgs-link" data-gmail>Buscar facturas nuevas en Gmail</button></div>' : "")
      + '<p class="sgs-muted">' + (data?.last_import ? "Último correo leído: " + new Date(data.last_import).toLocaleString("es-ES", { timeZone: "Europe/Madrid", dateStyle: "short", timeStyle: "short" }) : "")
      + (data?.unread ? " · " + data.unread + " facturas todavía sin leer" : "") + '</p></details>';
    const print = clients.length ? '<div class="sgs-foot"><button type="button" class="sgs-main" data-print-all>Imprimir ' + (periods[S.period]?.[1] ?? "estas fechas") + ' de todos</button></div>' : "";
    return '<div class="sgs-panes' + (selected() && (chosen || !data) ? " open" : "") + '"><div class="sgs-left">' + top + status(!chosen) + list + more + print + '</div><div class="sgs-right">'
      + (chosen ? detail(chosen, r) : selected() && !data ? '<div class="sgs-top">' + ui.back("Comisiones") + '<h2>' + (failed ? "No se ha podido calcular" : "Calculando…") + '</h2></div>' : '<div class="sgs-empty">Elige un cliente para ver sus días.</div>') + '</div></div>';
  }
  const status = here => '<p class="sgs-status' + (S.bad ? " bad" : "") + '" role="status">' + (here ? esc(S.status) : "") + '</p>';
  function missingList(partial, none, data) {
    return '<div class="sgs-list">' + partial.map(g => {
      const days = clientDays(g, today()).filter(entry => entry.missing).map(entry => Number(entry.day.slice(8)) + "/" + Number(entry.day.slice(5, 7)));
      return '<button type="button" class="sgs-row" data-client="' + esc(g.id) + '"><span><b>' + esc(g.name) + '</b><small class="warn">Falta la hoja de: ' + esc(days.reverse().join(", ")) + '</small></span>' + ui.arrow + '</button>';
    }).join("") + (none.length ? '<div class="sgs-row"><span><b>Sin ninguna hoja</b><small>' + esc(none.map(g => g.name).join(", ")) + '</small></span></div>' : "")
      + (data.sheets_to_review ? '<div class="sgs-row"><span><b>Hojas que no se han podido usar</b><small>' + esc(data.sheets_to_review) + ', sin cliente conocido o incompletas</small></span></div>' : "")
      + '<div class="sgs-row"><span><small>Los días sin hoja se calculan con las facturas y pueden quedarse cortos. Cuando la hoja llega a serranogagocopias, entra sola.</small></span></div></div>';
  }
  function detail(group, r) {
    const days = clientDays(group, today());
    const mail = S.mail && '<form class="sgs-form" data-mail-form><label>Correo de ' + esc(group.name) + '<input name="to" type="email" required autocomplete="off" placeholder="cliente@ejemplo.com" value="' + esc(S.mail.to) + '"></label>'
      + '<small>Le llega la liquidación en PDF, desde serranogagocopias. El correo queda guardado en su ficha.</small>'
      + '<div><button type="button" class="sgs-second" data-mail-cancel>Cancelar</button><button type="submit" class="sgs-main"' + (S.mail.sending ? " disabled" : "") + '>' + (S.mail.sending ? "Enviando…" : "Enviar") + '</button></div></form>';
    return '<div class="sgs-top">' + ui.back("Comisiones") + '<h2>' + esc(group.name) + '</h2><div class="sgs-total">' + esc(euro(group.commission)) + '</div><small>' + esc(periodTitle(r)) + " · " + esc(amount(Math.round(group.kg))) + ' kg</small></div>'
      + status(true) + (mail || "")
      + (days.length ? '<div class="sgs-head"><h3>Toca un día para ver sus compras</h3></div><div class="sgs-list">' + days.map(entry => {
        const open = S.day === entry.day;
        return row('data-day="' + esc(entry.day) + '" aria-expanded="' + open + '"', ui.dayName(entry.day, today()),
          entry.sheet ? "Todo correcto" : entry.missing ? "Falta la hoja de compra" : "Falta la hoja de hoy", euro(entry.commission), entry.sheet ? "ok" : "warn", open)
          + (open ? entry.lines.map(line => '<div class="sgs-row"><span><small><strong>' + esc([line.item, line.variety].filter(Boolean).join(" ") || "Sin nombre") + '</strong></small><small>'
            + esc([line.supplier, line.kg != null ? amount(line.kg) + " kg" : line.invoice_kg != null ? amount(line.invoice_kg) + " kg" : "", line.kind === "abono" ? "Abono" : "", line.manual ? "A mano" : ""].filter(Boolean).join(" · "))
            + '</small></span><span class="sgs-num">' + (line.commission == null ? '<small class="warn">Sin comisión</small>' : esc(euro(line.commission))) + '</span></div>').join("") : "");
      }).join("") + '</div>' : '<p class="sgs-muted">No hay compras en estas fechas.</p>')
      + (Number(group.pending_invoices) ? '<p class="sgs-muted">' + esc(group.pending_invoices) + (Number(group.pending_invoices) === 1 ? " factura o abono de estas fechas no cuenta" : " facturas o abonos de estas fechas no cuentan") + ' todavía.</p>' : "")
      + (report.editor ? '<div><button type="button" class="sgs-link" data-desk-client>Añadir una compra a mano</button></div>' : "")
      + '<div><button type="button" class="sgs-link" data-full aria-expanded="' + S.full + '">' + (S.full ? "Cerrar la liquidación completa" : "Ver la liquidación completa") + '</button></div>'
      + (S.full ? '<div style="overflow:auto;background:#fff;border-radius:14px;margin-bottom:12px">' + sheet(group, r, logo) + '</div>' : "")
      + '<div data-portal></div><div class="sgs-foot"><button type="button" class="sgs-second" data-print-one>Imprimir</button><button type="button" class="sgs-main" data-mail-one>Enviar al cliente</button></div>';
  }
  function paint() {
    const panel = panelOf(); if (!panel) return;
    const holder = panel.querySelector("[data-body]"), more = holder.querySelector(".sgs-more")?.open;
    const typed = holder.querySelector("[data-mail-form] [name=to]");
    if (typed && S.mail) S.mail.to = typed.value;
    holder.innerHTML = body();
    if (more) holder.querySelector(".sgs-more").open = true;
    const r = range(), group = report?.key === keyOf(r) && report.data?.clients.find(g => g.id === selected());
    if (group && group.active !== false && !incomplete(group)) {
      const place = holder.querySelector("[data-portal]");
      if (place) void portalControls(place, group, r).catch(error => { place.textContent = error.message; });
    }
  }
  const pickClient = id => { changeSelection(id); S.day = ""; S.full = false; S.mail = null; S.status = ""; paint(); };
  const top = () => panelOf()?.scrollIntoView({ block: "start" });

  async function load(force = false, afterWrite = false) {
    const panel = panelOf(); if (!panel) return;
    wire(panel);
    const r = range(), key = keyOf(r);
    const { api, workspace } = connection();
    // Coalesce repeated refreshes while the same account/range is calculating.
    // A refresh after a successful manual write must start a fresh calculation.
    if (!afterWrite && report?.key === key && report.loading) return paint();
    // Going in and out of the screen does not repeat a calculation made less than a minute ago.
    if (!force && report?.key === key && Date.now() - report.at < 60_000 && !report.error) return paint();
    const turn = ++seq;
    report = { ...(report?.key === key && !report.error ? report : { key }), loading: true };
    paint();
    let next;
    try {
      const [answer, hand, editor] = await Promise.all([
        api.rpc("sg10_commission_report", { space: workspace, from_day: r.start, to_day: r.end }),
        api.rpc("sg10_manual_commissions", { space: workspace, from_day: r.start, to_day: r.end }),
        api.rpc("sg10_can_edit_commissions", { space: workspace }),
      ]);
      if (answer.error) throw answer.error;
      const manual = Array.isArray(hand.data) ? hand.data : [];
      mergeManual(answer.data, manual);
      next = { key, data: answer.data, manual, editor: editor.data === true, at: Date.now() };
    } catch (error) {
      next = { key, at: Date.now(), error: /timeout/i.test(error.message) ? "Ahora mismo hay mucho trabajo y no ha dado tiempo a calcularlo." : "No se han podido calcular las comisiones. " + error.message };
    }
    if (turn !== seq || key !== keyOf(range())) return;
    report = next;
    paint();
  }
  function openDesk(clientId, r) {
    const { api, workspace } = connection();
    void manualDesk({ panel: panelOf(), api, workspace, range: r, data: report.data, manual: [...report.manual], clientId, onSaved: () => load(true, true) }).catch(error => say(error.message, true));
  }
  function wire(panel) {
    if (panel.dataset.wired) return;
    panel.dataset.wired = "1";
    panel.addEventListener("submit", event => {
      if (!event.target.matches("[data-mail-form]")) return;
      event.preventDefault();
      const group = report?.data?.clients.find(g => g.id === selected());
      if (group) void mailSheet(group, range(), event.target.elements.to.value.trim()).catch(error => { if (S.mail) S.mail.sending = false; say("No se ha enviado: " + error.message, true); });
    });
    panel.addEventListener("click", async event => {
      const button = event.target.closest("button"); if (!button || button.disabled) return;
      const has = name => button.hasAttribute("data-" + name), r = range();
      const group = report?.data?.clients.find(g => g.id === selected());
      const print = sections => { try { printSheets(sections); } catch (error) { say(error.message, true); } };
      const printed = groups => { const t = document.createElement("template"); t.innerHTML = groups.map(g => sheet(g, r, logo)).join(""); return t; };
      if (button.dataset.period) { S.period = button.dataset.period; S.missing = false; S.day = ""; S.status = ""; void load(); }
      else if (has("client")) { pickClient(button.dataset.client); top(); }
      else if (has("back")) { pickClient(""); top(); }
      else if (has("day")) { S.day = S.day === button.dataset.day ? "" : button.dataset.day; paint(); }
      else if (has("missing")) { S.missing = !S.missing; paint(); }
      else if (has("unassigned")) window.sg10ReviewInvoices?.(r);
      else if (has("refresh")) void load(true);
      else if (has("full")) { S.full = !S.full; paint(); }
      else if (has("dates") || has("year")) {
        const from = panel.querySelector("[data-start]").value, to = panel.querySelector("[data-end]").value;
        if (has("year")) { S.start = periodStart(today(), "year"); S.end = today(); }
        else if (!from || !to || from > to) return say("Revisa las fechas: «Desde» tiene que ser antes que «Hasta».", true);
        else { S.start = from; S.end = to; }
        S.period = "other"; S.status = ""; void load();
      }
      else if (has("desk")) openDesk("", { start: r.end, end: r.end });
      else if (has("desk-client") && group) openDesk(group.id, S.day ? { start: S.day, end: S.day } : r);
      else if (has("print-one") && group) print([...printed([group]).content.children]);
      else if (has("print-all")) {
        const t = printed(report.data.clients.filter(g => g.lines?.length || g.active !== false));
        t.innerHTML += unassignedSheet(report.data, r);
        print([...t.content.children]);
      }
      else if (has("mail-cancel")) { S.mail = null; say(""); }
      else if (has("mail-one") && group) {
        const { api, workspace } = connection();
        const saved = await api.from("sg_clients").select("data").eq("workspace_id", workspace).eq("id", group.id).maybeSingle();
        if (selected() !== group.id) return;
        S.mail = { to: saved.data?.data?.email || "", sending: false }; say("");
        const field = panel.querySelector("[data-mail-form] [name=to]");
        field?.closest("form").scrollIntoView({ block: "center" }); field?.focus({ preventScroll: true });
      }
      else if (has("gmail")) {
        const { api, workspace } = connection();
        button.disabled = true;
        const { error } = await api.rpc("sg10_request_gmail_sync", { space: workspace });
        say(error ? error.message : "Buscando en Gmail. Lo nuevo irá apareciendo en unos minutos.", !!error);
      }
    });
  }
  // The client's liquidation as a PDF, sent from serranogagocopias with the client's saved address.
  async function mailSheet(group, range, to) {
    const { api, workspace } = connection();
    S.mail = { to, sending: true }; say("Preparando el PDF…");
    const row = await api.from("sg_clients").select("data").eq("workspace_id", workspace).eq("id", group.id).maybeSingle();
    const saved = row.data?.data?.email || "";
    const holder = document.createElement("div");
    holder.style.cssText = "position:fixed;left:-10000px;top:0;width:794px;background:#fff";
    holder.innerHTML = "<style>" + printCss + "</style>" + sheet(group, range, logo);
    document.body.append(holder);
    try {
      if (!window.html2pdf) await new Promise((ok, ko) => { const s = document.createElement("script");
        s.src = "https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.2/dist/html2pdf.bundle.min.js"; s.onload = ok; s.onerror = () => ko(Error("No se ha podido preparar el PDF.")); document.head.append(s); });
      const blob = await window.html2pdf().set({ margin: 8, filename: "liquidacion.pdf", image: { type: "jpeg", quality: 0.92 },
        html2canvas: { scale: 2, useCORS: true }, jsPDF: { unit: "mm", format: "a4", orientation: "portrait" } }).from(holder.firstElementChild.nextElementSibling).outputPdf("blob");
      const data = await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = ko; r.readAsDataURL(blob); });
      const dates = spanishDate(range.start) + (range.start === range.end ? "" : " – " + spanishDate(range.end));
      const { data: sent, error } = await api.functions.invoke("sg10-correos", { body: { action: "send", to, subject: "Liquidación de comisiones " + dates + " · " + group.name,
        text: "Buenos días,\n\nOs enviamos la liquidación de comisiones del " + dates + ".\n\nUn saludo,\nSG Corredores",
        files: [{ name: "Liquidacion " + group.name.replace(/[^\p{L}\p{N} .-]+/gu, "") + " " + range.start + ".pdf", type: "application/pdf", data }] } });
      let message = sent?.error;
      if (error) { try { message = (await error.context?.json())?.error; } catch (_) {} message ||= "No se ha podido enviar."; }
      if (message) throw Error(message);
      if (to !== saved && row.data) await api.from("sg_clients").update({ data: { ...row.data.data, email: to } }).eq("workspace_id", workspace).eq("id", group.id);
      S.mail = null; say("Enviado a " + to + ".");
    } finally { holder.remove(); }
  }
  return { view, load };
}
