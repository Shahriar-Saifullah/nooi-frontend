"use client";

/**
 * A draft listing's actions — components/vendor/DraftActions.tsx
 * ============================================================================
 * Drafts come from the Excel import (M18). They are private to the factory
 * until sent for review, and need at least one photo to be sent.
 */

import React, { useState } from "react";
import { uploadVendorAsset } from "@/components/vendor/StoreLogoField";
import { createClient } from "@/utils/supabase/client";
import { tr } from "@/lib/i18n/vendor";

export async function patchListings(body: Record<string, unknown>) {
  let token: string | undefined;
  try { token = (await createClient().auth.getSession()).data.session?.access_token; } catch { /* cookie auth */ }
  const res = await fetch("/api/vendor/listings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || "Could not update the listing.");
  return data as { products: { id: string; status: string }[]; images?: string[] };
}

export default function DraftActions({ product, onChanged }: {
  product: { id: string; images: string[] };
  onChanged: (next: { images?: string[]; status?: "pending_review" }) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const addPhotos = async (list: FileList | null) => {
    const files = [...(list ?? [])].slice(0, 12);
    if (!files.length) return;
    setBusy(tr("Uploading photos…")); setError(null);
    try {
      const urls: string[] = [];
      for (const f of files) urls.push(await uploadVendorAsset(f, "product_image"));
      const res = await patchListings({ id: product.id, action: "photos", images: [...product.images, ...urls] });
      onChanged({ images: res.images ?? [...product.images, ...urls] });
    } catch (e) {
      setError(tr(e instanceof Error ? e.message : "Upload failed."));
    } finally { setBusy(null); }
  };
  const submit = async () => {
    setBusy(tr("Sending…")); setError(null);
    try {
      await patchListings({ id: product.id, action: "submit" });
      onChanged({ status: "pending_review" });
    } catch (e) {
      setError(tr(e instanceof Error ? e.message : "Could not update the listing."));
    } finally { setBusy(null); }
  };

  const btn: React.CSSProperties = { border: "1px solid #D5DBDA", background: "#FFFFFF", borderRadius: "8px", padding: "6px 12px", fontSize: "12px", fontWeight: 600, color: "#004643", cursor: "pointer" };
  return (
    <div style={{ margin: "0 20px 12px 68px", padding: "10px 12px", borderRadius: "8px", fontSize: "12.5px", background: "#F8FAFC", color: "#343837", display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
      <span>
        {tr("Draft: only you can see it.")}{" "}
        {product.images.length
          ? tr("{n} photos.").replace("{n}", String(product.images.length))
          : <b style={{ color: "#8A5A00" }}>{tr("Add at least one photo before sending it for review.")}</b>}
      </span>
      <label style={{ ...btn, display: "inline-block" }}>
        {tr("Add photos")}
        <input type="file" accept="image/*" multiple hidden onChange={e => void addPhotos(e.target.files)} />
      </label>
      <button type="button" disabled={!!busy || !product.images.length} onClick={() => void submit()}
        style={{ ...btn, background: product.images.length ? "#004643" : "#C9D1D0", color: "#FFFFFF", border: "none", cursor: product.images.length ? "pointer" : "not-allowed" }}>
        {tr("Send for review")}
      </button>
      {busy && <span style={{ color: "#646968" }}>{busy}</span>}
      {error && <span style={{ color: "#812F28" }}>{error}</span>}
    </div>
  );
}
