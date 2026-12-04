/** Vendors outside Saudi Arabia, the one category list, price changes — run with `npm test`. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { countryCode, docTypes, VENDOR_COUNTRY_OPTIONS } from "@/lib/vendor/country";
import { LISTING_CATEGORIES, SHOP_GROUPS, categoryLabel, extrasForCountry, groupOfVendorCategory, listingCategory } from "@/lib/listings/extras";
import { bigPriceChange, priceChangePercent } from "@/lib/listings/priceChange";

test("country from sign-up text; China and Saudi Arabia offered first", () => {
  assert.equal(countryCode(""), "SA");
  assert.equal(countryCode("China"), "CN");
  assert.equal(countryCode("中国"), "CN");
  assert.equal(countryCode("Saudi Arabia"), "SA");
  assert.deepEqual(VENDOR_COUNTRY_OPTIONS.slice(0, 2).map(c => c.code), ["SA", "CN"]);
});

test("documents by country", () => {
  assert.deepEqual(docTypes("CN").filter(d => d.required).map(d => d.kind), ["business_licence", "legal_rep_id"]);
  assert.ok(docTypes("CN")[0].numberPattern!.test("91440606MA4UXXXX8K".replace(/X/g, "8")));
  assert.ok(!docTypes("CN")[0].numberPattern!.test("1234567890"));
  assert.deepEqual(docTypes("SA").map(d => d.kind), ["trade_licence", "vat_certificate", "bank_letter"]);
});

test("one category list: every entry sits in a shop group, new factory categories included", () => {
  for (const c of LISTING_CATEGORIES) assert.ok((SHOP_GROUPS as readonly string[]).includes(c.group), c.value);
  for (const want of ["Doors", "Windows", "Ceramics & tiles", "Flooring", "Kitchen cabinets"]) assert.ok(listingCategory(want), want);
  assert.equal(groupOfVendorCategory("Doors"), "Doors");
  assert.equal(groupOfVendorCategory("Sofas"), "Seating");
  assert.equal(groupOfVendorCategory("Décor accents"), "Decor");
  // what the products list shows instead of a raw value like "living"
  assert.equal(categoryLabel("sofa", "living"), "Sofas");
  assert.equal(categoryLabel("door", "doors"), "Doors");
  assert.equal(categoryLabel(null, "Kitchen cabinets"), "Kitchen cabinets");
  assert.equal(categoryLabel("unknown-type", "living"), "Living");
});

test("a factory in China starts its listings as imported, made in China", () => {
  assert.deepEqual([extrasForCountry("CN").origin, extrasForCountry("CN").origin_country], ["international", "CN"]);
  assert.equal(extrasForCountry("SA").origin, "saudi");
  assert.equal(extrasForCountry("OTHER").origin, "international");
});

test("price changes over 15% alert Nooi", () => {
  assert.equal(bigPriceChange(1000, 1100), false);
  assert.equal(bigPriceChange(1000, 1200), true);
  assert.equal(bigPriceChange(1000, 800), true);
  assert.equal(priceChangePercent(1000, 1200), "+20%");
  assert.equal(priceChangePercent(1000, 850), "-15%");
});
