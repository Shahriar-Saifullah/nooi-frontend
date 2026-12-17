/**
 * Room, openings and services — lib/production/site.ts
 * ============================================================================
 * Client round 2, K5: the plan needs the room's sizes, each door and window
 * with its width, sill and head, and where water, drain, gas, power and the
 * hood's duct are needed. Services are worked out from the units: the
 * positions are Nooi's proposal for the site measure, not a survey.
 *
 * All sizes mm. Plan coordinates as in drawing.ts (X = scene x, Y = −scene z).
 */

import { BASE_DEPTH, CARCASS, MODULES, PLINTH, UPPER_BOTTOM } from "@/lib/kitchen/model";
import { runToWorld, type KitchenOrderInput, type PlacedRun } from "./placement";
import type { KitchenParts } from "./parts";

export interface RoomSize { x0: number; x1: number; z0: number; z1: number; width: number; depth: number }

/** The inside of the room: between the inner faces of the walls around the kitchen (mm). */
export function roomSize(input: KitchenOrderInput): RoomSize | null {
  const ws = input.plan.walls;
  if (!ws.length) return null;
  const cx = ws.reduce((a, w) => a + (w.x0 + w.x1) / 2, 0) / ws.length;
  const cz = ws.reduce((a, w) => a + (w.z0 + w.z1) / 2, 0) / ws.length;
  let x0 = -Infinity, x1 = Infinity, z0 = -Infinity, z1 = Infinity;
  for (const w of ws) {
    const horiz = Math.abs(w.x1 - w.x0) >= Math.abs(w.z1 - w.z0);
    if (horiz) {
      if (Math.max(w.z0, w.z1) <= cz) z0 = Math.max(z0, Math.max(w.z0, w.z1));
      else if (Math.min(w.z0, w.z1) >= cz) z1 = Math.min(z1, Math.min(w.z0, w.z1));
    } else {
      if (Math.max(w.x0, w.x1) <= cx) x0 = Math.max(x0, Math.max(w.x0, w.x1));
      else if (Math.min(w.x0, w.x1) >= cx) x1 = Math.min(x1, Math.min(w.x0, w.x1));
    }
  }
  if (![x0, x1, z0, z1].every(Number.isFinite)) return null;
  const r = (v: number) => Math.round(v * 1000);
  return { x0: r(x0), x1: r(x1), z0: r(z0), z1: r(z1), width: r(x1) - r(x0), depth: r(z1) - r(z0) };
}

export interface OpeningRow {
  id: string; type: "door" | "window"; wall: string;
  /** from the inside corner (left end of a top / bottom wall in the plan, top end of a side wall) to the opening's near edge */
  from: number; width: number; sill: number; head: number;
  /** plan rectangle, mm */
  plan: { x0: number; x1: number; y0: number; y1: number };
}

export function openingRows(input: KitchenOrderInput): OpeningRow[] {
  const room = roomSize(input);
  let w = 0, d = 0;
  return input.plan.openings.map(o => {
    const horiz = Math.abs(o.x1 - o.x0) >= Math.abs(o.z1 - o.z0);
    const id = o.type === "window" ? `W${++w}` : `D${++d}`;
    const mid = horiz ? (o.z0 + o.z1) / 2 * 1000 : (o.x0 + o.x1) / 2 * 1000;
    const wall = !room ? "" : horiz ? (mid < (room.z0 + room.z1) / 2 ? "top wall" : "bottom wall") : (mid < (room.x0 + room.x1) / 2 ? "left wall" : "right wall");
    const a = Math.round(Math.min(horiz ? o.x0 : o.z0, horiz ? o.x1 : o.z1) * 1000);
    const from = room ? a - (horiz ? room.x0 : room.z0) : 0;
    return {
      id, type: o.type, wall, from, width: Math.round(Math.abs(horiz ? o.x1 - o.x0 : o.z1 - o.z0) * 1000),
      sill: o.sill ?? 0, head: o.head ?? 2100,
      plan: { x0: o.x0 * 1000, x1: o.x1 * 1000, y0: -o.z1 * 1000, y1: -o.z0 * 1000 },
    };
  });
}

export type ServiceKind = "water" | "drain" | "gas" | "power" | "duct";
export interface Service {
  id: string; kind: ServiceKind; label: string;
  run: string; cabinet: string;
  /** along the run from its left end, and height above the floor */
  x: number; height: number;
  notes: string;
  /** on the plan, at the wall face */
  at: [number, number];
}

export const SERVICE_TAG: Record<ServiceKind, string> = { water: "W", drain: "Dr", gas: "G", power: "E", duct: "Du" };

/** Water, drain, gas, power and extract the units need (Nooi's proposal; confirm at the site measure). */
export function services(input: KitchenOrderInput, k: KitchenParts): Service[] {
  const out: Service[] = [];
  let n = 0;
  const plan = (r: PlacedRun, x: number): [number, number] => {
    const [wx, wz] = runToWorld(r, x / 1000, 0.05);
    return [Math.round(wx * 1000), Math.round(-wz * 1000)];
  };
  for (const r of input.runs) {
    const xs: number[] = [];
    let acc = 0;
    for (const m of r.modules) { xs.push(acc); acc += Math.round(m.width * 1000); }
    const code = (i: number) => `${r.code}-${String(i + 1).padStart(2, "0")}`;
    const add = (kind: ServiceKind, label: string, i: number, x: number, height: number, notes = "") =>
      out.push({ id: `S${++n}`, kind, label, run: r.code, cabinet: code(i), x: Math.round(x), height, notes, at: plan(r, x) });
    r.modules.forEach((m, i) => {
      const w = Math.round(m.width * 1000), cx = xs[i] + w / 2;
      switch (m.kind) {
        case "sink-base":
          add("water", "Cold and hot water, with isolation valves", i, cx - 120, 550);
          add("drain", "Drain, 50 mm", i, cx + 120, 450, "Waste for the sink; the dishwasher drains into the sink trap.");
          break;
        case "dishwasher": {
          const sink = [i - 1, i + 1].find(j => r.modules[j]?.kind === "sink-base");
          const host = sink ?? [i - 1, i + 1].find(j => r.modules[j] && r.modules[j].kind !== "fridge-single") ?? i;
          add("power", "Socket for the dishwasher (13/16 A)", host, xs[host] + (host < i ? Math.round(r.modules[host].width * 1000) - 120 : 120), 300,
            `In ${code(host)}, beside the dishwasher, so it can be reached.${sink === undefined ? " Water and drain from the nearest sink." : " Water and drain from the sink."}`);
          break;
        }
        case "cooktop-gas":
          add("gas", "Gas point with isolation valve", i, cx, 300, "Valve reachable in the cabinet below the hob; flexible hose to the hob, gas-safe fitter.");
          break;
        case "cooktop-induction":
          add("power", "Cooker circuit 32 A, connection unit", i, cx, 300, "Isolating switch above the worktop beside the hob.");
          break;
        case "oven-tower":
          add("power", "Oven circuit 16 A and a socket for the microwave", i, cx, 300, "Behind the tower; switched spurs outside the tower.");
          break;
        case "fridge-single":
          add("power", "Socket for the fridge", i, cx, 300);
          break;
      }
      if (m.upper === "hood" && r.showUpper[i] && !MODULES[m.kind].tall) {
        add("power", "Socket for the hood", i, cx + 150, Math.round((UPPER_BOTTOM + 0.7) * 1000), "Hidden by the chimney.");
        add("duct", "Extract duct 150 mm", i, cx, Math.round((UPPER_BOTTOM + 0.9) * 1000), "Route to outside to be confirmed on site; recirculation kit if there is none.");
      }
    });
    // a double socket over each stretch of worktop, over a plain cabinet
    for (const w of k.worktops.filter(x => x.run === r.code)) {
      const i = r.modules.findIndex((m, j) => (m.kind === "drawer-base" || m.kind === "base-door") && xs[j] >= w.box.x0 - 1 && xs[j] + m.width * 1000 <= w.box.x1 + 1);
      if (i >= 0) add("power", "Double socket above the worktop", i, xs[i] + Math.round(r.modules[i].width * 750), Math.round((PLINTH + CARCASS) * 1000) + 200);
    }
  }
  return out;
}

/** What the site has to agree with the design (shown under "Please check"). */
export function siteChecks(input: KitchenOrderInput): string[] {
  const out: string[] = [];
  const counter = Math.round((PLINTH + CARCASS) * 1000) + 20;
  const rows = openingRows(input);
  input.plan.openings.forEach((o, idx) => {
    if (o.type !== "window") return;
    const row = rows[idx];
    // a run with a worktop in front of this window
    for (const r of input.runs) {
      let acc = 0;
      for (const m of r.modules) {
        const a = runToWorld(r, acc / 1000, BASE_DEPTH / 2), b = runToWorld(r, (acc + m.width * 1000) / 1000, BASE_DEPTH / 2);
        acc += m.width * 1000;
        if (MODULES[m.kind].tall) continue;
        const horiz = Math.abs(o.x1 - o.x0) >= Math.abs(o.z1 - o.z0);
        const lo = horiz ? Math.min(a[0], b[0]) : Math.min(a[1], b[1]), hi = horiz ? Math.max(a[0], b[0]) : Math.max(a[1], b[1]);
        const olo = horiz ? o.x0 : o.z0, ohi = horiz ? o.x1 : o.z1;
        const sameWall = horiz ? r.horiz : !r.horiz;
        if (sameWall && lo < ohi && olo < hi && (row.sill ?? 0) < counter + 30) {
          out.push(`Window ${row.id}: sill at ${row.sill} mm (as drawn) is below or at the worktop (${counter} mm). Measure it on site; a sill under the worktop needs a raised window or an upstand.`);
          return;
        }
      }
    }
  });
  return out;
}
