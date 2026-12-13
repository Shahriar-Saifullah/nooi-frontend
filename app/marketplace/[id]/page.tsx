"use client";

/**
 * Product detail — screen 02
 * ----------------------------------------------------------------------------
 * Gallery with a 3D tab, finish selector, quantity, add to cart / buy now,
 * delivery estimate, spec and review tabs, and more from the same vendor.
 *
 * Three deliberate departures from the prototype, each because the data behind
 * it does not exist yet:
 *
 *   Ratings and "sold" are omitted. Zero reviews and zero orders would render
 *   "★ 0 · 0 sold" on every product, which reads as broken rather than new. The
 *   reviews tab shows an honest empty state instead.
 *
 *   The ZIP delivery check is a date range derived from lead_time_days, not a
 *   postcode lookup. shipping.service.ts hardcodes four business days and has
 *   no ZIP logic, so a box that accepts a postcode and ignores it would be a
 *   lie told in a form field.
 *
 *   Custom made-to-order sizes are left out entirely. "Custom sizes update the
 *   3D model in your design automatically" needs a schema for size options and
 *   a way to rescale a GLB per order. Neither exists.
 *
 * "Place in my design" appears only when the shopper arrived from a canvas
 * (?project=). It returns them to that design; making it preselect the piece
 * needs a `place` handler in app/canvas/page.tsx, which is the next job.
 */

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ChevronRight, ShoppingCart, Plus, Minus, Box, Loader2, Truck, ArrowRight, Rotate3d,
} from "lucide-react";

import ShopHeader from "@/components/marketplace/ShopHeader";
import ProductCredentials from "@/components/marketplace/ProductCredentials";
import ProductConfigurator from "@/components/marketplace/ProductConfigurator";
import FavouriteButton from "@/components/FavouriteButton";
import { configKey, priceLine, pricingOf, HEIGHT_LIMITS } from "@/lib/listings/configure";
import { packagingLine } from "@/lib/listings/factoryDetails";
import { getCurrentUser } from "@/lib/api/auth";
import { listProjects } from "@/lib/api/projects";
import { newProjectHref, rememberAfterAuth } from "@/lib/startPlanner";
import { addCartLine, clampWidth, lineConfig, listedWidthCm } from "@/lib/listings/cartLine";
import { useLanguage } from "@/lib/i18n/useTranslations";
import { useCartStore } from "@/lib/store/cart.store";
import { formatMoney } from "@/lib/money";
import { catalogById } from "@/lib/furniture/catalog";
import {
  getProductById, getProducts,
  type MarketplaceProduct, type ProductVariant,
} from "@/lib/api/marketplace";
import { sizeGuidance } from "@/lib/listings/factory";

// three touches window on import, and the GLB is megabytes — only load the
// viewer when the shopper opens the 3D tab.
const ViewInAR = dynamic(() => import("@/components/marketplace/ViewInAR"), { ssr: false });
const ModelViewer = dynamic(() => import("@/components/marketplace/ModelViewer"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center text-[11.5px] text-[#8E9493]">
      <Loader2 size={14} className="animate-spin" />
    </div>
  ),
});

const COPY = {
  en: {
    marketplace: "Marketplace", photos: "Photos", view3d: "3D", finish: "Finish",
    quantity: "Quantity", addToCart: "Add to cart", buyNow: "Buy now",
    soldOut: "Sold out", inStock: (n: number) => `${n} in stock`,
    lowStock: (n: number) => `Only ${n} left`, delivery: "Delivery estimate",
    estimated: "Estimated arrival", placeTitle: "Place in my room",
    placeSub: (name: string) => `See ${name} in your own plan, at its real size`,
    details: "Details", reviews: "Reviews", noReviews: "No reviews yet.",
    moreFrom: (v: string) => `More from ${v}`, notFound: "Product not found",
    notFoundBody: "This product may have been removed or is no longer stocked.",
    backToShop: "Back to marketplace", dimensions: "Dimensions", material: "Material", usualSizes: "Usual sizes", sizeNote: "Sizes",
    sku: "SKU", leadTime: "Lead time", days: "days", vendor: "Vendor",
    category: "Category", from: "from",
    perSqm: "per m²", perSet: "per set", setContents: "One set contains", minOrder: "Minimum order",
    minOrderNote: (n: string) => `Minimum order: ${n}`, packing: "Packing", hsCode: "HS code", pieces: "pieces",
  },
  ar: {
    marketplace: "المتجر", photos: "الصور", view3d: "ثلاثي الأبعاد", finish: "التشطيب",
    quantity: "الكمية", addToCart: "أضف إلى السلة", buyNow: "اشترِ الآن",
    soldOut: "نفدت الكمية", inStock: (n: number) => `${n} متوفر`,
    lowStock: (n: number) => `بقي ${n} فقط`, delivery: "تقدير التوصيل",
    estimated: "الوصول المتوقع", placeTitle: "ضعها في تصميمي",
    placeSub: (name: string) => `شاهد ${name} في مخططك بحجمه الحقيقي`,
    details: "التفاصيل", reviews: "التقييمات", noReviews: "لا توجد تقييمات بعد.",
    moreFrom: (v: string) => `المزيد من ${v}`, notFound: "المنتج غير موجود",
    notFoundBody: "ربما تمت إزالة هذا المنتج أو لم يعد متوفرًا.",
    backToShop: "العودة إلى المتجر", dimensions: "الأبعاد", material: "الخامة", usualSizes: "المقاسات المعتادة", sizeNote: "المقاسات",
    sku: "رمز المنتج", leadTime: "مدة التجهيز", days: "يوم", vendor: "المورد",
    category: "الفئة", from: "من",
    perSqm: "لكل م²", perSet: "للطقم", setContents: "يحتوي الطقم على", minOrder: "الحد الأدنى للطلب",
    minOrderNote: (n: string) => `الحد الأدنى للطلب: ${n}`, packing: "التغليف", hsCode: "رمز النظام المنسق", pieces: "قطع",
  },
} as const;

const LOW_STOCK = 5;

function ProductDetailInner() {
  const router = useRouter();
  const routeParams = useParams<{ id: string }>();
  const search = useSearchParams();
  const productId = routeParams?.id;
  const projectId = search.get("project");

  const { language } = useLanguage();
  const isArabic = language === "ar";
  const t = COPY[isArabic ? "ar" : "en"];

  const cartItems = useCartStore(s => s.items);

  const [product, setProduct] = useState<MarketplaceProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [view, setView] = useState<"photos" | "3d">("photos");
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [tab, setTab] = useState<"details" | "reviews">("details");
  const [more, setMore] = useState<MarketplaceProduct[]>([]);
  // made to measure / options (lib/listings/configure)
  const [widthCm, setWidthCm] = useState<number | null>(null);
  const [heightCm, setHeightCm] = useState<number | null>(null);
  const [areaM2, setAreaM2] = useState<number>(1);
  const [picked, setPicked] = useState<Record<string, string>>({});

  const toArabicDigits = useCallback(
    (s: string) => (isArabic ? s.replace(/[0-9]/g, d => "٠١٢٣٤٥٦٧٨٩"[+d]) : s),
    [isArabic],
  );
  const money = useCallback(
    (v: number) => formatMoney(v, undefined, isArabic),
    [isArabic],
  );
  const num = useCallback((v: number) => toArabicDigits(String(v)), [toArabicDigits]);

  // ── Load ───────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!productId) return;
    let cancelled = false;
    setLoading(true);

    getProductById(productId)
      .then(p => {
        if (cancelled) return;
        setProduct(p);
        const live = p?.variants.filter(v => v.is_active !== false) ?? [];
        const first = live.find(v => v.stock_quantity > 0) ?? live[0];
        setVariantId(first?.id ?? null);
        // a listing with a minimum order starts at it
        setQty(Math.max(1, p?.min_order_qty ?? 1));
      })
      .catch(err => {
        if (!cancelled) console.error("[pdp] load failed:", err);
      })
      .finally(() => !cancelled && setLoading(false));

    return () => { cancelled = true; };
  }, [productId]);

  // More from the same vendor.
  useEffect(() => {
    if (!product?.retailer?.id) return;
    let cancelled = false;
    getProducts({ retailerId: product.retailer.id, limit: 6 })
      .then(res => {
        if (cancelled) return;
        setMore(res.products.filter(p => p.id !== product.id).slice(0, 4));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [product?.retailer?.id, product?.id]);

  // ── Derived ────────────────────────────────────────────────────────────────

  const variant: ProductVariant | null = useMemo(
    () => product?.variants.find(v => v.id === variantId) ?? product?.variants[0] ?? null,
    [product, variantId],
  );

  useEffect(() => {
    setSelectedImageIdx(0);
  }, [variantId]);

  const catalogItem = product?.canvas_model_id ? catalogById(product.canvas_model_id) : undefined;
  const customModelUrl = product?.model_url || (product?.specs_json?.model_url as string | undefined);
  const modelPath = customModelUrl || catalogItem?.path;
  const has3d = Boolean(modelPath);

  const images = variant?.images?.length
    ? variant.images
    : product?.variants.flatMap(v => v.images ?? []) ?? [];

  const activeImage = images[selectedImageIdx] || images[0];

  const inCartQty = useMemo(() => {
    if (!variant) return 0;
    return cartItems.filter(i => i.variant_id === variant.id).reduce((n, i) => n + i.quantity, 0);
  }, [cartItems, variant]);

  const arrival = useMemo(() => {
    if (!product) return null;
    const d = new Date();
    d.setDate(d.getDate() + product.lead_time_days);
    return d.toLocaleDateString(isArabic ? "ar" : "en-US", {
      day: "numeric", month: "long", year: "numeric",
    });
  }, [product, isArabic]);

  const sizeCm = useMemo(() => variant && Number(variant.width_cm) > 0
    ? { w: Number(variant.width_cm), d: Number(variant.depth_cm ?? 0), h: Number(variant.height_cm ?? 0) } : null, [variant]);

  // "Place in my room": the shopper's planner project (the one they came from,
  // else their latest), or a new one; guests sign up first and come back here.
  const [placing, setPlacing] = useState(false);
  const placeInRoom = useCallback(async () => {
    if (!product || placing) return;
    setPlacing(true);
    try {
      if (projectId) { router.push(`/canvas?projectId=${encodeURIComponent(projectId)}&place=${encodeURIComponent(product.id)}`); return; }
      const me = await getCurrentUser().catch(() => null);
      if (!me?.success) {
        const back = `/marketplace/${product.id}`;
        rememberAfterAuth(back);
        router.push(`/authpage/signup?next=${encodeURIComponent(back)}`);
        return;
      }
      const latest = (await listProjects(1).catch(() => []))[0];
      router.push(latest ? `/canvas?projectId=${encodeURIComponent(latest.id)}&place=${encodeURIComponent(product.id)}` : newProjectHref(product.title));
    } finally { setPlacing(false); }
  }, [product, placing, projectId, router]);

  const dims = variant && variant.width_cm != null
    ? `${num(Math.round(Number(variant.width_cm)))} × ${num(Math.round(Number(variant.depth_cm ?? 0)))} × ${num(Math.round(Number(variant.height_cm ?? 0)))} cm`
    : null;

  // ── Cart ───────────────────────────────────────────────────────────────────

  // The piece as configured: width (per-metre listings) and options.
  const perMetre = product?.price_unit === "metre";
  const perSqm = product?.price_unit === "sqm";
  const sqmByArea = perSqm && product?.sqm_mode === "area";
  const moq = Math.max(1, product?.min_order_qty ?? 1);
  const listedW = listedWidthCm(variant);
  const listing = useMemo(() => ({
    ...pricingOf(product as unknown as Record<string, unknown>),
    options: product?.options ?? [],
  }), [product]);
  const width = perMetre || (perSqm && !sqmByArea)
    ? clampWidth(listing, widthCm ?? (perMetre ? listedW : listing.min_width_cm) ?? 100)
    : null;
  const hMin = listing.min_height_cm ?? HEIGHT_LIMITS.min, hMax = listing.max_height_cm ?? HEIGHT_LIMITS.max;
  const height = perSqm && !sqmByArea ? Math.round(Math.max(hMin, Math.min(hMax, heightCm ?? hMin))) : null;
  const config = useMemo(
    () => lineConfig(listing, listedW, { width_cm: width, height_cm: height, area_m2: sqmByArea ? areaM2 : null, options: picked }),
    [listing, listedW, width, height, sqmByArea, areaM2, picked],
  );
  const priced = useMemo(
    () => (variant ? priceLine({ ...listing, width_cm: listedW }, Number(variant.price), config) : null),
    [listing, listedW, variant, config],
  );
  const unitPrice = priced?.ok ? priced.unit_price : Number(variant?.price ?? product?.from_price ?? 0);

  const addToCart = useCallback((quantity: number) => {
    if (!product || !variant || variant.is_active === false) return;
    // Never more than the vendor has, across every width / option of it.
    const key = configKey(config);
    const other = cartItems
      .filter(i => i.variant_id === variant.id && (i.config_key ?? "") !== key)
      .reduce((n, i) => n + i.quantity, 0);
    addCartLine({
      variantId: variant.id,
      basePrice: Number(variant.price),
      listing,
      listedWidth: listedW,
      config,
      quantity,
      max: variant.stock_quantity - other,
      minQty: moq,
      product: {
        title: product.title,
        retailer_name: product.retailer?.name ?? undefined,
        color: variant.color ?? undefined,
        image: variant.images?.[0],
      },
    });
  }, [product, variant, cartItems, config, listing, listedW, moq]);

  // ── Render ─────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="min-h-screen bg-white" dir={isArabic ? "rtl" : "ltr"}>
        <ShopHeader />
        <main className="max-w-[1180px] mx-auto px-5 pt-[120px]">
          <div className="grid md:grid-cols-2 gap-10">
            <div className="aspect-square rounded-2xl bg-[#F1F4F4] animate-pulse" />
            <div className="space-y-3 pt-4">
              <div className="h-3 w-24 bg-[#F1F4F4] rounded animate-pulse" />
              <div className="h-7 w-2/3 bg-[#F1F4F4] rounded animate-pulse" />
              <div className="h-5 w-28 bg-[#F1F4F4] rounded animate-pulse" />
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-white" dir={isArabic ? "rtl" : "ltr"}>
        <ShopHeader />
        <main className="max-w-[1180px] mx-auto px-5 pt-[160px] text-center">
          <h1 className="text-[20px] font-medium text-[#101212]">{t.notFound}</h1>
          <p className="mt-2 text-[13px] text-[#646968]">{t.notFoundBody}</p>
          <button
            onClick={() => router.push("/marketplace")}
            className="mt-5 px-4 py-2 rounded-full bg-[#004643] text-white text-[12.5px] font-medium hover:bg-[#003836]"
          >
            {t.backToShop}
          </button>
        </main>
      </div>
    );
  }

  const stock = variant?.stock_quantity ?? 0;

  return (
    <div className="min-h-screen bg-white" dir={isArabic ? "rtl" : "ltr"}>
      <ShopHeader />

      <main className="max-w-[1180px] mx-auto px-5 pt-[120px] pb-20">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[11.5px] text-[#8E9493]">
          <button onClick={() => router.push("/marketplace")} className="hover:text-[#004643]">
            {t.marketplace}
          </button>
          <ChevronRight size={12} className={isArabic ? "rotate-180" : ""} />
          <button
            onClick={() => router.push(`/marketplace?group=${encodeURIComponent(product.shop_group)}`)}
            className="hover:text-[#004643]"
          >
            {product.shop_group}
          </button>
          <ChevronRight size={12} className={isArabic ? "rotate-180" : ""} />
          <span className="text-[#4B4F4F] truncate">{product.title}</span>
        </nav>

        <div className="mt-5 grid md:grid-cols-2 gap-10">
          {/* ── Gallery ─────────────────────────────────────────────────── */}
          <div>
            <div className="relative aspect-square rounded-2xl overflow-hidden bg-[#F1F4F4] border border-[#E6EBEA]">
              {view === "3d" && modelPath ? (
                <ModelViewer
                  modelPath={modelPath}
                  size={catalogItem?.size || (variant?.width_cm && variant?.depth_cm && variant?.height_cm ? { w: Number(variant.width_cm), d: Number(variant.depth_cm), h: Number(variant.height_cm) } : undefined)}
                />
              ) : activeImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={activeImage} alt={product.title} className="w-full h-full object-cover transition-opacity duration-200" />
              ) : (
                <span className="w-full h-full flex items-center justify-center text-[#B3B9B9]">
                  <Box size={34} strokeWidth={1.1} />
                </span>
              )}
            </div>

            {/* Thumbnail strip for multiple images */}
            {images.length > 1 && (
              <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1">
                {images.map((imgUrl, idx) => {
                  const isSelected = selectedImageIdx === idx && view === "photos";
                  return (
                    <button
                      key={`${imgUrl}-${idx}`}
                      type="button"
                      onClick={() => {
                        setSelectedImageIdx(idx);
                        setView("photos");
                      }}
                      className={`relative w-14 h-14 rounded-xl overflow-hidden flex-shrink-0 border-2 transition-all ${
                        isSelected
                          ? "border-[#004643] shadow-sm ring-1 ring-[#004643] opacity-100"
                          : "border-transparent opacity-60 hover:opacity-100 hover:border-[#D5DBDA]"
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imgUrl} alt={`${product.title} ${idx + 1}`} className="w-full h-full object-cover" />
                    </button>
                  );
                })}
              </div>
            )}

            {has3d && (
              <div className="mt-3 flex items-center gap-2">
                {([
                  { k: "photos" as const, l: t.photos, icon: null },
                  { k: "3d" as const, l: t.view3d, icon: <Rotate3d size={12} /> },
                ]).map(v => (
                  <button
                    key={v.k}
                    onClick={() => setView(v.k)}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-[12px] transition-colors
                      ${view === v.k
                        ? "bg-[#F3FEFD] border-[#87DDD7] text-[#004643] font-medium"
                        : "bg-white border-[#D5DBDA] text-[#343837] hover:bg-[#F1F4F4]"}`}
                  >
                    {v.icon}{v.l}
                  </button>
                ))}
                {customModelUrl && (
                  <span className="ms-auto">
                    <ViewInAR glbUrl={customModelUrl} title={product.title} sizeCm={sizeCm} arabic={isArabic} />
                  </span>
                )}
                {view === "3d" && (
                  <span className="text-[11px] text-[#8E9493]">
                    {catalogItem ? `${catalogItem.name} · ${num(catalogItem.size.w)}×${num(catalogItem.size.d)}×${num(catalogItem.size.h)} cm` : "Drag to rotate · Scroll to zoom"}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* ── Detail ──────────────────────────────────────────────────── */}
          <div className="flex flex-col">
            <button
              onClick={() => product.retailer && router.push(`/marketplace?retailer=${product.retailer.id}`)}
              className="self-start flex items-center gap-2 text-[12px] text-[#646968] hover:text-[#004643]"
            >
              {product.retailer?.logo_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={product.retailer.logo_url} alt="" className="h-6 w-6 rounded object-contain border border-[#EAEDEC] bg-white" />
              )}
              {product.retailer?.name}
            </button>

            <h1 className="mt-1 text-[27px] leading-tight text-[#101212]">{product.title}</h1>

            {dims && <span className="mt-1.5 text-[12px] text-[#8E9493]">{dims}</span>}

            <div className="mt-4 text-[24px] font-semibold text-[#004643]">
              {money(unitPrice)}
            </div>
            {(perMetre || perSqm || product.price_unit === "set") && (
              <span className="mt-0.5 text-[12px] text-[#8E9493]">
                {money(Number(variant?.price ?? product.from_price))}{" "}
                {perMetre ? (isArabic ? "لكل متر من العرض" : "per metre of width") : perSqm ? t.perSqm : t.perSet}
                {perSqm && priced?.ok && priced.area_m2 ? ` · ${num(priced.area_m2)} m²` : ""}
              </span>
            )}
            {product.price_unit === "set" && product.set_contents && (
              <span className="mt-0.5 text-[12px] text-[#646968]">{t.setContents}: {product.set_contents}</span>
            )}
            {moq > 1 && <span className="mt-0.5 text-[12px] text-[#646968]">{t.minOrderNote(num(moq))}</span>}

            {product.description && (
              <p className="mt-3 text-[13px] leading-relaxed text-[#4B4F4F]">{product.description}</p>
            )}

            <ProductCredentials product={product} arabic={language === "ar"} />

            {/* Finish */}
            {product.variants.length > 1 && (
              <div className="mt-6">
                <span className="text-[12px] text-[#646968]">
                  {t.finish}: <strong className="text-[#101212]">{variant?.color ?? "—"}</strong>
                </span>
                <div className="mt-2 flex items-center gap-2 flex-wrap">
                  {product.variants.map(v => (
                    <button
                      key={v.id}
                      onClick={() => { setVariantId(v.id); setQty(moq); }}
                      aria-pressed={v.id === variant?.id}
                      className={`px-3 py-1.5 rounded-full border text-[12px] transition-colors
                        ${v.id === variant?.id
                          ? "bg-[#F3FEFD] border-[#87DDD7] text-[#004643]"
                          : "bg-white border-[#D5DBDA] text-[#343837] hover:bg-[#F1F4F4]"}
                        ${v.stock_quantity === 0 ? "opacity-50" : ""}`}
                    >
                      {v.color ?? v.sku}
                      {Number(v.price) !== Number(product.from_price) && (
                        <span className="ms-1.5 text-[10.5px] text-[#8E9493]">{money(Number(v.price))}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(perMetre || perSqm || (product.options?.length ?? 0) > 0) && (
              <ProductConfigurator
                perMetre={perMetre}
                sqm={perSqm ? {
                  mode: sqmByArea ? "area" : "dimensions",
                  minHeight: hMin, maxHeight: hMax, height: height ?? hMin, onHeight: setHeightCm,
                  area: areaM2, onArea: setAreaM2, minArea: listing.min_area_m2 ?? null,
                } : undefined}
                minWidth={product.min_width_cm ?? 20}
                maxWidth={product.max_width_cm ?? 1500}
                width={width ?? 0}
                onWidth={setWidthCm}
                groups={product.options ?? []}
                picked={picked}
                onPick={(g, c) => setPicked(p => ({ ...p, [g]: c }))}
                money={money}
                num={num}
                arabic={isArabic}
              />
            )}

            {/* Quantity + actions */}
            <div className="mt-6 flex items-center gap-2.5 flex-wrap">
              <div className="flex items-center gap-1 px-1.5 py-1 rounded-full border border-[#D5DBDA] bg-[#F1F4F4]">
                <button
                  onClick={() => setQty(q => Math.max(moq, q - 1))}
                  aria-label="Decrease quantity"
                  className="w-7 h-7 flex items-center justify-center rounded-full text-[#004643] hover:bg-white"
                >
                  <Minus size={13} />
                </button>
                <span className="w-8 text-center text-[12.5px] font-medium text-[#101212]">{num(qty)}</span>
                <button
                  onClick={() => setQty(q => Math.min(Math.max(stock, 1), q + 1))}
                  aria-label="Increase quantity"
                  className="w-7 h-7 flex items-center justify-center rounded-full text-[#004643] hover:bg-white"
                >
                  <Plus size={13} />
                </button>
              </div>

              <button
                onClick={() => addToCart(qty)}
                disabled={stock === 0}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#004643] text-white text-[12.5px] font-medium hover:bg-[#003836] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ShoppingCart size={13} />
                {stock === 0 ? t.soldOut : t.addToCart}
              </button>

              <FavouriteButton fav={{ kind: "product", ref: product.id }} arabic={isArabic} />

              {stock > 0 && (
                <button
                  onClick={() => { addToCart(qty); router.push("/checkout"); }}
                  className="px-5 py-2.5 rounded-full border border-[#D5DBDA] bg-white text-[12.5px] font-medium text-[#004643] hover:bg-[#F1F4F4]"
                >
                  {t.buyNow}
                </button>
              )}
            </div>

            <span className="mt-2.5 flex items-center gap-1.5 text-[11.5px] text-[#646968]">
              <span className={`w-1.5 h-1.5 rounded-full ${stock === 0 ? "bg-[#812F28]" : stock <= LOW_STOCK ? "bg-[#812F28]" : "bg-[#28603A]"}`} />
              {stock === 0 ? t.soldOut : stock <= LOW_STOCK ? t.lowStock(stock) : t.inStock(stock)}
              {inCartQty > 0 && <span className="text-[#28603A]">· {num(inCartQty)} in cart</span>}
            </span>

            {/* Delivery + place in design */}
            <div className="mt-6 space-y-2.5">
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-[#E6EBEA] bg-[#FBFCFC]">
                <Truck size={15} className="mt-0.5 text-[#646968] shrink-0" />
                <span className="text-[12.5px]">
                  <span className="block text-[#101212] font-medium">{t.delivery}</span>
                  <span className="block mt-0.5 text-[#646968]">
                    {t.estimated}: {arrival} · {num(product.lead_time_days)} {t.days}
                  </span>
                </span>
              </div>

              {has3d && (
                <button
                  onClick={() => void placeInRoom()}
                  disabled={placing}
                  className="w-full disabled:opacity-60 flex items-center justify-between gap-3 p-3.5 rounded-xl border border-[#87DDD7] bg-[#F3FEFD] text-start hover:bg-[#e9fbfa] transition-colors"
                >
                  <span className="text-[12.5px]">
                    <span className="block font-medium text-[#004643]">{t.placeTitle}</span>
                    <span className="block mt-0.5 text-[#646968]">{t.placeSub(product.title)}</span>
                  </span>
                  <ArrowRight size={15} className={`text-[#004643] shrink-0 ${isArabic ? "rotate-180" : ""}`} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── Tabs ─────────────────────────────────────────────────────── */}
        <section className="mt-14">
          <div className="flex items-center gap-2 border-b border-[#E6EBEA]">
            {([
              { k: "details" as const, l: t.details },
              { k: "reviews" as const, l: t.reviews },
            ]).map(x => (
              <button
                key={x.k}
                onClick={() => setTab(x.k)}
                className={`px-3.5 py-2.5 text-[13px] border-b-2 -mb-px transition-colors
                  ${tab === x.k
                    ? "border-[#004643] text-[#004643] font-medium"
                    : "border-transparent text-[#8E9493] hover:text-[#4B4F4F]"}`}
              >
                {x.l}
              </button>
            ))}
          </div>

          {tab === "details" && (
            <div className="mt-5 max-w-[620px] divide-y divide-[#F1F4F4]">
              {[
                dims && { l: t.dimensions, v: dims },
                // made-to-measure guidance from the vendor; the factory confirms sizes
                sizeGuidance(product.size_ranges).length > 0 && { l: t.usualSizes, v: sizeGuidance(product.size_ranges).join(" · ") },
                product.size_note && { l: t.sizeNote, v: product.size_note },
                product.price_unit === "set" && product.set_contents && { l: t.setContents, v: product.set_contents },
                moq > 1 && { l: t.minOrder, v: `${num(moq)} ${t.pieces}` },
                packagingLine(product.packaging) && { l: t.packing, v: packagingLine(product.packaging)! },
                product.hs_code && { l: t.hsCode, v: product.hs_code },
                variant?.material && { l: t.material, v: variant.material },
                variant?.sku && { l: t.sku, v: variant.sku },
                { l: t.leadTime, v: `${num(product.lead_time_days)} ${t.days}` },
                product.retailer?.name && { l: t.vendor, v: product.retailer.name },
                { l: t.category, v: product.type_name ?? product.shop_group },
                ...Object.entries(product.specs_json ?? {})
                  .filter(([, v]) => typeof v === "string" || typeof v === "number")
                  .map(([k, v]) => ({ l: k.replace(/_/g, " "), v: String(v) })),
              ]
                .filter(Boolean)
                .map((row, i) => {
                  const r = row as { l: string; v: string };
                  return (
                    <div key={i} className="flex items-baseline justify-between gap-6 py-2.5">
                      <span className="text-[12.5px] text-[#8E9493] capitalize">{r.l}</span>
                      <span className="text-[12.5px] text-[#101212] text-end">{r.v}</span>
                    </div>
                  );
                })}
            </div>
          )}

          {tab === "reviews" && (
            <div className="mt-5 max-w-[620px]">
              {!product.reviews?.length ? (
                <p className="py-8 text-[12.5px] text-[#8E9493]">{t.noReviews}</p>
              ) : (
                <div className="divide-y divide-[#F1F4F4]">
                  {product.reviews.map(r => (
                    <div key={r.id} className="py-4">
                      <span className="text-[12.5px] font-medium text-[#101212]">
                        {r.user_name}
                        <span className="ms-2 font-normal text-[#8E9493]">
                          ★ {num(r.rating)} · {new Date(r.created_at).toLocaleDateString()}
                        </span>
                      </span>
                      {r.comment && (
                        <p className="mt-1 text-[12.5px] text-[#4B4F4F]">{r.comment}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* ── More from vendor ─────────────────────────────────────────── */}
        {more.length > 0 && product.retailer && (
          <section className="mt-14">
            <h2 className="text-[17px] font-medium text-[#101212]">
              {t.moreFrom(product.retailer.name)}
            </h2>
            <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
              {more.map(m => {
                const img = m.variants.find(v => v.images?.length)?.images?.[0];
                return (
                  <button
                    key={m.id}
                    onClick={() => router.push(`/marketplace/${m.id}${projectId ? `?project=${projectId}` : ""}`)}
                    className="text-start group"
                  >
                    <span className="block aspect-[4/3] rounded-xl overflow-hidden bg-[#F1F4F4] border border-[#E6EBEA]">
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={img} alt="" className="w-full h-full object-cover transition-transform group-hover:scale-[1.02]" />
                      ) : (
                        <span className="w-full h-full flex items-center justify-center text-[#B3B9B9]">
                          <Box size={22} strokeWidth={1.25} />
                        </span>
                      )}
                    </span>
                    <span className="mt-2 flex items-baseline justify-between gap-2">
                      <span className="text-[12.5px] text-[#101212] truncate">{m.title}</span>
                      <span className="shrink-0 text-[12.5px] font-semibold text-[#004643]">
                        {money(m.from_price)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default function ProductDetailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <ProductDetailInner />
    </Suspense>
  );
}