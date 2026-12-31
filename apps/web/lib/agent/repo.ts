import type { Queryable, Row } from "../db";
import { fromJson, toJson } from "../db";
import type { Offer, OfferMap, ProductInput, SaleInput } from "../analytics";
import type { SupplierClient } from "./suppliers";
import type { RunState } from "./state";

export type RunStatus =
  | "PLANNING"
  | "RUNNING"
  | "WAITING_APPROVAL"
  | "APPROVED"
  | "REJECTED"
  | "EXECUTING"
  | "COMPLETED"
  | "FAILED";

export type RunRow = {
  id: string;
  owner_id: string;
  instruction: string;
  budget_idr: number;
  status: RunStatus;
  plan: string[] | null;
  summary: string | null;
  provider: string | null;
  steps_count: number;
  tokens_in: number;
  tokens_out: number;
  state: RunState;
  lock_until: string | Date | null;
  created_at: string | Date;
  finished_at: string | Date | null;
};

export type StepRow = {
  idx: number;
  type: string;
  tool_name: string | null;
  args: unknown;
  result: unknown;
  duration_ms: number | null;
  created_at: string | Date;
};

export type PoRow = {
  id: string;
  run_id: string;
  owner_id: string;
  supplier_id: string;
  supplier_name: string;
  status: string;
  total_idr: number;
  approval_token: string;
  external_confirmation: string | null;
  email_message_id: string | null;
  created_at: string | Date;
  approved_at: string | Date | null;
  sent_at: string | Date | null;
};

export type PoItemRow = {
  id: string;
  po_id: string;
  product_id: string | null;
  sku: string;
  name: string;
  qty: number;
  unit_price_idr: number;
  subtotal_idr: number;
  rationale: string;
};

export type AuditRow = {
  id?: number;
  actor: string;
  action: string;
  entity?: string | null;
  entity_id?: string | null;
  detail?: unknown;
  created_at?: string | Date;
};

export function normalizeRun(row: Row): RunRow {
  return {
    ...row,
    plan: fromJson<string[] | null>(row.plan, null as any),
    state: fromJson<RunState>(row.state, {}),
  } as RunRow;
}

export async function loadRun(q: Queryable, ownerId: string, runId: string): Promise<RunRow | null> {
  const result = await q.query("select * from agent_runs where id = $1 and owner_id = $2", [runId, ownerId]);
  return result.rows[0] ? normalizeRun(result.rows[0]) : null;
}

export async function loadProducts(
  q: Queryable,
  ownerId: string,
): Promise<(ProductInput & { id: string })[]> {
  const result = await q.query(
    `select id, sku, name, category, pack_size, on_hand, on_order, unit_cost_idr, lead_time_days, active, daily_sales_estimate
     from products where owner_id = $1 order by sku`,
    [ownerId],
  );
  return result.rows.map((r) => ({
    id: r.id,
    sku: r.sku,
    name: r.name,
    category: r.category,
    pack_size: Number(r.pack_size),
    on_hand: Number(r.on_hand),
    on_order: Number(r.on_order),
    unit_cost_idr: Number(r.unit_cost_idr),
    lead_time_days: Number(r.lead_time_days),
    active: Boolean(r.active),
    daily_sales_estimate:
      r.daily_sales_estimate === null || r.daily_sales_estimate === undefined
        ? null
        : Number(r.daily_sales_estimate),
  }));
}

export async function loadSales(q: Queryable, ownerId: string): Promise<SaleInput[]> {
  const result = await q.query(
    `select p.sku as sku, to_char(s.sold_at, 'YYYY-MM-DD') as sold_at, s.qty, s.unit_price_idr
     from sales s join products p on p.id = s.product_id
     where s.owner_id = $1 order by s.sold_at`,
    [ownerId],
  );
  return result.rows.map((r) => ({
    sku: r.sku,
    sold_at: r.sold_at,
    qty: Number(r.qty),
    unit_price_idr: Number(r.unit_price_idr),
  }));
}

export async function getAsOf(q: Queryable, ownerId: string): Promise<string> {
  const result = await q.query(
    "select to_char(max(sold_at), 'YYYY-MM-DD') as as_of from sales where owner_id = $1",
    [ownerId],
  );
  const asOf = result.rows[0]?.as_of;
  if (asOf) return String(asOf);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
}

/**
 * Agregat penjualan harian per SKU untuk jendela `days` hari terakhir (sampai asOf).
 * Dipakai dasbor agar tidak menarik seluruh baris penjualan (ribuan) ke Node.
 * Mengembalikan `{ asOf, sales }` dengan bentuk SaleInput yang sama.
 */
export async function loadSalesWindow(
  q: Queryable,
  ownerId: string,
  days: number,
): Promise<{ asOf: string; sales: SaleInput[] }> {
  const asOf = await getAsOf(q, ownerId);
  const start = new Date(`${asOf}T00:00:00.000Z`);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  const from = start.toISOString().slice(0, 10);
  const result = await q.query(
    `select p.sku as sku, to_char(s.sold_at, 'YYYY-MM-DD') as sold_at, sum(s.qty)::int as qty
     from sales s join products p on p.id = s.product_id
     where s.owner_id = $1 and s.sold_at >= $2 and s.sold_at <= $3
     group by p.sku, s.sold_at
     order by p.sku, s.sold_at`,
    [ownerId, from, asOf],
  );
  return {
    asOf,
    sales: result.rows.map((r) => ({
      sku: r.sku,
      sold_at: r.sold_at,
      qty: Number(r.qty),
    })),
  };
}

export function todayJakarta(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
}

export async function nextStepIndex(q: Queryable, runId: string): Promise<number> {
  const result = await q.query(
    "select coalesce(max(idx), 0) + 1 as next_idx from agent_steps where run_id = $1",
    [runId],
  );
  return Number(result.rows[0].next_idx);
}

export async function insertStep(
  q: Queryable,
  runId: string,
  step: { type: string; tool_name?: string | null; args?: unknown; result?: unknown; duration_ms?: number | null },
): Promise<number> {
  const idx = await nextStepIndex(q, runId);
  await q.query(
    `insert into agent_steps (run_id, idx, type, tool_name, args, result, duration_ms)
     values ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)`,
    [
      runId,
      idx,
      step.type,
      step.tool_name ?? null,
      toJson(step.args) ?? null,
      toJson(step.result) ?? null,
      step.duration_ms ?? null,
    ],
  );
  return idx;
}

export async function addAudit(
  q: Queryable,
  entry: {
    ownerId: string;
    runId?: string | null;
    actor: "AGENT" | "HUMAN" | "SYSTEM";
    action: string;
    entity?: string | null;
    entityId?: string | null;
    detail?: unknown;
  },
): Promise<void> {
  await q.query(
    `insert into audit_logs (owner_id, run_id, actor, action, entity, entity_id, detail)
     values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      entry.ownerId,
      entry.runId ?? null,
      entry.actor,
      entry.action,
      entry.entity ?? null,
      entry.entityId ?? null,
      toJson(entry.detail) ?? null,
    ],
  );
}

export async function offersMapFromClient(suppliers: SupplierClient): Promise<OfferMap> {
  const all = await suppliers.getAllOffers();
  const map: OfferMap = {};
  for (const o of all) {
    (map[o.sku] ??= []).push({
      sku: o.sku,
      supplier_id: o.supplier_id,
      supplier_name: o.supplier_name,
      unit_price_idr: Number(o.unit_price_idr),
      moq: Number(o.moq),
      lead_time_days: Number(o.lead_time_days),
      stock_available: Number(o.stock_available),
    });
  }
  return map;
}

export async function loadPoWithItems(
  q: Queryable,
  ownerId: string,
  poId: string,
): Promise<{ po: PoRow; items: PoItemRow[] } | null> {
  const poRes = await q.query("select * from purchase_orders where id = $1 and owner_id = $2", [poId, ownerId]);
  const po = poRes.rows[0] as PoRow | undefined;
  if (!po) return null;
  const itemsRes = await q.query("select * from purchase_order_items where po_id = $1 order by sku", [poId]);
  const items = itemsRes.rows.map((r) => ({
    ...r,
    qty: Number(r.qty),
    unit_price_idr: Number(r.unit_price_idr),
    subtotal_idr: Number(r.subtotal_idr),
  })) as PoItemRow[];
  return { po, items };
}

export type { Offer };
