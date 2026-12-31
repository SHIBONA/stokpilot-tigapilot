import { describe, expect, it } from "vitest";
import { drain, freshCatalog, setup } from "./helpers";
import { EmbeddedSupplierClient, type SupplierClient } from "../lib/agent/suppliers";
import { createRun, getDashboard, getRunDto, listRuns, stepRun } from "../lib/agent/loop";
import type { Offer } from "../lib/analytics";

/** SupplierClient yang menghitung panggilan katalog (indikator biaya HTTP di produksi). */
class CountingClient implements SupplierClient {
  mode = "embedded" as const;
  getAllOffersCalls = 0;
  getOffersCalls = 0;
  private inner = new EmbeddedSupplierClient(freshCatalog());

  async getAllOffers() {
    this.getAllOffersCalls++;
    return this.inner.getAllOffers();
  }
  async getOffers(sku: string): Promise<Offer[]> {
    this.getOffersCalls++;
    return this.inner.getOffers(sku);
  }
  createOrder(input: Parameters<SupplierClient["createOrder"]>[0]) {
    return this.inner.createOrder(input);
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
});
