/**
 * Kitchen → parts — lib/production/parts.ts
 * ============================================================================
 * Breaks an approved kitchen into what a factory makes and buys:
 *
 *   cabinets    one row per carcass (and per appliance space), with its size
 *   parts       every board: sides, bottoms, tops/rails, backs, shelves,
 *               fronts, plinths — finished size, cut size, edge banding
 *   worktops    pieces with cut-outs and joints
 *   hardware    hinges, runners, handles, legs, hangers, shelf pins
 *   appliances  sink, hob, oven, microwave, dishwasher, fridge, hood
 *
 * Cabinet outside sizes and the doors/drawers in each come from the design
 * (the same presets the 3D view draws, lib/kitchen/pascal/presets). How each
 * box is built comes from the rules (./rules.ts).
 *
 * Coordinates for drawings and the 3D model are in each run's own frame, in
 * millimetres: x along the run from its left end, y up from the floor, z out
 * from the wall (0 = wall face).
 */

import { MODULES, BASE_DEPTH, PLINTH, CARCASS, UPPER_BOTTOM, UPPER_DEPTH, TALL_TOP, type KitchenModule } from "@/lib/kitchen/model";
import { cabinetPresetById } from "@/lib/kitchen/pascal/presets";
import { compartmentDoorType, normalizeCabinetStack } from "@/lib/kitchen/pascal/stack";
import { COUNTERTOPS, FRONT_FINISHES, HARDWARE, type KitchenStyle } from "@/lib/kitchen/materials";
import { drawerBoxFor, hingesFor, runnerFor, worktopMaxLength, worktopThickness, type ProductionRules } from "./rules";
import { runToWorld, type KitchenOrderInput, type PlacedRun } from "./placement";
import { blockedFronts, type BlockedFront } from "./corners";
import { defaultFactoryOptions } from "./options";
import { runEnds } from "./ends";

export interface Box { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }

export type PartRole = "carcass" | "back" | "shelf" | "front" | "plinth" | "drawer";
export type Grain = "length" | "none";

export interface Part {
  id: string;
  run: string;
  cabinet: string;
  name: string;
  role: PartRole;
  material: string;
  thickness: number;
  /** finished size; length runs with the grain when there is one, else it's the longer side */
  length: number;
  width: number;
  qty: number;
  grain: Grain;
  /** banding per edge: the two long edges, the two short edges ("" = none) */
  edges: { L1: string; L2: string; W1: string; W2: string };
  /** size to cut the board to, before banding */
  cutLength: number;
  cutWidth: number;
  notes: string;
  /** where it sits, run frame, mm */
  box: Box;
}

export interface FrontRect { x: number; y: number; w: number; h: number; kind: "door" | "drawer" | "false" | "panel" }

export interface Cabinet {
  code: string;
  run: string;
  kind: string;
  label: string;
  type: "base" | "wall" | "tall" | "appliance" | "filler";
  width: number;
  height: number;
  depth: number;
  /** left end along the run, and bottom above the floor (mm) */
  x: number;
  y: number;
  fronts: FrontRect[];
  /** what goes in it (appliance housings etc.) */
  contents: string;
  notes: string;
}

export interface Cutout { kind: "sink" | "hob"; label: string; x: number; fromFront: number; width: number; depth: number }

export interface Worktop {
  id: string;
  run: string;
  material: string;
  materialId: string;
  length: number;
  depth: number;
  thickness: number;
  cutouts: Cutout[];
  notes: string;
  box: Box;
}

export interface HardwareLine {
  item: string; finish: string; qty: number; usedIn: string[];
  /** how many go in each cabinet (K4: the factory checks and edits the list per cabinet) */
  perCabinet: Record<string, number>;
}
export interface ApplianceLine { cabinet: string; run: string; item: string; size: string; notes: string }

/**
 * A run's length is its cabinets only, everywhere in the pack (client round
 * 2, K6). Corner and wall fillers and end panels are dimensioned and listed
 * on their own; `overall` adds them.
 */
export interface RunSummary { code: string; length: number; units: number; extras: number; overall: number }

/** End panels, finished sides and fillers: line items, so the quote and the factory count them (K7). */
export interface FinishingItem {
  code: string;
  run: string;
  kind: "end panel" | "finished side" | "wall filler" | "corner filler";
  /** the cabinet it finishes or sits beside */
  cabinet: string;
  side: "left" | "right" | "";
  height: number;
  /** panel depth, or a filler's width */
  width: number;
  thickness: number;
  notes: string;
}

export interface KitchenParts {
  runs: RunSummary[];
  cabinets: Cabinet[];
  parts: Part[];
  worktops: Worktop[];
  hardware: HardwareLine[];
  appliances: ApplianceLine[];
  finishing: FinishingItem[];
  /** who makes the worktop (K9) */
  worktopBy: "factory" | "local";
  /** things the factory should check */
  warnings: string[];
}

const mm = (m: number) => Math.round(m * 2000) / 2;          // metres → mm, to 0.5 mm
const r1 = (v: number) => Math.round(v * 10) / 10;

export const frontStyleName = (s: KitchenStyle) => ({ slab: "slab (flat)", shaker: "shaker", "raised-arch": "raised arch" }[s.frontStyle] ?? s.frontStyle);
/** The colour as the factory needs it: a RAL / NCS code or sample reference; the screen colour is only a guide (K10). */
export const colourName = (s: KitchenStyle) => {
  const f = FRONT_FINISHES.find(x => x.id === s.front);
  const name = f ? f.name : s.front;
  const code = s.colourCode?.trim();
  if (code) return `${name}, ${code}`;
  return s.front.startsWith("wood") ? `${name} veneer (sample reference to confirm)` : `${name} (RAL / NCS code to confirm; screen colour ${s.front})`;
};
export const colourConfirmed = (s: KitchenStyle) => !!s.colourCode?.trim();
export const frontFinishName = (s: KitchenStyle) => `${frontStyleName(s)}, ${colourName(s)}`;
export const countertopName = (id: string) => COUNTERTOPS.find(c => c.id === id)?.name ?? id;
export const hardwareName = (s: KitchenStyle) => HARDWARE.find(h => h.id === s.hardware)?.name ?? s.hardware;

/** Standard hob cut-outs by hob width (mm) — always checked against the appliance's own template. */
const HOB_CUTOUT: Record<number, [number, number]> = { 600: [560, 490], 750: [720, 490], 900: [850, 490] };

const APPLIANCE: Partial<Record<KitchenModule["kind"], (w: number) => { item: string; size: string; notes: string }>> = {
  "sink-base": w => ({ item: "Sink (single bowl) + mixer tap", size: `for a ${w} mm cabinet`, notes: "Cut-out to the sink's template." }),
  "dishwasher": w => ({ item: "Dishwasher, fully integrated", size: `${w} mm wide, ${mm(CARCASS)} mm niche`, notes: "Takes a door panel matching the fronts." }),
  "cooktop-gas": w => ({ item: "Gas hob", size: `${w} mm`, notes: "Cut-out to the hob's template." }),
  "cooktop-induction": w => ({ item: "Induction hob", size: `${w} mm`, notes: "Cut-out to the hob's template." }),
  "fridge-single": w => ({ item: "Fridge, freestanding", size: `${w} mm wide space`, notes: "No carcass — the space is left open." }),
};

export function kitchenParts(input: KitchenOrderInput, rules: ProductionRules): KitchenParts {
  const opts = input.production ?? defaultFactoryOptions(input.style.countertop);
  const out: KitchenParts = { runs: [], cabinets: [], parts: [], worktops: [], hardware: [], appliances: [], finishing: [], worktopBy: opts.worktopBy, warnings: [] };
  const style = input.style;
  const t = rules.carcassBoard.thickness;
  const bt = rules.backBoard.thickness;
  const ft = rules.frontBoard.thickness;
  const gap = rules.frontGap;
  const fs = frontSpec(style, rules);
  const frontMaterial = fs.material;
  const wood = fs.wood;
  const handles = style.handleStyle === "bar" || style.handleStyle === "knob";
  const hw = new Map<string, HardwareLine>();
  const addHw = (item: string, finish: string, qty: number, cab: string) => {
    if (qty <= 0) return;
    const key = `${item}|${finish}`;
    const line = hw.get(key) ?? { item, finish, qty: 0, usedIn: [], perCabinet: {} };
    line.qty += qty;
    line.perCabinet[cab] = (line.perCabinet[cab] ?? 0) + qty;
    if (!line.usedIn.includes(cab)) line.usedIn.push(cab);
    hw.set(key, line);
  };
  const boxes: DrawerBoxCtx = { rules, opts, addHw };
  const ends = runEnds(input);

  // inside depth (front of the back panel to the front edge)
  const backSpace = rules.backFitting === "grooved" ? rules.backGroove.setback + bt : bt;

  const fillers = cornerFillers(input, ft);
  // base units marked as blind corner units in the design (corners.ts)
  const blind = new Map<string, BlockedFront>(blockedFronts(input).filter(b => b.resolved).map(b => [b.moduleId, b]));

  for (const run of input.runs) {
    let x = 0;                                   // mm along the run
    const runLen = mm(run.modules.reduce((a, m) => a + m.width, 0));
    out.runs.push({ code: run.code, length: runLen, units: run.modules.length, extras: 0, overall: runLen });

    run.modules.forEach((m, i) => {
      const info = MODULES[m.kind];
      const code = `${run.code}-${String(i + 1).padStart(2, "0")}`;
      const W = mm(m.width);
      const preset = cabinetPresetById(m.kind).createPatch(undefined) as Parameters<typeof normalizeCabinetStack>[0] & { carcassHeight?: number; depth?: number };
      const tall = info.tall;
      const H = mm(preset.carcassHeight ?? (tall ? TALL_TOP - PLINTH : CARCASS));
      const D = mm(BASE_DEPTH);
      const y0 = mm(PLINTH);
      const appliance = APPLIANCE[m.kind]?.(W);
      if (appliance) out.appliances.push({ cabinet: code, run: run.code, ...appliance });

      const addUpper = () => {
        // ── the wall cabinet above ───────────────────────────────────────────
        if (m.upper === "cabinet" && run.showUpper[i] && !tall) {
          const uc = `${code}W`;
          const UH = mm(0.762), UD = mm(UPPER_DEPTH), uy = mm(UPPER_BOTTOM);
          const up: Part[] = carcass({ code: uc, run: run.code, x, y0: uy, W, H: UH, D: UD, base: false, sink: false, rules });
          const uf: FrontRect[] = [];
          const wall = cabinetPresetById("wall-cabinet").createPatch(undefined) as { stack?: { doorType?: string }[] };
          const dbl = (wall.stack?.[0]?.doorType ?? (m.width > 0.5 ? "double" : "single")) === "double";
          if (dbl) {
            const lw = (W - 2 * gap) / 2;
            uf.push({ x: x + gap / 2, y: uy + gap / 2, w: lw, h: UH - gap, kind: "door" }, { x: x + gap / 2 + lw + gap, y: uy + gap / 2, w: lw, h: UH - gap, kind: "door" });
          } else uf.push({ x: x + gap / 2, y: uy + gap / 2, w: W - gap, h: UH - gap, kind: "door" });
          [1, 2].forEach(s => up.push(board(uc, run.code, `Shelf ${s}`, "shelf",
            W - 2 * t - 2 * rules.shelf.sideClearance, UD - backSpace - rules.shelf.frontSetback, t, rules, { L1: true },
            { x0: x + t + 1, x1: x + W - t - 1, y0: uy + (s * UH) / 3 - t / 2, y1: uy + (s * UH) / 3 + t / 2, z0: backSpace, z1: UD - rules.shelf.frontSetback }, undefined, `${uc}-SH${s}`)));
          addFronts(uc, run.code, uf, UD, fs, rules, up);
          out.cabinets.push({ code: uc, run: run.code, kind: "wall-cabinet", label: "Wall cabinet", type: "wall", width: W, height: UH, depth: UD, x, y: uy, fronts: uf, contents: "", notes: "" });
          out.parts.push(...up);
          addHw(rules.connectorName, "", connectorsFor(up, rules), uc);
          addHw(rules.dowelName, "", connectorsFor(up, rules), uc);
          hardwareFor(uc, uf, uf.length, 2, W, "wall", style, rules, addHw, handles);
        } else if (m.upper === "hood" && run.showUpper[i] && !tall) {
          out.appliances.push({ cabinet: code, run: run.code, item: "Chimney cooker hood", size: `${W} mm`, notes: "Duct to the ceiling; extract route to be confirmed on site." });
        }
      };

      // ── spaces with no carcass ───────────────────────────────────────────
      if (m.kind === "fridge-single") {
        out.cabinets.push({ code, run: run.code, kind: m.kind, label: info.label, type: "appliance", width: W, height: H, depth: D, x, y: y0, fronts: [], contents: "Freestanding fridge", notes: "Open space, no carcass." });
        x += W;
        return;
      }
      if (m.kind === "dishwasher") {
        const panel: FrontRect = { x: x + gap / 2, y: y0 + gap / 2, w: W - gap, h: mm(CARCASS) - gap, kind: "panel" };
        out.cabinets.push({ code, run: run.code, kind: m.kind, label: info.label, type: "appliance", width: W, height: mm(CARCASS), depth: D, x, y: y0, fronts: [panel], contents: "Integrated dishwasher", notes: "No carcass: the panel fixes to the dishwasher door." });
        const pn = front(code, run.code, "Dishwasher door panel", panel, D, fs, rules, "Fixing holes to the dishwasher's template.");
        pn.id = `${code}-PN`;
        out.parts.push(pn);
        if (handles) {
          addHw(`Handle (${style.handleStyle})`, hardwareName(style), 1, code);
          addHw(rules.handleScrewName, "", style.handleStyle === "bar" ? 2 : 1, code);
        }
        addHw("Dishwasher door panel fixing kit (supplied with the dishwasher)", "", 1, code);
        addUpper();
        x += W;
        return;
      }

      // ── the carcass ──────────────────────────────────────────────────────
      const type: Cabinet["type"] = tall ? "tall" : "base";
      const rows = normalizeCabinetStack({ ...preset, width: m.width, carcassHeight: H / 1000 } as Parameters<typeof normalizeCabinetStack>[0]);
      const sink = rows.some(r => r.compartment.type === "sink");
      const fronts: FrontRect[] = [];
      const contents: string[] = [];
      const parts: Part[] = [];
      parts.push(...carcass({ code, run: run.code, x, y0, W, H, D, base: !tall, sink, rules }));
      if (sink && rules.sealSinkEdges) addHw("Aluminium sink-base mat, cut to size", "", 1, code);

      // fixed decks between compartments, fronts in each
      let doors = 0, drawers = 0;
      const shelves: number[] = [];
      const bc = blind.get(m.id);
      if (bc?.blind) {
        // blind corner unit: a fixed panel where the other run covers it, one
        // door on the open part, one adjustable shelf (client round 2, K1)
        const fh = H - gap;
        const panelX = bc.blind.side === "left" ? x : x + bc.blind.door;
        const doorX = bc.blind.side === "left" ? x + bc.blind.panel : x;
        fronts.push({ x: panelX + gap / 2, y: y0 + gap / 2, w: bc.blind.panel - gap, h: fh, kind: "panel" });
        fronts.push({ x: doorX + gap / 2, y: y0 + gap / 2, w: bc.blind.door - gap, h: fh, kind: "door" });
        doors = 1;
        shelves.push(y0 + H / 2);
        contents.push(`Blind corner: fixed ${bc.blind.panel} mm panel on the ${bc.blind.side} behind ${bc.against}, ${bc.blind.door} mm door on the open part`);
      }
      (bc?.blind ? [] : rows).forEach((row, k) => {
        const ry0 = y0 + mm(row.y0), rh = mm(row.height);
        const c = row.compartment;
        if (k > 0 && row.height > 0 && rows[k - 1].height > 0) {
          parts.push(board(code, run.code, `Fixed shelf ${k}`, "carcass", W - 2 * t, D - backSpace, t, rules, { L1: true },
            { x0: x + t, x1: x + W - t, y0: ry0 - t / 2, y1: ry0 + t / 2, z0: backSpace, z1: D }, undefined, `${code}-FS${k}`));
        }
        if (c.type === "drawer") {
          const n = (c as { drawerCount?: number }).drawerCount ?? 1;
          const h = (rh - n * gap) / n;
          for (let d = 0; d < n; d++) fronts.push({ x: x + gap / 2, y: ry0 + gap / 2 + d * (h + gap), w: W - gap, h, kind: "drawer" });
          drawers += n;
        } else if (c.type === "door") {
          let dh = rh;
          const dy = ry0;
          if (sink && rules.sinkFalseFront > 0) {
            dh = rh - rules.sinkFalseFront;
            fronts.push({ x: x + gap / 2, y: ry0 + dh + gap / 2, w: W - gap, h: rules.sinkFalseFront - gap, kind: "false" });
          }
          const double = compartmentDoorType(c, m.width) === "double" || compartmentDoorType(c, m.width) === "glass";
          if (double) {
            const lw = (W - 2 * gap) / 2;
            fronts.push({ x: x + gap / 2, y: dy + gap / 2, w: lw, h: dh - gap, kind: "door" });
            fronts.push({ x: x + gap / 2 + lw + gap, y: dy + gap / 2, w: lw, h: dh - gap, kind: "door" });
            doors += 2;
          } else {
            fronts.push({ x: x + gap / 2, y: dy + gap / 2, w: W - gap, h: dh - gap, kind: "door" });
            doors += 1;
          }
          const sc = (c as { shelfCount?: number }).shelfCount ?? 0;
          for (let s = 0; s < sc; s++) shelves.push(ry0 + ((s + 1) * rh) / (sc + 1));
        } else if (c.type === "oven") contents.push("Built-in oven (600 × 595 housing)");
        else if (c.type === "microwave") contents.push("Built-in microwave (390 mm housing)");
        else if (c.type === "sink") contents.push("Sink");
        else if (c.type === "cooktop-gas" || c.type === "cooktop-induction") contents.push("Hob above (in the worktop)");
      });
      if (contents.some(c => c.startsWith("Built-in oven"))) out.appliances.push({ cabinet: code, run: run.code, item: "Built-in oven", size: "600 mm, 595 mm high", notes: "Housing 560–568 mm wide inside." });
      if (contents.some(c => c.startsWith("Built-in microwave"))) out.appliances.push({ cabinet: code, run: run.code, item: "Built-in microwave", size: "600 mm, 390 mm high", notes: "" });

      shelves.forEach((sy, s) => parts.push(board(code, run.code, `Shelf ${s + 1}`, "shelf",
        W - 2 * t - 2 * rules.shelf.sideClearance, D - backSpace - rules.shelf.frontSetback, t, rules, { L1: true },
        { x0: x + t + 1, x1: x + W - t - 1, y0: sy - t / 2, y1: sy + t / 2, z0: backSpace, z1: D - rules.shelf.frontSetback }, undefined, `${code}-SH${s + 1}`)));
      addFronts(code, run.code, fronts, D, fs, rules, parts);
      parts.push(...drawerBoxParts(code, run.code, fronts, x, W, D, backSpace, boxes));

      out.cabinets.push({
        code, run: run.code, kind: m.kind, label: bc?.blind ? "Blind corner unit" : info.label, type, width: W, height: H, depth: D, x, y: y0, fronts, contents: contents.join("; "),
        notes: sink ? "Back: cut out on site for plumbing." : bc?.blind ? `Covered by ${bc.against} from ${bc.from} to ${bc.to} mm. Blind panel fixed from inside; hinge the door on the open side.` : "",
      });
      out.parts.push(...parts);
      hardwareFor(code, fronts, doors + drawers, shelves.length, W, "floor", style, rules, addHw, handles);
      drawerHardware(code, fronts, D - backSpace, boxes);
      addHw(rules.connectorName, "", connectorsFor(parts, rules), code);
      addHw(rules.dowelName, "", connectorsFor(parts, rules), code);
      if (tall) addHw(rules.tallWallFixingName, "", 2, code);
      if (bc?.blind) addHw("Blind panel fixing bracket", "", 2, code);

      addUpper();
      x += W;
    });

    // ── corner fillers: where this run stops short of another run's fronts ──
    const fl = fillers.get(run.code) ?? {};
    let fn = 0;
    for (const end of ["start", "end"] as const) {
      const f = fl[end];
      if (!f) continue;
      const m = end === "start" ? run.modules[0] : run.modules[run.modules.length - 1];
      const i = end === "start" ? 0 : run.modules.length - 1;
      const preset = cabinetPresetById(m.kind).createPatch(undefined) as { carcassHeight?: number };
      const H = mm(preset.carcassHeight ?? (MODULES[m.kind].tall ? TALL_TOP - PLINTH : CARCASS));
      const fx = end === "start" ? -f.gap : runLen;
      const y0 = mm(PLINTH), D = mm(BASE_DEPTH);
      fn++;
      const code = `${run.code}-FL${fn}`;
      const rect: FrontRect = { x: fx, y: y0, w: f.gap, h: H, kind: "panel" };
      out.cabinets.push({ code, run: run.code, kind: "filler", label: "Corner filler", type: "filler", width: f.gap, height: H, depth: D, x: fx, y: y0, fronts: [rect], contents: "", notes: `Between ${run.code} and ${f.against}'s fronts.` });
      const p = board(code, run.code, "Corner filler", "front", H, f.gap + 10, ft, rules, fs.edges,
        { x0: fx, x1: fx + f.gap, y0, y1: y0 + H, z0: D, z1: D + ft }, frontMaterial, `${code}-P`, wood ? "length" : "none");
      p.notes = `Width includes 10 mm to scribe on site. Fixed to the side of ${run.code}-${String(i + 1).padStart(2, "0")}.${fs.paint ? " Painted all round." : ""}`;
      out.parts.push(p);
      out.finishing.push({ code, run: run.code, kind: "corner filler", cabinet: `${run.code}-${String(i + 1).padStart(2, "0")}`, side: end === "start" ? "left" : "right", height: H, width: f.gap, thickness: ft, notes: `Between ${run.code} and ${f.against}'s fronts; 10 mm extra to scribe.` });
      if (m.upper === "cabinet" && run.showUpper[i] && !MODULES[m.kind].tall) {
        const UH = mm(0.762), UD = mm(UPPER_DEPTH), uy = mm(UPPER_BOTTOM);
        fn++;
        const uc = `${run.code}-FL${fn}`;
        out.cabinets.push({ code: uc, run: run.code, kind: "filler", label: "Corner filler (wall)", type: "filler", width: f.gap, height: UH, depth: UD, x: fx, y: uy, fronts: [{ x: fx, y: uy, w: f.gap, h: UH, kind: "panel" }], contents: "", notes: `Above ${code}.` });
        const up = board(uc, run.code, "Corner filler (wall)", "front", UH, f.gap + 10, ft, rules, fs.edges,
          { x0: fx, x1: fx + f.gap, y0: uy, y1: uy + UH, z0: UD, z1: UD + ft }, frontMaterial, `${uc}-P`, wood ? "length" : "none");
        up.notes = "Width includes 10 mm to scribe on site.";
        out.parts.push(up);
        out.finishing.push({ code: uc, run: run.code, kind: "corner filler", cabinet: `${run.code}-${String(i + 1).padStart(2, "0")}W`, side: end === "start" ? "left" : "right", height: UH, width: f.gap, thickness: ft, notes: "Wall cabinet height; 10 mm extra to scribe." });
      }
    }

    // ── end panels, finished sides and wall fillers (client round 2, K7) ──
    // A side that shows gets finished: at an open run end an applied end
    // panel (floor to worktop, or to the top of a tall unit), inside the run
    // the carcass side itself is made in the front finish. A gap to a wall
    // gets a filler.
    const re = ends.get(run.code);
    const codeAt = (i: number) => `${run.code}-${String(i + 1).padStart(2, "0")}`;
    const hasCarcass = (m: KitchenModule) => m.kind !== "fridge-single" && m.kind !== "dishwasher";
    const xs: number[] = [];
    run.modules.reduce((a, m) => { xs.push(a); return a + mm(m.width); }, 0);
    const finishSide = (cabCode: string, side: "left" | "right", height: number, why: string) => {
      const sp = out.parts.find(p2 => p2.id === `${cabCode}-${side === "left" ? "SL" : "SR"}`);
      if (!sp) return;
      sp.material = `${frontMaterial} (finished side)`;
      sp.notes = [sp.notes, `Finished side, visible face out (${why}).`].filter(Boolean).join(" ");
      out.finishing.push({ code: sp.id, run: run.code, kind: "finished side", cabinet: cabCode, side, height, width: Math.round(sp.width), thickness: sp.thickness, notes: why });
    };
    const applied = (cabCode: string, side: "left" | "right", px: number, y: number, height: number, depth: number, label: string) => {
      const code = `${cabCode}-EP${side === "left" ? "L" : "R"}`;
      const rect: FrontRect = { x: px, y, w: ft, h: height, kind: "panel" };
      out.cabinets.push({ code, run: run.code, kind: "end-panel", label, type: "filler", width: ft, height, depth, x: px, y, fronts: [rect], contents: "", notes: `On the ${side} side of ${cabCode}; adds ${ft} mm to the run at this end.` });
      const p = board(code, run.code, label, "front", height, depth, ft, rules, fs.edges, { x0: px, x1: px + ft, y0: y, y1: y + height, z0: 0, z1: depth }, frontMaterial, code, wood ? "length" : "none");
      p.notes = [wood ? "Grain vertical." : "", fs.paint ? "Painted both faces and all edges." : "", "Scribe the back edge to the wall on site."].filter(Boolean).join(" ");
      out.parts.push(p);
      out.finishing.push({ code, run: run.code, kind: "end panel", cabinet: cabCode, side, height, width: depth, thickness: ft, notes: `Applied to the open end of ${cabCode}.` });
      addHw("End panel fixing screw / connector", "", 4, code);
    };
    const wallFiller = (cabCode: string, side: "left" | "right", gapMm: number, px: number, y: number, height: number, depth: number) => {
      const code = `${cabCode}-WF${side === "left" ? "L" : "R"}`;
      const rect: FrontRect = { x: px, y, w: gapMm, h: height, kind: "panel" };
      out.cabinets.push({ code, run: run.code, kind: "wall-filler", label: "Wall filler", type: "filler", width: gapMm, height, depth, x: px, y, fronts: [rect], contents: "", notes: `Between ${cabCode} and the wall.` });
      const p = board(code, run.code, "Wall filler", "front", height, gapMm + 10, ft, rules, fs.edges, { x0: px, x1: px + gapMm, y0: y, y1: y + height, z0: depth, z1: depth + ft }, frontMaterial, code, wood ? "length" : "none");
      p.notes = "Width includes 10 mm to scribe to the wall on site.";
      out.parts.push(p);
      out.finishing.push({ code, run: run.code, kind: "wall filler", cabinet: cabCode, side, height, width: gapMm, thickness: ft, notes: `${gapMm} mm gap to the wall; 10 mm extra to scribe.` });
    };
    const baseH = mm(CARCASS) + mm(PLINTH);            // floor to the underside of the worktop
    const tallH = mm(TALL_TOP);
    const UHf = mm(0.762), UDf = mm(UPPER_DEPTH), uyf = mm(UPPER_BOTTOM);
    run.modules.forEach((m, i) => {
      const code = codeAt(i), tall = MODULES[m.kind].tall;
      if (hasCarcass(m)) {
        (["left", "right"] as const).forEach(side => {
          const n = run.modules[side === "left" ? i - 1 : i + 1];
          if (n) {
            const nOpen = n.kind === "fridge-single";
            if (tall && (!MODULES[n.kind].tall || nOpen)) finishSide(code, side, mm(TALL_TOP - PLINTH), nOpen ? "beside the fridge space" : "shows above the worktop");
            else if (!tall && nOpen) finishSide(code, side, mm(CARCASS), "beside the fridge space");
            return;
          }
          const e = side === "left" ? re?.start : re?.end;
          const hasCornerFiller = !!fl[side === "left" ? "start" : "end"];
          const px = side === "left" ? -ft : runLen;
          if (!e || e.kind === "open") applied(code, side, px, 0, tall ? tallH : baseH, mm(BASE_DEPTH) + ft, tall ? "End panel (tall)" : "End panel (base)");
          else if (e.kind === "wall" && e.gap >= 5) wallFiller(code, side, e.gap, side === "left" ? -e.gap : runLen, mm(PLINTH), tall ? mm(TALL_TOP - PLINTH) : mm(CARCASS), mm(BASE_DEPTH));
          else if (e.kind === "run" && !hasCornerFiller && e.gap >= 5) wallFiller(code, side, e.gap, side === "left" ? -e.gap : runLen, mm(PLINTH), tall ? mm(TALL_TOP - PLINTH) : mm(CARCASS), mm(BASE_DEPTH));
        });
      }
      // wall cabinets: a side shows where no wall cabinet or tall unit stands beside it
      if (m.upper === "cabinet" && run.showUpper[i] && !tall) {
        const uc = `${code}W`;
        (["left", "right"] as const).forEach(side => {
          const j = side === "left" ? i - 1 : i + 1;
          const n = run.modules[j];
          if (n) {
            const covered = (n.upper === "cabinet" && run.showUpper[j] && !MODULES[n.kind].tall) || (MODULES[n.kind].tall && hasCarcass(n));
            if (!covered) finishSide(uc, side, UHf, n.upper === "hood" ? "beside the hood" : "nothing beside it");
            return;
          }
          const e = side === "left" ? re?.start : re?.end;
          if (!e || e.kind === "open") applied(uc, side, side === "left" ? -ft : runLen, uyf, UHf, UDf + ft, "End panel (wall cabinet)");
          else if (e.kind === "wall" && e.gap >= 5) wallFiller(uc, side, e.gap, side === "left" ? -e.gap : runLen, uyf, UHf, UDf);
        });
      }
    });
    void xs;

    // ── joining bolts between neighbouring carcasses, hanging rails for wall cabinets (K4) ──
    run.modules.forEach((m, i) => {
      const n = run.modules[i + 1];
      if (!n || !hasCarcass(m) || !hasCarcass(n)) return;
      addHw(rules.joiningBoltName, "", MODULES[m.kind].tall && MODULES[n.kind].tall ? 4 : 2, codeAt(i));
      const upperHere = (k: number) => run.modules[k].upper === "cabinet" && run.showUpper[k] && !MODULES[run.modules[k].kind].tall;
      if (upperHere(i) && upperHere(i + 1)) addHw(rules.joiningBoltName, "", 2, `${codeAt(i)}W`);
    });
    {
      // one rail per stretch of side-by-side wall cabinets
      let stretch = 0;
      const flush = (at: string) => { if (stretch > 0) addHw(rules.hangingRailName, "", Math.ceil(stretch / rules.hangingRailLength), at); stretch = 0; };
      run.modules.forEach((m, i) => {
        if (m.upper === "cabinet" && run.showUpper[i] && !MODULES[m.kind].tall) stretch += mm(m.width);
        else flush(`${run.code} wall cabinets`);
      });
      flush(`${run.code} wall cabinets`);
    }
    const extras = out.finishing.filter(f => f.run === run.code && f.kind !== "finished side" && !f.cabinet.endsWith("W") && !f.code.includes("W-")).reduce((a, f) => a + (f.kind === "end panel" ? f.thickness : f.width), 0);
    const summary = out.runs.find(r => r.code === run.code)!;
    summary.extras = extras;
    summary.overall = runLen + extras;

    // ── plinths: one length per stretch of floor cabinets (a freestanding fridge breaks it) ──
    const pt = rules.plinthBoard.thickness;
    let px = 0, seg = 0, from = 0;
    const plinthSegs: [number, number][] = [];
    run.modules.forEach((m, i) => {
      const w = mm(m.width);
      if (m.kind === "fridge-single") { if (px > from) plinthSegs.push([from, px]); from = px + w; }
      px += w;
      if (i === run.modules.length - 1 && px > from) plinthSegs.push([from, px]);
    });
    if (plinthSegs.length) {
      if (fl.start && plinthSegs[0][0] === 0) plinthSegs[0][0] = -fl.start.gap;
      const last = plinthSegs[plinthSegs.length - 1];
      if (fl.end && last[1] === runLen) last[1] = runLen + fl.end.gap;
    }
    for (const [a, b] of plinthSegs) {
      for (const [p0, p1] of splitLength(a, b, 2800)) {
        seg++;
        out.parts.push(board(`${run.code}-PL${seg}`, run.code, "Plinth", "plinth", p1 - p0, mm(PLINTH) - 3, pt, rules, { L1: true },
          { x0: p0, x1: p1, y0: 0, y1: mm(PLINTH) - 3, z0: mm(BASE_DEPTH) - rules.plinthSetback - pt, z1: mm(BASE_DEPTH) - rules.plinthSetback },
          rules.plinthBoard.material, `${run.code}-PL${seg}`));
      }
      addHw("Plinth clip", "", Math.max(2, Math.ceil((b - a) / 500)) * 1, `${run.code}-PL`);
    }

    // ── worktops: one stretch per run of under-counter units (tall units break it) ──
    const tops: { a: number; b: number; mods: { m: KitchenModule; x: number; code: string }[] }[] = [];
    let wx = 0, cur: (typeof tops)[number] | null = null;
    run.modules.forEach((m, i) => {
      const w = mm(m.width);
      const code = `${run.code}-${String(i + 1).padStart(2, "0")}`;
      if (MODULES[m.kind].tall) cur = null;
      else {
        if (!cur) { cur = { a: wx, b: wx, mods: [] }; tops.push(cur); }
        cur.b = wx + w;
        cur.mods.push({ m, x: wx, code });
      }
      wx += w;
    });
    const tt = worktopThickness(rules, style.countertop);
    const depth = mm(BASE_DEPTH) + ft + rules.worktopFrontOverhang;
    // at a corner filler the worktop runs on to meet the other run's worktop edge
    const meets: Record<"start" | "end", string | null> = { start: null, end: null };
    if (tops.length) {
      if (fl.start && tops[0].a === 0) { tops[0].a = -(fl.start.gap - rules.worktopFrontOverhang); meets.start = fl.start.against; }
      const lt = tops[tops.length - 1];
      if (fl.end && lt.b === runLen) { lt.b = runLen + (fl.end.gap - rules.worktopFrontOverhang); meets.end = fl.end.against; }
    }
    const maxLen = worktopMaxLength(rules, style.countertop);
    let wn = 0;
    for (const top of tops) {
      const cutouts: (Cutout & { at: number })[] = [];
      for (const { m, x: mx, code } of top.mods) {
        const w = mm(m.width);
        if (m.kind === "sink-base") cutouts.push({ kind: "sink", label: `Sink (${code})`, at: mx + w / 2, x: 0, fromFront: 70, width: w - 100, depth: 430 });
        if (m.kind === "cooktop-gas" || m.kind === "cooktop-induction") {
          const [cw, cd] = HOB_CUTOUT[w] ?? [w - 40, 490];
          cutouts.push({ kind: "hob", label: `Hob (${code})`, at: mx + w / 2, x: 0, fromFront: 60, width: cw, depth: cd });
        }
      }
      // joints at cabinet boundaries, clear of cut-outs, so no piece is longer than the slab
      const bounds = top.mods.map(t2 => t2.x).concat(top.b);
      const pieces: [number, number][] = [];
      let a = top.a;
      while (top.b - a > maxLen + 0.5) {
        const ok = bounds.filter(p => p > a + 300 && p <= a + maxLen && !cutouts.some(c => Math.abs(c.at - p) < c.width / 2 + 100));
        let cut = ok.length ? Math.max(...ok) : Math.min(a + maxLen, top.b - 600);
        // never through a cut-out: move left, clear of it
        for (let guard = 0; guard < 8; guard++) {
          const hit = cutouts.find(c => Math.abs(c.at - cut) < c.width / 2 + 100);
          if (!hit) break;
          cut = hit.at - hit.width / 2 - 100;
        }
        if (cut <= a + 300) cut = a + maxLen;
        pieces.push([a, cut]);
        a = cut;
      }
      pieces.push([a, top.b]);
      pieces.forEach(([p0, p1], k) => {
        wn++;
        const id = `${run.code}-WT${wn}`;
        const mine = cutouts.filter(c => c.at > p0 && c.at < p1).map(c => ({ kind: c.kind, label: c.label, x: r1(c.at - p0), fromFront: c.fromFront, width: c.width, depth: c.depth }));
        const notes: string[] = [];
        if (pieces.length > 1) notes.push(k === 0 ? "Joint at the right end." : k === pieces.length - 1 ? "Joint at the left end." : "Joints at both ends.");
        if (mine.length) notes.push("Cut-outs: check against each appliance's template.");
        if (opts.worktopBy === "local") notes.push("Template after installation.");
        if (meets.start && p0 === top.a && p0 < 0) notes.push(`Left end butts against ${meets.start}'s worktop at the corner.`);
        if (meets.end && p1 === top.b && p1 > runLen) notes.push(`Right end butts against ${meets.end}'s worktop at the corner.`);
        out.worktops.push({
          id, run: run.code, material: countertopName(style.countertop), materialId: style.countertop,
          length: r1(p1 - p0), depth, thickness: tt, cutouts: mine, notes: notes.join(" "),
          box: { x0: p0, x1: p1, y0: mm(PLINTH + CARCASS), y1: mm(PLINTH + CARCASS) + tt, z0: 0, z1: depth },
        });
      });
    }
  }

  out.hardware = [...hw.values()].sort((a, b) => a.item.localeCompare(b.item));
  const tt = worktopThickness(rules, style.countertop);
  if (out.worktops.length && tt !== 20) out.warnings.push(`Worktop is ${tt} mm thick, so the counter stands at ${mm(PLINTH + CARCASS) + tt} mm (the 3D design shows ${mm(PLINTH + CARCASS) + 20} mm).`);
  out.warnings.push(...cornerClashes(input, out));
  out.warnings.push("Cut-outs for the sink and hob are standard sizes; confirm each against the appliance's own template before cutting.");
  if (out.finishing.length) out.warnings.push(`End panels, finished sides and fillers are line items (${out.finishing.length}); check them against the walls on site.`);
  if (out.worktops.length) out.warnings.push(out.worktopBy === "local"
    ? "Worktop by a local fabricator: templated after the cabinets are installed; the sizes here are for the quote only."
    : "Worktop by the factory: confirm the sizes on site before cutting.");
  return out;
}

// ── helpers ─────────────────────────────────────────────────────────────────

function splitLength(a: number, b: number, max: number): [number, number][] {
  const n = Math.max(1, Math.ceil((b - a) / max));
  const step = (b - a) / n;
  return Array.from({ length: n }, (_, i) => [r1(a + i * step), r1(a + (i + 1) * step)] as [number, number]);
}

type Edges = { L1?: boolean; L2?: boolean; W1?: boolean; W2?: boolean };

/** One board. `length`/`width` as finished; the longer side becomes the length unless `grainAlong` says otherwise. */
function board(
  cabinet: string, run: string, name: string, role: PartRole, a: number, b: number, thickness: number,
  rules: ProductionRules, edgesOnA: Edges, box: Box, material?: string, id?: string, grain: Grain = "none",
): Part {
  // edgesOnA.L1/L2 band the edges that run along side `a`
  const swap = grain === "none" && b > a;
  const length = swap ? b : a, width = swap ? a : b;
  const e: Edges = swap ? { L1: edgesOnA.W1, L2: edgesOnA.W2, W1: edgesOnA.L1, W2: edgesOnA.L2 } : edgesOnA;
  const band = role === "front" ? rules.frontBanding : rules.carcassBanding;
  const code = role === "front" ? "F" : "C";
  const bt = rules.deductBanding ? band.thickness : 0;
  const edges = { L1: e.L1 ? code : "", L2: e.L2 ? code : "", W1: e.W1 ? code : "", W2: e.W2 ? code : "" };
  const mat = material ?? (role === "back" ? rules.backBoard.material : rules.carcassBoard.material);
  return {
    id: id ?? `${cabinet}-${name.replace(/[^A-Za-z0-9]+/g, "").slice(0, 6).toUpperCase()}`,
    run, cabinet, name, role, material: mat, thickness, length: r1(length), width: r1(width), qty: 1, grain, edges,
    cutLength: r1(length - (e.W1 ? bt : 0) - (e.W2 ? bt : 0)),
    cutWidth: r1(width - (e.L1 ? bt : 0) - (e.L2 ? bt : 0)),
    notes: "", box,
  };
}

/** Sides, bottom, top (or rails) and back of one box. */
function carcass(a: { code: string; run: string; x: number; y0: number; W: number; H: number; D: number; base: boolean; sink: boolean; rules: ProductionRules }): Part[] {
  const { code, run, x, y0, W, H, D, base, sink, rules } = a;
  const t = rules.carcassBoard.thickness, bt = rules.backBoard.thickness;
  const grooved = rules.backFitting === "grooved";
  const sideD = grooved ? D : D - bt;
  const z0 = D - sideD;
  const parts: Part[] = [];
  const groove = grooved ? `Groove ${bt + 0.5} × ${rules.backGroove.depth} mm, ${rules.backGroove.setback} mm from the rear edge.` : "";
  // the sink cabinet in a wet-area rule set: moisture-resistant board, every edge sealed (K10)
  const wet = sink && (!!rules.sinkCarcassBoard || rules.sealSinkEdges);
  const mat = sink && rules.sinkCarcassBoard ? rules.sinkCarcassBoard.material : undefined;
  const E = (e: Edges): Edges => (sink && rules.sealSinkEdges ? { L1: true, L2: true, W1: true, W2: true } : e);
  const sideL = board(code, run, "Side left", "carcass", H, sideD, t, rules, E({ W1: false, L1: true }), { x0: x, x1: x + t, y0, y1: y0 + H, z0, z1: D }, mat, `${code}-SL`);
  const sideR = board(code, run, "Side right", "carcass", H, sideD, t, rules, E({ L1: true }), { x0: x + W - t, x1: x + W, y0, y1: y0 + H, z0, z1: D }, mat, `${code}-SR`);
  sideL.notes = sideR.notes = [groove, "32 mm system holes for hinges/runners per hardware."].filter(Boolean).join(" ");
  parts.push(sideL, sideR);
  const bottom = board(code, run, "Bottom", "carcass", W - 2 * t, sideD, t, rules, E({ L1: true }), { x0: x + t, x1: x + W - t, y0, y1: y0 + t, z0, z1: D }, mat, `${code}-BT`);
  bottom.notes = groove;
  parts.push(bottom);
  if (base) {
    const rw = rules.baseTopRails.width;
    parts.push(board(code, run, "Top rail front", "carcass", W - 2 * t, rw, t, rules, E({ L1: true }), { x0: x + t, x1: x + W - t, y0: y0 + H - t, y1: y0 + H, z0: D - rw, z1: D }, mat, `${code}-RF`));
    if (!sink) parts.push(board(code, run, "Top rail back", "carcass", W - 2 * t, rw, t, rules, E({}), { x0: x + t, x1: x + W - t, y0: y0 + H - t, y1: y0 + H, z0, z1: z0 + rw }, mat, `${code}-RB`));
  } else {
    const top = board(code, run, "Top", "carcass", W - 2 * t, sideD, t, rules, E({ L1: true }), { x0: x + t, x1: x + W - t, y0: y0 + H - t, y1: y0 + H, z0, z1: D }, mat, `${code}-TP`);
    top.notes = groove;
    parts.push(top);
  }
  // back panel
  const g = rules.backGroove.depth;
  const bw = grooved ? W - 2 * t + 2 * g - 2 : W;
  const bh = grooved ? (base ? H - t + g - 2 : H - 2 * t + 2 * g - 2) : H;
  const bz = grooved ? rules.backGroove.setback : 0;
  const back = board(code, run, "Back", "back", bh, bw, bt, rules, {}, { x0: x + (W - bw) / 2, x1: x + (W + bw) / 2, y0: y0 + (grooved ? t - g + 1 : 0), y1: y0 + (grooved ? t - g + 1 : 0) + bh, z0: bz, z1: bz + bt }, rules.backBoard.material, `${code}-BK`);
  back.notes = grooved ? "Slides into the grooves." : "Nailed/screwed to the rear edges.";
  parts.push(back);
  if (wet && rules.sealSinkEdges) for (const p of parts) if (p.role === "carcass") p.notes = [p.notes, "Wet area: all edges banded and sealed."].filter(Boolean).join(" ");
  return parts;
}

/** How the fronts are made, from the style and the rules (client round 2, K2). */
interface FrontSpec {
  material: string;
  wood: boolean;
  /** sprayed MDF: no edge banding */
  paint: boolean;
  /** shaker / arched: CNC-routed */
  routed: "shaker" | "raised-arch" | null;
  edges: Edges;
}

function frontSpec(style: KitchenStyle, rules: ProductionRules): FrontSpec {
  const paint = style.front.startsWith("#");
  const wood = style.front.startsWith("wood");
  const routed = style.frontStyle === "shaker" || style.frontStyle === "raised-arch" ? style.frontStyle : null;
  const ft = rules.frontBoard.thickness;
  const material = paint
    ? `${rules.paintedFront.material} ${ft} mm, ${rules.paintedFront.finish.split(";")[0]}, ${colourName(style)}`
    : wood
      ? `${rules.frontBoard.material} — ${colourName(style)}, real-wood veneer edging`
      : `${rules.frontBoard.material} — ${colourName(style)}`;
  const all = { L1: true, L2: true, W1: true, W2: true };
  return { material, wood, paint, routed, edges: paint ? {} : all };
}

function front(cabinet: string, run: string, name: string, f: FrontRect, D: number, fs: FrontSpec, rules: ProductionRules, notes = ""): Part {
  const ft = rules.frontBoard.thickness;
  const grainAlongHeight = fs.wood && f.kind !== "drawer";
  const a = grainAlongHeight || !fs.wood ? f.h : f.w;
  const b = grainAlongHeight || !fs.wood ? f.w : f.h;
  const p = board(cabinet, run, name, "front", a, b, ft, rules, fs.edges,
    { x0: f.x, x1: f.x + f.w, y0: f.y, y1: f.y + f.h, z0: D, z1: D + ft }, fs.material, undefined, fs.wood ? "length" : "none");
  const fr = rules.shakerFrame;
  let profile = "";
  if (fs.routed && f.kind !== "false" && f.kind !== "panel") {
    const fits = f.h >= rules.shakerMinHeight && f.w >= 2 * fr + 100;
    profile = !fits
      ? `Too low for a ${fs.routed === "shaker" ? "shaker" : "arched"} frame: flat, edges profiled to match the other fronts.`
      : fs.routed === "shaker"
        ? `Shaker: CNC-routed from one board, ${fr} mm frame, centre panel recessed ${rules.shakerRecess} mm (or a 5-piece framed door with ${fr} mm stiles and rails).`
        : `Raised arch: CNC-routed arched centre panel, ${fr} mm frame (or a 5-piece framed door).`;
  }
  p.notes = [
    fs.wood ? (f.kind === "drawer" ? "Grain across (horizontal)." : "Grain vertical.") : "",
    profile,
    fs.paint ? "Painted all faces and edges; no edge banding." : "",
    notes,
  ].filter(Boolean).join(" ");
  return p;
}

function addFronts(code: string, run: string, fronts: FrontRect[], D: number, fs: FrontSpec, rules: ProductionRules, parts: Part[]) {
  let d = 0, k = 0;
  // drawers numbered bottom to top, doors left to right
  for (const f of fronts) {
    if (f.kind === "drawer") { d++; const p = front(code, run, `Drawer front ${d}`, f, D, fs, rules); p.id = `${code}-DF${d}`; parts.push(p); }
    else if (f.kind === "door") { k++; const p = front(code, run, `Door ${k}`, f, D, fs, rules, ""); p.id = `${code}-DR${k}`; parts.push(p); }
    else if (f.kind === "false") { const p = front(code, run, "False front (sink)", f, D, fs, rules, "Fixed, no hinges."); p.id = `${code}-FF`; parts.push(p); }
    else if (f.kind === "panel") { const p = front(code, run, "Blind panel (fixed)", f, D, fs, rules, "Blind corner: fixed to the carcass, no hinges or handle."); p.id = `${code}-BP`; parts.push(p); }
  }
}

/** Hinges and their plates, handles and their screws, bumpers, shelf pins, legs or hangers (K4). */
function hardwareFor(
  code: string, fronts: FrontRect[], handlesOn: number, shelves: number, W: number,
  mount: "floor" | "wall", style: KitchenStyle, rules: ProductionRules,
  addHw: (item: string, finish: string, qty: number, cab: string) => void, handles: boolean,
) {
  const doorFronts = fronts.filter(f2 => f2.kind === "door");
  const hinges = doorFronts.reduce((a, f) => a + hingesFor(rules, f.h), 0);
  addHw(rules.hingeName, "", hinges, code);
  addHw(rules.hingePlateName, "", hinges, code);
  addHw(rules.bumperName, "", 2 * fronts.filter(f2 => f2.kind === "door" || f2.kind === "drawer").length, code);
  if (handles) {
    addHw(`Handle (${style.handleStyle})`, hardwareName(style), handlesOn, code);
    addHw(rules.handleScrewName, "", handlesOn * (style.handleStyle === "bar" ? 2 : 1), code);
  }
  if (shelves) addHw("Shelf support pin", "", shelves * rules.shelfPinsPerShelf, code);
  if (mount === "floor") addHw(rules.legName, "", W > rules.legs.wideFrom ? rules.legs.wide : rules.legs.normal, code);
  else addHw(rules.wallHangerName, "", 1, code);
}

/** Cam connectors (and as many dowels) holding a carcass together: full-depth panels at both ends, rails at both ends with one each. */
function connectorsFor(parts: Part[], rules: ProductionRules): number {
  let n = 0;
  for (const p of parts) {
    if (p.role !== "carcass" || p.name.startsWith("Side")) continue;
    n += /rail/i.test(p.name) ? 2 : 2 * rules.connectorsPerEnd;
  }
  return n;
}

interface DrawerBoxCtx {
  rules: ProductionRules;
  opts: { drawerBox: "metal" | "wood"; drawerBrand: string };
  addHw: (item: string, finish: string, qty: number, cab: string) => void;
}

/** The drawer boxes behind the drawer fronts (client round 2, K3). */
function drawerBoxParts(code: string, run: string, fronts: FrontRect[], x: number, W: number, D: number, backSpace: number, c: DrawerBoxCtx): Part[] {
  const { rules, opts } = c;
  const drawers = fronts.filter(f => f.kind === "drawer");
  if (!drawers.length) return [];
  const t = rules.carcassBoard.thickness;
  const LW = W - 2 * t;                          // inside width
  const runner = runnerFor(rules, D - backSpace);
  const b = rules.drawerBox.board, bb = rules.drawerBox.bottomBoard;
  const out: Part[] = [];
  drawers.forEach((f, k) => {
    const n = k + 1;
    const box = drawerBoxFor(rules, f.h);
    const y = f.y + 15;
    const z1 = D - 2, z0 = z1 - runner;
    if (opts.drawerBox === "metal") {
      const bottom = board(code, run, `Drawer ${n} bottom`, "drawer", LW - rules.drawerBox.bottomDeduct, runner - rules.drawerBox.depthDeduct, bb.thickness, rules, {},
        { x0: x + t + rules.drawerBox.bottomDeduct / 2, x1: x + W - t - rules.drawerBox.bottomDeduct / 2, y0: y, y1: y + bb.thickness, z0, z1: z1 - rules.drawerBox.depthDeduct }, bb.material, `${code}-DB${n}`);
      bottom.notes = `For the metal box system (${box.name}); size from its cutting chart: width = inside width − ${rules.drawerBox.bottomDeduct}, depth = runner − ${rules.drawerBox.depthDeduct}. Check against your system.`;
      const back = board(code, run, `Drawer ${n} back`, "drawer", LW - rules.drawerBox.backDeduct, box.back, b.thickness, rules, { W1: true },
        { x0: x + t + rules.drawerBox.backDeduct / 2, x1: x + W - t - rules.drawerBox.backDeduct / 2, y0: y + bb.thickness, y1: y + bb.thickness + box.back, z0, z1: z0 + b.thickness }, b.material, `${code}-DK${n}`);
      back.notes = `Box back, ${box.name} height; width = inside width − ${rules.drawerBox.backDeduct}. Top edge banded.`;
      out.push(bottom, back);
    } else {
      const sc = rules.drawerBox.woodSideClearance;
      const OW = LW - 2 * sc;                    // box outside width
      const h = Math.max(80, Math.min(250, Math.floor((f.h - 50) / 10) * 10));
      const groove = 6;
      for (const side of ["left", "right"] as const) {
        const sx = side === "left" ? x + t + sc : x + W - t - sc - b.thickness;
        const p = board(code, run, `Drawer ${n} side ${side}`, "drawer", runner, h, b.thickness, rules, { L1: true },
          { x0: sx, x1: sx + b.thickness, y0: y, y1: y + h, z0, z1 }, b.material, `${code}-DS${n}${side === "left" ? "L" : "R"}`);
        p.notes = `Groove ${bb.thickness + 0.5} × ${groove} mm, 10 mm up, for the bottom. Top edge banded.`;
        out.push(p);
      }
      for (const [nm, id, z] of [["front (inner)", "DI", z1 - b.thickness], ["back", "DK", z0]] as const) {
        const p = board(code, run, `Drawer ${n} ${nm}`, "drawer", OW - 2 * b.thickness, h, b.thickness, rules, { L1: true },
          { x0: x + t + sc + b.thickness, x1: x + W - t - sc - b.thickness, y0: y, y1: y + h, z0: z, z1: z + b.thickness }, b.material, `${code}-${id}${n}`);
        p.notes = "Between the sides. Top edge banded.";
        out.push(p);
      }
      const bottom = board(code, run, `Drawer ${n} bottom`, "drawer", OW - 2 * b.thickness + 2 * groove - 1, runner - 2 * b.thickness + 2 * groove - 1, rules.backBoard.thickness, rules, {},
        { x0: x + t + sc, x1: x + W - t - sc, y0: y + 10, y1: y + 10 + rules.backBoard.thickness, z0, z1 }, rules.backBoard.material, `${code}-DB${n}`);
      bottom.notes = "Slides into the grooves in the sides, front and back.";
      out.push(bottom);
    }
  });
  return out;
}

function drawerHardware(code: string, fronts: FrontRect[], insideDepth: number, c: DrawerBoxCtx) {
  const { rules, opts, addHw } = c;
  const runner = runnerFor(rules, insideDepth);
  const drawers = fronts.filter(f => f.kind === "drawer");
  if (!drawers.length) return;
  if (opts.drawerBox === "metal") {
    const brand = opts.drawerBrand ? `${opts.drawerBrand} (as the client asked)` : rules.drawerBox.metalName;
    for (const f of drawers) addHw(`${brand}, ${runner} mm, ${drawerBoxFor(rules, f.h).name}`, "", 1, code);
    addHw("Drawer front fixing bracket (pair, for the box system)", "", drawers.length, code);
  } else {
    addHw(`${rules.runnerName}, ${runner} mm`, "", drawers.length, code);
    addHw("Drawer front fixing screw", "", drawers.length * 4, code);
  }
}

// ── totals for the summary sheet ────────────────────────────────────────────

export interface MaterialTotal { material: string; thickness: number; pieces: number; areaM2: number }

export function materialTotals(parts: Part[]): MaterialTotal[] {
  const m = new Map<string, MaterialTotal>();
  for (const p of parts) {
    const k = `${p.material}|${p.thickness}`;
    const row = m.get(k) ?? { material: p.material, thickness: p.thickness, pieces: 0, areaM2: 0 };
    row.pieces += p.qty;
    row.areaM2 += (p.length * p.width * p.qty) / 1e6;
    m.set(k, row);
  }
  return [...m.values()].map(r => ({ ...r, areaM2: Math.round(r.areaM2 * 100) / 100 }));
}

export function bandingTotals(parts: Part[], rules: ProductionRules): { material: string; metres: number }[] {
  let c = 0, f = 0;
  for (const p of parts) {
    const len = (e: string, l: number) => (e ? l : 0);
    const sum = len(p.edges.L1, p.length) + len(p.edges.L2, p.length) + len(p.edges.W1, p.width) + len(p.edges.W2, p.width);
    if (p.role === "front") f += sum * p.qty; else c += sum * p.qty;
  }
  // 10 % extra for trimming
  return [
    { material: rules.carcassBanding.material, metres: Math.ceil((c / 1000) * 1.1 * 10) / 10 },
    { material: rules.frontBanding.material, metres: Math.ceil((f / 1000) * 1.1 * 10) / 10 },
  ].filter(r => r.metres > 0);
}

export const runOf = (input: KitchenOrderInput, code: string): PlacedRun | undefined => input.runs.find(r => r.code === code);

// ── corners ─────────────────────────────────────────────────────────────────

type Rect2 = { x0: number; x1: number; z0: number; z1: number };

/** A run-frame rectangle (mm, x along, z out) as a world rectangle in mm (runs are axis-aligned). */
function worldRect(r: PlacedRun, x0: number, x1: number, z0: number, z1: number): Rect2 {
  const a = runToWorld(r, x0 / 1000, z0 / 1000), b = runToWorld(r, x1 / 1000, z1 / 1000);
  return { x0: Math.min(a[0], b[0]) * 1000, x1: Math.max(a[0], b[0]) * 1000, z0: Math.min(a[1], b[1]) * 1000, z1: Math.max(a[1], b[1]) * 1000 };
}
const overlap = (a: Rect2, b: Rect2) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 1;
const depthInto = (a: Rect2, b: Rect2) => Math.round(Math.min(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0)));

/**
 * Where two runs meet in a corner: a worktop that runs into the other run's
 * cabinets, and doors or drawers that would open against them. The design
 * tool keeps the cabinets themselves apart; these are the details a fitter
 * solves with a filler or a blind corner unit, so the factory is told.
 */
function cornerClashes(input: KitchenOrderInput, k: KitchenParts): string[] {
  const out: string[] = [];
  const run = (code: string) => input.runs.find(r => r.code === code)!;
  const bodies = k.cabinets.filter(c => c.type !== "wall" && c.type !== "filler").map(c => {
    const r = run(c.run);
    const front = c.fronts.length ? 20 : 0;
    return { c, rect: worldRect(r, c.x, c.x + c.width, 0, c.depth + front) };
  });
  for (const w of k.worktops) {
    const wr = worldRect(run(w.run), w.box.x0, w.box.x1, 0, w.depth);
    for (const b of bodies) {
      if (b.c.run === w.run || !overlap(wr, b.rect)) continue;
      out.push(`Worktop ${w.id} runs ${depthInto(wr, b.rect)} mm into ${b.c.code} at the corner: notch the worktop or fit a filler between the runs.`);
    }
  }
  // doors and drawers that open against the other run: resolved as blind corner
  // units in the design, or still open (then the order pack is refused, corners.ts)
  for (const b of blockedFronts(input)) {
    if (b.resolved) out.push(`${b.code} is a blind corner unit behind ${b.against}: check the blind panel (${b.blind!.panel} mm) against the actual corner on site.`);
  }
  return out;
}

/**
 * Corner fillers: where a run ends in front of another run's fronts (an
 * L-shaped kitchen), the gap between its end and those fronts gets a filler
 * panel. The design keeps CORNER_FILLER (50 mm) there for every unit placed
 * since fillers were added; gaps under 30 mm get no filler (too thin to fit)
 * and over 200 mm are not a corner.
 */
export function cornerFillers(input: KitchenOrderInput, frontThickness: number): Map<string, Partial<Record<"start" | "end", { gap: number; against: string }>>> {
  const out = new Map<string, Partial<Record<"start" | "end", { gap: number; against: string }>>>();
  const D = mm(BASE_DEPTH);
  const len = (r: PlacedRun) => mm(r.modules.reduce((a, m) => a + m.width, 0));
  const toRun = (r: PlacedRun, wx: number, wz: number) => {
    const along = r.horiz ? wx : wz, cross = r.horiz ? wz : wx;
    return { x: ((along - r.start) * r.dir) * 1000, z: ((cross - r.face) * r.side) * 1000 };
  };
  for (const b of input.runs) {
    for (const end of ["start", "end"] as const) {
      const ex = end === "start" ? 0 : len(b);
      const [wx, wz] = runToWorld(b, ex / 1000, D / 2000);
      for (const a of input.runs) {
        if (a === b || a.horiz === b.horiz) continue;
        const p = toRun(a, wx, wz);
        if (p.x < 0 || p.x > len(a)) continue;                 // not in front of that run
        // the end must face towards that run's fronts: moving inward along b goes away from them
        const [ix, iz] = runToWorld(b, (ex + (end === "start" ? 100 : -100)) / 1000, D / 2000);
        if (toRun(a, ix, iz).z <= p.z) continue;
        const gap = Math.round(p.z - (D + frontThickness));
        if (gap < 30 || gap > 200) continue;
        out.set(b.code, { ...(out.get(b.code) ?? {}), [end]: { gap, against: a.code } });
      }
    }
  }
  return out;
}
