import { NextResponse } from "next/server";
import { getReadyDb } from "../../../../../lib/runtime";
import { authed, jsonError } from "../../../../../lib/api";
import { getRunDto } from "../../../../../lib/agent/loop";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    return NextResponse.json(await getRunDto(ctx, id));
  } catch (error) {
    return jsonError(error);
  }
}
