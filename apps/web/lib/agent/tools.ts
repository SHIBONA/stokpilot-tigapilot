import crypto from "node:crypto";
import { TOOL_ARG_SCHEMAS, TOOL_NAMES, type ToolName } from "./schemas";
import {
  addAudit,
  getAsOf,
  loadPoWithItems,
  loadProducts,
  loadRun,
  loadSales,
  offersMapFromClient,
} from "./repo";
import {
  computeInventoryStatus,
  computeRestockPlan,
  dateWindow,
  dailyDemandStats,
  normalizeCategoryFilter,
  round,
  rupiah,
  sortOffers,
  type OfferMap,
} from "../analytics";
import type { AgentContext } from "./state";
import { SupplierHubError } from "./suppliers";

export type ToolError = { code: string; message: string; details?: unknown };
export type ToolResult = { ok: true; result: any } | { ok: false; error: ToolError };

export type ToolContext = AgentContext & { runId?: string };

function fail(code: string, message: string, details?: unknown): ToolResult {
  return { ok: false, error: { code, message, details } };
}

function errorFromUnknown(error: unknown): ToolResult {
  if (error instanceof SupplierHubError) {
    return fail(error.code, error.message);
  }
  const message = error instanceof Error ? error.message : String(error);
  return fail("TOOL_ERROR", message);
}

export function toolNames(): readonly ToolName[] {
  return TOOL_NAMES;
}

/** Validasi argumen (Zod) lalu eksekusi satu tool. Semua data difilter owner_id. */
export async function executeTool(name: string, rawArgs: unknown, ctx: ToolContext): Promise<ToolResult> {
  if (!(TOOL_NAMES as readonly string[]).includes(name)) {
    return fail("UNKNOWN_TOOL", `Tool tidak dikenal: ${name}`);
  }
  const schema = TOOL_ARG_SCHEMAS[name as ToolName];
  const parsed = schema.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return fail(
      "VALIDATION_ERROR",
      `Argumen ${name} tidak valid${issue?.path?.length ? " pada " + issue.path.join(".") : ""}: ${issue?.message ?? "format salah"}`,
    );
  }
  const args = parsed.data as any;
  try {
    switch (name as ToolName) {
      case "get_inventory_status":
        return await getInventoryStatus(args, ctx);
      case "get_sales_history":
        return await getSalesHistory(args, ctx);
      case "compute_restock_plan":
        return await computeRestockPlanTool(args, ctx);
      case "search_supplier_offers":
        return await searchSupplierOffers(args, ctx);
      case "create_draft_purchase_orders":
        return await createDraftPurchaseOrders(args, ctx);
      case "dispatch_purchase_order":
        return await dispatchPurchaseOrder(args, ctx);
      case "update_inventory_pipeline":
        return await updateInventoryPipeline(args, ctx);
      case "generate_restock_report":
        return await generateRestockReport(args, ctx);
    }
  } catch (error) {
    return errorFromUnknown(error);
  }
}

function unknownCategory(category: string, products: { active: boolean; category: string }[]): ToolResult | null {
  const categories = [...new Set(products.filter((p) => p.active).map((p) => p.category))].sort();
  if (categories.some((c) => c.toLowerCase() === category.toLowerCase())) return null;
  return fail(
    "CATEGORY_NOT_FOUND",
    `Kategori "${category}" tidak ditemukan. Kategori tersedia: ${categories.join(", ")}. Kosongkan category untuk semua kategori.`,
    { categories },
  );
}

async function getInventoryStatus(args: { category?: string; below_reorder_only?: boolean }, ctx: ToolContext): Promise<ToolResult> {
  const products = await loadProducts(ctx.db, ctx.ownerId);
  const category = normalizeCategoryFilter(args.category);
  if (category) {
    const invalid = unknownCategory(category, products);
    if (invalid) return invalid;
  }
  const sales = await loadSales(ctx.db, ctx.ownerId);
  const asOf = await getAsOf(ctx.db, ctx.ownerId);
  const rows = computeInventoryStatus(products, sales, asOf, { days: 28, category });
  const counts = { Kritis: 0, Waspada: 0, Aman: 0 } as Record<string, number>;
  for (const r of rows) counts[r.priority]++;
  const filtered = args.below_reorder_only ? rows.filter((r) => r.priority !== "Aman") : rows;
  return {
    ok: true,
    result: {
      as_of: asOf,
      days: 28,
      total_sku: rows.length,
      counts,
      items: filtered.map((r) => ({
        sku: r.sku,
        name: r.name,
        category: r.category,
        pack_size: r.pack_size,
        on_hand: r.on_hand,
        on_order: r.on_order,
        position: r.position,
        mu: r.mu,
        sigma: r.sigma,
        safety_stock: r.safety_stock,
        rop: r.rop,
        days_cover: r.days_cover,
        priority: r.priority,
      })),
    },
  };
}

async function getSalesHistory(args: { sku?: string; days?: number }, ctx: ToolContext): Promise<ToolResult> {
  const days = Math.min(60, Math.max(1, args.days ?? 28));
  const products = (await loadProducts(ctx.db, ctx.ownerId)).filter((p) => p.active);
  const sales = await loadSales(ctx.db, ctx.ownerId);
  const asOf = await getAsOf(ctx.db, ctx.ownerId);
  const window = dateWindow(asOf, days);
  const index = new Map(window.map((d, i) => [d, i]));
  const scope = args.sku ? products.filter((p) => p.sku === args.sku) : products;
  if (args.sku && scope.length === 0) {
    return fail("SKU_NOT_FOUND", `SKU ${args.sku} tidak ditemukan.`);
  }
  const series = new Map<string, number[]>();
  for (const p of scope) series.set(p.sku, new Array(days).fill(0));
  for (const sale of sales) {
    const arr = series.get(sale.sku);
    if (!arr) continue;
    const i = index.get(sale.sold_at);
    if (i === undefined) continue;
    arr[i] += sale.qty;
  }
  const items = scope.map((p) => {
    const arr = series.get(p.sku)!;
    const stats = dailyDemandStats(arr);
    const estimate = Number(p.daily_sales_estimate ?? 0);
    const useEstimate = stats.total <= 0 && Number.isFinite(estimate) && estimate > 0;
    const mu = useEstimate ? estimate : stats.mu;
    const sigma = useEstimate ? 0 : stats.sigma;
    const total = useEstimate ? round(estimate * days, 2) : stats.total;
    const last7 = arr.slice(-7).reduce((a, b) => a + b, 0);
    const prev7 = days >= 14 ? arr.slice(-14, -7).reduce((a, b) => a + b, 0) : null;
    const trend = prev7 !== null ? (prev7 > 0 ? round(((last7 - prev7) / prev7) * 100, 1) : null) : null;
    return {
      sku: p.sku,
      name: p.name,
      total_qty: total,
      avg_daily: round(mu, 2),
      std_daily: round(sigma, 2),
      peak_daily: Math.max(...arr),
      days_with_sales: arr.filter((q) => q > 0).length,
      trend_last7_pct: trend,
      ...(useEstimate ? { demand_source: "estimasi_harian" } : {}),
    };
  });
  return { ok: true, result: { days, as_of: asOf, items } };
}

async function computeRestockPlanTool(
  args: { budget_idr: number; horizon_days?: number; category?: string },
  ctx: ToolContext,
): Promise<ToolResult> {
  const products = await loadProducts(ctx.db, ctx.ownerId);
  const category = normalizeCategoryFilter(args.category);
  if (category) {
    const invalid = unknownCategory(category, products);
    if (invalid) return invalid;
  }
  const sales = await loadSales(ctx.db, ctx.ownerId);
  const asOf = await getAsOf(ctx.db, ctx.ownerId);
  let offers: OfferMap;
  try {
    offers = await offersMapFromClient(ctx.suppliers);
  } catch (error) {
    return errorFromUnknown(error);
  }
  const plan = computeRestockPlan({
    products,
    sales,
    offers,
    budgetIdr: args.budget_idr,
    asOf,
    horizonDays: args.horizon_days ?? 7,
    category,
  });
  const { inventory, ...rest } = plan;
  return { ok: true, result: rest };
}

async function searchSupplierOffers(args: { sku: string; qty?: number }, ctx: ToolContext): Promise<ToolResult> {
  const productRes = await ctx.db.query(
    "select sku, name, pack_size from products where owner_id = $1 and sku = $2 and active = true",
    [ctx.ownerId, args.sku],
  );
  const product = productRes.rows[0];
  if (!product) return fail("SKU_NOT_FOUND", `SKU ${args.sku} tidak ditemukan.`);
  let offers;
  try {
    offers = await ctx.suppliers.getOffers(args.sku);
  } catch (error) {
    return errorFromUnknown(error);
  }
  const sorted = sortOffers(offers).map((o) => ({
    supplier_id: o.supplier_id,
    supplier_name: o.supplier_name,
    unit_price_idr: o.unit_price_idr,
    moq: o.moq,
    lead_time_days: o.lead_time_days,
    stock_available: o.stock_available,
    ...(args.qty !== undefined
      ? {
          meets_requested_qty: args.qty >= o.moq && o.stock_available >= args.qty,
          line_total_idr: args.qty * o.unit_price_idr,
        }
      : {}),
  }));
  return {
    ok: true,
    result: {
      sku: product.sku,
      product_name: product.name,
      qty_requested: args.qty ?? null,
      offers: sorted,
      note: sorted.length ? undefined : "Tidak ada penawaran pemasok untuk SKU ini.",
    },
  };
}

type DraftItemInput = { sku: string; qty: number; supplier_id: string; rationale?: string };

async function createDraftPurchaseOrders(
  args: { items: DraftItemInput[]; rationale: string },
  ctx: ToolContext,
): Promise<ToolResult> {
  if (!ctx.runId) return fail("INVALID_STATE", "create_draft_purchase_orders membutuhkan konteks run.");
  const run = await loadRun(ctx.db, ctx.ownerId, ctx.runId);
  if (!run) return fail("RUN_NOT_FOUND", "Run tidak ditemukan.");
  if (run.status !== "RUNNING") {
    return fail("INVALID_STATE", `Run berstatus ${run.status}; draf hanya boleh dibuat saat RUNNING.`);
  }
  const activePo = await ctx.db.query(
    "select id from purchase_orders where run_id = $1 and status in ('DRAFT','APPROVED','SENT') limit 1",
    [run.id],
  );
  if (activePo.rows.length > 0) {
    return fail("DRAFT_EXISTS", "Draf PO aktif sudah ada untuk run ini. Menunggu keputusan pemilik.");
  }

  const seen = new Set<string>();
  for (const item of args.items) {
    if (seen.has(item.sku)) return fail("DUPLICATE_SKU", `SKU ${item.sku} muncul lebih dari sekali.`);
    seen.add(item.sku);
  }

  const products = await loadProducts(ctx.db, ctx.ownerId);
  const productBySku = new Map(products.filter((p) => p.active).map((p) => [p.sku, p]));
  let offers: OfferMap;
  try {
    offers = await offersMapFromClient(ctx.suppliers);
  } catch (error) {
    return errorFromUnknown(error);
  }

  type Line = {
    product_id: string;
    sku: string;
    name: string;
    qty: number;
    supplier_id: string;
    supplier_name: string;
    unit_price_idr: number;
    subtotal_idr: number;
    rationale: string;
  };
  const lines: Line[] = [];
  for (const item of args.items) {
    const product = productBySku.get(item.sku);
    if (!product) return fail("SKU_NOT_FOUND", `SKU ${item.sku} tidak ditemukan atau nonaktif.`);
    if (!Number.isInteger(item.qty) || item.qty <= 0) {
      return fail("VALIDATION_ERROR", `Jumlah ${item.sku} harus bilangan bulat positif.`);
    }
    const skuOffers = offers[item.sku] ?? [];
    const offer = skuOffers.find((o) => o.supplier_id === item.supplier_id);
    if (!offer) {
      return fail(
        "SUPPLIER_NOT_AVAILABLE",
        `Pemasok ${item.supplier_id} tidak menawarkan ${product.name} (${item.sku}).`,
      );
    }
    if (item.qty < offer.moq) {
      return fail(
        "BELOW_MOQ",
        `Jumlah ${product.name} (${item.qty}) di bawah MOQ ${offer.supplier_name} (${offer.moq}).`,
      );
    }
    if (item.qty > offer.stock_available) {
      return fail(
        "INSUFFICIENT_STOCK",
        `Stok ${product.name} di ${offer.supplier_name} tidak mencukupi (diminta ${item.qty}, tersedia ${offer.stock_available}).`,
      );
    }
    const price = offer.unit_price_idr; // harga SELALU dari katalog, bukan dari argumen LLM
    lines.push({
      product_id: product.id,
      sku: product.sku,
      name: product.name,
      qty: item.qty,
      supplier_id: offer.supplier_id,
      supplier_name: offer.supplier_name,
      unit_price_idr: price,
      subtotal_idr: item.qty * price,
      rationale: (item.rationale ?? args.rationale).slice(0, 400),
    });
  }

  const total = lines.reduce((sum, l) => sum + l.subtotal_idr, 0);
  if (total > run.budget_idr) {
    return fail(
      "BUDGET_EXCEEDED",
      `Total draf ${rupiah(total)} melebihi anggaran ${rupiah(run.budget_idr)}.`,
    );
  }

  // Kelompokkan PO per pemasok sesuai urutan kemunculan pertama.
  const groups = new Map<string, { supplier_id: string; supplier_name: string; total_idr: number; lines: Line[] }>();
  for (const line of lines) {
    let group = groups.get(line.supplier_id);
    if (!group) {
      group = { supplier_id: line.supplier_id, supplier_name: line.supplier_name, total_idr: 0, lines: [] };
      groups.set(line.supplier_id, group);
    }
    group.lines.push(line);
    group.total_idr += line.subtotal_idr;
  }

  const created: { id: string; supplier_id: string; supplier_name: string; total_idr: number; item_count: number }[] = [];
  await ctx.db.tx(async (q) => {
    for (const group of groups.values()) {
      const poId = crypto.randomUUID();
      const token = crypto.randomBytes(24).toString("hex");
      await q.query(
        `insert into purchase_orders (id, run_id, owner_id, supplier_id, supplier_name, status, total_idr, approval_token)
         values ($1,$2,$3,$4,$5,'DRAFT',$6,$7)`,
        [poId, run.id, ctx.ownerId, group.supplier_id, group.supplier_name, group.total_idr, token],
      );
      for (const line of group.lines) {
        await q.query(
          `insert into purchase_order_items (po_id, product_id, sku, name, qty, unit_price_idr, subtotal_idr, rationale)
           values ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [poId, line.product_id, line.sku, line.name, line.qty, line.unit_price_idr, line.subtotal_idr, line.rationale],
        );
      }
      created.push({
        id: poId,
        supplier_id: group.supplier_id,
        supplier_name: group.supplier_name,
        total_idr: group.total_idr,
        item_count: group.lines.length,
      });
    }
  });

  return {
    ok: true,
    result: {
      po_count: created.length,
      total_idr: total,
      budget_idr: run.budget_idr,
      remaining_budget_idr: run.budget_idr - total,
      po: created,
    },
  };
}

async function dispatchPurchaseOrder(
  args: { po_id: string; approval_token?: string },
  ctx: ToolContext,
): Promise<ToolResult> {
  const loaded = await loadPoWithItems(ctx.db, ctx.ownerId, args.po_id);
  if (!loaded) return fail("PO_NOT_FOUND", `PO ${args.po_id} tidak ditemukan.`);
  const { po, items } = loaded;

  const existingDispatch = await ctx.db.query("select * from po_dispatches where po_id = $1", [po.id]);
  if (po.status === "SENT" || existingDispatch.rows.length > 0) {
    const d = existingDispatch.rows[0];
    return {
      ok: true,
      result: {
        po_id: po.id,
        status: "SENT",
        confirmation_no: d?.confirmation_no ?? po.external_confirmation,
        email_message_id: d?.email_message_id ?? po.email_message_id,
        idempotent: true,
      },
    };
  }
  if (po.status !== "APPROVED") {
    return fail(
      "APPROVAL_REQUIRED",
      `PO ${po.id} belum disetujui manusia (status ${po.status}). dispatch_purchase_order ditolak.`,
    );
  }
  if (!args.approval_token || args.approval_token !== po.approval_token) {
    return fail("APPROVAL_REQUIRED", "Token persetujuan tidak cocok. dispatch_purchase_order ditolak.");
  }

  let confirmation: { confirmation_no: string; status: string; accepted_at: string };
  try {
    confirmation = await ctx.suppliers.createOrder({
      po_id: po.id,
      supplier_id: po.supplier_id,
      items: items.map((i) => ({ sku: i.sku, qty: i.qty, unit_price_idr: i.unit_price_idr })),
    });
  } catch (error) {
    await ctx.db.query("update purchase_orders set status = 'FAILED' where id = $1 and owner_id = $2", [po.id, ctx.ownerId]);
    return errorFromUnknown(error);
  }

  let emailResult: { message_id: string | null; mode: string; error?: string };
  try {
    const sent = await ctx.mailer.sendPurchaseOrder({
      id: po.id,
      supplier_name: po.supplier_name,
      total_idr: po.total_idr,
      confirmation_no: confirmation.confirmation_no,
      items: items.map((i) => ({
        sku: i.sku,
        name: i.name,
        qty: i.qty,
        unit_price_idr: i.unit_price_idr,
        subtotal_idr: i.subtotal_idr,
      })),
    });
    emailResult = { message_id: sent.message_id, mode: sent.mode };
  } catch (error) {
    emailResult = {
      message_id: null,
      mode: ctx.mailer.mode,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  let inserted = 0;
  await ctx.db.tx(async (q) => {
    const ins = await q.query(
      `insert into po_dispatches (po_id, run_id, confirmation_no, email_message_id)
       values ($1,$2,$3,$4) on conflict (po_id) do nothing`,
      [po.id, po.run_id, confirmation.confirmation_no, emailResult.message_id],
    );
    inserted = ins.affectedRows;
    if (inserted > 0) {
      await q.query(
        `update purchase_orders set status = 'SENT', external_confirmation = $1, email_message_id = $2, sent_at = now()
         where id = $3 and owner_id = $4`,
        [confirmation.confirmation_no, emailResult.message_id, po.id, ctx.ownerId],
      );
    }
  });
  if (inserted === 0) {
    const d = (await ctx.db.query("select * from po_dispatches where po_id = $1", [po.id])).rows[0];
    return {
      ok: true,
      result: {
        po_id: po.id,
        status: "SENT",
        confirmation_no: d?.confirmation_no,
        email_message_id: d?.email_message_id,
        idempotent: true,
      },
    };
  }

  const { notifyDiscord } = await import("./email");
  const discord = await notifyDiscord(
    `PO ${po.id.slice(0, 8).toUpperCase()} terkirim ke ${po.supplier_name} — konfirmasi ${confirmation.confirmation_no}, total ${rupiah(po.total_idr)}.`,
  );

  return {
    ok: true,
    result: {
      po_id: po.id,
      status: "SENT",
      confirmation_no: confirmation.confirmation_no,
      accepted_at: confirmation.accepted_at,
      email_message_id: emailResult.message_id,
      email_mode: emailResult.mode,
      email_error: emailResult.error,
      discord_notified: discord.sent,
      supplier_hub_mode: ctx.suppliers.mode,
      idempotent: false,
    },
  };
}

async function updateInventoryPipeline(args: { po_id: string }, ctx: ToolContext): Promise<ToolResult> {
  const loaded = await loadPoWithItems(ctx.db, ctx.ownerId, args.po_id);
  if (!loaded) return fail("PO_NOT_FOUND", `PO ${args.po_id} tidak ditemukan.`);
  const { po, items } = loaded;
  if (po.status !== "SENT") {
    return fail("INVALID_STATE", `PO ${po.id} belum terkirim (status ${po.status}); pipeline stok belum bisa diperbarui.`);
  }
  const out = await ctx.db.tx(async (q) => {
    const already = await q.query(
      `select id from audit_logs where owner_id = $1 and entity = 'purchase_order' and entity_id = $2 and action = 'PIPELINE_UPDATED' limit 1`,
      [ctx.ownerId, po.id],
    );
    if (already.rows.length > 0) {
      return { applied: false, idempotent: true as const, updated: [] as { sku: string; qty_added: number }[] };
    }
    const updated: { sku: string; qty_added: number }[] = [];
    for (const item of items) {
      const res = await q.query(
        "update products set on_order = on_order + $1 where owner_id = $2 and sku = $3",
        [item.qty, ctx.ownerId, item.sku],
      );
      if (res.affectedRows === 0) {
        throw new Error(`SKU ${item.sku} tidak ditemukan saat memperbarui pipeline stok.`);
      }
      updated.push({ sku: item.sku, qty_added: item.qty });
    }
    await addAudit(q, {
      ownerId: ctx.ownerId,
      runId: po.run_id,
      actor: "SYSTEM",
      action: "PIPELINE_UPDATED",
      entity: "purchase_order",
      entityId: po.id,
      detail: { po_id: po.id, items: updated },
    });
    return { applied: true, idempotent: false as const, updated };
  });
  return {
    ok: true,
    result: {
      po_id: po.id,
      applied: out.applied,
      idempotent: out.idempotent,
      items: out.updated,
      message: out.idempotent ? "on_order sudah diperbarui sebelumnya (idempoten)." : "on_order diperbarui.",
    },
  };
}

async function generateRestockReport(args: { run_id?: string; format: "csv" | "pdf" }, ctx: ToolContext): Promise<ToolResult> {
  const runId = args.run_id ?? ctx.runId;
  if (!runId) return fail("VALIDATION_ERROR", "run_id wajib diisi di luar konteks run.");
  const run = await loadRun(ctx.db, ctx.ownerId, runId);
  if (!run) return fail("RUN_NOT_FOUND", `Run ${runId} tidak ditemukan.`);
  const base = `/api/reports/${run.id}?format=`;
  return {
    ok: true,
    result: {
      run_id: run.id,
      format: args.format,
      url: `${base}${args.format}`,
      csv_url: `${base}csv`,
      pdf_url: `${base}pdf`,
      status: run.status,
      generated_at: new Date().toISOString(),
    },
  };
}
