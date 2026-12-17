"use client";

/**
 * Store profile — where the vendor is and how goods leave them.
 *   Saudi vendors: the regions they deliver to.
 *   Everyone else (e.g. factories in China): the city and port they ship
 *   from, and the handover terms — FOB (we take over at the port) or EXW
 *   (we collect from the factory).
 * Fulfilment type and country change through Nooi (open orders depend on
 * them), with a "Request change" button that opens a support ticket.
 */

import React, { useEffect, useState } from "react";
import { getVendorSettings, saveVendorShipping, type VendorSettings } from "@/lib/api/vendorSettings";
import { createTicket } from "@/lib/api/support";

import { tr } from "@/lib/i18n/vendor";

const box: React.CSSProperties = { padding: "10px 14px", border: "1px solid #D5DBDA", borderRadius: "8px", fontSize: "14px", background: "#FFFFFF", color: "#101212", outline: "none", width: "100%" };
const lbl: React.CSSProperties = { display: "flex", flexDirection: "column", gap: "4px", fontSize: "13px", fontWeight: 500, color: "#343837" };
const chip = (on: boolean): React.CSSProperties => ({
  border: `1px solid ${on ? "#004643" : "#D5DBDA"}`, background: on ? "#F3FEFD" : "#FFFFFF", color: on ? "#004643" : "#4B4F4F",
  borderRadius: "999px", padding: "4px 12px", fontSize: "13px", cursor: "pointer",
});

// one line under each option, always shown (client round 2, D5)
const INCOTERM_HELP: Record<string, string> = {
  FOB: "FOB (Free on Board): you deliver the goods to the port and clear export. Nooi pays the sea freight from there.",
  EXW: "EXW (Ex Works): Nooi collects at your factory gate. You only pack and hand over.",
};

/** The main export ports for furniture from China, plus "Other". */
export const CHINA_PORTS = ["Shenzhen (Yantian)", "Guangzhou (Nansha)", "Shanghai", "Ningbo", "Qingdao", "Xiamen"];

/** Shipping details are complete: delivery regions (Saudi), or city, port and FOB / EXW (others). */
export function shippingComplete(s: Pick<VendorSettings, "saudi" | "shipping">): boolean {
  const { city, port } = s.shipping.ships_from;
  return s.saudi
    ? s.shipping.delivery_regions.length > 0
    : Boolean(city?.trim() && s.shipping.incoterm && (s.shipping.incoterm === "EXW" || port?.trim()));
}

export default function StoreShippingSettings({ fulfillmentLabel, onSaved }: { fulfillmentLabel: string; onSaved?: (complete: boolean) => void }) {
  const [s, setS] = useState<VendorSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [regions, setRegions] = useState<string[]>([]);
  const [city, setCity] = useState("");
  const [port, setPort] = useState("");
  const [incoterm, setIncoterm] = useState<"FOB" | "EXW" | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [asking, setAsking] = useState<null | "fulfilment" | "country">(null);
  const [ask, setAsk] = useState("");
  const [askDone, setAskDone] = useState<string | null>(null);

  useEffect(() => {
    getVendorSettings().then(d => {
      setS(d);
      setRegions(d.shipping.delivery_regions);
      setCity(d.shipping.ships_from.city); setPort(d.shipping.ships_from.port); setIncoterm(d.shipping.incoterm);
    }).catch(e => setError(e instanceof Error ? e.message : "Could not load your settings."));
  }, []);

  const save = async () => {
    if (!s) return;
    setSaving(true); setError(null); setSaved(false);
    try {
      await saveVendorShipping(s.saudi ? { delivery_regions: regions } : { ships_from: { city, port: port.trim() }, incoterm });
      setSaved(true);
      onSaved?.(shippingComplete({ saudi: s.saudi, shipping: { ...s.shipping, delivery_regions: regions, ships_from: { city, port }, incoterm } }));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save."); }
    setSaving(false);
  };

  const sendRequest = async () => {
    if (ask.trim().length < 3) return;
    const subject = asking === "country" ? tr("Change of country") : tr("Change of fulfilment type");
    const r = await createTicket({ subject, category: "account", body: ask.trim() });
    if (r.success) { setAskDone(`Sent to Nooi as ticket #${r.data.ticket.number}. We'll reply in Support.`); setAsking(null); setAsk(""); }
    else setError(typeof r.error === "string" ? r.error : "Could not send the request.");
  };

  const requestButton = (what: "fulfilment" | "country") => (
    <button type="button" onClick={() => { setAsking(what); setAskDone(null); }}
      style={{ border: "1px solid #D5DBDA", background: "#FFFFFF", color: "#004643", borderRadius: "8px", padding: "6px 12px", fontSize: "12px", fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>
      {tr("Request change")}
    </button>
  );

  if (error && !s) return <p style={{ fontSize: "13px", color: "#B91C1C" }}>{tr(error)}</p>;
  if (!s) return <p style={{ fontSize: "13px", color: "#646968" }}>{tr("Loading…")}</p>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div style={lbl}>
        {tr("Country")}
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <div style={{ ...box, background: "#FBFCFC", color: "#4B4F4F", border: "1px solid #EAEDEC" }}>{s.country}</div>
          {requestButton("country")}
        </div>
      </div>

      <div style={lbl}>
        {tr("Fulfilment type")}
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <div style={{ ...box, background: "#FBFCFC", color: "#4B4F4F", border: "1px solid #EAEDEC" }}>{fulfillmentLabel}</div>
          {requestButton("fulfilment")}
        </div>
        <span style={{ fontSize: "12px", fontWeight: 400, color: "#646968" }}>{tr("Changes go through Nooi because they affect open orders.")}</span>
      </div>

      {asking && (
        <div style={{ display: "flex", flexDirection: "column", gap: "6px", border: "1px solid #EAEDEC", borderRadius: "10px", padding: "12px" }}>
          <span style={{ fontSize: "13px", fontWeight: 600, color: "#101212" }}>{asking === "country" ? tr("Change of country") : tr("Change of fulfilment type")}</span>
          <textarea rows={3} value={ask} onChange={e => setAsk(e.target.value)} style={{ ...box, resize: "vertical" }}
            placeholder={asking === "country" ? tr("Which country, and why (e.g. we moved production to …)") : tr("Which type you need (factory, warehouse, dropship, studio) and why")} />
          <div style={{ display: "flex", gap: "8px" }}>
            <button type="button" onClick={sendRequest} disabled={ask.trim().length < 3}
              style={{ background: "#004643", color: "#FFFFFF", border: "none", borderRadius: "8px", padding: "8px 14px", fontSize: "13px", fontWeight: 600, cursor: "pointer", opacity: ask.trim().length < 3 ? 0.5 : 1 }}>
              {tr("Send to Nooi")}
            </button>
            <button type="button" onClick={() => setAsking(null)} style={{ background: "none", border: "none", color: "#646968", fontSize: "13px", cursor: "pointer" }}>{tr("Cancel")}</button>
          </div>
        </div>
      )}
      {askDone && <span style={{ fontSize: "12.5px", color: "#28603A" }}>{askDone}</span>}

      {s.saudi ? (
        <div style={{ ...lbl, gap: "8px" }}>
          {tr("Delivery regions")}
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {s.shipping.region_choices.map(r => {
              const on = regions.includes(r);
              return (
                <button key={r} type="button" aria-pressed={on} style={chip(on)}
                  onClick={() => { setSaved(false); setRegions(on ? regions.filter(x => x !== r) : [...regions, r]); }}>
                  {r}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "10px" }}>
            <label style={lbl}>
              {tr("Ships from (city)")} *
              <input style={box} value={city} onChange={e => { setCity(e.target.value); setSaved(false); }} placeholder={tr("e.g. Foshan")} />
            </label>
            <label style={lbl}>
              {tr("Port")}{incoterm !== "EXW" ? " *" : ""}
              <select style={box} value={CHINA_PORTS.includes(port) ? port : port ? "other" : ""}
                onChange={e => { setPort(e.target.value === "other" ? " " : e.target.value); setSaved(false); }}>
                <option value="">{tr("Choose a port")}</option>
                {CHINA_PORTS.map(p => <option key={p} value={p}>{tr(p)}</option>)}
                <option value="other">{tr("Other")}</option>
              </select>
              {port && !CHINA_PORTS.includes(port) && (
                <input style={{ ...box, marginTop: "6px" }} value={port.trim()} onChange={e => { setPort(e.target.value || " "); setSaved(false); }} placeholder={tr("Port name")} />
              )}
            </label>
          </div>
          <div style={{ ...lbl, gap: "8px" }}>
            {tr("Handover terms")} *
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "8px" }}>
              {s.shipping.incoterms.map(t => (
                <button key={t} type="button" aria-pressed={incoterm === t} onClick={() => { setIncoterm(t); setSaved(false); }}
                  style={{ textAlign: "start", border: `1.5px solid ${incoterm === t ? "#004643" : "#D5DBDA"}`, background: incoterm === t ? "#F3FEFD" : "#FFFFFF", borderRadius: "10px", padding: "10px 12px", cursor: "pointer" }}>
                  <span style={{ display: "block", fontSize: "14px", fontWeight: 600, color: "#101212" }}>{incoterm === t ? "● " : "○ "}{t}</span>
                  <span style={{ display: "block", fontSize: "12px", fontWeight: 400, color: "#646968", lineHeight: 1.5, marginTop: "2px" }}>{tr(INCOTERM_HELP[t])}</span>
                </button>
              ))}
            </div>
            <span style={{ fontSize: "12px", fontWeight: 400, color: "#8A5A00" }}>{tr("Required before your listings can go live. Your terms and port are shown on every order you receive.")}</span>
          </div>
        </>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        <button type="button" onClick={save} disabled={saving}
          style={{ alignSelf: "flex-start", background: "#004643", color: "#FFFFFF", border: "none", borderRadius: "8px", padding: "9px 16px", fontSize: "13px", fontWeight: 600, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
          {saving ? tr("Saving…") : s.saudi ? tr("Save delivery regions") : tr("Save shipping details")}
        </button>
        {saved && <span style={{ fontSize: "13px", color: "#28603A" }}>{tr("✓ Saved")}</span>}
        {error && <span style={{ fontSize: "13px", color: "#B91C1C" }}>{tr(error)}</span>}
      </div>
    </div>
  );
}
