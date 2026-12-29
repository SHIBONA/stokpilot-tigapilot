import { NextResponse } from "next/server";
import { getReadyDb } from "../../../../../../lib/runtime";
import { authed, jsonError } from "../../../../../../lib/api";
import { stepRun } from "../../../../../../lib/agent/loop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    return NextResponse.json(await stepRun(ctx, id));
  } catch (error) {
    return jsonError(error);
  }
}
