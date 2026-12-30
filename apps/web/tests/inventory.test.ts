import { describe, expect, it } from "vitest";
import { addOwner, drain, freshCatalog, setup } from "./helpers";
import { computeInventoryStatus, computeRestockPlan } from "../lib/analytics";
import {
  createProduct,
  getSalesSummary,
  importSalesCsv,
  listInventory,
  updateProduct,
} from "../lib/agent/inventory";
import { createManualSupplier, MergedSupplierClient, upsertManualOffer } from "../lib/agent/manual-suppliers";
import { EmbeddedSupplierClient } from "../lib/agent/suppliers";
import { SimulatedMailer } from "../lib/agent/email";
import { executeTool } from "../lib/agent/tools";
import { createRun, stepRun } from "../lib/agent/loop";
import type { AgentContext } from "../lib/agent/state";

const OTHER = "11111111-1111-4111-8111-111111111111";

describe("inventori toko: produk & stok awal", () => {
  it("membuat produk dengan stok awal, validasi input, dan terisolasi per pemilik", async () => {
    const { db, ctx } = await setup();
    const p = await createProduct(db, ctx.ownerId, {
      sku: " br01 ",
      name: "Beras Baru 5 kg",
      category: "Sembako",
      pack_size: 1,
      on_hand: 24,
      unit_cost_idr: 65000,
      lead_time_days: 2,
      daily_sales_estimate: 2.5,
    });
    expect(p.sku).toBe("BR01");
    expect(p.on_hand).toBe(24);
    expect(p.unit_cost_idr).toBe(65000);
    expect(p.daily_sales_estimate).toBe(2.5);
    expect(p.active).toBe(true);

    await expect(
      createProduct(db, ctx.ownerId, { sku: "BR01", name: "Duplikat", category: "Sembako" }),
    ).rejects.toMatchObject({ status: 409, code: "SKU_TAKEN" });
    await expect(
      createProduct(db, ctx.ownerId, { sku: "??", name: "Invalid", category: "Sembako" }),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
    await expect(
      createProduct(db, ctx.ownerId, { sku: "X1", name: "A", category: "Sembako" }),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
    await expect(
      createProduct(db, ctx.ownerId, { sku: "X1", name: "Valid", category: "Sembako", on_hand: -1 }),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
    await expect(
      createProduct(db, ctx.ownerId, { sku: "X1", name: "Valid", category: "Sembako", lead_time_days: 20 }),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });

    // update stok (stok opname) tanpa menimpa field lain
    const updated = await updateProduct(db, ctx.ownerId, p.id, { on_hand: 10 });
    expect(updated.on_hand).toBe(10);
    expect(updated.name).toBe("Beras Baru 5 kg");
    expect(updated.daily_sales_estimate).toBe(2.5);
    const deactivated = await updateProduct(db, ctx.ownerId, p.id, { active: false });
    expect(deactivated.active).toBe(false);

    // pemilik lain tidak bisa melihat/mengubah
    await addOwner(db, OTHER, "lain@stokpilot.local");
    expect(await listInventory(db, OTHER)).toHaveLength(0);
    await expect(updateProduct(db, OTHER, p.id, { on_hand: 1 })).rejects.toMatchObject({
      status: 404,
      code: "PRODUCT_NOT_FOUND",
    });
    await expect(updateProduct(db, ctx.ownerId, "bukan-uuid", { on_hand: 1 })).rejects.toMatchObject({
      status: 404,
      code: "PRODUCT_NOT_FOUND",
    });
  });
});

describe("fallback estimasi penjualan harian", () => {
  it("memakai estimasi saat belum ada penjualan; estimasi diabaikan bila ada penjualan nyata", async () => {
    const { db, ctx } = await setup();
    const product = await createProduct(db, ctx.ownerId, {
      sku: "KOPI1",
      name: "Kopi Bubuk 200 g",
      category: "Minuman",
      pack_size: 1,
      on_hand: 0,
      unit_cost_idr: 9000,
      lead_time_days: 2,
      daily_sales_estimate: 2,
    });
    const noEstimate = await createProduct(db, ctx.ownerId, {
      sku: "KOPI2",
      name: "Kopi Tanpa Estimasi",
      category: "Minuman",
      pack_size: 1,
      on_hand: 0,
      unit_cost_idr: 9000,
      lead_time_days: 2,
    });

    const products = await listInventory(db, ctx.ownerId);
    const asOf = "2026-12-29";
    const rows = computeInventoryStatus(products, [], asOf);
    const kopi1 = rows.find((r) => r.sku === "KOPI1")!;
    const kopi2 = rows.find((r) => r.sku === "KOPI2")!;
    expect(kopi1.mu).toBe(2);
    expect(kopi1.sigma).toBe(0);
    expect(kopi1.rop).toBe(4);
    expect(kopi1.priority).toBe("Kritis");
    expect(kopi2.mu).toBe(0);
    expect(kopi2.priority).toBe("Aman");

    const plan = computeRestockPlan({
      products,
      sales: [],
      offers: {
        KOPI1: [
          {
            supplier_id: "S1",
            supplier_name: "Supplier",
            unit_price_idr: 9000,
            moq: 1,
            lead_time_days: 2,
            stock_available: 100,
          },
        ],
      },
      budgetIdr: 500_000,
      asOf,
      horizonDays: 7,
    });
    expect(plan.items.map((i) => i.sku)).toEqual(["KOPI1"]);
    // mu=2, L=2, horizon=7, ss=0, position=0 -> 2*(2+7) = 18
    expect(plan.items[0].qty).toBe(18);

    // get_sales_history juga melaporkan estimasi
    const hist = await executeTool("get_sales_history", { days: 28, sku: "KOPI1" }, ctx);
    expect(hist.ok).toBe(true);
    if (hist.ok) {
      expect(hist.result.items[0].avg_daily).toBe(2);
      expect(hist.result.items[0].demand_source).toBe("estimasi_harian");
    }

    // begitu ada penjualan nyata di jendela 28 hari, estimasi tidak dipakai
    await importSalesCsv(db, ctx.ownerId, "sold_at,sku,qty,unit_price_idr\n2026-12-29,KOPI1,28,12000\n");
    const refreshed = await listInventory(db, ctx.ownerId);
    const salesRows = await db.query(
      "select p.sku, to_char(s.sold_at,'YYYY-MM-DD') as sold_at, s.qty, s.unit_price_idr from sales s join products p on p.id = s.product_id where s.owner_id = $1 and p.sku = 'KOPI1'",
      [ctx.ownerId],
    );
    const afterRows = computeInventoryStatus(
      refreshed,
      salesRows.rows.map((r: any) => ({
        sku: r.sku,
        sold_at: r.sold_at,
        qty: Number(r.qty),
        unit_price_idr: Number(r.unit_price_idr),
      })),
      asOf,
    );
    const afterKopi1 = afterRows.find((r) => r.sku === "KOPI1")!;
    expect(afterKopi1.mu).toBeCloseTo(1, 3); // 28 / 28 hari
    expect(product.sku).toBe("KOPI1");
    expect(noEstimate.sku).toBe("KOPI2");
  });
});

describe("impor penjualan CSV", () => {
  it("mengagregasi baris, idempoten per SKU/tanggal, dan menolak keseluruhan bila ada baris salah", async () => {
    const { db } = await setup();
    await addOwner(db, OTHER, "csv@stokpilot.local");
    await createProduct(db, OTHER, {
      sku: "TEH1",
      name: "Teh Celup",
      category: "Minuman",
      pack_size: 1,
      on_hand: 5,
      unit_cost_idr: 7000,
      lead_time_days: 1,
    });

    const res = await importSalesCsv(
      db,
      OTHER,
      "sold_at,sku,qty,unit_price_idr\n2026-12-28,teh1,3,5000\n2026-12-28,TEH1,2,\n2026-12-29,TEH1,4,5500\n",
    );
    expect(res.imported_rows).toBe(3);
    expect(res.aggregated_rows).toBe(2);
    expect(res.skus).toBe(1);
    expect(res.from).toBe("2026-12-28");
    expect(res.to).toBe("2026-12-29");

    const rows = await db.query(
      "select to_char(s.sold_at,'YYYY-MM-DD') as sold_at, s.qty, s.unit_price_idr from sales s join products p on p.id = s.product_id where s.owner_id = $1 and p.sku = 'TEH1' order by s.sold_at",
      [OTHER],
    );
    expect(rows.rows).toEqual([
      { sold_at: "2026-12-28", qty: 5, unit_price_idr: 5000 },
      { sold_at: "2026-12-29", qty: 4, unit_price_idr: 5500 },
    ]);

    // impor ulang mengganti, bukan menggandakan
    await importSalesCsv(db, OTHER, "sold_at,sku,qty,unit_price_idr\n2026-12-28,TEH1,7,5000\n");
    const after = await db.query(
      "select to_char(s.sold_at,'YYYY-MM-DD') as sold_at, s.qty from sales s join products p on p.id = s.product_id where s.owner_id = $1 and p.sku = 'TEH1' order by s.sold_at",
      [OTHER],
    );
    expect(after.rows).toEqual([
      { sold_at: "2026-12-28", qty: 7 },
      { sold_at: "2026-12-29", qty: 4 },
    ]);

    // unit_price kosong -> fallback harga modal produk
    await importSalesCsv(db, OTHER, "sold_at,sku,qty\n2026-12-27,TEH1,1\n");
    const fallback = await db.query(
      "select s.unit_price_idr from sales s join products p on p.id = s.product_id where s.owner_id = $1 and p.sku = 'TEH1' and s.sold_at = '2026-12-27'",
      [OTHER],
    );
    expect(fallback.rows[0].unit_price_idr).toBe(7000);

    // satu baris salah -> semua dibatalkan
    await expect(
      importSalesCsv(
        db,
        OTHER,
        "sold_at,sku,qty\n2026-12-26,TEH1,2\n2026-12-26,NOPE,2\n",
      ),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
    const cancelled = await db.query(
      "select count(*)::int as n from sales s join products p on p.id = s.product_id where s.owner_id = $1 and p.sku = 'TEH1' and s.sold_at = '2026-12-26'",
      [OTHER],
    );
    expect(Number(cancelled.rows[0].n)).toBe(0);

    await expect(
      importSalesCsv(db, OTHER, "tanggal,sku,qty\n2026-12-26,TEH1,2\n"),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
    await expect(
      importSalesCsv(db, OTHER, "sold_at,sku,qty\n2026-02-30,TEH1,2\n"),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });

    const summary = await getSalesSummary(db, OTHER);
    expect(summary.products).toBe(1);
    expect(summary.rows).toBe(3);
    expect(summary.last_sold_at).toBe("2026-12-29");
  });
});

describe("toko baru: alur onboarding sampai draf PO", () => {
  it("produk + stok awal + estimasi + pemasok manual menghasilkan draf PO", async () => {
    const { db } = await setup();
    await addOwner(db, OTHER, "baru@stokpilot.local");
    await createProduct(db, OTHER, {
      sku: "KOPI1",
      name: "Kopi Bubuk 200 g",
      category: "Minuman",
      pack_size: 1,
      on_hand: 0,
      unit_cost_idr: 9000,
      lead_time_days: 1,
      daily_sales_estimate: 2,
    });
    const supplier = await createManualSupplier(db, OTHER, { name: "Toko Grosir Baru" });
    await upsertManualOffer(db, OTHER, supplier.id, {
      sku: "KOPI1",
      unit_price_idr: 9000,
      moq: 1,
      lead_time_days: 1,
      stock_available: 100,
    });
    const ctx: AgentContext = {
      db,
      ownerId: OTHER,
      suppliers: new MergedSupplierClient(db, OTHER, new EmbeddedSupplierClient(freshCatalog())),
      mailer: new SimulatedMailer(),
      mode: "deterministic",
    };
    const run = await createRun(ctx, { instruction: "Restok kopi untuk 7 hari.", budget_idr: 500_000 });
    const waiting = await drain((id) => stepRun(ctx, id), run.id);
    expect(waiting.status).toBe("WAITING_APPROVAL");
    expect(waiting.orders).toHaveLength(1);
    const lines = waiting.orders.flatMap((o) => o.items);
    expect(lines).toHaveLength(1);
    expect(lines[0].sku).toBe("KOPI1");
    // mu=2, L=1, horizon=7 -> 2*(1+7) = 16
    expect(lines[0].qty).toBe(16);
    expect(waiting.orders[0].supplier_id).toBe(supplier.code);
  });
});
