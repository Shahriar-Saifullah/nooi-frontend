/**
 * Factory order actions — lib/api/factoryOrder.ts
 * Backend: controllers/factoryOrder.controller.ts and /vendor/statement.
 */

import { requestApi, type ApiResponse } from "@/lib/api/http";
import { createClient } from "@/utils/supabase/client";

export interface ProductionPhoto { path: string; caption: string | null; uploaded_at: string; stage: string | null; url?: string | null }
export interface Handover {
  date: string; place: string; received_by: string | null; reference: string | null;
  packages: number | null; note: string | null; recorded_at: string;
}
export interface FactoryOrderInfo {
  ready_date: string | null;
  photos: ProductionPhoto[];
  handover: Handover | null;
  /** factories outside Saudi Arabia hand over to Nooi instead of shipping */
  handover_mode: boolean;
  can_hand_over: boolean;
  /** the factory's handover terms and port (factories outside Saudi Arabia) */
  terms?: { incoterm: string | null; city: string | null; port: string | null } | null;
  shipment_status: string;
}

function unwrap<T>(r: ApiResponse<T>): T {
  if (!r.success) throw new Error(typeof r.error === "string" && r.error ? r.error : "Something went wrong.");
  return r.data;
}
const base = (id: string) => `/vendor/orders/${encodeURIComponent(id)}`;

export const getFactoryOrder = (shipmentId: string) =>
  requestApi<FactoryOrderInfo>({ path: `${base(shipmentId)}/factory` }).then(unwrap);

export const setReadyDate = (shipmentId: string, ready_date: string | null) =>
  requestApi<{ ready_date: string | null }>({ path: `${base(shipmentId)}/ready-date`, method: "PUT", body: { ready_date } }).then(unwrap);

export async function uploadProductionPhoto(shipmentId: string, file: File, caption?: string): Promise<ProductionPhoto[]> {
  const signed = unwrap(await requestApi<{ bucket: string; path: string; token: string }>({
    path: `${base(shipmentId)}/photos/upload-url`, method: "POST", body: { name: file.name, size: file.size, type: file.type },
  }));
  const { error } = await createClient().storage.from(signed.bucket).uploadToSignedUrl(signed.path, signed.token, file, { contentType: file.type });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return unwrap(await requestApi<{ photos: ProductionPhoto[] }>({ path: `${base(shipmentId)}/photos`, method: "POST", body: { path: signed.path, caption } })).photos;
}

export const recordHandover = (shipmentId: string, body: { date: string; place: string; received_by?: string; reference?: string; packages?: number | null; note?: string }) =>
  requestApi<{ handover: Handover; shipment_status: string }>({ path: `${base(shipmentId)}/handover`, method: "POST", body }).then(unwrap);

/** The statement CSV for a period, downloaded with the vendor's session. */
export async function downloadStatement(from: string, to: string): Promise<void> {
  const { data: { session } } = await createClient().auth.getSession();
  const api = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
  const res = await fetch(`${api}/vendor/statement?from=${from}&to=${to}`, {
    headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
  });
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    throw new Error(j?.error || "Could not download the statement.");
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url; a.download = `nooi-statement-${from}-to-${to}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
