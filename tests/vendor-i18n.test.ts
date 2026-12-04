import test from "node:test";
import assert from "node:assert/strict";
import { tr, useVendorLanguageStore } from "@/lib/i18n/vendor";
import { VENDOR_ZH } from "@/lib/i18n/vendorZh";

test("vendor i18n: English by default, Chinese when chosen, English for missing keys", () => {
  assert.equal(tr("Orders"), "Orders");
  useVendorLanguageStore.getState().setLang("zh");
  assert.equal(tr("Orders"), "订单");
  assert.equal(tr("after {n}% commission").replace("{n}", "12"), "扣除 12% 佣金后");
  assert.equal(tr("Some new string"), "Some new string");
  useVendorLanguageStore.getState().setLang("en");
  assert.equal(tr("Orders"), "Orders");
});

test("vendor i18n: every translation is non-empty and keeps placeholders", () => {
  for (const [en, zh] of Object.entries(VENDOR_ZH)) {
    assert.ok(zh.trim(), en);
    for (const ph of en.match(/\{\w+\}/g) ?? []) assert.ok(zh.includes(ph), `${en} lost ${ph}`);
  }
});
