"use client";

/**
 * In the vendor's order drawer, for factories: the ready date (editable; the
 * customer is told when it changes), production photos, and — for factories
 * outside Saudi Arabia — "Hand over to Nooi" in place of a tracking number.
 * Backend: controllers/factoryOrder.controller.ts.
 */

import React, { useEffect, useRef, useState } from "react";
import { tr } from "@/lib/i18n/vendor";
import {
  getFactoryOrder, recordHandover, setReadyDate, uploadProductionPhoto, type FactoryOrderInfo,
} from "@/lib/api/factoryOrder";

const box: React.CSSProperties = { display: "flex", flexDirection: "column", gap: "10px", background: "#F8FAF9", border: "1px solid #EAEDEC", borderRadius: "10px", padding: "14px" };
const input: React.CSSProperties = { padding: "8px 10px", border: "1px solid #D5DBDA", borderRadius: "8px", fontSize: "13px", outline: "none", background: "#FFFFFF", width: "100%" };
const label: React.CSSProperties = { display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", color: "#4B4F4F" };
const btn: React.CSSProperties = { background: "#004643", color: "#FFFFFF", border: "none", borderRadius: "8px", padding: "9px 14px", fontSize: "13px", fontWeight: 600, cursor: "pointer" };
const today = () => new Date().toISOString().slice(0, 10);

export default function FactoryProgressPanel({ shipmentId, ready, onHandedOver }: {
  shipmentId: string;
  /** the order is at "Ready" — handover is the next step */
  ready: boolean;
  onHandedOver: () => void;
}) {
  const [info, setInfo] = useState<FactoryOrderInfo | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState<"date" | "photo" | "handover" | null>(null);
  const [date, setDate] = useState("");
  const [h, setH] = useState({ date: today(), place: "", received_by: "", reference: "", packages: "", note: "" });
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    getFactoryOrder(shipmentId)
      .then(d => { if (alive) { setInfo(d); setDate(d.ready_date ?? ""); } })
      .catch(e => { if (alive) setErr(e.message); });
    return () => { alive = false; };
  }, [shipmentId]);

  if (err && !info) return <div style={{ fontSize: "12px", color: "#812F28" }}>{err}</div>;
  if (!info) return null;

  const run = async (kind: "date" | "photo" | "handover", fn: () => Promise<void>) => {
    setBusy(kind); setErr(""); setMsg("");
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : "Something went wrong."); }
    setBusy(null);
  };

  const saveDate = () => run("date", async () => {
    const r = await setReadyDate(shipmentId, date || null);
    setInfo({ ...info, ready_date: r.ready_date });
    setMsg(r.ready_date ? tr("Ready date saved. The customer has been told.") : tr("Ready date cleared."));
  });

  const addPhotos = (files: FileList | null) => run("photo", async () => {
    let photos = info.photos;
    for (const f of Array.from(files ?? [])) photos = await uploadProductionPhoto(shipmentId, f);
    const fresh = await getFactoryOrder(shipmentId); // signed links for the new photos
    setInfo({ ...fresh, photos: fresh.photos.length ? fresh.photos : photos });
    setMsg(tr("Photos added. Nooi can see them."));
    if (fileRef.current) fileRef.current.value = "";
  });

  const handOver = () => run("handover", async () => {
    const r = await recordHandover(shipmentId, {
      date: h.date, place: h.place, received_by: h.received_by || undefined, reference: h.reference || undefined,
      packages: h.packages ? Number(h.packages) : null, note: h.note || undefined,
    });
    setInfo({ ...info, handover: r.handover, can_hand_over: false, shipment_status: r.shipment_status });
    onHandedOver();
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      {info.terms?.incoterm && (
        <div style={{ ...box, flexDirection: "row", alignItems: "center", gap: "8px", padding: "10px 14px" }}>
          <span style={{ fontSize: "12px", color: "#646968" }}>{tr("Handover terms")}</span>
          <strong style={{ fontSize: "13px", color: "#101212" }}>
            {info.terms.incoterm}{info.terms.incoterm === "FOB" && info.terms.port ? ` · ${tr(info.terms.port)}` : ""}{info.terms.city ? ` · ${tr("Ships from")} ${info.terms.city}` : ""}
          </strong>
        </div>
      )}
      <div style={box}>
        <div style={{ fontSize: "13px", fontWeight: 600, color: "#101212" }}>{tr("Ready date")}</div>
        <div style={{ display: "flex", gap: "8px" }}>
          <input type="date" min={today()} value={date} onChange={e => setDate(e.target.value)} style={input} aria-label="Ready date" />
          <button type="button" style={{ ...btn, opacity: busy ? 0.6 : 1 }} disabled={!!busy || date === (info.ready_date ?? "")} onClick={saveDate}>
            {busy === "date" ? tr("Saving…") : tr("Save")}
          </button>
        </div>
        <span style={{ fontSize: "11.5px", color: "#646968" }}>{tr("When the piece will be finished. The customer is told each time it changes.")}</span>
      </div>

      <div style={box}>
        <div style={{ fontSize: "13px", fontWeight: 600, color: "#101212" }}>Production photos ({info.photos.length})</div>
        {info.photos.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "6px" }}>
            {info.photos.map(p => (
              <a key={p.path} href={p.url ?? undefined} target="_blank" rel="noopener noreferrer" title={p.stage ? `During: ${p.stage}` : undefined}
                style={{ aspectRatio: "1", borderRadius: "6px", background: p.url ? `#EAEDEC url("${p.url}") center/cover` : "#EAEDEC", display: "block" }} />
            ))}
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple hidden onChange={e => addPhotos(e.target.files)} />
        <button type="button" onClick={() => fileRef.current?.click()} disabled={!!busy}
          style={{ ...btn, background: "#FFFFFF", color: "#004643", border: "1px solid #D5DBDA", alignSelf: "flex-start" }}>
          {busy === "photo" ? tr("Uploading…") : tr("Add photos")}
        </button>
        <span style={{ fontSize: "11.5px", color: "#646968" }}>{tr("Photos of the piece being made and before packing. Nooi checks them before collecting it.")}</span>
      </div>

      {info.handover_mode && info.handover && (
        <div style={{ ...box, background: "#F4FFF6", borderColor: "#BFE5C9" }}>
          <div style={{ fontSize: "13px", fontWeight: 600, color: "#124525" }}>{tr("Handed over to Nooi")}</div>
          <span style={{ fontSize: "12.5px", color: "#124525" }}>
            {info.handover.date} at {info.handover.place}
            {info.handover.received_by ? ` · received by ${info.handover.received_by}` : ""}
            {info.handover.packages ? ` · ${info.handover.packages} packages` : ""}
            {info.handover.reference ? ` · ref. ${info.handover.reference}` : ""}
          </span>
          <span style={{ fontSize: "11.5px", color: "#437E54" }}>{tr("Nooi ships it on to the customer. Your part of this order is done.")}</span>
        </div>
      )}

      {info.handover_mode && !info.handover && info.can_hand_over && ready && (
        <div style={box}>
          <div style={{ fontSize: "13px", fontWeight: 600, color: "#101212" }}>{tr("Hand over to Nooi")}</div>
          <span style={{ fontSize: "11.5px", color: "#646968" }}>{tr("Record when Nooi or its forwarder collected the goods. No tracking number needed: Nooi ships it to Saudi Arabia.")}</span>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
            <label style={label}>{tr("Date")}<input type="date" max={today()} value={h.date} onChange={e => setH({ ...h, date: e.target.value })} style={input} /></label>
            <label style={label}>{tr("Packages")}<input inputMode="numeric" value={h.packages} onChange={e => setH({ ...h, packages: e.target.value.replace(/\D/g, "") })} style={input} /></label>
          </div>
          <label style={label}>Where (warehouse, port or forwarder)<input value={h.place} onChange={e => setH({ ...h, place: e.target.value })} placeholder={tr("e.g. Foshan, forwarder's warehouse")} style={input} /></label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
            <label style={label}>{tr("Received by")}<input value={h.received_by} onChange={e => setH({ ...h, received_by: e.target.value })} style={input} /></label>
            <label style={label}>{tr("Receipt / reference no.")}<input value={h.reference} onChange={e => setH({ ...h, reference: e.target.value })} style={input} /></label>
          </div>
          <label style={label}>Note (optional)<textarea rows={2} value={h.note} onChange={e => setH({ ...h, note: e.target.value })} style={{ ...input, resize: "vertical", fontFamily: "inherit" }} /></label>
          <button type="button" style={{ ...btn, opacity: busy ? 0.6 : 1 }} disabled={!!busy} onClick={handOver}>
            {busy === "handover" ? tr("Saving…") : tr("Confirm handover to Nooi")}
          </button>
        </div>
      )}

      {err && <div style={{ fontSize: "12px", color: "#812F28" }}>{err}</div>}
      {msg && <div style={{ fontSize: "12px", color: "#28603A" }}>{msg}</div>}
    </div>
  );
}
