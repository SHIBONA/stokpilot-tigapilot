import crypto from "node:crypto";
import type { Db, Queryable } from "../db";
import { HttpError } from "./loop";

/**
 * Inventori milik pemilik toko: master produk + stok awal (`products`), dan impor
 * riwayat penjualan CSV (`sales`). Semua query difilter `owner_id`.
 */

export type InventoryProduct = {
  id: string;
  sku: string;
  name: string;
  category: string;
  pack_size: number;
  on_hand: number;
  on_order: number;
  unit_cost_idr: number;
  lead_time_days: number;
  daily_sales_estimate: number | null;
  active: boolean;
};

export type SalesSummary = {
  rows: number;
  products: number;
  first_sold_at: string | null;
  last_sold_at: string | null;
};

export type SalesImportResult = {
  imported_rows: number;
  aggregated_rows: number;
  skus: number;
  from: string;
  to: string;
};

const SKU_RE = /^[A-Z0-9][A-Z0-9._-]{0,23}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mapProduct(row: any): InventoryProduct {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    category: row.category,
    pack_size: Number(row.pack_size),
    on_hand: Number(row.on_hand),
    on_order: Number(row.on_order),
    unit_cost_idr: Number(row.unit_cost_idr),
    lead_time_days: Number(row.lead_time_days),
    daily_sales_estimate: row.daily_sales_estimate === null || row.daily_sales_estimate === undefined ? null : Number(row.daily_sales_estimate),
    active: Boolean(row.active),
  };
}

function text(v: unknown, label: string, min: number, max: number): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (s.length < min || s.length > max) {
    throw new HttpError(400, "VALIDATION_ERROR", `${label} wajib diisi (${min}–${max} karakter).`);
  }
  return s;
}

function intNum(v: unknown, label: string, min: number, max: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) {
    throw new HttpError(400, "VALIDATION_ERROR", `${label} harus bilangan bulat ${min}–${max}.`);
  }
  return n;
}

function optionalEstimate(v: unknown): number | null {
  if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) return null;
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) {
    throw new HttpError(400, "VALIDATION_ERROR", "Estimasi penjualan harian harus angka 0–1.000.000.");
  }
  return Math.round(n * 100) / 100;
}

function normalizeSku(v: unknown): string {
  const sku = typeof v === "string" ? v.trim().toUpperCase() : "";
  if (!SKU_RE.test(sku)) {
    throw new HttpError(400, "VALIDATION_ERROR", "SKU wajib 1–24 karakter (huruf, angka, titik, minus, garis bawah).");
  }
  return sku;
}

export async function listInventory(q: Queryable, ownerId: string): Promise<InventoryProduct[]> {
  const res = await q.query("select * from products where owner_id = $1 order by sku", [ownerId]);
  return res.rows.map(mapProduct);
}

export async function getSalesSummary(q: Queryable, ownerId: string): Promise<SalesSummary> {
  const res = await q.query(
    `select count(*)::int as rows,
            count(distinct product_id)::int as products,
            to_char(min(sold_at), 'YYYY-MM-DD') as first_sold_at,
            to_char(max(sold_at), 'YYYY-MM-DD') as last_sold_at
     from sales where owner_id = $1`,
    [ownerId],
  );
  const r = res.rows[0] ?? {};
  return {
    rows: Number(r.rows ?? 0),
    products: Number(r.products ?? 0),
    first_sold_at: r.first_sold_at ? String(r.first_sold_at) : null,
    last_sold_at: r.last_sold_at ? String(r.last_sold_at) : null,
  };
}

export async function createProduct(
  db: Db,
  ownerId: string,
  input: {
    sku?: unknown;
    name?: unknown;
    category?: unknown;
    pack_size?: unknown;
    on_hand?: unknown;
    on_order?: unknown;
    unit_cost_idr?: unknown;
    lead_time_days?: unknown;
    daily_sales_estimate?: unknown;
  },
): Promise<InventoryProduct> {
  const sku = normalizeSku(input.sku);
  const name = text(input.name, "Nama produk", 2, 100);
  const category = text(input.category, "Kategori", 2, 40);
  const packSize = intNum(input.pack_size ?? 1, "Isi per pack", 1, 100_000);
  const onHand = intNum(input.on_hand ?? 0, "Stok awal", 0, 1_000_000);
  const onOrder = intNum(input.on_order ?? 0, "Stok dalam pesanan", 0, 1_000_000);
  const unitCost = intNum(input.unit_cost_idr ?? 0, "Harga modal", 0, 1_000_000_000);
  const lead = intNum(input.lead_time_days ?? 2, "Lead time", 1, 14);
  const estimate = optionalEstimate(input.daily_sales_estimate);

  const existing = await db.query("select id from products where owner_id = $1 and sku = $2", [ownerId, sku]);
  if (existing.rows.length > 0) {
    throw new HttpError(409, "SKU_TAKEN", `SKU ${sku} sudah ada di toko ini.`);
  }

  const res = await db.query(
    `insert into products
       (id, owner_id, sku, name, category, pack_size, on_hand, on_order, unit_cost_idr, lead_time_days, daily_sales_estimate, active)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true)
     returning *`,
    [
      crypto.randomUUID(),
      ownerId,
      sku,
      name,
      category,
      packSize,
      onHand,
      onOrder,
      unitCost,
      lead,
      estimate,
    ],
  );
  return mapProduct(res.rows[0]);
}

export async function updateProduct(
  db: Db,
  ownerId: string,
  id: string,
  input: {
    name?: unknown;
    category?: unknown;
    pack_size?: unknown;
    on_hand?: unknown;
    on_order?: unknown;
    unit_cost_idr?: unknown;
    lead_time_days?: unknown;
    daily_sales_estimate?: unknown;
    active?: unknown;
  },
): Promise<InventoryProduct> {
  if (!UUID_RE.test(id)) throw new HttpError(404, "PRODUCT_NOT_FOUND", "Produk tidak ditemukan.");
  const current = await db.query("select * from products where id = $1 and owner_id = $2", [id, ownerId]);
  if (current.rows.length === 0) {
    throw new HttpError(404, "PRODUCT_NOT_FOUND", "Produk tidak ditemukan.");
  }
  const row = current.rows[0];
  const has = (key: string) => Object.prototype.hasOwnProperty.call(input, key) && (input as any)[key] !== undefined;
  const name = has("name") ? text(input.name, "Nama produk", 2, 100) : row.name;
  const category = has("category") ? text(input.category, "Kategori", 2, 40) : row.category;
  const packSize = has("pack_size")
    ? intNum(input.pack_size, "Isi per pack", 1, 100_000)
    : Number(row.pack_size);
  const onHand = has("on_hand")
    ? intNum(input.on_hand, "Stok", 0, 1_000_000)
    : Number(row.on_hand);
  const onOrder = has("on_order")
    ? intNum(input.on_order, "Stok dalam pesanan", 0, 1_000_000)
    : Number(row.on_order);
  const unitCost = has("unit_cost_idr")
    ? intNum(input.unit_cost_idr, "Harga modal", 0, 1_000_000_000)
    : Number(row.unit_cost_idr);
  const lead = has("lead_time_days")
    ? intNum(input.lead_time_days, "Lead time", 1, 14)
    : Number(row.lead_time_days);
  const estimate = has("daily_sales_estimate")
    ? optionalEstimate(input.daily_sales_estimate)
    : row.daily_sales_estimate === null || row.daily_sales_estimate === undefined
      ? null
      : Number(row.daily_sales_estimate);
  const active = typeof input.active === "boolean" ? input.active : Boolean(row.active);

  const res = await db.query(
    `update products set name = $1, category = $2, pack_size = $3, on_hand = $4, on_order = $5,
       unit_cost_idr = $6, lead_time_days = $7, daily_sales_estimate = $8, active = $9
     where id = $10 and owner_id = $11 returning *`,
    [name, category, packSize, onHand, onOrder, unitCost, lead, estimate, active, id, ownerId],
  );
  return mapProduct(res.rows[0]);
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function validDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * Impor penjualan dari CSV `sold_at,sku,qty[,unit_price_idr]`.
 * Idempoten per (SKU, tanggal): baris lama untuk pasangan yang sama diganti.
 * Semua-atau-tidak-sama sekali: satu baris salah membatalkan seluruh impor.
 */
export async function importSalesCsv(db: Db, ownerId: string, csv: unknown): Promise<SalesImportResult> {
  if (typeof csv !== "string") {
    throw new HttpError(400, "VALIDATION_ERROR", "CSV wajib berupa teks.");
  }
  if (csv.length > 2_000_000) {
    throw new HttpError(400, "VALIDATION_ERROR", "Berkas CSV terlalu besar (maks 2 MB).");
  }
  const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
  const headerIdx = lines.findIndex((l) => l.trim().length > 0);
  if (headerIdx === -1) throw new HttpError(400, "VALIDATION_ERROR", "CSV kosong.");
  const header = parseCsvLine(lines[headerIdx]).map((h) => h.toLowerCase());
  if (header[0] !== "sold_at" || header[1] !== "sku" || header[2] !== "qty") {
    throw new HttpError(400, "VALIDATION_ERROR", "Header CSV harus: sold_at,sku,qty,unit_price_idr");
  }
  const priceIdx = header.indexOf("unit_price_idr");

  const productRes = await db.query("select id, sku, unit_cost_idr from products where owner_id = $1", [ownerId]);
  const bySku = new Map<string, { id: string; unit_cost_idr: number }>();
  for (const row of productRes.rows) {
    bySku.set(String(row.sku).toUpperCase(), { id: row.id, unit_cost_idr: Number(row.unit_cost_idr) });
  }

  type Aggregated = { product_id: string; sold_at: string; qty: number; unit_price_idr: number };
  const aggregated = new Map<string, Aggregated>();
  const errors: string[] = [];
  let dataRows = 0;

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) continue;
    const lineNo = i + 1;
    const cols = parseCsvLine(raw);
    if (cols.every((c) => c === "")) continue;
    dataRows++;
    if (dataRows > 5000) {
      throw new HttpError(400, "VALIDATION_ERROR", "Maksimal 5000 baris penjualan per impor.");
    }
    const soldAt = (cols[0] ?? "").slice(0, 10);
    if (!validDate(soldAt)) {
      errors.push(`Baris ${lineNo}: tanggal "${cols[0] ?? ""}" tidak valid (format YYYY-MM-DD).`);
      continue;
    }
    const sku = (cols[1] ?? "").toUpperCase();
    const product = bySku.get(sku);
    if (!product) {
      errors.push(`Baris ${lineNo}: SKU ${sku || "(kosong)"} tidak ditemukan.`);
      continue;
    }
    const qty = Number(cols[2]);
    if (!Number.isInteger(qty) || qty <= 0 || qty > 1_000_000) {
      errors.push(`Baris ${lineNo}: qty harus bilangan bulat positif.`);
      continue;
    }
    let price = product.unit_cost_idr > 0 ? product.unit_cost_idr : 1;
    if (priceIdx >= 0 && cols[priceIdx] !== undefined && cols[priceIdx] !== "") {
      const p = Number(cols[priceIdx]);
      if (!Number.isInteger(p) || p <= 0 || p > 1_000_000_000) {
        errors.push(`Baris ${lineNo}: unit_price_idr harus bilangan bulat positif.`);
        continue;
      }
      price = p;
    }
    const key = `${product.id}|${soldAt}`;
    const prev = aggregated.get(key);
    if (prev) {
      prev.qty += qty;
      if (prev.qty > 1_000_000) {
        errors.push(`Baris ${lineNo}: total qty per SKU/tanggal melebihi 1.000.000.`);
      }
    } else {
      aggregated.set(key, { product_id: product.id, sold_at: soldAt, qty, unit_price_idr: price });
    }
  }

  if (errors.length > 0) {
    const shown = errors.slice(0, 3).join(" ");
    const more = errors.length > 3 ? ` (+${errors.length - 3} baris lain)` : "";
    throw new HttpError(400, "VALIDATION_ERROR", `Impor dibatalkan: ${shown}${more}`);
  }
  if (aggregated.size === 0) {
    throw new HttpError(400, "VALIDATION_ERROR", "Tidak ada baris penjualan untuk diimpor.");
  }

  const rows = [...aggregated.values()].sort((a, b) => a.sold_at.localeCompare(b.sold_at));
  await db.tx(async (q) => {
    for (const r of rows) {
      await q.query("delete from sales where owner_id = $1 and product_id = $2 and sold_at = $3", [
        ownerId,
        r.product_id,
        r.sold_at,
      ]);
      await q.query(
        "insert into sales (owner_id, product_id, sold_at, qty, unit_price_idr) values ($1,$2,$3,$4,$5)",
        [ownerId, r.product_id, r.sold_at, r.qty, r.unit_price_idr],
      );
    }
  });

  return {
    imported_rows: dataRows,
    aggregated_rows: rows.length,
    skus: new Set(rows.map((r) => r.product_id)).size,
    from: rows[0].sold_at,
    to: rows[rows.length - 1].sold_at,
  };
}
