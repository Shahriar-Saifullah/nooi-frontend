import test from "node:test";
import assert from "node:assert/strict";
import { cleanDims, dimsToCm, fitsInRoom, sizeProblem, toCm } from "@/lib/listings/size";

test("size: units convert to cm to the millimetre", () => {
  assert.equal(toCm(1800, "mm"), 180);
  assert.equal(toCm(30, "in"), 76.2);
  assert.deepEqual(dimsToCm({ width: "1800", depth: "900", height: "750" }, "mm"), { width: 180, depth: 90, height: 75 });
  assert.equal(dimsToCm({ width: "", depth: "90", height: "75" }, "cm"), null);
});

test("size: the 18 m director table needs confirmation; impossible sizes are refused", () => {
  const p = sizeProblem({ width: 1800, depth: 1900, height: 750 });
  assert.ok(p && "needsConfirm" in p && /millimetres/.test(p.needsConfirm));
  assert.equal(sizeProblem({ width: 180, depth: 90, height: 75 }), null);
  const e = sizeProblem({ width: 25000, depth: 90, height: 75 });
  assert.ok(e && "error" in e);
});

test("size: the API keeps confirmed sizes only", () => {
  assert.equal(cleanDims({ width: 1800, depth: 1900, height: 750 }, false), null);
  assert.deepEqual(cleanDims({ width: 1800, depth: 1900, height: 750 }, true), { width: 1800, depth: 1900, height: 750 });
  assert.deepEqual(cleanDims({ width: "120.04", depth: 60, height: 75 }, false), { width: 120, depth: 60, height: 75 });
});

test("size: a piece fits a room either way round", () => {
  assert.equal(fitsInRoom({ w: 2, d: 0.9 }, { w: 1, d: 3 }), true);
  assert.equal(fitsInRoom({ w: 18, d: 19 }, { w: 12, d: 9 }), false);
});
