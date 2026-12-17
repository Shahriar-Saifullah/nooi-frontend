"use client";

/**
 * "Change price" on a live product. The new price applies to new orders at
 * once; orders already placed keep theirs; Nooi is alerted when it moves by
 * more than 15% (lib/listings/priceChange, app/api/vendor/listings PATCH).
 */

import React, { useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { bigPriceChange, priceChangePercent, PRICE_ALERT } from "@/lib/listings/priceChange";

import { tr } from "@/lib/i18n/vendor";
export default function PriceChangeField({ productId, price, currency = "SAR", onChanged }: { productId: string; price: number; /** the listing's currency label */ currency?: string; onChanged: (price: number) => void }) {
  const [value, setValue] = useState(String(price));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const next = parseFloat(value);
  const valid = next > 0 && next !== price;

  const save = async () => {
    if (!valid) return;
    setBusy(true); setMsg(null);
    try {
      const { data: { session } } = await createClient().auth.getSession();
      const res = await fetch("/api/vendor/listings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ action: "edit", id: productId, price: next }),
      });
      const j = await res.json();
      if (!j.success) throw new Error(j.error || tr("Could not change the price."));
      setMsg({ ok: true, text: j.message || tr("Saved") });
      onChanged(next);
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not change the price." }); }
    setBusy(false);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
      <div style={{ fontSize: "13px", fontWeight: 600, color: "#101212" }}>{tr("Price")} ({currency})</div>
      <div style={{ display: "flex", gap: "8px" }}>
        <input inputMode="decimal" value={value} onChange={e => { setValue(e.target.value); setMsg(null); }}
          style={{ flex: 1, padding: "9px 12px", border: "1px solid #D5DBDA", borderRadius: "8px", fontSize: "14px", outline: "none" }} />
        <button type="button" onClick={save} disabled={!valid || busy}
          style={{ background: "#004643", color: "#FFFFFF", border: "none", borderRadius: "8px", padding: "9px 14px", fontSize: "13px", fontWeight: 600, cursor: "pointer", opacity: !valid || busy ? 0.5 : 1 }}>
          {busy ? tr("Saving…") : tr("Change price")}
        </button>
      </div>
      <span style={{ fontSize: "12px", color: "#646968", lineHeight: 1.5 }}>
        Applies to new orders straight away; orders already placed keep their price.
        {valid && bigPriceChange(price, next) ? ` This is ${priceChangePercent(price, next)}: over ${PRICE_ALERT * 100}%, so Nooi will be told.` : ""}
      </span>
      {msg && <span style={{ fontSize: "12px", color: msg.ok ? "#28603A" : "#B91C1C" }}>{msg.text}</span>}
    </div>
  );
}
