import test from "node:test";
import assert from "node:assert/strict";
globalThis.window ??= globalThis;
const { clientHistory, matchLine, formatPrice } = await import("../sg10/order-hints.js");
const read = row => row.data;
const order = (date, product, extra = {}) => ({ data: { clientId: "c1", date, product, quantityUnit: "cajas", status: "Pendiente", ...extra } });
const orders = [
  order("2026-12-01", "Tomate pera BJA", { price: 1.2, priceUnit: "kg", supplier: "Puesto 12" }),
  order("2026-12-02", "Tomate pera BJA"), order("2026-12-03", "Tomate pera BJA"),
  order("2026-12-03", "Tomate rama"),
  order("2026-12-02", "Patata agria", { quantityUnit: "pales" }),
  order("2026-12-02", "Kiwi Hayward", { clientId: "c2" }),
  order("2026-12-02", "Lechuga iceberg", { status: "Cancelado" }),
];
const history = clientHistory(orders, "c1", read, { today: "2026-12-06" });
test("history keeps only this client and active orders", () => {
  assert.deepEqual(history.map(e => e.product).sort(), ["Patata agria", "Tomate pera BJA", "Tomate rama"]);
});
test("dominant product is suggested for a short spoken name", () => {
  const { best, alternatives } = matchLine({ product: "tomate" }, history);
  assert.equal(best.product, "Tomate pera BJA");
  assert.deepEqual(alternatives.map(e => e.product), ["Tomate rama"]);
});
test("exact variety wins over the frequent one", () => {
  assert.equal(matchLine({ product: "tomate rama" }, history).best.product, "Tomate rama");
});
test("unit comes from history; plural spoken names match", () => {
  const { best } = matchLine({ product: "patatas" }, history);
  assert.equal(best.product, "Patata agria");
  assert.equal(best.unit, "pales");
});
test("unknown product gives no suggestion", () => {
  assert.equal(matchLine({ product: "mango" }, history).best, null);
});
test("last price is only formatted, never invented", () => {
  const tomato = history.find(e => e.product === "Tomate pera BJA");
  assert.equal(tomato.last.date, "2026-12-03");
  assert.equal(formatPrice(tomato.last), "");
  assert.equal(formatPrice({ price: 1.2, priceUnit: "kg" }), "1,2 €/kg");
});
const { usualMissing } = await import("../sg10/order-hints.js");
test("learns the usual quantity, merges singular and plural, and hides what is already ordered", () => {
  const rows = [
    order("2026-12-01", "Piña", { boxes: 1, quantityUnit: "pales" }), order("2026-12-02", "Piñas", { boxes: 1, quantityUnit: "pales" }),
    order("2026-12-03", "piñas", { boxes: 2, quantityUnit: "pales" }),
    order("2026-12-01", "Tomates", { boxes: 10 }), order("2026-12-03", "Tomate", { boxes: 10 }),
    order("2026-12-01", "Limón", { boxes: 4 }), order("2026-12-02", "Limones", { boxes: 4 }),
    order("2026-12-02", "Mango", { boxes: 3 }),
    order("2026-12-04", "limones", { boxes: 4 }),
  ];
  const list = usualMissing(rows, "c1", read, { date: "2026-12-04" });
  assert.deepEqual(list.map(e => [e.count, e.usual, e.unit]), [[3, 1, "pales"], [2, 10, "cajas"]]);
  assert.equal(usualMissing(rows, "c2", read, { date: "2026-12-04" }).length, 0);
});
