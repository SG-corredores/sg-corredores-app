// Client-aware suggestions for dictated or imported order lines.
// Only reads the client's own previous orders; never invents prices or suppliers:
// a previous price or supplier is shown as a hint the user must tap to use.
import { normalized } from "./common.js?v=10.0.0-rc.142";

const GENERIC = new Set(["de","del","la","el","los","las","y","con","cat","categoria","extra","primera","granel","caja","cajas","kg","kilo","kilos","saco","sacos","pale","pales","palet","palets"]);
const words = value => normalized(value).split(" ").filter(word => word && !GENERIC.has(word));
const plain = word => word.length > 4 ? word.replace(/(?:es|s)$/,"") : word;

// Build the client's history: one entry per distinct product, newest first.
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
    const key = normalized(product + " " + (x.variety || ""));
    const entry = byProduct.get(key) || { product, variety: x.variety || "", count: 0, units: new Map(), last: null };
    entry.count++;
    const unit = x.quantityUnit || "cajas";
    entry.units.set(unit, (entry.units.get(unit) || 0) + 1);
    if (!entry.last || x.date > entry.last.date) entry.last = { date: x.date, price: x.price ?? null, priceUnit: x.priceUnit || "", supplier: x.supplier || "", quantity: x.boxes, unit };
    byProduct.set(key, entry);
  }
  return [...byProduct.values()].map(entry => ({
    ...entry,
    unit: [...entry.units].sort((a,b) => b[1]-a[1])[0][0],
    tokens: words(entry.product + " " + entry.variety).map(plain),
  })).sort((a,b) => b.count - a.count || (b.last.date > a.last.date ? 1 : -1));
}

// Most ordered products, for quick-add chips.
export const frequentProducts = (history, limit = 12) => history.slice(0, limit);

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
