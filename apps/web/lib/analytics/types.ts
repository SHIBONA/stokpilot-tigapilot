export type ProductInput = {
  id: string;
  sku: string;
  name: string;
  category: string;
  pack_size: number;
  on_hand: number;
  on_order: number;
  unit_cost_idr: number;
  lead_time_days: number;
  active: boolean;
  /** Estimasi penjualan harian (opsional) bila toko belum punya riwayat penjualan. */
  daily_sales_estimate?: number | null;
};

export type SaleInput = {
  sku: string;
  sold_at: string; // YYYY-MM-DD
  qty: number;
  unit_price_idr?: number;
};

export type Offer = {
  sku?: string;
  supplier_id: string;
  supplier_name: string;
  unit_price_idr: number;
  moq: number;
  lead_time_days: number;
  stock_available: number;
};

export type OfferMap = Record<string, Offer[]>;

export type Priority = "Kritis" | "Waspada" | "Aman";

export type InventoryRow = {
  sku: string;
  name: string;
  category: string;
  pack_size: number;
  on_hand: number;
  on_order: number;
  position: number;
  unit_cost_idr: number;
  stock_value_idr: number;
  lead_time_days: number;
  mu: number;
  sigma: number;
  safety_stock: number;
  rop: number;
  days_cover: number | null;
  priority: Priority;
};

export type RestockItem = InventoryRow & {
  qty: number;
  desired_qty: number;
  moq: number;
  unit_price_estimate: number;
  estimated_cost: number;
  rationale: string;
  reason_code: string;
};

export type RestockPlan = {
  as_of: string;
  budget_idr: number;
  horizon_days: number;
  total_estimated_idr: number;
  candidate_count: number;
  items: RestockItem[];
  skipped: { sku: string; name: string; reason: string }[];
  counts: { Kritis: number; Waspada: number; Aman: number };
};
