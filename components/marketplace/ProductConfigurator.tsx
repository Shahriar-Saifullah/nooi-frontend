"use client";

/**
 * On the product page: the width (per-metre listings) and the vendor's
 * options — fabric, legs, handles, colour codes, textures — with swatches.
 * Controlled; the price comes from lib/listings/configure.
 */

import React from "react";
import type { OptionGroup } from "@/lib/listings/configure";

const COPY = {
  en: {
    width: "Width", made: (a: string, b: string) => `Made to measure, ${a}–${b} cm`,
    perMetre: "per metre of width", extra: (s: string) => `+${s}`, code: "Code",
    height: "Height", area: "Area needed", areaHint: "Add about 10% for cutting.", minArea: (a: string) => `Charged as at least ${a} m² per piece`, perSqm: "per m²",
  },
  ar: {
    width: "العرض", made: (a: string, b: string) => `حسب المقاس، ${a}–${b} سم`,
    perMetre: "لكل متر من العرض", extra: (s: string) => `+${s}`, code: "الرمز",
    height: "الارتفاع", area: "المساحة المطلوبة", areaHint: "أضف نحو 10٪ للقص.", minArea: (a: string) => `يُحتسب ${a} م² على الأقل للقطعة`, perSqm: "لكل م²",
  },
};

export default function ProductConfigurator({
  perMetre, minWidth, maxWidth, width, onWidth, groups, picked, onPick, money, num, arabic = false, sqm,
}: {
  perMetre: boolean;
  /** per-m² listings: width × height, or the area needed */
  sqm?: {
    mode: "dimensions" | "area";
    minHeight: number; maxHeight: number; height: number; onHeight: (cm: number) => void;
    area: number; onArea: (m2: number) => void;
    minArea: number | null;
  };
  minWidth: number;
  maxWidth: number;
  width: number;
  onWidth: (cm: number) => void;
  groups: OptionGroup[];
  picked: Record<string, string>;
  onPick: (group: string, choice: string) => void;
  money: (n: number) => string;
  num: (n: number) => string;
  arabic?: boolean;
}) {
  const t = COPY[arabic ? "ar" : "en"];
  return (
    <div className="mt-6 flex flex-col gap-5">
      {perMetre && (
        <div>
          <div className="flex items-baseline justify-between">
            <span className="text-[12px] text-[#646968]">{t.width}: <strong className="text-[#101212]">{num(width)} cm</strong></span>
            <span className="text-[11px] text-[#8E9493]">{t.made(num(minWidth), num(maxWidth))}</span>
          </div>
          <div className="mt-2 flex items-center gap-3">
            <input
              type="range" min={minWidth} max={maxWidth} step={1} value={width}
              onChange={e => onWidth(Number(e.target.value))}
              className="flex-1 accent-[#004643]" aria-label={t.width}
            />
            <input
              key={width}
              type="number" min={minWidth} max={maxWidth} defaultValue={width}
              onBlur={e => onWidth(Math.max(minWidth, Math.min(maxWidth, Math.round(Number(e.target.value) || width))))}
              onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
              className="w-[76px] rounded-lg border border-[#D5DBDA] px-2 py-1.5 text-[12.5px] text-end"
            />
            <span className="text-[12px] text-[#8E9493]">cm</span>
          </div>
        </div>
      )}

      {sqm && (
        <div className="flex flex-col gap-3">
          {sqm.mode === "area" ? (
            <label className="flex items-center gap-3 text-[12px] text-[#646968]">
              <span className="w-[120px]">{t.area}</span>
              <NumberBox value={sqm.area} min={0.1} max={5000} step={0.1} onChange={sqm.onArea} />
              <span className="text-[12px] text-[#8E9493]">m²</span>
              <span className="text-[11px] text-[#8E9493]">{t.areaHint}</span>
            </label>
          ) : (
            <>
              <label className="flex items-center gap-3 text-[12px] text-[#646968]">
                <span className="w-[120px]">{t.width}</span>
                <NumberBox value={width} min={minWidth} max={maxWidth} onChange={onWidth} />
                <span className="text-[11px] text-[#8E9493]">cm · {num(minWidth)}–{num(maxWidth)}</span>
              </label>
              <label className="flex items-center gap-3 text-[12px] text-[#646968]">
                <span className="w-[120px]">{t.height}</span>
                <NumberBox value={sqm.height} min={sqm.minHeight} max={sqm.maxHeight} onChange={sqm.onHeight} />
                <span className="text-[11px] text-[#8E9493]">cm · {num(sqm.minHeight)}–{num(sqm.maxHeight)}</span>
              </label>
            </>
          )}
          {sqm.minArea ? <span className="text-[11px] text-[#8E9493]">{t.minArea(num(sqm.minArea))}</span> : null}
        </div>
      )}

      {groups.map(g => {
        const cur = g.choices.find(c => c.id === picked[g.id]) ?? g.choices[0];
        return (
          <div key={g.id}>
            <span className="text-[12px] text-[#646968]">
              {g.name}: <strong className="text-[#101212]">{cur?.name}</strong>
              {cur?.code && <span className="text-[#8E9493]"> · {t.code} {cur.code}</span>}
              {cur && cur.price_delta !== 0 && (
                <span className="text-[#8E9493]"> · {t.extra(money(cur.price_delta))}{perMetre ? ` ${t.perMetre}` : sqm ? ` ${t.perSqm}` : ""}</span>
              )}
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {g.choices.map(c => {
                const on = c.id === cur?.id;
                const swatch = c.image || c.hex;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onPick(g.id, c.id)}
                    title={`${c.name}${c.code ? ` (${c.code})` : ""}${c.price_delta ? ` +${money(c.price_delta)}` : ""}`}
                    aria-pressed={on}
                    className={`flex items-center gap-2 rounded-full border py-1 ps-1 pe-3 text-[12px] transition-colors
                      ${on ? "border-[#004643] bg-[#F3FEFD] text-[#004643]" : "border-[#D5DBDA] text-[#343837] hover:border-[#87DDD7]"}`}
                  >
                    <span
                      className="h-6 w-6 shrink-0 rounded-full border border-black/10 bg-[#F1F4F4] bg-cover bg-center"
                      style={c.image ? { backgroundImage: `url("${c.image}")` } : swatch ? { background: swatch } : undefined}
                    />
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** A number field that commits on blur / Enter, clamped to its range. */
function NumberBox({ value, min, max, step = 1, onChange }: { value: number; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  const dp = step < 1 ? 1 : 0;
  return (
    <input
      key={value}
      type="number" min={min} max={max} step={step} defaultValue={value}
      onBlur={e => {
        const n = Number(e.target.value);
        onChange(Math.max(min, Math.min(max, Number.isFinite(n) && n > 0 ? Math.round(n * 10 ** dp) / 10 ** dp : value)));
      }}
      onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
      className="w-[90px] rounded-lg border border-[#D5DBDA] px-2 py-1.5 text-[12.5px] text-end"
    />
  );
}
