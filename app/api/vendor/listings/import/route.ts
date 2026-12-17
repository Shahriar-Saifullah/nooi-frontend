/**
 * POST /api/vendor/listings/import — listings from Excel (client brief M18)
 * ----------------------------------------------------------------------------
 * Body: { rows: [{ line, body }] } — the rows checked in the browser
 * (lib/listings/bulkImport), photos already uploaded and in body.images.
 *
 * Each row becomes a DRAFT listing (private to the vendor) through the same
 * insert as the single listing form (../_shared). Nothing goes to Nooi's
 * review queue here; the vendor sends drafts for review once they have photos
 * (PATCH /api/vendor/listings, action "submit").
 *
 * A row with the same title and SKU as one of the vendor's listings is
 * skipped, so uploading the same file twice makes no duplicates.
 */

import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { resolveVendorUser } from "@/app/api/vendor/_utils/auth";
import { fxNow, insertListing, vendorGate } from "../_shared";
import { MAX_IMPORT_ROWS } from "@/lib/listings/bulkImport";
import { extrasForCountry } from "@/lib/listings/extras";
import { countryCode } from "@/lib/vendor/country";

export const maxDuration = 120;

type Row = { line: number; body: Record<string, unknown> };
type Result = { line: number; id?: string; title?: string; error?: string; skipped?: string };

const key = (title: unknown, sku: unknown) => `${String(title ?? "").trim().toLowerCase()}|${String(sku ?? "").trim().toLowerCase()}`;

export async function POST(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) return NextResponse.json({ success: false, error: "Database not configured" }, { status: 500 });
    const adminClient = createAdminClient(supabaseUrl, serviceRoleKey);
    const { userId, role } = await resolveVendorUser(req, {});
    if (!userId || role !== "vendor") return NextResponse.json({ success: false, error: "Not authenticated as a vendor." }, { status: 401 });

    const payload = await req.json().catch(() => ({}));
    const rows: Row[] = (Array.isArray(payload.rows) ? payload.rows : [])
      .filter((r: unknown): r is Row => !!r && typeof r === "object" && typeof (r as Row).body === "object" && (r as Row).body !== null);
    if (!rows.length) return NextResponse.json({ success: false, error: "No rows to import." }, { status: 400 });
    if (rows.length > MAX_IMPORT_ROWS) return NextResponse.json({ success: false, error: `Up to ${MAX_IMPORT_ROWS} rows per file.` }, { status: 400 });

    const gate = await vendorGate(adminClient, userId);
    if ("error" in gate) return NextResponse.json({ success: false, error: gate.error, ...(gate.code ? { code: gate.code } : {}) }, { status: gate.status });
    const { retailer } = gate;

    // made in the vendor's country, as the single form starts a listing
    const { data: vp } = await adminClient.from("vendor_profiles").select("country").eq("id", userId).maybeSingle();
    const extras = extrasForCountry(countryCode(vp?.country));
    const fx = await fxNow(adminClient);

    // what the vendor already has: title + SKU
    const { data: existing } = await adminClient.from("products")
      .select("id, title, product_variants ( sku )").eq("retailer_id", retailer.id).limit(5000);
    const have = new Set<string>();
    for (const p of (existing || []) as { title: string; product_variants: { sku: string | null }[] | null }[]) {
      have.add(key(p.title, ""));
      for (const v of p.product_variants || []) {
        have.add(key(p.title, v.sku));
        // the import adds -1, -2 … per colour; the row's own SKU is the stem
        have.add(key(p.title, String(v.sku ?? "").replace(/-\d+$/, "")));
      }
    }

    const results: Result[] = [];
    for (const r of rows) {
      const b = r.body;
      const variants = Array.isArray(b.variants) ? (b.variants as { sku?: string }[]) : [];
      const sku = String(variants[0]?.sku ?? "").replace(/-\d+$/, "");
      const k = key(b.title, variants.length > 1 ? sku : variants[0]?.sku);
      if (have.has(k) || (!sku && have.has(key(b.title, "")))) {
        results.push({ line: r.line, title: String(b.title ?? ""), skipped: "You already have a listing with this title and SKU." });
        continue;
      }
      const made = await insertListing(adminClient, retailer, userId, { ...extras, ...b, origin: extras.origin, origin_country: extras.origin_country }, { status: "draft", fx });
      if ("error" in made) { results.push({ line: r.line, title: String(b.title ?? ""), error: made.error }); continue; }
      have.add(k);
      results.push({ line: r.line, id: made.product.id, title: made.product.title });
    }

    const created = results.filter(x => x.id).length;
    return NextResponse.json({
      success: true,
      created,
      results,
      message: created ? `${created} draft listing${created === 1 ? "" : "s"} created. Add photos where missing, then send them for review.` : "Nothing was imported.",
    });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (err: any) {
    console.error("[Vendor Listings import]", err);
    return NextResponse.json({ success: false, error: err?.message || "Import failed." }, { status: 500 });
  }
}
