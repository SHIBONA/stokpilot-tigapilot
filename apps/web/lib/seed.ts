import type { Db } from "./db";
import { hashPassword } from "./auth";
import { demoCredentials, supabaseAuthConfigured } from "./config";

export const DEMO_OWNER_ID = "00000000-0000-4000-8000-000000000001";
export const SEED = 42;
/** Tanggal akhir penjualan yang dikunci: angka di tes, dokumen, dan demo dihitung dari tanggal ini. */
export const SEED_END_DATE = "2026-12-29";

export type Supplier = { id: string; name: string };

export const SUPPLIERS: Supplier[] = [
  { id: "SM", name: "PT Sumber Makmur" },
  { id: "AG", name: "CV Anugerah Grosir" },
  { id: "GJ", name: "Toko Grosir Jaya" },
];

export type CatalogOffer = {
  sku: string;
  supplier_id: string;
  supplier_name: string;
  unit_price_idr: number;
  moq: number;
  lead_time_days: number;
  stock_available: number;
};

export type Catalog = {
  version: 1;
  suppliers: Supplier[];
  offers: CatalogOffer[];
};

export type SkuSpec = {
  sku: string;
  name: string;
  category: string;
  pack_size: number;
  unit_cost_idr: number;
  mu: number;
  role: "kritis" | "waspada" | "aman";
  cheapest: "SM" | "AG" | "GJ";
  margin: number;
};

export const SKU_SPECS: SkuSpec[] = [
  // Minuman
  { sku: "MN01", name: "Air Mineral 600 ml", category: "Minuman", pack_size: 12, unit_cost_idr: 3200, mu: 9, role: "kritis", cheapest: "AG", margin: 1.2 },
  { sku: "MN02", name: "Teh Botol 350 ml", category: "Minuman", pack_size: 12, unit_cost_idr: 3600, mu: 7, role: "aman", cheapest: "AG", margin: 1.18 },
  { sku: "MN03", name: "Kopi Sachet 20 g", category: "Minuman", pack_size: 10, unit_cost_idr: 1700, mu: 11, role: "aman", cheapest: "AG", margin: 1.22 },
  { sku: "MN04", name: "Susu UHT 250 ml", category: "Minuman", pack_size: 12, unit_cost_idr: 5200, mu: 5, role: "aman", cheapest: "SM", margin: 1.18 },
  { sku: "MN05", name: "Teh Kotak 250 ml", category: "Minuman", pack_size: 12, unit_cost_idr: 4200, mu: 6, role: "aman", cheapest: "SM", margin: 1.2 },
  { sku: "MN06", name: "Minuman Isotonik 500 ml", category: "Minuman", pack_size: 6, unit_cost_idr: 6500, mu: 2.5, role: "aman", cheapest: "GJ", margin: 1.2 },
  // Mi & Makanan Instan
  { sku: "MI01", name: "Mi Instan Goreng", category: "Mi & Makanan Instan", pack_size: 10, unit_cost_idr: 3000, mu: 15, role: "kritis", cheapest: "SM", margin: 1.2 },
  { sku: "MI02", name: "Mi Instan Kuah Ayam", category: "Mi & Makanan Instan", pack_size: 10, unit_cost_idr: 2900, mu: 10, role: "kritis", cheapest: "GJ", margin: 1.2 },
  { sku: "MI03", name: "Mi Telur Kering 200 g", category: "Mi & Makanan Instan", pack_size: 5, unit_cost_idr: 8500, mu: 2, role: "aman", cheapest: "SM", margin: 1.2 },
  { sku: "MI04", name: "Sereal Instan 200 g", category: "Mi & Makanan Instan", pack_size: 6, unit_cost_idr: 14000, mu: 1.2, role: "aman", cheapest: "GJ", margin: 1.2 },
  { sku: "MI05", name: "Mi Instan Kari Ayam", category: "Mi & Makanan Instan", pack_size: 10, unit_cost_idr: 3100, mu: 12, role: "aman", cheapest: "AG", margin: 1.2 },
  { sku: "MI06", name: "Bihun Instan 60 g", category: "Mi & Makanan Instan", pack_size: 10, unit_cost_idr: 2500, mu: 5, role: "aman", cheapest: "SM", margin: 1.2 },
  // Bumbu & Bahan Masak
  { sku: "BR05", name: "Beras 5 kg", category: "Bumbu & Bahan Masak", pack_size: 1, unit_cost_idr: 70000, mu: 1.4, role: "kritis", cheapest: "SM", margin: 1.15 },
  { sku: "MG02", name: "Minyak Goreng 2 L", category: "Bumbu & Bahan Masak", pack_size: 2, unit_cost_idr: 34000, mu: 1.7, role: "kritis", cheapest: "AG", margin: 1.16 },
  { sku: "GP01", name: "Gula Pasir 1 kg", category: "Bumbu & Bahan Masak", pack_size: 1, unit_cost_idr: 15500, mu: 2.5, role: "kritis", cheapest: "SM", margin: 1.18 },
  { sku: "BM04", name: "Kecap Manis 275 ml", category: "Bumbu & Bahan Masak", pack_size: 6, unit_cost_idr: 8500, mu: 2.2, role: "aman", cheapest: "AG", margin: 1.2 },
  { sku: "BM05", name: "Tepung Terigu 1 kg", category: "Bumbu & Bahan Masak", pack_size: 1, unit_cost_idr: 12000, mu: 1.2, role: "aman", cheapest: "AG", margin: 1.18 },
  { sku: "BM06", name: "Saus Sambal 135 ml", category: "Bumbu & Bahan Masak", pack_size: 6, unit_cost_idr: 7500, mu: 1.8, role: "aman", cheapest: "SM", margin: 1.2 },
  // Perawatan Diri
  { sku: "PD01", name: "Sabun Mandi Batang 100 g", category: "Perawatan Diri", pack_size: 6, unit_cost_idr: 4200, mu: 4, role: "aman", cheapest: "SM", margin: 1.2 },
  { sku: "PD02", name: "Shampo Sachet 8 ml", category: "Perawatan Diri", pack_size: 12, unit_cost_idr: 700, mu: 10, role: "aman", cheapest: "AG", margin: 1.25 },
  { sku: "PD03", name: "Pasta Gigi 120 g", category: "Perawatan Diri", pack_size: 6, unit_cost_idr: 12000, mu: 1.5, role: "aman", cheapest: "SM", margin: 1.2 },
  { sku: "PD04", name: "Pembalut 10 Lembar", category: "Perawatan Diri", pack_size: 6, unit_cost_idr: 11000, mu: 1.1, role: "aman", cheapest: "GJ", margin: 1.2 },
  { sku: "PD05", name: "Sabun Mandi Cair 250 ml", category: "Perawatan Diri", pack_size: 6, unit_cost_idr: 13500, mu: 1.3, role: "aman", cheapest: "AG", margin: 1.2 },
  { sku: "PD06", name: "Sikat Gigi 1 pcs", category: "Perawatan Diri", pack_size: 12, unit_cost_idr: 4500, mu: 1.6, role: "aman", cheapest: "GJ", margin: 1.2 },
  // Kebersihan Rumah
  { sku: "KB01", name: "Deterjen Bubuk 800 g", category: "Kebersihan Rumah", pack_size: 4, unit_cost_idr: 18000, mu: 2, role: "aman", cheapest: "SM", margin: 1.2 },
  { sku: "KB02", name: "Sabun Cuci Piring 400 ml", category: "Kebersihan Rumah", pack_size: 6, unit_cost_idr: 8500, mu: 3, role: "aman", cheapest: "AG", margin: 1.2 },
  { sku: "KB03", name: "Pembersih Lantai 800 ml", category: "Kebersihan Rumah", pack_size: 4, unit_cost_idr: 14000, mu: 1.4, role: "aman", cheapest: "SM", margin: 1.2 },
  { sku: "KB04", name: "Pewangi Pakaian 800 ml", category: "Kebersihan Rumah", pack_size: 4, unit_cost_idr: 15000, mu: 1.2, role: "aman", cheapest: "GJ", margin: 1.2 },
  { sku: "KB05", name: "Tisu Gulung 250 Lembar", category: "Kebersihan Rumah", pack_size: 10, unit_cost_idr: 5200, mu: 2.4, role: "aman", cheapest: "GJ", margin: 1.22 },
  { sku: "KB06", name: "Pembersih Kaca 500 ml", category: "Kebersihan Rumah", pack_size: 6, unit_cost_idr: 11000, mu: 1.2, role: "aman", cheapest: "SM", margin: 1.2 },
  // Kebutuhan Bayi
  { sku: "BY01", name: "Popok Bayi M 20 pcs", category: "Kebutuhan Bayi", pack_size: 2, unit_cost_idr: 38000, mu: 1.4, role: "aman", cheapest: "SM", margin: 1.18 },
  { sku: "BY02", name: "Bubur Bayi Instan 120 g", category: "Kebutuhan Bayi", pack_size: 6, unit_cost_idr: 9500, mu: 1.8, role: "aman", cheapest: "AG", margin: 1.2 },
  { sku: "BY03", name: "Susu Formula 400 g", category: "Kebutuhan Bayi", pack_size: 2, unit_cost_idr: 68000, mu: 0.9, role: "aman", cheapest: "GJ", margin: 1.15 },
  { sku: "BY04", name: "Tisu Basah Bayi 50 Lembar", category: "Kebutuhan Bayi", pack_size: 6, unit_cost_idr: 9000, mu: 1.3, role: "aman", cheapest: "SM", margin: 1.2 },
  { sku: "BY05", name: "Biskuit Bayi 120 g", category: "Kebutuhan Bayi", pack_size: 6, unit_cost_idr: 8500, mu: 1.5, role: "aman", cheapest: "AG", margin: 1.2 },
  { sku: "BY06", name: "Sabun Bayi 200 ml", category: "Kebutuhan Bayi", pack_size: 6, unit_cost_idr: 10500, mu: 1.1, role: "aman", cheapest: "SM", margin: 1.2 },
  // Makanan Ringan
  { sku: "MR01", name: "Keripik Kentang 68 g", category: "Makanan Ringan", pack_size: 10, unit_cost_idr: 4500, mu: 6, role: "aman", cheapest: "AG", margin: 1.25 },
  { sku: "MR02", name: "Biskuit Cokelat 120 g", category: "Makanan Ringan", pack_size: 10, unit_cost_idr: 3800, mu: 4, role: "waspada", cheapest: "SM", margin: 1.25 },
  { sku: "MR03", name: "Kacang Atom 200 g", category: "Makanan Ringan", pack_size: 6, unit_cost_idr: 7500, mu: 2.2, role: "aman", cheapest: "GJ", margin: 1.22 },
  { sku: "MR04", name: "Wafer Vanila 100 g", category: "Makanan Ringan", pack_size: 10, unit_cost_idr: 3200, mu: 4.5, role: "aman", cheapest: "AG", margin: 1.25 },
  { sku: "MR05", name: "Keripik Singkong 150 g", category: "Makanan Ringan", pack_size: 8, unit_cost_idr: 5200, mu: 3, role: "aman", cheapest: "SM", margin: 1.25 },
  { sku: "MR06", name: "Permen Mint 50 g", category: "Makanan Ringan", pack_size: 12, unit_cost_idr: 2500, mu: 4, role: "aman", cheapest: "GJ", margin: 1.3 },
  // Kesehatan
  { sku: "KS01", name: "Parasetamol 500 mg 10 Tablet", category: "Kesehatan", pack_size: 5, unit_cost_idr: 4500, mu: 2.2, role: "waspada", cheapest: "SM", margin: 1.3 },
  { sku: "KS02", name: "Oralit Sachet 200 ml", category: "Kesehatan", pack_size: 10, unit_cost_idr: 1800, mu: 3.5, role: "aman", cheapest: "AG", margin: 1.3 },
  { sku: "KS03", name: "Vitamin C 500 mg 10 Tablet", category: "Kesehatan", pack_size: 5, unit_cost_idr: 5500, mu: 1.6, role: "aman", cheapest: "GJ", margin: 1.28 },
  { sku: "KS04", name: "Plester Luka 10 pcs", category: "Kesehatan", pack_size: 6, unit_cost_idr: 3500, mu: 1.4, role: "aman", cheapest: "SM", margin: 1.3 },
  { sku: "KS05", name: "Minyak Kayu Putih 30 ml", category: "Kesehatan", pack_size: 6, unit_cost_idr: 12500, mu: 1.5, role: "aman", cheapest: "AG", margin: 1.25 },
  { sku: "KS06", name: "Antiseptik Luka 30 ml", category: "Kesehatan", pack_size: 6, unit_cost_idr: 8000, mu: 1.2, role: "aman", cheapest: "GJ", margin: 1.25 },
];

export const CATEGORIES = [
  "Minuman",
  "Mi & Makanan Instan",
  "Bumbu & Bahan Masak",
  "Perawatan Diri",
  "Kebersihan Rumah",
  "Kebutuhan Bayi",
  "Makanan Ringan",
  "Kesehatan",
];

export type SeedProduct = {
  id: string;
  sku: string;
  name: string;
  category: string;
  pack_size: number;
  on_hand: number;
  on_order: number;
  unit_cost_idr: number;
  lead_time_days: number;
  sell_price_idr: number;
  active: true;
};

export type SeedSale = { sku: string; sold_at: string; qty: number; unit_price_idr: number };

export type SeedData = {
  products: SeedProduct[];
  sales: SeedSale[];
  catalog: Catalog;
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function addDays(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

const WEEKDAY_FACTOR = [1.16, 0.92, 0.94, 0.96, 1.0, 1.1, 1.2]; // Min..Min (getUTCDay: 0=Min)

/** Bangun katalog supplier (deterministik, tidak bergantung tanggal). */
export function buildCatalog(seed = SEED): Catalog {
  const rand = mulberry32(seed * 7919 + 13);
  const offers: CatalogOffer[] = [];
  for (const spec of SKU_SPECS) {
    const others = SUPPLIERS.map((s) => s.id).filter((id) => id !== spec.cheapest);
    // faktor harga: termurah 1.00; dua lainnya 1.03–1.12 (variasi 3–12%)
    const f1 = 1.03 + rand() * 0.045;
    const f2 = 1.075 + rand() * 0.045;
    const factor: Record<string, number> = {
      [spec.cheapest]: 1.0,
      [others[0]]: f1,
      [others[1]]: f2,
    };
    for (const supplier of SUPPLIERS) {
      const rawPrice = spec.unit_cost_idr * factor[supplier.id];
      const unitPrice = Math.round(rawPrice / 50) * 50;
      let moq: number;
      if (supplier.id === spec.cheapest) {
        moq = spec.pack_size;
      } else {
        const mult = 1 + Math.floor(rand() * 2); // 1x atau 2x pack
        moq = Math.min(24, spec.pack_size * mult);
        if (moq < spec.pack_size) moq = spec.pack_size;
      }
      const baseLead = supplier.id === "SM" ? 1 : 2;
      const leadSpan = supplier.id === "GJ" ? 3 : 2;
      const leadTime = Math.min(4, baseLead + Math.floor(rand() * leadSpan));
      const stock = Math.max(60, Math.ceil(spec.mu * 32)) + Math.floor(rand() * 96);
      offers.push({
        sku: spec.sku,
        supplier_id: supplier.id,
        supplier_name: supplier.name,
        unit_price_idr: unitPrice,
        moq,
        lead_time_days: supplier.id === spec.cheapest ? Math.min(leadTime, 3) : leadTime,
        stock_available: stock,
      });
    }
  }
  return { version: 1, suppliers: SUPPLIERS, offers };
}

/** Data seed lengkap: 48 SKU (8 kategori × 6), 60 hari penjualan, katalog 3 supplier. */
export function buildSeed(opts: { seed?: number; endDate: string }): SeedData {
  const seed = opts.seed ?? SEED;
  const endDate = opts.endDate;
  const catalog = buildCatalog(seed);
  const sales: SeedSale[] = [];
  const products: SeedProduct[] = [];
  const offerLead = (sku: string) => {
    const offers = catalog.offers.filter((o) => o.sku === sku);
    const cheapest = SKU_SPECS.find((s) => s.sku === sku)!.cheapest;
    return offers.find((o) => o.supplier_id === cheapest)?.lead_time_days ?? 2;
  };

  SKU_SPECS.forEach((spec, specIndex) => {
    const rand = mulberry32(seed * 1000 + specIndex * 37 + 5);
    const days: { sold_at: string; qty: number }[] = [];
    const phase = rand() * Math.PI * 2;
    for (let d = 0; d < 60; d++) {
      const date = addDays(endDate, d - 59);
      const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
      const trend = 0.92 + 0.16 * (d / 59) + 0.05 * Math.sin((d / 59) * Math.PI * 2 + phase);
      const noise = Math.max(0.5, Math.min(1.65, 1 + 0.2 * gaussian(rand)));
      const qty = Math.max(0, Math.round(spec.mu * WEEKDAY_FACTOR[weekday] * trend * noise));
      days.push({ sold_at: date, qty });
    }
    const sellPrice = Math.round((spec.unit_cost_idr * spec.margin) / 100) * 100;
    for (const day of days) {
      if (day.qty <= 0) continue;
      const rows = Math.min(5, Math.ceil(day.qty / 2));
      let remaining = day.qty;
      for (let r = 0; r < rows; r++) {
        const left = rows - r;
        const chunk = Math.ceil(remaining / left);
        remaining -= chunk;
        if (chunk > 0) sales.push({ sku: spec.sku, sold_at: day.sold_at, qty: chunk, unit_price_idr: sellPrice });
      }
    }
    const last28 = days.slice(-28);
    const mu28 = last28.reduce((sum, d) => sum + d.qty, 0) / 28;
    const lead = offerLead(spec.sku);
    let coverDays: number;
    if (spec.role === "kritis") coverDays = 0.7 * lead;
    else if (spec.role === "waspada") coverDays = lead + 1.5;
    else coverDays = lead + 9 + rand() * 3;
    const position = Math.max(0, Math.round(mu28 * coverDays));
    products.push({
      id: `00000000-0000-4000-8001-${String(specIndex + 1).padStart(12, "0")}`,
      sku: spec.sku,
      name: spec.name,
      category: spec.category,
      pack_size: spec.pack_size,
      on_hand: position,
      on_order: 0,
      unit_cost_idr: spec.unit_cost_idr,
      lead_time_days: lead,
      sell_price_idr: sellPrice,
      active: true,
    });
  });

  return { products, sales, catalog };
}

/** CSV untuk data/seed/sales.csv */
export function salesToCsv(sales: SeedSale[]): string {
  const lines = ["sold_at,sku,qty,unit_price_idr"];
  for (const s of sales) lines.push(`${s.sold_at},${s.sku},${s.qty},${s.unit_price_idr}`);
  return lines.join("\n") + "\n";
}

export async function seedDatabase(
  db: Db,
  opts: {
    ownerId?: string;
    name?: string;
    storeName?: string;
    email?: string;
    password?: string;
    reset?: boolean;
    endDate: string;
    seed?: number;
    data?: SeedData;
  },
): Promise<{ ownerId: string; products: number; sales: number; offers: number; endDate: string }> {
  const data = opts.data ?? buildSeed({ seed: opts.seed, endDate: opts.endDate });
  const ownerId = opts.ownerId ?? DEMO_OWNER_ID;
  const email = (opts.email ?? demoCredentials().email).toLowerCase();
  const password = opts.password ?? demoCredentials().password;

  const insertedSales = await db.tx(async (q) => {
    if (opts.reset) {
      // Hanya milik ownerId: basis data bisa dipakai toko lain.
      // audit_logs tidak boleh ikut terhapus (audit AAI010-1): lepaskan referensi run dulu, karena
      // menghapus agent_runs ikut menghapus langkah, PO, item, dan dispatch lewat cascade.
      await q.query("update audit_logs set run_id = null where owner_id = $1 and run_id is not null", [ownerId]);
      await q.query("delete from agent_runs where owner_id = $1", [ownerId]);
      await q.query("delete from products where owner_id = $1", [ownerId]); // cascade ke sales
    }
    await q.query(
      `insert into profiles (id, name, store_name, email) values ($1,$2,$3,$4)
       on conflict (id) do update set name = excluded.name, store_name = excluded.store_name, email = excluded.email`,
      [ownerId, opts.name ?? "Ihsan", opts.storeName ?? "Warung Kenanga", email],
    );
    if (!supabaseAuthConfigured()) {
      await q.query(
        `insert into local_users (id, email, password_hash) values ($1,$2,$3)
         on conflict (id) do update set email = excluded.email, password_hash = excluded.password_hash`,
        [ownerId, email, hashPassword(password)],
      );
    }
    const productIdBySku = new Map<string, string>();
    for (const p of data.products) {
      // id dari basis data, bukan p.id: produk yang sudah ada mempertahankan id lamanya.
      const saved = await q.query(
        `insert into products (owner_id, sku, name, category, pack_size, on_hand, on_order, unit_cost_idr, lead_time_days, active)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,true)
         on conflict (owner_id, sku) do update set name = excluded.name, category = excluded.category,
           pack_size = excluded.pack_size, on_hand = excluded.on_hand, on_order = excluded.on_order,
           unit_cost_idr = excluded.unit_cost_idr, lead_time_days = excluded.lead_time_days, active = true
         returning id`,
        [ownerId, p.sku, p.name, p.category, p.pack_size, p.on_hand, p.on_order, p.unit_cost_idr, p.lead_time_days],
      );
      productIdBySku.set(p.sku, saved.rows[0].id);
    }
    // Lewati (SKU, tanggal) yang sudah terisi agar seed ulang tanpa reset tidak menggandakan penjualan.
    const existing = await q.query(
      "select distinct product_id, to_char(sold_at, 'YYYY-MM-DD') as sold_at from sales where owner_id = $1",
      [ownerId],
    );
    const filled = new Set(existing.rows.map((r) => `${r.product_id}|${r.sold_at}`));
    const sales = data.sales.filter((s) => !filled.has(`${productIdBySku.get(s.sku)}|${s.sold_at}`));
    const chunkSize = 400;
    for (let i = 0; i < sales.length; i += chunkSize) {
      const chunk = sales.slice(i, i + chunkSize);
      const values: string[] = [];
      const params: unknown[] = [];
      chunk.forEach((s, idx) => {
        const base = idx * 5;
        values.push(`($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5})`);
        params.push(ownerId, productIdBySku.get(s.sku), s.sold_at, s.qty, s.unit_price_idr);
      });
      await q.query(
        `insert into sales (owner_id, product_id, sold_at, qty, unit_price_idr) values ${values.join(",")}`,
        params,
      );
    }
    return sales.length;
  });

  return {
    ownerId,
    products: data.products.length,
    sales: insertedSales,
    offers: data.catalog.offers.length,
    endDate: data.sales[data.sales.length - 1]?.sold_at ?? opts.endDate,
  };
}
