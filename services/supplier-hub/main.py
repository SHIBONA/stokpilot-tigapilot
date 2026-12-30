"""
StokPilot — Supplier Hub (sandbox partner API).

Layanan FastAPI terpisah untuk katalog supplier sintetis (48 SKU, 8 kategori, 3 supplier).
Kontrak:
  GET  /health                 -> {"status": "ok"}
  GET  /v1/offers[?sku=BR05]   -> {"count": n, "offers": [...]}            (header X-API-Key)
  POST /v1/orders              -> konfirmasi pesanan (idempoten per Idempotency-Key)
                                  body {"po_id","supplier_id","items":[{"sku","qty","unit_price_idr"}]}
Header wajib untuk /v1/*: X-API-Key = env SUPPLIER_HUB_API_KEY (default lokal: "stokpilot-dev-key").
"""
from __future__ import annotations

import json
import os
import secrets
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from typing import Dict, List, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from pydantic import BaseModel, Field

CATALOG_PATH = Path(os.environ.get("SUPPLIER_HUB_CATALOG", Path(__file__).with_name("catalog.json")))
API_KEY = os.environ.get("SUPPLIER_HUB_API_KEY", "")
if not API_KEY or len(API_KEY) < 16:
    raise RuntimeError("SUPPLIER_HUB_API_KEY wajib diisi (min 16 karakter); tidak ada default publik")

app = FastAPI(title="StokPilot Supplier Hub", version="1.0.0", docs_url="/docs")


def load_catalog() -> dict:
    with CATALOG_PATH.open(encoding="utf-8") as handle:
        return json.load(handle)


CATALOG = load_catalog()
SUPPLIERS = {item["id"]: item for item in CATALOG["suppliers"]}
# stok tersedia disimpan di memori proses; berkurang saat order diterima
STOCK: Dict[tuple, int] = {(o["sku"], o["supplier_id"]): int(o["stock_available"]) for o in CATALOG["offers"]}
ORDERS_BY_KEY: Dict[str, dict] = {}
LOCK = Lock()


def require_api_key(x_api_key: Optional[str] = Header(default=None, alias="X-API-Key")) -> None:
    if not x_api_key or not secrets.compare_digest(x_api_key, API_KEY):
        raise HTTPException(status_code=401, detail="API key tidak valid")


class OrderItem(BaseModel):
    sku: str = Field(min_length=1, max_length=24)
    qty: int = Field(gt=0, le=100000)
    unit_price_idr: int = Field(gt=0)


class OrderRequest(BaseModel):
    po_id: str = Field(min_length=1, max_length=64)
    supplier_id: str = Field(min_length=1, max_length=24)
    items: List[OrderItem] = Field(min_length=1, max_length=30)


def offer_for(sku: str, supplier_id: str) -> Optional[dict]:
    for offer in CATALOG["offers"]:
        if offer["sku"] == sku and offer["supplier_id"] == supplier_id:
            return offer
    return None


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "supplier-hub", "offers": len(CATALOG["offers"])}


@app.get("/v1/offers", dependencies=[Depends(require_api_key)])
def offers(sku: Optional[str] = Query(default=None, max_length=24)) -> dict:
    rows = [o for o in CATALOG["offers"] if sku is None or o["sku"] == sku]
    out = []
    for offer in rows:
        item = dict(offer)
        item["stock_available"] = STOCK.get((offer["sku"], offer["supplier_id"]), 0)
        out.append(item)
    return {"count": len(out), "offers": out}


@app.post("/v1/orders", dependencies=[Depends(require_api_key)])
def create_order(
    order: OrderRequest,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
) -> dict:
    key = idempotency_key or order.po_id
    with LOCK:
        if key in ORDERS_BY_KEY:
            replayed = dict(ORDERS_BY_KEY[key])
            replayed["idempotent_replay"] = True
            return replayed
        if order.supplier_id not in SUPPLIERS:
            raise HTTPException(status_code=404, detail=f"Pemasok {order.supplier_id} tidak terdaftar")
        seen_skus = set()
        for item in order.items:
            if item.sku in seen_skus:
                raise HTTPException(status_code=422, detail=f"SKU {item.sku} duplikat")
            seen_skus.add(item.sku)
            offer = offer_for(item.sku, order.supplier_id)
            if offer is None:
                raise HTTPException(
                    status_code=422,
                    detail=f"SKU {item.sku} tidak ditawarkan oleh {order.supplier_id}",
                )
            if item.qty < int(offer["moq"]):
                raise HTTPException(
                    status_code=422,
                    detail=f"Jumlah {item.sku} ({item.qty}) di bawah MOQ {offer['moq']}",
                )
            stock = STOCK.get((item.sku, order.supplier_id), 0)
            if item.qty > stock:
                raise HTTPException(
                    status_code=409,
                    detail=f"Stok {item.sku} tidak mencukupi (diminta {item.qty}, tersedia {stock})",
                )
            if item.unit_price_idr != int(offer["unit_price_idr"]):
                raise HTTPException(
                    status_code=422,
                    detail=f"Harga {item.sku} tidak sesuai katalog ({offer['unit_price_idr']})",
                )
        for item in order.items:
            STOCK[(item.sku, order.supplier_id)] -= item.qty
        now = datetime.now(timezone.utc)
        confirmation_no = f"SH-{now.strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"
        response = {
            "po_id": order.po_id,
            "supplier_id": order.supplier_id,
            "confirmation_no": confirmation_no,
            "status": "ACCEPTED",
            "accepted_at": now.isoformat().replace("+00:00", "Z"),
            "total_idr": sum(i.qty * i.unit_price_idr for i in order.items),
            "idempotent_replay": False,
        }
        ORDERS_BY_KEY[key] = response
        return response
