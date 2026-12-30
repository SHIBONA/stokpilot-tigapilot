import { beforeEach, describe, expect, it } from "vitest";
import { handleSupplierHub, resetSupplierHubState } from "../lib/supplier-hub/handler";
import { freshCatalog } from "./helpers";

const KEY = "kunci-uji-1234567890";
const BASE = "https://stokpilot-tigapilot.netlify.app";

beforeEach(() => {
  process.env.SUPPLIER_HUB_API_KEY = KEY;
});

function req(path: string, init: { method?: string; headers?: Record<string, string>; body?: unknown } = {}) {
  return new Request(`${BASE}/supplier-hub${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
}

async function call(path: string, init: Parameters<typeof req>[1] = {}) {
  const res = await handleSupplierHub(req(path, init));
  return { status: res.status, body: await res.json() };
}

describe("Supplier Hub Netlify Function (port FastAPI)", () => {
  beforeEach(() => resetSupplierHubState());

  it("health publik + /v1/* wajib X-API-Key", async () => {
    const health = await call("/health");
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: "ok", service: "supplier-hub", offers: 144 });
    expect((await call("/v1/offers")).status).toBe(401);
    expect((await call("/v1/offers", { headers: { "X-API-Key": "salah" } })).status).toBe(401);
  });

  it("mengembalikan seluruh penawaran (144) dan per SKU (3)", async () => {
    const all = await call("/v1/offers", { headers: { "X-API-Key": KEY } });
    expect(all.status).toBe(200);
    expect(all.body.count).toBe(144);
    expect(new Set(all.body.offers.map((o: any) => o.supplier_id))).toEqual(new Set(["SM", "AG", "GJ"]));
    const br05 = await call("/v1/offers?sku=BR05", { headers: { "X-API-Key": KEY } });
    expect(br05.body.count).toBe(3);
    expect(br05.body.offers.every((o: any) => o.sku === "BR05")).toBe(true);
    const none = await call("/v1/offers?sku=NOPE", { headers: { "X-API-Key": KEY } });
    expect(none.body).toEqual({ count: 0, offers: [] });
  });

  it("validasi pesanan sama dengan FastAPI dan idempoten per Idempotency-Key", async () => {
    const catalog = freshCatalog();
    const offer = catalog.offers.find((o: any) => o.sku === "MI01" && o.supplier_id === "SM");
    const okBody = { po_id: "po-1", supplier_id: "SM", items: [{ sku: "MI01", qty: offer.moq, unit_price_idr: offer.unit_price_idr }] };
    const headers = { "X-API-Key": KEY, "Idempotency-Key": "po-1" };

    const bad = async (body: unknown, status: number, detail?: RegExp) => {
      const res = await call("/v1/orders", { method: "POST", headers, body });
      expect(res.status).toBe(status);
      if (detail) expect(res.body.detail).toMatch(detail);
    };
    await bad({ ...okBody, supplier_id: "ZZ" }, 404, /tidak terdaftar/);
    await bad({ ...okBody, items: [{ sku: "NOPE", qty: 10, unit_price_idr: 3000 }] }, 422, /tidak ditawarkan/);
    await bad({ ...okBody, items: [{ ...okBody.items[0], qty: offer.moq - 1 }] }, 422, /MOQ/);
    await bad({ ...okBody, items: [{ ...okBody.items[0], qty: offer.stock_available + 1 }] }, 409, /tidak mencukupi/);
    await bad({ ...okBody, items: [{ ...okBody.items[0], unit_price_idr: offer.unit_price_idr + 1 }] }, 422, /tidak sesuai katalog/);
    await bad({ ...okBody, items: [okBody.items[0], okBody.items[0]] }, 422, /duplikat/);
    await bad({ ...okBody, items: [] }, 422, /items/);

    const first = await call("/v1/orders", { method: "POST", headers, body: okBody });
    expect(first.status).toBe(200);
    expect(first.body.confirmation_no).toMatch(/^SH-\d{8}-[0-9A-F]{6}$/);
    expect(first.body.idempotent_replay).toBe(false);
    const replay = await call("/v1/orders", { method: "POST", headers, body: okBody });
    expect(replay.status).toBe(200);
    expect(replay.body.confirmation_no).toBe(first.body.confirmation_no);
    expect(replay.body.idempotent_replay).toBe(true);

    const after = await call("/v1/offers?sku=MI01", { headers: { "X-API-Key": KEY } });
    const sm = after.body.offers.find((o: any) => o.supplier_id === "SM");
    expect(sm.stock_available).toBe(offer.stock_available - offer.moq);
  });

  it("path tak dikenal -> 404", async () => {
    expect((await call("/v1/nope", { headers: { "X-API-Key": KEY } })).status).toBe(404);
    expect((await call("/v1/offers", { method: "POST", headers: { "X-API-Key": KEY }, body: {} })).status).toBe(405);
  });
});
