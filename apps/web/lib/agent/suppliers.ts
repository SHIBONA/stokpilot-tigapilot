import { readFileSync } from "node:fs";
// Diimpor statis agar katalog ikut ter-bundel di runtime serverless (Netlify Functions).
import bundledCatalog from "../../../../services/supplier-hub/catalog.json";
import { repoPath, supplierHubConfig, TOOL_TIMEOUT_MS } from "../config";
import type { Catalog, CatalogOffer } from "../seed";
import type { Offer } from "../analytics";

export type SupplierOrderInput = {
  po_id: string;
  supplier_id: string;
  items: { sku: string; qty: number; unit_price_idr: number }[];
};

export type SupplierOrderConfirmation = {
  confirmation_no: string;
  status: string;
  accepted_at: string;
};

export class SupplierHubError extends Error {
  code: "SUPPLIER_HUB_UNAVAILABLE" | "SUPPLIER_HUB_REJECTED";
  retryable: boolean;
  constructor(code: SupplierHubError["code"], message: string, retryable = false) {
    super(message);
    this.name = "SupplierHubError";
    this.code = code;
    this.retryable = retryable;
  }
}

export interface SupplierClient {
  mode: "http" | "embedded";
  getOffers(sku: string): Promise<Offer[]>;
  getAllOffers(): Promise<CatalogOffer[]>;
  createOrder(input: SupplierOrderInput): Promise<SupplierOrderConfirmation>;
}

function toOffer(o: CatalogOffer): Offer {
  return {
    sku: o.sku,
    supplier_id: o.supplier_id,
    supplier_name: o.supplier_name,
    unit_price_idr: Number(o.unit_price_idr),
    moq: Number(o.moq),
    lead_time_days: Number(o.lead_time_days),
    stock_available: Number(o.stock_available),
  };
}

export function loadCatalogFile(): Catalog {
  try {
    const file = repoPath("services", "supplier-hub", "catalog.json");
    return JSON.parse(readFileSync(file, "utf8")) as Catalog;
  } catch {
    // Netlify Functions / serverless: berkas repo tidak tersedia di runtime → pakai salinan ter-bundel.
    return JSON.parse(JSON.stringify(bundledCatalog)) as Catalog;
  }
}

/** Klien HTTP ke layanan Supplier Hub (FastAPI). Timeout 10 dtk + retry 1× untuk error jaringan/5xx. */
export class HttpSupplierClient implements SupplierClient {
  mode = "http" as const;
  constructor(
    private baseUrl = supplierHubConfig().url,
    private apiKey = supplierHubConfig().apiKey,
    private timeoutMs = TOOL_TIMEOUT_MS,
  ) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(`${this.baseUrl}${path}`, {
          ...init,
          headers: {
            "X-API-Key": this.apiKey,
            "Content-Type": "application/json",
            ...(init.headers as Record<string, string> | undefined),
          },
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (response.ok) return (await response.json()) as T;
        if (response.status >= 500 || response.status === 429) {
          lastError = new SupplierHubError(
            "SUPPLIER_HUB_UNAVAILABLE",
            `Supplier Hub merespons ${response.status}`,
            true,
          );
          continue;
        }
        const body = await response.text().catch(() => "");
        throw new SupplierHubError(
          "SUPPLIER_HUB_REJECTED",
          `Supplier Hub menolak permintaan (${response.status}): ${body.slice(0, 200)}`,
          false,
        );
      } catch (error) {
        if (error instanceof SupplierHubError && !error.retryable) throw error;
        lastError = error;
      }
    }
    const detail = lastError instanceof Error ? lastError.message : String(lastError);
    throw new SupplierHubError(
      "SUPPLIER_HUB_UNAVAILABLE",
      `Supplier Hub tidak dapat dihubungi setelah 1× percobaan ulang: ${detail}`,
      false,
    );
  }

  async getAllOffers(): Promise<CatalogOffer[]> {
    const data = await this.request<{ offers: CatalogOffer[] }>("/v1/offers");
    return (data.offers ?? []).map((o) => ({
      ...o,
      unit_price_idr: Number(o.unit_price_idr),
      moq: Number(o.moq),
      lead_time_days: Number(o.lead_time_days),
      stock_available: Number(o.stock_available),
    }));
  }

  async getOffers(sku: string): Promise<Offer[]> {
    const data = await this.request<{ offers: CatalogOffer[] }>(`/v1/offers?sku=${encodeURIComponent(sku)}`);
    return (data.offers ?? []).map(toOffer);
  }

  async createOrder(input: SupplierOrderInput): Promise<SupplierOrderConfirmation> {
    const data = await this.request<SupplierOrderConfirmation>("/v1/orders", {
      method: "POST",
      headers: { "Idempotency-Key": input.po_id },
      body: JSON.stringify(input),
    });
    if (!data?.confirmation_no) {
      throw new SupplierHubError("SUPPLIER_HUB_REJECTED", "Supplier Hub tidak mengembalikan nomor konfirmasi");
    }
    return data;
  }
}

/**
 * Klien katalog tertanam untuk pengembangan lokal tanpa menjalankan FastAPI.
 * Memakai file katalog yang sama dengan services/supplier-hub/catalog.json.
 */
export class EmbeddedSupplierClient implements SupplierClient {
  mode = "embedded" as const;
  private catalog: Catalog;
  constructor(catalog?: Catalog) {
    this.catalog = catalog ?? loadCatalogFile();
  }

  async getAllOffers(): Promise<CatalogOffer[]> {
    return this.catalog.offers.map((o) => ({ ...o }));
  }

  async getOffers(sku: string): Promise<Offer[]> {
    return this.catalog.offers.filter((o) => o.sku === sku).map(toOffer);
  }

  async createOrder(input: SupplierOrderInput): Promise<SupplierOrderConfirmation> {
    if (!this.catalog.suppliers.some((s) => s.id === input.supplier_id)) {
      throw new SupplierHubError("SUPPLIER_HUB_REJECTED", `Pemasok ${input.supplier_id} tidak ada di katalog`);
    }
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new SupplierHubError("SUPPLIER_HUB_REJECTED", "Pesanan tanpa item");
    }
    for (const item of input.items) {
      const offer = this.catalog.offers.find((o) => o.sku === item.sku && o.supplier_id === input.supplier_id);
      if (!offer) {
        throw new SupplierHubError("SUPPLIER_HUB_REJECTED", `Penawaran ${item.sku} pada ${input.supplier_id} tidak ada`);
      }
      if (item.qty > offer.stock_available) {
        throw new SupplierHubError("SUPPLIER_HUB_REJECTED", `Stok ${item.sku} tidak mencukupi`);
      }
    }
    return {
      confirmation_no: `SIM-${input.po_id.replace(/-/g, "").slice(0, 8).toUpperCase()}`,
      status: "ACCEPTED",
      accepted_at: new Date().toISOString(),
    };
  }
}

export function defaultSupplierClient(): SupplierClient {
  const cfg = supplierHubConfig();
  if (cfg.url) return new HttpSupplierClient(cfg.url, cfg.apiKey);
  // audit AAI014-1: di produksi jangan diam-diam jatuh ke katalog tertanam (`SIM-…`),
  // karena PO akan tampak "terkirim" padahal tidak ada pesanan nyata. Gagal keras.
  const production = process.env.NODE_ENV === "production" || process.env.NETLIFY === "true";
  if (production) {
    throw new Error(
      "SUPPLIER_HUB_URL wajib diisi di produksi (mode simulasi katalog tertanam tidak diizinkan).",
    );
  }
  return new EmbeddedSupplierClient();
}
