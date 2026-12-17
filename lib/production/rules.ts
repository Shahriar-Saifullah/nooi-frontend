/**
 * Factory construction rules — lib/production/rules.ts
 * ============================================================================
 * THE ONE SETTINGS FILE for how a Nooi kitchen is turned into parts. The
 * design (what the client approved in 3D) fixes each cabinet's outside size:
 * width, height, depth. These rules decide how that box is built: board
 * thicknesses, how the back is fitted, gaps between doors, edge banding,
 * hinges per door, and so on.
 *
 * These are common defaults for flat-pack / 32 mm-system kitchens in the
 * Gulf. When a factory sends its own rules, copy DEFAULT_RULES, change what
 * differs, and give it the factory's id — the same kitchen then produces a
 * pack matched to that factory. Nothing else in lib/production needs editing.
 *
 * All sizes in millimetres.
 */

export type BackFitting =
  /** back panel sits in a groove in the sides, top and bottom */
  | "grooved"
  /** back panel nailed / screwed onto the rear edges of the carcass */
  | "nailed";

export interface ProductionRules {
  id: string;
  name: string;

  // ── boards ────────────────────────────────────────────────────────────────
  /** carcass board (sides, bottom, top, shelves) */
  carcassBoard: { material: string; thickness: number };
  /** back panel */
  backBoard: { material: string; thickness: number };
  /** door and drawer fronts; the colour/finish comes from the design */
  frontBoard: { material: string; thickness: number };
  /** plinth (kick board) */
  plinthBoard: { material: string; thickness: number };

  // ── carcass construction ─────────────────────────────────────────────────
  backFitting: BackFitting;
  /** grooved backs: how deep the groove is, and how far it sits in from the rear edge */
  backGroove: { depth: number; setback: number };
  /** base cabinets have no full top — two rails across instead */
  baseTopRails: { width: number };
  /** shelves: set back from the front edge, and clearance either side */
  shelf: { frontSetback: number; sideClearance: number };

  // ── fronts ───────────────────────────────────────────────────────────────
  /** gap between neighbouring fronts (doors, drawers, next cabinet) */
  frontGap: number;
  /** sink cabinets: a fixed false front at the top (0 = full-height doors) */
  sinkFalseFront: number;

  // ── edge banding ─────────────────────────────────────────────────────────
  /** carcass edges that show (front edges of sides, bottom, shelves) */
  carcassBanding: { material: string; thickness: number };
  /** every edge of every front */
  frontBanding: { material: string; thickness: number };
  /** cut size = finished size minus the banding on that edge (true for 1 mm+ ABS) */
  deductBanding: boolean;

  // ── plinth & worktop ─────────────────────────────────────────────────────
  /** plinth set back from the front of the cabinets */
  plinthSetback: number;
  /** worktop sticks out past the door faces by this much */
  worktopFrontOverhang: number;
  /** worktop thickness by material id; anything not listed uses `default` */
  worktopThickness: Record<string, number>;
  /** longest single worktop piece by material id (slab size); longer runs get a joint */
  worktopMaxLength: Record<string, number>;

  // ── hardware ─────────────────────────────────────────────────────────────
  /** hinges per door by door height: up to `upTo` mm → `count` hinges */
  hinges: { upTo: number; count: number }[];
  hingeName: string;
  /** drawer runner length: the longest of these that fits the cabinet's inside depth */
  runnerLengths: number[];
  runnerName: string;
  legName: string;
  /** legs per floor-standing cabinet: 4, or 6 when wider than `wideFrom` */
  legs: { normal: number; wide: number; wideFrom: number };
  wallHangerName: string;
  shelfPinsPerShelf: number;

  // ── fronts by style (client round 2, K2) ─────────────────────────────────
  /**
   * Painted fronts are sprayed MDF: no edge banding, edges painted with the
   * face. Shaker and arched fronts are CNC-routed from one MDF board (or
   * made as a framed door, if the factory prefers): `shakerFrame` is the
   * frame width, `shakerRecess` how deep the centre panel sits. Fronts lower
   * than `shakerMinHeight` are too low for a frame and are made flat.
   */
  paintedFront: { material: string; finish: string };
  shakerFrame: number;
  shakerRecess: number;
  shakerMinHeight: number;

  // ── drawer boxes (K3) ────────────────────────────────────────────────────
  /**
   * metal: a metal-side box system (sides and runners bought in; the factory
   * cuts the bottom and back to the system's chart). wood: a box made from
   * board on side-mounted runners.
   */
  drawerBox: {
    system: "metal" | "wood";
    metalName: string;
    /** metal system cutting chart: bottom width = inside width − bottomDeduct, back width = inside width − backDeduct, bottom depth = runner − depthDeduct */
    bottomDeduct: number; backDeduct: number; depthDeduct: number;
    /** box heights by front height: up to `upTo` mm → side height, back height */
    heights: { upTo: number; name: string; side: number; back: number }[];
    /** boards: metal-system bottom/back, wooden box sides and bottom */
    board: { material: string; thickness: number };
    bottomBoard: { material: string; thickness: number };
    /** wooden boxes on side-mounted runners: clearance each side */
    woodSideClearance: number;
  };

  // ── fixings (K4) ─────────────────────────────────────────────────────────
  /** cam + dowel per end of a full-depth panel (bottom, top, fixed shelf); rails take half */
  connectorsPerEnd: number;
  connectorName: string;
  dowelName: string;
  hingePlateName: string;
  bumperName: string;
  handleScrewName: string;
  joiningBoltName: string;
  tallWallFixingName: string;
  hangingRailName: string;
  /** hanging rail lengths sold, mm */
  hangingRailLength: number;

  // ── wet areas (K10) ──────────────────────────────────────────────────────
  /** the sink cabinet's carcass, when it differs from carcassBoard (moisture resistant) */
  sinkCarcassBoard: { material: string; thickness: number } | null;
  /** band every edge of the sink cabinet's boards, rear and bottom edges included */
  sealSinkEdges: boolean;
  /** extra notes for wet areas, shown on the rules page */
  wetAreaNote: string;
}

export const DEFAULT_RULES: ProductionRules = {
  id: "nooi-default",
  name: "Nooi standard (until the factory's own rules are set)",

  carcassBoard: { material: "Melamine MFC, white", thickness: 18 },
  backBoard: { material: "HDF, white", thickness: 8 },
  frontBoard: { material: "MDF, finished as designed", thickness: 18 },
  plinthBoard: { material: "Melamine MFC, to match fronts", thickness: 16 },

  backFitting: "grooved",
  backGroove: { depth: 8, setback: 18 },
  baseTopRails: { width: 100 },
  shelf: { frontSetback: 20, sideClearance: 1 },

  frontGap: 3,
  sinkFalseFront: 220,

  carcassBanding: { material: "PVC 0.8 mm, white", thickness: 0.8 },
  frontBanding: { material: "ABS 1 mm, to match fronts", thickness: 1 },
  deductBanding: true,

  plinthSetback: 75,
  worktopFrontOverhang: 20,
  worktopThickness: { default: 20, "wood-oak": 38 },
  worktopMaxLength: { default: 3000, "wood-oak": 4000 },

  hinges: [{ upTo: 900, count: 2 }, { upTo: 1600, count: 3 }, { upTo: 2200, count: 4 }, { upTo: 99999, count: 5 }],
  hingeName: "Concealed hinge 110°, soft close, full overlay",
  runnerLengths: [300, 350, 400, 450, 500, 550],
  runnerName: "Full-extension runner pair, soft close",
  legName: "Adjustable cabinet leg 100 mm",
  legs: { normal: 4, wide: 6, wideFrom: 900 },
  wallHangerName: "Concealed wall cabinet hanger, pair",
  shelfPinsPerShelf: 4,

  paintedFront: { material: "MDF, moisture resistant", finish: "spray-painted (2K PU lacquer), satin; edges painted with the face, no edge banding" },
  shakerFrame: 70,
  shakerRecess: 6,
  shakerMinHeight: 180,

  drawerBox: {
    system: "metal",
    metalName: "Metal-side drawer box with soft-close runners (Blum TANDEMBOX antaro, Hettich AvanTech YOU or equal)",
    bottomDeduct: 75, backDeduct: 87, depthDeduct: 24,
    heights: [
      { upTo: 180, name: "low", side: 83, back: 68 },
      { upTo: 280, name: "medium", side: 115, back: 100 },
      { upTo: 99999, name: "high (with gallery rails)", side: 115, back: 167 },
    ],
    board: { material: "Melamine MFC, white", thickness: 16 },
    bottomBoard: { material: "Melamine MFC, white", thickness: 16 },
    woodSideClearance: 13,
  },

  connectorsPerEnd: 2,
  connectorName: "Cam lock connector (minifix 15 mm + bolt)",
  dowelName: "Wooden dowel 8 × 30 mm",
  hingePlateName: "Hinge mounting plate, 0 mm, screw-on",
  bumperName: "Door / drawer bumper (soft pad)",
  handleScrewName: "Handle screw M4, length to suit",
  joiningBoltName: "Cabinet joining bolt",
  tallWallFixingName: "Tall unit wall fixing (anti-tip bracket)",
  hangingRailName: "Wall hanging rail, steel, 2000 mm",
  hangingRailLength: 2000,

  sinkCarcassBoard: null,
  sealSinkEdges: false,
  wetAreaNote: "",
};

/**
 * The Gulf rule set (client round 2, K10): the Nooi standard, made for a hot,
 * humid climate. The sink cabinet is made from moisture-resistant board with
 * every edge banded and sealed; fronts are moisture-resistant MDF; the
 * plinth is PVC so a wet floor does not swell it.
 */
export const GULF_RULES: ProductionRules = {
  ...DEFAULT_RULES,
  id: "nooi-gulf",
  name: "Nooi Gulf (hot, humid climate)",
  plinthBoard: { material: "PVC plinth (moisture proof), to match fronts", thickness: 16 },
  frontBoard: { material: "MDF, moisture resistant, finished as designed", thickness: 18 },
  sinkCarcassBoard: { material: "Moisture-resistant MFC (green core, P3), white", thickness: 18 },
  sealSinkEdges: true,
  wetAreaNote: "Sink cabinet: moisture-resistant board, all edges banded (rear and bottom edges too), cut-outs for pipes sealed with silicone, aluminium sink-base mat. Silicone the worktop's sink and hob cut-outs.",
};

export const RULE_SETS: ProductionRules[] = [GULF_RULES, DEFAULT_RULES];
export const rulesById = (id: string | undefined): ProductionRules => RULE_SETS.find(r => r.id === id) ?? GULF_RULES;

/** Hinges for a door of this height. */
export function hingesFor(rules: ProductionRules, height: number): number {
  return (rules.hinges.find(h => height <= h.upTo) ?? rules.hinges[rules.hinges.length - 1]).count;
}

/** Drawer box size for a front of this height. */
export function drawerBoxFor(rules: ProductionRules, frontHeight: number) {
  return rules.drawerBox.heights.find(h => frontHeight <= h.upTo) ?? rules.drawerBox.heights[rules.drawerBox.heights.length - 1];
}

/** Longest runner that fits this inside depth (0 when none does). */
export function runnerFor(rules: ProductionRules, insideDepth: number): number {
  return [...rules.runnerLengths].sort((a, b) => b - a).find(l => l <= insideDepth - 10) ?? 0;
}

export const worktopThickness = (r: ProductionRules, id: string) => r.worktopThickness[id] ?? r.worktopThickness.default ?? 20;
export const worktopMaxLength = (r: ProductionRules, id: string) => r.worktopMaxLength[id] ?? r.worktopMaxLength.default ?? 3000;
