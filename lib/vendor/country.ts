/**
 * Vendors by country — lib/vendor/country.ts
 * ============================================================================
 * The vendor's country decides the forms they see (store shipping, legal
 * documents, payout account). SAME RULES as the backend's
 * src/services/vendorCountry.ts — change both.
 *
 * vendor_profiles.country is free text from sign-up ("Saudi Arabia", "China",
 * "SA" …); countryCode() turns it into an ISO code. New sign-ups pick from
 * COUNTRIES (lib/listings/countries) and store the English name.
 */

import { COUNTRIES } from "@/lib/listings/countries";

const NAMES: Record<string, string> = {
  "saudi arabia": "SA", saudi: "SA", ksa: "SA", "kingdom of saudi arabia": "SA", "المملكة العربية السعودية": "SA", "السعودية": "SA",
  china: "CN", prc: "CN", "people's republic of china": "CN", "中国": "CN", "mainland china": "CN",
  "united arab emirates": "AE", uae: "AE", kuwait: "KW", qatar: "QA", bahrain: "BH", oman: "OM",
  turkey: "TR", "türkiye": "TR", italy: "IT", india: "IN", egypt: "EG", germany: "DE", spain: "ES",
  vietnam: "VN", "viet nam": "VN", malaysia: "MY", indonesia: "ID", bangladesh: "BD", pakistan: "PK",
  "united kingdom": "GB", uk: "GB", "united states": "US", usa: "US", jordan: "JO", lebanon: "LB",
};

/** ISO alpha-2 from the stored text; empty means Saudi Arabia (the original default). */
export function countryCode(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s) return "SA";
  if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase();
  return NAMES[s.toLowerCase()] ?? "OTHER";
}

export const isSaudi = (code: string) => code === "SA";

/** Sign-up choices: Saudi Arabia and China first, then the rest. */
export const VENDOR_COUNTRY_OPTIONS: { code: string; name: string }[] = [
  { code: "SA", name: "Saudi Arabia" },
  { code: "CN", name: "China" },
  ...Object.entries(COUNTRIES).filter(([c]) => c !== "SA" && c !== "CN").map(([code, n]) => ({ code, name: n.en })),
];

export interface DocType {
  kind: string;
  label: string;
  zh?: string;
  numberLabel?: string;
  numberPattern?: RegExp;
  numberHint?: string;
  hasExpiry: boolean;
  required: boolean;
}

export function docTypes(code: string): DocType[] {
  if (code === "SA") return [
    { kind: "trade_licence", label: "Commercial registration (CR)", numberLabel: "CR number", numberPattern: /^\d{10}$/, numberHint: "10 digits", hasExpiry: true, required: true },
    { kind: "vat_certificate", label: "VAT registration certificate", numberLabel: "VAT number", numberPattern: /^3\d{14}$/, numberHint: "15 digits starting with 3", hasExpiry: false, required: true },
    { kind: "bank_letter", label: "Authorised signatory ID or bank letter", hasExpiry: true, required: true },
  ];
  if (code === "CN") return [
    { kind: "business_licence", label: "Business licence", zh: "营业执照", numberLabel: "Unified social credit code", numberPattern: /^[0-9A-HJ-NPQRTUWXY]{18}$/, numberHint: "18 characters", hasExpiry: true, required: true },
    { kind: "legal_rep_id", label: "Legal representative ID", zh: "法定代表人身份证", hasExpiry: true, required: true },
    { kind: "export_licence", label: "Export or customs registration (optional)", zh: "海关备案 / 进出口权", hasExpiry: true, required: false },
  ];
  return [
    { kind: "trade_licence", label: "Business registration or trade licence", numberLabel: "Registration number", hasExpiry: true, required: true },
    { kind: "tax_certificate", label: "Tax registration certificate", numberLabel: "Tax number", hasExpiry: false, required: false },
    { kind: "bank_letter", label: "Authorised signatory ID", hasExpiry: true, required: true },
  ];
}

export const SAUDI_REGIONS = ["Riyadh", "Jeddah", "Makkah", "Madinah", "Eastern Province", "Qassim", "Asir", "Tabuk", "Hail", "Jazan", "Najran", "Al Baha", "Al Jouf", "Northern Borders"];
