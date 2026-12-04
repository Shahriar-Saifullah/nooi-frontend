"use client";

/**
 * "Order and shipping" on the new-listing form: minimum order quantity,
 * packaging (packages, carton size, weights) and the HS customs code.
 * Shoppers see them on the product page; the cart enforces the minimum.
 */

import React from "react";
import { cbm, cleanPackaging, type FactoryDetailsValue } from "@/lib/listings/factoryDetails";

import { tr } from "@/lib/i18n/vendor";
const inputStyle: React.CSSProperties = { padding: "9px 10px", border: "1px solid #D5DBDA", borderRadius: "8px", fontSize: "13px", background: "#FFFFFF", color: "#101212", outline: "none", width: "100%" };
const labelStyle: React.CSSProperties = { display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", color: "#646968" };

const FIELDS: { key: keyof FactoryDetailsValue; label: string; dec?: boolean; placeholder?: string }[] = [
  { key: "packages", label: "Packages per piece", placeholder: "e.g. 2" },
  { key: "length_cm", label: "Carton length (cm)", dec: true },
  { key: "width_cm", label: "Carton width (cm)", dec: true },
  { key: "height_cm", label: "Carton height (cm)", dec: true },
  { key: "net_kg", label: "Net weight (kg)", dec: true },
  { key: "gross_kg", label: "Gross weight (kg)", dec: true },
];

export default function ListingShippingFields({ value, onChange }: { value: FactoryDetailsValue; onChange: (v: FactoryDetailsValue) => void }) {
  const set = (k: keyof FactoryDetailsValue, s: string, dec = false) =>
    onChange({ ...value, [k]: s.replace(dec ? /[^0-9.]/g : /[^0-9]/g, "") });
  const volume = cbm(cleanPackaging(value));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px", border: "1px solid #E3E7E6", borderRadius: "10px", padding: "12px" }}>
      <div>
        <div style={{ fontSize: "13px", fontWeight: 600, color: "#343837" }}>{tr("Order and shipping")}</div>
        <div style={{ fontSize: "12px", color: "#646968" }}>
          {tr("Shoppers see the minimum order and packing details. Nooi uses the packing and HS code to plan shipping and customs.")}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "10px" }}>
        <label style={labelStyle}>
          {tr("Minimum order quantity")}
          <input inputMode="numeric" value={value.min_order_qty} onChange={e => set("min_order_qty", e.target.value)} style={inputStyle} />
        </label>
        <label style={labelStyle}>
          HS code (optional)
          <input inputMode="decimal" placeholder="e.g. 9403.60" value={value.hs_code} onChange={e => onChange({ ...value, hs_code: e.target.value.replace(/[^0-9. ]/g, "") })} style={inputStyle} />
        </label>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "10px" }}>
        {FIELDS.map(f => (
          <label key={f.key} style={labelStyle}>
            {tr(f.label)}
            <input inputMode={f.dec ? "decimal" : "numeric"} placeholder={f.placeholder} value={value[f.key]} onChange={e => set(f.key, e.target.value, f.dec)} style={inputStyle} />
          </label>
        ))}
      </div>
      {volume ? <div style={{ fontSize: "12px", color: "#646968" }}>Volume: {volume} m³ per piece</div> : null}
    </div>
  );
}
