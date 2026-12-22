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
test("the day changes at 14:00 in Madrid, also in summer", () => {
  assert.equal(at("2026-12-22T13:59:00+01:00"), "2026-12-22");
  assert.equal(at("2026-12-22T14:00:00+01:00"), "2026-12-23");
  assert.equal(at("2026-07-07T14:00:00+02:00"), "2026-07-08");
});
test("Friday evening is Saturday; the weekend goes to Tuesday", () => {
  assert.equal(at("2026-12-18T23:00:00+01:00"), "2026-12-19");
  for (const day of ["2026-12-19T17:00:00+01:00", "2026-12-20T10:00:00+01:00", "2026-12-21T09:00:00+01:00"]) assert.equal(at(day), "2026-12-22");
  assert.equal(at("2026-12-31T20:00:00+01:00"), "2027-01-01");
});
test("the day is readable", () => assert.match(longDate("2026-12-22"), /martes.*22 de diciembre/));

const html = readFileSync(new URL("../Index.html", import.meta.url), "utf8");
const code = html.match(/function sgNextDelivery\([\s\S]*?window\.sgConfirmDeliveryDate/)[0].replace("window.sgConfirmDeliveryDate", "");
function staff(iso, current, accept = true, typed = null) {
  const RealDate = Date, asked = [];
  class FakeDate extends RealDate { constructor(...a) { super(...(a.length ? a : [iso])); } }
  const run = new Function("Date", "confirm", "prompt", "toast", code + "return {sgConfirmDeliveryDate,sgNextDelivery};")(
    FakeDate, m => (asked.push(m), accept), () => typed, () => {});
  return { date: run.sgConfirmDeliveryDate(current), asked: asked.length, next: run.sgNextDelivery() };
}
test("staff: before 14:00 nothing changes", () => {
  assert.deepEqual(staff("2026-12-22T13:30:00+01:00", "2026-12-22"), { date: "2026-12-22", asked: 0, next: "2026-12-22" });
  assert.equal(staff("2026-12-22T01:00:00+01:00", "2026-12-21").date, "2026-12-22");
  assert.equal(staff("2026-12-22T01:00:00+01:00", "2026-12-21", false).date, "2026-12-21");
});
test("staff: from 14:00 it is the next day, and it can be changed", () => {
  assert.equal(staff("2026-12-22T14:00:00+01:00", "2026-12-22").date, "2026-12-23");
  assert.equal(staff("2026-12-21T17:00:00+01:00", "2026-12-20").date, "2026-12-22");
  assert.deepEqual(staff("2026-12-22T17:00:00+01:00", "2026-12-24"), { date: "2026-12-24", asked: 0, next: "2026-12-23" });
  assert.equal(staff("2026-12-22T17:00:00+01:00", "2026-12-22", false, "2026-12-22").date, "2026-12-22");
  assert.equal(staff("2026-12-22T17:00:00+01:00", "2026-12-22", false).date, null);
});
