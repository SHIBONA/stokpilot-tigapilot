import { z } from "zod";
import { MAX_BUDGET_IDR, MIN_BUDGET_IDR } from "../config";

export const TOOL_NAMES = [
  "get_inventory_status",
  "get_sales_history",
  "compute_restock_plan",
  "search_supplier_offers",
  "create_draft_purchase_orders",
  "dispatch_purchase_order",
  "update_inventory_pipeline",
  "generate_restock_report",
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];

const sku = z.string().trim().min(1).max(24);

/** Filter kategori opsional: "", null, "all", "semua", "*" dianggap tanpa filter. */
const optionalCategory = z.preprocess((value) => {
  if (value === null) return undefined;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || ["all", "semua", "*"].includes(trimmed.toLowerCase())) return undefined;
    return trimmed;
  }
  return value;
}, z.string().max(60).optional());

export const inventoryArgs = z
  .object({
    category: optionalCategory,
    below_reorder_only: z.boolean().optional(),
  })
  .strict();

export const salesArgs = z
  .object({
    sku: sku.optional(),
    days: z.number().int().min(1).max(60).optional(),
  })
  .strict();

export const restockPlanArgs = z
  .object({
    budget_idr: z.number().int().min(MIN_BUDGET_IDR).max(MAX_BUDGET_IDR),
    horizon_days: z.number().int().min(1).max(30).optional(),
    category: optionalCategory,
  })
  .strict();

export const offersArgs = z
  .object({
    sku,
    qty: z.number().int().positive().max(100000).optional(),
  })
  .strict();

export const draftItemSchema = z
  .object({
    sku,
    qty: z.number().int().positive().max(100000),
    supplier_id: z.string().trim().min(1).max(24),
    rationale: z.string().trim().min(1).max(400).optional(),
  })
  .strict();

export const createDraftArgs = z
  .object({
    items: z.array(draftItemSchema).min(1).max(30),
    rationale: z.string().trim().min(1).max(1000),
  })
  .strict();

export const dispatchArgs = z
  .object({
    po_id: z.string().uuid(),
    approval_token: z.string().min(8).max(128).optional(),
  })
  .strict();

export const pipelineArgs = z.object({ po_id: z.string().uuid() }).strict();

export const reportArgs = z
  .object({
    run_id: z.string().uuid().optional(),
    format: z.enum(["csv", "pdf"]),
  })
  .strict();

export const TOOL_ARG_SCHEMAS: Record<ToolName, z.ZodTypeAny> = {
  get_inventory_status: inventoryArgs,
  get_sales_history: salesArgs,
  compute_restock_plan: restockPlanArgs,
  search_supplier_offers: offersArgs,
  create_draft_purchase_orders: createDraftArgs,
  dispatch_purchase_order: dispatchArgs,
  update_inventory_pipeline: pipelineArgs,
  generate_restock_report: reportArgs,
};

export type JsonSchema = {
  type: string;
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  additionalProperties?: boolean;
};

/** Skema JSON untuk function calling (Groq/OpenAI & dikonversi ke Gemini). */
export const TOOL_JSON_SCHEMAS: Record<ToolName, JsonSchema> = {
  get_inventory_status: {
    type: "object",
    properties: {
      category: {
        type: "string",
        description: "Filter kategori produk (opsional). Kosongkan untuk semua kategori.",
      },
      below_reorder_only: { type: "boolean", description: "true = hanya SKU Kritis/Waspada." },
    },
    additionalProperties: false,
  },
  get_sales_history: {
    type: "object",
    properties: {
      sku: { type: "string", description: "SKU tertentu (opsional)." },
      days: { type: "integer", minimum: 1, maximum: 60, description: "Jumlah hari (default 28, maks 60)." },
    },
    additionalProperties: false,
  },
  compute_restock_plan: {
    type: "object",
    properties: {
      budget_idr: { type: "integer", minimum: MIN_BUDGET_IDR, maximum: MAX_BUDGET_IDR, description: "Anggaran belanja (Rp)." },
      horizon_days: { type: "integer", minimum: 1, maximum: 30, description: "Horizon perencanaan hari (default 7)." },
      category: { type: "string", description: "Filter kategori (opsional)." },
    },
    required: ["budget_idr"],
    additionalProperties: false,
  },
  search_supplier_offers: {
    type: "object",
    properties: {
      sku: { type: "string", description: "SKU yang dicari penawarannya." },
      qty: { type: "integer", minimum: 1, description: "Jumlah yang direncanakan (opsional)." },
    },
    required: ["sku"],
    additionalProperties: false,
  },
  create_draft_purchase_orders: {
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            sku: { type: "string" },
            qty: { type: "integer", minimum: 1 },
            supplier_id: { type: "string" },
            rationale: { type: "string", description: "Alasan singkat per item (opsional)." },
          },
          required: ["sku", "qty", "supplier_id"],
          additionalProperties: false,
        },
      },
      rationale: { type: "string", description: "Ringkasan alasan rencana pembelian." },
    },
    required: ["items", "rationale"],
    additionalProperties: false,
  },
  dispatch_purchase_order: {
    type: "object",
    properties: {
      po_id: { type: "string", description: "ID purchase order yang sudah APPROVED." },
    },
    required: ["po_id"],
    additionalProperties: false,
  },
  update_inventory_pipeline: {
    type: "object",
    properties: {
      po_id: { type: "string", description: "ID PO berstatus SENT." },
    },
    required: ["po_id"],
    additionalProperties: false,
  },
  generate_restock_report: {
    type: "object",
    properties: {
      run_id: { type: "string" },
      format: { type: "string", enum: ["csv", "pdf"] },
    },
    required: ["format"],
    additionalProperties: false,
  },
};

export const TOOL_DESCRIPTIONS: Record<ToolName, string> = {
  get_inventory_status:
    "Baca status stok semua SKU milik pemilik: on_hand, on_order, posisi stok, μ, σ, ROP, hari tutup, prioritas.",
  get_sales_history:
    "Ringkasan penjualan harian per SKU (maks 60 hari): total, rata-rata harian μ, simpangan baku σ, tren pekan terakhir.",
  compute_restock_plan:
    "Mesin deterministik: hitung kandidat restock (qty, prioritas, estimasi biaya, alasan) yang muat dalam anggaran.",
  search_supplier_offers:
    "Ambil penawaran pemasok dari Supplier Hub untuk satu SKU: harga, MOQ, lead time, stok tersedia.",
  create_draft_purchase_orders:
    "Buat draf Purchase Order per pemasok (status DRAFT) untuk ditinjau manusia. Harga/MOQ/stok/anggaran divalidasi ulang server. Hanya sekali per siklus persetujuan.",
  dispatch_purchase_order:
    "Kirim PO yang SUDAH disetujui manusia ke Supplier Hub (idempoten). Butuh status APPROVED dan token persetujuan dari server.",
  update_inventory_pipeline:
    "Tambahkan qty PO yang sudah SENT ke on_order produk (idempoten, sekali per PO).",
  generate_restock_report:
    "Buat tautan laporan restock CSV/PDF dari data DB untuk run ini.",
};
