/**
 * Backtest dampak 14 hari (simulasi data sintetis): titik pesan ulang statis vs rencana StokPilot.
 * Jalankan dari apps/web: bun run backtest. Metode, asumsi, dan hasil: docs/EVAL_RESULTS.md.
 */
import {
  addDays,
  computeInventoryStatus,
  computeRestockPlan,
  roundUpToPack,
  selectSuppliersWithinBudget,
  sortOffers,
  type OfferMap,
  type ProductInput,
  type SaleInput,
} from "../apps/web/lib/analytics";
import { buildSeed, SEED, SEED_END_DATE } from "../apps/web/lib/seed";

export const DAYS = 14;
/** Hari ke-1, 4, 8, 11: dua kali seminggu, pagi sebelum toko buka. */
export const ORDER_DAYS = [0, 3, 7, 10];
export const BUDGET_IDR = 3_000_000;
const HORIZON_DAYS = 7;

type Order = { sku: string; qty: number; cost: number; leadDays: number };
/** recorded = penjualan yang tercatat sampai asOf (kemarin). */
export type Policy = (products: ProductInput[], recorded: SaleInput[], asOf: string) => Order[];
export type Scenario = { products: ProductInput[]; sales: SaleInput[]; offers: OfferMap; endDate: string };

export function seedScenario(seed = SEED): Scenario {
  const data = buildSeed({ seed, endDate: SEED_END_DATE });
  const offers: OfferMap = {};
  for (const o of data.catalog.offers) (offers[o.sku] ??= []).push(o);
  return { products: data.products, sales: data.sales, offers, endDate: SEED_END_DATE };
}

const startDate = (s: Scenario) => addDays(s.endDate, -(DAYS - 1));

/**
 * Tanpa agen: titik pesan dan jumlah pesan (7 hari penjualan) dihitung sekali sebelum simulasi.
 * early = ikut memesan saat stok tinggal L+3 hari (aturan Waspada StokPilot), untuk mengukur
 * seberapa besar selisih yang berasal dari memesan lebih awal.
 */
export function staticPolicy(s: Scenario, early = false): Policy {
  const start = startDate(s);
  const history = s.sales.filter((sale) => sale.sold_at < start);
  const fixed = new Map(computeInventoryStatus(s.products, history, addDays(start, -1)).map((r) => [r.sku, r]));
  return (products) => {
    const cover = (p: ProductInput) => (p.on_hand + p.on_order) / fixed.get(p.sku)!.mu;
    let remaining = BUDGET_IDR;
    const orders: Order[] = [];
    const due = products.filter((p) => {
      const { mu, rop, lead_time_days } = fixed.get(p.sku)!;
      return mu > 0 && (p.on_hand + p.on_order <= rop || (early && cover(p) <= lead_time_days + 3));
    });
    for (const p of due.sort((a, b) => cover(a) - cover(b))) {
      const offer = sortOffers(s.offers[p.sku])[0];
      const qty = roundUpToPack(Math.max(fixed.get(p.sku)!.mu * HORIZON_DAYS, offer.moq), p.pack_size);
      const cost = qty * offer.unit_price_idr;
      if (cost > remaining) continue;
      remaining -= cost;
      orders.push({ sku: p.sku, qty, cost, leadDays: offer.lead_time_days });
    }
    return orders;
  };
}

/** Mesin yang sama dengan aplikasi; semua draf dianggap disetujui tanpa perubahan. */
export function stokpilotPolicy(s: Scenario): Policy {
  return (products, sales, asOf) => {
    const plan = computeRestockPlan({ products, sales, offers: s.offers, budgetIdr: BUDGET_IDR, asOf, horizonDays: HORIZON_DAYS });
    return selectSuppliersWithinBudget(plan.items, s.offers, BUDGET_IDR).selected.map((i) => ({
      sku: i.sku,
      qty: i.qty,
      cost: i.subtotal_idr,
      leadDays: s.offers[i.sku].find((o) => o.supplier_id === i.supplier_id)!.lead_time_days,
    }));
  };
}

export function simulate(s: Scenario, policy: Policy) {
  const start = startDate(s);
  const products = s.products.map((p) => ({ ...p }));
  const bySku = new Map(products.map((p) => [p.sku, p]));
  const recorded = s.sales.filter((sale) => sale.sold_at < start);
  const demand = new Map<string, number>();
  const demandBySku = new Map<string, number>();
  for (const sale of s.sales) {
    if (sale.sold_at < start) continue;
    const key = `${sale.sku}|${sale.sold_at}`;
    demand.set(key, (demand.get(key) ?? 0) + sale.qty);
    demandBySku.set(sale.sku, (demandBySku.get(sale.sku) ?? 0) + sale.qty);
  }
  let transit: { sku: string; qty: number; arrives: number }[] = [];
  const spendPerOrder: number[] = [];
  const stockoutPerDay: number[] = [];
  let unmetUnits = 0;

  for (let day = 0; day < DAYS; day++) {
    const date = addDays(start, day);
    for (const t of transit.filter((x) => x.arrives === day)) {
      const p = bySku.get(t.sku)!;
      p.on_hand += t.qty;
      p.on_order -= t.qty;
    }
    transit = transit.filter((x) => x.arrives > day);
    if (ORDER_DAYS.includes(day)) {
      const orders = policy(products, recorded, addDays(date, -1));
      for (const o of orders) {
        bySku.get(o.sku)!.on_order += o.qty;
        transit.push({ sku: o.sku, qty: o.qty, arrives: day + o.leadDays });
      }
      spendPerOrder.push(orders.reduce((sum, o) => sum + o.cost, 0));
    }
    let stockouts = 0;
    for (const p of products) {
      const want = demand.get(`${p.sku}|${date}`) ?? 0;
      const sold = Math.min(want, p.on_hand);
      p.on_hand -= sold;
      if (sold > 0) recorded.push({ sku: p.sku, sold_at: date, qty: sold });
      if (sold < want) stockouts++;
      unmetUnits += want - sold;
    }
    stockoutPerDay.push(stockouts);
  }

  // Stok berlebih = posisi akhir (termasuk yang masih dikirim) di atas permintaan 14 hari yang sebenarnya.
  const overstockIdr = products.reduce(
    (sum, p) => sum + Math.max(0, p.on_hand + p.on_order - (demandBySku.get(p.sku) ?? 0)) * p.unit_cost_idr,
    0,
  );
  return {
    stockoutDays: stockoutPerDay.reduce((a, b) => a + b, 0),
    stockoutPerDay,
    unmetUnits,
    overstockIdr: Math.round(overstockIdr),
    spendPerOrder,
    spendIdr: spendPerOrder.reduce((a, b) => a + b, 0),
    products,
  };
}

export function runBacktest(seed = SEED) {
  const s = seedScenario(seed);
  return {
    statis: simulate(s, staticPolicy(s)),
    statisLebihAwal: simulate(s, staticPolicy(s, true)),
    stokpilot: simulate(s, stokpilotPolicy(s)),
  };
}

if (import.meta.main) {
  const cap = BUDGET_IDR * ORDER_DAYS.length;
  console.log("Simulasi data sintetis, SEED=" + SEED);
  console.table(
    Object.fromEntries(
      Object.entries(runBacktest()).map(([name, r]) => [
        name,
        {
          "hari-produk stok habis": r.stockoutDays,
          "unit tak terpenuhi": r.unmetUnits,
          "stok berlebih (Rp)": r.overstockIdr,
          "belanja (Rp)": r.spendIdr,
          "pemakaian anggaran": ((r.spendIdr / cap) * 100).toFixed(1) + "%",
          "belanja terbesar (Rp)": Math.max(...r.spendPerOrder),
        },
      ]),
    ),
  );
  // Apakah hasil di atas hanya kebetulan satu data? Ulangi pada 300 data acak (SEED 1-300).
  const runs = Array.from({ length: 300 }, (_, i) => runBacktest(i + 1));
  const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const wins = runs.filter((r) => r.stokpilot.stockoutDays < r.statis.stockoutDays).length;
  console.log(
    `SEED 1-300: StokPilot lebih sedikit stok habis di ${wins} dari 300; median ` +
      `${median(runs.map((r) => r.statis.stockoutDays))} (statis), ` +
      `${median(runs.map((r) => r.statisLebihAwal.stockoutDays))} (statis lebih awal), ` +
      `${median(runs.map((r) => r.stokpilot.stockoutDays))} (StokPilot)`,
  );
}
