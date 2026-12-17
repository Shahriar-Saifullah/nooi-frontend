"use client";

/**
 * Kitchen builder panel — components/KitchenPanel.tsx
 * ============================================================================
 * Shown over the 3D view while "Kitchen" is on: units to add, the selected
 * unit's controls, and the kitchen's style. The page owns the data and does
 * the edits (lib/kitchen/model); this is the controls.
 */

import React from "react";
import { X, ChevronLeft, ChevronRight, Plus, Trash2, FileDown, Loader2 } from "lucide-react";
import { MODULES, type KitchenData, type ModuleKind, type UpperKind } from "@/lib/kitchen/model";
import { COUNTERTOPS, FRONT_FINISHES, HARDWARE, type KitchenStyle } from "@/lib/kitchen/materials";
import type { KitchenSelection } from "@/components/KitchenLayer";
import KitchenEstimate from "@/components/KitchenEstimate";
import { blockedMessage, type BlockedFront } from "@/lib/production/corners";
import { CONFIRM_FIELDS, cleanFactoryOptions, type FactoryOptions } from "@/lib/production/options";

interface Props {
  data: KitchenData;
  addKind: ModuleKind | null;
  onAddKind: (k: ModuleKind | null) => void;
  selected: KitchenSelection | null;
  onStyle: (s: KitchenStyle) => void;
  onWidth: (cm: number) => void;
  onReplace: (k: ModuleKind) => void;
  onUpper: (u: UpperKind) => void;
  onMove: (by: -1 | 1) => void;
  onInsert: (side: "left" | "right") => void;
  onRemove: () => void;
  onRemoveRun: () => void;
  onClose: () => void;
  /** download the factory order pack (drawings, cut list, 3D) for this kitchen */
  onFactoryPack?: (opts: { parts: boolean }) => Promise<void>;
  /** units whose fronts can't open in a corner (lib/production/corners), worked out by the page */
  corners?: BlockedFront[];
  /** make (or stop making) a corner unit a blind corner unit; `widenTo` mm first when it is too narrow */
  onFixCorner?: (b: BlockedFront, on: boolean) => void;
  /** hob clearances broken (lib/kitchen/model hobProblems): the order pack waits for these too (K8) */
  hobProblems?: { moduleId: string; message: string; fix: string }[];
  /** factory options staff set for the order pack (lib/production/options) */
  onProduction?: (o: FactoryOptions) => void;
  /** end panels and fillers as the order pack counts them, for the estimate */
  finishing?: { endPanels: number; fillers: number };
}

const KINDS = Object.keys(MODULES) as ModuleKind[];

const chip = (on: boolean) =>
  `rounded-[6px] px-2 py-1 text-[10.5px] font-medium transition-colors ${on ? "bg-white text-[#0a0a0a]" : "bg-white/10 text-white/80 hover:bg-white/20"}`;

export default function KitchenPanel(p: Props) {
  const { data, selected } = p;
  const run = selected ? data.runs.find(r => r.id === selected.runId) : undefined;
  const mod = run && selected ? run.modules[selected.index] : undefined;
  const info = mod ? MODULES[mod.kind] : undefined;
  const style = data.style;
  const set = (patch: Partial<KitchenStyle>) => p.onStyle({ ...style, ...patch });
  const units = data.runs.reduce((a, r) => a + r.modules.length, 0);

  return (
    <div className="mb-2 w-[268px] max-h-[62vh] overflow-y-auto rounded-[12px] bg-black/75 backdrop-blur-sm p-3.5 text-white">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[12px] font-semibold">Kitchen</span>
        <button onClick={p.onClose} title="Done" className="text-white/60 hover:text-white"><X size={14} /></button>
      </div>

      {/* ── add ── */}
      {(["Cabinets", "Appliances"] as const).map(group => (
        <div key={group} className="mb-2">
          <div className="mb-1 text-[10px] uppercase tracking-wide text-white/45">{group}</div>
          <div className="grid grid-cols-2 gap-1">
            {KINDS.filter(k => MODULES[k].group === group).map(k => (
              <button key={k} onClick={() => p.onAddKind(p.addKind === k ? null : k)}
                className={`flex items-center gap-1 rounded-[7px] px-2 py-1.5 text-left text-[11px] ${p.addKind === k ? "bg-[#c7de7d] text-[#0a0a0a]" : "bg-white/10 text-white/85 hover:bg-white/20"}`}>
                <Plus size={11} className="shrink-0" />{MODULES[k].label}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="mb-3 text-[10.5px] leading-snug text-white/55">
        {p.addKind
          ? `Click a wall to place the ${MODULES[p.addKind].label.toLowerCase()} — next to a run to extend it. Esc to stop.`
          : units === 0 ? "Pick a unit, then click a wall to start your kitchen." : "Click a unit in 3D to change it."}
      </p>

      {/* ── corner conflicts: the order pack waits until these are fixed (client round 2, K1) ── */}
      {(p.corners ?? []).some(b => !b.resolved) && (
        <div className="mb-3 space-y-1.5 rounded-[9px] border border-amber-300/40 bg-amber-400/15 p-2.5">
          <div className="text-[11px] font-semibold text-amber-200">Corner problem: fix before the order pack</div>
          {(p.corners ?? []).filter(b => !b.resolved).map(b => (
            <div key={b.moduleId} className="space-y-1">
              <p className="text-[10.5px] leading-snug text-white/85">{blockedMessage(b)}</p>
              {p.onFixCorner && (b.blind || b.widenTo) && (
                <button onClick={() => p.onFixCorner!(b, true)}
                  className="w-full rounded-[7px] bg-[#c7de7d] py-1 text-[10.5px] font-medium text-[#0a0a0a] hover:bg-[#d4e894]">
                  {b.blind ? `Make ${b.code} a blind corner unit` : `Widen ${b.code} to a ${b.widenTo} mm blind corner unit`}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {(p.hobProblems ?? []).length > 0 && (
        <div className="mb-3 space-y-1.5 rounded-[9px] border border-amber-300/40 bg-amber-400/15 p-2.5">
          <div className="text-[11px] font-semibold text-amber-200">Hob clearance: fix before the order pack</div>
          {p.hobProblems!.map((h, i) => (
            <p key={`${h.moduleId}-${i}`} className="text-[10.5px] leading-snug text-white/85">{h.message} {h.fix}</p>
          ))}
        </div>
      )}
      {(p.corners ?? []).filter(b => b.resolved).map(b => (
        <div key={b.moduleId} className="mb-2 flex items-center justify-between gap-2 rounded-[8px] bg-white/[0.06] px-2.5 py-1.5 text-[10.5px] text-white/75">
          <span>{b.code}: blind corner unit ({b.blind!.panel} mm panel, {b.blind!.door} mm door)</span>
          {p.onFixCorner && <button onClick={() => p.onFixCorner!(b, false)} className="text-white/55 underline hover:text-white">Undo</button>}
        </div>
      ))}

      {/* ── the selected unit ── */}
      {mod && info && (
        <div className="mb-3 space-y-2 rounded-[9px] bg-white/[0.06] p-2.5">
          <div className="text-[11.5px] font-semibold">{info.label}</div>
          <label className="flex items-center justify-between text-[11px] text-white/75">
            Width
            <select value={Math.round(mod.width * 100)} onChange={e => p.onWidth(Number(e.target.value))}
              className="rounded-[6px] bg-white/10 px-1.5 py-1 text-[11px] text-white">
              {[...new Set([...info.widths.map(w => Math.round(w * 100)), Math.round(mod.width * 100)])].sort((a, b) => a - b)
                .map(cm => <option key={cm} value={cm} className="text-black">{cm} cm</option>)}
            </select>
          </label>
          <label className="flex items-center justify-between text-[11px] text-white/75">
            Replace with
            <select value={mod.kind} onChange={e => p.onReplace(e.target.value as ModuleKind)}
              className="max-w-[140px] rounded-[6px] bg-white/10 px-1.5 py-1 text-[11px] text-white">
              {KINDS.map(k => <option key={k} value={k} className="text-black">{MODULES[k].label}</option>)}
            </select>
          </label>
          {!info.tall && (
            <div className="flex items-center justify-between text-[11px] text-white/75">
              Above it
              <div className="flex gap-0.5">
                {([["cabinet", "Cabinet"], ["hood", "Hood"], [null, "Nothing"]] as [UpperKind, string][]).map(([u, l]) => (
                  <button key={String(u)} onClick={() => p.onUpper(u)} className={chip(mod.upper === u)}>{l}</button>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-4 gap-1">
            <button onClick={() => p.onMove(-1)} title="Swap with the unit on its left" className={chip(false)}><ChevronLeft size={12} className="mx-auto" /></button>
            <button onClick={() => p.onMove(1)} title="Swap with the unit on its right" className={chip(false)}><ChevronRight size={12} className="mx-auto" /></button>
            <button onClick={() => p.onInsert("left")} title="Add a base cabinet on its left" className={chip(false)}>+ Left</button>
            <button onClick={() => p.onInsert("right")} title="Add a base cabinet on its right" className={chip(false)}>+ Right</button>
          </div>
          <div className="flex gap-1">
            <button onClick={p.onRemove} className="flex flex-1 items-center justify-center gap-1 rounded-[7px] border border-white/20 py-1 text-[10.5px] text-white/80 hover:bg-red-500/80">
              <Trash2 size={11} />Delete unit
            </button>
            <button onClick={p.onRemoveRun} className="flex-1 rounded-[7px] border border-white/20 py-1 text-[10.5px] text-white/60 hover:bg-red-500/80 hover:text-white">
              Delete whole run
            </button>
          </div>
        </div>
      )}

      {/* ── style (whole kitchen) ── */}
      <div className="space-y-2.5">
        <div>
          <div className="mb-1 text-[10px] uppercase tracking-wide text-white/45">Door style</div>
          <div className="grid grid-cols-3 gap-0.5 rounded-[8px] bg-white/10 p-0.5">
            {([["slab", "Flat"], ["shaker", "Shaker"], ["raised-arch", "Arched"]] as const).map(([id, l]) => (
              <button key={id} onClick={() => set({ frontStyle: id })}
                className={`rounded-[6px] py-1 text-[11px] ${style.frontStyle === id ? "bg-white text-[#0a0a0a]" : "text-white/70 hover:text-white"}`}>{l}</button>
            ))}
          </div>
        </div>
        <Swatches title="Cabinet colour" items={FRONT_FINISHES} value={style.front} onPick={id => set({ front: id })} />
        <label className="block text-[10px] text-white/55">
          {style.front.startsWith("wood") ? "Veneer sample reference" : "Colour code for the factory (RAL / NCS or sample)"}
          <input value={style.colourCode ?? ""} onChange={e => set({ colourCode: e.target.value.slice(0, 80) || undefined })}
            placeholder={style.front.startsWith("wood") ? "e.g. Oak sample A3" : "e.g. RAL 9010 or NCS S 0502-Y"}
            className="mt-1 w-full rounded-[6px] bg-white/10 px-2 py-1 text-[11px] text-white placeholder:text-white/35" />
        </label>
        <Swatches title="Countertop" items={COUNTERTOPS} value={style.countertop} onPick={id => set({ countertop: id })} />
        <div>
          <div className="mb-1 text-[10px] uppercase tracking-wide text-white/45">Handles</div>
          <div className="flex flex-wrap gap-1">
            {([["bar", "Bar"], ["knob", "Knob"], ["cutout", "Cut-out"], ["none", "None"]] as const).map(([id, l]) => (
              <button key={id} onClick={() => set({ handleStyle: id })} className={chip(style.handleStyle === id)}>{l}</button>
            ))}
          </div>
        </div>
        <Swatches title="Handle finish" items={HARDWARE} value={style.hardware} onPick={id => set({ hardware: id as KitchenStyle["hardware"] })} />
      </div>

      <KitchenEstimate data={data} finishing={p.finishing} />
      {p.onFactoryPack && units > 0 && p.onProduction && (
        <FactoryOptionsForm value={cleanFactoryOptions(data.production, style.countertop)} colourSet={!!style.colourCode?.trim()} onChange={p.onProduction} />
      )}
      {p.onFactoryPack && units > 0 && <FactoryPackButton run={p.onFactoryPack} />}
    </div>
  );
}

/** "Factory order pack": a zip of drawings (DXF/PDF), the cut list (Excel/CSV) and the 3D parts model. */
function FactoryPackButton({ run }: { run: (opts: { parts: boolean }) => Promise<void> }) {
  const [busy, setBusy] = React.useState(false);
  const [parts, setParts] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const go = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try { await run({ parts }); } catch (e) { setError(e instanceof Error ? e.message : "Could not make the order pack."); }
    finally { setBusy(false); }
  };
  return (
    <div className="mt-2.5 border-t border-white/10 pt-2.5">
      <button onClick={go} disabled={busy} title="Plan and elevations (PDF + DXF), cabinet schedule and the details form for the factory, in one zip"
        className="flex w-full items-center justify-center gap-1.5 rounded-[8px] bg-white/12 py-1.5 text-[11px] font-medium text-white hover:bg-white/20 disabled:opacity-60">
        {busy ? <Loader2 size={13} className="animate-spin" /> : <FileDown size={13} />}
        {busy ? "Making the order pack…" : "Factory order pack"}
      </button>
      <label className="mt-1.5 flex items-center gap-1.5 text-[10.5px] text-white/70">
        <input type="checkbox" checked={parts} onChange={e => setParts(e.target.checked)} className="accent-[#c7de7d]" />
        Add a parts list (cut list, hardware, 3D parts)
      </label>
      <p className="mt-1 text-[9.5px] leading-snug text-white/45">
        Drawings and details for the factory to confirm{parts ? "; the parts list uses Nooi's standard construction rules" : ""}.
      </p>
      {error && <p className="mt-1 text-[10px] text-red-300">{error}</p>}
    </div>
  );
}

/**
 * What staff decide for the factory (client round 2, K3/K7/K9/K10). Rows left
 * open make the pack a DRAFT, not for production.
 */
function FactoryOptionsForm({ value, colourSet, onChange }: { value: FactoryOptions; colourSet: boolean; onChange: (o: FactoryOptions) => void }) {
  const [open, setOpen] = React.useState(false);
  const set = (patch: Partial<FactoryOptions>) => onChange({ ...value, ...patch });
  const missing = CONFIRM_FIELDS.filter(f => !value.details[f.key]).length + (colourSet ? 0 : 1);
  const sel = "w-full rounded-[6px] bg-white/10 px-1.5 py-1 text-[11px] text-white";
  return (
    <div className="mt-2.5 border-t border-white/10 pt-2.5">
      <button onClick={() => setOpen(o => !o)} className="flex w-full items-center justify-between text-[10px] uppercase tracking-wide text-white/55 hover:text-white">
        <span>For the factory</span>
        <span className={`normal-case tracking-normal ${missing ? "text-amber-200" : "text-[#c7de7d]"}`}>{missing ? `${missing} to confirm` : "Ready"}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2 text-[10.5px] text-white/70">
          <label className="block">Construction rules
            <select value={value.rules} onChange={e => set({ rules: e.target.value })} className={sel}>
              <option value="nooi-gulf" className="text-black">Nooi Gulf (moisture-resistant sink unit)</option>
              <option value="nooi-default" className="text-black">Nooi standard</option>
            </select>
          </label>
          <label className="block">Drawer boxes
            <select value={value.drawerBox} onChange={e => set({ drawerBox: e.target.value === "wood" ? "wood" : "metal" })} className={sel}>
              <option value="metal" className="text-black">Metal-side box system</option>
              <option value="wood" className="text-black">Wooden box on runners</option>
            </select>
          </label>
          {value.drawerBox === "metal" && (
            <input value={value.drawerBrand} onChange={e => set({ drawerBrand: e.target.value.slice(0, 120) })}
              placeholder="Brand / model, if the client wants one" className={`${sel} placeholder:text-white/35`} />
          )}
          <label className="block">Worktop made by
            <select value={value.worktopBy} onChange={e => set({ worktopBy: e.target.value === "factory" ? "factory" : "local" })} className={sel}>
              <option value="local" className="text-black">Local fabricator (template after installation)</option>
              <option value="factory" className="text-black">The factory</option>
            </select>
          </label>
          {CONFIRM_FIELDS.map(f => (
            <label key={f.key} className="block">{f.label}
              <select value={value.details[f.key] ?? ""} onChange={e => set({ details: { ...value.details, [f.key]: e.target.value || undefined } })}
                className={`${sel} ${value.details[f.key] ? "" : "ring-1 ring-amber-300/50"}`}>
                <option value="" className="text-black">To confirm</option>
                {f.options.map(o => <option key={o} value={o} className="text-black">{o}</option>)}
              </select>
            </label>
          ))}
          <textarea value={value.notes} onChange={e => set({ notes: e.target.value.slice(0, 1000) })} rows={2}
            placeholder="Notes for the factory" className={`${sel} placeholder:text-white/35`} />
          {missing > 0 && <p className="text-[9.5px] leading-snug text-amber-200/90">Until these are set{colourSet ? "" : " (and the colour code above)"}, the pack is marked DRAFT, not for production.</p>}
        </div>
      )}
    </div>
  );
}

function Swatches({ title, items, value, onPick }: {
  title: string; items: { id: string; name: string; swatch: string }[]; value: string; onPick: (id: string) => void;
}) {
  const current = items.find(i => i.id === value);
  return (
    <div>
      <div className="mb-1 flex justify-between text-[10px] uppercase tracking-wide text-white/45">
        <span>{title}</span><span className="normal-case tracking-normal text-white/60">{current?.name}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {items.map(i => (
          <button key={i.id} onClick={() => onPick(i.id)} title={i.name}
            className={`h-6 w-6 rounded-full border ${value === i.id ? "ring-2 ring-[#c7de7d] border-white" : "border-white/30"}`}
            style={{ background: i.swatch }} />
        ))}
      </div>
    </div>
  );
}
