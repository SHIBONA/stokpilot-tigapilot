import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { authSecret, signSession, verifySessionToken } from "../lib/auth";
import { allowDemoApprove, allowDemoLogin } from "../lib/config";
import { defaultSupplierClient, EmbeddedSupplierClient } from "../lib/agent/suppliers";
import { handleSupplierHub, resetSupplierHubState } from "../lib/supplier-hub/handler";
import { createLocalDb } from "../lib/db";
import { buildSeed, seedDatabase, DEMO_OWNER_ID, SEED_END_DATE } from "../lib/seed";
import { seedData } from "./helpers";
import { executeTool } from "../lib/agent/tools";
import { createRun, stepRun } from "../lib/agent/loop";
import type { LlmProvider } from "../lib/agent/llm";
import { setup, drain } from "./helpers";

const ENV_KEYS = ["AUTH_SECRET", "ALLOW_DEMO_LOGIN", "ALLOW_DEMO_APPROVE", "SUPPLIER_HUB_URL", "SUPPLIER_HUB_API_KEY", "NODE_ENV"];
const env = process.env as Record<string, string | undefined>;
let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = {};
  for (const k of ENV_KEYS) saved[k] = process.env[k];
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  resetSupplierHubState();
});

describe("AAI001-2 — AUTH_SECRET tidak punya fallback hardcoded", () => {
  it("menolak secret kosong, pendek, atau nilai default dev", () => {
    delete process.env.AUTH_SECRET;
    expect(() => authSecret()).toThrow(/AUTH_SECRET/);
    process.env.AUTH_SECRET = "pendek";
    expect(() => authSecret()).toThrow(/AUTH_SECRET/);
    process.env.AUTH_SECRET = "stokpilot-dev-secret-ganti-di-produksi";
    expect(() => authSecret()).toThrow(/AUTH_SECRET/);
    process.env.AUTH_SECRET = "x".repeat(40);
    expect(authSecret()).toBe("x".repeat(40));
  });

  it("token yang ditandatangani secret default tidak lagi valid", () => {
    process.env.AUTH_SECRET = "stokpilot-dev-secret-ganti-di-produksi";
    expect(() => signSession("uid-1")).toThrow();
    process.env.AUTH_SECRET = "secret-valid-".padEnd(48, "x");
    const token = signSession("uid-1");
    expect(verifySessionToken(token)).toEqual({ uid: "uid-1", demo: false });
  });

  it("token membawa flag demo", () => {
    process.env.AUTH_SECRET = "secret-valid-".padEnd(48, "x");
    const token = signSession("uid-1", Date.now(), true);
    expect(verifySessionToken(token)).toEqual({ uid: "uid-1", demo: true });
  });
});

describe("AAI001-1 / AAI012-1 — login demo tetap ada tetapi terkontrol", () => {
  it("di produksi demo tanpa kredensial mati kecuali ALLOW_DEMO_LOGIN=1", () => {
    env.NODE_ENV = "production";
    delete process.env.ALLOW_DEMO_LOGIN;
    expect(allowDemoLogin()).toBe(false);
    process.env.ALLOW_DEMO_LOGIN = "1";
    expect(allowDemoLogin()).toBe(true);
    process.env.ALLOW_DEMO_LOGIN = "0";
    expect(allowDemoLogin()).toBe(false);
  });

  it("di luar produksi demo aktif untuk pengembangan", () => {
    env.NODE_ENV = "test";
    delete process.env.ALLOW_DEMO_LOGIN;
    expect(allowDemoLogin()).toBe(true);
  });

  it("sesi demo tidak boleh menyetujui PO kecuali ALLOW_DEMO_APPROVE=1", () => {
    delete process.env.ALLOW_DEMO_APPROVE;
    expect(allowDemoApprove()).toBe(false);
    process.env.ALLOW_DEMO_APPROVE = "1";
    expect(allowDemoApprove()).toBe(true);
  });
});

describe("AAI009-3 — API key Supplier Hub tanpa default publik", () => {
  it("tanpa key env, semua /v1/* ditolak 401", async () => {
    delete process.env.SUPPLIER_HUB_API_KEY;
    resetSupplierHubState();
    const res = await handleSupplierHub(
      new Request("https://x.test/supplier-hub/v1/offers", { headers: { "X-API-Key": "stokpilot-dev-key" } }),
    );
    expect(res.status).toBe(401);
    // health tetap publik
    const health = await handleSupplierHub(new Request("https://x.test/supplier-hub/health"));
    expect(health.status).toBe(200);
  });
});

describe("AAI014-1 — Supplier Hub wajib di produksi (fail-closed)", () => {
  it("produksi tanpa SUPPLIER_HUB_URL melempar error, bukan diam-diam SIM-", () => {
    env.NODE_ENV = "production";
    delete process.env.SUPPLIER_HUB_URL;
    expect(() => defaultSupplierClient()).toThrow(/SUPPLIER_HUB_URL/);
    process.env.SUPPLIER_HUB_URL = "https://stokpilot-tigapilot.netlify.app/supplier-hub";
    expect(defaultSupplierClient().mode).toBe("http");
  });

  it("dev lokal tetap memakai katalog tertanam", () => {
    env.NODE_ENV = "test";
    delete process.env.SUPPLIER_HUB_URL;
    expect(defaultSupplierClient()).toBeInstanceOf(EmbeddedSupplierClient);
  });
});

describe("AAI010-1 — seed tidak selalu truncate", () => {
  it("tanpa reset, data & audit tidak dihapus", async () => {
    const db = await createLocalDb();
    const data = buildSeed({ endDate: "2026-12-29" });
    await seedDatabase(db, { endDate: "2026-12-29", data, reset: true, ownerId: DEMO_OWNER_ID });
    await db.query("insert into audit_logs (owner_id, actor, action) values ($1,'HUMAN','uji')", [DEMO_OWNER_ID]);
    const before = await db.query("select count(*)::int as c from audit_logs");
    await seedDatabase(db, { endDate: "2026-12-29", data, ownerId: DEMO_OWNER_ID });
    const after = await db.query("select count(*)::int as c from audit_logs");
    expect(after.rows[0].c).toBeGreaterThanOrEqual(before.rows[0].c);
    expect(after.rows[0].c).toBeGreaterThan(0);
  });

  it("reset tetap menjaga audit_logs (jejak audit tidak boleh hilang)", async () => {
    const db = await createLocalDb();
    const data = buildSeed({ endDate: "2026-12-29" });
    await seedDatabase(db, { endDate: "2026-12-29", data, reset: true, ownerId: DEMO_OWNER_ID });
    await db.query("insert into audit_logs (owner_id, actor, action) values ($1,'HUMAN','uji')", [DEMO_OWNER_ID]);
    await seedDatabase(db, { endDate: "2026-12-29", data, reset: true, ownerId: DEMO_OWNER_ID });
    const audit = await db.query("select count(*)::int as c from audit_logs where action = 'uji'");
    expect(audit.rows[0].c).toBe(1);
  });

  it("seed ulang tanpa reset tidak gagal dan tidak menggandakan penjualan", async () => {
    const db = await createLocalDb();
    const count = async () => (await db.query("select count(*)::int as c from sales")).rows[0].c;
    await seedDatabase(db, { endDate: "2026-12-29" });
    // DB lama (mis. produksi) memakai id produk acak, berbeda dari id di data seed
    const ids = await db.query("select id from products where sku = 'BR05'");
    expect(ids.rows[0].id).not.toBe(buildSeed({ endDate: "2026-12-29" }).products.find((p) => p.sku === "BR05")!.id);
    const before = await count();
    const again = await seedDatabase(db, { endDate: "2026-12-29" });
    expect(again.sales).toBe(0);
    expect(await count()).toBe(before);
  });

  it("reset hanya menghapus data toko yang di-seed, bukan toko lain", async () => {
    const db = await createLocalDb();
    const other = "11111111-1111-4111-8111-111111111111";
    await seedDatabase(db, { endDate: "2026-12-29" });
    await seedDatabase(db, { endDate: "2026-12-29", ownerId: other, email: "lain@toko.local", storeName: "Toko Lain" });
    for (const owner of [DEMO_OWNER_ID, other]) {
      const run = await db.query("insert into agent_runs (owner_id, instruction, budget_idr) values ($1,'uji',100000) returning id", [owner]);
      await db.query("insert into audit_logs (owner_id, run_id, actor, action) values ($1,$2,'HUMAN','uji')", [owner, run.rows[0].id]);
      await db.query(
        "insert into purchase_orders (run_id, owner_id, supplier_id, supplier_name, approval_token) values ($1,$2,'SM','SM','t')",
        [run.rows[0].id, owner],
      );
    }
    const rows = async (owner: string) => {
      const out: Record<string, number> = {};
      for (const table of ["products", "sales", "agent_runs", "purchase_orders", "audit_logs"]) {
        out[table] = (await db.query(`select count(*)::int as c from ${table} where owner_id = $1`, [owner])).rows[0].c;
      }
      out.local_users = (await db.query("select count(*)::int as c from local_users where id = $1", [owner])).rows[0].c;
      out.audit_run = (await db.query("select count(run_id)::int as c from audit_logs where owner_id = $1", [owner])).rows[0].c;
      return out;
    };
    const otherBefore = await rows(other);
    await seedDatabase(db, { endDate: "2026-12-29", reset: true });
    expect(await rows(other)).toEqual(otherBefore);
    expect(await rows(DEMO_OWNER_ID)).toEqual({
      products: 48, sales: otherBefore.sales, agent_runs: 0, purchase_orders: 0, audit_logs: 1, local_users: 1, audit_run: 0,
    });
  });

  it("data seed identik di setiap pemanggilan, termasuk id produk", () => {
    expect(buildSeed({ endDate: SEED_END_DATE })).toEqual(buildSeed({ endDate: SEED_END_DATE }));
  });
});

describe("AAI014-2 — COMPLETED tidak boleh dari ringkasan karangan LLM", () => {
  it("generate_restock_report tanpa compute_restock_plan 0 item tidak menutup run", async () => {
    const { ctx } = await setup({ mode: "llm", providers: [new FakeProvider()] });
    const created = await createRun(ctx, { instruction: "Restock minggu ini", budget_idr: 3_000_000 });
    // paksa LLM memanggil generate_restock_report di giliran pertama
    const provider = ctx.providers![0] as FakeProvider;
    provider.script = () => ({ calls: [{ name: "generate_restock_report", args: { format: "pdf" } }] });
    const after = await stepRun(ctx, created.id);
    expect(after.status).not.toBe("COMPLETED");
    expect(after.summary ?? "").not.toMatch(/Semua stok aman/);
  });
});

class FakeProvider implements LlmProvider {
  name = "gemini" as const;
  script?: (req: any, callIndex: number) => { calls: { name: string; args: unknown }[]; text?: string };
  async generatePlan() {
    return { plan: ["a", "b", "c"], tokensIn: 1, tokensOut: 1 };
  }
  async decide(req: any) {
    const out = this.script ? this.script(req, 1) : { calls: [] };
    return { ...out, tokensIn: 1, tokensOut: 1 };
  }
}
