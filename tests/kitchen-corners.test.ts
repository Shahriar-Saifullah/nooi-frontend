import test from "node:test";
import assert from "node:assert/strict";
import { sampleKitchen } from "@/lib/production/sample";
import { placeKitchen } from "@/lib/production/placement";
import { blockedFronts, packBlockers, PackBlockedError } from "@/lib/production/corners";
import { buildOrderPack } from "@/lib/production/pack";
import { kitchenParts } from "@/lib/production/parts";
import { DEFAULT_RULES } from "@/lib/production/rules";

const order = { orderNo: "T-1", client: "", project: "Test", date: "2026-12-13" };
const inputOf = (k: ReturnType<typeof sampleKitchen>) => placeKitchen({ kitchen: k.data, walls: k.walls, size: k.size, openings: k.openings, order });

test("corners: the sample's corner unit is a resolved blind corner, so the pack builds", () => {
  const s = sampleKitchen();
  const input = inputOf(s);
  const b = blockedFronts(input);
  assert.equal(b.length, 1);
  assert.equal(b[0].code, "R1-01");
  assert.equal(b[0].resolved, true);
  assert.ok(b[0].blind && b[0].blind.door >= 250);
  assert.deepEqual(packBlockers(input), []);
  const k = kitchenParts(input, DEFAULT_RULES);
  const cab = k.cabinets.find(c => c.code === "R1-01")!;
  assert.equal(cab.label, "Blind corner unit");
  assert.deepEqual(cab.fronts.map(f => f.kind).sort(), ["door", "panel"]);
  assert.ok(k.parts.some(p => p.id === "R1-01-BP"));
  assert.ok(!k.parts.some(p => p.id.startsWith("R1-01-DF")), "no drawer fronts on a blind corner unit");
  assert.ok(buildOrderPack(input, DEFAULT_RULES, { parts: true }).zip);
});

test("corners: an unresolved corner (drawers behind the oven tower) blocks the pack", () => {
  const s = sampleKitchen();
  // undo the fix: a 600 mm drawer unit in the corner, like the first sample
  s.data = { ...s.data, runs: s.data.runs.map((r, i) => i !== 0 ? r : { ...r, modules: r.modules.map((m, k) => k === 0 ? { ...m, kind: "drawer-base" as const, width: 0.6, blindCorner: undefined } : m) }) };
  const input = inputOf(s);
  const blockers = packBlockers(input);
  assert.equal(blockers.length, 1);
  assert.equal(blockers[0].blind, null);
  assert.equal(blockers[0].widenTo, 1000);
  assert.throws(() => buildOrderPack(input, DEFAULT_RULES), (e: unknown) => e instanceof PackBlockedError && /R1-01 sits in the corner behind R2-0\d/.test(e.message));
});
