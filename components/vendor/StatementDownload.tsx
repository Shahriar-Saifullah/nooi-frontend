"use client";

/**
 * "Download statement" on Payments: a CSV of the period's sales with Nooi's
 * commission and the net, in SAR and in the vendor's own currency at the rate
 * locked on each order (backend services/vendorStatement.ts).
 */

import React, { useState } from "react";
import { downloadStatement } from "@/lib/api/factoryOrder";

import { tr } from "@/lib/i18n/vendor";
const iso = (d: Date) => d.toISOString().slice(0, 10);

export default function StatementDownload() {
  const now = new Date();
  const [from, setFrom] = useState(iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))));
  const [to, setTo] = useState(iso(now));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const go = async () => {
    setBusy(true); setErr("");
    try { await downloadStatement(from, to); } catch (e) { setErr(e instanceof Error ? e.message : "Could not download."); }
    setBusy(false);
  };

  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-[12px] text-[#646968]">{tr("From")}
        <input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} className="rounded-lg border border-[#D5DBDA] px-2.5 py-1.5 text-[13px]" />
      </label>
      <label className="flex flex-col gap-1 text-[12px] text-[#646968]">{tr("To")}
        <input type="date" value={to} min={from} max={iso(now)} onChange={e => setTo(e.target.value)} className="rounded-lg border border-[#D5DBDA] px-2.5 py-1.5 text-[13px]" />
      </label>
      <button type="button" onClick={go} disabled={busy}
        className="rounded-full border border-[#D5DBDA] bg-white px-4 py-2 text-[12.5px] font-medium text-[#004643] hover:bg-[#F1F4F4] disabled:opacity-60">
        {busy ? tr("Preparing…") : tr("Download statement (CSV)")}
      </button>
      <span className="basis-full text-[11.5px] text-[#8E9493]">Each sale with Nooi&apos;s commission and what you receive, in SAR and in your currency at the rate fixed when the order was placed.</span>
      {err && <span className="basis-full text-[12px] text-[#812F28]">{err}</span>}
    </div>
  );
}
