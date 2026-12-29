# Supplier Hub — StokPilot (sandbox partner API)

Layanan FastAPI terpisah yang mensimulasikan API katalog pemasok grosir. Kontraknya nyata (HTTP + API key + idempotency), datanya **sintetis** (48 SKU, 8 kategori, 3 pemasok, 144 penawaran) dan dibaca dari `catalog.json` (dihasilkan `npm run seed` di `apps/web`).

## Menjalankan

```bash
python -m venv .venv
.venv/Scripts/pip install -r requirements-dev.txt     # Linux/macOS: .venv/bin/pip
.venv/Scripts/python -m pytest -q                     # 5 tes kontrak
$env:SUPPLIER_HUB_API_KEY="kunci-lokal"               # Linux/macOS: export SUPPLIER_HUB_API_KEY=...
.venv/Scripts/python -m uvicorn main:app --reload --port 8001
# atau: .venv/Scripts/python -m uvicorn main:app --reload --port 8001 --env-file .env.local
```

Docker: `docker build -t stokpilot-supplier-hub . && docker run -p 8001:8001 -e SUPPLIER_HUB_API_KEY=kunci-lokal stokpilot-supplier-hub`
Render: root directory `services/supplier-hub` (Dockerfile), env `SUPPLIER_HUB_API_KEY` (dan opsional `PORT`).

## Kontrak API

Semua `/v1/*` wajib header `X-API-Key` (default lokal bila env kosong: `stokpilot-dev-key`). `/health` terbuka.

| Method & path | Request | Respons |
| :--- | :--- | :--- |
| `GET /health` | — | `200 {"status":"ok","service":"supplier-hub","offers":144}` |
| `GET /v1/offers` | query opsional `sku` | `200 {"count": n, "offers":[{"sku","supplier_id","supplier_name","unit_price_idr","moq","lead_time_days","stock_available"}]}`; SKU tak dikenal → `count: 0` |
| `POST /v1/orders` | header `Idempotency-Key` (disarankan = `po_id`); body `{"po_id","supplier_id","items":[{"sku","qty","unit_price_idr"}]}` | `200 {"po_id","supplier_id","confirmation_no":"SH-YYYYMMDD-XXXXXX","status":"ACCEPTED","accepted_at","total_idr","idempotent_replay":false}` |

Aturan validasi pesanan: pemasok harus terdaftar (404), SKU harus ditawarkan pemasok tersebut (422), `qty ≥ MOQ` (422), `qty ≤ stock_available` saat itu (409), `unit_price_idr` harus sama dengan harga katalog (422). Stok berkurang saat order pertama diterima; permintaan dengan `Idempotency-Key` yang sama mengembalikan konfirmasi yang sama (`idempotent_replay: true`) tanpa mengurangi stok lagi.

## Pemakaian dari `apps/web`

`lib/agent/suppliers.ts` → `HttpSupplierClient`: `X-API-Key`, timeout 10 detik, retry 1× untuk error jaringan/5xx/429, lalu `SUPPLIER_HUB_UNAVAILABLE` dengan pesan jelas. Tanpa `SUPPLIER_HUB_URL`, aplikasi memakai `EmbeddedSupplierClient` dengan `catalog.json` yang sama (mode pengembangan lokal, konfirmasi berawalan `SIM-`).
