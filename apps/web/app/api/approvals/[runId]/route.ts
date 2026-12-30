import { NextResponse } from "next/server";
import { getReadyDb } from "../../../../lib/runtime";
import { authed, jsonError, readJson } from "../../../../lib/api";
import { allowDemoApprove } from "../../../../lib/config";
import { decideApproval } from "../../../../lib/agent/loop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const db = await getReadyDb();
    const { user, ctx } = await authed(request, db);
    // audit AAI012-1: sesi demo tanpa kredensial tidak boleh menjadi checker (menyetujui PO),
    // kecuali ALLOW_DEMO_APPROVE=1 secara eksplisit.
    if (user.isDemo && !allowDemoApprove()) {
      return NextResponse.json(
        { error: "Sesi demo tidak dapat menyetujui pesanan. Masuk dengan akun pemilik untuk menyetujui." },
        { status: 403 },
      );
    }
    const body = await readJson(request);
    return NextResponse.json(await decideApproval(ctx, runId, body));
  } catch (error) {
    return jsonError(error);
  }
}
