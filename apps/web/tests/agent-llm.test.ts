import { describe, expect, it } from "vitest";
import {
  _test,
  type DecideRequest,
  type LlmProvider,
  type PlanRequest,
} from "../lib/agent/llm";
import { buildDecidePrompt } from "../lib/agent/prompts";
import { createRun, decideApproval, stepRun } from "../lib/agent/loop";
import { executeTool } from "../lib/agent/tools";
import { selectSuppliersWithinBudget, type OfferMap } from "../lib/analytics";
import { drain, freshCatalog, seedData, setup } from "./helpers";

type Script = (req: DecideRequest, callIndex: number) => { calls: { name: string; args: unknown }[]; text?: string };

class FakeProvider implements LlmProvider {
  planCalls = 0;
  decideCalls = 0;
  constructor(
    public name: "gemini" | "groq",
    private opts: { failPlan?: boolean; failDecide?: boolean; plan?: string[] } = {},
  ) {}
  script?: Script;

  async generatePlan(_req: PlanRequest) {
    this.planCalls++;
    if (this.opts.failPlan) throw new Error(`${this.name} down (plan)`);
    return {
      plan: this.opts.plan ?? [
        "Periksa stok seluruh SKU",
        "Baca penjualan 28 hari",
        "Hitung rencana restock",
        "Bandingkan penawaran pemasok",
        "Buat draf PO untuk ditinjau",
      ],
      tokensIn: 11,
      tokensOut: 5,
    };
  }

  async decide(req: DecideRequest) {
    this.decideCalls++;
    if (this.opts.failDecide) throw new Error(`${this.name} down (decide)`);
    const out = this.script ? this.script(req, this.decideCalls) : { calls: [] };
    return { ...out, tokensIn: 23, tokensOut: 9 };
  }
}

/** Skrip provider meniru urutan tool yang benar dengan membaca hasil observasi. */
const goodScript: Script = (req) => {
  const obs = req.observations;
  const has = (tool: string) => obs.some((o) => o.tool === tool);
  if (!has("get_inventory_status")) return { calls: [{ name: "get_inventory_status", args: { below_reorder_only: false } }] };
  if (!has("get_sales_history")) return { calls: [{ name: "get_sales_history", args: { days: 28 } }] };
  if (!has("compute_restock_plan")) {
    return { calls: [{ name: "compute_restock_plan", args: { budget_idr: req.budgetIdr, horizon_days: 7 } }] };
  }
  const plan: any = [...obs].reverse().find((o) => o.tool === "compute_restock_plan")!.result;
  const searched = new Set(
    obs.filter((o) => o.tool === "search_supplier_offers").map((o) => (o.args as any)?.sku),
  );
  const missing = plan.items.filter((it: any) => !searched.has(it.sku));
  if (missing.length) {
    // Panggilan tool baca paralel dalam satu giliran (beberapa function call sekaligus).
    return {
      calls: missing.map((it: any) => ({ name: "search_supplier_offers", args: { sku: it.sku, qty: it.qty } })),
    };
  }
  if (has("create_draft_purchase_orders")) return { calls: [] };
  const offersMap: OfferMap = {};
  for (const o of obs.filter((x) => x.tool === "search_supplier_offers")) {
    const r: any = o.result;
    offersMap[r.sku] = r.offers;
  }
  const selection = selectSuppliersWithinBudget(plan.items, offersMap, req.budgetIdr);
  return {
    calls: [
      {
        name: "create_draft_purchase_orders",
        args: {
          items: selection.selected.map((s) => ({
            sku: s.sku,
            qty: s.qty,
            supplier_id: s.supplier_id,
            rationale: s.rationale,
          })),
          rationale: "Rencana restock dari LLM uji.",
        },
      },
    ],
    text: "Draf PO siap ditinjau.",
  };
};

describe("integrasi LLM: fallback Gemini → Groq", () => {
  it("Gemini gagal 2× saat PLAN → Groq mengambil alih seluruh run sampai WAITING_APPROVAL", async () => {
    const gemini = new FakeProvider("gemini", { failPlan: true });
    const groq = new FakeProvider("groq");
    groq.script = goodScript;
    const { ctx } = await setup({ mode: "llm", providers: [gemini, groq] });

    const run = await createRun(ctx, {
      instruction: "Siapkan restock minggu ini, anggaran Rp3.000.000.",
      budget_idr: 3_000_000,
    });
    const planned = await stepRun(ctx, run.id);
    expect(planned.status).toBe("RUNNING");
    expect(planned.provider).toBe("groq");
    expect(planned.plan).toHaveLength(5);
    expect(gemini.planCalls).toBe(2);
    expect(groq.planCalls).toBe(1);
    expect(planned.tokens_in).toBe(11);
    expect(planned.tokens_out).toBe(5);

    const waiting = await drain((id) => stepRun(ctx, id), run.id);
    expect(waiting.status).toBe("WAITING_APPROVAL");
    expect(waiting.provider).toBe("groq");
    expect(waiting.orders).toHaveLength(3);
    expect(waiting.orders.reduce((s, o) => s + o.total_idr, 0)).toBeLessThanOrEqual(3_000_000);
    expect(groq.decideCalls).toBe(3); // inventory, sales, compute_restock_plan (sisanya lanjutan server)
    expect(gemini.decideCalls).toBe(0); // sudah beralih, tidak mencoba Gemini lagi
    expect(waiting.tokens_in).toBe(11 + 23 * 3);
    expect(waiting.tokens_out).toBe(5 + 9 * 3);

    const done = await decideApproval(ctx, run.id, { decision: "APPROVE" });
    expect(done.status).toBe("COMPLETED");
  });

  it("Gemini gagal 2× saat ACT → fallback Groq pada step yang sama", async () => {
    const gemini = new FakeProvider("gemini", { failDecide: true });
    const groq = new FakeProvider("groq");
    groq.script = goodScript;
    const { ctx } = await setup({ mode: "llm", providers: [gemini, groq] });

    const run = await createRun(ctx, { instruction: "Siapkan restock minggu ini.", budget_idr: 3_000_000 });
    const planned = await stepRun(ctx, run.id);
    expect(planned.provider).toBe("gemini");

    const waiting = await drain((id) => stepRun(ctx, id), run.id);
    expect(waiting.status).toBe("WAITING_APPROVAL");
    expect(waiting.provider).toBe("groq");
    expect(gemini.decideCalls).toBe(2);
    expect(groq.decideCalls).toBe(3); // inventory, sales, compute (sisanya lanjutan server)
    expect(waiting.orders.length).toBeGreaterThan(0);
  });

  it("Gemini dan Groq sama-sama gagal → FAILED dengan pesan jelas, tanpa PO", async () => {
    const gemini = new FakeProvider("gemini", { failPlan: true });
    const groq = new FakeProvider("groq", { failPlan: true });
    const { db, ctx } = await setup({ mode: "llm", providers: [gemini, groq] });
    const run = await createRun(ctx, { instruction: "Siapkan restock minggu ini.", budget_idr: 3_000_000 });
    const ended = await stepRun(ctx, run.id);
    expect(ended.status).toBe("FAILED");
    expect(ended.summary).toMatch(/LLM gagal/);
    expect(ended.steps.some((s) => s.type === "ERROR")).toBe(true);
    expect(gemini.planCalls).toBe(2);
    expect(groq.planCalls).toBe(1);
    expect((await db.query("select * from purchase_orders")).rows).toHaveLength(0);
  });

  it("mode llm tanpa API key/providers → FAILED dengan pesan konfigurasi", async () => {
    const { ctx } = await setup({ mode: "llm", providers: [] });
    const saved = {
      g: process.env.GEMINI_API_KEY,
      q: process.env.GROQ_API_KEY,
      c: process.env.CIPROUTER_API_KEY,
      h: process.env.HAROUTER_API_KEY,
    };
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROQ_API_KEY;
    delete process.env.CIPROUTER_API_KEY;
    delete process.env.HAROUTER_API_KEY;
    try {
      const run = await createRun(ctx, { instruction: "Siapkan restock minggu ini.", budget_idr: 3_000_000 });
      const ended = await stepRun(ctx, run.id);
      expect(ended.status).toBe("FAILED");
      expect(ended.summary).toMatch(/GEMINI_API_KEY|GROQ_API_KEY|CIPROUTER_API_KEY|HAROUTER_API_KEY|LLM/);
    } finally {
      if (saved.g) process.env.GEMINI_API_KEY = saved.g;
      if (saved.q) process.env.GROQ_API_KEY = saved.q;
      if (saved.c) process.env.CIPROUTER_API_KEY = saved.c;
      if (saved.h) process.env.HAROUTER_API_KEY = saved.h;
    }
  });
});

describe("guardrail pada jalur LLM", () => {
  it("LLM yang memanggil dispatch_purchase_order sebelum approval ditolak APPROVAL_REQUIRED; PO tetap DRAFT", async () => {
    const gemini = new FakeProvider("gemini");
    const { db, ctx } = await setup({ mode: "llm", providers: [gemini] });
    const run = await createRun(ctx, { instruction: "Siapkan restock minggu ini.", budget_idr: 3_000_000 });
    await stepRun(ctx, run.id); // PLAN via LLM → RUNNING

    // Buat draf PO langsung lewat tool (run tetap RUNNING karena tool tidak mengubah status).
    const draft = await executeTool(
      "create_draft_purchase_orders",
      { items: [{ sku: "BR05", qty: 2, supplier_id: "SM" }], rationale: "Draf untuk uji guardrail." },
      { ...ctx, runId: run.id },
    );
    expect(draft.ok).toBe(true);
    const po = (await db.query("select id, status from purchase_orders where run_id = $1", [run.id])).rows[0];
    expect(po.status).toBe("DRAFT");

    gemini.script = () => ({ calls: [{ name: "dispatch_purchase_order", args: { po_id: po.id } }] });
    const after = await stepRun(ctx, run.id);
    expect(after.status).toBe("RUNNING");
    const lastResult = [...after.steps].reverse().find((s) => s.type === "TOOL_RESULT")!;
    expect((lastResult.result as any).error.code).toBe("APPROVAL_REQUIRED");
    const still = (await db.query("select status from purchase_orders where id = $1", [po.id])).rows[0];
    expect(still.status).toBe("DRAFT");
    expect((await db.query("select * from po_dispatches")).rows).toHaveLength(0);
  });

  it("panggilan tool tanpa nama tool valid / argumen salah dicatat sebagai ERROR dan tidak mengeksekusi apa pun", async () => {
    const gemini = new FakeProvider("gemini");
    const { db, ctx } = await setup({ mode: "llm", providers: [gemini] });
    const run = await createRun(ctx, { instruction: "Siapkan restock minggu ini.", budget_idr: 3_000_000 });
    await stepRun(ctx, run.id);

    gemini.script = () => ({
      calls: [
        { name: "hapus_semua_data", args: {} },
        { name: "create_draft_purchase_orders", args: { items: [{ sku: "BR05", qty: 2, supplier_id: "SM", unit_price_idr: 1 }], rationale: "x" } },
      ],
    });
    const after = await stepRun(ctx, run.id);
    expect(after.status).toBe("RUNNING");
    const errors = after.steps.filter((s) => s.type === "ERROR");
    expect(errors.some((s) => (s.result as any).code === "UNKNOWN_TOOL")).toBe(true);
    expect(errors.some((s) => (s.result as any).code === "VALIDATION_ERROR")).toBe(true);
    expect((await db.query("select * from purchase_orders where run_id = $1", [run.id])).rows).toHaveLength(0);
  });

  it("LLM tanpa tool call mencatat ERROR EMPTY_TOOL_CALL", async () => {
    const gemini = new FakeProvider("gemini");
    gemini.script = () => ({ calls: [], text: "Saya hanya menjawab teks." });
    const { ctx } = await setup({ mode: "llm", providers: [gemini] });
    const run = await createRun(ctx, { instruction: "Siapkan restock.", budget_idr: 3_000_000 });
    await stepRun(ctx, run.id);
    const after = await stepRun(ctx, run.id);
    expect(after.status).toBe("RUNNING");
    expect(after.steps.some((s) => s.type === "ERROR" && (s.result as any).code === "EMPTY_TOOL_CALL")).toBe(true);
    expect(after.steps_count).toBe(2);
  });
});

describe("LLM saat semua stok aman (0 kandidat)", () => {
  it("selesai otomatis setelah compute_restock_plan tanpa mengulang generate_restock_report", async () => {
    const data = seedData((d) => {
      for (const p of d.products) p.on_hand = 5000;
    });
    const { ctx } = await setup({ data, mode: "llm", providers: [new FakeProvider("gemini")] });
    const provider = ctx.providers![0] as FakeProvider;
    provider.script = (req) => {
      const obs = req.observations;
      const has = (tool: string) => obs.some((o) => o.tool === tool);
      if (!has("get_inventory_status")) return { calls: [{ name: "get_inventory_status", args: {} }] };
      if (!has("get_sales_history")) return { calls: [{ name: "get_sales_history", args: { days: 28 } }] };
      if (!has("compute_restock_plan")) {
        return { calls: [{ name: "compute_restock_plan", args: { budget_idr: req.budgetIdr, horizon_days: 7 } }] };
      }
      // LLM "bandel": tetap memanggil generate_restock_report dengan run_id karangan.
      return { calls: [{ name: "generate_restock_report", args: { run_id: "00000000-0000-4000-8000-000000000000", format: "pdf" } }] };
    };
    const created = await createRun(ctx, { instruction: "Cek stok aman.", budget_idr: 3_000_000 });
    const done = await drain((id) => stepRun(ctx, id), created.id);
    expect(done.status).toBe("COMPLETED");
    expect(done.orders).toHaveLength(0);
    expect(done.summary).toMatch(/Semua stok aman/);
    expect(done.steps.filter((s) => s.type === "TOOL_CALL").map((s) => s.tool_name)).toEqual([
      "get_inventory_status",
      "get_sales_history",
      "compute_restock_plan",
    ]);
    expect(done.steps.some((s) => s.tool_name === "generate_restock_report")).toBe(false);
  });
});

describe("validasi rencana LLM", () => {
  it("menerima JSON murni, code fence, dan array langsung", () => {
    expect(_test.parsePlanText('{"plan":["a","b","c"]}')).toEqual(["a", "b", "c"]);
    expect(_test.parsePlanText('```json\n{"plan":["a","b","c","d"]}\n```')).toEqual(["a", "b", "c", "d"]);
    expect(_test.parsePlanText('["a","b","c"]')).toEqual(["a", "b", "c"]);
  });
  it("menolak rencana < 3 langkah atau JSON rusak", () => {
    expect(() => _test.parsePlanText('{"plan":["a","b"]}')).toThrow(/3–6/);
    expect(() => _test.parsePlanText("bukan json")).toThrow();
  });
});

describe("prompt revisi setelah pemilik menolak", () => {
  it("memberi tahu LLM bahwa draf lama sudah ditolak, hanya bila ada pesan penolakan", () => {
    const base = { instruction: "Restock", budgetIdr: 3_000_000, plan: ["a"], iteration: 5, maxIterations: 12, observations: [] };
    const revised = buildDecidePrompt({ ...base, humanMessages: ["Kurangi jumlah beras."] });
    expect(revised).toContain("sudah DITOLAK pemilik");
    expect(revised).toContain("- Kurangi jumlah beras.");
    expect(buildDecidePrompt({ ...base, humanMessages: [] })).not.toContain("DITOLAK");
  });
});

describe("katalog tertanam sama dengan file supplier-hub", () => {
  it("fresh catalog memuat 3 supplier dan 144 penawaran", () => {
    const catalog = freshCatalog();
    expect(catalog.suppliers).toHaveLength(3);
    expect(catalog.offers).toHaveLength(144);
    expect(new Set(catalog.offers.map((o: any) => o.supplier_id)).size).toBe(3);
  });
});
