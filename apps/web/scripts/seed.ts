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
import { demoCredentials, supabaseAuthConfigured } from "../lib/config";
import { getDb, resetDbCache } from "../lib/db";
import { createHash, scryptSync } from "node:crypto";

/**
 * SQL INSERT deterministik untuk seed (dipakai migrasi Netlify Database).
 * Hash password scrypt dihitung di sini agar hasilnya sama dengan akun demo lokal.
 */
function buildSeedSql(data: SeedData, endDate: string): string[] {
  const creds = demoCredentials();
  const ownerId = DEMO_OWNER_ID;
  const email = creds.email.toLowerCase();
  const salt = createHash("sha256").update(`stokpilot-demo:${email}`).digest("hex").slice(0, 32);
  const hash = scryptSync(creds.password, salt, 32).toString("hex");
  const esc = (v: string) => v.replace(/'/g, "''");
  const out: string[] = [];
  out.push("-- Seed sintetis StokPilot (SEED=42, tanggal akhir " + endDate + ")");
  out.push(`insert into local_users (id, email, password_hash) values ('${ownerId}', '${esc(email)}', 'scrypt$${salt}$${hash}') on conflict (id) do nothing;`);
  out.push(`insert into profiles (id, name, store_name, email) values ('${ownerId}', 'Ihsan', 'Warung Kenanga', '${esc(email)}') on conflict (id) do nothing;`);
  for (const p of data.products) {
    out.push(
      `insert into products (id, owner_id, sku, name, category, pack_size, on_hand, on_order, unit_cost_idr, lead_time_days, active) values ('${p.id}','${ownerId}','${esc(p.sku)}','${esc(p.name)}','${esc(p.category)}',${p.pack_size},${p.on_hand},${p.on_order},${p.unit_cost_idr},${p.lead_time_days},true) on conflict (owner_id, sku) do nothing;`,
    );
  }
  const productIdBySku = new Map(data.products.map((p) => [p.sku, p.id]));
  for (let i = 0; i < data.sales.length; i += 200) {
    const chunk = data.sales.slice(i, i + 200);
    const values = chunk.map((s) => `('${ownerId}','${productIdBySku.get(s.sku)}','${s.sold_at}',${s.qty},${s.unit_price_idr})`);
    out.push(`insert into sales (owner_id, product_id, sold_at, qty, unit_price_idr) values ${values.join(",")};`);
  }
  return out;
}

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

  // --print-sql: cetak SQL INSERT saja (dipakai untuk migrasi seed Netlify Database).
  if (process.argv.includes("--print-sql")) {
    console.log(buildSeedSql(data, endDate).join("\n"));
    return;
  }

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
    // Hanya truncate bila --reset diberikan eksplisit (audit AAI010-1).
    reset: reset === true,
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
