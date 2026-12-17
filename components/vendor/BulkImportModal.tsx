"use client";

/**
 * Import listings from Excel — components/vendor/BulkImportModal.tsx
 * ============================================================================
 * Client brief M18. The factory downloads our template, fills one row per
 * product, and chooses the file together with its photos. Every row is
 * checked here first (lib/listings/bulkImport); then the photos the rows use
 * are uploaded and the rows are created as drafts (POST /api/vendor/listings/
 * import). Drafts stay private until the factory sends them for review.
 */

import React, { useState } from "react";
import { checkRows, importTemplate, readTable, type ImportMsg, type ImportRow } from "@/lib/listings/bulkImport";
import { xlsx } from "@/lib/production/xlsx";
import type { Currency } from "@/lib/listings/fx";
import { uploadVendorAsset } from "@/components/vendor/StoreLogoField";
import { createClient } from "@/utils/supabase/client";
import { tr, useVendorLanguage } from "@/lib/i18n/vendor";

const say = (m: ImportMsg) => Object.entries(m.vars ?? {}).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), tr(m.msg));

type Result = { line: number; id?: string; title?: string; error?: string; skipped?: string };

export default function BulkImportModal({ currency, onClose, onImported }: { currency: Currency; onClose: () => void; onImported: (created: number) => void }) {
  useVendorLanguage();
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [table, setTable] = useState<string[][] | null>(null);
  const [confirmed, setConfirmed] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<Result[] | null>(null);

  const check = (t: string[][] | null, files: File[]) => {
    if (!t) return;
    const res = checkRows(t, { currency, photoNames: files.map(f => f.name) });
    setRows(res.rows);
    setProblem(res.problem ? say(res.problem) : null);
  };

  const downloadTemplate = () => {
    const blob = new Blob([xlsx(importTemplate()) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "Nooi-listing-import-template.xlsx";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const pickSheet = async (f: File | undefined) => {
    if (!f) return;
    setFileName(f.name); setResults(null); setConfirmed({});
    try {
      const t = await readTable({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
      setTable(t);
      check(t, photos);
    } catch (e) {
      setTable(null); setRows(null);
      setProblem(tr(e instanceof Error ? e.message : "Could not read the file."));
    }
  };
  const pickPhotos = (list: FileList | null) => {
    const files = [...(list ?? [])].filter(f => f.type.startsWith("image/") || /\.(jpe?g|png|webp|avif)$/i.test(f.name));
    const all = [...photos.filter(p => !files.some(f => f.name === p.name)), ...files];
    setPhotos(all);
    check(table, all);
  };

  const ready = (rows ?? []).filter(r => r.body && (!r.confirmSize || confirmed[r.line]));
  const withErrors = (rows ?? []).filter(r => !r.body).length;

  const run = async () => {
    if (!ready.length || busy) return;
    setResults(null);
    try {
      // upload each photo once, even when several rows use it
      const needed = [...new Set(ready.flatMap(r => r.photos))];
      const urls = new Map<string, string>();
      for (let i = 0; i < needed.length; i++) {
        setBusy(tr("Uploading photos {i} of {n}…").replace("{i}", String(i + 1)).replace("{n}", String(needed.length)));
        const file = photos.find(p => p.name === needed[i]);
        if (!file) continue;
        try { urls.set(needed[i], await uploadVendorAsset(file, "product_image")); } catch { /* the row is imported without it */ }
      }
      setBusy(tr("Creating {n} drafts…").replace("{n}", String(ready.length)));
      const payload = ready.map(r => ({
        line: r.line,
        body: { ...r.body, size_confirmed: !!r.confirmSize, images: r.photos.map(n => urls.get(n)).filter(Boolean) },
      }));
      let token: string | undefined;
      try { token = (await createClient().auth.getSession()).data.session?.access_token; } catch { /* cookie auth */ }
      const res = await fetch("/api/vendor/listings/import", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ rows: payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Import failed.");
      setResults(data.results as Result[]);
      if (data.created) onImported(data.created);
    } catch (e) {
      setProblem(tr(e instanceof Error ? e.message : "Import failed."));
    } finally {
      setBusy(null);
    }
  };

  const btn: React.CSSProperties = { border: "1px solid #D5DBDA", background: "#FFFFFF", borderRadius: "8px", padding: "8px 14px", fontSize: "13px", fontWeight: 600, color: "#343837", cursor: "pointer" };
  const primary: React.CSSProperties = { ...btn, background: "#004643", color: "#FFFFFF", border: "none" };
  const created = results?.filter(r => r.id).length ?? 0;

  return (
    <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, background: "rgba(16,18,18,0.45)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }}>
      <div style={{ background: "#FFFFFF", borderRadius: "14px", width: "min(980px, 100%)", maxHeight: "92vh", overflow: "auto", padding: "22px 24px", display: "flex", flexDirection: "column", gap: "16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 600, color: "#101212" }}>{tr("Import listings from Excel")}</h2>
            <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#646968" }}>
              {tr("Imported listings are saved as drafts. Only you see them until you send them for review.")}
            </p>
          </div>
          <button type="button" onClick={onClose} style={{ ...btn, padding: "6px 10px" }}>{tr("Close")}</button>
        </div>

        <ol style={{ margin: 0, paddingLeft: "18px", display: "grid", gap: "12px", fontSize: "13px", color: "#343837" }}>
          <li>
            {tr("Download the template and fill in one row per product.")}{" "}
            <button type="button" onClick={downloadTemplate} style={{ ...btn, marginLeft: "6px" }}>{tr("Download template")}</button>
          </li>
          <li>
            {tr("Choose the filled-in file (.xlsx or .csv).")}
            <div style={{ marginTop: "6px" }}>
              <input type="file" accept=".xlsx,.csv" onChange={e => void pickSheet(e.target.files?.[0])} />
              {fileName && <span style={{ marginLeft: "8px", color: "#646968" }}>{fileName}</span>}
            </div>
          </li>
          <li>
            {tr("Choose the photos named in the \"Photo files\" column (optional: you can add photos to each draft later).")}
            <div style={{ marginTop: "6px", display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
              <input type="file" accept="image/*" multiple onChange={e => pickPhotos(e.target.files)} />
              <span style={{ color: "#646968" }}>{tr("{n} photos chosen").replace("{n}", String(photos.length))}</span>
            </div>
          </li>
        </ol>

        {problem && <div style={{ background: "#FFF5F5", color: "#812F28", borderRadius: "8px", padding: "10px 12px", fontSize: "13px" }}>{problem}</div>}

        {rows && rows.length > 0 && !results && (
          <>
            <div style={{ fontSize: "13px", color: "#343837" }}>
              {tr("{ok} ready to import, {bad} with problems to fix in the file.").replace("{ok}", String(ready.length)).replace("{bad}", String(withErrors))}
            </div>
            <div style={{ border: "1px solid #EAEDEC", borderRadius: "10px", overflow: "auto", maxHeight: "42vh" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px" }}>
                <thead><tr style={{ background: "#F8FAFA", textAlign: "left", color: "#646968" }}>
                  <th style={{ padding: "8px 10px" }}>{tr("Row")}</th><th style={{ padding: "8px 10px" }}>{tr("Title")}</th>
                  <th style={{ padding: "8px 10px" }}>{tr("Photos")}</th><th style={{ padding: "8px 10px" }}>{tr("Check")}</th>
                </tr></thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.line} style={{ borderTop: "1px solid #F1F4F4", verticalAlign: "top" }}>
                      <td style={{ padding: "8px 10px", color: "#646968" }}>{r.line}</td>
                      <td style={{ padding: "8px 10px", fontWeight: 600, color: "#101212" }}>{r.title || "—"}</td>
                      <td style={{ padding: "8px 10px" }}>{r.photos.length}</td>
                      <td style={{ padding: "8px 10px" }}>
                        {r.errors.map((m, i) => <div key={`e${i}`} style={{ color: "#812F28" }}>✕ {say(m)}</div>)}
                        {!r.errors.length && !r.confirmSize && <div style={{ color: "#28603A" }}>✓ {tr("Ready")}</div>}
                        {r.confirmSize && !r.errors.length && (
                          <label style={{ display: "flex", gap: "6px", alignItems: "flex-start", color: "#8A5A00" }}>
                            <input type="checkbox" checked={!!confirmed[r.line]} onChange={e => setConfirmed(c => ({ ...c, [r.line]: e.target.checked }))} />
                            <span title={r.confirmSize}>{tr("Unusual size: did you mean millimetres?")} {tr("Tick if the size is right.")}</span>
                          </label>
                        )}
                        {r.warnings.map((m, i) => <div key={`w${i}`} style={{ color: "#8A5A00" }}>! {say(m)}</div>)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", alignItems: "center" }}>
              {busy && <span style={{ fontSize: "13px", color: "#646968" }}>{busy}</span>}
              <button type="button" disabled={!ready.length || !!busy} onClick={() => void run()} style={{ ...primary, opacity: !ready.length || busy ? 0.6 : 1 }}>
                {tr("Import {n} listings as drafts").replace("{n}", String(ready.length))}
              </button>
            </div>
          </>
        )}

        {results && (
          <div style={{ display: "grid", gap: "8px", fontSize: "13px" }}>
            <div style={{ background: "#F4FFF6", color: "#28603A", borderRadius: "8px", padding: "10px 12px" }}>
              {tr("{n} drafts created. Find them under Draft in Products: add photos where missing, then send them for review.").replace("{n}", String(created))}
            </div>
            {results.filter(r => !r.id).map(r => (
              <div key={r.line} style={{ color: r.skipped ? "#8A5A00" : "#812F28" }}>
                {tr("Row")} {r.line} ({r.title}): {tr(r.skipped || r.error || "")}
              </div>
            ))}
            <div style={{ display: "flex", justifyContent: "flex-end" }}><button type="button" onClick={onClose} style={primary}>{tr("Done")}</button></div>
          </div>
        )}
      </div>
    </div>
  );
}
