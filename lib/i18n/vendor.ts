/**
 * Vendor area language — lib/i18n/vendor.ts
 * ============================================================================
 * English or Simplified Chinese for the seller dashboard (client review, Dec
 * 2026: factories in China). Strings are keyed by their English text, so a
 * string with no translation yet simply stays English. The choice is kept in
 * this browser and saved to the vendor's profile (PUT /vendor/settings/language)
 * so notifications arrive in the same language.
 *
 *   tr("Orders")            → "订单" when Chinese is on
 *   useVendorLanguage()     → { lang, setLang } and re-renders on change
 */

"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { VENDOR_ZH } from "./vendorZh";

export type VendorLang = "en" | "zh";

interface State { lang: VendorLang; setLang: (l: VendorLang) => void }

export const useVendorLanguageStore = create<State>()(
  persist(
    (set) => ({ lang: "en", setLang: (lang) => set({ lang }) }),
    {
      name: "nooi-vendor-language",
      storage: createJSONStorage(() => localStorage),
      // read after mount, so the server-rendered page (English) matches the first render
      skipHydration: true,
    },
  ),
);

/** Translate a vendor-area string (English → Chinese when Chinese is on). */
export function tr(en: string): string {
  if (useVendorLanguageStore.getState().lang !== "zh") return en;
  return VENDOR_ZH[en] ?? en;
}

/** For the top-level vendor view: restores the saved choice and re-renders on change. */
export function useVendorLanguage() {
  const lang = useVendorLanguageStore((s) => s.lang);
  const setLang = useVendorLanguageStore((s) => s.setLang);
  useEffect(() => { void useVendorLanguageStore.persist.rehydrate(); }, []);
  return { lang, setLang };
}

/** A date in the vendor's language, one format everywhere: "28 Nov 2026" / "2026年11月28日". */
export function vendorDate(d: Date | string | number | null | undefined, opts: { year?: boolean } = {}): string {
  if (d == null || d === "") return "";
  const t = new Date(d);
  if (Number.isNaN(t.getTime())) return "";
  const withYear = opts.year !== false;
  if (useVendorLanguageStore.getState().lang === "zh") {
    return `${withYear ? `${t.getFullYear()}年` : ""}${t.getMonth() + 1}月${t.getDate()}日`;
  }
  return t.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
}

/** How long Nooi takes to review a listing: quoted the same everywhere. */
export { REVIEW_WORKING_DAYS } from "@/lib/listings/review";
