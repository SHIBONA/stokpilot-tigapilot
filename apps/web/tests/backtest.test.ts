import { describe, expect, it } from "vitest";
import { BUDGET_IDR, DAYS, runBacktest, seedScenario, simulate, stokpilotPolicy, type Policy, type Scenario } from "../../../evals/backtest";
import { addDays } from "../lib/analytics";

const END = "2026-12-29";

/** Satu barang, stok 5, terjual 2 per hari selama 14 hari (total 28). */
function oneSku(): Scenario {
  return {
    endDate: END,
    offers: {},
    sales: Array.from({ length: DAYS }, (_, i) => ({ sku: "X", sold_at: addDays(END, -i), qty: 2 })),
    products: [
      { id: "x", sku: "X", name: "X", category: "Uji", pack_size: 1, on_hand: 5, on_order: 0, unit_cost_idr: 1000, lead_time_days: 2, active: true },
    ],
  };
}

describe("backtest 14 hari", () => {
  it("menghitung hari stok habis, unit tak terpenuhi, dan kedatangan barang", () => {
    const none = simulate(oneSku(), () => []);
    expect([none.stockoutDays, none.unmetUnits]).toEqual([12, 23]); // hari 1-2 terpenuhi, hari 3 kurang 1

    // pesan 10 di hari ke-1, tiba pagi hari ke-3: cukup sampai hari ke-7
    let ordered = false;
    const once: Policy = () => (ordered ? [] : ((ordered = true), [{ sku: "X", qty: 10, cost: 10_000, leadDays: 2 }]));
    const some = simulate(oneSku(), once);
    expect([some.stockoutDays, some.unmetUnits, some.spendIdr]).toEqual([7, 13, 10_000]);
  });

  it("menghitung stok berlebih di atas permintaan 14 hari", () => {
    const s = oneSku();
    s.products[0].on_hand = 60; // sisa 32, permintaan 14 hari 28 → lebih 4
    expect(simulate(s, () => []).overstockIdr).toBe(4_000);
  });

  it("kebijakan hanya melihat penjualan sampai kemarin", () => {
    const s = seedScenario();
    const inner = stokpilotPolicy(s);
    const asOfs: string[] = [];
    simulate(s, (products, recorded, asOf) => {
      asOfs.push(asOf);
      expect(recorded.every((sale) => sale.sold_at <= asOf)).toBe(true);
      return inner(products, recorded, asOf);
    });
    expect(asOfs).toEqual(["2026-12-15", "2026-12-18", "2026-12-22", "2026-12-25"]);
  });

  it("angka yang dikutip di docs/EVAL_RESULTS.md", () => {
    const r = runBacktest();
    const pick = ({ stockoutDays, unmetUnits, overstockIdr, spendIdr }: (typeof r)["statis"]) => [stockoutDays, unmetUnits, overstockIdr, spendIdr];
    expect(pick(r.statis)).toEqual([46, 128, 0, 7_960_500]);
    expect(pick(r.statisLebihAwal)).toEqual([29, 77, 0, 8_542_500]);
    expect(pick(r.stokpilot)).toEqual([24, 70, 0, 8_977_900]);
    for (const arm of Object.values(r)) for (const spend of arm.spendPerOrder) expect(spend).toBeLessThanOrEqual(BUDGET_IDR);
  });
});
