import crypto from "node:crypto";
import { loadCatalogFile } from "../agent/suppliers";
import type { Catalog } from "../seed";

/**
 * Supplier Hub versi Netlify Function (Node runtime) — port kontrak yang sama dengan
 * services/supplier-hub/main.py (FastAPI):
 *   GET  /supplier-hub/health                -> {"status":"ok","service":"supplier-hub","offers":n}
 *   GET  /supplier-hub/v1/offers[?sku=BR05]  -> {"count": n, "offers": [...]}      (header X-API-Key)
 *   POST /supplier-hub/v1/orders             -> konfirmasi pesanan (idempoten per Idempotency-Key)
 * Header wajib untuk /v1/*: X-API-Key = env SUPPLIER_HUB_API_KEY (default lokal: "stokpilot-dev-key").
 *
 * Catatan: stok & idempotensi disimpan di memori instance fungsi (sama seperti main.py);
 * di serverless, state bisa reset saat instance dingin / pindah instance — katalog tetap dari catalog.json.
 */

export const HUB_PREFIX = "/supplier-hub";

type OrderItem = { sku: string; qty: number; unit_price_idr: number };
type OrderRequest = { po_id: string; supplier_id: string; items: OrderItem[] };

type HubState = {
  catalog: Catalog;
  stock: Map<string, number>;
  ordersByKey: Map<string, Record<string, unknown>>;
};

let cached: HubState | null = null;

export function resetSupplierHubState(): void {
  cached = null;
}

function state(): HubState {
  if (!cached) {
    const catalog = loadCatalogFile();
    const stock = new Map<string, number>();
    for (const offer of catalog.offers) {
      stock.set(`${offer.sku}|${offer.supplier_id}`, Number(offer.stock_available));
    }
    cached = { catalog, stock, ordersByKey: new Map() };
  }
  return cached;
}

function apiKey(): string {
  // Tidak ada default publik: key wajib diisi (fail-closed). Di dev lokal, test dapat menyetel env.
  const key = process.env.SUPPLIER_HUB_API_KEY;
  if (!key || key.length < 16) {
    throw new Error("SUPPLIER_HUB_API_KEY wajib diisi (min 16 karakter)");
  }
  return key;
}

function keyMatches(provided: string | null): boolean {
  if (!provided) return false;
  let expected: string;
  try {
    expected = apiKey();
  } catch {
    return false;
  }
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function parseOrder(raw: unknown): OrderRequest | string {
  if (!raw || typeof raw !== "object") return "Body harus berupa objek JSON";
  const body = raw as Record<string, unknown>;
  const poId = body.po_id;
  if (typeof poId !== "string" || poId.length < 1 || poId.length > 64) return "po_id tidak valid";
  const supplierId = body.supplier_id;
  if (typeof supplierId !== "string" || supplierId.length < 1 || supplierId.length > 24) return "supplier_id tidak valid";
  const items = body.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > 30) return "items harus berisi 1–30 barang";
  const parsed: OrderItem[] = [];
  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== "object") return "item tidak valid";
    const item = rawItem as Record<string, unknown>;
    if (typeof item.sku !== "string" || item.sku.length < 1 || item.sku.length > 24) return "sku tidak valid";
    if (!isInt(item.qty, 1, 100000)) return `qty ${item.sku} harus bilangan bulat 1–100000`;
    if (!isInt(item.unit_price_idr, 1, Number.MAX_SAFE_INTEGER)) return `unit_price_idr ${item.sku} tidak valid`;
    parsed.push({ sku: item.sku, qty: item.qty, unit_price_idr: item.unit_price_idr });
  }
  return { po_id: poId, supplier_id: supplierId, items: parsed };
}

function handleOffers(url: URL): Response {
  const { catalog, stock } = state();
  const sku = url.searchParams.get("sku");
  if (sku !== null && sku.length > 24) return json({ detail: "sku terlalu panjang" }, 422);
  const rows = catalog.offers.filter((o) => sku === null || o.sku === sku);
  const offers = rows.map((o) => ({ ...o, stock_available: stock.get(`${o.sku}|${o.supplier_id}`) ?? 0 }));
  return json({ count: offers.length, offers });
}

function handleOrder(request: Request, rawBody: unknown): Response {
  const parsed = parseOrder(rawBody);
  if (typeof parsed === "string") return json({ detail: parsed }, 422);
  const { catalog, stock, ordersByKey } = state();
  const key = request.headers.get("idempotency-key") || parsed.po_id;
  const existing = ordersByKey.get(key);
  if (existing) return json({ ...existing, idempotent_replay: true });

  const supplier = catalog.suppliers.find((s) => s.id === parsed.supplier_id);
  if (!supplier) return json({ detail: `Pemasok ${parsed.supplier_id} tidak terdaftar` }, 404);

  const seen = new Set<string>();
  const offers = new Map<string, Catalog["offers"][number]>();
  for (const item of parsed.items) {
    if (seen.has(item.sku)) return json({ detail: `SKU ${item.sku} duplikat` }, 422);
    seen.add(item.sku);
    const offer = catalog.offers.find((o) => o.sku === item.sku && o.supplier_id === parsed.supplier_id);
    if (!offer) {
      return json({ detail: `SKU ${item.sku} tidak ditawarkan oleh ${parsed.supplier_id}` }, 422);
    }
    offers.set(item.sku, offer);
    if (item.qty < Number(offer.moq)) {
      return json({ detail: `Jumlah ${item.sku} (${item.qty}) di bawah MOQ ${offer.moq}` }, 422);
    }
    const available = stock.get(`${item.sku}|${parsed.supplier_id}`) ?? 0;
    if (item.qty > available) {
      return json({ detail: `Stok ${item.sku} tidak mencukupi (diminta ${item.qty}, tersedia ${available})` }, 409);
    }
    if (item.unit_price_idr !== Number(offer.unit_price_idr)) {
      return json({ detail: `Harga ${item.sku} tidak sesuai katalog (${offer.unit_price_idr})` }, 422);
    }
  }

  for (const item of parsed.items) {
    const id = `${item.sku}|${parsed.supplier_id}`;
    stock.set(id, (stock.get(id) ?? 0) - item.qty);
  }
  const now = new Date();
  const ymd = now.toISOString().slice(0, 10).replace(/-/g, "");
  const confirmationNo = `SH-${ymd}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const response: Record<string, unknown> = {
    po_id: parsed.po_id,
    supplier_id: parsed.supplier_id,
    confirmation_no: confirmationNo,
    status: "ACCEPTED",
    accepted_at: now.toISOString(),
    total_idr: parsed.items.reduce((sum, item) => sum + item.qty * item.unit_price_idr, 0),
    idempotent_replay: false,
  };
  ordersByKey.set(key, response);
  return json(response);
}

/** Handler utama untuk Netlify Function /supplier-hub/* (dan default /.netlify/functions/supplier-hub). */
export async function handleSupplierHub(request: Request): Promise<Response> {
  const url = new URL(request.url);
  let path = url.pathname;
  for (const prefix of [HUB_PREFIX, "/.netlify/functions/supplier-hub"]) {
    if (path === prefix || path.startsWith(`${prefix}/`)) {
      path = path.slice(prefix.length) || "/";
      break;
    }
  }
  const method = request.method.toUpperCase();

  if (path === "/health") {
    if (method !== "GET") return json({ detail: "Method Not Allowed" }, 405);
    return json({ status: "ok", service: "supplier-hub", offers: state().catalog.offers.length });
  }

  if (path === "/v1/offers" || path === "/v1/orders") {
    if (!keyMatches(request.headers.get("x-api-key"))) {
      return json({ detail: "API key tidak valid" }, 401);
    }
    if (path === "/v1/offers") {
      if (method !== "GET") return json({ detail: "Method Not Allowed" }, 405);
      return handleOffers(url);
    }
    if (method !== "POST") return json({ detail: "Method Not Allowed" }, 405);
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return json({ detail: "Body bukan JSON yang valid" }, 422);
    }
    return handleOrder(request, rawBody);
  }

  return json({ detail: "Not Found" }, 404);
}
