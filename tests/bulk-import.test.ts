/** Listings from Excel (client brief M18): template, reading .xlsx / .csv, checking rows. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { checkRows, headerMap, importTemplate, readCsv, readTable, readXlsx, unzip, MAX_IMPORT_ROWS, IMPORT_COLUMNS } from "@/lib/listings/bulkImport";
import { xlsx } from "@/lib/production/xlsx";
import { crc32 } from "@/lib/production/zip";

const ctx = (photoNames: string[] = []) => ({ currency: "CNY" as const, photoNames });
const header = IMPORT_COLUMNS.map(c => `${c.en}${c.required ? " *" : ""} / ${c.zh}`);
const row = (over: Record<string, string> = {}) => IMPORT_COLUMNS.map(c => over[c.key] ?? c.example);

test("the template reads back: header, example row, and it passes the checks", async () => {
  const bytes = xlsx(importTemplate());
  const table = await readXlsx(bytes);
  assert.deepEqual(table[0], header);
  const { rows, problem } = checkRows(table, ctx(["sofa-front.jpg", "sofa-side.jpg"]));
  assert.equal(problem, null);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].errors, []);
  const b = rows[0].body!;
  assert.equal(b.category, "Sofas");
  assert.equal(b.currency, "CNY");
  assert.deepEqual(b.dimensions_cm, { width: 220, depth: 95, height: 85 });     // mm → cm
  assert.deepEqual((b.variants as { name: string; sku: string }[]).map(v => [v.name, v.sku]), [["Sand", "SF-2201-1"], ["Grey", "SF-2201-2"]]);
  assert.deepEqual(rows[0].photos, ["sofa-front.jpg", "sofa-side.jpg"]);
  assert.deepEqual(b.packaging, { packages: 1, length_cm: 230, width_cm: 100, height_cm: 90, gross_kg: 85 });
});

test("a real (deflated) .xlsx entry is read", async () => {
  // a zip with one deflated file, as Excel writes them
  const name = new TextEncoder().encode("a.txt"), data = new TextEncoder().encode("hello hello hello"), comp = deflateRawSync(data);
  const local = new Uint8Array(30 + name.length + comp.length), dv = new DataView(local.buffer);
  dv.setUint32(0, 0x04034b50, true); dv.setUint16(8, 8, true); dv.setUint32(14, crc32(data), true);
  dv.setUint32(18, comp.length, true); dv.setUint32(22, data.length, true); dv.setUint16(26, name.length, true);
  local.set(name, 30); local.set(comp, 30 + name.length);
  const cen = new Uint8Array(46 + name.length), dc = new DataView(cen.buffer);
  dc.setUint32(0, 0x02014b50, true); dc.setUint16(10, 8, true); dc.setUint32(20, comp.length, true); dc.setUint32(24, data.length, true);
  dc.setUint16(28, name.length, true); dc.setUint32(42, 0, true); cen.set(name, 46);
  const end = new Uint8Array(22), de = new DataView(end.buffer);
  de.setUint32(0, 0x06054b50, true); de.setUint16(8, 1, true); de.setUint16(10, 1, true); de.setUint32(12, cen.length, true); de.setUint32(16, local.length, true);
  const zipBytes = new Uint8Array([...local, ...cen, ...end]);
  const files = await unzip(zipBytes);
  assert.equal(new TextDecoder().decode(files.get("a.txt")), "hello hello hello");
});

test("CSV with Chinese headers, quotes and a Chinese category", async () => {
  const csv = [
    IMPORT_COLUMNS.map(c => c.zh).join(","),
    IMPORT_COLUMNS.map(c => ({ title: "\"餐桌, 橡木\"", category: "餐桌", type: "现货", price: "\"3,200\"", currency: "人民币", stock: "12", width: "180", depth: "90", height: "75", unit: "", photos: "" } as Record<string, string>)[c.key] ?? "").join(","),
  ].join("\r\n");
  const table = await readTable({ name: "x.csv", bytes: new TextEncoder().encode(csv) });
  assert.deepEqual(readCsv("a;b\n1;2"), [["a", "b"], ["1", "2"]]);
  const { rows } = checkRows(table, ctx());
  const r = rows[0];
  assert.deepEqual(r.errors, []);
  assert.equal(r.title, "餐桌, 橡木");
  assert.equal(r.body!.category, "Dining tables");
  assert.equal(r.body!.type, "In stock");
  assert.equal(r.body!.price, "3200");
  assert.equal(r.body!.stock, "12");
  assert.equal(r.body!.is_returnable, true);
  assert.ok(r.warnings.some(w => w.msg.startsWith("No photos")));        // allowed: a draft gets them later
});

test("row problems: unknown category, bad price, size in the wrong unit, duplicates, missing photos", () => {
  const table = [
    header,
    row({ category: "Spaceships" }),
    row({ price: "free" }),
    row({ unit: "cm", width: "1800", depth: "95", height: "85", title: "Big sofa" }),        // 18 m: mm typed as cm, needs confirming
    row({ title: "Oak bench", sku: "OB-1", photos: "missing.jpg" }),
    row({ title: "Oak bench", sku: "OB-1", photos: "" }),
  ];
  const { rows } = checkRows(table, ctx(["other.jpg"]));
  assert.match(rows[0].errors[0].msg, /Unknown category/);
  assert.match(rows[1].errors[0].msg, /not a number above zero/);
  assert.ok(rows[2].confirmSize && !rows[2].errors.length);
  assert.ok(rows[3].warnings.some(w => w.msg.startsWith("Photo {name}")) && rows[3].body);
  assert.match(rows[4].errors[0].msg, /Same title and SKU as row/);
});

test("header matching, missing columns and the row limit", () => {
  assert.equal(headerMap(["Title *", "类别"]).get("category"), 1);
  assert.match(checkRows([["Title", "Price"]], ctx()).problem!.msg, /Columns missing/);
  assert.match(checkRows([["Nothing"]], ctx()).problem!.msg, /No "Title" column/);
  const many = [header, ...Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => row({ title: `P${i}` }))];
  assert.match(checkRows(many, ctx()).problem!.msg, /Up to \{n\} rows/);
});
