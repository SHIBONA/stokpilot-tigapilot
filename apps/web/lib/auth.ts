import crypto from "node:crypto";
import type { Db } from "./db";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, supabaseAuthConfigured } from "./config";

export type SessionUser = {
  id: string;
  name: string;
  storeName: string;
  email: string | null;
};

export function authSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET wajib diisi di produksi");
  }
  return "stokpilot-dev-secret-ganti-di-produksi";
}

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

export function signSession(uid: string, nowMs = Date.now()): string {
  const payload = b64url(JSON.stringify({ uid, exp: Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS }));
  const signature = crypto.createHmac("sha256", authSecret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifySessionToken(token: string | undefined | null, nowMs = Date.now()): string | null {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = crypto.createHmac("sha256", authSecret()).update(payload).digest("base64url");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data.uid !== "string" || typeof data.exp !== "number") return null;
    if (data.exp * 1000 < nowMs) return null;
    return data.uid;
  } catch {
    return null;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 32).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const computed = crypto.scryptSync(password, salt, 32);
  const expected = Buffer.from(hash, "hex");
  return expected.length === computed.length && crypto.timingSafeEqual(computed, expected);
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return undefined;
}

export function sessionCookieHeader(uid: string, maxAge = SESSION_TTL_SECONDS): string {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(signSession(uid))}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookieHeader(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

/** Verifikasi kredensial: Supabase Auth (produksi) atau local_users (pengembangan). */
export async function verifyCredentials(db: Db, email: string, password: string): Promise<string | null> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) return null;
  if (supabaseAuthConfigured()) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    try {
      const response = await fetch(`${url}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: anon, "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail, password }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as { user?: { id?: string } };
      return data.user?.id ?? null;
    } catch {
      return null;
    }
  }
  const result = await db.query<{ id: string; password_hash: string }>(
    "select id, password_hash from local_users where lower(email) = lower($1)",
    [cleanEmail],
  );
  const row = result.rows[0];
  if (!row) return null;
  return verifyPassword(password, row.password_hash) ? row.id : null;
}

export async function getProfile(db: Db, uid: string): Promise<SessionUser | null> {
  const result = await db.query<{ id: string; name: string; store_name: string; email: string | null }>(
    "select id, name, store_name, email from profiles where id = $1",
    [uid],
  );
  const row = result.rows[0];
  if (!row) return null;
  return { id: row.id, name: row.name, storeName: row.store_name, email: row.email };
}

export async function requireUser(db: Db, request: Request): Promise<SessionUser | null> {
  const uid = verifySessionToken(readCookie(request, SESSION_COOKIE));
  if (!uid) return null;
  return getProfile(db, uid);
}
