import crypto from "node:crypto";
import {
  AGENT_MAX_ITERATIONS,
  MAX_BUDGET_IDR,
  MIN_BUDGET_IDR,
  PROMPT_VERSION,
  agentMode,
} from "../config";
import type { OfferMap, DraftRevisionItem, RestockItem } from "../analytics";
import {
  computeInventoryStatus,
  reviseDeterministicItems,
  rupiah,
  selectSuppliersWithinBudget,
} from "../analytics";
import type { Queryable } from "../db";
import type { AgentContext, Observation, RunState } from "./state";
import { STAGE } from "./state";
import { executeTool, type ToolContext, type ToolError, type ToolResult } from "./tools";
import {
  addAudit,
  getAsOf,
  insertStep,
  loadPoWithItems,
  loadProducts,
  loadRun,
  loadSales,
  normalizeRun,
  type PoRow,
  type RunRow,
  type RunStatus,
} from "./repo";
import { buildRunDto, toIso, type RunDto, type RunSummaryDto } from "./dto";
import {
  LlmUnavailableError,
  callDecideWithFallback,
  callPlanWithFallback,
  createDefaultProviders,
  type LlmProvider,
} from "./llm";
import { TOOL_ARG_SCHEMAS, TOOL_NAMES, type ToolName } from "./schemas";
import { SupplierHubError } from "./suppliers";

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const DETERMINISTIC_PLAN = [
  "Periksa stok semua SKU",
  "Baca penjualan 28 hari terakhir",
  "Hitung rencana restock dan optimasi anggaran",
  "Bandingkan penawaran pemasok",
  "Siapkan draf pesanan untuk ditinjau",
];

type StepInput = {
  type: "PLAN" | "TOOL_CALL" | "TOOL_RESULT" | "APPROVAL_REQUEST" | "APPROVAL_DECISION" | "ERROR";
  tool_name?: string | null;
  args?: unknown;
  result?: unknown;
  duration_ms?: number | null;
};

type AuditInput = {
  actor: "AGENT" | "HUMAN" | "SYSTEM";
  action: string;
  entity?: string | null;
  entityId?: string | null;
  detail?: unknown;
};

function elapsed(t0: number): number {
  return Math.max(0, Math.round(performance.now() - t0));
}

function toolContext(ctx: AgentContext, runId?: string): ToolContext {
  return { ...ctx, runId };
}

/* ------------------------------------------------------------------ */
/* CRUD / query helpers                                                */
/* ------------------------------------------------------------------ */

export async function createRun(ctx: AgentContext, input: { instruction?: unknown; budget_idr?: unknown }): Promise<RunDto> {
  const instruction = typeof input?.instruction === "string" ? input.instruction.trim() : "";
  if (instruction.length < 3 || instruction.length > 500) {
    throw new HttpError(400, "VALIDATION_ERROR", "Instruksi wajib diisi (3–500 karakter).");
  }
  const budget = input?.budget_idr;
  if (typeof budget !== "number" || !Number.isInteger(budget) || budget < MIN_BUDGET_IDR || budget > MAX_BUDGET_IDR) {
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      `Anggaran harus bilangan bulat antara ${MIN_BUDGET_IDR.toLocaleString("id-ID")} dan ${MAX_BUDGET_IDR.toLocaleString("id-ID")} rupiah.`,
    );
  }
  const id = crypto.randomUUID();
  const state: RunState = { observations: [], iterations: 0, human_messages: [], revision_count: 0 };
  await ctx.db.tx(async (q) => {
    await q.query(
      `insert into agent_runs (id, owner_id, instruction, budget_idr, status, state)
       values ($1,$2,$3,$4,'PLANNING',$5::jsonb)`,
      [id, ctx.ownerId, instruction, budget, JSON.stringify(state)],
    );
    await addAudit(q, {
      ownerId: ctx.ownerId,
      runId: id,
      actor: "HUMAN",
      action: `Membuat permintaan restock (anggaran ${rupiah(budget)})`,
      entity: "agent_run",
      entityId: id,
      detail: { instruction, budget_idr: budget },
    });
  });
  return getRunDto(ctx, id);
}

export async function getRunDto(ctx: AgentContext, runId: string): Promise<RunDto> {
  const run = await loadRun(ctx.db, ctx.ownerId, runId);
  if (!run) throw new HttpError(404, "RUN_NOT_FOUND", "Rencana tidak ditemukan.");
  return buildRunDto(ctx.db, run, ctx.suppliers);
}

export async function listRuns(ctx: AgentContext): Promise<RunDto[]> {
  const res = await ctx.db.query(
    "select * from agent_runs where owner_id = $1 order by created_at desc, id desc",
    [ctx.ownerId],
  );
  // Paralel: tiap run hanya beberapa query; sebelumnya berurutan (25 run ≈ 20 dtk).
  // Daftar riwayat tidak menampilkan step maupun katalog penawaran per item, jadi
  // keduanya dihilangkan (sebelumnya 1× HTTP getAllOffers() untuk tiap run WAITING_APPROVAL).
  return Promise.all(
    res.rows.map((row) =>
      buildRunDto(ctx.db, normalizeRun(row), ctx.suppliers, { includeSteps: false, includeOffers: false }),
    ),
  );
}

export async function getDashboard(ctx: AgentContext): Promise<{
  store_name: string;
  critical: number;
  value_idr: number;
  runs: RunSummaryDto[];
}> {
  const profileRes = await ctx.db.query("select store_name from profiles where id = $1", [ctx.ownerId]);
  const storeName = profileRes.rows[0]?.store_name ?? "Warung";
  const [products, sales, asOf, runsRes] = await Promise.all([
    loadProducts(ctx.db, ctx.ownerId),
    loadSales(ctx.db, ctx.ownerId),
    getAsOf(ctx.db, ctx.ownerId),
    // Dashboard hanya butuh ringkasan 8 run terbaru — tanpa step, audit, item PO, atau katalog penawaran.
    ctx.db.query(
      `select id, instruction, budget_idr, status, summary, provider, steps_count, tokens_in, tokens_out,
              created_at, finished_at
       from agent_runs where owner_id = $1 order by created_at desc, id desc limit 8`,
      [ctx.ownerId],
    ),
  ]);
  const inventory = computeInventoryStatus(products, sales, asOf, { days: 28 });
  const critical = inventory.filter((r) => r.priority === "Kritis").length;
  const value = inventory.reduce((sum, r) => sum + r.stock_value_idr, 0);
  const runs: RunSummaryDto[] = runsRes.rows.map((row) => ({
    id: row.id,
    instruction: row.instruction,
    budget_idr: Number(row.budget_idr),
    status: row.status,
    summary: row.summary ?? null,
    provider: row.provider ?? null,
    steps_count: Number(row.steps_count ?? 0),
    tokens_in: Number(row.tokens_in ?? 0),
    tokens_out: Number(row.tokens_out ?? 0),
    created_at: toIso(row.created_at)!,
    finished_at: toIso(row.finished_at),
  }));
  return { store_name: storeName, critical, value_idr: value, runs };
}

/**
 * Lease step 90 detik — lebih lama dari `maxDuration` route (60 dtk) dan anggaran fallback LLM
 * (25 dtk), sehingga lock tidak kedaluwarsa di tengah request dan dua `step` tidak berjalan
 * bersamaan (audit AAI001-4 / AAI013-1: PO draf ganda, nextStepIndex balapan).
 */
async function acquireLock(db: AgentContext["db"], ownerId: string, runId: string): Promise<RunRow | null> {
  const res = await db.query(
    `update agent_runs set lock_until = now() + interval '90 seconds'
     where id = $1 and owner_id = $2 and (lock_until is null or lock_until < now())
     returning *`,
    [runId, ownerId],
  );
  return res.rows[0] ? normalizeRun(res.rows[0]) : null;
}

async function releaseLock(db: AgentContext["db"], runId: string): Promise<void> {
  await db.query("update agent_runs set lock_until = null where id = $1", [runId]);
}

/* ------------------------------------------------------------------ */
/* Step dispatcher                                                     */
/* ------------------------------------------------------------------ */

export async function stepRun(ctx: AgentContext, runId: string): Promise<RunDto> {
  const locked = await acquireLock(ctx.db, ctx.ownerId, runId);
  if (!locked) {
    const current = await loadRun(ctx.db, ctx.ownerId, runId);
    if (!current) throw new HttpError(404, "RUN_NOT_FOUND", "Rencana tidak ditemukan.");
    return buildRunDto(ctx.db, current, ctx.suppliers);
  }
  try {
    if (locked.status === "PLANNING") {
      await handlePlan(ctx, locked);
    } else if (locked.status === "RUNNING") {
      await handleAct(ctx, locked);
    }
    return await getRunDto(ctx, runId);
  } catch (error) {
    await markFailed(ctx, runId, error);
    return await getRunDto(ctx, runId);
  } finally {
    await releaseLock(ctx.db, runId).catch(() => undefined);
  }
}

async function markFailed(ctx: AgentContext, runId: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  try {
    await ctx.db.tx(async (q) => {
      const cur = await loadRun(q, ctx.ownerId, runId);
      if (!cur || ["COMPLETED", "WAITING_APPROVAL", "APPROVED", "EXECUTING"].includes(cur.status)) return;
      await insertStep(q, runId, { type: "ERROR", result: { code: "AGENT_ERROR", message } });
      await addAudit(q, {
        ownerId: ctx.ownerId,
        runId,
        actor: "SYSTEM",
        action: `Agen gagal: ${message}`,
        entity: "agent_run",
        entityId: runId,
        detail: { message },
      });
      await q.query(
        "update agent_runs set status = 'FAILED', summary = $1, finished_at = now(), lock_until = null where id = $2 and owner_id = $3",
        [`Agen gagal: ${message}`, runId, ctx.ownerId],
      );
    });
  } catch {
    // best effort: jangan menutupi error asli
  }
}

function resolveLlm(ctx: AgentContext): { mode: "deterministic" | "llm"; providers: LlmProvider[] } {
  const mode = ctx.mode ?? agentMode();
  if (mode === "deterministic") return { mode, providers: [] };
  const providers = ctx.providers ?? createDefaultProviders();
  if (providers.length === 0) {
    throw new LlmUnavailableError(
      "Mode LLM aktif tetapi API key LLM (GEMINI_API_KEY / GROQ_API_KEY / CIPROUTER_API_KEY / HAROUTER_API_KEY) belum diisi.",
    );
  }
  return { mode, providers };
}

async function buildStoreSummary(ctx: AgentContext): Promise<string> {
  const products = await loadProducts(ctx.db, ctx.ownerId);
  const sales = await loadSales(ctx.db, ctx.ownerId);
  const asOf = await getAsOf(ctx.db, ctx.ownerId);
  const inv = computeInventoryStatus(products, sales, asOf, { days: 28 });
  const counts = { Kritis: 0, Waspada: 0, Aman: 0 } as Record<string, number>;
  for (const r of inv) counts[r.priority]++;
  const top = inv
    .filter((r) => r.priority !== "Aman")
    .slice(0, 5)
    .map((r) => `${r.sku} ${r.name} (${r.priority})`)
    .join(", ");
  return `${products.length} SKU aktif per ${asOf}: ${counts.Kritis} Kritis, ${counts.Waspada} Waspada, ${counts.Aman} Aman.${top ? " Perlu perhatian: " + top + "." : ""}`;
}

/* ------------------------------------------------------------------ */
/* PLAN                                                                */
/* ------------------------------------------------------------------ */

async function handlePlan(ctx: AgentContext, run: RunRow) {
  const { mode, providers } = resolveLlm(ctx);
  let plan: string[];
  let provider = "deterministic";
  let tokensIn = 0;
  let tokensOut = 0;
  let llmState = run.state.llm ?? {};

  if (mode === "deterministic") {
    plan = DETERMINISTIC_PLAN;
  } else {
    const res = await callPlanWithFallback(providers, llmState, {
      instruction: run.instruction,
      budgetIdr: run.budget_idr,
      storeSummary: await buildStoreSummary(ctx),
    });
    plan = res.plan.slice(0, 6);
    provider = res.provider;
    tokensIn = res.tokensIn;
    tokensOut = res.tokensOut;
    llmState = res.state;
  }

  const state: RunState = {
    ...run.state,
    stage: STAGE.INVENTORY,
    iterations: 1,
    observations: run.state.observations ?? [],
    human_messages: run.state.human_messages ?? [],
    revision_count: run.state.revision_count ?? 0,
    deterministic: mode === "deterministic",
    llm: llmState,
  };

  await ctx.db.tx(async (q) => {
    await insertStep(q, run.id, {
      type: "PLAN",
      args: { instruction: run.instruction, budget_idr: run.budget_idr },
      result: plan.join(" · "),
    });
    await addAudit(q, {
      ownerId: ctx.ownerId,
      runId: run.id,
      actor: "AGENT",
      action: "Menyusun rencana kerja",
      entity: "agent_run",
      entityId: run.id,
      detail: { plan, prompt_version: PROMPT_VERSION, provider },
    });
    await q.query(
      `update agent_runs set plan = $1::jsonb, status = 'RUNNING', provider = $2, steps_count = 1,
         tokens_in = $3, tokens_out = $4, state = $5::jsonb
       where id = $6 and owner_id = $7`,
      [JSON.stringify(plan), provider, tokensIn, tokensOut, JSON.stringify(state), run.id, ctx.ownerId],
    );
  });
}

/* ------------------------------------------------------------------ */
/* ACT                                                                 */
/* ------------------------------------------------------------------ */

function getObservation(state: RunState, tool: string): Observation | undefined {
  return [...(state.observations ?? [])].reverse().find((o) => o.tool === tool);
}

function listObservation(state: RunState, tool: string): Observation[] {
  return (state.observations ?? []).filter((o) => o.tool === tool);
}

async function handleAct(ctx: AgentContext, run: RunRow) {
  const iterations = run.state.iterations ?? run.steps_count ?? 0;
  if (iterations >= AGENT_MAX_ITERATIONS) {
    throw new Error("Batas 12 langkah per run tercapai sebelum draf siap. Jalankan ulang rencana.");
  }
  const { mode, providers } = resolveLlm(ctx);
  if (mode === "deterministic") {
    await handleActDeterministic(ctx, run, iterations);
  } else {
    await handleActLlm(ctx, run, iterations, providers);
  }
}

function noOrderSummary(planResult: any): string {
  const skipped = Array.isArray(planResult?.skipped) ? planResult.skipped : [];
  if (skipped.length === 0) return "Semua stok aman. Tidak ada PO yang perlu dibuat.";
  const reasons = skipped.slice(0, 3).map((s: any) => `${s.sku}: ${s.reason}`).join(" ");
  return `Tidak ada PO yang perlu dibuat. ${reasons}`;
}

async function handleActDeterministic(ctx: AgentContext, run: RunRow, iterations: number) {
  const state: RunState = {
    ...run.state,
    observations: [...(run.state.observations ?? [])],
    human_messages: [...(run.state.human_messages ?? [])],
    revision_count: run.state.revision_count ?? 0,
    last_items: run.state.last_items,
    offers_by_sku: run.state.offers_by_sku ?? {},
    deterministic: true,
  };
  const newSteps: StepInput[] = [];
  const newObservations: Observation[] = [];
  const audits: AuditInput[] = [];

  const call = async (name: ToolName, args: unknown): Promise<ToolResult> => {
    newSteps.push({ type: "TOOL_CALL", tool_name: name, args });
    const t0 = performance.now();
    const res = await executeTool(name, args, toolContext(ctx, run.id));
    newSteps.push({
      type: "TOOL_RESULT",
      tool_name: name,
      result: res.ok ? res.result : { error: res.error },
      duration_ms: elapsed(t0),
    });
    newObservations.push({ tool: name, args, result: res.ok ? res.result : { error: res.error } });
    return res;
  };

  let stage = state.stage ?? STAGE.INVENTORY;
  let stageNext = stage;
  let nextStatus: RunStatus | null = null;
  let summary: string | null = run.summary ?? null;
  let finished = false;
  let failure: { summary: string; code: string } | null = null;

  switch (stage) {
    case STAGE.INVENTORY: {
      const res = await call("get_inventory_status", { below_reorder_only: false });
      if (!res.ok) {
        failure = { summary: `Gagal membaca status stok: ${res.error.message}`, code: res.error.code };
        break;
      }
      stageNext = STAGE.SALES;
      break;
    }
    case STAGE.SALES: {
      const res = await call("get_sales_history", { days: 28 });
      if (!res.ok) {
        failure = { summary: `Gagal membaca riwayat penjualan: ${res.error.message}`, code: res.error.code };
        break;
      }
      stageNext = STAGE.RESTOCK;
      break;
    }
    case STAGE.RESTOCK: {
      const res = await call("compute_restock_plan", { budget_idr: run.budget_idr, horizon_days: 7 });
      if (!res.ok) {
        failure = {
          summary:
            res.error.code === "SUPPLIER_HUB_UNAVAILABLE"
              ? `Gagal menghubungi Supplier Hub: ${res.error.message}`
              : `Gagal menghitung rencana restock: ${res.error.message}`,
          code: res.error.code,
        };
        break;
      }
      stageNext = (res.result.items?.length ?? 0) === 0 ? STAGE.REPORT : STAGE.OFFERS;
      break;
    }
    case STAGE.OFFERS: {
      const planObs = listObservation(state, "compute_restock_plan").slice(-1)[0];
      const items: RestockItem[] = (planObs?.result as any)?.items ?? [];
      const cached: OfferMap = { ...(state.offers_by_sku ?? {}) };
      let hubError: ToolError | null = null;
      for (const item of items) {
        const res = await call("search_supplier_offers", { sku: item.sku, qty: item.qty });
        if (!res.ok) {
          if (res.error.code === "SUPPLIER_HUB_UNAVAILABLE") {
            hubError = res.error;
            break;
          }
          cached[item.sku] = [];
          continue;
        }
        cached[item.sku] = res.result.offers ?? [];
      }
      state.offers_by_sku = cached;
      if (hubError) {
        failure = { summary: `Gagal menghubungi Supplier Hub: ${hubError.message}`, code: hubError.code };
        break;
      }
      stageNext = STAGE.DRAFT;
      break;
    }
    case STAGE.DRAFT: {
      const planObs = listObservation(state, "compute_restock_plan").slice(-1)[0];
      const planResult: any = planObs?.result;
      const items: RestockItem[] = planResult?.items ?? [];
      const selection = selectSuppliersWithinBudget(items, state.offers_by_sku ?? {}, run.budget_idr);
      if (selection.selected.length === 0) {
        const skipped = [...(planResult?.skipped ?? []), ...selection.skipped];
        const reasons = skipped.slice(0, 3).map((s: any) => `${s.sku}: ${s.reason}`).join(" ");
        state.plan_text = reasons
          ? `Tidak ada PO yang perlu dibuat. ${reasons}`
          : "Semua stok aman. Tidak ada PO yang perlu dibuat.";
        stageNext = STAGE.REPORT;
        break;
      }
      const itemsArg = selection.selected.map((s) => ({
        sku: s.sku,
        qty: s.qty,
        supplier_id: s.supplier_id,
        rationale: s.rationale,
      }));
      const rationale = `Rencana restock prioritas: ${selection.selected
        .map((s) => `${s.sku} ${s.qty} pcs (${s.priority})`)
        .join("; ")}.`;
      const res = await call("create_draft_purchase_orders", { items: itemsArg, rationale });
      if (!res.ok) {
        failure = { summary: `Gagal membuat draf PO: ${res.error.message}`, code: res.error.code };
        break;
      }
      state.last_items = selection.selected.map((s) => ({
        sku: s.sku,
        name: s.name,
        qty: s.qty,
        pack_size: s.pack_size,
        moq: s.moq,
        unit_price_idr: s.unit_price_idr,
        supplier_id: s.supplier_id,
        supplier_name: s.supplier_name,
        rationale: s.rationale,
        offers: s.offers,
        subtotal_idr: s.subtotal_idr,
        category: s.category,
        priority: s.priority,
      }));
      newSteps.push({
        type: "APPROVAL_REQUEST",
        result: `Menunggu keputusan pemilik · ${res.result.po_count} PO · ${rupiah(res.result.total_idr)}`,
      });
      audits.push({
        actor: "AGENT",
        action: `Mengajukan ${res.result.po_count} draf PO untuk ditinjau (total ${rupiah(res.result.total_idr)})`,
        entity: "agent_run",
        entityId: run.id,
        detail: { po: res.result.po, budget_idr: run.budget_idr },
      });
      nextStatus = "WAITING_APPROVAL";
      summary = `${res.result.po_count} draf PO siap ditinjau (total ${rupiah(res.result.total_idr)} dari anggaran ${rupiah(run.budget_idr)}).`;
      stageNext = STAGE.DRAFT;
      break;
    }
    case STAGE.REVISION: {
      const reason = (state.human_messages ?? []).slice(-1)[0] ?? "Revisi diminta pemilik.";
      const lastItems = (state.last_items ?? []) as (DraftRevisionItem & Record<string, any>)[];
      const revised = reviseDeterministicItems(lastItems, reason, run.budget_idr);
      if (revised.length === 0) {
        const rep = await call("generate_restock_report", { run_id: run.id, format: "csv" });
        if (!rep.ok) {
          failure = { summary: `Gagal menyiapkan laporan: ${rep.error.message}`, code: rep.error.code };
          break;
        }
        state.plan_text = `Tidak ada pesanan yang tersisa setelah revisi untuk alasan "${reason}".`;
        nextStatus = "COMPLETED";
        summary = state.plan_text;
        finished = true;
        stageNext = STAGE.REPORT;
        audits.push({ actor: "AGENT", action: summary, entity: "agent_run", entityId: run.id, detail: { revision: true, reason } });
        break;
      }
      const itemsArg = revised.map((s) => ({ sku: s.sku, qty: s.qty, supplier_id: s.supplier_id, rationale: s.rationale }));
      const res = await call("create_draft_purchase_orders", {
        items: itemsArg,
        rationale: `Revisi draf sesuai penolakan pemilik: "${reason}".`,
      });
      if (!res.ok) {
        failure = { summary: `Gagal membuat draf revisi: ${res.error.message}`, code: res.error.code };
        break;
      }
      state.last_items = revised;
      newSteps.push({
        type: "APPROVAL_REQUEST",
        result: `Menunggu keputusan pemilik · ${res.result.po_count} PO · ${rupiah(res.result.total_idr)}`,
      });
      audits.push({
        actor: "AGENT",
        action: `Mengajukan draf revisi (${res.result.po_count} PO, total ${rupiah(res.result.total_idr)})`,
        entity: "agent_run",
        entityId: run.id,
        detail: { reason, po: res.result.po },
      });
      nextStatus = "WAITING_APPROVAL";
      summary = `Draf PO revisi siap ditinjau (total ${rupiah(res.result.total_idr)} dari anggaran ${rupiah(run.budget_idr)}).`;
      stageNext = STAGE.REVISION;
      break;
    }
    case STAGE.REPORT: {
      const rep = await call("generate_restock_report", { run_id: run.id, format: "csv" });
      if (!rep.ok) {
        failure = { summary: `Gagal menyiapkan laporan: ${rep.error.message}`, code: rep.error.code };
        break;
      }
      const planObs = listObservation(state, "compute_restock_plan").slice(-1)[0];
      const text = state.plan_text ?? noOrderSummary(planObs?.result);
      nextStatus = "COMPLETED";
      summary = text;
      finished = true;
      stageNext = STAGE.REPORT;
      audits.push({ actor: "AGENT", action: text, entity: "agent_run", entityId: run.id, detail: { report: rep.result } });
      break;
    }
    default:
      failure = { summary: `Tahap agen tidak dikenal: ${stage}`, code: "INVALID_STAGE" };
  }

  const nextIterations = iterations + 1;
  state.iterations = nextIterations;
  state.stage = stageNext;
  state.observations = [...(state.observations ?? []), ...newObservations];

  await ctx.db.tx(async (q) => {
    for (const step of newSteps) await insertStep(q, run.id, step);
    if (failure) {
      await insertStep(q, run.id, { type: "ERROR", result: { code: failure.code, message: failure.summary } });
      await addAudit(q, {
        ownerId: ctx.ownerId,
        runId: run.id,
        actor: "SYSTEM",
        action: "Agen gagal",
        entity: "agent_run",
        entityId: run.id,
        detail: { message: failure.summary, code: failure.code },
      });
      await q.query(
        `update agent_runs set status = 'FAILED', summary = $1, provider = 'deterministic', steps_count = $2,
           state = $3::jsonb, finished_at = now()
         where id = $4 and owner_id = $5`,
        [failure.summary, nextIterations, JSON.stringify(state), run.id, ctx.ownerId],
      );
      return;
    }
    for (const a of audits) await addAudit(q, { ownerId: ctx.ownerId, runId: run.id, ...a });
    await q.query(
      `update agent_runs set status = $1, summary = $2, provider = 'deterministic', steps_count = $3,
         state = $4::jsonb, finished_at = case when $5 then now() else finished_at end
       where id = $6 and owner_id = $7`,
      [nextStatus ?? run.status, summary, nextIterations, JSON.stringify(state), finished, run.id, ctx.ownerId],
    );
  });
}

async function handleActLlm(ctx: AgentContext, run: RunRow, iterations: number, providers: LlmProvider[]) {
  const state: RunState = {
    ...run.state,
    observations: [...(run.state.observations ?? [])],
    human_messages: [...(run.state.human_messages ?? [])],
    revision_count: run.state.revision_count ?? 0,
    deterministic: false,
  };
  const decide = await callDecideWithFallback(providers, state.llm ?? {}, {
    instruction: run.instruction,
    budgetIdr: run.budget_idr,
    plan: run.plan ?? [],
    iteration: iterations + 1,
    maxIterations: AGENT_MAX_ITERATIONS,
    observations: (state.observations ?? []).map((o) => ({ tool: o.tool, args: o.args, result: o.result })),
    humanMessages: state.human_messages ?? [],
  });
  state.llm = decide.state;
  state.plan_text = decide.text || state.plan_text;

  const newSteps: StepInput[] = [];
  const newObservations: Observation[] = [];
  const audits: AuditInput[] = [];
  let nextStatus: RunStatus | null = null;
  let summary: string | null = run.summary ?? null;
  let finished = false;
  let failure: { summary: string; code: string } | null = null;
  let autoFinish = false;

  /** Jalankan tool + catat step/observasi (dipakai untuk lanjutan otomatis setelah compute_restock_plan). */
  const runTool = async (name: ToolName, args: unknown): Promise<ToolResult> => {
    newSteps.push({ type: "TOOL_CALL", tool_name: name, args });
    const t0 = performance.now();
    const res = await executeTool(name, args, toolContext(ctx, run.id));
    newSteps.push({
      type: "TOOL_RESULT",
      tool_name: name,
      result: res.ok ? res.result : { error: res.error },
      duration_ms: elapsed(t0),
    });
    newObservations.push({ tool: name, args, result: res.ok ? res.result : { error: res.error } });
    return res;
  };

  // Satu giliran LLM boleh berisi beberapa panggilan tool baca paralel (maks 24 = jumlah SKU).
  const calls = decide.calls.slice(0, 24);
  let draftAttempted = false;
  if (calls.length === 0 && !autoFinish) {
    newSteps.push({
      type: "ERROR",
      result: {
        code: "EMPTY_TOOL_CALL",
        message: "LLM tidak memilih tool. Pastikan panggilan fungsi diizinkan dan data cukup.",
      },
    });
  }

  for (const call of calls) {
    if (autoFinish) break;
    const name = call.name;
    if (!(TOOL_NAMES as readonly string[]).includes(name)) {
      const message = `Tool tidak dikenal: ${name}`;
      newSteps.push({ type: "ERROR", tool_name: name, args: call.args, result: { code: "UNKNOWN_TOOL", message } });
      newObservations.push({ tool: name, args: call.args, result: { error: { code: "UNKNOWN_TOOL", message } } });
      continue;
    }
    const parsed = TOOL_ARG_SCHEMAS[name as ToolName].safeParse(call.args ?? {});
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const message = `Argumen ${name} tidak valid${issue?.path?.length ? " pada " + issue.path.join(".") : ""}: ${issue?.message ?? "format salah"}`;
      newSteps.push({
        type: "ERROR",
        tool_name: name,
        args: call.args,
        result: { code: "VALIDATION_ERROR", message },
      });
      newObservations.push({ tool: name, args: call.args, result: { error: { code: "VALIDATION_ERROR", message } } });
      continue;
    }
    const args = parsed.data;
    if (name === "create_draft_purchase_orders") draftAttempted = true;
    newSteps.push({ type: "TOOL_CALL", tool_name: name, args });
    const t0 = performance.now();
    const res = await executeTool(name, args, toolContext(ctx, run.id));
    newSteps.push({
      type: "TOOL_RESULT",
      tool_name: name,
      result: res.ok ? res.result : { error: res.error },
      duration_ms: elapsed(t0),
    });
    newObservations.push({ tool: name, args, result: res.ok ? res.result : { error: res.error } });
    if (!res.ok) {
      if (res.error.code === "SUPPLIER_HUB_UNAVAILABLE") {
        failure = { summary: `Gagal menghubungi Supplier Hub: ${res.error.message}`, code: res.error.code };
        break;
      }
      continue;
    }
    if (name === "compute_restock_plan" && Array.isArray(res.result?.items) && res.result.items.length === 0) {
      // Semua stok aman / tidak ada kandidat: selesaikan tanpa menunggu LLM memanggil tool lagi
      // (LLM tidak tahu run_id dan cenderung mengulang generate_restock_report sampai batas langkah).
      const text = noOrderSummary(res.result);
      nextStatus = "COMPLETED";
      summary = text;
      finished = true;
      autoFinish = true;
      audits.push({ actor: "AGENT", action: text, entity: "agent_run", entityId: run.id, detail: { counts: res.result.counts } });
      break;
    }
    if (name === "create_draft_purchase_orders") {
      newSteps.push({
        type: "APPROVAL_REQUEST",
        result: `Menunggu keputusan pemilik · ${res.result.po_count} PO · ${rupiah(res.result.total_idr)}`,
      });
      audits.push({
        actor: "AGENT",
        action: `Mengajukan ${res.result.po_count} draf PO untuk ditinjau (total ${rupiah(res.result.total_idr)})`,
        entity: "agent_run",
        entityId: run.id,
        detail: { po: res.result.po, budget_idr: run.budget_idr },
      });
      nextStatus = "WAITING_APPROVAL";
      summary = `${res.result.po_count} draf PO siap ditinjau (total ${rupiah(res.result.total_idr)} dari anggaran ${rupiah(run.budget_idr)}).`;
      break;
    }
    if (name === "generate_restock_report") {
      const active = await ctx.db.query(
        "select id from purchase_orders where run_id = $1 and status in ('DRAFT','APPROVED','SENT') limit 1",
        [run.id],
      );
      if (active.rows.length === 0) {
        // audit AAI014-2: COMPLETED hanya boleh bila server sudah menghitung 0 kandidat
        // (compute_restock_plan ada di observasi dan items kosong). Ringkasan selalu dari
        // data deterministik, bukan teks bebas LLM (`state.plan_text`).
        const planObs = getObservation(state, "compute_restock_plan");
        const planResult: any = planObs?.result;
        const zeroCandidates = Array.isArray(planResult?.items) && planResult.items.length === 0;
        if (zeroCandidates) {
          const text = noOrderSummary(planResult);
          nextStatus = "COMPLETED";
          summary = text;
          finished = true;
          audits.push({ actor: "AGENT", action: text, entity: "agent_run", entityId: run.id, detail: { report: res.result } });
        }
        break;
      }
    }
  }

  // Lanjutan otomatis: setelah compute_restock_plan menghasilkan kandidat, server mengambil penawaran
  // pemasok (paralel) lalu membuat draf PO memakai selectSuppliersWithinBudget — fungsi yang sama
  // dengan yang dipakai LLM — sehingga keputusan harga/pemasok/qty identik tanpa 2 panggilan LLM.
  const planResult: any = newObservations.find((o) => o.tool === "compute_restock_plan")?.result;
  if (
    !failure &&
    !autoFinish &&
    !finished &&
    !draftAttempted &&
    nextStatus === null &&
    (state.human_messages ?? []).length === 0 &&
    Array.isArray(planResult?.items) &&
    planResult.items.length > 0
  ) {
    const items: RestockItem[] = planResult.items;
    const searchedSkus = new Set(
      [...(state.observations ?? []), ...newObservations]
        .filter((o) => o.tool === "search_supplier_offers")
        .map((o) => (o.args as any)?.sku),
    );
    const missing = items.filter((it) => !searchedSkus.has(it.sku));
    if (missing.length > 0) {
      const t0 = performance.now();
      const results = await Promise.all(
        missing.map((it) =>
          executeTool("search_supplier_offers", { sku: it.sku, qty: it.qty }, toolContext(ctx, run.id)),
        ),
      );
      const ms = elapsed(t0);
      missing.forEach((it, i) => {
        const res = results[i];
        newSteps.push({ type: "TOOL_CALL", tool_name: "search_supplier_offers", args: { sku: it.sku, qty: it.qty } });
        newSteps.push({
          type: "TOOL_RESULT",
          tool_name: "search_supplier_offers",
          result: res.ok ? res.result : { error: res.error },
          duration_ms: Math.round(ms / missing.length),
        });
        newObservations.push({ tool: "search_supplier_offers", args: { sku: it.sku, qty: it.qty }, result: res.ok ? res.result : { error: res.error } });
      });
    }
    const offersMap: OfferMap = {};
    for (const o of [...(state.observations ?? []), ...newObservations]) {
      if (o.tool !== "search_supplier_offers") continue;
      const r: any = o.result;
      if (r?.sku) offersMap[r.sku] = r.offers ?? [];
    }
    const selection = selectSuppliersWithinBudget(items, offersMap, run.budget_idr);
    if (selection.selected.length > 0) {
      const rationale = `Rencana restock prioritas: ${selection.selected
        .map((s) => `${s.sku} ${s.qty} pcs (${s.priority})`)
        .join("; ")}.`;
      const draft = await runTool("create_draft_purchase_orders", {
        items: selection.selected.map((s) => ({
          sku: s.sku,
          qty: s.qty,
          supplier_id: s.supplier_id,
          rationale: s.rationale,
        })),
        rationale,
      });
      if (!draft.ok) {
        failure = { summary: `Gagal membuat draf PO: ${draft.error.message}`, code: draft.error.code };
      } else {
        const d = draft.result as any;
        newSteps.push({
          type: "APPROVAL_REQUEST",
          result: `Menunggu keputusan pemilik · ${d.po_count} PO · ${rupiah(d.total_idr)}`,
        });
        audits.push({
          actor: "AGENT",
          action: `Mengajukan ${d.po_count} draf PO untuk ditinjau (total ${rupiah(d.total_idr)})`,
          entity: "agent_run",
          entityId: run.id,
          detail: { po: d.po, budget_idr: run.budget_idr },
        });
        nextStatus = "WAITING_APPROVAL";
        summary = `${d.po_count} draf PO siap ditinjau (total ${rupiah(d.total_idr)} dari anggaran ${rupiah(run.budget_idr)}).`;
      }
    }
  }

  const nextIterations = iterations + 1;
  state.iterations = nextIterations;
  state.observations = [...(state.observations ?? []), ...newObservations];

  await ctx.db.tx(async (q) => {
    for (const step of newSteps) await insertStep(q, run.id, step);
    if (failure) {
      await insertStep(q, run.id, { type: "ERROR", result: { code: failure.code, message: failure.summary } });
      await addAudit(q, {
        ownerId: ctx.ownerId,
        runId: run.id,
        actor: "SYSTEM",
        action: "Agen gagal",
        entity: "agent_run",
        entityId: run.id,
        detail: { message: failure.summary, code: failure.code },
      });
      await q.query(
        `update agent_runs set status = 'FAILED', summary = $1, provider = $2, steps_count = $3,
           tokens_in = tokens_in + $4, tokens_out = tokens_out + $5, state = $6::jsonb, finished_at = now()
         where id = $7 and owner_id = $8`,
        [
          failure.summary,
          decide.provider,
          nextIterations,
          decide.tokensIn,
          decide.tokensOut,
          JSON.stringify(state),
          run.id,
          ctx.ownerId,
        ],
      );
      return;
    }
    for (const a of audits) await addAudit(q, { ownerId: ctx.ownerId, runId: run.id, ...a });
    await q.query(
      `update agent_runs set status = $1, summary = $2, provider = $3, steps_count = $4,
         tokens_in = tokens_in + $5, tokens_out = tokens_out + $6, state = $7::jsonb,
         finished_at = case when $8 then now() else finished_at end
       where id = $9 and owner_id = $10`,
      [
        nextStatus ?? run.status,
        summary,
        decide.provider,
        nextIterations,
        decide.tokensIn,
        decide.tokensOut,
        JSON.stringify(state),
        finished,
        run.id,
        ctx.ownerId,
      ],
    );
  });
}

/* ------------------------------------------------------------------ */
/* APPROVAL                                                            */
/* ------------------------------------------------------------------ */

export type ApprovalBody = {
  decision?: unknown;
  edits?: unknown;
  reason?: unknown;
};

type FinalLine = {
  product_id: string | null;
  sku: string;
  name: string;
  qty: number;
  supplier_id: string;
  supplier_name: string;
  unit_price_idr: number;
  subtotal_idr: number;
  rationale: string;
};

async function loadRunPos(q: Queryable, ownerId: string, runId: string, statuses: string[]): Promise<PoRow[]> {
  const placeholders = statuses.map((_, i) => `$${i + 3}`).join(",");
  const res = await q.query(
    `select * from purchase_orders where run_id = $1 and owner_id = $2 and status in (${placeholders})
     order by created_at, supplier_id`,
    [runId, ownerId, ...statuses],
  );
  return res.rows as PoRow[];
}

async function validateEdits(
  ctx: AgentContext,
  run: RunRow,
  draftPos: PoRow[],
  rawEdits: unknown,
): Promise<FinalLine[]> {
  if (!Array.isArray(rawEdits) || rawEdits.length === 0) {
    throw new HttpError(400, "VALIDATION_ERROR", "edits wajib berisi daftar item saat decision=EDIT.");
  }
  const current = new Map<string, { name: string; rationale: string; supplier_id: string }>();
  for (const po of draftPos) {
    const loaded = await loadPoWithItems(ctx.db, ctx.ownerId, po.id);
    for (const item of loaded?.items ?? []) {
      current.set(item.sku, { name: item.name, rationale: item.rationale, supplier_id: loaded!.po.supplier_id });
    }
  }
  if (rawEdits.length !== current.size) {
    throw new HttpError(400, "VALIDATION_ERROR", "Daftar item hasil edit tidak cocok dengan draf PO.");
  }
  const edits: { sku: string; qty: number; supplier_id: string }[] = [];
  const seen = new Set<string>();
  for (const raw of rawEdits as any[]) {
    if (!raw || typeof raw !== "object") throw new HttpError(400, "VALIDATION_ERROR", "Format edit tidak valid.");
    const sku = typeof raw.sku === "string" ? raw.sku.trim() : "";
    const supplierId = typeof raw.supplier_id === "string" ? raw.supplier_id.trim() : "";
    if (!sku || !current.has(sku)) {
      throw new HttpError(400, "VALIDATION_ERROR", `SKU ${sku || "(kosong)"} tidak ada di draf PO.`);
    }
    if (seen.has(sku)) throw new HttpError(400, "VALIDATION_ERROR", `SKU ${sku} duplikat pada edit.`);
    seen.add(sku);
    const name = current.get(sku)!.name;
    if (typeof raw.qty !== "number" || !Number.isSafeInteger(raw.qty) || raw.qty <= 0) {
      throw new HttpError(400, "VALIDATION_ERROR", `Jumlah ${name} harus bilangan bulat positif.`);
    }
    edits.push({ sku, qty: raw.qty, supplier_id: supplierId });
  }
  if (seen.size !== current.size) {
    throw new HttpError(400, "VALIDATION_ERROR", "Daftar item hasil edit tidak lengkap.");
  }

  let offersMap: OfferMap;
  try {
    const all = await ctx.suppliers.getAllOffers();
    offersMap = {};
    for (const o of all) {
      (offersMap[o.sku] ??= []).push({
        sku: o.sku,
        supplier_id: o.supplier_id,
        supplier_name: o.supplier_name,
        unit_price_idr: Number(o.unit_price_idr),
        moq: Number(o.moq),
        lead_time_days: Number(o.lead_time_days),
        stock_available: Number(o.stock_available),
      });
    }
  } catch (error) {
    if (error instanceof SupplierHubError) {
      throw new HttpError(503, error.code, error.message);
    }
    throw error;
  }

  const lines: FinalLine[] = [];
  for (const edit of edits) {
    const meta = current.get(edit.sku)!;
    const offers = offersMap[edit.sku] ?? [];
    const offer = offers.find((o) => o.supplier_id === edit.supplier_id);
    if (!offer) {
      throw new HttpError(400, "SUPPLIER_NOT_AVAILABLE", `Pemasok ${edit.supplier_id} tidak tersedia untuk ${meta.name}.`);
    }
    if (edit.qty < offer.moq) {
      throw new HttpError(
        400,
        "BELOW_MOQ",
        `Jumlah ${meta.name} (${edit.qty}) di bawah MOQ ${offer.supplier_name} (${offer.moq}).`,
      );
    }
    if (edit.qty > offer.stock_available) {
      throw new HttpError(
        400,
        "INSUFFICIENT_STOCK",
        `Stok ${meta.name} di ${offer.supplier_name} tidak mencukupi (diminta ${edit.qty}, tersedia ${offer.stock_available}).`,
      );
    }
    const price = offer.unit_price_idr; // harga diambil ulang dari katalog
    const productRow = await ctx.db.query("select id from products where owner_id = $1 and sku = $2", [
      ctx.ownerId,
      edit.sku,
    ]);
    lines.push({
      product_id: productRow.rows[0]?.id ?? null,
      sku: edit.sku,
      name: meta.name,
      qty: edit.qty,
      supplier_id: offer.supplier_id,
      supplier_name: offer.supplier_name,
      unit_price_idr: price,
      subtotal_idr: edit.qty * price,
      rationale: meta.rationale,
    });
  }
  const total = lines.reduce((sum, l) => sum + l.subtotal_idr, 0);
  if (total > run.budget_idr) {
    throw new HttpError(
      400,
      "BUDGET_EXCEEDED",
      `Total ${rupiah(total)} melebihi anggaran ${rupiah(run.budget_idr)}.`,
    );
  }
  return lines;
}

export async function decideApproval(ctx: AgentContext, runId: string, body: ApprovalBody): Promise<RunDto> {
  const locked = await acquireLock(ctx.db, ctx.ownerId, runId);
  if (!locked) {
    const current = await loadRun(ctx.db, ctx.ownerId, runId);
    if (!current) throw new HttpError(404, "RUN_NOT_FOUND", "Rencana tidak ditemukan.");
    throw new HttpError(409, "RUN_BUSY", "Rencana sedang diproses. Coba lagi.");
  }
  try {
    const run = locked;
    if (run.status !== "WAITING_APPROVAL") {
      throw new HttpError(409, "INVALID_STATE", `Run berstatus ${run.status}; tidak sedang menunggu persetujuan.`);
    }
    const decision = typeof body?.decision === "string" ? body.decision.toUpperCase() : "";
    if (!["APPROVE", "EDIT", "REJECT"].includes(decision)) {
      throw new HttpError(400, "VALIDATION_ERROR", "decision harus APPROVE, EDIT, atau REJECT.");
    }

    if (decision === "REJECT") {
      const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
      if (!reason) throw new HttpError(400, "VALIDATION_ERROR", "Alasan penolakan wajib diisi.");
      await ctx.db.tx(async (q) => {
        const claim = await q.query(
          `update agent_runs set status = 'RUNNING', summary = null
           where id = $1 and owner_id = $2 and status = 'WAITING_APPROVAL' returning id`,
          [run.id, ctx.ownerId],
        );
        if (claim.affectedRows === 0) throw new HttpError(409, "INVALID_STATE", "Status run berubah; muat ulang.");
        await q.query(
          "update purchase_orders set status = 'REJECTED' where run_id = $1 and owner_id = $2 and status = 'DRAFT'",
          [run.id, ctx.ownerId],
        );
        const state: RunState = {
          ...run.state,
          human_messages: [...(run.state.human_messages ?? []), reason],
          revision_count: (run.state.revision_count ?? 0) + 1,
          stage: run.state.deterministic ? STAGE.REVISION : run.state.stage,
        };
        await q.query("update agent_runs set state = $1::jsonb where id = $2 and owner_id = $3", [
          JSON.stringify(state),
          run.id,
          ctx.ownerId,
        ]);
        await insertStep(q, run.id, { type: "APPROVAL_DECISION", result: `Tolak: ${reason}` });
        await addAudit(q, {
          ownerId: ctx.ownerId,
          runId: run.id,
          actor: "HUMAN",
          action: `Tolak: ${reason}`,
          entity: "agent_run",
          entityId: run.id,
          detail: { decision: "REJECT", reason },
        });
      });
      return getRunDto(ctx, run.id);
    }

    const draftPos = await loadRunPos(ctx.db, ctx.ownerId, run.id, ["DRAFT"]);
    if (draftPos.length === 0) throw new HttpError(409, "NO_DRAFT", "Tidak ada draf PO yang menunggu keputusan.");

    let finalLines: FinalLine[];
    if (decision === "APPROVE") {
      finalLines = [];
      for (const po of draftPos) {
        const loaded = await loadPoWithItems(ctx.db, ctx.ownerId, po.id);
        if (!loaded) continue;
        for (const item of loaded.items) {
          finalLines.push({
            product_id: item.product_id,
            sku: item.sku,
            name: item.name,
            qty: item.qty,
            supplier_id: po.supplier_id,
            supplier_name: po.supplier_name,
            unit_price_idr: item.unit_price_idr,
            subtotal_idr: item.subtotal_idr,
            rationale: item.rationale,
          });
        }
      }
    } else {
      finalLines = await validateEdits(ctx, run, draftPos, body?.edits);
    }
    const total = finalLines.reduce((sum, l) => sum + l.subtotal_idr, 0);
    if (total > run.budget_idr) {
      throw new HttpError(400, "BUDGET_EXCEEDED", `Total ${rupiah(total)} melebihi anggaran ${rupiah(run.budget_idr)}.`);
    }

    await ctx.db.tx(async (q) => {
      const claim = await q.query(
        `update agent_runs set status = 'APPROVED' where id = $1 and owner_id = $2 and status = 'WAITING_APPROVAL' returning id`,
        [run.id, ctx.ownerId],
      );
      if (claim.affectedRows === 0) throw new HttpError(409, "INVALID_STATE", "Status run berubah; muat ulang.");
      if (decision === "APPROVE") {
        await q.query(
          "update purchase_orders set status = 'APPROVED', approved_at = now() where run_id = $1 and owner_id = $2 and status = 'DRAFT'",
          [run.id, ctx.ownerId],
        );
        await insertStep(q, run.id, {
          type: "APPROVAL_DECISION",
          result: `Setujui semua (${draftPos.length} PO, ${rupiah(total)})`,
        });
        await addAudit(q, {
          ownerId: ctx.ownerId,
          runId: run.id,
          actor: "HUMAN",
          action: `Menyetujui semua PO (${draftPos.length} PO, total ${rupiah(total)})`,
          entity: "agent_run",
          entityId: run.id,
          detail: { decision: "APPROVE", po_ids: draftPos.map((p) => p.id), total_idr: total },
        });
        return;
      }
      // EDIT: bangun ulang PO dari baris final, lalu tandai APPROVED
      await q.query(
        "delete from purchase_order_items where po_id in (select id from purchase_orders where run_id = $1 and owner_id = $2 and status = 'DRAFT')",
        [run.id, ctx.ownerId],
      );
      await q.query("delete from purchase_orders where run_id = $1 and owner_id = $2 and status = 'DRAFT'", [
        run.id,
        ctx.ownerId,
      ]);
      const groups = new Map<string, { supplier_id: string; supplier_name: string; total_idr: number; lines: FinalLine[] }>();
      for (const line of finalLines) {
        let group = groups.get(line.supplier_id);
        if (!group) {
          group = { supplier_id: line.supplier_id, supplier_name: line.supplier_name, total_idr: 0, lines: [] };
          groups.set(line.supplier_id, group);
        }
        group.lines.push(line);
        group.total_idr += line.subtotal_idr;
      }
      for (const group of groups.values()) {
        const poId = crypto.randomUUID();
        const token = crypto.randomBytes(24).toString("hex");
        await q.query(
          `insert into purchase_orders (id, run_id, owner_id, supplier_id, supplier_name, status, total_idr, approval_token, approved_at)
           values ($1,$2,$3,$4,$5,'APPROVED',$6,$7,now())`,
          [poId, run.id, ctx.ownerId, group.supplier_id, group.supplier_name, group.total_idr, token],
        );
        for (const line of group.lines) {
          await q.query(
            `insert into purchase_order_items (po_id, product_id, sku, name, qty, unit_price_idr, subtotal_idr, rationale)
             values ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [poId, line.product_id, line.sku, line.name, line.qty, line.unit_price_idr, line.subtotal_idr, line.rationale],
          );
        }
      }
      await insertStep(q, run.id, {
        type: "APPROVAL_DECISION",
        result: `Setujui perubahan (${finalLines.length} item, ${rupiah(total)})`,
      });
      await addAudit(q, {
        ownerId: ctx.ownerId,
        runId: run.id,
        actor: "HUMAN",
        action: `Menyetujui perubahan draf PO (${finalLines.length} item, total ${rupiah(total)})`,
        entity: "agent_run",
        entityId: run.id,
        detail: {
          decision: "EDIT",
          edits: finalLines.map((l) => ({
            sku: l.sku,
            qty: l.qty,
            supplier_id: l.supplier_id,
            unit_price_idr: l.unit_price_idr,
          })),
          total_idr: total,
        },
      });
    });

    await executeApprovedRun(ctx, run.id);
    return getRunDto(ctx, run.id);
  } finally {
    await releaseLock(ctx.db, runId).catch(() => undefined);
  }
}

async function toolWithSteps(ctx: AgentContext, runId: string, name: ToolName, args: unknown): Promise<ToolResult> {
  const t0 = performance.now();
  const res = await executeTool(name, args, toolContext(ctx, runId));
  const duration = elapsed(t0);
  await ctx.db.tx(async (q) => {
    await insertStep(q, runId, { type: "TOOL_CALL", tool_name: name, args });
    await insertStep(q, runId, {
      type: "TOOL_RESULT",
      tool_name: name,
      result: res.ok ? res.result : { error: res.error },
      duration_ms: duration,
    });
  });
  return res;
}

async function failExecution(ctx: AgentContext, run: RunRow, error: ToolError, po: PoRow, summary: string) {
  await ctx.db.tx(async (q) => {
    await insertStep(q, run.id, { type: "ERROR", result: { code: error.code, message: summary } });
    await addAudit(q, {
      ownerId: ctx.ownerId,
      runId: run.id,
      actor: "SYSTEM",
      action: summary,
      entity: "purchase_order",
      entityId: po.id,
      detail: { error },
    });
    await q.query(
      "update agent_runs set status = 'FAILED', summary = $1, finished_at = now() where id = $2 and owner_id = $3",
      [summary, run.id, ctx.ownerId],
    );
  });
}

/** Eksekusi setelah persetujuan: dispatch semua PO → update pipeline → laporan → COMPLETED. */
export async function executeApprovedRun(ctx: AgentContext, runId: string): Promise<void> {
  const claim = await ctx.db.query(
    `update agent_runs set status = 'EXECUTING' where id = $1 and owner_id = $2 and status = 'APPROVED' returning *`,
    [runId, ctx.ownerId],
  );
  if (claim.rows.length === 0) {
    const current = await loadRun(ctx.db, ctx.ownerId, runId);
    if (current && ["EXECUTING", "COMPLETED"].includes(current.status)) return;
    throw new HttpError(409, "INVALID_STATE", "Run tidak dalam status APPROVED.");
  }
  const run = normalizeRun(claim.rows[0]);
  const posRes = await ctx.db.query(
    `select * from purchase_orders where run_id = $1 and owner_id = $2 and status in ('APPROVED','SENT','FAILED')
     order by created_at, supplier_id`,
    [run.id, ctx.ownerId],
  );
  const pos = posRes.rows as PoRow[];
  let totalSent = 0;
  const confirmations: { po_id: string; confirmation_no: string }[] = [];

  for (const po of pos) {
    const dispatch = await toolWithSteps(ctx, run.id, "dispatch_purchase_order", {
      po_id: po.id,
      approval_token: po.approval_token,
    });
    if (!dispatch.ok) {
      await failExecution(ctx, run, dispatch.error, po, `Pengiriman PO ke ${po.supplier_name} gagal: ${dispatch.error.message}`);
      return;
    }
    totalSent += Number(po.total_idr);
    confirmations.push({ po_id: po.id, confirmation_no: dispatch.result.confirmation_no });

    const pipeline = await toolWithSteps(ctx, run.id, "update_inventory_pipeline", { po_id: po.id });
    if (!pipeline.ok) {
      await failExecution(
        ctx,
        run,
        pipeline.error,
        po,
        `PO ${po.id.slice(0, 8)} terkirim tetapi pembaruan pipeline stok gagal: ${pipeline.error.message}`,
      );
      return;
    }
  }

  await toolWithSteps(ctx, run.id, "generate_restock_report", { run_id: run.id, format: "csv" });

  const summary =
    pos.length > 0
      ? `${pos.length} PO terkirim ke pemasok (total ${rupiah(totalSent)}). Stok masuk (on_order) diperbarui; laporan CSV/PDF tersedia.`
      : "Tidak ada PO untuk dikirim.";
  await ctx.db.tx(async (q) => {
    await addAudit(q, {
      ownerId: ctx.ownerId,
      runId: run.id,
      actor: "SYSTEM",
      action: summary,
      entity: "agent_run",
      entityId: run.id,
      detail: { po: confirmations, total_idr: totalSent },
    });
    await q.query(
      "update agent_runs set status = 'COMPLETED', summary = $1, finished_at = now() where id = $2 and owner_id = $3",
      [summary, run.id, ctx.ownerId],
    );
  });
}
