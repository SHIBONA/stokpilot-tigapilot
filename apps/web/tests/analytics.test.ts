import { describe, expect, it } from "vitest";
import {
  chooseOffer,
  computeInventoryStatus,
  computeRestockPlan,
  dailyDemandStats,
  reviseDeterministicItems,
  roundUpToPack,
  selectSuppliersWithinBudget,
  type Offer,
  type OfferMap,
} from "../lib/analytics";
import { END, seedData } from "./helpers";

function offersMap(data: ReturnType<typeof seedData>): OfferMap {
  const map: OfferMap = {};
  for (const o of data.catalog.offers) (map[o.sku] ??= []).push(o as Offer);
  return map;
}

describe("forecast dasar", () => {
  it("menghitung μ, σ populasi, dan total dengan benar", () => {
    const s = dailyDemandStats([0, 2, 4]);
    expect(s.total).toBe(6);
    expect(s.mu).toBeCloseTo(2, 10);
    expect(s.sigma).toBeCloseTo(Math.sqrt(8 / 3), 10);
    expect(dailyDemandStats([]).mu).toBe(0);
  });

  it("membulatkan qty ke atas ke kelipatan pack_size", () => {
    expect(roundUpToPack(1, 12)).toBe(12);
    expect(roundUpToPack(13, 12)).toBe(24);
    expect(roundUpToPack(21, 1)).toBe(21);
    expect(roundUpToPack(0, 5)).toBe(0);
  });
});

describe("status inventori & rencana restock (seed final)", () => {
  const data = seedData();
  const offers = offersMap(data);

  it("baseline: 6 Kritis, 2 Waspada, 40 Aman", () => {
    const rows = computeInventoryStatus(data.products, data.sales, END, { days: 28 });
    const counts = rows.reduce((acc: Record<string, number>, r) => {
      acc[r.priority] = (acc[r.priority] ?? 0) + 1;
      return acc;
    }, {});
    expect(counts).toEqual({ Kritis: 6, Waspada: 2, Aman: 40 });
    const br05 = rows.find((r) => r.sku === "BR05")!;
    expect(br05.priority).toBe("Kritis");
    expect(br05.position).toBeLessThanOrEqual(br05.rop);
    // rumus baku: safety_stock = ceil(1,645 × σ × √L); ROP = ceil(μ×L + ss)
    expect(br05.safety_stock).toBe(Math.ceil(1.645 * br05.sigma * Math.sqrt(br05.lead_time_days)));
    expect(br05.rop).toBe(Math.ceil(br05.mu * br05.lead_time_days + br05.safety_stock));
  });

  it("S1: anggaran Rp3.000.000 → 8 item, total estimasi ≤ anggaran, semua beralasan", () => {
    const plan = computeRestockPlan({
      products: data.products,
      sales: data.sales,
      offers,
      budgetIdr: 3_000_000,
      asOf: END,
      horizonDays: 7,
    });
    expect(plan.items.length).toBe(8);
    expect(plan.total_estimated_idr).toBe(2_985_300);
    expect(plan.total_estimated_idr).toBeLessThanOrEqual(3_000_000);
    expect(plan.total_estimated_idr).toBeGreaterThan(2_500_000);
    for (const item of plan.items) {
      expect(item.rationale.length).toBeGreaterThan(20);
      expect(item.qty % item.pack_size).toBe(0);
      expect(item.qty).toBeGreaterThanOrEqual(item.moq);
      expect(item.estimated_cost).toBe(item.qty * item.unit_price_estimate);
    }
    // Kritis didanai lebih dulu (urut hari tutup), baru Waspada; tidak ada kandidat terbuang di anggaran ini
    const priorities = plan.items.map((i) => i.priority);
    expect(priorities.indexOf("Kritis")).toBe(0);
    expect(priorities.lastIndexOf("Kritis")).toBeLessThan(priorities.indexOf("Waspada"));
    expect(plan.candidate_count).toBe(8);
    expect(plan.skipped).toHaveLength(0);
    // Waspada MR02 melebihi sisa anggaran → qty dikurangi otomatis (target 20 → 10 pcs)
    const mr02 = plan.items.find((i) => i.sku === "MR02")!;
    expect(mr02.qty).toBe(10);
    expect(mr02.rationale).toContain("Qty dikurangi");
    const ks01 = plan.items.find((i) => i.sku === "KS01")!;
    expect(ks01.qty).toBe(20);
  });

  it("optimasi anggaran melewati item yang tidak terjangkau dan mencatat alasannya", () => {
    const plan = computeRestockPlan({
      products: data.products,
      sales: data.sales,
      offers,
      budgetIdr: 100_000,
      asOf: END,
      horizonDays: 7,
    });
    expect(plan.total_estimated_idr).toBe(90_000);
    expect(plan.items.find((i) => i.sku === "MI01")!.qty).toBe(30);
    expect(plan.items.some((i) => i.sku === "BR05")).toBe(false);
    expect(plan.skipped.some((s) => s.sku === "BR05" && /anggaran/i.test(s.reason))).toBe(true);
  });

  it("S2: anggaran Rp300.000 → hanya SKU paling kritis, total ≤ anggaran", () => {
    const plan = computeRestockPlan({
      products: data.products,
      sales: data.sales,
      offers,
      budgetIdr: 300_000,
      asOf: END,
      horizonDays: 7,
    });
    expect(plan.items.length).toBeGreaterThan(0);
    expect(plan.items.length).toBeLessThanOrEqual(3);
    expect(plan.total_estimated_idr).toBeLessThanOrEqual(300_000);
    for (const item of plan.items) expect(item.priority).toBe("Kritis");
  });

  it("S3: semua stok aman → 0 kandidat, 0 PO", () => {
    const safe = data.products.map((p) => ({ ...p, on_hand: 5000 }));
    const plan = computeRestockPlan({
      products: safe,
      sales: data.sales,
      offers,
      budgetIdr: 3_000_000,
      asOf: END,
    });
    expect(plan.items).toHaveLength(0);
    expect(plan.skipped).toHaveLength(0);
    expect(plan.counts.Aman).toBe(48);
  });

  it("S8: SKU tanpa penawaran dilewati dengan catatan, tidak crash", () => {
    const filtered: OfferMap = { ...offers, BR05: [] };
    const plan = computeRestockPlan({
      products: data.products,
      sales: data.sales,
      offers: filtered,
      budgetIdr: 3_000_000,
      asOf: END,
    });
    expect(plan.items.some((i) => i.sku === "BR05")).toBe(false);
    expect(plan.skipped.some((s) => s.sku === "BR05" && /penawaran/i.test(s.reason))).toBe(true);
    expect(plan.total_estimated_idr).toBeLessThanOrEqual(3_000_000);
  });
});

describe("pemilihan pemasok & optimasi anggaran", () => {
  const offers: Offer[] = [
    { sku: "X", supplier_id: "SM", supplier_name: "SM", unit_price_idr: 1000, moq: 10, lead_time_days: 2, stock_available: 100 },
    { sku: "X", supplier_id: "AG", supplier_name: "AG", unit_price_idr: 1100, moq: 5, lead_time_days: 1, stock_available: 100 },
    { sku: "X", supplier_id: "GJ", supplier_name: "GJ", unit_price_idr: 1050, moq: 5, lead_time_days: 3, stock_available: 100 },
  ];

  it("memilih penawaran termurah yang memenuhi MOQ & stok", () => {
    const full = chooseOffer(offers, 12, 1)!;
    expect(full.offer.supplier_id).toBe("SM");
    expect(full.qty).toBe(12);
    expect(full.partial).toBe(false);
    // qty 6 < MOQ SM(10) → GJ (1050) lebih murah dari AG (1100) dan memenuhi MOQ 5
    const small = chooseOffer(offers, 6, 1)!;
    expect(small.offer.supplier_id).toBe("GJ");
    expect(small.qty).toBe(6);
  });

  it("menandai parsial dan mengurangi qty ke stok tersedia terbesar saat stok terbatas", () => {
    const limited: Offer[] = [
      { ...offers[0], stock_available: 8 },
      { ...offers[1], stock_available: 14 },
      { ...offers[2], stock_available: 8 },
    ];
    const choice = chooseOffer(limited, 30, 2)!;
    expect(choice.partial).toBe(true);
    expect(choice.qty).toBe(14);
    expect(choice.offer.supplier_id).toBe("AG");
  });

  it("tidak memborong stok saat kebutuhan di bawah MOQ pemasok yang tersisa", () => {
    const termurahHampirHabis = (moqLain: number): Offer[] => [
      { ...offers[0], moq: 1, stock_available: 5 },
      { ...offers[1], moq: moqLain, stock_available: 5000 },
    ];
    // butuh 13: naik ke MOQ 24 lebih dekat daripada hanya dapat 5
    expect(chooseOffer(termurahHampirHabis(24), 13, 1)).toMatchObject({ qty: 24, partial: false, offer: { supplier_id: "AG" } });
    // MOQ 1000 terlalu jauh dari 13 → ambil sisa stok pemasok termurah
    expect(chooseOffer(termurahHampirHabis(1000), 13, 1)).toMatchObject({ qty: 5, partial: true, offer: { supplier_id: "SM" } });
  });

  it("melewati pemasok yang stoknya tidak cukup untuk satu pack utuh", () => {
    expect(chooseOffer([{ ...offers[0], moq: 10, stock_available: 11 }], 24, 12)).toBeNull();
  });

  it("qty yang naik ke MOQ pemasok dicatat pada alasan item", () => {
    const data = seedData();
    const map = offersMap(data);
    const [termurah, ...lain] = [...map.BR05].sort((a, b) => a.unit_price_idr - b.unit_price_idr);
    map.BR05 = [{ ...termurah, stock_available: 5 }, ...lain.map((o) => ({ ...o, moq: 24 }))];
    const plan = computeRestockPlan({ products: data.products, sales: data.sales, offers: map, budgetIdr: 10_000_000, asOf: END });
    expect(plan.items.find((i) => i.sku === "BR05")!.qty).toBe(13);
    const beras = selectSuppliersWithinBudget(plan.items, map, 10_000_000).selected.find((i) => i.sku === "BR05")!;
    expect(beras.qty).toBe(24);
    expect(beras.partial).toBe(false);
    expect(beras.rationale).toContain("Qty dinaikkan dari 13");
  });

  it("total aktual hasil pemilihan selalu ≤ anggaran (re-validasi harga katalog)", () => {
    const data = seedData();
    const map = offersMap(data);
    const plan = computeRestockPlan({
      products: data.products,
      sales: data.sales,
      offers: map,
      budgetIdr: 3_000_000,
      asOf: END,
    });
    const selection = selectSuppliersWithinBudget(plan.items, map, 3_000_000);
    expect(selection.total_idr).toBeLessThanOrEqual(3_000_000);
    expect(selection.selected.length).toBe(8);
    const suppliers = new Set(selection.selected.map((s) => s.supplier_id));
    expect(suppliers.size).toBe(3);
    for (const s of selection.selected) {
      expect(s.unit_price_idr).toBeGreaterThan(0);
      const catalogOffer = map[s.sku].find((o) => o.supplier_id === s.supplier_id)!;
      expect(s.unit_price_idr).toBe(catalogOffer.unit_price_idr);
      expect(s.qty).toBeGreaterThanOrEqual(catalogOffer.moq);
      expect(s.qty).toBeLessThanOrEqual(catalogOffer.stock_available);
    }
  });
});

describe("revisi deterministik setelah penolakan", () => {
  const base = [
    { sku: "BR05", name: "Beras 5 kg", qty: 16, pack_size: 1, moq: 1, unit_price_idr: 70000, supplier_id: "SM", supplier_name: "PT Sumber Makmur", rationale: "Kritis" },
    { sku: "GP01", name: "Gula Pasir 1 kg", qty: 21, pack_size: 1, moq: 1, unit_price_idr: 15500, supplier_id: "SM", supplier_name: "PT Sumber Makmur", rationale: "Kritis" },
    { sku: "MG02", name: "Minyak Goreng 2 L", qty: 16, pack_size: 2, moq: 2, unit_price_idr: 34000, supplier_id: "AG", supplier_name: "CV Anugerah Grosir", rationale: "Kritis" },
  ];

  it("menurunkan item yang disebut dalam alasan (±25% ke kelipatan pack, minimal MOQ)", () => {
    const revised = reviseDeterministicItems(base, "Kurangi jumlah beras.", 3_000_000);
    expect(revised.find((i) => i.sku === "BR05")!.qty).toBe(12);
    expect(revised.find((i) => i.sku === "GP01")!.qty).toBe(21);
    expect(revised.find((i) => i.sku === "MG02")!.qty).toBe(16);
    expect(revised.find((i) => i.sku === "BR05")!.rationale).toContain("Revisi pemilik");
  });

  it("tanpa nama barang, menurunkan item dengan subtotal terbesar", () => {
    const revised = reviseDeterministicItems(base, "Totalnya terlalu mahal, kurangi.", 3_000_000);
    expect(revised.find((i) => i.sku === "BR05")!.qty).toBe(12);
    expect(revised.find((i) => i.sku === "MG02")!.qty).toBe(16);
  });

  it("item yang sudah di MOQ dihapus dari draf", () => {
    const item = [{ ...base[0], qty: 1 }];
    const revised = reviseDeterministicItems(item, "Kurangi beras", 3_000_000);
    expect(revised).toHaveLength(0);
  });
});
