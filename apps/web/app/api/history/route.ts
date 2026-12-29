import { NextResponse } from "next/server";
import { getReadyDb } from "../../../lib/runtime";
import { authed, jsonError } from "../../../lib/api";
import { listRuns } from "../../../lib/agent/loop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    return NextResponse.json({ runs: await listRuns(ctx) });
  } catch (error) {
    return jsonError(error);
  }
}
