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
  const [dto] = await buildRunDtos(db, [run], suppliers, opts);
  return dto;
}

/**
 * Bangun DTO untuk banyak run sekaligus dengan query ter-batch (3–4 query total, bukan
 * 4–5 query per run). Dipakai daftar riwayat agar tidak N+1.
 */
export async function buildRunDtos(
  db: Db,
  runs: RunRow[],
  suppliers?: SupplierClient,
  opts: RunDtoOptions = {},
): Promise<RunDto[]> {
  if (runs.length === 0) return [];
  const includeSteps = opts.includeSteps !== false;
  const includeOffers = opts.includeOffers !== false;
  const runIds = runs.map((r) => r.id);
  const ownerIds = [...new Set(runs.map((r) => r.owner_id))];
  const placeholders = (items: unknown[], start = 0) => items.map((_, i) => `$${start + i + 1}`).join(",");
  const runPh = placeholders(runIds);
  const ownerPh = placeholders(ownerIds, runIds.length);

  // Panggilan katalog penawaran (HTTP ke Supplier Hub) dimulai lebih awal agar paralel dengan query DB.
  const offersPromise: Promise<Record<string, Offer[]> | null> =
    includeOffers && suppliers && runs.some((r) => r.status === "WAITING_APPROVAL")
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
          `select run_id, idx, type, tool_name, args, result, duration_ms, created_at
           from agent_steps where run_id in (${runPh}) order by run_id, idx`,
          runIds,
        )
      : Promise.resolve({ rows: [] as any[] }),
    db.query(
      `select id, run_id, supplier_id, supplier_name, status, total_idr, external_confirmation, email_message_id, created_at
       from purchase_orders
       where run_id in (${runPh}) and owner_id in (${ownerPh}) and status <> 'REJECTED'
       order by run_id, created_at, supplier_id`,
      [...runIds, ...ownerIds],
    ),
    db.query(
      `select run_id, created_at, actor, action from audit_logs
       where run_id in (${runPh}) and owner_id in (${ownerPh}) order by run_id, created_at, id`,
      [...runIds, ...ownerIds],
    ),
  ]);

  const stepsByRun = new Map<string, any[]>();
  for (const s of stepsRes.rows) {
    const list = stepsByRun.get(s.run_id) ?? [];
    list.push(s);
    stepsByRun.set(s.run_id, list);
  }
  const posByRun = new Map<string, any[]>();
  const allPoIds: string[] = [];
  for (const po of posRes.rows) {
    const list = posByRun.get(po.run_id) ?? [];
    list.push(po);
    posByRun.set(po.run_id, list);
    allPoIds.push(po.id);
  }
  const auditByRun = new Map<string, any[]>();
  for (const a of auditRes.rows) {
    const list = auditByRun.get(a.run_id) ?? [];
    list.push(a);
    auditByRun.set(a.run_id, list);
  }

  const itemsByPo = new Map<string, any[]>();
  if (allPoIds.length > 0) {
    const itemsRes = await db.query(
      `select po_id, sku, name, qty, unit_price_idr, subtotal_idr, rationale from purchase_order_items
       where po_id in (${placeholders(allPoIds)}) order by po_id, sku`,
      allPoIds,
    );
    for (const item of itemsRes.rows) {
      const list = itemsByPo.get(item.po_id) ?? [];
      list.push(item);
      itemsByPo.set(item.po_id, list);
    }
  }

  const offersBySku = await offersPromise;

  return runs.map((run) => {
    const pos = posByRun.get(run.id) ?? [];
    const orders: RunOrderDto[] = pos.map((po) => ({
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
      steps: (stepsByRun.get(run.id) ?? []).map((s) => ({
        idx: Number(s.idx),
        type: s.type,
        tool_name: s.tool_name ?? null,
        args: s.args ?? null,
        result: s.result ?? null,
        duration_ms: s.duration_ms === null || s.duration_ms === undefined ? null : Number(s.duration_ms),
        created_at: toIso(s.created_at)!,
      })),
      orders,
      audit_logs: (auditByRun.get(run.id) ?? []).map((a) => ({
        created_at: toIso(a.created_at)!,
        actor: a.actor,
        action: a.action,
      })),
    };
  });
}
