import { NextResponse } from "next/server";
import { getReadyDb } from "../../../lib/runtime";
import { authed, jsonError, readJson } from "../../../lib/api";
import {
  createManualSupplier,
  listManualSuppliers,
  deleteManualSupplier,
  updateManualSupplier,
  upsertManualOffer,
  deleteManualOffer,
} from "../../../lib/agent/manual-suppliers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/suppliers — daftar pemasok manual milik pemilik toko (beserta penawarannya). */
export async function GET(request: Request) {
  try {
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    const suppliers = await listManualSuppliers(db, ctx.ownerId);
    const products = await db.query(
      "select sku, name from products where owner_id = $1 and active = true order by sku",
      [ctx.ownerId],
    );
    return NextResponse.json({
      suppliers,
      products: products.rows.map((r: any) => ({ sku: r.sku, name: r.name })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

/**
 * POST /api/suppliers — tambah pemasok manual.
 * Body: { name, code?, phone?, city?, notes? } — atau { supplier_id, sku, unit_price_idr, moq?, lead_time_days?, stock_available? } untuk menambah penawaran.
 */
export async function POST(request: Request) {
  try {
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    const body = await readJson(request);
    if (body?.supplier_id) {
      const offer = await upsertManualOffer(db, ctx.ownerId, String(body.supplier_id), body);
      return NextResponse.json({ offer }, { status: 201 });
    }
    const supplier = await createManualSupplier(db, ctx.ownerId, body ?? {});
    return NextResponse.json({ supplier }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

/** PATCH /api/suppliers — ubah pemasok manual. Body: { id, name?, active?, phone?, city?, notes? } */
export async function PATCH(request: Request) {
  try {
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    const body = await readJson(request);
    const id = typeof body?.id === "string" ? body.id : "";
    if (!id) return NextResponse.json({ error: "id wajib diisi." }, { status: 400 });
    const supplier = await updateManualSupplier(db, ctx.ownerId, id, body ?? {});
    return NextResponse.json({ supplier });
  } catch (error) {
    return jsonError(error);
  }
}

/**
 * DELETE /api/suppliers — hapus pemasok atau penawaran.
 * Body: { id } untuk pemasok; { supplier_id, sku } untuk penawaran.
 */
export async function DELETE(request: Request) {
  try {
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    const body = await readJson(request);
    if (typeof body?.supplier_id === "string" && typeof body?.sku === "string") {
      await deleteManualOffer(db, ctx.ownerId, body.supplier_id, body.sku);
      return NextResponse.json({ ok: true });
    }
    const id = typeof body?.id === "string" ? body.id : "";
    if (!id) return NextResponse.json({ error: "id wajib diisi." }, { status: 400 });
    await deleteManualSupplier(db, ctx.ownerId, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
