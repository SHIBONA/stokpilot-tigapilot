import { NextResponse } from "next/server";
import type { Db } from "./db";
import { requireUser, type SessionUser } from "./auth";
import { HttpError } from "./agent/loop";
import { buildAgentContext } from "./runtime";
import type { AgentContext } from "./agent/state";

export function jsonError(error: unknown): NextResponse {
  if (error instanceof HttpError) {
    return NextResponse.json(
      { error: error.message, code: error.code, ...(error.details !== undefined ? { details: error.details } : {}) },
      { status: error.status },
    );
  }
  console.error("[api] kesalahan server:", error);
  return NextResponse.json({ error: "Terjadi kesalahan pada server. Coba lagi." }, { status: 500 });
}

export async function authed(request: Request, db: Db): Promise<{ user: SessionUser; ctx: AgentContext }> {
  const user = await requireUser(db, request);
  if (!user) throw new HttpError(401, "UNAUTHENTICATED", "Sesi berakhir. Silakan masuk kembali.");
  return { user, ctx: buildAgentContext(db, user.id) };
}

export async function readJson(request: Request): Promise<any> {
  try {
    return await request.json();
  } catch {
    return {};
  }
}
