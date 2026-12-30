import { NextResponse } from "next/server";
import { getReadyDb } from "../../../../lib/runtime";
import { authed, jsonError, readJson } from "../../../../lib/api";
import { importSalesCsv } from "../../../../lib/agent/inventory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/inventory/sales — impor riwayat penjualan dari CSV.
 * Body: { csv: "sold_at,sku,qty,unit_price_idr\n2026-12-01,BR05,3,72000\n..." }
 * Idempoten per (SKU, tanggal): baris lama untuk pasangan yang sama diganti.
 */
export async function POST(request: Request) {
  try {
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    const body = await readJson(request);
    const result = await importSalesCsv(db, ctx.ownerId, body?.csv);
    return NextResponse.json(result);
  } catch (error) {
    return jsonError(error);
  }
}
