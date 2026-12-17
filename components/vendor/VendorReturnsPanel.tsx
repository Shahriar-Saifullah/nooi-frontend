"use client";

/**
 * Vendor → Returns: what a factory does on a return, who pays to send it
 * back (Nooi's rule from admin Settings), and each claim with its status.
 * The vendor adds its side once, before Nooi decides.
 */

import React, { useEffect, useState } from "react";
import { getVendorReturns, respondToClaim, type VendorClaim, type VendorReturns } from "@/lib/api/vendorReturns";

import { tr, useVendorLanguageStore, vendorDate } from "@/lib/i18n/vendor";
const TONE: Record<string, { bg: string; fg: string }> = {
  requested: { bg: "#FFFBF2", fg: "#563D00" },
  refunding: { bg: "#F0FFFE", fg: "#004743" },
  refunded: { bg: "#FFFAF9", fg: "#812F28" },
  declined: { bg: "#F1F4F4", fg: "#343837" },
};
const day = (iso: string) => vendorDate(iso);

function Claim({ c, onResponded }: { c: VendorClaim; onResponded: (c: VendorClaim) => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const tone = TONE[c.status] ?? TONE.declined;
  const send = async () => {
    setBusy(true); setErr("");
    try {
      const r = await respondToClaim(c.id, note.trim());
      onResponded({ ...c, vendor_response: r.vendor_response, can_respond: false });
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not send."); }
    setBusy(false);
  };
  return (
    <div style={{ border: "1px solid #EAEDEC", borderRadius: "10px", padding: "14px 16px", display: "flex", flexDirection: "column", gap: "8px", background: "#FFFFFF" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: "14px", fontWeight: 600, color: "#101212" }}>{c.item} × {c.quantity}</span>
          <span style={{ fontSize: "12px", color: "#8E9493" }}>{tr("Order")} {c.order_number ?? "—"} · {tr("claim opened")} {day(c.created_at)}</span>
        </div>
        <span style={{ alignSelf: "flex-start", background: tone.bg, color: tone.fg, fontSize: "11.5px", fontWeight: 600, padding: "3px 9px", borderRadius: "999px" }}>{tr(c.status_label)}</span>
      </div>
      <div style={{ fontSize: "13px", color: "#343837" }}><strong>{tr("Shopper:")}</strong> {c.reason}</div>
      {c.photos.length > 0 && (
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          {c.photos.map(u => <a key={u} href={u} target="_blank" rel="noopener noreferrer" style={{ width: 64, height: 64, borderRadius: 6, background: `#EAEDEC url("${u}") center/cover`, display: "block" }} />)}
        </div>
      )}
      <span style={{ fontSize: "12px", color: "#646968" }}>{tr(c.status_note)}</span>
      {c.decision_note && <div style={{ fontSize: "12.5px", color: "#343837" }}><strong>{tr("Nooi:")}</strong> {c.decision_note}{c.decided_at ? ` (${day(c.decided_at)})` : ""}</div>}
      {c.vendor_response && <div style={{ fontSize: "12.5px", color: "#124525", background: "#F4FFF6", borderRadius: "8px", padding: "8px 10px" }}><strong>{tr("Your side:")}</strong> {c.vendor_response.note}</div>}
      {c.can_respond && (
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <textarea rows={3} value={note} onChange={e => { setNote(e.target.value); setErr(""); }}
            placeholder={tr("What you see in the photos, and anything Nooi should know (quality-check photos, packing, what you can offer).")}
            style={{ padding: "9px 10px", border: "1px solid #D5DBDA", borderRadius: "8px", fontSize: "13px", resize: "vertical", fontFamily: "inherit" }} />
          <button type="button" disabled={busy || note.trim().length < 10} onClick={send}
            style={{ alignSelf: "flex-start", background: "#004643", color: "#FFFFFF", border: "none", borderRadius: "8px", padding: "8px 14px", fontSize: "13px", fontWeight: 600, cursor: "pointer", opacity: busy || note.trim().length < 10 ? 0.5 : 1 }}>
            {busy ? tr("Sending…") : tr("Send your side to Nooi")}
          </button>
          {err && <span style={{ fontSize: "12px", color: "#812F28" }}>{tr(err)}</span>}
        </div>
      )}
    </div>
  );
}

export default function VendorReturnsPanel() {
  const zh = useVendorLanguageStore(st => st.lang) === "zh";
  const [data, setData] = useState<VendorReturns | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let alive = true;
    getVendorReturns().then(d => { if (alive) setData(d); }).catch(e => { if (alive) setErr(e.message); });
    return () => { alive = false; };
  }, []);

  const open = data?.claims.filter(c => c.status === "requested" || c.status === "refunding") ?? [];
  const closed = data?.claims.filter(c => !(c.status === "requested" || c.status === "refunding")) ?? [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px", maxWidth: "860px" }}>
      <div>
        <h1 style={{ fontSize: "24px", fontWeight: 600, margin: 0, color: "#101212" }}>{tr("Returns")}</h1>
        <p style={{ margin: "2px 0 0", color: "#646968", fontSize: "14px" }}>{tr("Shopper claims on your items. Returns are per item, not per order. Nooi decides each claim.")}</p>
      </div>

      {data && (
        <div style={{ border: "1px solid #EAEDEC", borderRadius: "12px", padding: "16px 18px", background: "#FBFCFC", display: "flex", flexDirection: "column", gap: "10px" }}>
          <div style={{ fontSize: "14px", fontWeight: 600, color: "#101212" }}>{tr("What happens on a return")}</div>
          <ol style={{ margin: 0, paddingInlineStart: "18px", display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px", color: "#343837", lineHeight: 1.5 }}>
            {(zh && data.rules.steps_zh?.length ? data.rules.steps_zh : data.rules.steps).map((s, i) => <li key={i}>{s}</li>)}
          </ol>
          <div style={{ fontSize: "13px", color: "#343837", borderTop: "1px solid #EAEDEC", paddingTop: "10px" }}>
            <strong>{tr("Return shipping:")}</strong> {(zh && data.rules.return_shipping_zh) || data.rules.return_shipping}
          </div>
        </div>
      )}

      {err && <div style={{ fontSize: "13px", color: "#812F28" }}>{tr(err)}</div>}
      {data && data.claims.length === 0 && (
        <div style={{ border: "1px dashed #D5DBDA", borderRadius: "12px", padding: "40px 20px", textAlign: "center", color: "#646968", fontSize: "13px" }}>{tr("No claims on your items.")}</div>
      )}
      {open.length > 0 && <div style={{ fontSize: "13px", fontWeight: 600, color: "#101212" }}>{tr("Open")} ({open.length})</div>}
      {open.map(c => <Claim key={c.id} c={c} onResponded={n => setData(d => d && { ...d, claims: d.claims.map(x => x.id === n.id ? n : x) })} />)}
      {closed.length > 0 && <div style={{ fontSize: "13px", fontWeight: 600, color: "#101212", marginTop: "6px" }}>{tr("Closed")} ({closed.length})</div>}
      {closed.map(c => <Claim key={c.id} c={c} onResponded={() => undefined} />)}
    </div>
  );
}
