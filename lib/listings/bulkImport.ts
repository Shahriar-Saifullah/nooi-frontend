/**
 * Listings from Excel — lib/listings/bulkImport.ts
 * ============================================================================
 * Client brief M18: a factory fills in our template, one row per product, and
 * uploads it with its photos. Rows are checked here (in the browser, before
 * anything is saved) with the same rules as the single listing form, then
 * created as DRAFTS (app/api/vendor/listings/import): private to the factory
 * until it adds what is missing (photos) and sends them for review.
 *
 *   importTemplate()   the template workbook (Listings · Lists · How to fill in)
 *   readTable()        an uploaded .xlsx or .csv → rows of text
 *   checkRows()        rows → listing bodies, with errors and warnings per row
 *
 * Messages are English keys with {placeholders}; the vendor screens show them
 * through tr() (lib/i18n/vendorZh).
 */

import { LISTING_CATEGORIES, listingCategory } from "./extras";
import { dimsToCm, sizeProblem, type SizeUnit } from "./size";
import { cleanHsCode, cleanMoq } from "./factoryDetails";
import { currencyOf, type Currency } from "./fx";
import type { Cell, Sheet } from "@/lib/production/xlsx";

export const MAX_IMPORT_ROWS = 200;

export interface ImportColumn { key: string; en: string; zh: string; required?: boolean; help: string; example: string }

export const IMPORT_COLUMNS: ImportColumn[] = [
  { key: "title", en: "Title", zh: "商品名称", required: true, help: "Up to 140 characters", example: "Linen 3-seat sofa" },
  { key: "category", en: "Category", zh: "类别", required: true, help: "From the Lists sheet (English or Chinese)", example: "Sofas" },
  { key: "type", en: "Type", zh: "类型", required: true, help: "Made to order, In stock or Custom size", example: "Made to order" },
  { key: "price", en: "Price", zh: "价格", required: true, help: "Per piece, in the currency column", example: "6000" },
  { key: "currency", en: "Currency", zh: "币种", help: "RMB, USD or SAR; empty = your store's currency", example: "RMB" },
  { key: "lead", en: "Lead time (weeks)", zh: "交货期（周）", help: "Made to order and custom size", example: "6" },
  { key: "stock", en: "Stock (pieces)", zh: "库存（件）", help: "In stock only", example: "" },
  { key: "width", en: "Width", zh: "宽", required: true, help: "Overall size of the piece", example: "2200" },
  { key: "depth", en: "Depth", zh: "深", required: true, help: "", example: "950" },
  { key: "height", en: "Height", zh: "高", required: true, help: "", example: "850" },
  { key: "unit", en: "Unit", zh: "单位", help: "mm, cm or in; empty = cm", example: "mm" },
  { key: "description", en: "Description", zh: "描述", help: "Materials, finish, care", example: "Solid oak frame, washed linen cover." },
  { key: "colours", en: "Colours / variants", zh: "颜色 / 款式", help: "Separate with commas; empty = one standard version", example: "Sand, Grey" },
  { key: "sku", en: "SKU", zh: "货号", help: "Your own code; Nooi adds -1, -2 for each colour", example: "SF-2201" },
  { key: "moq", en: "Minimum order", zh: "起订量", help: "Pieces; empty = 1", example: "1" },
  { key: "hs", en: "HS code", zh: "HS 编码", help: "6 to 10 digits", example: "940161" },
  { key: "carton", en: "Carton L×W×H (cm)", zh: "外箱 长×宽×高（cm）", help: "e.g. 230x100x90", example: "230x100x90" },
  { key: "gross", en: "Gross weight (kg)", zh: "毛重（kg）", help: "Per piece, packed", example: "85" },
  { key: "photos", en: "Photo files", zh: "图片文件名", help: "File names of the photos you upload with this file, separated by commas", example: "sofa-front.jpg, sofa-side.jpg" },
];

export const IMPORT_TYPES: { id: string; en: string; zh: string }[] = [
  { id: "Made to order", en: "Made to order", zh: "按单生产" },
  { id: "In stock", en: "In stock", zh: "现货" },
  { id: "Custom size", en: "Custom size", zh: "定制尺寸" },
];

// ── the template ────────────────────────────────────────────────────────────

/** The template workbook: header "English / 中文", one example row, the lists, and how to fill it in. */
export function importTemplate(): Sheet[] {
  const head = IMPORT_COLUMNS.map(c => `${c.en}${c.required ? " *" : ""} / ${c.zh}`);
  return [
    { name: "Listings", rows: [head, IMPORT_COLUMNS.map(c => c.example)], widths: IMPORT_COLUMNS.map(c => Math.max(14, Math.min(40, c.en.length + c.zh.length + 6))) },
    {
      name: "Lists",
      rows: [
        ["Category", "类别", "", "Type", "类型", "", "Currency", "币种", "", "Unit", "单位"],
        ...Array.from({ length: Math.max(LISTING_CATEGORIES.length, 3) }, (_, i): Cell[] => {
          const c = LISTING_CATEGORIES[i], t = IMPORT_TYPES[i];
          const cur = [["RMB", "人民币"], ["USD", "美元"], ["SAR", "沙特里亚尔"]][i];
          const unit = [["mm", "毫米"], ["cm", "厘米"], ["in", "英寸"]][i];
          return [c?.value ?? "", c?.zh ?? "", "", t?.en ?? "", t?.zh ?? "", "", cur?.[0] ?? "", cur?.[1] ?? "", "", unit?.[0] ?? "", unit?.[1] ?? ""];
        }),
      ],
    },
    {
      name: "How to fill in",
      header: false,
      widths: [28, 70],
      rows: [
        ["Nooi listing import / Nooi 商品批量导入", ""],
        ["", ""],
        ["One row per product. Delete the example row. Up to 200 rows per file.", "每行一个商品。请删除示例行。每个文件最多 200 行。"],
        ["Columns marked * are required.", "带 * 的列为必填。"],
        ["Photos: list the file names in \"Photo files\", then choose those photos together with this file.", "图片：在“图片文件名”中填写文件名，上传本文件时一并选择这些图片。"],
        ["Rows without photos are imported too; add the photos before sending them for review.", "没有图片的商品也会导入；提交审核前请补充图片。"],
        ["Imported listings are saved as drafts. Only you see them until you send them for review.", "导入的商品保存为草稿，提交审核前仅您可见。"],
        ["Per-metre or per-m² prices and shopper options: edit the listing after importing.", "按米 / 按平方米计价及买家选项：导入后在商品中编辑。"],
        ["", ""],
        ["Column / 列", "What to enter / 填写说明"],
        ...IMPORT_COLUMNS.map((c): Cell[] => [`${c.en} / ${c.zh}${c.required ? " *" : ""}`, c.help]),
      ],
      bold: [0, 9],
    },
  ];
}

// ── reading the file ────────────────────────────────────────────────────────

/** CSV (comma or semicolon, quoted fields) → rows. */
export function readCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const first = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = (first.match(/;/g) ?? []).length > (first.match(/,/g) ?? []).length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

/** The files in a zip (stored or deflated), by name. */
export async function unzip(bytes: Uint8Array, want: (name: string) => boolean = () => true): Promise<Map<string, Uint8Array>> {
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (u32(bytes, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("This is not an Excel (.xlsx) file.");
  const count = u16(bytes, eocd + 10);
  let p = u32(bytes, eocd + 16);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (u32(bytes, p) !== 0x02014b50) break;
    const method = u16(bytes, p + 10), csize = u32(bytes, p + 20);
    const nlen = u16(bytes, p + 28), xlen = u16(bytes, p + 30), clen = u16(bytes, p + 32), local = u32(bytes, p + 42);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (!want(name)) continue;
    const start = local + 30 + u16(bytes, local + 26) + u16(bytes, local + 28);
    const raw = bytes.subarray(start, start + csize);
    if (method === 0) out.set(name, raw.slice());
    else if (method === 8) out.set(name, await inflateRaw(raw));
  }
  return out;
}

const unxml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, "&");
const textOf = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => unxml(m[1])).join("");
const colIndex = (ref: string) => [...ref.replace(/\d+/g, "")].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** The "Listings" sheet (or the first sheet) of an .xlsx → rows of text. */
export async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  const files = await unzip(bytes, n => n === "xl/workbook.xml" || n === "xl/_rels/workbook.xml.rels" || n === "xl/sharedStrings.xml" || n.startsWith("xl/worksheets/sheet"));
  const dec = new TextDecoder();
  const get = (n: string) => (files.has(n) ? dec.decode(files.get(n)!) : "");
  const shared = [...get("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textOf(m[1]));
  // the sheet called Listings, else the first one
  const sheets = [...get("xl/workbook.xml").matchAll(/<sheet\b[^>]*\bname="([^"]*)"[^>]*\br:id="([^"]*)"/g)].map(m => ({ name: unxml(m[1]), rid: m[2] }));
  const rels = new Map([...get("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*\bId="([^"]*)"[^>]*\bTarget="([^"]*)"/g)].map(m => [m[1], m[2]]));
  const pick = sheets.find(s => /^listings$/i.test(s.name.trim())) ?? sheets[0];
  let path = pick ? rels.get(pick.rid) ?? "" : "";
  path = path.replace(/^\/?xl\//, "").replace(/^\//, "");
  const xml = get(path ? `xl/${path}` : "xl/worksheets/sheet1.xml") || get("xl/worksheets/sheet1.xml");
  if (!xml) throw new Error("The file has no sheet to read.");
  const rows: string[][] = [];
  for (const rm of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const rn = Number(/\br="(\d+)"/.exec(rm[1])?.[1] ?? rows.length + 1) - 1;
    const row: string[] = [];
    for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1], body = cm[2] ?? "";
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const t = /\bt="(\w+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let val = "";
      if (t === "s") val = shared[Number(v)] ?? "";
      else if (t === "inlineStr") val = textOf(body);
      else if (t === "b") val = v === "1" ? "TRUE" : "FALSE";
      else val = v !== undefined ? unxml(v) : "";
      row[ref ? colIndex(ref) : row.length] = val;
    }
    rows[rn] = Array.from(row, c => c ?? "");
  }
  return Array.from(rows, r => r ?? []);
}

/** An uploaded file → rows of text. */
export async function readTable(file: { name: string; bytes: Uint8Array }): Promise<string[][]> {
  if (/\.csv$/i.test(file.name) || /\.txt$/i.test(file.name)) return readCsv(new TextDecoder().decode(file.bytes));
  if (/\.xls$/i.test(file.name)) throw new Error("Save the file as .xlsx (Excel Workbook) or .csv and upload it again.");
  return readXlsx(file.bytes);
}

// ── checking the rows ───────────────────────────────────────────────────────

export interface ImportMsg { msg: string; vars?: Record<string, string | number> }

export interface ImportRow {
  /** the row number in the sheet (1 = the header) */
  line: number;
  title: string;
  /** the listing, as the single form would send it (images filled in after upload) */
  body: Record<string, unknown> | null;
  /** photo file names this row uses that were found among the uploaded files */
  photos: string[];
  errors: ImportMsg[];
  warnings: ImportMsg[];
  /** an unusual size: imported only when the vendor confirms it */
  confirmSize: string | null;
}

const norm = (s: string) => s.toLowerCase().replace(/[*\s]+/g, " ").replace(/\s*\/\s*/g, "/").trim();

/** Which column holds which field: English, Chinese or "English / 中文" headers. */
export function headerMap(header: string[]): Map<string, number> {
  const out = new Map<string, number>();
  header.forEach((h, i) => {
    const n = norm(h ?? "");
    if (!n) return;
    const c = IMPORT_COLUMNS.find(col => {
      const en = norm(col.en), zh = norm(col.zh);
      return n === en || n === zh || n.startsWith(`${en}/`) || n === `${en}/${zh}` || n.endsWith(`/${zh}`);
    });
    if (c && !out.has(c.key)) out.set(c.key, i);
  });
  return out;
}

const num = (s: string) => {
  const v = Number(String(s ?? "").replace(/[,，\s]/g, "").replace(/^(?:RMB|CNY|USD|SAR|¥|\$|￥)/i, ""));
  return Number.isFinite(v) ? v : NaN;
};

function categoryOf(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  const zh = LISTING_CATEGORIES.find(c => c.zh.split("/").map(x => x.trim()).includes(s) || c.zh === s);
  if (zh) return zh.value;
  return listingCategory(s)?.value ?? null;
}

function typeOf(v: string): string | null {
  const s = v.trim().toLowerCase();
  if (!s) return "Made to order";
  return IMPORT_TYPES.find(t => t.en.toLowerCase() === s || t.zh === v.trim())?.id ?? null;
}

function currencyFrom(v: string, fallback: Currency): Currency | null {
  const s = v.trim().toUpperCase();
  if (!s) return fallback;
  if (["RMB", "CNY", "人民币", "元"].includes(s)) return "CNY";
  if (["USD", "美元", "US$"].includes(s)) return "USD";
  if (["SAR", "沙特里亚尔", "里亚尔"].includes(s)) return "SAR";
  return null;
}

function unitOf(v: string): SizeUnit | null {
  const s = v.trim().toLowerCase();
  if (!s || s === "cm" || s === "厘米") return "cm";
  if (s === "mm" || s === "毫米") return "mm";
  if (s === "in" || s === "inch" || s === "inches" || s === "英寸") return "in";
  return null;
}

const split = (v: string) => v.split(/[,，;；\n]+/).map(x => x.trim()).filter(Boolean);
const base = (name: string) => name.split(/[\\/]/).pop()!.trim().toLowerCase();

/**
 * Check every row. `photoNames`: the photo files chosen with the sheet
 * (names as uploaded). Returns one entry per non-empty row.
 */
export function checkRows(table: string[][], ctx: { currency: Currency; photoNames: string[] }): { rows: ImportRow[]; problem: ImportMsg | null } {
  const headerAt = table.findIndex(r => headerMap(r ?? []).has("title"));
  if (headerAt < 0) return { rows: [], problem: { msg: "No \"Title\" column found. Use the Nooi template." } };
  const cols = headerMap(table[headerAt]);
  const missing = IMPORT_COLUMNS.filter(c => c.required && !cols.has(c.key)).map(c => c.en);
  if (missing.length) return { rows: [], problem: { msg: "Columns missing: {cols}. Use the Nooi template.", vars: { cols: missing.join(", ") } } };
  const photos = new Map(ctx.photoNames.map(n => [base(n), n]));
  const rows: ImportRow[] = [];
  const seen = new Map<string, number>();
  const body = table.slice(headerAt + 1);
  if (body.filter(r => r?.some(c => String(c ?? "").trim())).length > MAX_IMPORT_ROWS) {
    return { rows: [], problem: { msg: "Up to {n} rows per file. Split the file and import each part.", vars: { n: MAX_IMPORT_ROWS } } };
  }
  body.forEach((r, i) => {
    const cell = (k: string) => String((cols.has(k) ? r?.[cols.get(k)!] : "") ?? "").trim();
    if (!(r ?? []).some(c => String(c ?? "").trim())) return;
    const line = headerAt + i + 2;
    const errors: ImportMsg[] = [], warnings: ImportMsg[] = [];
    const title = cell("title").slice(0, 140);
    if (!title) errors.push({ msg: "Title is missing." });
    const category = categoryOf(cell("category"));
    if (!category) errors.push(cell("category") ? { msg: "Unknown category \"{v}\". Use one from the Lists sheet.", vars: { v: cell("category") } } : { msg: "Category is missing." });
    const type = typeOf(cell("type"));
    if (!type) errors.push({ msg: "Unknown type \"{v}\": use Made to order, In stock or Custom size.", vars: { v: cell("type") } });
    const price = num(cell("price"));
    if (!(price > 0)) errors.push(cell("price") ? { msg: "Price \"{v}\" is not a number above zero.", vars: { v: cell("price") } } : { msg: "Price is missing." });
    const currency = currencyFrom(cell("currency"), ctx.currency);
    if (!currency) errors.push({ msg: "Unknown currency \"{v}\": use RMB, USD or SAR.", vars: { v: cell("currency") } });
    // lead time (weeks) or stock
    let stock = "4";
    if (type === "In stock") {
      const s = num(cell("stock") || "0");
      if (!(s >= 0)) errors.push({ msg: "Stock must be a whole number." });
      stock = String(Math.round(s >= 0 ? s : 0));
    } else {
      const w = cell("lead") ? num(cell("lead")) : 4;
      if (!(w >= 1 && w <= 52)) errors.push({ msg: "Lead time must be 1 to 52 weeks." });
      else stock = String(Math.round(w));
      if (!cell("lead")) warnings.push({ msg: "No lead time: 4 weeks used." });
    }
    // size
    const unit = unitOf(cell("unit"));
    let dims: { width: number; depth: number; height: number } | null = null;
    let confirmSize: string | null = null;
    if (!unit) errors.push({ msg: "Unknown unit \"{v}\": use mm, cm or in.", vars: { v: cell("unit") } });
    else {
      dims = dimsToCm({ width: cell("width"), depth: cell("depth"), height: cell("height") }, unit);
      const p = sizeProblem(dims);
      if (p && "error" in p) errors.push({ msg: p.error });
      else if (p && "needsConfirm" in p) confirmSize = p.needsConfirm;
    }
    // variants and SKUs
    const colours = split(cell("colours"));
    const sku = cell("sku").slice(0, 40);
    const variants = (colours.length ? colours : ["Standard"]).map((name, k, all) => ({
      id: String(k + 1), name: name.slice(0, 60), sku: sku ? (all.length > 1 ? `${sku}-${k + 1}` : sku) : "", stock,
    }));
    // factory details
    const hs = cell("hs") ? cleanHsCode(cell("hs")) : null;
    if (cell("hs") && !hs) warnings.push({ msg: "HS code \"{v}\" is not 6 to 10 digits: left out.", vars: { v: cell("hs") } });
    const carton = cell("carton").split(/[x×*X]/).map(x => num(x));
    const packaging = carton.length === 3 && carton.every(v => v > 0) ? { packages: 1, length_cm: carton[0], width_cm: carton[1], height_cm: carton[2] } : {};
    if (cell("carton") && !("length_cm" in packaging)) warnings.push({ msg: "Carton size \"{v}\" not understood (use 120x80x60): left out.", vars: { v: cell("carton") } });
    const gross = num(cell("gross"));
    if (gross > 0) Object.assign(packaging, { gross_kg: gross });
    // photos
    const names = split(cell("photos"));
    const found: string[] = [];
    for (const n of names) {
      const hit = photos.get(base(n));
      if (hit) { if (!found.includes(hit)) found.push(hit); }
      else warnings.push({ msg: "Photo {name} was not among the files you chose.", vars: { name: n } });
    }
    if (!found.length) warnings.push({ msg: "No photos: add them before sending this listing for review." });
    // the same product twice in the file
    const key = `${title.toLowerCase()}|${sku.toLowerCase()}`;
    if (title && seen.has(key)) errors.push({ msg: "Same title and SKU as row {n}.", vars: { n: seen.get(key)! } });
    else if (title) seen.set(key, line);

    rows.push({
      line, title, photos: found, errors, warnings, confirmSize,
      body: errors.length ? null : {
        title, category, type, price: String(price), currency: currencyOf(currency), stock, variants,
        description: cell("description").slice(0, 4000) || undefined,
        dimensions_cm: dims, size_confirmed: false,
        is_returnable: type === "In stock",
        min_order_qty: cell("moq") ? cleanMoq(cell("moq")) : 1,
        ...(hs ? { hs_code: hs } : {}),
        packaging,
        images: [],
      },
    });
  });
  if (!rows.length) return { rows, problem: { msg: "The sheet has no products under the header." } };
  return { rows, problem: null };
}
