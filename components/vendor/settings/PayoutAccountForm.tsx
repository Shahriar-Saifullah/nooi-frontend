"use client";

/**
 * Payout account, by the vendor's country — the one place it's edited
 * (Settings → Payout account); Payments shows a summary.
 *   Saudi vendors: Saudi IBAN + Saudi mobile, paid automatically (Moyasar).
 *   Everyone else: international bank transfer details (account holder,
 *   bank name and address, account number, SWIFT/BIC, international phone),
 *   paid by Nooi's finance team by bank transfer.
 * A new or changed account is checked by Nooi before the next payout.
 */

import React, { useEffect, useState } from "react";
import { getVendorPayoutAccount, saveVendorPayoutAccount, type VendorPayoutAccount } from "@/lib/api/vendor";
import { VENDOR_COUNTRY_OPTIONS } from "@/lib/vendor/country";

import { tr } from "@/lib/i18n/vendor";
import { currencyLabel } from "@/lib/listings/fx";

const input = "mt-1 w-full rounded-xl border border-[#D5DBDA] bg-white px-3.5 py-2.5 text-[13px] focus:border-[#87DDD7] focus:outline-none";
const lbl = "text-[11px] font-medium text-[#646968]";

export default function PayoutAccountForm() {
  const [form, setFormKind] = useState<"sa_iban" | "international" | null>(null);
  const [acct, setAcct] = useState<VendorPayoutAccount | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getVendorPayoutAccount().then(r => {
      if (!r.success) { setError(typeof r.error === "string" ? r.error : tr("Could not load your payout account.")); return; }
      setFormKind(r.data.form); setAcct(r.data.account); setEditing(!r.data.account);
    });
  }, []);

  if (error && !form) return <p className="text-[13px] text-[#812F28]">{tr(error)}</p>;
  if (!form) return <p className="text-[13px] text-[#8E9493]">{tr("Loading…")}</p>;

  const intro = form === "sa_iban"
    ? tr("Nooi pays your earnings to your Saudi bank account (IBAN), automatically once they are payable.")
    : tr("Nooi pays your earnings by international bank transfer (SWIFT). Payments are sent by Nooi's finance team once earnings are payable.");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[15px] font-semibold text-[#101212]">{tr("Payout account")}</div>
          <p className="mt-1 text-[13px] leading-relaxed text-[#4B4F4F]">{intro}</p>
        </div>
        {acct && !editing && <button onClick={() => setEditing(true)} className="shrink-0 text-[13px] font-medium text-[#004643] hover:underline">{tr("Change")}</button>}
      </div>
      {acct && !editing ? <AccountSummary acct={acct} /> : (
        form === "sa_iban"
          ? <SaudiForm acct={acct} onSaved={a => { setAcct(a); setEditing(false); }} onCancel={acct ? () => setEditing(false) : undefined} />
          : <InternationalForm acct={acct} onSaved={a => { setAcct(a); setEditing(false); }} onCancel={acct ? () => setEditing(false) : undefined} />
      )}
    </div>
  );
}

export function AccountSummary({ acct }: { acct: VendorPayoutAccount }) {
  const intl = acct.kind === "international";
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[13px]">
      <div><div className="text-[#8E9493]">{tr("Account holder")}</div><div className="font-medium text-[#101212]">{acct.account_holder}</div></div>
      {intl ? (
        <>
          <div><div className="text-[#8E9493]">{tr("Account")}</div><div className="font-mono text-[#101212]">{acct.account_masked}</div></div>
          <div><div className="text-[#8E9493]">{tr("SWIFT/BIC")}</div><div className="font-mono text-[#101212]">{acct.swift_bic}</div></div>
          {acct.receive_currency && <div><div className="text-[#8E9493]">{tr("Receives")}</div><div className="text-[#101212]">{currencyLabel(acct.receive_currency)}</div></div>}
        </>
      ) : (
        <div><div className="text-[#8E9493]">IBAN</div><div className="font-mono text-[#101212]">{acct.iban_masked}</div></div>
      )}
      {acct.bank_name && <div><div className="text-[#8E9493]">{tr("Bank")}</div><div className="text-[#101212]">{acct.bank_name}</div></div>}
      <span className={`rounded-full px-3 py-1 text-[12px] font-medium ${acct.verified ? "bg-[#E7FBEB] text-[#28603A]" : "bg-[#FFF6E5] text-[#8A5A00]"}`}>
        {acct.verified ? tr("Verified by Nooi") : tr("Being verified by Nooi")}
      </span>
    </div>
  );
}

function useSave(onSaved: (a: VendorPayoutAccount) => void) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (payload: Parameters<typeof saveVendorPayoutAccount>[0]) => {
    setBusy(true); setMsg(null);
    const res = await saveVendorPayoutAccount(payload);
    setBusy(false);
    if (!res.success) { setMsg({ ok: false, text: typeof res.error === "string" ? res.error : tr("Could not save") }); return; }
    setMsg({ ok: true, text: res.data.message || tr("Saved") });
    onSaved(res.data.account);
  };
  return { busy, msg, run };
}

function Footer({ busy, msg, onCancel, note }: { busy: boolean; msg: { ok: boolean; text: string } | null; onCancel?: () => void; note: string }) {
  return (
    <>
      <div className="flex items-end gap-3">
        <button disabled={busy} className="rounded-full bg-[#004643] px-5 py-2.5 text-[13px] font-medium text-white hover:bg-[#003836] disabled:opacity-60">
          {busy ? tr("Saving…") : tr("Save bank account")}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className="text-[13px] text-[#646968]">{tr("Cancel")}</button>}
      </div>
      <p className="text-[12px] text-[#8E9493] sm:col-span-2">{note}</p>
      {msg && <p className={`text-[12.5px] sm:col-span-2 ${msg.ok ? "text-[#28603A]" : "text-[#812F28]"}`}>{tr(msg.text)}</p>}
    </>
  );
}

function SaudiForm({ acct, onSaved, onCancel }: { acct: VendorPayoutAccount | null; onSaved: (a: VendorPayoutAccount) => void; onCancel?: () => void }) {
  const [f, setF] = useState({ account_holder: acct?.account_holder ?? "", iban: "", bank_name: acct?.bank_name ?? "", mobile: acct?.mobile ?? "", city: acct?.city ?? "" });
  const { busy, msg, run } = useSave(onSaved);
  return (
    <form onSubmit={e => { e.preventDefault(); run(f); }} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <label className={`${lbl} sm:col-span-2`}>{tr("Account holder (exactly as on the bank account)")}
        <input className={input} value={f.account_holder} onChange={e => setF({ ...f, account_holder: e.target.value })} required />
      </label>
      <label className={`${lbl} sm:col-span-2`}>IBAN
        <input className={`${input} font-mono`} placeholder={tr("SA00 0000 0000 0000 0000 0000")} value={f.iban} onChange={e => setF({ ...f, iban: e.target.value })} required />
      </label>
      <label className={lbl}>{tr("Bank name")}<input className={input} value={f.bank_name} onChange={e => setF({ ...f, bank_name: e.target.value })} /></label>
      <label className={lbl}>{tr("City")}<input className={input} value={f.city} onChange={e => setF({ ...f, city: e.target.value })} required /></label>
      <label className={lbl}>{tr("Saudi mobile")}
        <input className={input} placeholder={tr("05XXXXXXXX or +9665XXXXXXXX")} value={f.mobile} onChange={e => setF({ ...f, mobile: e.target.value })} required />
      </label>
      <Footer busy={busy} msg={msg} onCancel={onCancel} note={tr("Changing your IBAN pauses payouts until Nooi has checked the new account. This protects you if someone else gets into your login.")} />
    </form>
  );
}

function InternationalForm({ acct, onSaved, onCancel }: { acct: VendorPayoutAccount | null; onSaved: (a: VendorPayoutAccount) => void; onCancel?: () => void }) {
  const [f, setF] = useState({
    account_holder: acct?.account_holder ?? "", bank_name: acct?.bank_name ?? "", bank_address: acct?.bank_address ?? "",
    account_number: "", swift_bic: acct?.swift_bic ?? "", phone: acct?.mobile ?? "", city: acct?.city ?? "", bank_country: acct?.bank_country ?? "CN",
    receive_currency: acct?.receive_currency ?? (acct?.bank_country && acct.bank_country !== "CN" ? "USD" : "CNY"),
  });
  const { busy, msg, run } = useSave(onSaved);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form onSubmit={e => { e.preventDefault(); run(f); }} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <label className={`${lbl} sm:col-span-2`}>{tr("Account holder (the company name exactly as the bank has it)")}
        <input className={input} value={f.account_holder} onChange={set("account_holder")} required />
        <span className="mt-1 block text-[11px] font-normal text-[#8E9493]">{tr("Must match the company name on your business licence, or Nooi cannot verify the account.")}</span>
      </label>
      <label className={lbl}>{tr("Bank name")}<input className={input} placeholder={tr("e.g. Bank of China")} value={f.bank_name} onChange={set("bank_name")} required /></label>
      <label className={lbl}>{tr("Bank country")}
        <select className={input} value={f.bank_country} onChange={set("bank_country")}>
          {VENDOR_COUNTRY_OPTIONS.filter(c => c.code !== "SA").map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </label>
      <label className={`${lbl} sm:col-span-2`}>{tr("Bank address (branch)")}<input className={input} placeholder={tr("Branch name, street, city")} value={f.bank_address} onChange={set("bank_address")} required /></label>
      <label className={lbl}>{tr("Account number")}<input className={`${input} font-mono`} value={f.account_number} onChange={set("account_number")} required placeholder={acct?.account_masked ?? ""} /></label>
      <label className={lbl}>{tr("SWIFT/BIC")}<input className={`${input} font-mono`} placeholder={tr("8 or 11 characters")} value={f.swift_bic} onChange={set("swift_bic")} required /></label>
      <label className={lbl}>{tr("Phone (with country code)")}<input className={input} placeholder="+86 138 0000 0000" value={f.phone} onChange={set("phone")} required /></label>
      <label className={lbl}>{tr("City")}<input className={input} value={f.city} onChange={set("city")} /></label>
      <label className={lbl}>{tr("Currency this account receives")}
        <select className={input} value={f.receive_currency} onChange={set("receive_currency")}>
          {(["CNY", "USD", "SAR"] as const).map(c => <option key={c} value={c}>{currencyLabel(c)}</option>)}
        </select>
      </label>
      <Footer busy={busy} msg={msg} onCancel={onCancel} note={tr("Bank fees: Nooi pays its own bank's sending fee. Fees charged by intermediary banks or by your bank are deducted from the amount you receive. Changing the account pauses payouts until Nooi has checked it.")} />
    </form>
  );
}
