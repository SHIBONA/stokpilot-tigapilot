import { NextResponse } from "next/server";
import { getReadyDb } from "../../../../lib/runtime";
import { authed, jsonError, readJson } from "../../../../lib/api";
import { decideApproval } from "../../../../lib/agent/loop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    const body = await readJson(request);
    return NextResponse.json(await decideApproval(ctx, runId, body));
  } catch (error) {
    return jsonError(error);
  }
}
