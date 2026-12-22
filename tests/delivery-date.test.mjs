import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../sg10/common.js", import.meta.url), "utf8");
const pick = name => source.match(new RegExp("export const " + name + " = [\\s\\S]*?\\n(?:};|}\\)\\.format[^\\n]*)\\n"))[0].replace("export ", "");
const { deliveryDate, longDate } = new Function(pick("deliveryDate") + pick("longDate") + "return {deliveryDate,longDate};")();
const at = iso => deliveryDate(new Date(iso));
test("Monday night is for Tuesday; after midnight stays on the same day", () => {
  assert.equal(at("2026-12-21T23:54:00+01:00"), "2026-12-22");
  assert.equal(at("2026-12-22T00:10:00+01:00"), "2026-12-22");
  assert.equal(at("2026-12-22T04:39:00+01:00"), "2026-12-22");
});
test("the day changes at 16:00 in Madrid, also in summer", () => {
  assert.equal(at("2026-12-22T15:59:00+01:00"), "2026-12-22");
  assert.equal(at("2026-12-22T16:00:00+01:00"), "2026-12-23");
  assert.equal(at("2026-07-07T16:00:00+02:00"), "2026-07-08");
});
test("Friday evening is Saturday; the weekend goes to Tuesday", () => {
  assert.equal(at("2026-12-18T23:00:00+01:00"), "2026-12-19");
  for (const day of ["2026-12-19T17:00:00+01:00", "2026-12-20T10:00:00+01:00", "2026-12-21T09:00:00+01:00"]) assert.equal(at(day), "2026-12-22");
  assert.equal(at("2026-12-31T20:00:00+01:00"), "2027-01-01");
});
test("the day is readable", () => assert.match(longDate("2026-12-22"), /martes.*22 de diciembre/));
