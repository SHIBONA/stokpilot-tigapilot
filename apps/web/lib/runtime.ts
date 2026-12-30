import type { Db } from "./db";
import { getDb } from "./db";
import { defaultSupplierClient } from "./agent/suppliers";
import { MergedSupplierClient } from "./agent/manual-suppliers";
import { defaultMailer } from "./agent/email";
import { todayJakarta } from "./agent/repo";
import type { AgentContext } from "./agent/state";
import { demoCredentials } from "./config";
import { seedDatabase } from "./seed";

const g = globalThis as unknown as { __stokpilotSeedPromise?: Promise<void> };

/**
 * DB siap pakai untuk route handler. Bila basis data masih kosong (pengembangan lokal),
 * data demo sintetis (48 SKU, 60 hari, 3 supplier) di-seed otomatis.
 * Set STOKPILOT_AUTOSEED=0 untuk mematikan.
 */
export async function getReadyDb(): Promise<Db> {
  const db = await getDb();
  if (process.env.STOKPILOT_AUTOSEED === "0") return db;
  if (process.env.NETLIFY === "true" || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    // Serverless (Netlify Functions): DB diisi lewat migrasi + seed, bukan auto-seed per instance dingin.
    return db;
  }
  if (!g.__stokpilotSeedPromise) {
    g.__stokpilotSeedPromise = (async () => {
      const res = await db.query("select count(*)::int as count from products");
      if (Number(res.rows[0]?.count ?? 0) === 0) {
        const creds = demoCredentials();
        await seedDatabase(db, {
          endDate: todayJakarta(),
          email: creds.email,
          password: creds.password,
          reset: false,
        });
      }
    })().catch((error) => {
      g.__stokpilotSeedPromise = undefined;
      throw error;
    });
  }
  await g.__stokpilotSeedPromise;
  return db;
}

export function buildAgentContext(db: Db, ownerId: string): AgentContext {
  return {
    db,
    ownerId,
    // Katalog bawaan Supplier Hub + pemasok yang ditambah manual oleh pemilik toko.
    suppliers: new MergedSupplierClient(db, ownerId, defaultSupplierClient()),
    mailer: defaultMailer(),
  };
}
