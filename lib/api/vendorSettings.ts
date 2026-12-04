/**
 * Country-aware vendor settings (backend controllers/vendorSettings.controller.ts).
 */
import { requestApi, type ApiResponse } from "@/lib/api/http";
import { createClient } from "@/utils/supabase/client";

export type DocStatus = "pending" | "approved" | "rejected" | "expired" | "missing";
export interface VendorDocument {
  kind: string;
  label: string;
  zh: string | null;
  number_label: string | null;
  number_hint: string | null;
  has_expiry: boolean;
  required: boolean;
  legacy?: boolean;
  status: DocStatus;
  number: string | null;
  expires_on: string | null;
  days_to_expiry: number | null;
  name: string | null;
  uploaded_at: string | null;
  reviewed_at: string | null;
  reviewed_by_name: string | null;
  review_note: string | null;
}
export interface VendorSettings {
  country: string;
  country_code: string;
  saudi: boolean;
  fulfillment_type: string | null;
  shipping: {
    delivery_regions: string[];
    ships_from: { city: string; port: string };
    incoterm: "FOB" | "EXW" | null;
    region_choices: string[];
    incoterms: ("FOB" | "EXW")[];
  };
  documents: VendorDocument[];
  validation: string;
  /** Nooi's fixed rates for new listings (lib/listings/fx) */
  fx: {
    rates: { CNY: number; USD: number };
    buffer_percent: number;
    updated_at: string | null;
    factors: { SAR: number; CNY: number; USD: number };
    default_currency: "SAR" | "CNY" | "USD";
  };
  /** Nooi's commission on this vendor's sales, percent */
  commission_rate: number;
}

function unwrap<T>(r: ApiResponse<T>): T {
  if (!r.success) throw new Error(typeof r.error === "string" && r.error ? r.error : "Something went wrong.");
  return r.data;
}

export const getVendorSettings = () => requestApi<VendorSettings>({ path: "/vendor/settings" }).then(unwrap);

export const saveVendorShipping = (body: { delivery_regions?: string[]; ships_from?: { city: string; port: string }; incoterm?: string | null }) =>
  requestApi<VendorSettings["shipping"]>({ path: "/vendor/settings/shipping", method: "PUT", body }).then(unwrap);

export async function uploadVendorDocument(kind: string, file: File, fields: { number?: string; expires_on?: string }): Promise<VendorDocument[]> {
  if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) throw new Error("Use a PDF, JPG or PNG file.");
  if (file.size > 10 * 1024 * 1024) throw new Error("The file must be under 10 MB.");
  const signed = unwrap(await requestApi<{ bucket: string; path: string; token: string }>({
    path: "/vendor/documents/upload-url", method: "POST", body: { kind, name: file.name, size: file.size },
  }));
  const { error } = await createClient().storage.from(signed.bucket).uploadToSignedUrl(signed.path, signed.token, file, { contentType: file.type || "application/pdf" });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  const saved = unwrap(await requestApi<{ documents: VendorDocument[] }>({
    path: "/vendor/documents", method: "POST", body: { kind, path: signed.path, name: file.name, size: file.size, ...fields },
  }));
  return saved.documents;
}

export const reviewVendorDocument = (vendorId: string, kind: string, decision: "approved" | "rejected", note?: string) =>
  requestApi<{ documents: VendorDocument[] }>({ path: `/admin/vendors/${vendorId}/documents/review`, method: "POST", body: { kind, decision, note } }).then(unwrap);

/** The vendor area's language; notifications to this vendor follow it. */
export const saveVendorLanguage = (language: "en" | "zh") =>
  requestApi<{ language: string }>({ path: "/vendor/settings/language", method: "PUT", body: { language } }).then(unwrap);
