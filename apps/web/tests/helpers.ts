import { createLocalDb, type Db } from "../lib/db";
import { buildSeed, seedDatabase, DEMO_OWNER_ID, type SeedData } from "../lib/seed";
import { EmbeddedSupplierClient } from "../lib/agent/suppliers";
import { SimulatedMailer } from "../lib/agent/email";
import type { AgentContext } from "../lib/agent/state";
import type { LlmProvider } from "../lib/agent/llm";
import type { RunDto } from "../lib/agent/dto";
import { repoPath } from "../lib/config";
import { readFileSync } from "node:fs";

export const END = "2026-12-29";

/** Katalog disalin ke memori agar perubahan fixture tidak mengotori file katalog. */
export function freshCatalog() {
  return JSON.parse(readFileSync(repoPath("services", "supplier-hub", "catalog.json"), "utf8"));
}

export function seedData(overrides?: (data: SeedData) => void): SeedData {
  const data = buildSeed({ endDate: END });
  data.catalog = freshCatalog();
  overrides?.(data);
  return data;
}

export async function setup(opts: {
  data?: SeedData;
  suppliers?: EmbeddedSupplierClient;
  mailer?: SimulatedMailer;
  mode?: AgentContext["mode"];
  providers?: LlmProvider[];
  ownerId?: string;
} = {}): Promise<{ db: Db; ctx: AgentContext }> {
  const db = await createLocalDb();
  const suppliers = opts.suppliers ?? new EmbeddedSupplierClient(freshCatalog());
  const mailer = opts.mailer ?? new SimulatedMailer();
  const ownerId = opts.ownerId ?? DEMO_OWNER_ID;
  await seedDatabase(db, {
    endDate: END,
    reset: true,
    data: opts.data ?? seedData(),
    ownerId,
    email: "demo@stokpilot.local",
    password: "demo1234",
  });
  const ctx: AgentContext = {
    db,
    ownerId,
    suppliers,
    mailer,
    mode: opts.mode ?? "deterministic",
    providers: opts.providers,
  };
  return { db, ctx };
}

export async function addOwner(db: Db, id: string, email: string) {
  await db.query("insert into profiles (id, name, store_name, email) values ($1,$2,$3,$4)", [
    id,
    "Pemilik Lain",
    "Toko Lain",
    email,
  ]);
  await db.query("insert into local_users (id, email, password_hash) values ($1,$2,$3)", [id, email, "scrypt$aa$bb"]);
}

export async function drain(
  step: (runId: string) => Promise<RunDto>,
  runId: string,
  maxSteps = 14,
): Promise<RunDto> {
  let last: RunDto | null = null;
  for (let i = 0; i < maxSteps; i++) {
    last = await step(runId);
    if (!["PLANNING", "RUNNING"].includes(last.status)) return last;
  }
  return last!;
}
