import { describe, expect, it } from "vitest";
import { createLocalDb } from "../lib/db";
import { seedData, setup, drain } from "./helpers";
import {
  createManualSupplier,
  deleteManualSupplier,
  listManualSuppliers,
  upsertManualOffer,
  MergedSupplierClient,
} from "../lib/agent/manual-suppliers";
import { EmbeddedSupplierClient } from "../lib/agent/suppliers";
import { buildAgentContext } from "../lib/runtime";
import { executeTool } from "../lib/agent/tools";
import { createRun, stepRun, decideApproval } from "../lib/agent/loop";
import { freshCatalog } from "./helpers";

describe("pemasok manual", () => {
  it("menambah pemasok + penawaran, kode otomatis unik, dan tervalidasi", async () => {
    const { db, ctx } = await setup();
    const s = await createManualSupplier(db, ctx.ownerId, { name: "Toko Sumber Rezeki" });
    expect(s.code).toBe("TSR");
    expect(s.name).toBe("Toko Sumber Rezeki");

    const second = await createManualSupplier(db, ctx.ownerId, { name: "Toko Sumber Rezeki" });
    expect(second.code).toBe("TSR1");

    await expect(createManualSupplier(db, ctx.ownerId, { name: "X" })).rejects.toMatchObject({
      status: 400,
      code: "VALIDATION_ERROR",
    });
    await expect(createManualSupplier(db, ctx.ownerId, { name: "Lain", code: "TSR" })).rejects.toMatchObject({
      status: 409,
      code: "SUPPLIER_CODE_TAKEN",
    });

    const offer = await upsertManualOffer(db, ctx.ownerId, s.id, {
      sku: "BR05",
      unit_price_idr: 68000,
      moq: 1,
      lead_time_days: 1,
      stock_available: 50,
    });
    expect(offer.unit_price_idr).toBe(68000);

    // validasi SKU & angka
    await expect(
      upsertManualOffer(db, ctx.ownerId, s.id, { sku: "ZZ99", unit_price_idr: 1000 }),
    ).rejects.toMatchObject({ code: "SKU_NOT_FOUND" });
    await expect(
      upsertManualOffer(db, ctx.ownerId, s.id, { sku: "BR05", unit_price_idr: 0 }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    const list = await listManualSuppliers(db, ctx.ownerId);
    expect(list).toHaveLength(2);
    expect(list[0].offers).toHaveLength(1);
  });

  it("pemasok manual ikut di katalog agen (getOffers + getAllOffers)", async () => {
    const { db, ctx } = await setup();
    const s = await createManualSupplier(db, ctx.ownerId, { name: "Toko Sumber Rezeki" });
    await upsertManualOffer(db, ctx.ownerId, s.id, {
      sku: "BR05",
      unit_price_idr: 68000,
      moq: 1,
      lead_time_days: 1,
      stock_available: 50,
    });
    const merged = new MergedSupplierClient(db, ctx.ownerId, new EmbeddedSupplierClient(freshCatalog()));
    const offers = await merged.getOffers("BR05");
    const manual = offers.find((o) => o.supplier_id === "TSR");
    expect(manual).toBeTruthy();
    expect(manual!.unit_price_idr).toBe(68000);
    expect(manual!.supplier_name).toBe("Toko Sumber Rezeki");
    // katalog bawaan tetap ada
    expect(offers.filter((o) => o.supplier_id !== "TSR")).toHaveLength(3);

    const all = await merged.getAllOffers();
    expect(all.some((o) => o.supplier_id === "TSR" && o.sku === "BR05")).toBe(true);

    const conf = await merged.createOrder({
      po_id: "po-manual-1",
      supplier_id: "TSR",
      items: [{ sku: "BR05", qty: 1, unit_price_idr: 68000 }],
    });
    expect(conf.confirmation_no).toMatch(/^MAN-\d{8}-[0-9A-F]{6}$/);
  });

  it("runtime memakai klien gabungan (buildAgentContext)", async () => {
    const { db, ctx } = await setup();
    await createManualSupplier(db, ctx.ownerId, { name: "Toko Sumber Rezeki" });
    const built = buildAgentContext(db, ctx.ownerId);
    expect(built.suppliers.constructor.name).toBe("MergedSupplierClient");
  });

  it("run deterministik memilih pemasok manual termurah", async () => {
    const data = seedData();
    const { db, ctx } = await setup({ data });
    const s = await createManualSupplier(db, ctx.ownerId, { name: "Toko Sumber Rezeki" });
    await upsertManualOffer(db, ctx.ownerId, s.id, {
      sku: "BR05",
      unit_price_idr: 68000,
      moq: 1,
      lead_time_days: 1,
      stock_available: 50,
    });
    const merged = new MergedSupplierClient(db, ctx.ownerId, new EmbeddedSupplierClient(freshCatalog()));
    const ctxMerged = { ...ctx, suppliers: merged };
    const created = await createRun(ctxMerged, {
      instruction: "Siapkan restock minggu ini, anggaran Rp3.000.000, prioritaskan barang kritis.",
      budget_idr: 3_000_000,
    });
    const waiting = await drain((id) => stepRun(ctxMerged, id), created.id);
    expect(waiting.status).toBe("WAITING_APPROVAL");
    const brPo = waiting.orders.find((o) => o.items.some((i) => i.sku === "BR05"))!;
    expect(brPo.supplier_id).toBe("TSR");
    expect(brPo.items.find((i) => i.sku === "BR05")!.unit_price_idr).toBe(68000);
    // approve -> SENT dengan konfirmasi MAN-
    const done = await decideApproval(ctxMerged, created.id, { decision: "APPROVE" });
    expect(done.status).toBe("COMPLETED");
    expect(done.orders.find((o) => o.supplier_id === "TSR")!.external_confirmation).toMatch(/^MAN-/);
  });

  it("pemasok nonaktif tidak dipakai dan delete bekerja", async () => {
    const { db, ctx } = await setup();
    const s = await createManualSupplier(db, ctx.ownerId, { name: "Toko Sumber Rezeki" });
    await upsertManualOffer(db, ctx.ownerId, s.id, { sku: "BR05", unit_price_idr: 68000 });
    const merged = new MergedSupplierClient(db, ctx.ownerId, new EmbeddedSupplierClient(freshCatalog()));
    expect((await merged.getOffers("BR05")).some((o) => o.supplier_id === "TSR")).toBe(true);

    const inactive = await db.query("update suppliers set active = false where id = $1 returning active", [s.id]);
    expect(Boolean(inactive.rows[0].active)).toBe(false);
    expect((await merged.getOffers("BR05")).some((o) => o.supplier_id === "TSR")).toBe(false);

    await deleteManualSupplier(db, ctx.ownerId, s.id);
    expect(await listManualSuppliers(db, ctx.ownerId)).toHaveLength(0);
    await expect(deleteManualSupplier(db, ctx.ownerId, s.id)).rejects.toMatchObject({ code: "SUPPLIER_NOT_FOUND" });
  });

  it("pemilik lain tidak bisa melihat/menghapus pemasok orang lain", async () => {
    const { db, ctx } = await setup();
    const s = await createManualSupplier(db, ctx.ownerId, { name: "Toko Sumber Rezeki" });
    const other = "11111111-1111-4111-8111-111111111111";
    await db.query("insert into profiles (id, name, store_name, email) values ($1,$2,$3,$4)", [
      other,
      "Pemilik Lain",
      "Toko Lain",
      "lain@x.local",
    ]);
    await expect(deleteManualSupplier(db, other, s.id)).rejects.toMatchObject({ code: "SUPPLIER_NOT_FOUND" });
    expect(await listManualSuppliers(db, other)).toHaveLength(0);
    expect(await listManualSuppliers(db, ctx.ownerId)).toHaveLength(1);
  });

  it("penawaran bisa dihapus per SKU", async () => {
    const { db, ctx } = await setup();
    const s = await createManualSupplier(db, ctx.ownerId, { name: "Toko Sumber Rezeki" });
    await upsertManualOffer(db, ctx.ownerId, s.id, { sku: "BR05", unit_price_idr: 68000 });
    await upsertManualOffer(db, ctx.ownerId, s.id, { sku: "MI01", unit_price_idr: 2900 });
    const { deleteManualOffer } = await import("../lib/agent/manual-suppliers");
    await deleteManualOffer(db, ctx.ownerId, s.id, "BR05");
    const list = await listManualSuppliers(db, ctx.ownerId);
    expect(list[0].offers.map((o) => o.sku)).toEqual(["MI01"]);
  });
});
