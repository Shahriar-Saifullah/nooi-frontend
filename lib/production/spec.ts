/**
 * Factory details for a kitchen — lib/production/spec.ts
 * ============================================================================
 * The options form from the factories' own drawing sheets (materials, doors,
 * hinges, handles, runners, fillers, kick board, how it's installed), filled
 * in from the kitchen as designed. Same fields and keys as the order-line
 * spec on the backend (services/factory.service.ts SPEC_FIELDS), so a kitchen
 * order and a marketplace order give a factory the same form.
 *
 * Everything is guidance for the factory to confirm; blanks are left for the
 * client or the factory to fill in.
 */

import { PLINTH, CARCASS, TALL_TOP, UPPER_BOTTOM } from "@/lib/kitchen/model";
import { colourConfirmed, countertopName, frontFinishName, hardwareName, type KitchenParts } from "./parts";
import { CONFIRM_FIELDS, defaultFactoryOptions } from "./options";
import type { KitchenOrderInput } from "./placement";
import type { ProductionRules } from "./rules";

export const SPEC_FIELDS = [
  { key: "dimensions", label: "Overall size", zh: "尺寸" },
  { key: "carcass", label: "Carcass material and colour", zh: "柜体材质/颜色" },
  { key: "back", label: "Back panel material and colour", zh: "背板材质/颜色" },
  { key: "doors", label: "Hinged doors: model and colour", zh: "开门型号/颜色" },
  { key: "sliding_doors", label: "Sliding doors: model and colour", zh: "移门型号/颜色" },
  { key: "hinges", label: "Hinges", zh: "门铰 全盖/半盖/内掩" },
  { key: "handles", label: "Handles", zh: "拉手" },
  { key: "runners", label: "Drawer runners", zh: "抽屉滑轨" },
  { key: "rails", label: "Hanging rails", zh: "衣通" },
  { key: "special_hardware", label: "Special hardware", zh: "特殊五金" },
  { key: "fillers", label: "Fillers / scribes", zh: "收口条" },
  { key: "top_panel", label: "Top filler panel", zh: "顶封板" },
  { key: "kick", label: "Kick board", zh: "踢脚板" },
  { key: "end_panels", label: "Finished end panels", zh: "看面板" },
  { key: "install_on", label: "Stands on (finished floor / bare screed)", zh: "安装方式 地板/水泥地上" },
  { key: "cornice", label: "Ceiling cornice (yes / no)", zh: "石膏线 有/无" },
  { key: "notes", label: "Notes for the factory", zh: "备注" },
] as const;
export type SpecKey = (typeof SPEC_FIELDS)[number]["key"];

export const TO_CONFIRM = "To confirm";

/** The form filled from the design; anything the design doesn't decide says "To confirm". */
export function kitchenSpec(input: KitchenOrderInput, k: KitchenParts, rules: ProductionRules): Record<SpecKey, string> {
  const s = input.style;
  const opts = input.production ?? defaultFactoryOptions(s.countertop);
  const answer = (key: (typeof CONFIRM_FIELDS)[number]["key"]) => opts.details[key]?.trim() || "";
  const qty = (match: (item: string) => boolean) => k.hardware.filter(h => match(h.item)).reduce((a, h) => a + h.qty, 0);
  const hinges = qty(i => i === rules.hingeName);
  const drawers = k.cabinets.reduce((a, c) => a + c.fronts.filter(f => f.kind === "drawer").length, 0);
  const handles = qty(i => i.startsWith("Handle ("));
  const fillers = k.cabinets.filter(c => c.type === "filler");
  const hasTall = k.cabinets.some(c => c.type === "tall");
  const hasWall = k.cabinets.some(c => c.type === "wall");
  const counter = Math.round((PLINTH + CARCASS) * 1000) + (k.worktops[0]?.thickness ?? 20);
  const fin = (kind: string) => k.finishing.filter(f => f.kind === kind);
  const endPanels = fin("end panel"), sides = fin("finished side"), wallFillers = fin("wall filler");
  const gap = input.plan.ceiling ? input.plan.ceiling - Math.round(TALL_TOP * 1000) : 0;
  return {
    dimensions: [
      k.runs.map(r => `${r.code} ${r.length} mm of cabinets${r.extras ? ` (${r.overall} mm with fillers and end panels)` : ""}`).join("; "),
      `worktop at ${counter} mm`,
      hasWall ? `wall cabinets ${Math.round(UPPER_BOTTOM * 1000)}–${Math.round(TALL_TOP * 1000)} mm` : "",
      hasTall ? `tall units to ${Math.round(TALL_TOP * 1000)} mm` : "",
      "base depth 600 mm, wall cabinets 350 mm",
    ].filter(Boolean).join("; "),
    carcass: `${rules.carcassBoard.material}, ${rules.carcassBoard.thickness} mm (Nooi default)`,
    back: `${rules.backBoard.material}, ${rules.backBoard.thickness} mm (Nooi default)`,
    doors: `${frontFinishName(s)}; full overlay, ${rules.frontGap} mm gaps${s.front.startsWith("#") ? "; painted MDF, no edge banding" : ""}${s.frontStyle === "shaker" ? `; shaker profile ${rules.shakerFrame} mm frame` : ""}`,
    sliding_doors: "None",
    hinges: hinges ? `${hinges} × ${rules.hingeName.toLowerCase()}` : "None",
    handles: s.handleStyle === "bar" || s.handleStyle === "knob" ? `${handles} × ${s.handleStyle} handle, ${hardwareName(s)}` : s.handleStyle === "cutout" ? "Handle-free (cut-out)" : "Handle-free",
    runners: drawers
      ? opts.drawerBox === "metal"
        ? `${drawers} drawers: ${opts.drawerBrand || rules.drawerBox.metalName}; bottoms and backs in the cut list`
        : `${drawers} wooden drawer boxes on ${rules.runnerName.toLowerCase()}; box parts in the cut list`
      : "None",
    rails: "None",
    special_hardware: answer("special_hardware") || TO_CONFIRM,
    fillers: [
      fillers.filter(f => f.kind === "filler").length ? `Corner: ${fillers.filter(f => f.kind === "filler").map(f => `${f.code} ${f.width} mm`).join(", ")}` : "",
      wallFillers.length ? `To walls: ${wallFillers.map(f => `${f.code} ${f.width} mm`).join(", ")}` : "",
    ].filter(Boolean).join("; ") || "None needed; scribe to the walls on site",
    top_panel: hasTall || hasWall ? answer("top_panel") || (gap > 0 ? `${TO_CONFIRM} (${gap} mm from the top of the units to the ceiling)` : TO_CONFIRM) : "None",
    kick: `${Math.round(PLINTH * 1000)} mm plinth, set back ${rules.plinthSetback} mm, to match fronts`,
    end_panels: [
      endPanels.length ? `${endPanels.length} applied end panel${endPanels.length === 1 ? "" : "s"} (${endPanels.map(f => f.code).join(", ")})` : "",
      sides.length ? `${sides.length} finished side${sides.length === 1 ? "" : "s"} (${sides.map(f => f.code).join(", ")})` : "",
    ].filter(Boolean).join("; ") || "None: no cabinet side shows",
    install_on: answer("install_on") || TO_CONFIRM,
    cornice: answer("cornice") || (hasTall || hasWall ? TO_CONFIRM : "No"),
    notes: [
      `Worktop: ${countertopName(s.countertop)}, ${k.worktopBy === "local" ? "by a local fabricator, templated after the cabinets are installed" : "by the factory"}`,
      rules.wetAreaNote,
      k.appliances.length ? `appliances: ${k.appliances.map(a => a.item).join(", ")}` : "",
      "sizes are from the design; please confirm on site",
      opts.notes,
    ].filter(Boolean).join("; "),
  };
}

export function specRows(spec: Record<SpecKey, string>): [string, string, string][] {
  return SPEC_FIELDS.map(f => [f.label, f.zh, spec[f.key] ?? ""]);
}

/**
 * What still has to be decided before the pack may go to a factory (client
 * round 2, K7/K10): every "To confirm" row, and the colour code.
 */
export function openItems(input: KitchenOrderInput, spec: Record<SpecKey, string>): string[] {
  const out: string[] = SPEC_FIELDS.filter(f => (spec[f.key] ?? "").startsWith(TO_CONFIRM)).map(f => f.label);
  if (!colourConfirmed(input.style)) out.push(input.style.front.startsWith("wood") ? "Veneer sample reference" : "Front colour code (RAL / NCS)");
  return out;
}
