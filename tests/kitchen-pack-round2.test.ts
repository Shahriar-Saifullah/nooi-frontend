/** Client round 2, K2–K10: the kitchen order pack from a kitchen maker's point of view. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_KITCHEN_STYLE } from "@/lib/kitchen/materials";
import { hobProblems, type KitchenModule, type ModuleKind, type UpperKind } from "@/lib/kitchen/model";
import { DEFAULT_RULES, GULF_RULES, rulesById } from "@/lib/production/rules";
import { kitchenParts } from "@/lib/production/parts";
import { placeKitchen, type KitchenOrderInput, type PlacedRun } from "@/lib/production/placement";
import { buildOrderPack, PackDraftError, planProblems } from "@/lib/production/pack";
import { PackBlockedError } from "@/lib/production/corners";
import { sampleKitchen } from "@/lib/production/sample";
import { kitchenSpec, openItems } from "@/lib/production/spec";
import { openingRows, roomSize, services } from "@/lib/production/site";
import { cleanFactoryOptions, defaultFactoryOptions } from "@/lib/production/options";
import { DEFAULT_KITCHEN_PRICES, finishingFromUnits, quoteKitchen } from "@/lib/kitchen/pricing";

const order = { orderNo: "K", client: "", project: "", date: "2026-12-16" };
const mod = (kind: ModuleKind, width: number, upper: UpperKind = null): KitchenModule => ({ id: `${kind}-${width}-${Math.random()}`, kind, width, upper });
const oneRun = (modules: KitchenModule[], extra: Partial<KitchenOrderInput> = {}): KitchenOrderInput => ({
  order, style: DEFAULT_KITCHEN_STYLE, plan: { walls: [], openings: [] },
  runs: [{ id: "a", code: "R1", modules, start: 0, dir: 1, face: 0, side: 1, horiz: true, rotation: 0, showUpper: modules.map(() => true) } satisfies PlacedRun],
  ...extra,
});
const sample = () => {
  const s = sampleKitchen();
  return placeKitchen({ kitchen: s.data, walls: s.walls, size: s.size, openings: s.openings, order });
};

test("K2: shaker fronts are routed and painted, not edge-banded slabs", () => {
  const k = kitchenParts(oneRun([mod("base-door", 0.6), mod("drawer-base", 0.6)]), DEFAULT_RULES);
  const door = k.parts.find(p => p.id === "R1-01-DR1")!;
  assert.match(door.notes, /Shaker: CNC-routed.*70 mm frame/);
  assert.match(door.material, /spray-painted/);
  assert.deepEqual(door.edges, { L1: "", L2: "", W1: "", W2: "" });
  // a flat style has no routing note
  const flat = kitchenParts(oneRun([mod("base-door", 0.6)], { style: { ...DEFAULT_KITCHEN_STYLE, frontStyle: "slab" } }), DEFAULT_RULES);
  assert.doesNotMatch(flat.parts.find(p => p.id === "R1-01-DR1")!.notes, /Shaker/);
});

test("K3: wooden drawer boxes are cut from board when chosen", () => {
  const input = oneRun([mod("drawer-base", 0.6)], { production: { ...defaultFactoryOptions(), drawerBox: "wood" } });
  const k = kitchenParts(input, DEFAULT_RULES);
  const d1 = k.parts.filter(p => /^R1-01-D(S|I|K|B)1/.test(p.id));
  assert.equal(d1.length, 5);                                   // two sides, inner front, back, bottom
  const side = d1.find(p => p.id === "R1-01-DS1L")!;
  assert.equal(Math.max(side.length, side.width), 550);         // runner length
  assert.ok(k.hardware.some(h => h.item.startsWith(DEFAULT_RULES.runnerName) && h.qty === 3));
});

test("K4: the hardware list has plates, bumpers, connectors, hangers and rails, per cabinet", () => {
  const k = kitchenParts(oneRun([mod("base-door", 0.6, "cabinet"), mod("base-door", 0.6, "cabinet"), mod("tall-pantry", 0.6)]), DEFAULT_RULES);
  const item = (s: string) => k.hardware.find(h => h.item.startsWith(s));
  assert.equal(item("Hinge mounting plate")!.qty, item("Concealed hinge")!.qty);
  for (const s of ["Door / drawer bumper", "Cam lock connector", "Wooden dowel", "Cabinet joining bolt", "Concealed wall cabinet hanger", "Wall hanging rail", "Tall unit wall fixing", "Handle screw"]) assert.ok(item(s), s);
  assert.equal(item("Concealed wall cabinet hanger")!.perCabinet["R1-01W"], 1);
  assert.equal(item("Tall unit wall fixing")!.perCabinet["R1-03"], 2);
});

test("K5: room size, openings with sill and head, and services from the units", () => {
  const input = sample();
  const room = roomSize(input)!;
  assert.ok(Math.abs(room.width - 4200) <= 40 && room.depth === 3600, `${room.width} x ${room.depth}`);   // inside the walls as drawn
  const ops = openingRows(input);
  assert.deepEqual(ops.map(o => [o.id, o.type, o.wall]), [["W1", "window", "top wall"], ["D1", "door", "bottom wall"]]);
  assert.equal(ops[0].sill, 900);
  assert.equal(ops[0].head, 2100);
  const sv = services(input, kitchenParts(input, GULF_RULES));
  for (const kind of ["water", "drain", "gas", "power", "duct"]) assert.ok(sv.some(s => s.kind === kind), kind);
  assert.ok(sv.some(s => s.kind === "gas" && s.cabinet === "R1-05"));
  // the window sill as drawn is below the worktop: the pack says so
  const pack = buildOrderPack(input);
  assert.ok(pack.parts.warnings.some(w => w.startsWith("Window W1: sill at 900 mm")));
});

test("K6: one rule for run length, cabinets only; fillers come on top", () => {
  const k = kitchenParts(sample(), GULF_RULES);
  const r2 = k.runs.find(r => r.code === "R2")!;
  assert.deepEqual([r2.length, r2.extras, r2.overall], [1960, 52, 2012]);
  const spec = kitchenSpec(sample(), k, GULF_RULES);
  assert.match(spec.dimensions, /R2 1960 mm of cabinets \(2012 mm with fillers and end panels\)/);
  assert.match(spec.handles, /^19 × bar handle/);         // handles, not their screws
});

test("K7: end panels, finished sides and wall fillers are line items; open rows make a draft", () => {
  const input = sample();
  const k = kitchenParts(input, GULF_RULES);
  assert.ok(k.finishing.some(f => f.kind === "end panel" && f.cabinet === "R1-05"));       // the open end beside the hob
  assert.ok(k.finishing.some(f => f.kind === "finished side" && f.cabinet === "R2-02"));   // the pantry beside the fridge
  assert.ok(k.parts.find(p => p.id === "R2-02-SL")!.material.includes("finished side"));
  // a lone run in the open: both ends panelled
  const lone = kitchenParts(oneRun([mod("base-door", 0.6)]), DEFAULT_RULES);
  assert.deepEqual(lone.finishing.map(f => f.code).sort(), ["R1-01-EPL", "R1-01-EPR"]);
  // the sample has everything settled; clear one row and the pack is a draft
  assert.deepEqual(openItems(input, kitchenSpec(input, k, GULF_RULES)), []);
  const draft: KitchenOrderInput = { ...input, production: { ...input.production!, details: { ...input.production!.details, cornice: undefined } } };
  const pack = buildOrderPack(draft);
  assert.deepEqual(pack.open, ["Ceiling cornice (yes / no)"]);
  assert.match(pack.filename, /-DRAFT\.zip$/);
  assert.throws(() => buildOrderPack(draft, undefined, { final: true }), PackDraftError);
  // no colour code: a draft too
  const noCode = { ...input, style: { ...input.style, colourCode: undefined } };
  assert.ok(buildOrderPack(noCode).open.includes("Front colour code (RAL / NCS)"));
});

test("K8: nothing heat-sensitive beside a hob, room to a tall unit, the pack refuses", () => {
  const code = (_r: number, i: number) => `R1-0${i + 1}`;
  const bad = [{ modules: [mod("dishwasher", 0.6), mod("cooktop-gas", 0.6, "hood")] }];
  assert.match(hobProblems(bad, code)[0].message, /dishwasher \(R1-01\) stands right beside the gas hob/);
  const tall = [{ modules: [mod("tall-pantry", 0.6), mod("cooktop-gas", 0.6)] }];
  assert.match(hobProblems(tall, code)[0].message, /20 mm from the tall unit/);
  assert.equal(hobProblems([{ modules: [mod("drawer-base", 0.6), mod("cooktop-gas", 0.75, "hood"), mod("base-door", 0.6)] }], code).length, 0);
  const input = oneRun([mod("dishwasher", 0.6), mod("cooktop-gas", 0.75)]);
  assert.equal(planProblems(input).length, 1);
  assert.throws(() => buildOrderPack(input), (e: unknown) => e instanceof PackBlockedError && e.problems.length === 1);
});

test("K9: a stone worktop is templated after installation by a local fabricator", () => {
  const k = kitchenParts(sample(), GULF_RULES);
  assert.equal(k.worktopBy, "local");
  assert.ok(k.worktops.every(w => w.notes.includes("Template after installation.")));
  assert.equal(cleanFactoryOptions({}, "wood-oak").worktopBy, "factory");
});

test("K10: colour code on the fronts; the Gulf rules make the sink unit moisture resistant", () => {
  const input = sample();
  const k = kitchenParts(input, rulesById(input.production?.rules));
  assert.ok(k.parts.find(p => p.id === "R1-02-DR1")!.material.includes("RAL 5011"));
  const side = k.parts.find(p => p.id === "R1-02-SL")!;
  assert.match(side.material, /Moisture-resistant/);
  assert.ok(side.edges.L1 && side.edges.L2 && side.edges.W1 && side.edges.W2);
  const std = kitchenParts(input, DEFAULT_RULES);
  assert.match(std.parts.find(p => p.id === "R1-02-SL")!.material, /^Melamine/);
  // no code: the material says so
  const none = kitchenParts({ ...input, style: { ...input.style, colourCode: undefined } }, GULF_RULES);
  assert.match(none.parts.find(p => p.id === "R1-02-DR1")!.material, /RAL \/ NCS code to confirm/);
});

test("quote: end panels and fillers are priced", () => {
  const runs = [{ modules: [{ kind: "tall-pantry", width: 0.6, upper: null }, { kind: "base-door", width: 0.6, upper: null }] }];
  assert.deepEqual(finishingFromUnits(runs), { endPanels: 1, fillers: 0 });
  const q = quoteKitchen({ runs, style: { ...DEFAULT_KITCHEN_STYLE }, finishing: { endPanels: 3, fillers: 2 } }, DEFAULT_KITCHEN_PRICES);
  assert.equal(q.lines.find(l => l.key === "fillers")!.amount, 300);
  assert.equal(q.lines.find(l => l.key === "end-panels")!.qty, 3);
});
