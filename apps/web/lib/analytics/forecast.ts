import type {
  InventoryRow,
  OfferMap,
  Priority,
  ProductInput,
  RestockItem,
  RestockPlan,
  SaleInput,
} from "./types";

export const Z_SERVICE_95 = 1.645;

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return isoDate(d);
}

/** Daftar tanggal YYYY-MM-DD dari asOf mundur (days-1) hari, urut naik. */
export function dateWindow(asOf: string, days: number): string[] {
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) out.push(addDays(asOf, -i));
  return out;
}

/** Rata-rata harian (termasuk hari tanpa penjualan) dan simpangan baku populasi. */
export function dailyDemandStats(dailyQty: number[]): { mu: number; sigma: number; total: number } {
  const n = dailyQty.length;
  if (n === 0) return { mu: 0, sigma: 0, total: 0 };
  const total = dailyQty.reduce((a, b) => a + b, 0);
  const mu = total / n;
  const variance = dailyQty.reduce((acc, q) => acc + (q - mu) ** 2, 0) / n;
  return { mu, sigma: Math.sqrt(variance), total };
}

export function roundUpToPack(qty: number, packSize: number): number {
  const pack = Math.max(1, Math.round(packSize));
  return Math.ceil(qty / pack) * pack;
}

export function leadTimeFor(product: ProductInput): number {
  return Math.max(1, Math.min(14, Math.round(product.lead_time_days || 2)));
}

export function safetyStock(sigma: number, leadTimeDays: number): number {
  return Math.ceil(Z_SERVICE_95 * sigma * Math.sqrt(Math.max(0, leadTimeDays)));
}

export function reorderPoint(mu: number, leadTimeDays: number, ss: number): number {
  return Math.ceil(mu * leadTimeDays + ss);
}

/**
 * Normalisasi filter kategori dari argumen tool/LLM: "all", "semua", "*", atau kosong
 * berarti tanpa filter (semua kategori).
 */
export function normalizeCategoryFilter(category?: string | null): string | undefined {
  const value = typeof category === "string" ? category.trim() : "";
  if (!value) return undefined;
  if (["all", "semua", "*"].includes(value.toLowerCase())) return undefined;
  return value;
}

/** Hitung status inventori seluruh SKU aktif (atau per kategori) untuk 28 hari terakhir. */
export function computeInventoryStatus(
  products: ProductInput[],
  sales: SaleInput[],
  asOf: string,
  opts: { days?: number; category?: string } = {},
): InventoryRow[] {
  const days = Math.min(60, Math.max(1, opts.days ?? 28));
  const categoryFilter = normalizeCategoryFilter(opts.category);
  const window = dateWindow(asOf, days);
  const index = new Map(window.map((d, i) => [d, i]));
  const series = new Map<string, number[]>();
  for (const product of products) series.set(product.sku, new Array(window.length).fill(0));
  for (const sale of sales) {
    const arr = series.get(sale.sku);
    if (!arr) continue;
    const i = index.get(typeof sale.sold_at === "string" ? sale.sold_at.slice(0, 10) : isoDate(new Date(sale.sold_at)));
    if (i === undefined) continue;
    arr[i] += sale.qty;
  }

  const rows: InventoryRow[] = [];
  for (const product of products) {
    if (!product.active) continue;
    if (categoryFilter && product.category.toLowerCase() !== categoryFilter.toLowerCase()) continue;
    const stats = dailyDemandStats(series.get(product.sku) ?? []);
    // Fallback toko baru: bila belum ada penjualan sama sekali di jendela, pakai estimasi
    // penjualan harian manual (μ = estimasi, σ = 0) agar ROP tetap bisa dihitung.
    const estimate = Number(product.daily_sales_estimate ?? 0);
    const useEstimate = stats.total <= 0 && Number.isFinite(estimate) && estimate > 0;
    const mu = useEstimate ? estimate : stats.mu;
    const sigma = useEstimate ? 0 : stats.sigma;
    const lead = leadTimeFor(product);
    const ss = safetyStock(sigma, lead);
    const rop = reorderPoint(mu, lead, ss);
    const position = product.on_hand + product.on_order;
    const daysCover = mu > 0 ? position / mu : null;
    let priority: Priority;
    if (mu <= 0) priority = "Aman";
    else if (position <= rop) priority = "Kritis";
    else if (daysCover !== null && daysCover <= lead + 3) priority = "Waspada";
    else priority = "Aman";
    rows.push({
      sku: product.sku,
      name: product.name,
      category: product.category,
      pack_size: product.pack_size,
      on_hand: product.on_hand,
      on_order: product.on_order,
      position,
      unit_cost_idr: product.unit_cost_idr,
      stock_value_idr: product.on_hand * product.unit_cost_idr,
      lead_time_days: lead,
      mu: round(mu, 3),
      sigma: round(sigma, 3),
      safety_stock: ss,
      rop,
      days_cover: daysCover === null ? null : round(daysCover, 2),
      priority,
    });
  }
  return rows.sort((a, b) => {
    const rank = { Kritis: 0, Waspada: 1, Aman: 2 } as const;
    if (rank[a.priority] !== rank[b.priority]) return rank[a.priority] - rank[b.priority];
    const da = a.days_cover ?? Number.POSITIVE_INFINITY;
    const db = b.days_cover ?? Number.POSITIVE_INFINITY;
    if (da !== db) return da - db;
    return a.sku.localeCompare(b.sku);
  });
}

export function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function rupiah(value: number): string {
  return "Rp" + Math.round(value).toLocaleString("id-ID");
}

export function formatNumber(value: number, digits = 1): string {
  return value.toLocaleString("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/**
 * Mesin rencana restock deterministik (lihat docs/ANALYTICS.md).
 * - μ, σ dari penjualan harian 28 hari terakhir.
 * - safety_stock = ceil(1,645 × σ × √L); ROP = ceil(μ×L + safety_stock).
 * - qty_target = ceil(μ×(L+horizon) + safety_stock − posisi), dibulatkan ke atas ke kelipatan
 *   pack_size, minimal MOQ baseline (penawaran termurah yang ada stoknya).
 * - Hanya SKU Kritis & Waspada yang menjadi kandidat; prioritas Kritis (hari tutup terkecil)
 *   lalu Waspada; optimasi anggaran mencoba qty lebih kecil sebelum melewati item.
 */
export function computeRestockPlan(input: {
  products: ProductInput[];
  sales: SaleInput[];
  offers: OfferMap;
  budgetIdr: number;
  asOf: string;
  horizonDays?: number;
  category?: string;
}): RestockPlan & { inventory: InventoryRow[] } {
  const horizon = Math.min(30, Math.max(1, Math.round(input.horizonDays ?? 7)));
  const inventory = computeInventoryStatus(input.products, input.sales, input.asOf, {
    days: 28,
    category: input.category,
  });
  const counts = { Kritis: 0, Waspada: 0, Aman: 0 } as Record<Priority, number>;
  for (const row of inventory) counts[row.priority]++;

  const skipped: { sku: string; name: string; reason: string }[] = [];
  const candidates: RestockItem[] = [];

  for (const row of inventory) {
    if (row.priority === "Aman") continue;
    if (row.mu <= 0) continue;
    const offers = (input.offers[row.sku] ?? []).filter((o) => o.stock_available > 0);
    if (offers.length === 0) {
      skipped.push({ sku: row.sku, name: row.name, reason: "Belum ada penawaran pemasok yang tersedia." });
      continue;
    }
    const baseline = [...offers].sort(
      (a, b) =>
        a.unit_price_idr - b.unit_price_idr ||
        a.lead_time_days - b.lead_time_days ||
        a.supplier_id.localeCompare(b.supplier_id),
    )[0];
    const rawQty = Math.ceil(row.mu * (row.lead_time_days + horizon) + row.safety_stock - row.position);
    if (rawQty <= 0) {
      skipped.push({ sku: row.sku, name: row.name, reason: "Kebutuhan sudah tercakup posisi stok saat ini." });
      continue;
    }
    const minOrder = roundUpToPack(Math.max(rawQty, baseline.moq), row.pack_size);
    const estCost = minOrder * baseline.unit_price_idr;
    const alasanUtama =
      row.priority === "Kritis"
        ? `Kritis: posisi ${row.position} ≤ ROP ${row.rop}`
        : `Waspada: penutupan ${formatNumber(row.days_cover ?? 0)} hari ≤ ${row.lead_time_days + 3} hari`;
    const rationale = `${alasanUtama}; perkiraan habis ${formatNumber(row.days_cover ?? 0)} hari; target ${minOrder} pcs untuk horizon ${horizon} hari (L=${row.lead_time_days}).`;
    candidates.push({
      ...row,
      qty: minOrder,
      desired_qty: minOrder,
      moq: baseline.moq,
      unit_price_estimate: baseline.unit_price_idr,
      estimated_cost: estCost,
      rationale,
      reason_code: row.priority === "Kritis" ? "CRITICAL" : "WATCH",
    });
  }

  const rank: Record<Priority, number> = { Kritis: 0, Waspada: 1, Aman: 2 };
  candidates.sort((a, b) => {
    if (rank[a.priority] !== rank[b.priority]) return rank[a.priority] - rank[b.priority];
    const da = a.days_cover ?? Number.POSITIVE_INFINITY;
    const db = b.days_cover ?? Number.POSITIVE_INFINITY;
    if (da !== db) return da - db;
    return a.sku.localeCompare(b.sku);
  });

  let remaining = Math.max(0, Math.round(input.budgetIdr));
  const funded: RestockItem[] = [];
  for (const item of candidates) {
    if (item.estimated_cost <= remaining) {
      funded.push(item);
      remaining -= item.estimated_cost;
      continue;
    }
    const minOrder = roundUpToPack(item.moq, item.pack_size);
    const packCost = item.pack_size * item.unit_price_estimate;
    const affordableQty = Math.floor(remaining / packCost) * item.pack_size;
    if (affordableQty >= minOrder && affordableQty < item.qty) {
      const reduced: RestockItem = {
        ...item,
        qty: affordableQty,
        estimated_cost: affordableQty * item.unit_price_estimate,
        rationale: `${item.rationale} Qty dikurangi dari ${item.qty} agar sesuai anggaran.`,
      };
      funded.push(reduced);
      remaining -= reduced.estimated_cost;
    } else {
      skipped.push({
        sku: item.sku,
        name: item.name,
        reason: `Memerlukan ${rupiah(item.estimated_cost)} (estimasi), melebihi sisa anggaran ${rupiah(remaining)}.`,
      });
    }
  }

  return {
    as_of: input.asOf,
    budget_idr: input.budgetIdr,
    horizon_days: horizon,
    total_estimated_idr: funded.reduce((sum, item) => sum + item.estimated_cost, 0),
    candidate_count: candidates.length,
    items: funded,
    skipped,
    counts,
    inventory,
  };
}
