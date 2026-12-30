import { NextResponse } from "next/server";
import { getReadyDb } from "../../../lib/runtime";
import { authed, jsonError, readJson } from "../../../lib/api";
import { createProduct, getSalesSummary, listInventory, updateProduct } from "../../../lib/agent/inventory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/inventory — daftar produk milik toko + ringkasan riwayat penjualan. */
export async function GET(request: Request) {
  try {
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    const [products, sales] = await Promise.all([
      listInventory(db, ctx.ownerId),
      getSalesSummary(db, ctx.ownerId),
    ]);
    return NextResponse.json({ products, sales });
  } catch (error) {
    return jsonError(error);
  }
}

/**
 * POST /api/inventory — tambah produk baru (termasuk stok awal).
 * Body: { sku, name, category, pack_size?, on_hand?, on_order?, unit_cost_idr?, lead_time_days?, daily_sales_estimate? }
 */
export async function POST(request: Request) {
  try {
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    const body = await readJson(request);
    const product = await createProduct(db, ctx.ownerId, body ?? {});
    return NextResponse.json({ product }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

/**
 * PATCH /api/inventory — ubah produk / stok opname.
 * Body: { id, name?, category?, pack_size?, on_hand?, on_order?, unit_cost_idr?, lead_time_days?, daily_sales_estimate?, active? }
 */
export async function PATCH(request: Request) {
  try {
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    const body = await readJson(request);
    const id = typeof body?.id === "string" ? body.id : "";
    if (!id) return NextResponse.json({ error: "id wajib diisi." }, { status: 400 });
    const product = await updateProduct(db, ctx.ownerId, id, body ?? {});
    return NextResponse.json({ product });
  } catch (error) {
    return jsonError(error);
  }
}
