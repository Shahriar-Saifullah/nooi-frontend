"use client";

/**
 * Vendor → Payments
 * ----------------------------------------------------------------------------
 * Customers pay Nooi. A vendor's share of each order (price less Nooi's
 * commission, plus a Saudi vendor's shipping charge) shows here, in the
 * vendor's own currency with SAR beside it, as:
 *
 *   Pending   sold; waiting for Nooi to approve the order and for delivery
 *   Payable   released; goes out in the next payout
 *   Paid      sent to the vendor's bank account
 *
 * Payouts are sent by Nooi to the IBAN below. A new or changed IBAN is checked
 * by Nooi before money is sent to it.
 */

import StatementDownload from "@/components/vendor/StatementDownload";
import { useEffect, useState } from "react";
import {
  getVendorPayments,
  type VendorPaymentsData, type VendorEarningLine, type VendorPayoutRow,
} from "@/lib/api/vendor";
import { formatMoney } from "@/lib/money";
import { AccountSummary } from "@/components/vendor/settings/PayoutAccountForm";

import { tr, vendorDate, useVendorLanguage } from "@/lib/i18n/vendor";
import { formatVendorMoney } from "@/lib/listings/fx";
const sar = (v: number) => formatMoney(v, "SAR");
const date = (iso?: string | null) => (iso ? vendorDate(iso, { year: true }) : "—");

const LINE_STATUS: Record<VendorEarningLine["status"], { label: string; cls: string }> = {
  pending:   { label: "Pending",   cls: "bg-[#FFF6E5] text-[#8A5A00]" },
  payable:   { label: "Payable",   cls: "bg-[#EAF7F5] text-[#004643]" },
  in_payout: { label: "Paying out", cls: "bg-[#EEF2FF] text-[#3B4CA8]" },
  paid:      { label: "Paid",      cls: "bg-[#E7FBEB] text-[#28603A]" },
  reversed:  { label: "Refunded",  cls: "bg-[#F1F4F4] text-[#646968]" },
};

const PAYOUT_STATUS: Record<VendorPayoutRow["status"], string> = {
  creating: "Sending", queued: "Queued", initiated: "With the bank", paid: "Paid",
  failed: "Failed", canceled: "Cancelled", returned: "Returned by bank",
};

/** Amount in the vendor's own currency, with SAR beside it when they differ. */
function Money({ sarValue, own, currency }: { sarValue: number; own?: number; currency: string }) {
  if (currency === "SAR" || own === undefined) return <>{sar(sarValue)}</>;
  return <>{formatVendorMoney(own, currency)} <span className="text-[0.8em] font-normal text-[#8E9493]">≈ {sar(sarValue)}</span></>;
}

function Stat({ label, value, own, currency, hint, strong }: { label: string; value: number; own?: number; currency: string; hint: string; strong?: boolean }) {
  return (
    <div className={`rounded-2xl border p-5 ${strong ? "border-[#004643]/25 bg-[#F4FBFA]" : "border-[#EAEDEC] bg-white"}`}>
      <div className="text-[13px] text-[#646968]">{label}</div>
      <div className={`mt-1 text-[22px] font-semibold ${value < 0 ? "text-[#812F28]" : "text-[#101212]"}`}><Money sarValue={value} own={own} currency={currency} /></div>
      <div className="mt-1 text-[12px] text-[#8E9493]">{hint}</div>
    </div>
  );
}

/** Payments shows the account; it is edited in Settings → Payout account. */
function BankAccountSummary({ data, onEdit }: { data: VendorPaymentsData; onEdit?: () => void }) {
  const acct = data.account;
  return (
    <div className="rounded-2xl border border-[#EAEDEC] bg-white p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-[#101212]">{tr("Bank account for payouts")}</h2>
        {onEdit
          ? <button onClick={onEdit} className="text-[13px] font-medium text-[#004643] hover:underline">{acct ? tr("Change in Settings") : tr("Add in Settings")}</button>
          : <a href="/sell/settings" className="text-[13px] font-medium text-[#004643] hover:underline">{acct ? tr("Change in Settings") : tr("Add in Settings")}</a>}
      </div>
      {acct ? <AccountSummary acct={acct} /> : <p className="text-[13px] text-[#8A5A00]">{tr("No bank account yet. Add one in Settings → Payout account so Nooi can pay you.")}</p>}
    </div>
  );
}

export default function VendorPaymentsPanel({ onEditAccount }: { onEditAccount?: () => void } = {}) {
  useVendorLanguage(); // re-render when the vendor switches language
  const [data, setData] = useState<VendorPaymentsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [version] = useState(0);
  useEffect(() => {
    let alive = true;
    getVendorPayments().then(res => {
      if (!alive) return;
      if (res.success) { setData(res.data); setError(null); }
      else setError(tr(typeof res.error === "string" ? res.error : "Could not load payments"));
    });
    return () => { alive = false; };
  }, [version]);

  if (error) return <div className="rounded-2xl border border-[#812F28]/25 bg-[#FFFAF9] p-5 text-[13px] text-[#812F28]">{error}</div>;
  if (!data) return <div className="p-10 text-center text-[13px] text-[#8E9493]">{tr("Loading payments…")}</div>;

  const b = data.balance;
  const rate = data.commission_rates[0]?.commission_rate;
  const cur = data.vendor_currency || "SAR";
  const bv = cur !== "SAR" ? data.balance_vendor : undefined;
  const shipping = data.charges_shipping !== false;
  const share = rate === undefined ? ""
    : shipping ? tr("(price less {rate}% commission, plus your shipping charge)").replace("{rate}", String(Number(rate)))
    : tr("(price less {rate}% commission)").replace("{rate}", String(Number(rate)));
  const money = (v: number, own?: number) => (cur !== "SAR" && own !== undefined ? formatVendorMoney(own, cur) : sar(v));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="m-0 text-[24px] font-semibold text-[#101212]">{tr("Payments")}</h1>
        <p className="mt-1 text-[13px] text-[#646968]">
          {tr("Customers pay Nooi. Your share {share} becomes payable once Nooi approves the order and it is delivered{hold}, and is paid to your bank account.")
            .replace(/ ?\{share\}/, share ? ` ${share}` : "")
            .replace("{hold}", data.hold_days ? tr(", plus {n} days").replace("{n}", String(data.hold_days)) : "")}
          {cur !== "SAR" && <> {tr("Amounts are shown in {currency} at Nooi's set exchange rate, with SAR beside them.").replace("{currency}", cur)}</>}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={tr("Pending")} value={b.pending} own={bv?.pending} currency={cur} hint={tr("Waiting for approval or delivery")} />
        <Stat label={tr("Payable")} value={b.payable} own={bv?.payable} currency={cur} hint={tr("In your next payout")} strong />
        <Stat label={tr("Paying out")} value={b.in_payout} own={bv?.in_payout} currency={cur} hint={tr("On its way to your bank")} />
        <Stat label={tr("Paid to date")} value={b.paid} own={bv?.paid} currency={cur}
          hint={tr("From {sales} in sales, {commission} commission").replace("{sales}", money(b.gross_sales, bv?.gross_sales)).replace("{commission}", money(b.commission, bv?.commission))} />
      </div>

      <BankAccountSummary data={data} onEdit={onEditAccount} />

      <div className="rounded-2xl border border-[#EAEDEC] bg-white p-6">
        <h2 className="mb-4 text-[15px] font-semibold text-[#101212]">{tr("Payouts")}</h2>
        {data.payouts.length === 0 ? (
          <p className="text-[13px] text-[#8E9493]">{tr("No payouts yet.")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead><tr className="text-left text-[12px] text-[#8E9493]">
                <th className="py-2 pe-4 font-medium">{tr("Date")}</th><th className="py-2 pe-4 font-medium">{tr("Reference")}</th>
                <th className="py-2 pe-4 font-medium">{tr("To")}</th><th className="py-2 pe-4 font-medium">{tr("Status")}</th>
                <th className="py-2 text-right font-medium">{tr("Amount")}</th>
              </tr></thead>
              <tbody>
                {data.payouts.map(p => (
                  <tr key={p.id} className="border-t border-[#F1F4F4]">
                    <td className="py-2.5 pe-4">{date(p.paid_at || p.created_at)}</td>
                    <td className="py-2.5 pe-4 font-mono text-[12px]">{p.sequence_number}</td>
                    <td className="py-2.5 pe-4 font-mono text-[12px]">{p.destination.iban || p.destination.account_number || "—"}</td>
                    <td className="py-2.5 pe-4">{tr(PAYOUT_STATUS[p.status])}{p.failure_reason ? ` — ${p.failure_reason}` : ""}</td>
                    <td className="py-2.5 text-right font-medium">{sar(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-[#EAEDEC] bg-white p-6">
        <h2 className="mb-4 text-[15px] font-semibold text-[#101212]">{tr("Earnings")}</h2>
        <div className="mb-5"><StatementDownload /></div>
        {data.lines.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D5DBDA] px-6 py-12 text-center">
            <div className="text-[15px] font-semibold text-[#101212]">{tr("No earnings yet")}</div>
            <div className="mt-1 text-[13px] text-[#646968]">{tr("Each paid order shows here, with Nooi's commission and what you receive.")}</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead><tr className="text-left text-[12px] text-[#8E9493]">
                <th className="py-2 pe-4 font-medium">{tr("Date")}</th><th className="py-2 pe-4 font-medium">{tr("Order")}</th>
                <th className="py-2 pe-4 font-medium">{tr("For")}</th><th className="py-2 pe-4 text-right font-medium">{tr("Sale")}</th>
                <th className="py-2 pe-4 text-right font-medium">{tr("Commission")}</th><th className="py-2 pe-4 text-right font-medium">{tr("You get")}</th>
                <th className="py-2 font-medium">{tr("Status")}</th>
              </tr></thead>
              <tbody>
                {data.lines.map(l => (
                  <tr key={l.id} className="border-t border-[#F1F4F4]">
                    <td className="py-2.5 pe-4">{date(l.created_at)}</td>
                    <td className="py-2.5 pe-4">{l.order_number ?? "—"}</td>
                    <td className="py-2.5 pe-4 text-[#646968]">{l.kind === "sale" ? tr("Item") : l.kind === "shipping" ? tr("Shipping") : tr("Refund after payout")}</td>
                    <td className="py-2.5 pe-4 text-right">{money(l.gross, l.gross_vendor)}</td>
                    <td className="py-2.5 pe-4 text-right text-[#646968]">{l.commission ? `${money(-l.commission, l.commission_vendor === undefined ? undefined : -l.commission_vendor)} (${l.commission_rate}%)` : "—"}</td>
                    <td className={`py-2.5 pe-4 text-right font-medium ${l.net < 0 ? "text-[#812F28]" : ""}`}><Money sarValue={l.net} own={l.net_vendor} currency={cur} /></td>
                    <td className="py-2.5">
                      <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-medium ${LINE_STATUS[l.status].cls}`}>{tr(LINE_STATUS[l.status].label)}</span>
                      {l.waiting_for && <span className="ms-2 text-[11.5px] text-[#8E9493]">{l.waiting_for === "approval" ? tr("awaiting approval") : tr("awaiting delivery")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
