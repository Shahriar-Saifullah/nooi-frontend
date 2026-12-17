/**
 * Factory options for a kitchen — lib/production/options.ts
 * ============================================================================
 * What Nooi staff decide for the factory that the 3D design does not
 * (client round 2, K3/K7/K9/K10). Stored with the kitchen (KitchenData.
 * production) and carried into the order pack:
 *
 *   rules        which construction rule set: Nooi Gulf (default) or Nooi standard
 *   drawerBox    metal-side box system or a wooden box (K3)
 *   worktopBy    who makes the worktop: the factory, or a local fabricator
 *                who templates it after the cabinets are fitted (K9)
 *   details      answers to the "To confirm" rows of the factory details
 *                form (top filler, floor, cornice, special hardware, notes) (K7)
 *
 * The colour code (RAL / NCS / sample) is part of the kitchen's style
 * (KitchenStyle.colourCode), since the client chooses it.
 */

export type DrawerBoxChoice = "metal" | "wood";
export type WorktopBy = "factory" | "local";

/** The form rows staff answer before a pack can go to a factory. */
export const CONFIRM_FIELDS = [
  { key: "top_panel", label: "Above the tall units and wall cabinets", options: ["Open to the ceiling", "Top filler panel to the ceiling", "Top filler panel with cornice"] },
  { key: "install_on", label: "Cabinets stand on", options: ["Finished floor (tiles laid first)", "Bare screed (floor laid after)"] },
  { key: "cornice", label: "Ceiling cornice", options: ["No", "Yes"] },
  { key: "special_hardware", label: "Special hardware", options: ["None", "Corner carousel", "Pull-out larder", "Bin pull-out", "Other (in notes)"] },
] as const;
export type ConfirmKey = (typeof CONFIRM_FIELDS)[number]["key"];

export interface FactoryOptions {
  rules: string;
  drawerBox: DrawerBoxChoice;
  /** brand / model of the drawer system, when the client wants one */
  drawerBrand: string;
  worktopBy: WorktopBy;
  details: Partial<Record<ConfirmKey, string>>;
  notes: string;
}

/** Stone worktops are usually templated and supplied locally; wood comes with the cabinets. */
export const defaultWorktopBy = (countertop: string): WorktopBy => (countertop.startsWith("wood") ? "factory" : "local");

export function defaultFactoryOptions(countertop = "quartz-white"): FactoryOptions {
  return { rules: "nooi-gulf", drawerBox: "metal", drawerBrand: "", worktopBy: defaultWorktopBy(countertop), details: {}, notes: "" };
}

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Sane options from whatever was stored. */
export function cleanFactoryOptions(raw: unknown, countertop?: string): FactoryOptions {
  const d = defaultFactoryOptions(countertop);
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Record<string, unknown>;
  const details: FactoryOptions["details"] = {};
  const src = (r.details && typeof r.details === "object" ? r.details : {}) as Record<string, unknown>;
  for (const f of CONFIRM_FIELDS) { const v = str(src[f.key]); if (v) details[f.key] = v; }
  return {
    rules: r.rules === "nooi-default" || r.rules === "nooi-gulf" ? r.rules : d.rules,
    drawerBox: r.drawerBox === "wood" ? "wood" : "metal",
    drawerBrand: str(r.drawerBrand, 120),
    worktopBy: r.worktopBy === "factory" || r.worktopBy === "local" ? r.worktopBy : d.worktopBy,
    details,
    notes: str(r.notes, 1000),
  };
}
