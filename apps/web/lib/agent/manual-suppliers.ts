import crypto from "node:crypto";
import type { Db, Queryable } from "../db";
import { HttpError } from "./loop";
import type { CatalogOffer } from "../seed";
import type { SupplierClient, SupplierOrderConfirmation, SupplierOrderInput } from "./suppliers";

/**
 * Pemasok tambahan milik pemilik toko (tabel `suppliers` + `supplier_offers`).
 * Katalog bawaan Supplier Hub tetap dipakai; baris manual digabung ke katalog agen
 * lewat `MergedSupplierClient` sehingga rencana restock & Approval Center melihatnya.
 */

export type ManualSupplier = {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  city: string | null;
  notes: string | null;
  active: boolean;
  created_at: string;
};

export type ManualOffer = {
  id: string;
  supplier_id: string;
  sku: string;
  unit_price_idr: number;
  moq: number;
  lead_time_days: number;
  stock_available: number;
};

export type ManualSupplierWithOffers = ManualSupplier & { offers: ManualOffer[] };

export function normalizeCode(input: string): string {
  const code = input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
  if (code.length < 2) {
    throw new HttpError(400, "VALIDATION_ERROR", "Kode pemasok minimal 2 karakter (huruf/angka).");
  }
  return code;
}

function mapSupplier(row: any): ManualSupplier {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    phone: row.phone ?? null,
    city: row.city ?? null,
    notes: row.notes ?? null,
    active: Boolean(row.active),
    created_at: typeof row.created_at === "string" ? row.created_at : new Date(row.created_at).toISOString(),
  };
}

function mapOffer(row: any): ManualOffer {
  return {
    id: row.id,
    supplier_id: row.supplier_id,
    sku: row.sku,
    unit_price_idr: Number(row.unit_price_idr),
    moq: Number(row.moq),
    lead_time_days: Number(row.lead_time_days),
    stock_available: Number(row.stock_available),
  };
}

export async function listManualSuppliers(q: Queryable, ownerId: string): Promise<ManualSupplierWithOffers[]> {
  const suppliers = await q.query(
    "select * from suppliers where owner_id = $1 order by created_at, code",
    [ownerId],
  );
  const offers = await q.query(
    "select * from supplier_offers where owner_id = $1 order by sku",
    [ownerId],
  );
  const bySupplier = new Map<string, ManualOffer[]>();
  for (const row of offers.rows) {
    const list = bySupplier.get(row.supplier_id) ?? [];
    list.push(mapOffer(row));
    bySupplier.set(row.supplier_id, list);
  }
  return suppliers.rows.map((row) => {
    const supplier = mapSupplier(row);
    return { ...supplier, offers: bySupplier.get(supplier.id) ?? [] };
  });
}

export async function createManualSupplier(
  db: Db,
  ownerId: string,
  input: { name?: unknown; code?: unknown; phone?: unknown; city?: unknown; notes?: unknown },
): Promise<ManualSupplier> {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) : "";
  if (name.length < 2) {
    throw new HttpError(400, "VALIDATION_ERROR", "Nama pemasok wajib diisi (minimal 2 karakter).");
  }
  const existing = await db.query("select code from suppliers where owner_id = $1", [ownerId]);
  const taken = new Set(existing.rows.map((r) => String(r.code).toUpperCase()));
  let code: string;
  if (typeof input.code === "string" && input.code.trim()) {
    code = normalizeCode(input.code);
    if (taken.has(code)) {
      throw new HttpError(409, "SUPPLIER_CODE_TAKEN", `Kode pemasok ${code} sudah dipakai.`);
    }
  } else {
    // Kode otomatis: huruf awal tiap kata nama, unik per pemilik.
    const initials = name
      .split(/\s+/)
      .map((w) => w.replace(/[^A-Za-z0-9]/g, ""))
      .filter(Boolean)
      .map((w) => w[0].toUpperCase())
      .join("")
      .slice(0, 4) || "PM";
    code = initials;
    let n = 1;
    while (taken.has(code) && n < 100) {
      code = `${initials}${n}`.slice(0, 8);
      n++;
    }
  }
  const phone = typeof input.phone === "string" ? input.phone.trim().slice(0, 30) || null : null;
  const city = typeof input.city === "string" ? input.city.trim().slice(0, 60) || null : null;
  const notes = typeof input.notes === "string" ? input.notes.trim().slice(0, 240) || null : null;
  const res = await db.query(
    `insert into suppliers (id, owner_id, code, name, phone, city, notes)
     values ($1,$2,$3,$4,$5,$6,$7) returning *`,
    [crypto.randomUUID(), ownerId, code, name, phone, city, notes],
  );
  return mapSupplier(res.rows[0]);
}

export async function updateManualSupplier(
  db: Db,
  ownerId: string,
  id: string,
  input: { name?: unknown; active?: unknown; phone?: unknown; city?: unknown; notes?: unknown },
): Promise<ManualSupplier> {
  const current = await db.query("select * from suppliers where id = $1 and owner_id = $2", [id, ownerId]);
  if (current.rows.length === 0) {
    throw new HttpError(404, "SUPPLIER_NOT_FOUND", "Pemasok tidak ditemukan.");
  }
  const row = current.rows[0];
  const name = typeof input.name === "string" && input.name.trim() ? input.name.trim().slice(0, 80) : row.name;
  const active = typeof input.active === "boolean" ? input.active : Boolean(row.active);
  const phone = typeof input.phone === "string" ? input.phone.trim().slice(0, 30) || null : row.phone;
  const city = typeof input.city === "string" ? input.city.trim().slice(0, 60) || null : row.city;
  const notes = typeof input.notes === "string" ? input.notes.trim().slice(0, 240) || null : row.notes;
  const res = await db.query(
    `update suppliers set name = $1, active = $2, phone = $3, city = $4, notes = $5
     where id = $6 and owner_id = $7 returning *`,
    [name, active, phone, city, notes, id, ownerId],
  );
  return mapSupplier(res.rows[0]);
}

export async function deleteManualSupplier(db: Db, ownerId: string, id: string): Promise<void> {
  const res = await db.query("delete from suppliers where id = $1 and owner_id = $2", [id, ownerId]);
  if (res.affectedRows === 0) {
    throw new HttpError(404, "SUPPLIER_NOT_FOUND", "Pemasok tidak ditemukan.");
  }
}

export async function upsertManualOffer(
  db: Db,
  ownerId: string,
  supplierId: string,
  input: { sku?: unknown; unit_price_idr?: unknown; moq?: unknown; lead_time_days?: unknown; stock_available?: unknown },
): Promise<ManualOffer> {
  const supplier = await db.query("select id from suppliers where id = $1 and owner_id = $2", [supplierId, ownerId]);
  if (supplier.rows.length === 0) {
    throw new HttpError(404, "SUPPLIER_NOT_FOUND", "Pemasok tidak ditemukan.");
  }
  const sku = typeof input.sku === "string" ? input.sku.trim().toUpperCase() : "";
  if (!sku) throw new HttpError(400, "VALIDATION_ERROR", "SKU wajib dipilih.");
  const product = await db.query("select sku from products where owner_id = $1 and sku = $2", [ownerId, sku]);
  if (product.rows.length === 0) {
    throw new HttpError(400, "SKU_NOT_FOUND", `SKU ${sku} tidak ada di toko ini.`);
  }
  const num = (v: unknown, name: string, min: number, max: number, integer = true): number => {
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
      throw new HttpError(400, "VALIDATION_ERROR", `${name} harus angka ${min}–${max}.`);
    }
    return n;
  };
  const price = num(input.unit_price_idr, "Harga", 1, 1_000_000_000);
  const moq = num(input.moq ?? 1, "MOQ", 1, 100000);
  const lead = num(input.lead_time_days ?? 2, "Lead time", 1, 14);
  const stock = num(input.stock_available ?? 0, "Stok", 0, 1_000_000);
  const res = await db.query(
    `insert into supplier_offers (id, owner_id, supplier_id, sku, unit_price_idr, moq, lead_time_days, stock_available)
     values ($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict (owner_id, supplier_id, sku) do update set
       unit_price_idr = excluded.unit_price_idr, moq = excluded.moq,
       lead_time_days = excluded.lead_time_days, stock_available = excluded.stock_available, active = true
     returning *`,
    [crypto.randomUUID(), ownerId, supplierId, sku, price, moq, lead, stock],
  );
  return mapOffer(res.rows[0]);
}

export async function deleteManualOffer(db: Db, ownerId: string, supplierId: string, sku: string): Promise<void> {
  const res = await db.query(
    "delete from supplier_offers where owner_id = $1 and supplier_id = $2 and sku = $3",
    [ownerId, supplierId, sku.trim().toUpperCase()],
  );
  if (res.affectedRows === 0) {
    throw new HttpError(404, "OFFER_NOT_FOUND", "Penawaran tidak ditemukan.");
  }
}

function manualOffers(suppliers: ManualSupplierWithOffers[]): CatalogOffer[] {
  const out: CatalogOffer[] = [];
  for (const supplier of suppliers) {
    if (!supplier.active) continue;
    for (const offer of supplier.offers) {
      out.push({
        sku: offer.sku,
        supplier_id: supplier.code,
        supplier_name: supplier.name,
        unit_price_idr: offer.unit_price_idr,
        moq: offer.moq,
        lead_time_days: offer.lead_time_days,
        stock_available: offer.stock_available,
      });
    }
  }
  return out;
}

/**
 * Klien katalog gabungan: katalog bawaan (HTTP Supplier Hub / tertanam) + pemasok manual milik toko.
 * Pemesanan ke pemasok manual menghasilkan konfirmasi lokal (tanpa Supplier Hub).
 */
export class MergedSupplierClient implements SupplierClient {
  mode: "http" | "embedded";
  constructor(
    private db: Db,
    private ownerId: string,
    private base: SupplierClient,
  ) {
    this.mode = base.mode;
  }

  private async manual(): Promise<{ suppliers: ManualSupplierWithOffers[]; offers: CatalogOffer[] }> {
    const suppliers = await listManualSuppliers(this.db, this.ownerId);
    return { suppliers, offers: manualOffers(suppliers) };
  }

  async getAllOffers(): Promise<CatalogOffer[]> {
    const [baseOffers, manual] = await Promise.all([this.base.getAllOffers(), this.manual()]);
    return [...baseOffers, ...manual.offers];
  }

  async getOffers(sku: string): Promise<import("../analytics").Offer[]> {
    const [baseOffers, manual] = await Promise.all([this.base.getOffers(sku), this.manual()]);
    const fromManual = manual.offers
      .filter((o) => o.sku === sku)
      .map((o) => ({
        sku: o.sku,
        supplier_id: o.supplier_id,
        supplier_name: o.supplier_name,
        unit_price_idr: Number(o.unit_price_idr),
        moq: Number(o.moq),
        lead_time_days: Number(o.lead_time_days),
        stock_available: Number(o.stock_available),
      }));
    return [...baseOffers, ...fromManual];
  }

  async createOrder(input: SupplierOrderInput): Promise<SupplierOrderConfirmation> {
    const manual = await listManualSuppliers(this.db, this.ownerId);
    const found = manual.find((s) => s.code.toUpperCase() === input.supplier_id.toUpperCase() && s.active);
    if (!found) return this.base.createOrder(input);
    const now = new Date();
    const ymd = now.toISOString().slice(0, 10).replace(/-/g, "");
    return {
      confirmation_no: `MAN-${ymd}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
      status: "ACCEPTED",
      accepted_at: now.toISOString(),
    };
  }
}
