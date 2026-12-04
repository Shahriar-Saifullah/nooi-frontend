/**
 * Price changes on live listings — lib/listings/priceChange.ts
 * ============================================================================
 * The rule (agreed Dec 2026): a vendor's new price on a live listing applies
 * at once, to new orders only — orders already placed keep the price they
 * were placed at. Every change is kept in products.price_history, and Nooi's
 * admins are alerted when a price moves by more than PRICE_ALERT.
 */

export const PRICE_ALERT = 0.15;

export const bigPriceChange = (from: number, to: number) => from > 0 && Math.abs(to - from) / from > PRICE_ALERT;

export const priceChangePercent = (from: number, to: number) => {
  const pct = Math.round(((to - from) / from) * 1000) / 10;
  return `${pct > 0 ? "+" : ""}${pct}%`;
};
