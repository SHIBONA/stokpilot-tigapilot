import type { Db } from "../db";
import type { RunRow } from "./repo";
import type { SupplierClient } from "./suppliers";
import { sortOffers, type Offer } from "../analytics";

export type OfferDto = {
  supplier_id: string;
  supplier_name: string;
  unit_price_idr: number;
  moq?: number;
  lead_time_days?: number;
  stock_available?: number;
};

export type RunOrderItemDto = {
  sku: string;
  name: string;
  qty: number;
  unit_price_idr: number;
  subtotal_idr: number;
  rationale: string;
  offers?: OfferDto[];
};

export type RunOrderDto = {
  id: string;
  supplier_id: string;
  supplier_name: string;
  status: string;
  total_idr: number;
  external_confirmation: string | null;
  email_message_id: string | null;
  items: RunOrderItemDto[];
};

export type RunStepDto = {
  idx: number;
  type: string;
  tool_name: string | null;
  args: unknown;
  result: unknown;
  duration_ms: number | null;
  created_at: string;
};

export type RunDto = {
  id: string;
  instruction: string;
  budget_idr: number;
  status: string;
  plan: string[] | null;
  summary: string | null;
  provider: string | null;
  steps_count: number;
  tokens_in: number;
  tokens_out: number;
  created_at: string;
  finished_at: string | null;
  steps: RunStepDto[];
  orders: RunOrderDto[];
  audit_logs: { created_at: string; actor: string; action: string }[];
};

export type RunSummaryDto = Pick<
  RunDto,
  | "id"
  | "instruction"
  | "budget_idr"
  | "status"
  | "summary"
  | "provider"
  | "steps_count"
  | "tokens_in"
  | "tokens_out"
  | "created_at"
  | "finished_at"
>;

export type RunDtoOptions = {
  /** Sertakan daftar step (default true). Dashboard/riwayat tidak membutuhkannya. */
  includeSteps?: boolean;
  /** Sertakan katalog penawaran untuk item PO (default true). Hanya dibutuhkan halaman Approval. */
  includeOffers?: boolean;
};

export function toIso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? String(value) : d.toISOString();
}

export async function buildRunDto(
  db: Db,
  run: RunRow,
  suppliers?: SupplierClient,
  opts: RunDtoOptions = {},
): Promise<RunDto> {
  const includeSteps = opts.includeSteps !== false;
  const includeOffers = opts.includeOffers !== false;

  // Panggilan katalog penawaran (HTTP ke Supplier Hub) dimulai lebih awal agar paralel dengan query DB.
  const offersPromise: Promise<Record<string, Offer[]> | null> =
    includeOffers && run.status === "WAITING_APPROVAL" && suppliers
      ? suppliers
          .getAllOffers()
          .then((all) => {
            const bySku: Record<string, Offer[]> = {};
            for (const o of all) {
              const list = bySku[o.sku] ?? [];
              list.push({
                supplier_id: o.supplier_id,
                supplier_name: o.supplier_name,
                unit_price_idr: Number(o.unit_price_idr),
                moq: Number(o.moq),
                lead_time_days: Number(o.lead_time_days),
                stock_available: Number(o.stock_available),
              });
              bySku[o.sku] = list;
            }
            for (const key of Object.keys(bySku)) bySku[key] = sortOffers(bySku[key]);
            return bySku;
          })
          .catch(() => null)
      : Promise.resolve(null);

  const [stepsRes, posRes, auditRes] = await Promise.all([
    includeSteps
      ? db.query(
          "select idx, type, tool_name, args, result, duration_ms, created_at from agent_steps where run_id = $1 order by idx",
          [run.id],
        )
      : Promise.resolve({ rows: [] as any[] }),
    db.query(
      `select id, supplier_id, supplier_name, status, total_idr, external_confirmation, email_message_id, created_at
       from purchase_orders where run_id = $1 and owner_id = $2 and status <> 'REJECTED'
       order by created_at, supplier_id`,
      [run.id, run.owner_id],
    ),
    db.query(
      "select created_at, actor, action from audit_logs where run_id = $1 and owner_id = $2 order by created_at, id",
      [run.id, run.owner_id],
    ),
  ]);
  const poIds: string[] = posRes.rows.map((r) => r.id);
  let itemsByPo = new Map<string, any[]>();
  if (poIds.length > 0) {
    const placeholders = poIds.map((_, i) => `$${i + 1}`).join(",");
    const itemsRes = await db.query(
      `select po_id, sku, name, qty, unit_price_idr, subtotal_idr, rationale from purchase_order_items
       where po_id in (${placeholders}) order by sku`,
      poIds,
    );
    for (const item of itemsRes.rows) {
      const list = itemsByPo.get(item.po_id) ?? [];
      list.push(item);
      itemsByPo.set(item.po_id, list);
    }
  }

  const offersBySku = await offersPromise;

  const orders: RunOrderDto[] = posRes.rows.map((po) => ({
    id: po.id,
    supplier_id: po.supplier_id,
    supplier_name: po.supplier_name,
    status: po.status,
    total_idr: Number(po.total_idr),
    external_confirmation: po.external_confirmation ?? null,
    email_message_id: po.email_message_id ?? null,
    items: (itemsByPo.get(po.id) ?? []).map((item) => ({
      sku: item.sku,
      name: item.name,
      qty: Number(item.qty),
      unit_price_idr: Number(item.unit_price_idr),
      subtotal_idr: Number(item.subtotal_idr),
      rationale: item.rationale ?? "",
      ...(offersBySku?.[item.sku] ? { offers: offersBySku[item.sku] } : {}),
    })),
  }));

  return {
    id: run.id,
    instruction: run.instruction,
    budget_idr: Number(run.budget_idr),
    status: run.status,
    plan: run.plan ?? null,
    summary: run.summary ?? null,
    provider: run.provider ?? null,
    steps_count: Number(run.steps_count ?? 0),
    tokens_in: Number(run.tokens_in ?? 0),
    tokens_out: Number(run.tokens_out ?? 0),
    created_at: toIso(run.created_at)!,
    finished_at: toIso(run.finished_at),
    steps: stepsRes.rows.map((s) => ({
      idx: Number(s.idx),
      type: s.type,
      tool_name: s.tool_name ?? null,
      args: s.args ?? null,
      result: s.result ?? null,
      duration_ms: s.duration_ms === null || s.duration_ms === undefined ? null : Number(s.duration_ms),
      created_at: toIso(s.created_at)!,
    })),
    orders,
    audit_logs: auditRes.rows.map((a) => ({
      created_at: toIso(a.created_at)!,
      actor: a.actor,
      action: a.action,
    })),
  };
}
