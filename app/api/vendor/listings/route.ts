import { NextResponse } from "next/server";
import { notifyAdmins } from "@/app/api/_lib/notify";
import { fxNow, getCategoryInfo, insertListing, vendorGate } from "./_shared";
import { REVIEW_WORKING_DAYS } from "@/lib/listings/review";
import { isRealPhoto } from "@/lib/listings/photos";
import { bigPriceChange, priceChangePercent } from "@/lib/listings/priceChange";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { resolveVendorUser } from "@/app/api/vendor/_utils/auth";
import { cleanExtras, cleanCategories, cleanCertificates, cleanPatents, cleanOrigin, cleanShipsTo, listingCategory } from "@/lib/listings/extras";
import { TERMS_VERSIONS } from "@/lib/legal/terms";
import { cleanOptionGroups, cleanPricing } from "@/lib/listings/configure";
import { cleanHsCode, cleanMoq, cleanPackaging } from "@/lib/listings/factoryDetails";
import { cleanDims } from "@/lib/listings/size";
import { cleanFx, currencyOf, formatVendorMoney, fromSar, fxFactor, mapOptionPrices, toSar } from "@/lib/listings/fx";

export async function GET(req: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { success: false, error: "Supabase service role credentials not configured." },
        { status: 500 }
      );
    }

    const adminClient = createAdminClient(supabaseUrl, serviceRoleKey);

    // ?public=true is gone. It returned every retailer's products to anyone,
    // unauthenticated, and lib/api/marketplace.ts merged the results in "to
    // guarantee 100% immediate presence" — which meant nobody could tell
    // whether the real /marketplace query worked for vendor products. If a
    // listing does not appear there, that is a backend bug to find, not one to
    const url = new URL(req.url);
    const emailHint = url.searchParams.get("email") || undefined;
    const businessHint = url.searchParams.get("businessName") || undefined;
    const { userId, role } = await resolveVendorUser(req, {
      workEmail: emailHint,
      businessName: businessHint,
    });

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Not authenticated. Please sign in." },
        { status: 401 }
      );
    }
    if (role !== "vendor") {
      return NextResponse.json(
        { success: false, error: "This account is not registered as a vendor." },
        { status: 403 }
      );
    }

    // A vendor sees their own storefronts and nobody else's.
    const { data: retailers } = await adminClient
      .from("retailers")
      .select("id, name")
      .eq("vendor_id", userId);
    const retailerIds = (retailers || []).map((r) => r.id);

    if (retailerIds.length === 0) {
      return NextResponse.json({ success: true, products: [] });
    }

    const { data: products, error } = await adminClient
      .from("products")
      .select(`
        id,
        retailer_id,
        canvas_model_id,
        type_id,
        title,
        description,
        category,
        tags,
        base_price,
        lead_time_days,
        specs_json,
        categories,
        certificates,
        patents,
        origin,
        origin_country,
        ships_to,
        price_unit,
        min_width_cm,
        max_width_cm,
        min_height_cm,
        max_height_cm,
        sqm_mode,
        min_area_m2,
        set_contents,
        min_order_qty,
        packaging,
        hs_code,
        currency,
        fx_factor,
        options,
        created_at,
        listing_status,
        review_note,
        submitted_at,
        reviewed_at,
        product_variants (*),
        product_model_jobs ( id, status, updated_at, error )
      `)
      .in("retailer_id", retailerIds)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    // Where each listing's 3D model is in Nooi's queue (client brief bug #6):
    // position among every waiting job, oldest first.
    const { data: queue } = await adminClient.from("product_model_jobs")
      .select("id, error").in("status", ["queued", "processing"]).order("created_at", { ascending: true }).limit(1000);
    const pos = new Map<string, number>(((queue ?? []) as { id: string }[]).map((j, i) => [j.id, i + 1]));
    const shaped = ((products || []) as Array<Record<string, unknown> & { product_model_jobs?: unknown }>).map((p) => {
      const job = ((p.product_model_jobs || []) as { id: string; status: string; error?: string | null }[])
        .find((j) => j.status === "queued" || j.status === "processing");
      return {
        ...p,
        model_queue: job ? {
          position: pos.get(job.id) ?? null,
          of: queue?.length ?? 0,
          paused_for_credits: /credit/i.test(job.error ?? ""),
        } : null,
      };
    });

    return NextResponse.json({
      success: true,
      products: shaped,
    });
  } catch (err: any) {
    console.error("[Vendor Listings GET Exception]:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch vendor listings." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      title,
      category,
      type,
      price,
      stock,
      variants,
      images,
      description,
      model_url,
      photo_views,
      dimensions_cm,
      // is_returnable: false for Made to order & Custom size; true for In stock.
      // Defaults to false — better to under-promise returns on a bespoke piece.
      is_returnable = false,
    } = body;

    if (!title || !price) {
      return NextResponse.json(
        { success: false, error: "Title and price are required to create a listing." },
        { status: 400 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { success: false, error: "Supabase service role credentials not configured." },
        { status: 500 }
      );
    }

    const adminClient = createAdminClient(supabaseUrl, serviceRoleKey);

    const { userId, role } = await resolveVendorUser(req, {
      workEmail: body.workEmail || undefined,
      businessName: body.businessName || body.storeName || undefined,
    });

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Not authenticated. Please sign in as a vendor." },
        { status: 401 }
      );
    }
    if (role !== "vendor") {
      return NextResponse.json(
        { success: false, error: "This account is not registered as a vendor." },
        { status: 403 }
      );
    }

    const gate = await vendorGate(adminClient, userId);
    if ("error" in gate) return NextResponse.json({ success: false, error: gate.error, ...(gate.code ? { code: gate.code } : {}) }, { status: gate.status });
    const { retailer } = gate;
    const made = await insertListing(adminClient, retailer, userId, body, { status: "pending" });
    if ("error" in made) return NextResponse.json({ success: false, error: made.error }, { status: made.status });
    const { product: newProduct, variants: createdVariants } = made;

    await notifyAdmins(adminClient, {
      title: `New listing to review: ${newProduct.title}`,
      message: `${retailer.name} submitted a new listing.`,
      type: "admin",
      link: `/admin/listings?id=${newProduct.id}`,
    });

    return NextResponse.json({
      success: true,
      message: `Listing submitted. Nooi reviews new listings within ${REVIEW_WORKING_DAYS} working days.`,
      product: {
        ...newProduct,
        variants: createdVariants,
        retailer,
      },
    });
  } catch (err: any) {
    console.error("[Vendor Listings POST Exception]:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to create listing." },
      { status: 500 }
    );
  }
}

/**
 * Vendor listing actions — one PATCH, one DELETE, both authenticated.
 * ----------------------------------------------------------------------------
 * PATCH /api/vendor/listings  { id | ids, action, title?, description?, price? }
 *
 *   unlist          take listings off sale (vendor's choice)
 *   relist          put them back: a listing the vendor took down returns to
 *                   whatever it was before (on sale, or still in review);
 *                   one an admin took down goes back into review instead
 *   toggle_unlist   unlist if on sale / in review, relist if off sale
 *   resubmit        send a listing that needs changes (or was taken down)
 *                   back to Nooi's review queue, with any edits applied
 *
 * The status lives in products.listing_status (see /admin/listings). Only
 * 'approved' listings are visible in the marketplace. specs_json.status is
 * kept in step for older screens that still read it.
 *
 * DELETE /api/vendor/listings  { id | ids }
 *   Only listings that have never been ordered can be deleted. A sold product
 *   is part of order history (and of the vendor's earnings), so it can only be
 *   taken off sale.
 */

type ListingRow = {
  base_price?: number | string | null;
  price_history?: unknown;
  id: string;
  title: string;
  listing_status: string;
  review_note: string | null;
  specs_json: Record<string, unknown> | null;
  currency?: string | null;
  fx_factor?: number | string | null;
};

async function vendorContext(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return { error: NextResponse.json({ success: false, error: "Database not configured" }, { status: 500 }) };
  }
  const adminClient = createAdminClient(supabaseUrl, serviceRoleKey);
  const { userId, role } = await resolveVendorUser(req, {});
  if (!userId || role !== "vendor") {
    return { error: NextResponse.json({ success: false, error: "Not authenticated as a vendor." }, { status: 401 }) };
  }
  return { adminClient, userId };
}

/** The vendor's own listings among `ids` — anything else is silently not theirs. */
async function ownListings(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  adminClient: any, userId: string, ids: string[],
): Promise<ListingRow[]> {
  const { data: retailers } = await adminClient.from("retailers").select("id").eq("vendor_id", userId);
  const retailerIds = (retailers || []).map((r: { id: string }) => r.id);
  if (retailerIds.length === 0 || ids.length === 0) return [];
  const { data } = await adminClient
    .from("products")
    .select("id, title, listing_status, review_note, specs_json, base_price, price_history, currency, fx_factor")
    .in("id", ids)
    .in("retailer_id", retailerIds);
  return (data || []) as ListingRow[];
}

const idsFrom = (body: { ids?: unknown; id?: unknown }): string[] =>
  (Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : []).filter((x): x is string => typeof x === "string").slice(0, 200);

/** listing_status → what the vendor dashboard shows (same mapping as ListingReviewActions). */
const uiStatus = (s: string) =>
  s === "approved" ? "live" : s === "rejected" ? "changes_requested" : s === "deactivated" ? "deactivated" : s === "draft" ? "draft" : "pending_review";

export async function PATCH(req: Request) {
  try {
    const ctx = await vendorContext(req);
    if ("error" in ctx) return ctx.error;
    const { adminClient, userId } = ctx;

    const body = await req.json();
    const ids = idsFrom(body);
    const action = String(body.action || "unlist");
    if (ids.length === 0) return NextResponse.json({ success: false, error: "No product IDs specified" }, { status: 400 });
    if (!["unlist", "deactivate", "relist", "toggle_unlist", "resubmit", "edit", "submit", "photos"].includes(action)) {
      return NextResponse.json({ success: false, error: "Unknown action" }, { status: 400 });
    }

    const listings = await ownListings(adminClient, userId, ids);
    if (listings.length === 0) return NextResponse.json({ success: false, error: "Listing not found." }, { status: 404 });

    // ── drafts (Excel import, M18) ──────────────────────────────────────────
    // photos: add the photos a draft (or a listing sent back) was missing.
    // submit: send drafts to Nooi's review; each needs at least one photo.
    const photosOf = async (productIds: string[]) => {
      const { data } = await adminClient.from("product_variants").select("product_id, images").in("product_id", productIds);
      const out = new Map<string, string[]>();
      for (const v of (data || []) as { product_id: string; images: unknown }[]) {
        const imgs = (Array.isArray(v.images) ? v.images : []).map(i => (typeof i === "string" ? i : (i as { url?: string })?.url || "")).filter(isRealPhoto);
        out.set(v.product_id, [...(out.get(v.product_id) ?? []), ...imgs]);
      }
      return out;
    };
    if (action === "photos") {
      const p = listings[0];
      if (!["draft", "rejected"].includes(p.listing_status)) {
        return NextResponse.json({ success: false, error: "Photos can be changed here on drafts and on listings sent back for changes." }, { status: 409 });
      }
      const images = (Array.isArray(body.images) ? body.images : []).filter((u: unknown): u is string => typeof u === "string" && isRealPhoto(u)).slice(0, 12);
      const { error } = await adminClient.from("product_variants").update({ images }).eq("product_id", p.id);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      return NextResponse.json({ success: true, products: [{ id: p.id, status: uiStatus(p.listing_status), listing_status: p.listing_status }], images, message: "Photos saved." });
    }
    if (action === "submit" && !listings.some(p => p.listing_status === "draft")) {
      return NextResponse.json({ success: false, error: "Only drafts can be submitted." }, { status: 409 });
    }
    if (["submit", "resubmit", "edit"].includes(action) && listings.some(p => p.listing_status === "draft")) {
      const drafts = listings.filter(p => p.listing_status === "draft");
      const photos = await photosOf(drafts.map(p => p.id));
      const missing = drafts.filter(p => !(photos.get(p.id)?.length));
      if (missing.length) {
        return NextResponse.json({
          success: false, code: "PHOTOS_REQUIRED", missing: missing.map(p => p.id),
          error: missing.length === 1 ? `Add at least one photo to "${missing[0].title}" before sending it for review.` : `Add at least one photo to ${missing.length} drafts before sending them for review.`,
        }, { status: 400 });
      }
    }

    // Edits (resubmit only, one listing at a time)
    const edits: Record<string, unknown> = {};
    let newPrice = NaN;
    if (action === "resubmit" || action === "edit" || action === "submit") {
      if (typeof body.title === "string" && body.title.trim()) edits.title = body.title.trim().slice(0, 140);
      if (typeof body.description === "string" && body.description.trim()) edits.description = body.description.trim().slice(0, 4000);
      if (body.categories !== undefined) edits.categories = cleanCategories(null, body.categories);
      if (body.certificates !== undefined) edits.certificates = cleanCertificates(body.certificates);
      if (body.patents !== undefined) edits.patents = cleanPatents(body.patents);
      if (body.origin !== undefined) Object.assign(edits, cleanOrigin(body.origin, body.origin_country));
      if (body.ships_to !== undefined) edits.ships_to = cleanShipsTo(body.ships_to);
      if (body.price_unit !== undefined) Object.assign(edits, cleanPricing(body, Number(body.width_cm) || null));
      // Edits are one listing at a time; prices come in the listing's own
      // currency and are stored in SAR with the listing's factor.
      const factor = Number(listings[0].fx_factor) > 0 ? Number(listings[0].fx_factor) : 1;
      if (body.options !== undefined) edits.options = mapOptionPrices(cleanOptionGroups(body.options), (n) => toSar(n, factor));
      const entered = body.price !== undefined ? parseFloat(body.price) : NaN;
      if (!Number.isNaN(entered)) {
        if (!(entered > 0)) return NextResponse.json({ success: false, error: "Price must be above zero." }, { status: 400 });
        newPrice = toSar(entered, factor);
        edits.base_price = newPrice;
      }
    }

    const now = new Date().toISOString();
    const results: { id: string; status: string; listing_status: string }[] = [];
    const toReview: { id: string; title: string }[] = [];

    for (const p of listings) {
      const specs = { ...(p.specs_json || {}) } as Record<string, unknown>;
      const cur = p.listing_status;
      let next = cur;
      const wantsUnlist = action === "unlist" || action === "deactivate" || (action === "toggle_unlist" && cur !== "deactivated");
      const wantsRelist = action === "relist" || (action === "toggle_unlist" && cur === "deactivated");

      if (action === "submit") {
        next = cur === "draft" ? "pending" : cur;
      } else if (wantsUnlist) {
        if (cur === "approved" || cur === "pending") {
          next = "deactivated";
          specs.unlisted_by_vendor = true;
          specs.status_before_unlist = cur;
        }
      } else if (wantsRelist) {
        if (cur === "draft") {
          // a draft is not on sale: relisting it does nothing
        } else if (cur === "deactivated") {
          // Back to how it was if the vendor took it down; otherwise (an
          // admin took it down) it has to be reviewed again.
          next = specs.unlisted_by_vendor && !p.review_note && specs.status_before_unlist === "approved" ? "approved" : "pending";
          delete specs.unlisted_by_vendor;
          delete specs.status_before_unlist;
        }
      } else if (action === "edit" && cur === "approved" && Object.keys(edits).length === 1 && "base_price" in edits) {
        // A price-only change on a live listing publishes at once: it applies
        // to new orders only (orders keep the price they were placed at, in
        // order_items.unit_price). It's recorded, and Nooi is alerted when it
        // moves by more than PRICE_ALERT (lib/listings/priceChange).
        next = cur;
      } else {
        // resubmit / edit → review
        next = "pending";
        delete specs.unlisted_by_vendor;
        delete specs.status_before_unlist;
      }

      const oldPrice = Number(p.base_price);
      const priceChange = !Number.isNaN(newPrice) && newPrice > 0 && oldPrice > 0 && newPrice !== oldPrice
        ? { at: now, from: oldPrice, to: newPrice, by: userId } : null;

      specs.status = uiStatus(next);
      const { error } = await adminClient.from("products").update({
        ...edits,
        ...(priceChange ? { price_history: [...(Array.isArray(p.price_history) ? p.price_history : []), priceChange].slice(-50) } : {}),
        listing_status: next,
        specs_json: specs,
        ...(next === "pending" && cur !== "pending" ? { submitted_at: now, review_note: null } : {}),
      }).eq("id", p.id);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 400 });

      await adminClient.from("product_variants")
        .update({ is_active: next !== "deactivated", ...(!Number.isNaN(newPrice) && newPrice > 0 ? { price: newPrice } : {}) })
        .eq("product_id", p.id);
      results.push({ id: p.id, status: uiStatus(next), listing_status: next });
      if (priceChange && next === "approved" && bigPriceChange(priceChange.from, priceChange.to)) {
        await notifyAdmins(adminClient, {
          title: `Large price change: ${p.title}`,
          message: `${priceChange.from} → ${priceChange.to} SAR${currencyOf(p.currency) !== "SAR" ? ` (${formatVendorMoney(fromSar(priceChange.from, Number(p.fx_factor)), p.currency)} → ${formatVendorMoney(fromSar(priceChange.to, Number(p.fx_factor)), p.currency)})` : ""} (${priceChangePercent(priceChange.from, priceChange.to)}). Live now for new orders.`,
          type: "admin",
          link: `/admin/listings?id=${p.id}`,
        });
      }
      if (next === "pending" && cur !== "pending") toReview.push({ id: p.id, title: p.title });
    }

    // Back in Nooi's review queue.
    if (toReview.length) {
      await notifyAdmins(adminClient, {
        title: toReview.length === 1 ? `${action === "submit" ? "New listing to review" : "Listing resubmitted"}: ${toReview[0].title}` : `${toReview.length} listings to review`,
        message: action === "submit" ? "A vendor sent imported listings for review." : "A vendor sent a listing back for review.",
        type: "admin",
        link: toReview.length === 1 ? `/admin/listings?id=${toReview[0].id}` : "/admin/listings",
      });
    }

    const single = results.length === 1 ? results[0] : null;
    const { data: one } = single
      ? await adminClient.from("products").select("id, title, base_price, description, listing_status, review_note, submitted_at").eq("id", single.id).single()
      : { data: null };
    return NextResponse.json({
      success: true,
      products: results,
      ...(one ? { product: one } : {}),
      message: results.some(r => r.listing_status === "pending") && !results.some(r => r.listing_status === "deactivated")
        ? "Sent to Nooi for review."
        : action === "edit" ? "New price is live for new orders. Orders already placed keep their price." : "Products updated",
    });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (err: any) {
    console.error("[Vendor Listings PATCH Exception]:", err);
    return NextResponse.json({ success: false, error: err.message || "Failed to update listing." }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await vendorContext(req);
    if ("error" in ctx) return ctx.error;
    const { adminClient, userId } = ctx;

    const body = await req.json();
    const ids = idsFrom(body);
    if (ids.length === 0) return NextResponse.json({ success: false, error: "No product IDs specified" }, { status: 400 });

    const listings = await ownListings(adminClient, userId, ids);
    if (listings.length === 0) return NextResponse.json({ success: false, error: "Listing not found." }, { status: 404 });

    // Never delete something that has been ordered: order items cascade with
    // the product, so it would erase the sale from the customer's order.
    const { data: sold } = await adminClient.from("order_items").select("product_id").in("product_id", listings.map(l => l.id));
    const soldIds = new Set((sold || []).map((r: { product_id: string }) => r.product_id));
    const deletable = listings.filter(l => !soldIds.has(l.id));
    const kept = listings.filter(l => soldIds.has(l.id));

    for (const p of deletable) {
      await adminClient.from("product_variants").delete().eq("product_id", p.id);
      const { error } = await adminClient.from("products").delete().eq("id", p.id);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    if (deletable.length === 0) {
      return NextResponse.json({
        success: false,
        error: kept.length === 1
          ? `"${kept[0].title}" has been ordered, so it can't be deleted. Unlist it instead.`
          : "These listings have been ordered, so they can't be deleted. Unlist them instead.",
      }, { status: 409 });
    }
    return NextResponse.json({
      success: true,
      deleted: deletable.map(l => l.id),
      kept: kept.map(l => l.id),
      message: kept.length
        ? `${deletable.length} deleted. ${kept.length} ha${kept.length === 1 ? "s" : "ve"} orders, so ${kept.length === 1 ? "it was" : "they were"} kept — unlist instead.`
        : "Products deleted",
    });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (err: any) {
    console.error("[Vendor Listings DELETE Exception]:", err);
    return NextResponse.json({ success: false, error: err.message || "Failed to delete listing." }, { status: 500 });
  }
}
