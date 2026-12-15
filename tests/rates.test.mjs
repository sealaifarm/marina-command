import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultRates, estimate, splitStay } from "../src/lib/rates.ts";

const card = defaultRates(3.5); // weekly 21, monthly 63

test("a short stay is nights at the nightly rate plus power", () => {
  const q = estimate(card, { term: "stay", length: 34, nights: 3, power: "30A" });
  assert.equal(q.total, 3 * 3.5 * 34 + 3 * 10);
  assert.equal(q.perNight, q.total / 3);
});

test("longer stays never cost more than the next longer period", () => {
  // 6 nights at 3.50 = 21 = one week, so it is priced as a week
  assert.deepEqual(splitStay(card, 6), { months: 0, weeks: 1, nights: 0 });
  assert.deepEqual(splitStay(card, 9), { months: 0, weeks: 1, nights: 2 });
  for (let n = 1; n < 90; n++) {
    const a = estimate(card, { term: "stay", length: 40, nights: n }).total;
    const b = estimate(card, { term: "stay", length: 40, nights: n + 1 }).total;
    assert.ok(b >= a - 0.001, `${n + 1} nights cost less than ${n}`);
  }
});

test("turning off long-stay pricing charges every night", () => {
  const q = estimate({ ...card, longStayDiscounts: false }, { term: "stay", length: 30, nights: 10 });
  assert.equal(q.total, 10 * 3.5 * 30);
});

test("minimum length, multihull and tax", () => {
  const q = estimate({ ...card, taxPct: 10 }, { term: "stay", length: 20, nights: 1, multihull: true });
  // billed at 25 ft minimum, plus 50% multihull, plus 10% tax
  assert.equal(q.billedLength, 25);
  assert.equal(q.subtotal, 3.5 * 25 * 1.5);
  assert.equal(q.total, Math.round(3.5 * 25 * 1.5 * 1.1 * 100) / 100);
  assert.match(q.note, /25 ft minimum/);
});

test("seasonal and annual are per foot, power billed separately", () => {
  const s = estimate(card, { term: "seasonal", length: 40, power: "50A" });
  assert.equal(s.total, 95 * 40);
  assert.match(s.note, /billed separately/);
  assert.equal(estimate(card, { term: "annual", length: 40 }).total, 150 * 40);
});
