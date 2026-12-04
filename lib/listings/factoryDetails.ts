/**
 * Factory details on a listing — lib/listings/factoryDetails.ts
 * ============================================================================
 * What an importer needs before ordering from a factory (client review, Dec
 * 2026): the minimum order quantity, how it is packed (packages, carton size,
 * net and gross weight) and its HS customs code. Shoppers see them on the
 * product page; MOQ is enforced by the cart and checkout.
 */

export interface Packaging {
  packages?: number;
  length_cm?: number;
  width_cm?: number;
  height_cm?: number;
  net_kg?: number;
  gross_kg?: number;
}

export interface FactoryDetailsValue {
  min_order_qty: string;
  hs_code: string;
  packages: string;
  length_cm: string;
  width_cm: string;
  height_cm: string;
  net_kg: string;
  gross_kg: string;
}

export const EMPTY_FACTORY_DETAILS: FactoryDetailsValue = {
  min_order_qty: "1", hs_code: "", packages: "", length_cm: "", width_cm: "", height_cm: "", net_kg: "", gross_kg: "",
};

const pos = (v: unknown, max: number, dp = 1) => {
  const n = Number(v);
  return v !== "" && v != null && Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 10 ** dp) / 10 ** dp : undefined;
};

export function cleanPackaging(raw: unknown): Packaging {
  const r = (raw ?? {}) as Record<string, unknown>;
  const out: Packaging = {
    packages: pos(r.packages, 999, 0), length_cm: pos(r.length_cm, 2000), width_cm: pos(r.width_cm, 2000), height_cm: pos(r.height_cm, 2000),
    net_kg: pos(r.net_kg, 50000, 2), gross_kg: pos(r.gross_kg, 50000, 2),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as Packaging;
}

export const cleanMoq = (v: unknown) => Math.max(1, Math.min(100000, Math.round(Number(v)) || 1));

/** HS codes are 6–10 digits; dots and spaces are dropped. */
export function cleanHsCode(v: unknown): string | null {
  const s = String(v ?? "").replace(/[\s.]/g, "");
  return /^\d{6,10}$/.test(s) ? s : null;
}

export function factoryDetailsProblem(v: FactoryDetailsValue): string | null {
  if (v.hs_code.trim() && !cleanHsCode(v.hs_code)) return "HS code: 6 to 10 digits (e.g. 9403.60).";
  const p = cleanPackaging(v);
  if (p.net_kg && p.gross_kg && p.net_kg > p.gross_kg) return "Net weight can't be more than the gross weight.";
  if (!(Number(v.min_order_qty) >= 1)) return "Minimum order quantity: at least 1.";
  return null;
}

export function factoryDetailsPayload(v: FactoryDetailsValue) {
  return { min_order_qty: cleanMoq(v.min_order_qty), hs_code: cleanHsCode(v.hs_code), packaging: cleanPackaging(v) };
}

/** Cubic metres of one set of packages. */
export function cbm(p: Packaging): number | null {
  if (!p.length_cm || !p.width_cm || !p.height_cm) return null;
  return Math.round(((p.length_cm * p.width_cm * p.height_cm) / 1e6) * (p.packages ?? 1) * 1000) / 1000;
}

/** "2 packages · 210 × 95 × 80 cm · 1.6 m³ · 85 kg gross (78 kg net)" */
export function packagingLine(p: Packaging | null | undefined): string | null {
  if (!p) return null;
  const parts = [
    p.packages ? `${p.packages} package${p.packages === 1 ? "" : "s"}` : null,
    p.length_cm && p.width_cm && p.height_cm ? `${p.length_cm} × ${p.width_cm} × ${p.height_cm} cm` : null,
    cbm(p) ? `${cbm(p)} m³` : null,
    p.gross_kg ? `${p.gross_kg} kg gross${p.net_kg ? ` (${p.net_kg} kg net)` : ""}` : p.net_kg ? `${p.net_kg} kg net` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}
