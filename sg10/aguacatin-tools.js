// What Aguacatín may do during a live call. Runs in the app with the user's own
// session. Saving or sending needs a "sí" heard after the draft was shown, or a tap:
// the check is here, not in the model.
import { matchCompany, normalized, formatPallets, orderUnitLabel } from "./common.js?v=10.0.0-rc.167";
import { usualMissing } from "./order-hints.js?v=10.0.0-rc.167";

const YES = /^(?:(?:pues|bueno|venga|claro|muy bien)\s+)*(?:si|vale|correcto|perfecto|exacto|eso es|de acuerdo|ok|okey|adelante|confirmo|confirmado|guarda(?:lo|la|los|las)?|apunta(?:lo|la|los|las)(?=$| por favor$| ya$)|esta bien|todo bien|claro que si|(?:guarda|apunta|manda|envia)(?:melo|mela|melos|melas|selo)|(?:manda|envia)(?:lo|la)|hazlo|ponlo|(?:dale|tira|venga|eso)$)\b/;
const DOUBT = /\b(?:no|espera|cambia|cambialo|quita|quitale|pero|mejor|menos|falta|anade|cancela|en vez|perdon|mas|tambien|ademas|otr[ao]s?|cajas?|pale(?:s|ts?)?|sacos?|kilos?)\b/;
export const isYes = text => { const said = normalized(text); return said.split(" ").length <= 8 && YES.test(said) && !DOUBT.test(said); };

const isDay = value => /^20\d{2}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + "T12:00:00Z"));
export const amountText = (amount, unit) => (unit === "pales" ? formatPallets(amount) : String(amount).replace(".",",")) + " " + orderUnitLabel(unit,amount);

// What each person may ask for by voice. The server offers the same lists; this one is the gate in the app.
const CONSULT = ["consultar_pedidos","consultar_hora","consultar_compras","suele_llevar","ver_recados"];
const MANAGE = [...CONSULT,"preparar_pedido","guardar_pedido","preparar_cambio","guardar_cambio","preparar_compra","guardar_compra","preparar_recado","enviar_recado","descartar_borrador","descartar_pedido","recordar","olvidar","ver_aprendido",
  "consultar_radar","prevision_precio","consultar_comisiones","consultar_facturas","palets_sin_formato","apuntar_formato"];
// Employees dictate new orders; changing, cancelling, buying and messages stay on the screen.
const EMPLOYEE = [...CONSULT,"preparar_pedido","guardar_pedido","descartar_borrador","descartar_pedido"];
const ALLOWED = { employee: EMPLOYEE, manager: MANAGE, owner: [...MANAGE,"revisar_app","apuntar_mejora","ver_mejoras"] };

export function createTools({ level = "employee", bought = () => false, purchases = () => [], buy, update, market, outlook, commissions, invoices, health, improvements, addImprovement, learn, forget, learned, created, orders, clients, read, today, pending, fruit, store, people, messages, sendMessage, formats = async () => [], addFormat, onDraft, onScreen = () => true, wait = ms => new Promise(done => setTimeout(done,ms)) }) {
  let draft = null, heard = "", heardUntil = 0;
  const companies = () => clients().map(row => ({ id: row.id, name: read(row).name || "" }));
  // A client misheard by a letter or two («Carrilo»). Only when a single client is that close.
  const GENERIC = ["fruta","frutas","verdura","verduras","fruteria","huerta","hermanos","mercado"];
  const longWords = value => normalized(value).split(" ").filter(word => word.length >= 5 && !GENERIC.includes(word));
  function soundsLike(name) {
    const spoken = longWords(name);
    const close = companies().filter(item => longWords(item.name).some(word => spoken.some(said => distance(said,word) <= (Math.min(said.length,word.length) > 7 ? 2 : 1))));
    return close.length === 1 ? close[0] : null;
  }
  function company(name, strict = false) {
    const id = matchCompany(String(name || ""),companies());
    if (id) return companies().find(item => item.id === id);
    const query = normalized(name);
    const close = query ? companies().filter(item => normalized(item.name).includes(query)) : [];
    if (close.length === 1) return close[0];
    const alike = strict || close.length ? null : soundsLike(name);
    if (alike) return alike;
    throw Error("No sé qué cliente es «" + name + "»." + (close.length ? " Puede ser: " + close.map(item => item.name).join(", ") + "." : " Pregunta el nombre."));
  }
  const day = value => { if (value == null || value === "") return today(); if (!isDay(value)) throw Error("Fecha no válida."); return value; };
  const plain = value => normalized(value).split(" ").filter(Boolean).map(word => word.length > 3 ? word.replace(/e?s?$/,"") : word);

  // The team is loaded once per call; names repeat across old accounts, so the server already picks the current one.
  let team;
  async function person(name) {
    team ??= people().catch(error => { team = undefined; throw error; });
    const list = await team, query = normalized(name);
    const exact = list.filter(item => normalized(item.name) === query);
    const close = exact.length ? exact : query ? list.filter(item => (" " + normalized(item.name) + " ").includes(" " + query + " ")) : [];
    if (close.length === 1) return close[0];
    throw Error("No sé quién es «" + name + "». En el equipo están: " + list.map(item => item.name).join(", ") + ".");
  }
  async function confirmed(borrador, kind) {
    const current = draft;
    if (!current || current.id !== borrador || current.kind !== kind) throw Error("Ese borrador ya no está. Prepáralo otra vez.");
    // The transcript can arrive a little later than the request.
    for (let i = 0; i < 8 && !isYes(heard); i++) await wait(200);
    if (draft !== current) throw Error("El borrador ha cambiado. Vuelve a confirmarlo.");
    if (!isYes(heard)) { heard = ""; throw Error("No he oído un sí claro después del resumen. Pregunta otra vez, o que pulse el botón verde de la pantalla."); }
    return { current, result: await commit(current) };
  }
  function range(desde, hasta, most) {
    const from = day(desde), to = hasta ? day(hasta) : desde ? from : today();
    if (to < from) throw Error("Las fechas están al revés.");
    if ((Date.parse(to) - Date.parse(from)) / 864e5 > most) throw Error("Como mucho " + most + " días de una vez.");
    return { from, to };
  }
  const euros = value => String(Math.round(Number(value || 0) * 100) / 100).replace(".",",") + " euros";
  const line = x => amountText(x.boxes,x.quantityUnit || "cajas") + " de " + [x.product,x.variety].filter(Boolean).join(" ");
  const label = x => [x.product,x.variety].filter(Boolean).join(" ");
  const noPrice = x => (x.priceCents ?? x.price) == null || (x.priceCents ?? x.price) === "";
  // One order line by its spoken name. `prefer` breaks a tie between repeated products.
  function findLine(who, date, producto, prefer) {
    const words = plain(producto);
    if (!words.length) throw Error("Falta el producto.");
    const open = orders().filter(row => { const x = read(row); return x.clientId === who.id && x.date === date && !["Cancelado","Anulado"].includes(x.status); });
    let matches = open.filter(row => { const tokens = plain(label(read(row))); return words.every(word => tokens.includes(word)); });
    const same = matches.filter(row => plain(label(read(row))).length === words.length);
    if (matches.length > 1 && same.length) matches = same;
    if (matches.length > 1 && prefer) { const fit = matches.filter(prefer); if (fit.length) matches = fit; }
    if (matches.length !== 1) throw Error((matches.length ? "Hay varias líneas: " : "No encuentro «" + producto + "». Ese día tiene: ") + ((matches.length ? matches : open).slice(0,12).map(row => line(read(row)) + (read(row).supplier ? " en " + read(row).supplier : "")).join("; ") || "nada apuntado") + ".");
    return matches[0];
  }
  // Stalls are typed in many ways: a known one keeps its usual spelling, an unknown one brings the closest names.
  const key = value => normalized(value).replace(/ /g,"");
  function stalls() {
    const count = new Map();
    for (const row of orders()) {
      const found = [read(row).supplier,...purchases(row).map(item => read(item).supplier)];
      for (const value of found) { const name = String(value || "").trim(); if (name) count.set(name,(count.get(name) || 0) + 1); }
    }
    const usual = new Map();
    for (const [name] of [...count].sort((a,b) => b[1] - a[1])) if (!usual.has(key(name))) usual.set(key(name),name);
    return usual;
  }
  // Letters changed, missing, extra or swapped («patatsa») count as one each.
  function distance(a, b) {
    let before = [], previous = Array.from({length: b.length + 1},(_,i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) {
        next[j] = Math.min(previous[j] + 1,next[j - 1] + 1,previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j],before[j - 2] + 1);
      }
      before = previous; previous = next;
    }
    return previous[b.length];
  }
  // A letter lost in the noise: what was heard is compared with the goods and stalls already used.
  // Only a single close name counts; the draft shows the change so it can be corrected before saving.
  // Of the close names, the closest, if only one is that close.
  const closest = (said, list, id = item => item[0]) => {
    const scored = list.map(item => [distance(said,id(item)),item]), best = Math.min(...scored.map(item => item[0]));
    const top = scored.filter(item => item[0] === best);
    return top.length === 1 ? top[0][1] : null;
  };
  const near = (a, b) => a.length >= 5 && b.length >= 5 && a !== b && distance(a,b) <= (Math.min(a.length,b.length) > 7 ? 2 : 1);
  function goods() {
    const names = new Map(), words = new Map();
    for (const row of orders()) {
      const name = String(read(row).product || "").trim(); if (!name) continue;
      const id = normalized(name); names.set(id,{ name, times: (names.get(id)?.times || 0) + 1 });
      for (const word of name.split(/\s+/)) { const w = normalized(word); if (w.length >= 5) words.set(w,{ word, times: (words.get(w)?.times || 0) + 1 }); }
    }
    for (const map of [names,words]) for (const [id,item] of map) if (item.times < 2) map.delete(id);
    return { names, words };
  }
  function fixProduct(said) {
    const { names, words } = goods(), id = normalized(said);
    if (!id || names.has(id)) return { name: said };
    const whole = [...names].filter(([other]) => near(id,other));
    const one = whole.length ? closest(id,whole) : null;
    if (one) return { name: one[1].name, from: said };
    let changed = false;
    const fixed = said.split(/\s+/).map(word => {
      const w = normalized(word);
      if (!w || words.has(w)) return word;
      const close = [...words].filter(([other]) => near(w,other));
      const one = close.length ? closest(w,close) : null;
      if (!one) return word;
      changed = true; return one[1].word;
    }).join(" ");
    return changed ? { name: fixed, from: said } : { name: said };
  }
  function fixStall(said) {
    const name = String(said || "").trim().slice(0,160);
    if (!name) return { name: "" };
    const known = stalls(), usual = known.get(key(name));
    if (usual) return { name: usual };
    const close = [...known].filter(([other]) => distance(key(name),other) <= (key(name).length > 6 ? 2 : 1));
    const one = close.length ? closest(key(name),close) : null;
    return one ? { name: one[1], from: name } : { name, close: close.map(item => item[1]).slice(0,3) };
  }
  const fixNote = (from, to) => "Entendido «" + from + "» como «" + to + "». Si no es así, corrígelo antes de guardar.";
  function prepareBuy({ cliente, fecha, productos }) {
    const who = company(cliente), date = day(fecha);
    if (!Array.isArray(productos) || !productos.length || productos.length > 30) throw Error("Di entre 1 y 30 productos.");
    const known = stalls(), notes = new Set(), seen = new Set(), lines = [], items = [];
    const stall = value => {
      const name = String(value || "").trim().slice(0,160);
      if (!name) return null;
      const found = fixStall(name);
      if (found.from) notes.add(fixNote(found.from,found.name));
      else if (!known.get(key(name))) notes.add("«" + name + "» no está entre los puestos conocidos" + (found.close.length ? "; se parece a " + found.close.join(" o ") + ". Pregunta cuál es." : ". Dilo tal cual en el resumen."));
      return found.name;
    };
    for (const { producto, puestos } of productos) {
      if (!Array.isArray(puestos) || !puestos.length || puestos.length > 12) throw Error("Falta el puesto de " + producto + ".");
      const parts = puestos.map(part => {
        const price = part.precio ?? null;
        if (price !== null && (!(price >= 0) || Math.abs(price * 100 - Math.round(price * 100)) > 1e-6)) throw Error("Revisa el precio de " + producto + ".");
        return { supplier: stall(part.puesto), amount: part.cantidad == null ? null : Number(part.cantidad), unit: part.unidad || null, price, priceUnit: part.unidad_precio || null };
      });
      if (parts.some(part => !part.supplier && part.price === null)) throw Error("Falta el puesto de " + producto + ".");
      const placing = parts.some(part => part.supplier);
      const row = findLine(who,date,producto,item => placing ? pending(item) > 0 : Boolean(read(item).supplier || purchases(item).length) && [read(item),...purchases(item).map(read)].some(noPrice));
      const x = read(row), unit = x.quantityUnit || "cajas", all = Number(x.boxes), name = label(x);
      if (x.receivedAt || x.sgNoCarga) throw Error(name + " ya está recibido o marcado como no se carga. Se cambia en la pantalla.");
      if (seen.has(row.id)) throw Error("Di " + name + " una sola vez, con todos sus puestos juntos.");
      seen.add(row.id);
      if (parts.some(part => part.unit && part.unit !== unit)) throw Error(name + " está apuntado como " + amountText(all,unit) + ". Di el reparto en " + orderUnitLabel(unit,2) + ".");
      const money = part => part.price === null ? "" : " a " + euros(part.price) + " por " + (part.priceUnit || x.priceUnit || "kg");
      const priced = part => part.price === null ? {} : { price: part.price, priceUnit: part.priceUnit || x.priceUnit || "kg" };
      const base = { order: row.id, stamp: row.updated_at }, made = purchases(row), one = parts.length === 1 ? parts[0] : null;
      const count = item => Number(read(item)[unit === "pales" ? "sgBoughtPallets" : "boxes"]) || 0;
      // A price for something already bought.
      const target = one && one.price !== null && one.amount === null ? made.filter(item => !one.supplier || key(read(item).supplier || "") === key(one.supplier)) : [];
      if (target.length > 1) throw Error(name + " tiene varias compras: " + made.map(item => amountText(count(item),unit) + " en " + read(item).supplier).join("; ") + ". Pregunta a cuál pone el precio.");
      if (target.length === 1) {
        if (read(target[0]).receivedAt) throw Error(name + " ya está recibido. Se cambia en la pantalla.");
        items.push({ ...base, purchase: target[0].id, purchaseStamp: target[0].updated_at, ...priced(one) });
        lines.push({ name, text: "lo de " + (read(target[0]).supplier || "ese puesto") + money(one) });
        continue;
      }
      if (!made.length && one && (one.amount === null || one.amount === all)) {
        items.push({ ...base, ...(one.supplier ? { supplier: one.supplier } : {}), ...priced(one) });
        if (one.supplier && x.supplier && key(x.supplier) !== key(one.supplier)) notes.add(name + " estaba en " + x.supplier + " y pasa a " + one.supplier + ".");
        if (one.supplier && one.price === null && !noPrice(x)) notes.add(name + " ya tenía precio y se queda como estaba.");
        lines.push({ name, text: amountText(all,unit) + (one.supplier || x.supplier ? " en " + (one.supplier || x.supplier) : "") + money(one) });
        continue;
      }
      if (parts.some(part => !part.supplier)) throw Error("Falta un puesto de " + name + ".");
      const left = Math.round((all - made.reduce((sum,item) => sum + count(item),0)) * 1000) / 1000, open = parts.filter(part => part.amount === null);
      if (!(left > 0)) throw Error(name + " ya está comprado entero: " + made.map(item => amountText(count(item),unit) + " en " + read(item).supplier).join("; ") + ". Para cambiarlo, en la pantalla de Compras.");
      if (open.length > 1) throw Error("Pregunta cuánto va en cada puesto de " + name + ". Faltan " + amountText(left,unit) + ".");
      // «Dos en uno y el resto en otro».
      if (open.length) open[0].amount = Math.round((left - parts.reduce((sum,part) => sum + (part.amount || 0),0)) * 1000) / 1000;
      if (parts.some(part => !(part.amount > 0) || part.amount > 100000 || (unit === "pales" && !Number.isInteger(part.amount * 2)))) throw Error("Revisa las cantidades de " + name + ". Faltan por comprar " + amountText(left,unit) + ".");
      if (new Set(parts.map(part => key(part.supplier))).size !== parts.length) throw Error("Junta en una sola cantidad lo del mismo puesto en " + name + ".");
      const rest = Math.round((left - parts.reduce((sum,part) => sum + part.amount,0)) * 1000) / 1000;
      if (rest < 0) throw Error("Te pasas: de " + name + " solo faltan " + amountText(left,unit) + ".");
      items.push({ ...base, split: parts.map(part => ({ supplier: part.supplier, amount: part.amount, ...priced(part) })) });
      lines.push({ name, text: parts.map(part => amountText(part.amount,unit) + " en " + part.supplier + money(part)).join(" y ") + (rest ? ". Quedan por comprar " + amountText(rest,unit) : "") });
    }
    heard = "";
    draft = { kind: "compra", id: crypto.randomUUID().slice(0,8), request: crypto.randomUUID(), client: who.name, date, lines, items, notes: [...notes], saving: null };
    onDraft(draft);
    return { borrador: draft.id, cliente: who.name, fecha: date, compras: lines.map(item => item.name + ": " + item.text), ...(notes.size ? { avisos: [...notes] } : {}), siguiente: "Todavía no está apuntado. Dilo en una frase y pregunta si lo apuntas." };
  }
  // Boxes or sacks that fill one pallet, learned by asking. Orders written in pallets never teach this:
  // a pallet goes as one pallet even if a layer is missing.
  const BASE = "120x100", palletKey = x => [x.product,x.variety,x.caliber || x.calibre].map(v => String(v || "").trim()).filter(Boolean).join(" ");
  const tools = {
    async palets_sin_formato({ fecha }) {
      const date = day(fecha), known = new Set((await formats()).filter(f => f.base === BASE).map(f => normalized(f.product) + "|" + f.unit));
      const wanted = new Map();
      for (const row of orders()) {
        const x = read(row), unit = x.quantityUnit || "cajas";
        if (x.date !== date || !["cajas","sacos"].includes(unit) || ["Cancelado","Anulado"].includes(x.status) || x.sgNoCarga) continue;
        const name = palletKey(x), id = normalized(name) + "|" + unit;
        if (!name || known.has(id)) continue;
        const item = wanted.get(id) || { producto: name, unidad: unit, cantidad: 0, lineas: 0 };
        item.cantidad += Number(x.boxes) || 0; item.lineas++; wanted.set(id,item);
      }
      const list = [...wanted.values()].sort((a,b) => b.lineas - a.lineas || b.cantidad - a.cantidad);
      return list.length ? { fecha: date, sin_formato: list.length, preguntar_primero: list.slice(0,8).map(item => ({ producto: item.producto, unidad: item.unidad, pedidas_hoy: item.cantidad })) }
        : { fecha: date, sin_formato: 0, nota: "Todo lo que va en cajas o sacos ese día tiene ya su formato." };
    },
    async apuntar_formato({ producto, unidad, por_palet }) {
      const name = fixProduct(String(producto || "").trim().slice(0,160)).name, amount = Number(por_palet);
      if (!name) throw Error("Falta el género.");
      if (!["cajas","sacos"].includes(unidad)) throw Error("Di si son cajas o sacos.");
      if (!Number.isInteger(amount) || amount < 1 || amount > 10000) throw Error("Pregunta cuántas caben en un palet completo, un número entero.");
      await addFormat({ product: name, supplier: "", packaging: "", unit: unidad, base: BASE, capacity: amount });
      return { apuntado: true, producto: name, por_palet: amount + " " + unidad };
    },
    preparar_compra: prepareBuy,
    async guardar_compra({ borrador }) {
      const { current } = await confirmed(borrador,"compra");
      return { guardado: true, cliente: current.client, productos: current.lines.length };
    },
    // Goods already bought are the order lines that have a stall.
    consultar_compras({ desde, hasta, cliente, producto, puesto }) {
      const { from, to } = range(desde,hasta,31), who = cliente ? company(cliente) : null, words = producto ? plain(producto) : [], stall = normalized(puesto || "");
      // A line split between stalls counts as its purchases, not as the order.
      const found = orders().flatMap(row => {
        const made = purchases(row), unit = read(row).quantityUnit || "cajas";
        return made.length ? made.map(item => ({ ...read(row), ...read(item), variety: read(row).variety, sgNoCarga: read(row).sgNoCarga, quantityUnit: unit, boxes: Number(read(item)[unit === "pales" ? "sgBoughtPallets" : "boxes"]) || read(row).boxes })) : [read(row)];
      }).filter(x => x.date >= from && x.date <= to && String(x.supplier || "").trim() && !["Cancelado","Anulado"].includes(x.status) && !x.sgNoCarga
        && (!who || x.clientId === who.id) && (!stall || normalized(x.supplier).includes(stall)) && words.every(word => plain([x.product,x.variety].filter(Boolean).join(" ")).includes(word)))
        .sort((a,b) => b.date.localeCompare(a.date));
      return { desde: from, hasta: to, total_lineas: found.length, lineas: found.slice(0,60).map(x => {
        const cents = x.priceCents ?? (x.price != null && x.price !== "" ? Number(x.price) * 100 : null);
        return { fecha: x.date, producto: line(x), cliente: companies().find(item => item.id === x.clientId)?.name || "sin identificar", puesto: x.supplier, precio: cents != null ? euros(cents / 100) + " por " + (x.priceUnit || "kg") : "sin precio" };
      }), ...(found.length > 60 ? { aviso: "Hay más líneas. Pide que concrete." } : {}) };
    },
    async consultar_radar({ producto, mercado, fecha }) { return market({ product: String(producto || "").trim(), market: String(mercado || "").trim(), date: fecha ? day(fecha) : null }); },
    async prevision_precio({ producto, mercado }) {
      const product = String(producto || "").trim();
      if (!product) throw Error("Pregunta de qué género.");
      return outlook({ product, market: String(mercado || "").trim() });
    },
    async consultar_comisiones({ desde, hasta, cliente }) {
      const { from, to } = range(desde,hasta,366), who = cliente ? company(cliente) : null, data = await commissions(from,to);
      const rows = (data.clients || []).filter(item => who ? item.id === who.id : item.active !== false), total = key => rows.reduce((sum,item) => sum + Number(item[key] || 0),0);
      return { desde: from, hasta: to, comision_confirmada: euros(total("commission")), kilos_confirmados: Math.round(total("kg")), facturas_pendientes: total("pending_invoices"),
        por_cliente: rows.map(item => ({ cliente: item.name, comision: euros(item.commission), kilos: Math.round(item.kg || 0), facturas_pendientes: item.pending_invoices || 0, pedidos_sin_factura: item.pending_orders || 0 })).slice(0,40),
        nota: "Solo cuenta lo que ya tiene factura conciliada." };
    },
    async consultar_facturas({ desde, hasta, proveedor }) {
      const { from, to } = range(desde,hasta,31), name = normalized(proveedor || "");
      const rows = (await invoices(from,to)).filter(item => !name || normalized(item.supplier).includes(name));
      return { desde: from, hasta: to, numero_facturas: rows.length, suma: euros(rows.reduce((sum,item) => sum + (Number(item.total) || 0),0)),
        facturas: rows.slice(0,40).map(item => ({ fecha: item.date, proveedor: item.supplier, cliente: item.client, numero: item.number, total: item.total == null ? "sin total" : euros(item.total) })) };
    },
    preparar_cambio({ cliente, fecha, producto, accion, cantidad, unidad, precio, unidad_precio, puesto, nueva_fecha }) {
      const who = company(cliente), date = day(fecha);
      if (!["cambiar","anular"].includes(accion)) throw Error("Di si es cambiar o anular.");
      const row = findLine(who,date,producto), x = read(row), next = { ...x }, notes = [];
      if (bought(row) || x.receivedAt || x.sgNoCarga) throw Error("Esa línea ya está cargada, recibida o marcada como no se carga. Hay que cambiarla en la pantalla de Pedidos.");
      if (accion === "anular") next.status = "Cancelado";
      else {
        if (cantidad != null) next.boxes = Number(cantidad);
        if (unidad != null) next.quantityUnit = unidad;
        if (!["cajas","pales","sacos","kg"].includes(next.quantityUnit || "cajas") || !(next.boxes > 0) || next.boxes > 100000 || (next.quantityUnit === "pales" && !Number.isInteger(next.boxes * 2))) throw Error("Revisa la cantidad.");
        if (precio != null) {
          if (!(precio >= 0) || Math.abs(precio * 100 - Math.round(precio * 100)) > 1e-6) throw Error("Revisa el precio.");
          next.price = precio; next.priceCents = Math.round(precio * 100);
          if (unidad_precio) next.priceUnit = unidad_precio;
          notes.push("a " + euros(precio) + " por " + (next.priceUnit || "kg"));
        }
        if (puesto != null) { next.supplier = String(puesto).trim().slice(0,160); notes.push(next.supplier ? "en " + next.supplier : "sin puesto"); }
        if (nueva_fecha != null) { if (day(nueva_fecha) < today()) throw Error("Esa fecha ya ha pasado."); next.date = nueva_fecha; notes.push("para el " + nueva_fecha); }
        if (JSON.stringify(next) === JSON.stringify(x)) throw Error("No hay ningún cambio. Pregunta qué quiere cambiar.");
      }
      heard = "";
      const after = accion === "anular" ? "anulado" : [line(next),...notes].join(" ");
      draft = { kind: "cambio", id: crypto.randomUUID().slice(0,8), client: who.name, date, before: line(x), after, cancel: accion === "anular", row: { id: row.id, stamp: row.updated_at, data: next }, saving: null };
      onDraft(draft);
      return { borrador: draft.id, cliente: who.name, fecha: date, antes: draft.before, despues: after, ...(x.supplier ? { ojo: "Ya está comprado en " + x.supplier + "." } : {}), siguiente: "Todavía no está cambiado. Di el cambio en una frase y pregunta si está bien." };
    },
    async guardar_cambio({ borrador }) {
      const { current } = await confirmed(borrador,"cambio");
      return { guardado: true, cliente: current.client, resultado: current.after };
    },
    async recordar({ oido, significa, tipo }) {
      const heardAs = String(oido || "").trim(), means = tipo === "cliente" ? company(significa,true).name : String(significa || "").trim();
      if (normalized(heardAs).length < 3 || heardAs.length > 80 || !means || means.length > 160) throw Error("Eso no se puede aprender. Di en pocas palabras qué se oye y qué quiere decir.");
      if (normalized(heardAs) === normalized(means)) return { aprendido: true, nota: "Ya se llama así." };
      const other = companies().find(item => normalized(item.name) === normalized(heardAs));
      if (other) throw Error("«" + other.name + "» es el nombre de un cliente. No lo cambies por otro.");
      await learn({ heard: heardAs, means, kind: tipo });
      return { aprendido: true, oido: heardAs, significa: means };
    },
    async olvidar({ oido }) {
      if (!await forget(String(oido || ""))) throw Error("No tengo aprendido «" + oido + "». Mira ver_aprendido.");
      return { olvidado: true };
    },
    async ver_aprendido() {
      const rows = await learned();
      return { total: rows.length, aprendido: rows.map(row => ({ oido: row.heard, significa: row.means, tipo: row.kind })) };
    },
    async revisar_app() { return health(); },
    async apuntar_mejora({ mejora }) {
      const text = String(mejora || "").trim();
      if (!text || text.length > 1000) throw Error("Di la mejora en una frase.");
      await addImprovement(text);
      return { apuntada: true, nota: "Queda en la lista. La app no cambia sola: hay que hacerla." };
    },
    async ver_mejoras() { return { pendientes: (await improvements()).map(item => ({ mejora: item.body, apuntada: String(item.created_at).slice(0,10) })) }; },
    consultar_pedidos({ fecha, cliente, producto, solo_pendientes }) {
      const date = day(fecha), who = cliente ? company(cliente) : null, words = producto ? plain(producto) : [];
      const found = [];
      for (const row of orders()) {
        const x = read(row);
        if (x.date !== date || (who && x.clientId !== who.id) || ["Cancelado","Anulado"].includes(x.status)) continue;
        const name = [x.product,x.variety].filter(Boolean).join(" "), tokens = plain(name);
        if (!words.every(word => tokens.includes(word))) continue;
        const left = pending(row), unit = x.quantityUnit || "cajas";
        if (solo_pendientes && !(left > 0)) continue;
        const cents = x.priceCents ?? (x.price != null && x.price !== "" ? Number(x.price) * 100 : null);
        found.push({ cliente: companies().find(item => item.id === x.clientId)?.name || "sin identificar", producto: name,
          pedido: amountText(x.boxes,unit), falta_por_comprar: left > 0 ? amountText(left,unit) : "nada",
          ...(cents != null ? { precio: String(Math.round(cents) / 100).replace(".",",") + " euros por " + (x.priceUnit || "kg") } : {}),
          ...(purchases(row).length ? { compras: purchases(row).map(item => amountText(Number(read(item)[unit === "pales" ? "sgBoughtPallets" : "boxes"]) || 0,unit) + " en " + (read(item).supplier || "sin puesto") + (noPrice(read(item)) ? "" : " a " + euros(read(item).priceCents != null ? read(item).priceCents / 100 : read(item).price) + " por " + (read(item).priceUnit || "kg"))) }
            : x.supplier ? { puesto: x.supplier } : {}) });
      }
      return { fecha: date, total_lineas: found.length, lineas: found.slice(0,60), ...(found.length > 60 ? { aviso: "Hay más líneas. Pide que concrete cliente o producto." } : {}) };
    },
    // When something was typed in, and by whom. It comes from the change history, not from the delivery day.
    async consultar_hora({ producto, cliente, dia, hora }) {
      const who = cliente ? company(cliente) : null, words = producto ? plain(producto) : [];
      const clock = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(String(hora || "").trim()), near = clock ? Number(clock[1]) * 60 + Number(clock[2]) : null;
      if (hora && !clock) throw Error("No he entendido la hora.");
      if (!who && !words.length && near === null) throw Error("Di el producto, el cliente o la hora.");
      const last = day(dia), shift = (value, days) => new Date(Date.parse(value + "T12:00:00Z") + days * 864e5).toISOString().slice(0,10);
      const first = dia || near !== null ? last : shift(last,-2), known = new Map(orders().map(row => [row.id,read(row)]));
      const found = (await created(shift(first,-1) + "T22:00:00Z",last + "T23:00:00Z")).flatMap(item => {
        const x = known.get(item.order), at = new Date(item.at);
        const when = at.toLocaleDateString("sv-SE",{timeZone:"Europe/Madrid"}), time = at.toLocaleTimeString("es-ES",{timeZone:"Europe/Madrid",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
        if (!x || when < first || when > last || (who && x.clientId !== who.id) || !words.every(word => plain(label(x)).includes(word))) return [];
        const away = near === null ? 0 : Math.abs(Number(time.slice(0,2)) * 60 + Number(time.slice(3)) - near);
        return away > 45 ? [] : [{ away, at: item.at, row: { producto: line(x), cliente: companies().find(one => one.id === x.clientId)?.name || "sin identificar", apuntado: when + " a las " + time, por: item.by || "sin nombre", para_el_dia: x.date, ...(["Cancelado","Anulado"].includes(x.status) ? { estado: "anulado" } : {}) } }];
      }).sort((a,b) => a.away - b.away || b.at.localeCompare(a.at));
      return { total: found.length, apuntados: found.slice(0,30).map(item => item.row), ...(found.length ? {} : { aviso: near === null ? "No hay nada así apuntado " + (dia ? "ese día." : "en los tres últimos días. Pregunta qué día fue.") : "No hay nada así apuntado cerca de esa hora." }) };
    },
    suele_llevar({ cliente, fecha }) {
      const who = company(cliente), date = day(fecha);
      return { cliente: who.name, fecha: date, sin_apuntar: usualMissing(orders(),who.id,read,{date}).map(item =>
        ({ producto: [item.product,item.variety].filter(Boolean).join(" "), cantidad_habitual: amountText(item.usual,item.unit), dias_que_lo_pidio: item.count })) };
    },
    preparar_pedido({ cliente, fecha, lineas }) {
      const who = company(cliente);
      if (!isDay(fecha)) throw Error("Pregunta para qué día es.");
      if (fecha < today()) throw Error("Esa fecha ya ha pasado. Pregunta el día.");
      if (!Array.isArray(lineas) || !lineas.length || lineas.length > 30) throw Error("El pedido debe tener entre 1 y 30 productos.");
      const notes = [];
      const lines = lineas.map(line => {
        const heardProduct = fixProduct(String(line.producto || "").trim().slice(0,120)), heardStall = fixStall(line.puesto);
        for (const item of [heardProduct,heardStall]) if (item.from) notes.push(fixNote(item.from,item.name));
        const product = fruit(heardProduct.name), amount = Number(line.cantidad), unit = line.unidad;
        if (!product) throw Error("Falta el producto.");
        if (!["cajas","pales","sacos","kg"].includes(unit)) throw Error("Falta la unidad de " + product + ".");
        if (!(amount > 0) || amount > 100000 || (unit === "pales" && !Number.isInteger(amount * 2))) throw Error("Revisa la cantidad de " + product + ".");
        const price = line.precio ?? null;
        if (price !== null && (!(price >= 0) || Math.abs(price * 100 - Math.round(price * 100)) > 1e-6)) throw Error("Revisa el precio de " + product + ".");
        return { clientId: who.id, date: fecha, product, variety: "", quantityUnit: unit, boxes: amount, price, priceUnit: line.unidad_precio || "kg",
          supplier: heardStall.name, sourceMessage: "", status: "Pendiente" };
      });
      heard = "";
      draft = { kind: "pedido", id: crypto.randomUUID().slice(0,8), request: crypto.randomUUID(), client: who.name, date: fecha, lines, notes, saving: null };
      onDraft(draft);
      return { borrador: draft.id, cliente: who.name, fecha, ...(notes.length ? { corregido: notes } : {}), lineas: lines.map(line => amountText(line.boxes,line.quantityUnit) + " de " + line.product
        + (line.price !== null ? " a " + String(line.price).replace(".",",") + " por " + line.priceUnit : "") + (line.supplier ? " en " + line.supplier : "")),
        siguiente: onScreen() ? "Todavía no está guardado. Ya lo está viendo en la pantalla: no lo leas ni preguntes nada. Responde solo «Míralo» y espera a que diga que sí, lo corrija o pulse Guardar."
          : "Todavía no está guardado. Tiene la pantalla apagada: di el resumen una vez, en una frase, y acaba en «¿Lo guardo?»." };
    },
    async guardar_pedido({ borrador }) {
      const { current } = await confirmed(borrador,"pedido");
      return { guardado: true, cliente: current.client, lineas: current.lines.length };
    },
    async preparar_recado({ empleado, mensaje }) {
      const text = String(mensaje || "").trim();
      if (!text || text.length > 500) throw Error("El recado debe tener entre 1 y 500 letras.");
      const who = await person(empleado);
      heard = "";
      draft = { kind: "recado", id: crypto.randomUUID().slice(0,8), request: crypto.randomUUID(), person: who, text, saving: null };
      onDraft(draft);
      return { borrador: draft.id, para: who.name, recado: text, ...(who.push ? {} : { aviso: who.name + " no tiene activados los avisos: lo verá cuando abra la app." }),
        siguiente: "Todavía no está enviado. Di a quién va y qué dice, y pregunta si lo mandas." };
    },
    async enviar_recado({ borrador }) {
      const { current, result } = await confirmed(borrador,"recado");
      return { enviado: true, para: current.person.name, llega: result?.push ? "Le suena en el móvil y se repite hasta que lo confirme." : "No tiene avisos activados: lo oirá cuando abra la app.", si_no_confirma: "Se te avisa a los diez minutos." };
    },
    async ver_recados() {
      const rows = await messages();
      return { recados: rows.map(row => ({ [row.mine ? "para" : "de"]: row.name, recado: row.body, cuando: row.when, ...(row.mine ? { confirmado: row.read ? "sí, lo ha oído" : "todavía no" } : {}) })) };
    },
    descartar_borrador({ borrador }) {
      if (draft?.id === borrador) { draft = null; onDraft(null); }
      return { descartado: true };
    },
  };
  // Calls opened with the previous server version.
  tools.descartar_pedido = tools.descartar_borrador;
  function commit(current) {
    // Same request id on every attempt, so a retry never duplicates the order.
    current.saving ??= (current.kind === "cambio" ? update(current.row) : current.kind === "compra" ? buy(current.request,current.items) : current.kind === "recado" ? sendMessage(current.request,current.person.id,current.text) : store(current.request,current.lines))
      .then(result => { if (draft === current) { draft = null; onDraft(null,current); } return result; },
      error => { current.saving = null; throw error; });
    return current.saving;
  }
  return {
    // Only the last thing said counts; a pause starts a new sentence.
    hear(text, start = heardUntil, end = start) {
      if (start - heardUntil > 1200) heard = "";
      heardUntil = Math.max(heardUntil,end);
      heard = (heard + text).slice(-600);
    },
    discard() { draft = null; onDraft(null); },
    // A tap on the screen is a confirmation by itself.
    tapSave() { return draft ? commit(draft) : Promise.reject(Error("No hay nada que confirmar.")); },
    async run(name, args) {
      if (!Object.hasOwn(tools,name)) return { error: "Esa operación no existe." };
      if (!(ALLOWED[level] || CONSULT).includes(name)) return { error: "Esta persona solo puede consultar y apuntar pedidos nuevos. Eso lo hace Hugo, o se hace en la pantalla." };
      try { return await tools[name](JSON.parse(args || "{}")); }
      catch (error) { return { error: String(error?.message || "No se pudo completar.").slice(0,300) }; }
    },
  };
}
