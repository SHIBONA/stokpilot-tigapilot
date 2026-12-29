import { afterAll, beforeAll, describe, expect, it } from "vitest";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { HttpSupplierClient, SupplierHubError } from "../lib/agent/suppliers";
import { freshCatalog } from "./helpers";

describe("HttpSupplierClient ke Supplier Hub (FastAPI)", () => {
  let server: http.Server;
  let baseUrl = "";
  let mode: "ok" | "flaky" | "down" | "reject" = "ok";
  const calls: { url: string; apiKey: string | undefined; idempotency?: string; body?: any }[] = [];

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        calls.push({
          url: req.url || "",
          apiKey: req.headers["x-api-key"] as string | undefined,
          idempotency: req.headers["idempotency-key"] as string | undefined,
          body: raw ? JSON.parse(raw) : undefined,
        });
        if (req.url?.startsWith("/v1/offers")) {
          if (mode === "down") {
            res.writeHead(503, { "Content-Type": "application/json" }).end('{"detail":"tidur"}');
            return;
          }
          const catalog = freshCatalog();
          const sku = new URL(req.url, "http://x").searchParams.get("sku");
          const offers = sku ? catalog.offers.filter((o: any) => o.sku === sku) : catalog.offers;
          res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ count: offers.length, offers }));
          return;
        }
        if (req.url === "/v1/orders" && req.method === "POST") {
          if (mode === "reject") {
            res.writeHead(422, { "Content-Type": "application/json" }).end('{"detail":"stok habis"}');
            return;
          }
          const body = JSON.parse(raw);
          res.writeHead(200, { "Content-Type": "application/json" }).end(
            JSON.stringify({
              confirmation_no: `SH-${String(body.po_id).slice(0, 6).toUpperCase()}`,
              status: "ACCEPTED",
              accepted_at: "2026-12-29T10:00:00.000Z",
            }),
          );
          return;
        }
        res.writeHead(404).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("mengirim X-API-Key, mengambil semua penawaran & per SKU", async () => {
    calls.length = 0;
    mode = "ok";
    const client = new HttpSupplierClient(baseUrl, "kunci-rahasia", 5000);
    expect(client.mode).toBe("http");
    const all = await client.getAllOffers();
    expect(all).toHaveLength(144);
    const offers = await client.getOffers("BR05");
    expect(offers).toHaveLength(3);
    expect(offers[0]).toMatchObject({ supplier_id: expect.any(String), moq: expect.any(Number), stock_available: expect.any(Number) });
    expect(calls[0].apiKey).toBe("kunci-rahasia");
    expect(calls[0].url).toBe("/v1/offers");
    expect(calls[1].url).toBe("/v1/offers?sku=BR05");
  });

  it("retry 1× saat 5xx lalu sukses", async () => {
    calls.length = 0;
    let served = 0;
    const flaky = http.createServer((req, res) => {
      served++;
      calls.push({ url: req.url || "", apiKey: req.headers["x-api-key"] as string | undefined });
      if (served === 1) {
        res.writeHead(502).end("bad gateway");
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ count: 0, offers: [] }));
    });
    await new Promise<void>((resolve) => flaky.listen(0, "127.0.0.1", () => resolve()));
    const port = (flaky.address() as AddressInfo).port;
    try {
      const client = new HttpSupplierClient(`http://127.0.0.1:${port}`, "k", 5000);
      const offers = await client.getOffers("BR05");
      expect(offers).toEqual([]);
      expect(served).toBe(2);
    } finally {
      await new Promise<void>((resolve) => flaky.close(() => resolve()));
    }
  });

  it("5xx terus-menerus → SUPPLIER_HUB_UNAVAILABLE setelah 2 percobaan dengan pesan jelas", async () => {
    calls.length = 0;
    mode = "down";
    const client = new HttpSupplierClient(baseUrl, "k", 5000);
    await expect(client.getAllOffers()).rejects.toMatchObject({
      name: "SupplierHubError",
      code: "SUPPLIER_HUB_UNAVAILABLE",
    });
    expect(calls.length).toBe(2);
    try {
      await client.getOffers("BR05");
    } catch (error) {
      expect(error).toBeInstanceOf(SupplierHubError);
      expect((error as Error).message).toContain("setelah 1× percobaan ulang");
    }
    expect(calls.length).toBe(4);
  });

  it("4xx tidak di-retry dan dipetakan ke SUPPLIER_HUB_REJECTED", async () => {
    calls.length = 0;
    mode = "reject";
    const client = new HttpSupplierClient(baseUrl, "k", 5000);
    await expect(
      client.createOrder({ po_id: "po-1", supplier_id: "SM", items: [{ sku: "BR05", qty: 1, unit_price_idr: 70000 }] }),
    ).rejects.toMatchObject({ code: "SUPPLIER_HUB_REJECTED" });
    expect(calls.length).toBe(1);
  });

  it("createOrder mengirim Idempotency-Key = po_id dan mengembalikan nomor konfirmasi", async () => {
    calls.length = 0;
    mode = "ok";
    const client = new HttpSupplierClient(baseUrl, "k", 5000);
    const result = await client.createOrder({
      po_id: "abcd1234-0000-4000-8000-000000000000",
      supplier_id: "SM",
      items: [{ sku: "BR05", qty: 2, unit_price_idr: 70000 }],
    });
    expect(result.confirmation_no).toBe("SH-ABCD12");
    expect(result.status).toBe("ACCEPTED");
    expect(calls[0].idempotency).toBe("abcd1234-0000-4000-8000-000000000000");
    expect(calls[0].body.items).toHaveLength(1);
  });
});
