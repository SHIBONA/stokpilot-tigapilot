import { NextResponse } from "next/server";
import { getReadyDb } from "../../../../lib/runtime";
import { allowDemoLogin, demoCredentials } from "../../../../lib/config";
import {
  getProfile,
  sessionCookieHeader,
  verifyCredentials,
} from "../../../../lib/auth";
import { jsonError, readJson } from "../../../../lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Pembatas percobaan login per IP (audit AAI001-6): 10 gagal / 5 menit. */
const FAIL_WINDOW_MS = 5 * 60_000;
const FAIL_MAX = 10;
const failures = new Map<string, { count: number; until: number }>();

function clientIp(request: Request): string {
  return (
    request.headers.get("x-nf-client-connection-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

function isLocked(ip: string): boolean {
  const entry = failures.get(ip);
  if (!entry) return false;
  if (Date.now() > entry.until) {
    failures.delete(ip);
    return false;
  }
  return entry.count >= FAIL_MAX;
}

function recordFailure(ip: string): void {
  const now = Date.now();
  const entry = failures.get(ip);
  if (!entry || now > entry.until) {
    failures.set(ip, { count: 1, until: now + FAIL_WINDOW_MS });
    return;
  }
  entry.count++;
  if (entry.count >= FAIL_MAX) entry.until = now + FAIL_WINDOW_MS;
}

export async function POST(request: Request) {
  try {
    const db = await getReadyDb();
    const body = await readJson(request);
    const ip = clientIp(request);
    if (isLocked(ip)) {
      return NextResponse.json(
        { error: "Terlalu banyak percobaan masuk. Coba lagi beberapa menit." },
        { status: 429 },
      );
    }
    let uid: string | null = null;
    if (body?.demo === true) {
      // Pintu demo tanpa kredensial hanya aktif bila diizinkan (lihat allowDemoLogin).
      if (!allowDemoLogin()) {
        return NextResponse.json({ error: "Login demo tidak tersedia." }, { status: 403 });
      }
      const creds = demoCredentials();
      uid = await verifyCredentials(db, creds.email, creds.password);
    } else {
      const email = typeof body?.email === "string" ? body.email : "";
      const password = typeof body?.password === "string" ? body.password : "";
      uid = await verifyCredentials(db, email, password);
    }
    if (!uid) {
      recordFailure(ip);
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
    response.headers.append("Set-Cookie", sessionCookieHeader(uid, undefined, body?.demo === true));
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
