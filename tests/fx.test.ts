import test from "node:test";
import assert from "node:assert/strict";
import { fxFactor, toSar, fromSar, reprice, netOfCommission, formatVendorMoney, mapOptionPrices, fxProblem } from "@/lib/listings/fx";

const fx = { rates: { CNY: 0.52, USD: 3.75 }, buffer_percent: 3 };

test("fx: factor, conversion, re-pricing keeps the vendor amount", () => {
  const f = fxFactor("CNY", fx);
  assert.equal(f, 0.5356);
  assert.equal(toSar(1000, f), 535.6);
  assert.equal(fromSar(535.6, f), 1000);
  const f2 = fxFactor("CNY", { ...fx, buffer_percent: 5 });
  assert.equal(fromSar(reprice(toSar(777.77, f), f, f2), f2), 777.77);
  assert.equal(fxFactor("SAR", fx), 1);
});

test("fx: options, commission, labels, admin checks", () => {
  const g = mapOptionPrices([{ choices: [{ price_delta: 200 }, { price_delta: 0 }] }], (n) => toSar(n, 0.5356));
  assert.deepEqual(g[0].choices!.map((c) => c.price_delta), [107.12, 0]);
  assert.equal(netOfCommission(2000, 10), 1800);
  assert.equal(formatVendorMoney(1800, "USD"), "USD 1,800.00");
  assert.match(fxProblem({ rates: { CNY: 0.5, USD: 500 }, buffer_percent: 3 })!, /USD/);
  assert.equal(fxProblem(fx), null);
});
