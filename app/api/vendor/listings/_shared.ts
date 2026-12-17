/**
 * Creating a listing — app/api/vendor/listings/_shared.ts
 * ============================================================================
 * One path for every new listing, so the single listing form (POST
 * /api/vendor/listings) and the Excel import (POST /api/vendor/listings/
 * import, M18) follow the same rules: an approved vendor who has signed the
 * current agreement, sizes checked, prices in the vendor's currency stored in
 * SAR at Nooi's rate, unique SKUs, real photos only.
 */

import { cleanExtras, listingCategory } from "@/lib/listings/extras";
import { TERMS_VERSIONS } from "@/lib/legal/terms";
import { cleanOptionGroups, cleanPricing } from "@/lib/listings/configure";
import { cleanHsCode, cleanMoq, cleanPackaging } from "@/lib/listings/factoryDetails";
import { cleanDims } from "@/lib/listings/size";
import { cleanFx, currencyOf, fxFactor, mapOptionPrices, toSar } from "@/lib/listings/fx";
import { cleanDraftDrawings, cleanSizeNote, cleanSizeRanges } from "@/lib/listings/factory";
import { isRealPhoto } from "@/lib/listings/photos";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Admin = any;
export type Retailer = { id: string; name: string };
export type Failure = { error: string; status: number; code?: string };

/** The rate Nooi prices listings with today (platform_settings, admin Settings). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function fxNow(adminClient: any) {
  const { data } = await adminClient.from("platform_settings").select("fx_rates, fx_buffer_percent").eq("id", 1).maybeSingle();
  return cleanFx({ rates: data?.fx_rates, buffer_percent: data?.fx_buffer_percent });
}
/** The form's category → furniture type, grouping and default 3D model (lib/listings/extras). */
export function getCategoryInfo(rawCat: string) {
  const c = listingCategory(rawCat);
  if (c) return { typeId: c.type, category: c.group.toLowerCase(), canvasModelId: c.model };
  return { typeId: "armchair", category: "seating", canvasModelId: "armchair" };
}

const PHOTO_SIDES = ["front", "left", "back", "right"];

/** Keep only known sides, one photo per side, and only this listing's photos. */
export function cleanPhotoViews(raw: unknown, images: unknown): { view: string; url: string }[] | undefined {
  if (!Array.isArray(raw) || !Array.isArray(images)) return undefined;
  const own = new Set(images.filter((u): u is string => typeof u === "string"));
  const seen = new Set<string>();
  const out: { view: string; url: string }[] = [];
  for (const r of raw) {
    const view = String((r as { view?: unknown })?.view ?? "");
    const url = String((r as { url?: unknown })?.url ?? "");
    if (!PHOTO_SIDES.includes(view) || !own.has(url) || seen.has(view)) continue;
    seen.add(view);
    out.push({ view, url });
  }
  return out.length ? out : undefined;
}

/** Width/depth/height in cm (lib/listings/size): 1–600 cm, or up to 20 m when the vendor confirmed. */
export function cleanDimensions(raw: unknown, confirmed = false): { width: number; depth: number; height: number } | null {
  return cleanDims(raw, confirmed);
}

export async function generateUniqueSku(
  adminClient: any,
  rawSku: string | undefined,
  title: string,
  index: number,
  usedInBatch: Set<string>
): Promise<string> {
  const sanitize = (s: string) =>
    (s || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "");

  let base = sanitize(rawSku || "");
  if (!base) {
    const titleSnippet = sanitize(title).slice(0, 4) || "PRD";
    const randPart = Math.random().toString(36).substring(2, 6).toUpperCase();
    base = `${titleSnippet}-${randPart}-${index + 1}`;
  }

  let candidate = base;
  let attempts = 0;

  while (attempts < 25) {
    if (!usedInBatch.has(candidate)) {
      const { data } = await adminClient
        .from("product_variants")
        .select("id")
        .eq("sku", candidate)
        .maybeSingle();

      if (!data) {
        usedInBatch.add(candidate);
        return candidate;
      }
    }

    // Collision occurred: append a short disambiguating hash
    const suffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    candidate = `${base}-${suffix}`;
    attempts++;
  }

  // Fallback to timestamp + random
  const fallback = `${base}-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000)}`;
  usedInBatch.add(fallback);
  return fallback;
}

/** The vendor may list: approved, current agreement signed. Returns its storefront. */
export async function vendorGate(adminClient: Admin, userId: string): Promise<{ retailer: Retailer } | Failure> {
    // 1. Verify or initialize vendor profile.
  const { data: vendorProfile, error: vpErr } = await adminClient
    .from("vendor_profiles")
    .select("status, business_name, store_name, business_email")
    .eq("id", userId)
    .maybeSingle();

  if (vpErr) {
    console.error("[Vendor Listings POST] vendor_profiles lookup failed:", vpErr.message);
    return { error: "Could not verify your vendor account.", status: 500 };
  }

  // Only an approved vendor can list. This route used to create an approved
  // profile on the fly, and to approve a pending application on the spot
  // ("so product can be listed immediately") — which let anyone skip vendor
  // review by posting a listing. Approval belongs to admins only.
  if (!vendorProfile) {
    return { error: "Finish your vendor application before creating listings.", status: 403 };
  }
  if (vendorProfile.status === "pending" || vendorProfile.status === "draft") {
    return { error: "Your vendor application is still being reviewed. You can add listings once it's approved.", status: 403 };
  } else if (vendorProfile.status === "rejected" || vendorProfile.status === "suspended") {
    const reason =
      vendorProfile.status === "rejected"
        ? "Your vendor application was not approved."
        : "Your vendor account is suspended.";
    return { error: reason, status: 403 };
  }

  // 1b. The vendor (or factory) agreement, current version. Recorded by the
  //     dashboard's TermsGate; a missing table lets the listing through.
  {
    const { data: signed, error: termsErr } = await adminClient
      .from("terms_acceptances")
      .select("id")
      .eq("user_id", userId)
      .eq("document", "vendor_agreement")
      .eq("version", TERMS_VERSIONS.vendor_agreement)
      .limit(1);
    if (!termsErr && (!signed || signed.length === 0)) {
      return { error: "Please accept the current Vendor & Factory Agreement before adding listings.", status: 428, code: "TERMS_REQUIRED" };
    }
  }

  // 2. The storefront. decide_vendor_application creates one at approval, so
  //    an approved vendor normally has it already. The fallback stays for
  //    vendors approved before that function existed — it is a backstop, not
  //    the usual path, and it can only run for someone already approved.
  let { data: retailer } = await adminClient
    .from("retailers")
    .select("id, name")
    .eq("vendor_id", userId)
    .maybeSingle();

  if (!retailer) {
    const retailerName =
      vendorProfile?.store_name || vendorProfile?.business_name || "Vendor Store";
    const { data: newRetailer, error: retErr } = await adminClient
      .from("retailers")
      .insert({
        name: retailerName,
        vendor_id: userId,
        api_adapter_type: "self_serve",
        commission_rate: 10.0,
      })
      .select("id, name")
      .single();

    if (retErr) {
      console.error("[Vendor Listings POST] Failed to create retailer:", retErr.message);
      return { error: `Failed to link vendor storefront: ${retErr.message}`, status: 500 };
    }
    retailer = newRetailer;
  }
  return { retailer: retailer as Retailer };
}

/**
 * Insert one listing with its variants. `status`: "pending" sends it to Nooi's
 * review; "draft" keeps it private to the vendor (Excel import).
 */
export async function insertListing(
  adminClient: Admin, retailer: Retailer, userId: string, body: any, opts: { status: "pending" | "draft"; fx?: Awaited<ReturnType<typeof fxNow>> },
): Promise<{ product: any; variants: any[] } | Failure> {
  const {
    title, category, type, price, stock, variants, images, description, model_url, photo_views, dimensions_cm,
    is_returnable = false,
  } = body;
  if (!title || !price) return { error: "Title and price are required to create a listing.", status: 400 };
    // Size: never guess. An 18 m "table" (mm typed as cm) is refused unless confirmed.
  const dims = dimensions_cm === undefined ? null : cleanDimensions(dimensions_cm, body.size_confirmed === true);
  if (dimensions_cm !== undefined && !dims) {
    return { error: "Check the size: each side must be 1–600 cm (tick the confirmation for larger pieces).", status: 400 };
  }

  // 2. Map category to taxonomy
  const { typeId, category: catGroup, canvasModelId } = getCategoryInfo(category);
  // The vendor enters prices in its own currency; shoppers pay SAR at
  // Nooi's fixed rate (lib/listings/fx). The factor is kept on the listing.
  const currency = currencyOf(body.currency);
  const factor = fxFactor(currency, opts.fx ?? await fxNow(adminClient));
  const vendorPrice = parseFloat(price) || 0;
  const parsedPrice = toSar(vendorPrice, factor);
  const leadDays =
    type === "In stock"
      ? 3
      : Math.max(7, (parseInt(stock, 10) || 4) * 7);

  const { data: newProduct, error: prodErr } = await adminClient
    .from("products")
    .insert({
      retailer_id: retailer.id,
      canvas_model_id: canvasModelId,
      type_id: typeId,
      title: title.trim(),
      description: description || `Handcrafted ${title.trim()} by ${retailer.name}.`,
      category: catGroup,
      tags: [catGroup, typeId, (category || "").toLowerCase()],
      base_price: parsedPrice,
      lead_time_days: leadDays,
      // is_returnable drives the return-eligibility check in orders/[id]/page.tsx
      // and the order confirmation email. Made-to-order and custom sizes are
      // non-returnable by design; In stock items follow the standard window.
      is_returnable: Boolean(is_returnable),
      // More categories, certificates, patents, origin, ships-to (lib/listings/extras).
      ...cleanExtras(category, body),
      // per piece / per metre of width, and shopper options (lib/listings/configure)
      ...cleanPricing(body, dims?.width ?? null),
      options: mapOptionPrices(cleanOptionGroups(body.options), (n) => toSar(n, factor)),
      currency,
      fx_factor: factor,
      // Minimum order, packing and HS code (lib/listings/factoryDetails).
      min_order_qty: cleanMoq(body.min_order_qty),
      packaging: cleanPackaging(body.packaging),
      hs_code: cleanHsCode(body.hs_code),
      // Made-to-measure guidance and the vendor's drawings (lib/listings/factory):
      // size ranges and a note shoppers see as guidance; drawings stay private.
      size_ranges: cleanSizeRanges(body.size_ranges),
      size_note: cleanSizeNote(body.size_note),
      drawings: cleanDraftDrawings(body.drawings, userId),
      // Hidden from shoppers until a Nooi admin approves it (/admin/listings).
      listing_status: opts.status,
      submitted_at: opts.status === "pending" ? new Date().toISOString() : null,
      specs_json: {
        kind: type || "Made to order",
        stock: stock || "4",
        model_url: model_url || undefined,
        has_3d: Boolean(model_url),
        // Which photo shows which side — the 3D model is built from these.
        photo_views: cleanPhotoViews(photo_views, images),
        published_immediately: false,
      },
    })
    .select()
    .single();

  if (prodErr) {
    console.error("[Vendor Listings POST] Product insert error:", prodErr.message);
    return { error: `Failed to publish product: ${prodErr.message}`, status: 500 };
  }

  // 4. Insert variants with guaranteed unique SKUs
  const validVariants =
    Array.isArray(variants) && variants.length > 0
      ? variants
      : [{ id: "1", name: "Standard", sku: "", stock: stock || "10" }];

  const usedInBatch = new Set<string>();
  const variantRows = [];

  for (let idx = 0; idx < validVariants.length; idx++) {
    const v = validVariants[idx];
    const vSku = await generateUniqueSku(
      adminClient,
      v.sku,
      title,
      idx,
      usedInBatch
    );

    const vStock =
      type === "In stock"
        ? parseInt(v.stock || stock || "10", 10) || 10
        : 99;

    // no stock placeholder pictures (client brief bug #17)
    const validImgs = Array.isArray(images) ? images.filter(isRealPhoto) : [];

    variantRows.push({
      product_id: newProduct.id,
      sku: vSku,
      color: v.name || "Standard",
      material: "Wood / Fabric",
      // The canvas places the 3D model at exactly this size.
      dimensions_cm: dims ?? { width: 120, height: 75, depth: 80 },
      stock_quantity: vStock,
      price: parsedPrice,
      images: validImgs,
      is_active: true,
    });
  }

  const { data: createdVariants, error: varErr } = await adminClient
    .from("product_variants")
    .insert(variantRows)
    .select();

  if (varErr) {
    // A product with no variants has no price, no stock and no SKU — it
    // cannot be bought, and it renders as a broken card in the marketplace.
    // Reporting success here would leave the vendor believing they had
    // listed something sellable.
    console.error("[Vendor Listings POST] Variant insert failed:", varErr.message);
    await adminClient.from("products").delete().eq("id", newProduct.id);
    return { error: `Could not create product options: ${varErr.message}`, status: 500 };
  }
  return { product: newProduct, variants: createdVariants || variantRows };
}
