import { NextResponse } from "next/server";
import { getReadyDb } from "../../../../lib/runtime";
import { demoCredentials } from "../../../../lib/config";
import {
  getProfile,
  sessionCookieHeader,
  verifyCredentials,
} from "../../../../lib/auth";
import { jsonError, readJson } from "../../../../lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const db = await getReadyDb();
    const body = await readJson(request);
    let uid: string | null = null;
    if (body?.demo === true) {
      const creds = demoCredentials();
      uid = await verifyCredentials(db, creds.email, creds.password);
    } else {
      const email = typeof body?.email === "string" ? body.email : "";
      const password = typeof body?.password === "string" ? body.password : "";
      uid = await verifyCredentials(db, email, password);
    }
    if (!uid) {
      return NextResponse.json({ error: "Email atau kata sandi salah." }, { status: 401 });
    }
    const user = await getProfile(db, uid);
    if (!user) {
      return NextResponse.json(
        { error: "Profil toko belum tersedia. Jalankan seed terlebih dahulu (npm run seed)." },
        { status: 403 },
      );
    }
    const response = NextResponse.json({
      ok: true,
      user: { id: user.id, name: user.name, store_name: user.storeName },
    });
    response.headers.append("Set-Cookie", sessionCookieHeader(uid));
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
