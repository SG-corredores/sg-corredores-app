import test from "node:test";
import assert from "node:assert/strict";

globalThis.window = { addEventListener() {} };
globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {}, createElement: () => ({}), head: { append() {} }, getElementById: () => null };
globalThis.location = { href: "https://example.test/Index.html" };
const interval = globalThis.setInterval;
globalThis.setInterval = () => 0;
await import("../sg10/simple-ui.js");
await import("../sg10/correos.js");
const { clientDays, clientState } = await import("../sg10/commissions.js");
globalThis.setInterval = interval;
const ui = window.sgSimple, today = "2026-12-23";
const line = (day, commission, kg = 100) => ({ day, commission, kg });

test("days of a client: the sheet, the missing sheet and today", () => {
  const group = { sheet_days: ["2026-12-21"], lines: [line("2026-12-21", 3.5), line("2026-12-22", 7), line("2026-12-22", -2), line("2026-12-22", null), line(today, 1)] };
  const days = clientDays(group, today);
  assert.deepEqual(days.map(d => [d.day, d.commission, d.missing]), [[today, 1, false], ["2026-12-22", 5, true], ["2026-12-21", 3.5, false]]);
  assert.equal(clientState(group, today).text, "Falta 1 hoja");
  assert.equal(clientState({ sheet_days: [], lines: group.lines }, today).text, "Sin hojas de compra");
  assert.equal(clientState({ sheet_days: ["2026-12-21"], lines: [line("2026-12-21", 1)] }, today).ok, true);
  assert.equal(clientState({ sheet_days: ["2026-12-21"], lines: [line("2026-12-21", 1), line(today, 1)] }, today).text, "Falta la hoja de hoy");
});

test("a client is only recognised by the whole name, and never between two", () => {
  const people = [{ id: "a", name: "Huerta Sur" }, { id: "b", name: "Peral" }];
  assert.equal(ui.clientIn("RV: HUERTA SUR, incidencia", people), "a");
  assert.equal(ui.clientIn("Peralta reclama", people), null);
  assert.equal(ui.clientIn("Huerta Sur y Peral", people), null);
});

test("replies of a claim are one case, pending until all of it is solved", () => {
  const people = [{ id: "a", name: "Huerta Sur", email: "compras@huerta.example" }];
  const rows = [
    { source: "correo", ref: "m1", title: "RE: RV: Reclamación de calidad - Uvas", day: "2026-12-22", resolved: true, client: null },
    { source: "correo", ref: "m2", title: "Reclamación de calidad - Uvas", day: "2026-12-21", resolved: false, client: null },
    { source: "abono", ref: "i1", title: "Puesto Norte", day: "2026-12-20", total: -4, resolved: false, client: "a" },
  ];
  const mails = new Map([["m2", { from: "Ana <compras@huerta.example>", to: "", subject: "", snippet: "" }]]);
  const cases = window.sg10GroupCases(rows, mails, people);
  assert.equal(cases.length, 2);
  assert.deepEqual([cases[0].refs, cases[0].client, cases[0].resolved, cases[0].day], [["m1", "m2"], "a", false, "2026-12-22"]);
});
