import { describe, expect, it } from "vitest";
import { drain, freshCatalog, setup } from "./helpers";
import { EmbeddedSupplierClient, type SupplierClient } from "../lib/agent/suppliers";
import { createRun, getDashboard, getRunDto, listRuns, stepRun } from "../lib/agent/loop";
import type { Offer } from "../lib/analytics";

/** SupplierClient yang menghitung panggilan katalog (indikator biaya HTTP di produksi). */
class CountingClient extends EmbeddedSupplierClient {
  getAllOffersCalls = 0;
  getOffersCalls = 0;
  constructor() {
    super(freshCatalog());
  }
  async getAllOffers() {
    this.getAllOffersCalls++;
    return super.getAllOffers();
  }
  async getOffers(sku: string): Promise<Offer[]> {
    this.getOffersCalls++;
    return super.getOffers(sku);
  }
}

describe("dashboard & riwayat: ringan tanpa katalog penawaran per run", () => {
  it("getDashboard/listRuns tidak memanggil getAllOffers dan mengembalikan ringkasan yang benar", async () => {
    const supplier = new CountingClient();
    const { ctx } = await setup({ suppliers: supplier });

    const created = await createRun(ctx, { instruction: "Siapkan restock minggu ini.", budget_idr: 3_000_000 });
    const waiting = await drain((id) => stepRun(ctx, id), created.id);
    expect(waiting.status).toBe("WAITING_APPROVAL");
    const catalogCallsAfterRun = supplier.getAllOffersCalls;
    expect(catalogCallsAfterRun).toBeGreaterThan(0);

    const dash = await getDashboard(ctx);
    expect(dash.store_name).toBe("Warung Kenanga");
    expect(dash.critical).toBeGreaterThanOrEqual(0);
    expect(dash.value_idr).toBeGreaterThan(0);
    expect(dash.runs).toHaveLength(1);
    expect(dash.runs[0].id).toBe(created.id);
    expect(dash.runs[0].status).toBe("WAITING_APPROVAL");
    expect(dash.runs[0].instruction).toBe("Siapkan restock minggu ini.");
    expect(dash.runs[0].budget_idr).toBe(3_000_000);
    expect(dash.runs[0].provider).toBe("deterministic");
    // ringkasan tidak membawa step / audit / order
    expect((dash.runs[0] as any).steps).toBeUndefined();
    expect((dash.runs[0] as any).orders).toBeUndefined();
    expect(supplier.getAllOffersCalls).toBe(catalogCallsAfterRun);

    const history = await listRuns(ctx);
    expect(history).toHaveLength(1);
    expect(history[0].status).toBe("WAITING_APPROVAL");
    expect(history[0].orders.length).toBeGreaterThan(0);
    // daftar riwayat tidak memuat step dan tidak memanggil katalog
    expect(history[0].steps).toEqual([]);
    expect(supplier.getAllOffersCalls).toBe(catalogCallsAfterRun);

    // detail run (halaman approval) tetap lengkap: step + penawaran per item
    const detail = await getRunDto(ctx, created.id);
    expect(detail.steps.length).toBeGreaterThan(0);
    expect(detail.orders[0].items[0].offers?.length).toBeGreaterThan(0);
    expect(supplier.getAllOffersCalls).toBe(catalogCallsAfterRun + 1);
  });

  it("dasbor memakai agregasi SQL 28 hari dengan hasil sama seperti perhitungan penuh", async () => {
    const { db, ctx } = await setup();
    const dash = await getDashboard(ctx);
    // Hitung ulang dengan jalur lama (tarik semua penjualan) sebagai pembanding.
    const { loadProducts, loadSales, getAsOf } = await import("../lib/agent/repo");
    const { computeInventoryStatus } = await import("../lib/analytics");
    const [products, sales, asOf] = await Promise.all([
      loadProducts(db, ctx.ownerId),
      loadSales(db, ctx.ownerId),
      getAsOf(db, ctx.ownerId),
    ]);
    const inventory = computeInventoryStatus(products, sales, asOf, { days: 28 });
    expect(dash.critical).toBe(inventory.filter((r) => r.priority === "Kritis").length);
    expect(dash.value_idr).toBe(inventory.reduce((s, r) => s + r.stock_value_idr, 0));
  });

  it("listRuns mem-batch beberapa run: data per run lengkap dan terpisah", async () => {
    const supplier = new CountingClient();
    const { ctx } = await setup({ suppliers: supplier });
    const a = await createRun(ctx, { instruction: "Restock A.", budget_idr: 1_000_000 });
    const b = await createRun(ctx, { instruction: "Restock B.", budget_idr: 2_000_000 });
    await drain((id) => stepRun(ctx, id), a.id);
    await drain((id) => stepRun(ctx, id), b.id);

    const runs = await listRuns(ctx);
    expect(runs).toHaveLength(2);
    const byId = new Map(runs.map((r) => [r.id, r]));
    expect(byId.get(a.id)!.budget_idr).toBe(1_000_000);
    expect(byId.get(b.id)!.budget_idr).toBe(2_000_000);
    expect(byId.get(a.id)!.orders.length).toBeGreaterThan(0);
    expect(byId.get(b.id)!.orders.length).toBeGreaterThan(0);
    // order milik run lain tidak bocor
    const aPo = new Set(byId.get(a.id)!.orders.map((o) => o.id));
    expect(byId.get(b.id)!.orders.every((o) => !aPo.has(o.id))).toBe(true);
    // audit tiap run miliknya sendiri
    expect(byId.get(a.id)!.audit_logs.length).toBeGreaterThan(0);
    expect(byId.get(b.id)!.audit_logs.length).toBeGreaterThan(0);
  });
});
