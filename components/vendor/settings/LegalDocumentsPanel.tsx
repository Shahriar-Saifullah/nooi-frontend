"use client";

/**
 * Legal documents, by the vendor's country (lib/vendor/country.ts): each
 * with its number, expiry date and real review status — checked by Nooi
 * staff, who is named with the date. Upload or replace a document here;
 * a new upload goes back to "Waiting for Nooi".
 */

import React, { useEffect, useRef, useState } from "react";
import { getVendorSettings, uploadVendorDocument, type DocStatus, type VendorDocument } from "@/lib/api/vendorSettings";

import { tr, useVendorLanguageStore, vendorDate } from "@/lib/i18n/vendor";

const STATUS: Record<DocStatus, { label: string; bg: string; fg: string }> = {
  approved: { label: "Checked by Nooi", bg: "#F4FFF6", fg: "#28603A" },
  pending: { label: "Waiting for Nooi", bg: "#FFFBF0", fg: "#8A5A00" },
  rejected: { label: "Needs a new upload", bg: "#FFF5F5", fg: "#A0483E" },
  expired: { label: "Expired", bg: "#FFF5F5", fg: "#A0483E" },
  missing: { label: "Not uploaded", bg: "#F1F4F4", fg: "#646968" },
};

const fmt = (iso: string | null) => vendorDate(iso);
const input: React.CSSProperties = { padding: "8px 10px", border: "1px solid #D5DBDA", borderRadius: "8px", fontSize: "13px", background: "#FFFFFF", color: "#101212", outline: "none", width: "100%" };

export default function LegalDocumentsPanel() {
  const zh = useVendorLanguageStore(st => st.lang) === "zh";
  const [docs, setDocs] = useState<VendorDocument[] | null>(null);
  const [validation, setValidation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    getVendorSettings().then(s => { setDocs(s.documents); setValidation(s.validation); })
      .catch(e => setError(e instanceof Error ? e.message : tr("Could not load your documents.")));
  }, []);

  if (error && !docs) return <p style={{ fontSize: "13px", color: "#B91C1C", padding: "16px 20px" }}>{tr(error)}</p>;
  if (!docs) return <p style={{ fontSize: "13px", color: "#646968", padding: "16px 20px" }}>{tr("Loading…")}</p>;

  return (
    <div>
      {docs.map((d, i) => {
        const st = STATUS[d.status];
        const soon = d.days_to_expiry !== null && d.days_to_expiry >= 0 && d.days_to_expiry <= 30;
        return (
          <div key={d.kind} style={{ padding: "16px 20px", borderTop: i ? "1px solid #F1F4F4" : "none" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <span style={{ flex: "1 1 240px", display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: "14px", fontWeight: 600, color: "#101212" }}>
                  {/* the reader's language first (client round 2, D6) */}
                  {zh && d.zh ? d.zh : d.label}
                  {d.zh ? <span style={{ fontWeight: 400, color: "#8E9493" }}> {zh ? d.label : d.zh}</span> : null}
                  {!d.required && !d.legacy && <span style={{ fontWeight: 400, color: "#8E9493" }}> ({tr("optional")})</span>}
                </span>
                <span style={{ fontSize: "12px", color: "#646968", marginTop: "2px" }}>
                  {[d.number && `${tr(d.number_label ?? "No.")} ${d.number}`, d.has_expiry && (d.expires_on ? `${tr("Expires")} ${fmt(d.expires_on)}` : d.status !== "missing" ? tr("Expiry date not given") : null), !d.has_expiry && d.status !== "missing" ? tr("No expiry") : null]
                    .filter(Boolean).join(" · ")}
                </span>
                {d.status === "approved" && d.reviewed_by_name && (
                  <span style={{ fontSize: "11.5px", color: "#8E9493", marginTop: "2px" }}>{tr("Checked by")} {d.reviewed_by_name}{d.reviewed_at ? ` · ${fmt(d.reviewed_at)}` : ""}</span>
                )}
                {d.status === "rejected" && d.review_note && (
                  <span style={{ fontSize: "12px", color: "#A0483E", marginTop: "2px" }}>{tr("Nooi:")} {d.review_note}</span>
                )}
                {soon && <span style={{ fontSize: "12px", color: "#8A5A00", marginTop: "2px" }}>{tr("Expires in {n} days: upload the renewed document.").replace("{n}", String(d.days_to_expiry))}</span>}
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: st.bg, color: st.fg, fontSize: "11px", fontWeight: 600, padding: "2px 8px", borderRadius: "999px" }}>
                <span style={{ width: "5px", height: "5px", borderRadius: "999px", background: st.fg }} />{tr(st.label)}
              </span>
              {!d.legacy && (
                <button type="button" onClick={() => setEditing(editing === d.kind ? null : d.kind)}
                  style={{ border: "1px solid #D5DBDA", background: "#FFFFFF", color: "#004643", borderRadius: "8px", padding: "6px 12px", fontSize: "12px", fontWeight: 600, cursor: "pointer" }}>
                  {d.status === "missing" ? tr("Upload") : tr("Replace")}
                </button>
              )}
            </div>
            {/* missing documents show their form straight away: file, number and expiry (D6) */}
            {(editing === d.kind || (d.status === "missing" && !d.legacy)) && <UploadForm doc={d} onDone={next => { setDocs(next); setEditing(null); }} />}
          </div>
        );
      })}
      <p style={{ margin: 0, padding: "12px 20px 16px", fontSize: "12px", color: "#646968", lineHeight: 1.5, borderTop: "1px solid #F1F4F4" }}>
        {tr(validation)} {tr("New uploads are usually checked within 2 working days. We remind you 30 days before a document expires.")}
      </p>
    </div>
  );
}

function UploadForm({ doc, onDone }: { doc: VendorDocument; onDone: (docs: VendorDocument[]) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [number, setNumber] = useState(doc.number ?? "");
  const [expires, setExpires] = useState(doc.expires_on ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async () => {
    const f = file.current?.files?.[0];
    if (!f) { setError(tr("Choose the file to upload.")); return; }
    setBusy(true); setError(null);
    try {
      const docs = await uploadVendorDocument(doc.kind, f, { number: number || undefined, expires_on: expires || undefined });
      setMessage(tr("Uploaded. Nooi will check it."));
      onDone(docs);
    } catch (e) { setError(e instanceof Error ? e.message : tr("Upload failed.")); }
    setBusy(false);
  };

  return (
    <div style={{ marginTop: "10px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px", alignItems: "end", background: "#FBFCFC", border: "1px solid #EAEDEC", borderRadius: "10px", padding: "12px" }}>
      <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", color: "#646968" }}>
        {tr("File (PDF, JPG or PNG, up to 10 MB)")}
        <input ref={file} type="file" accept=".pdf,.jpg,.jpeg,.png" style={{ fontSize: "12px" }} />
      </label>
      {doc.number_label && (
        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", color: "#646968" }}>
          {tr(doc.number_label)}{doc.number_hint ? ` (${tr(doc.number_hint)})` : ""}
          <input style={input} value={number} onChange={e => setNumber(e.target.value)} />
        </label>
      )}
      {doc.has_expiry && (
        <label style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", color: "#646968" }}>
          {tr("Expiry date (leave empty if it has none)")}
          <input style={input} type="date" value={expires} onChange={e => setExpires(e.target.value)} />
        </label>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
        <button type="button" onClick={submit} disabled={busy}
          style={{ background: "#004643", color: "#FFFFFF", border: "none", borderRadius: "8px", padding: "9px 14px", fontSize: "13px", fontWeight: 600, cursor: "pointer", opacity: busy ? 0.6 : 1 }}>
          {busy ? tr("Uploading…") : tr("Upload for review")}
        </button>
        {error && <span style={{ fontSize: "12px", color: "#B91C1C" }}>{tr(error)}</span>}
        {message && <span style={{ fontSize: "12px", color: "#28603A" }}>{message}</span>}
      </div>
    </div>
  );
}
