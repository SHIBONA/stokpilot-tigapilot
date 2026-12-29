import { NextResponse } from "next/server";
import { getReadyDb } from "../../../../lib/runtime";
import { authed, jsonError, readJson } from "../../../../lib/api";
import { createRun } from "../../../../lib/agent/loop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    const body = await readJson(request);
    const run = await createRun(ctx, { instruction: body?.instruction, budget_idr: body?.budget_idr });
    return NextResponse.json(run, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
