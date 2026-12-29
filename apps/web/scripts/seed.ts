/**
 * Seed StokPilot — data sintetis deterministik (SEED=42).
 * Jalankan dari apps/web: npm run seed [-- --reset] [-- --files-only] [-- --end-date=YYYY-MM-DD]
 * Menulis data/seed/{products.json,sales.csv,suppliers.json} + services/supplier-hub/catalog.json
 * lalu mengisi basis data (PGlite lokal atau Postgres via DATABASE_URL).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSeed, salesToCsv, seedDatabase, DEMO_OWNER_ID, type SeedData } from "../lib/seed";
import { demoCredentials } from "../lib/config";
import { getDb, resetDbCache } from "../lib/db";

function todayJakarta(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
}

function argValue(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
}

async function ensureSupabaseDemoUser(email: string, password: string): Promise<string> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "");
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const headers = {
    apikey: service,
    Authorization: `Bearer ${service}`,
    "Content-Type": "application/json",
  };
  const list = await fetch(`${url}/auth/v1/admin/users?page=1&per_page=1000`, { headers });
  if (list.ok) {
    const body = (await list.json()) as { users?: { id: string; email?: string }[] };
    const found = body.users?.find((u) => (u.email || "").toLowerCase() === email);
    if (found) return found.id;
  }
  const created = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!created.ok) {
    throw new Error(`Gagal membuat akun demo Supabase: ${created.status} ${await created.text()}`);
  }
  const body = (await created.json()) as { id?: string; user?: { id?: string } };
  const id = body.id ?? body.user?.id;
  if (!id) throw new Error("Respons pembuatan user Supabase tidak memuat id");
  return id;
}

async function main() {
  const endDate = argValue("end-date") || todayJakarta();
  const reset = process.argv.includes("--reset");
  const filesOnly = process.argv.includes("--files-only");

  const data: SeedData = buildSeed({ endDate });
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const baseDir = path.resolve(scriptDir, "..", "..", ".."); // root repo: apps/web/scripts -> repo
  const seedDir = path.join(baseDir, "data", "seed");
  mkdirSync(seedDir, { recursive: true });
  writeFileSync(path.join(seedDir, "products.json"), JSON.stringify(data.products, null, 2));
  writeFileSync(path.join(seedDir, "sales.csv"), salesToCsv(data.sales));
  writeFileSync(path.join(seedDir, "suppliers.json"), JSON.stringify(data.catalog, null, 2));
  const hubDir = path.join(baseDir, "services", "supplier-hub");
  mkdirSync(hubDir, { recursive: true });
  writeFileSync(path.join(hubDir, "catalog.json"), JSON.stringify(data.catalog, null, 2));
  console.log(`Berkas seed ditulis: ${data.products.length} produk, ${data.sales.length} baris penjualan, ${data.catalog.offers.length} penawaran.`);
  console.log(`Folder: ${seedDir} dan ${hubDir}`);

  if (filesOnly) return;

  const db = await getDb();
  const creds = demoCredentials();
  let ownerId = DEMO_OWNER_ID;
  if (process.env.DATABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    ownerId = await ensureSupabaseDemoUser(creds.email, creds.password);
  }
  const result = await seedDatabase(db, {
    ownerId,
    email: creds.email,
    password: creds.password,
    reset: reset || true,
    endDate,
    data,
  });
  console.log(`DB di-seed: owner=${result.ownerId}, produk=${result.products}, penjualan=${result.sales}, penawaran=${result.offers}, tanggal akhir=${result.endDate}`);
  await resetDbCache();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
