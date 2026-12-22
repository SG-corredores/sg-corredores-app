import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../Index.html", import.meta.url), "utf8");
const source = html.match(/function sgImportStalls\([\s\S]*?\n}\n/)[0];
const stalls = new Function(source + "return sgImportStalls;")();
const lines = (puesto, n = 3) => Array.from({ length: n }, (_, i) => ({ puesto, lectura: "10 cajas tomate " + i }));
const base = { client: "Frutas Lugo", clients: ["Frutas Lugo", "Bar Pepe"], suppliers: ["Gamero", "Lugo"], photo: true };
test("the selected client never becomes the stall", () => {
  for (const v of ["Lugo", "FRUTAS LUGO", "Pedido Lugo", "Cliente: Lugo"]) assert.deepEqual(stalls(lines(v), base), ["", "", ""]);
  assert.deepEqual(stalls(lines("Lugo", 1), { ...base, photo: false }), [""]);
});
test("other clients and unknown photo headings are dropped", () => {
  assert.deepEqual(stalls(lines("Bar Pepe"), base), ["", "", ""]);
  assert.deepEqual(stalls(lines("Fruteria Mari"), base), ["", "", ""]);
});
test("real stalls are kept", () => {
  assert.deepEqual(stalls(lines("Gamero"), base), ["Gamero", "Gamero", "Gamero"]);
  assert.deepEqual(stalls([{ puesto: "Nuevo", lectura: "5 cj pera Nuevo" }, { puesto: "Peyro", lectura: "x" }], base), ["Nuevo", "Peyro"]);
  assert.deepEqual(stalls([{ puesto: "Nuevo", lectura: "5 cj pera Nuevo" }, { puesto: "Nuevo", lectura: "3 cj uva Nuevo" }], base), ["Nuevo", "Nuevo"]);
});
test("empty values stay empty", () => assert.deepEqual(stalls([{ puesto: null }, {}, { puesto: "null" }], base), ["", "", ""]));
