/**
 * Fronts blocked in a corner — lib/production/corners.ts
 * ============================================================================
 * Client round 2, K1: in an L-kitchen a unit at the end of one run can sit
 * behind a cabinet of the other run, so its doors or drawers cannot open.
 * A pack with such a conflict must not reach a factory. Each one is either
 *   resolved   the unit is marked a blind corner unit (module.blindCorner):
 *              a fixed blind panel where the other run covers it, one door
 *              on the open part (drawers become a door; drawers cannot work
 *              half-covered), or
 *   open       and the order pack refuses to be made until it is fixed.
 */

import { BASE_DEPTH, MODULES, type ModuleKind } from "@/lib/kitchen/model";
import { runToWorld, type KitchenOrderInput, type PlacedRun } from "./placement";

/** handles and hinges need this much beside the other run's fronts */
export const BLIND_CLEARANCE = 50;
/** narrower than this, a door is not worth having: move a unit instead */
export const MIN_BLIND_DOOR = 250;
const SWING = 400;       // how far doors and drawers swing / slide out, mm
const FRONT = 20;        // front thickness + gap in front of the carcass, mm
const BLINDABLE: ModuleKind[] = ["base-door", "drawer-base"];
/** fronts stop short of the carcass sides: a touch at the very edge is not a clash */
const EDGE = 25;
/** the widest base cabinet: a corner unit can be widened to this to become a blind corner */
export const WIDEST_BASE = 1000;

export interface BlockedFront {
  moduleId: string;
  /** R1-01 */
  code: string;
  run: string;
  kind: ModuleKind;
  /** the unit's width, mm */
  width: number;
  /** the unit that covers it, e.g. R2-03 */
  against: string;
  againstTall: boolean;
  /** the covered stretch of its front, mm from the unit's left side */
  from: number;
  to: number;
  /** a blind corner unit is possible: the blind side and the door left over */
  blind: { side: "left" | "right"; panel: number; door: number } | null;
  /** already marked as a blind corner unit in the design */
  resolved: boolean;
  /** no room for a door at this width, but widened to this (mm) it can be a blind corner unit */
  widenTo: number | null;
}

type Rect = { x0: number; x1: number; z0: number; z1: number };
const mm = (m: number) => Math.round(m * 1000);

function worldRect(r: PlacedRun, x0: number, x1: number, z0: number, z1: number): Rect {
  const a = runToWorld(r, x0 / 1000, z0 / 1000), b = runToWorld(r, x1 / 1000, z1 / 1000);
  return { x0: Math.min(a[0], b[0]) * 1000, x1: Math.max(a[0], b[0]) * 1000, z0: Math.min(a[1], b[1]) * 1000, z1: Math.max(a[1], b[1]) * 1000 };
}
const hits = (a: Rect, b: Rect) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 1;

const code = (run: PlacedRun, i: number) => `${run.code}-${String(i + 1).padStart(2, "0")}`;

/** Every unit whose fronts cannot open because another run's unit stands in front of them. */
export function blockedFronts(input: KitchenOrderInput): BlockedFront[] {
  const D = mm(BASE_DEPTH);
  // floor-standing bodies of every run (with their fronts)
  const bodies: { run: PlacedRun; code: string; tall: boolean; rect: Rect }[] = [];
  for (const r of input.runs) {
    let x = 0;
    r.modules.forEach((m, i) => {
      const w = mm(m.width);
      bodies.push({ run: r, code: code(r, i), tall: MODULES[m.kind].tall, rect: worldRect(r, x, x + w, 0, D + FRONT) });
      x += w;
    });
  }
  const out: BlockedFront[] = [];
  for (const r of input.runs) {
    let x = 0;
    r.modules.forEach((m, i) => {
      const w = mm(m.width);
      let from = Infinity, to = -Infinity, against = "", againstTall = false;
      // walk along the front in 10 mm strips: which stretch swings into another run's unit
      for (let p = EDGE; p < w - EDGE; p += 10) {
        const strip = worldRect(r, x + p, x + Math.min(w - EDGE, p + 10), D + FRONT, D + FRONT + SWING);
        const b = bodies.find(o => o.run !== r && hits(strip, o.rect));
        if (b) { from = Math.min(from, p); to = Math.max(to, Math.min(w, p + 10)); if (!against || b.tall) { against = b.code; againstTall = b.tall; } }
      }
      if (against) {
        // the covered stretch is at the end nearest the corner (to the carcass edge)
        const side: "left" | "right" = from <= w - to ? "left" : "right";
        if (side === "left") from = 0; else to = w;
        const panel = side === "left" ? to + BLIND_CLEARANCE : w - from + BLIND_CLEARANCE;
        const door = w - panel;
        const blindable = BLINDABLE.includes(m.kind);
        const blind = blindable && door >= MIN_BLIND_DOOR ? { side, panel, door } : null;
        const covered = to - from;
        out.push({
          moduleId: m.id, code: code(r, i), run: r.code, kind: m.kind, width: w, against, againstTall,
          from, to, blind, resolved: Boolean((m as { blindCorner?: boolean }).blindCorner && blind),
          widenTo: !blind && blindable && covered + BLIND_CLEARANCE + MIN_BLIND_DOOR <= WIDEST_BASE ? WIDEST_BASE : null,
        });
      }
      x += w;
    });
  }
  return out;
}

/** What to tell the designer about one conflict. */
export function blockedMessage(b: BlockedFront): string {
  const what = b.kind === "drawer-base" ? "its drawers" : "its doors";
  if (b.blind) {
    return `${b.code} sits in the corner behind ${b.against}, so ${what} can't open. Make ${b.code} a blind corner unit (fixed ${b.blind.panel} mm panel, ${b.blind.door} mm door), or move ${b.against} away from the corner.`;
  }
  if (b.widenTo) {
    return `${b.code} sits in the corner behind ${b.against}, so ${what} can't open. Widen it to a ${b.widenTo} mm blind corner unit, or move ${b.against} away from the corner.`;
  }
  return `${b.code} sits in the corner behind ${b.against}, so ${what} can't open. Move ${b.againstTall ? b.against : `${b.code} or ${b.against}`} away from the corner.`;
}

/** The conflicts that stop an order pack being made. */
export function packBlockers(input: KitchenOrderInput): BlockedFront[] {
  return blockedFronts(input).filter(b => !b.resolved);
}

/** Thrown by buildOrderPack while a corner conflict is open; the planner shows `blockers` with their fixes. */
export class PackBlockedError extends Error {
  blockers: BlockedFront[];
  /** other planner rules broken (hob clearances, K8), each with its fix */
  problems: string[];
  constructor(blockers: BlockedFront[], problems: string[] = []) {
    super(`The order pack can't be made yet: ${[...blockers.map(blockedMessage), ...problems].join(" ")}`);
    this.name = "PackBlockedError";
    this.blockers = blockers;
    this.problems = problems;
  }
}
