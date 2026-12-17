/**
 * What is at each end of a run — lib/production/ends.ts
 * ============================================================================
 * Client round 2, K7/K8: a run's end stands against a wall (maybe with a
 * gap the fitter fills), against another run (a corner, with its corner
 * filler), or in the open, where the side of the last unit shows and needs a
 * finished end panel. Worked out from the plan: walls as world rectangles
 * and each run's footprint.
 */

import { BASE_DEPTH } from "@/lib/kitchen/model";
import { runToWorld, type KitchenOrderInput, type PlacedRun } from "./placement";

export type RunEnd = { kind: "wall"; gap: number } | { kind: "run"; against: string; gap: number } | { kind: "open" };

const LOOK = 200;               // mm: further than this, the end is open
const runLen = (r: PlacedRun) => Math.round(r.modules.reduce((a, m) => a + m.width, 0) * 2000) / 2;

function inside(x: number, z: number, rc: { x0: number; x1: number; z0: number; z1: number }): boolean {
  return x >= Math.min(rc.x0, rc.x1) - 1e-6 && x <= Math.max(rc.x0, rc.x1) + 1e-6 && z >= Math.min(rc.z0, rc.z1) - 1e-6 && z <= Math.max(rc.z0, rc.z1) + 1e-6;
}

/** The two ends of every run, by run code. */
export function runEnds(input: KitchenOrderInput): Map<string, { start: RunEnd; end: RunEnd }> {
  const out = new Map<string, { start: RunEnd; end: RunEnd }>();
  const D = BASE_DEPTH * 1000;
  const foot = input.runs.map(r => {
    const a = runToWorld(r, 0, 0), b = runToWorld(r, runLen(r) / 1000, (D + 20) / 1000);
    return { code: r.code, rect: { x0: a[0], z0: a[1], x1: b[0], z1: b[1] } };
  });
  for (const r of input.runs) {
    const len = runLen(r);
    const look = (dir: -1 | 1): RunEnd => {
      const from = dir < 0 ? 0 : len;
      for (let d = 1; d <= LOOK; d++) {
        // two depths, so a wall corner or a run's front edge is not missed
        for (const z of [D * 0.25, D * 0.75]) {
          const [wx, wz] = runToWorld(r, (from + dir * d) / 1000, z / 1000);
          if (input.plan.walls.some(w => inside(wx, wz, w))) return { kind: "wall", gap: d - 1 };
          const other = foot.find(f => f.code !== r.code && inside(wx, wz, f.rect));
          if (other) return { kind: "run", against: other.code, gap: d - 1 };
        }
      }
      return { kind: "open" };
    };
    out.set(r.code, { start: look(-1), end: look(1) });
  }
  return out;
}
