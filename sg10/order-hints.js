// Client-aware suggestions for dictated or imported order lines.
// Only reads the client's own previous orders; never invents prices or suppliers:
// a previous price or supplier is shown as a hint the user must tap to use.
import { normalized } from "./common.js?v=10.0.0-rc.167";

const GENERIC = new Set(["de","del","la","el","los","las","y","con","cat","categoria","extra","primera","granel","caja","cajas","kg","kilo","kilos","saco","sacos","pale","pales","palet","palets"]);
const words = value => normalized(value).split(" ").filter(word => word && !GENERIC.has(word));
const plain = word => word.length > 3 ? word.replace(/e?s?$/,"") : word;
const top = counts => [...counts].sort((a,b) => b[1].size-a[1].size || (b[1].last > a[1].last ? 1 : -1))[0]?.[0];
function tally(counts, key, date) {
  const days = counts.get(key) || new Set();
  days.add(date);
  if (!days.last || date > days.last) days.last = date;
  counts.set(key, days);
}

// Build the client's history: one entry per distinct product, most usual first.
// "Piña" and "piñas" are the same product; "count" is the number of days ordered.
export function clientHistory(orders, clientId, read, { today = new Date().toISOString().slice(0,10), days = 120 } = {}) {
  if (!clientId) return [];
  const since = new Date(today + "T12:00:00Z");
  since.setUTCDate(since.getUTCDate() - days);
  const from = since.toISOString().slice(0,10);
  const byProduct = new Map();
  for (const row of orders) {
    const x = read(row);
    if (x.clientId !== clientId || !x.product || !x.date || x.date < from || x.date > today) continue;
    if (["Cancelado","Anulado"].includes(x.status) && x.sgNoCarga !== true) continue;
    const product = String(x.product).trim();
    const key = normalized(product + " " + (x.variety || "")).split(" ").map(plain).join(" ");
    const entry = byProduct.get(key) || { key, names: new Map(), units: new Map(), quantities: new Map(), days: new Set(), last: null };
    const unit = x.quantityUnit || "cajas";
    entry.days.add(x.date);
    tally(entry.names, JSON.stringify([product, x.variety || ""]), x.date);
    tally(entry.units, unit, x.date);
    const amount = Number(x.boxes);
    if (amount > 0) {
      if (!entry.quantities.has(unit)) entry.quantities.set(unit, new Map());
      tally(entry.quantities.get(unit), amount, x.date);
    }
    if (!entry.last || x.date > entry.last.date) entry.last = { date: x.date, price: x.price ?? null, priceUnit: x.priceUnit || "", supplier: x.supplier || "", quantity: x.boxes, unit };
    byProduct.set(key, entry);
  }
  return [...byProduct.values()].map(({ key, names, units, quantities, days, last }) => {
    const [product, variety] = JSON.parse(top(names)), unit = top(units);
    return { key, product, variety, unit, count: days.size, last, usual: top(quantities.get(unit) || new Map()) ?? null,
      tokens: words(product + " " + variety).map(plain) };
  }).sort((a,b) => b.count - a.count || (b.last.date > a.last.date ? 1 : -1));
}

// Most ordered products, for quick-add chips.
export const frequentProducts = (history, limit = 12) => history.slice(0, limit);

// What this client usually takes and has not ordered yet for that date.
export function usualMissing(orders, clientId, read, { date, limit = 12 } = {}) {
  const before = clientHistory(orders, clientId, read, { today: date });
  const placed = new Set(clientHistory(orders.filter(row => read(row).date === date), clientId, read, { today: date }).map(entry => entry.key));
  return before.filter(entry => entry.usual && entry.count >= 2 && !placed.has(entry.key)).slice(0, limit);
}

// Match one dictated line to the client's history.
// Returns { best, alternatives } where best is set only when the match is clear.
export function matchLine(line, history) {
  const spoken = words(line.product + " " + (line.variety || "")).map(plain);
  if (!spoken.length || !history.length) return { best: null, alternatives: [] };
  const family = spoken[0];
  const scored = history
    .filter(entry => entry.tokens[0] === family || entry.tokens.includes(family))
    .map(entry => {
      const shared = spoken.filter(word => entry.tokens.includes(word)).length;
      const missing = spoken.length - shared;
      return { entry, score: shared * 10 - missing * 6 + Math.min(entry.count, 20) / 4 + (entry.tokens[0] === family ? 3 : 0), covers: missing === 0 };
    })
    .filter(item => item.score > 0)
    .sort((a,b) => b.score - a.score);
  if (!scored.length) return { best: null, alternatives: [] };
  const covering = scored.filter(item => item.covers);
  const top = covering[0];
  // Clear when the spoken words are all in one product and it dominates the others that also fit.
  const clear = top && (covering.length === 1 || top.entry.count >= 2 * covering[1].entry.count);
  return {
    best: clear ? top.entry : null,
    alternatives: scored.slice(0, 4).map(item => item.entry).filter(entry => !clear || entry !== top.entry).slice(0, 3),
  };
}

export const formatPrice = last => last && last.price != null && last.price !== ""
  ? String(last.price).replace(".", ",") + " " + ({kg:"€/kg",caja:"€/caja",pale:"€/palet"}[last.priceUnit] || "€")
  : "";
export const shortDate = day => day ? day.slice(8,10) + "/" + day.slice(5,7) : "";
