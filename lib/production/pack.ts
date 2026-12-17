/**
 * Kitchen order pack — lib/production/pack.ts
 * ============================================================================
 * One zip per order, for the factory:
 *
 *   README.txt                  what each file is
 *   <order>.pdf                 cover, plan, elevations, schedules, rules
 *   <order>.xlsx                cabinets, cut list, banding, hardware, worktops, appliances, rules
 *   cutlist.csv                 the cut list for cutting optimisers
 *   drawings/plan.dxf           the kitchen in the room
 *   drawings/elevation-R*.dxf   each wall of cabinets, dimensioned
 *   drawings/parts.dxf          every board flat, labelled, banded edges marked
 *   3d/kitchen.glb              the parts in place (metres), one node per part
 *   3d/kitchen.obj + .mtl       the same (millimetres)
 *   order.json                  the design data the pack was made from
 *
 * Pure apart from jsPDF, so the browser makes it today and the server can
 * make the same pack for the factory API later.
 */

import { kitchenParts, type KitchenParts } from "./parts";
import { rulesById, type ProductionRules } from "./rules";
import { elevationDrawings, partsDrawing, planDrawing } from "./drawing";
import { toDxf } from "./dxf";
import { toGlb, toObj } from "./model3d";
import { orderPdf } from "./pdf";
import { cutListRows, orderSheets } from "./workbook";
import { kitchenSpec, openItems } from "./spec";
import { hobProblems } from "@/lib/kitchen/model";
import { runEnds } from "./ends";
import { siteChecks } from "./site";
import { csv, xlsx } from "./xlsx";
import { zip, type ZipEntry } from "./zip";
import type { KitchenOrderInput } from "./placement";

import { packBlockers, PackBlockedError } from "./corners";
export interface OrderPack {
  filename: string;
  zip: Uint8Array;
  files: ZipEntry[];
  parts: KitchenParts;
  /** what is still "To confirm": while any remain the pack is a draft, not for production (K7) */
  open: string[];
}

/** Planner rules a pack must not break: blocked corner fronts (K1) and hob clearances (K8). */
export function planProblems(input: KitchenOrderInput): string[] {
  const ends = runEnds(input);
  const code = (ri: number, i: number) => `${input.runs[ri].code}-${String(i + 1).padStart(2, "0")}`;
  return hobProblems(input.runs, code, (ri, end) => ends.get(input.runs[ri].code)?.[end].kind === "wall")
    .map(p => `${p.message} ${p.fix}`);
}

const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "order";

/**
 * `parts: false` (default): drawings + structured details — the plan and
 * elevations (PDF + DXF), cabinet schedule, factory details form, worktops
 * and appliances. `parts: true` adds the cut list, edge banding, hardware,
 * flat parts drawing, cutting CSV, 3D parts model and the rules used.
 */
export function buildOrderPack(input: KitchenOrderInput, rulesIn?: ProductionRules, opts: { parts?: boolean; final?: boolean } = {}): OrderPack {
  const parts = opts.parts ?? false;
  const rules = rulesIn ?? rulesById(input.production?.rules);
  if (!input.runs.length) throw new Error("This design has no kitchen cabinets yet.");
  // a pack with an open corner conflict or a hob too close to something
  // must never reach a factory (client round 2, K1 and K8)
  const blockers = packBlockers(input);
  const problems = planProblems(input);
  if (blockers.length || problems.length) throw new PackBlockedError(blockers, problems);
  const k = kitchenParts(input, rules);
  k.warnings.unshift(...siteChecks(input));
  const plan = planDrawing(input, k);
  const elevations = elevationDrawings(input, k);
  const spec = kitchenSpec(input, k, rules);
  const open = openItems(input, spec);
  // the version sent to a factory must have nothing left to confirm (K7)
  if (opts.final && open.length) throw new PackDraftError(open);
  const base = `order-${safe(input.order.orderNo)}${open.length ? "-DRAFT" : ""}`;

  const files: ZipEntry[] = [
    { name: "README.txt", data: readme(input, k, rules, base, elevations.map(e => e.name), parts, open) },
    { name: `${base}.pdf`, data: orderPdf(input, k, rules, { plan, elevations }, { parts, spec, open }) },
    { name: `${base}.xlsx`, data: xlsx(orderSheets(input, k, rules, { parts, spec, open })) },
    { name: "drawings/plan.dxf", data: toDxf(plan) },
    ...elevations.map(e => ({ name: `drawings/${e.name}.dxf`, data: toDxf(e) })),
  ];
  if (parts) {
    const { obj, mtl } = toObj(input, k);
    files.push(
      { name: "cutlist.csv", data: csv(cutListRows(k, rules)) },
      { name: "drawings/parts.dxf", data: toDxf(partsDrawing(k)) },
      { name: "3d/kitchen.glb", data: toGlb(input, k) },
      { name: "3d/kitchen.obj", data: obj },
      { name: "3d/kitchen.mtl", data: mtl },
    );
  }
  files.push({ name: "order.json", data: JSON.stringify({ rules: rules.id, parts, draft: open.length > 0, still_to_confirm: open, factory_details: spec, ...input }, null, 2) });
  const folder = `${base}/`;
  return { filename: `${base}.zip`, zip: zip(files.map(f => ({ name: folder + f.name, data: f.data }))), files, parts: k, open };
}

/** Thrown for a final (factory) pack while details are still "To confirm". */
export class PackDraftError extends Error {
  open: string[];
  constructor(open: string[]) {
    super(`Confirm these before the pack goes to a factory: ${open.join(", ")}.`);
    this.name = "PackDraftError";
    this.open = open;
  }
}

function readme(input: KitchenOrderInput, k: KitchenParts, rules: ProductionRules, base: string, elevations: string[], parts: boolean, open: string[]): string {
  const o = input.order;
  const cabinets = k.cabinets.filter(c => c.type !== "appliance" && c.type !== "filler").length;
  return [
    parts ? `NOOI KITCHEN ORDER PACK (drawings + parts list)` : `NOOI KITCHEN ORDER: DRAWINGS AND DETAILS`,
    `Order ${o.orderNo} | ${o.project} | ${o.client} | ${o.date}`,
    ``,
    ...(open.length ? [
      `*** DRAFT: NOT FOR PRODUCTION ***`,
      `Still to confirm: ${open.join("; ")}.`,
      `Nooi sends the final pack once these are settled.`,
      ``,
    ] : []),
    `All sizes are in millimetres and come from the design; please confirm them.`,
    `Cabinet codes (R1-01 ...) are the same in every file: R = run (one wall of cabinets),`,
    `then the unit number from the left; W = the wall cabinet above it; FL = corner filler;`,
    `EPL/EPR = end panel left/right, WFL/WFR = wall filler left/right.`,
    `Run lengths are the cabinets only; fillers and end panels are listed and dimensioned on their own.`,
    ...(parts ? [
      `Part IDs add the part: SL/SR sides, BT bottom, TP top, RF/RB top rails, BK back, FS fixed shelf,`,
      `SH shelf, DR door, DF drawer front, FF false front, PN dishwasher panel, PL plinth, WT worktop,`,
      `DB/DK drawer box bottom/back, DS/DI wooden drawer box side/inner front, BP blind panel.`,
    ] : []),
    ``,
    `FILES`,
    `  ${base}.pdf            Plan (room, openings, services), elevations, cabinet schedule, end panels and fillers, details for the factory, worktops, appliances${parts ? ", cut list, hardware, rules" : ""}.`,
    `  ${base}.xlsx           The same as sheets: cabinets, site (openings and services), finishing, factory details (with Chinese labels), worktops, appliances${parts ? ", cut list, edge banding, hardware (total and per cabinet, with a column for your own fittings), rules" : ""}.`,
    `  drawings/plan.dxf      The kitchen in the room (DXF R12, opens in AutoCAD and most CAD software).`,
    ...elevations.map(e => `  drawings/${e}.dxf  Front view of ${e.replace("elevation-", "run ")}, dimensioned.`),
    ...(parts ? [
      `  cutlist.csv            The cut list alone, for cutting optimisers (UTF-8, comma separated).`,
      `  drawings/parts.dxf     Every board flat with its ID and size; red lines = banded edges.`,
      `  3d/kitchen.glb         3D model of every part in place (metres). Each part is named by its ID.`,
      `  3d/kitchen.obj/.mtl    The same model in millimetres, for CAD software.`,
    ] : []),
    `  order.json             The design data this was made from.`,
    ``,
    `TOTALS`,
    `  ${cabinets} cabinets, ${k.finishing.length} end panel(s) / finished side(s) / filler(s), ${k.worktops.length} worktop piece(s), ${k.appliances.length} appliance(s)${parts ? `, ${k.parts.length} boards` : ""}.`,
    `  Runs: ${k.runs.map(r => `${r.code} ${r.length} mm${r.extras ? ` (${r.overall} mm overall)` : ""}`).join(", ")}.`,
    ``,
    `WORKTOP`,
    `  ${k.worktopBy === "local" ? "By a local fabricator, templated after the cabinets are installed. The sizes here are for the quote only." : "Made by the factory to the sizes in this pack; check the cut-outs against each appliance's template."}`,
    ``,
    ...(parts ? [
      `CONSTRUCTION RULES`,
      `  The parts list uses "${rules.name}". The full list is on the last page of the PDF`,
      `  and on the Rules sheet. If your factory builds differently (board thickness, back`,
      `  fitting, gaps, hinges, banding, drawer system, fittings ...), tell us and every future order will use your rules.`,
      `  The hardware sheet has a column for your own fittings: fill it in and send it back.`,
      ``,
    ] : [
      `PARTS LIST`,
      `  Nooi can add a full parts list (cut list, edge banding, hardware, 3D parts) if it helps.`,
      ``,
    ]),
    `PLEASE CHECK`,
    ...k.warnings.map(w => `  - ${w}`),
    ``,
  ].join("\r\n");
}
