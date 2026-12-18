// What Aguacatín may do during a live call. Runs in the app with the user's own
// session. Saving needs a "sí" heard after the draft was shown, or a tap on Guardar:
// the check is here, not in the model.
import { matchCompany, normalized, formatPallets, orderUnitLabel } from "./common.js?v=10.0.0-rc.149";
import { usualMissing } from "./order-hints.js?v=10.0.0-rc.149";

const YES = /^(?:(?:pues|bueno|venga|claro|muy bien)\s+)*(?:si|vale|correcto|perfecto|exacto|eso es|de acuerdo|ok|okey|adelante|confirmo|confirmado|guarda(?:lo|la|los|las)?|apuntalo|esta bien|todo bien|claro que si)\b/;
const DOUBT = /\b(?:no|espera|cambia|cambialo|quita|quitale|pero|mejor|menos|falta|anade|cancela|en vez|perdon)\b/;
export const isYes = text => { const said = normalized(text); return said.split(" ").length <= 8 && YES.test(said) && !DOUBT.test(said); };

const isDay = value => /^20\d{2}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + "T12:00:00Z"));
export const amountText = (amount, unit) => (unit === "pales" ? formatPallets(amount) : String(amount).replace(".",",")) + " " + orderUnitLabel(unit,amount);

export function createTools({ orders, clients, read, today, pending, fruit, store, onDraft, wait = ms => new Promise(done => setTimeout(done,ms)) }) {
  let draft = null, heard = "", heardUntil = 0;
  const companies = () => clients().map(row => ({ id: row.id, name: read(row).name || "" }));
  function company(name) {
    const id = matchCompany(String(name || ""),companies());
    if (id) return companies().find(item => item.id === id);
    const query = normalized(name);
    const close = query ? companies().filter(item => normalized(item.name).includes(query)) : [];
    if (close.length === 1) return close[0];
    throw Error("No sé qué cliente es «" + name + "»." + (close.length ? " Puede ser: " + close.map(item => item.name).join(", ") + "." : " Pregunta el nombre."));
  }
  const day = value => { if (value == null || value === "") return today(); if (!isDay(value)) throw Error("Fecha no válida."); return value; };
  const plain = value => normalized(value).split(" ").filter(Boolean).map(word => word.length > 3 ? word.replace(/e?s?$/,"") : word);

  const tools = {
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
          ...(x.supplier ? { puesto: x.supplier } : {}) });
      }
      return { fecha: date, total_lineas: found.length, lineas: found.slice(0,60), ...(found.length > 60 ? { aviso: "Hay más líneas. Pide que concrete cliente o producto." } : {}) };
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
      const lines = lineas.map(line => {
        const product = fruit(String(line.producto || "").trim().slice(0,120)), amount = Number(line.cantidad), unit = line.unidad;
        if (!product) throw Error("Falta el producto.");
        if (!["cajas","pales","sacos","kg"].includes(unit)) throw Error("Falta la unidad de " + product + ".");
        if (!(amount > 0) || amount > 100000 || (unit === "pales" && !Number.isInteger(amount * 2))) throw Error("Revisa la cantidad de " + product + ".");
        const price = line.precio ?? null;
        if (price !== null && (!(price >= 0) || Math.abs(price * 100 - Math.round(price * 100)) > 1e-6)) throw Error("Revisa el precio de " + product + ".");
        return { clientId: who.id, date: fecha, product, variety: "", quantityUnit: unit, boxes: amount, price, priceUnit: line.unidad_precio || "kg",
          supplier: String(line.puesto || "").trim().slice(0,160), sourceMessage: "", status: "Pendiente" };
      });
      heard = "";
      draft = { id: crypto.randomUUID().slice(0,8), request: crypto.randomUUID(), client: who.name, date: fecha, lines, saving: null };
      onDraft(draft);
      return { borrador: draft.id, cliente: who.name, fecha, lineas: lines.map(line => amountText(line.boxes,line.quantityUnit) + " de " + line.product
        + (line.price !== null ? " a " + String(line.price).replace(".",",") + " por " + line.priceUnit : "") + (line.supplier ? " en " + line.supplier : "")),
        siguiente: "Todavía no está guardado. Repite el resumen y pregunta si está bien." };
    },
    async guardar_pedido({ borrador }) {
      const current = draft;
      if (!current || current.id !== borrador) throw Error("Ese borrador ya no está. Prepara el pedido otra vez.");
      // The transcript can arrive a little later than the request.
      for (let i = 0; i < 8 && !isYes(heard); i++) await wait(200);
      if (draft !== current) throw Error("El borrador ha cambiado. Vuelve a confirmarlo.");
      if (!isYes(heard)) { heard = ""; throw Error("No he oído un sí claro después del resumen. Pregunta otra vez si lo guardas, o que pulse Guardar en la pantalla."); }
      await commit(current);
      return { guardado: true, cliente: current.client, lineas: current.lines.length };
    },
    descartar_pedido({ borrador }) {
      if (draft?.id === borrador) { draft = null; onDraft(null); }
      return { descartado: true };
    },
  };
  function commit(current) {
    // Same request id on every attempt, so a retry never duplicates the order.
    current.saving ??= store(current.request,current.lines).then(() => { if (draft === current) { draft = null; onDraft(null,current); } },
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
    tapSave() { return draft ? commit(draft) : Promise.reject(Error("No hay pedido que guardar.")); },
    async run(name, args) {
      if (!Object.hasOwn(tools,name)) return { error: "Esa operación no existe." };
      try { return await tools[name](JSON.parse(args || "{}")); }
      catch (error) { return { error: String(error?.message || "No se pudo completar.").slice(0,300) }; }
    },
  };
}
