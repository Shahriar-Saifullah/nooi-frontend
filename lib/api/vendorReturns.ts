/** Vendor returns — backend controllers/vendorReturns.controller.ts */

import { requestApi, type ApiResponse } from "@/lib/api/http";

export interface VendorClaim {
  id: string; order_id: string; order_number: string | null; item: string; quantity: number;
  reason: string; photos: string[];
  status: "requested" | "refunding" | "refunded" | "declined" | string;
  status_label: string; status_note: string;
  refund_amount: number; vendor_currency: string; vendor_unit_price: number | null;
  decided_at: string | null; decision_note: string | null;
  vendor_response: { note: string; at: string } | null;
  can_respond: boolean; created_at: string;
}
export interface VendorReturns {
  claims: VendorClaim[];
  rules: {
    window_days: number; steps: string[]; return_shipping: string; return_shipping_decided: boolean;
    /** Simplified Chinese versions, for vendors using 中文 */
    steps_zh?: string[]; return_shipping_zh?: string | null;
  };
}

function unwrap<T>(r: ApiResponse<T>): T {
  if (!r.success) throw new Error(typeof r.error === "string" && r.error ? r.error : "Something went wrong.");
  return r.data;
}

export const getVendorReturns = () => requestApi<VendorReturns>({ path: "/vendor/returns" }).then(unwrap);
export const respondToClaim = (id: string, note: string) =>
  requestApi<{ vendor_response: { note: string; at: string } }>({ path: `/vendor/returns/${encodeURIComponent(id)}/response`, method: "POST", body: { note } }).then(unwrap);
