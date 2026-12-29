import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { repoPath, supabaseAuthConfigured } from "./config";

export type Row = Record<string, any>;

export interface Queryable {
  query<T = Row>(sql: string, params?: unknown[]): Promise<{ rows: T[]; affectedRows: number }>;
}

export interface Db extends Queryable {
  kind: "pglite" | "pg";
  exec(sql: string): Promise<void>;
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const LOCAL_AUTH_SCHEMA = `
create table if not exists local_users (
  id uuid primary key,
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);
`;

class PgliteDb implements Db {
  kind = "pglite" as const;
  constructor(private client: PGlite) {}

  async query<T = Row>(sql: string, params: unknown[] = []) {
    const result = await this.client.query<T>(sql, params as any[]);
    return { rows: result.rows as T[], affectedRows: result.affectedRows ?? 0 };
  }

  async exec(sql: string) {
    await this.client.exec(sql);
  }

  async tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
    return this.client.transaction(async (tx) =>
      fn({
        query: async <R = Row>(sql: string, params: unknown[] = []) => {
          const result = await tx.query<R>(sql, params as any[]);
          return { rows: result.rows as R[], affectedRows: result.affectedRows ?? 0 };
        },
      }),
    );
  }

  async close() {
    await this.client.close();
  }
}

class PgDb implements Db {
  kind = "pg" as const;
  constructor(private pool: Pool) {}

  async query<T = Row>(sql: string, params: unknown[] = []) {
    const result = await this.pool.query(sql, params as any[]);
    return { rows: result.rows as T[], affectedRows: result.rowCount ?? 0 };
  }

  async exec(sql: string) {
    await this.pool.query(sql);
  }

  async tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      const out = await fn({
        query: async <R = Row>(sql: string, params: unknown[] = []) => {
          const result = await client.query(sql, params as any[]);
          return { rows: result.rows as R[], affectedRows: result.rowCount ?? 0 };
        },
      });
      await client.query("commit");
      return out;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async close() {
    await this.pool.end();
  }
}

export async function applySchema(db: Db) {
  let schema: string;
  try {
    // Salinan skema di dalam apps/web agar ikut ter-trace ke Netlify Functions / serverless.
    schema = readFileSync(path.join(process.cwd(), "lib", "sql", "0001_schema.sql"), "utf8");
  } catch {
    try {
      schema = readFileSync(repoPath("supabase", "migrations", "0001_schema.sql"), "utf8");
    } catch {
      return; // skema sudah ada di DB (mis. Neon) dan berkas tidak tersedia di runtime
    }
  }
  await db.exec(schema);
  // local_users hanya untuk mode tanpa Supabase Auth (PGlite lokal atau Postgres biasa seperti Neon/Netlify DB).
  if (!supabaseAuthConfigured()) await db.exec(LOCAL_AUTH_SCHEMA);
}

async function openPglite(target: string): Promise<PGlite> {
  if (target === ":memory:" || target === "memory") return new PGlite();
  mkdirSync(path.dirname(target), { recursive: true });
  return new PGlite(target);
}

/** DB lokal in-memory/berkas memakai PGlite (Postgres WASM). Dipakai test & pengembangan. */
export async function createLocalDb(dataDir = ":memory:"): Promise<Db> {
  const client = await openPglite(dataDir);
  await client.waitReady;
  const db = new PgliteDb(client);
  await applySchema(db);
  return db;
}

const globalStore = globalThis as unknown as {
  __stokpilotDb?: { key: string; db: Db };
  __stokpilotDbPromise?: { key: string; promise: Promise<Db> };
};

function connectionKey(): string {
  // Urutan: DATABASE_URL (Postgres/Supabase/Neon) → NETLIFY_DB_URL (Netlify Database) → PGlite lokal.
  const url = process.env.DATABASE_URL || process.env.NETLIFY_DB_URL;
  if (url) return `pg:${url}`;
  return `pglite:${process.env.PGLITE_PATH || path.resolve(process.cwd(), ".data", "pglite")}`;
}

async function openDb(): Promise<Db> {
  const url = process.env.DATABASE_URL || process.env.NETLIFY_DB_URL;
  let db: Db;
  if (url) {
    const isLocal = /localhost|127\.0\.0\.1/.test(url);
    const pool = new Pool({
      connectionString: url,
      max: 5,
      connectionTimeoutMillis: 10_000,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    });
    db = new PgDb(pool);
  } else {
    const target = process.env.PGLITE_PATH || path.resolve(process.cwd(), ".data", "pglite");
    const client = await openPglite(target);
    await client.waitReady;
    db = new PgliteDb(client);
  }
  await applySchema(db);
  return db;
}

/** Singleton DB untuk route handler Next.js (aman untuk hot reload). */
export async function getDb(): Promise<Db> {
  const key = connectionKey();
  if (globalStore.__stokpilotDb?.key === key) return globalStore.__stokpilotDb.db;
  if (globalStore.__stokpilotDbPromise?.key === key) return globalStore.__stokpilotDbPromise.promise;
  const promise = openDb().then((db) => {
    globalStore.__stokpilotDb = { key, db };
    globalStore.__stokpilotDbPromise = undefined;
    return db;
  });
  globalStore.__stokpilotDbPromise = { key, promise };
  return promise;
}

export async function resetDbCache() {
  if (globalStore.__stokpilotDb) {
    await globalStore.__stokpilotDb.db.close().catch(() => undefined);
  }
  globalStore.__stokpilotDb = undefined;
  globalStore.__stokpilotDbPromise = undefined;
}

export function toJson(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  return JSON.stringify(value);
}

export function fromJson<T = any>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}
