"""Uji kontrak Supplier Hub memakai FastAPI TestClient."""
import os

os.environ.setdefault("SUPPLIER_HUB_API_KEY", "kunci-uji-1234567890")

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

client = TestClient(main.app)
HEADERS = {"X-API-Key": "kunci-uji-1234567890"}


def first_offer():
    return main.CATALOG["offers"][0]


def test_health_tanpa_auth():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_offers_wajib_api_key():
    assert client.get("/v1/offers").status_code == 401
    assert client.get("/v1/offers", headers={"X-API-Key": "salah"}).status_code == 401


def test_offers_semua_dan_per_sku():
    semua = client.get("/v1/offers", headers=HEADERS).json()
    assert semua["count"] == 144
    assert {o["supplier_id"] for o in semua["offers"]} == {"SM", "AG", "GJ"}
    br05 = client.get("/v1/offers?sku=BR05", headers=HEADERS).json()
    assert br05["count"] == 3
    assert all(o["sku"] == "BR05" for o in br05["offers"])
    kosong = client.get("/v1/offers?sku=NOPE", headers=HEADERS).json()
    assert kosong == {"count": 0, "offers": []}


def test_order_valid_dan_idempoten():
    offer = main.CATALOG["offers"][10]
    body = {
        "po_id": "po-uji-1",
        "supplier_id": offer["supplier_id"],
        "items": [{"sku": offer["sku"], "qty": offer["moq"], "unit_price_idr": offer["unit_price_idr"]}],
    }
    before = main.STOCK[(offer["sku"], offer["supplier_id"])]
    pertama = client.post("/v1/orders", headers={**HEADERS, "Idempotency-Key": "po-uji-1"}, json=body)
    assert pertama.status_code == 200
    data = pertama.json()
    assert data["confirmation_no"].startswith("SH-")
    assert data["status"] == "ACCEPTED"
    assert data["idempotent_replay"] is False
    assert main.STOCK[(offer["sku"], offer["supplier_id"])] == before - offer["moq"]

    kedua = client.post("/v1/orders", headers={**HEADERS, "Idempotency-Key": "po-uji-1"}, json=body)
    assert kedua.status_code == 200
    assert kedua.json()["confirmation_no"] == data["confirmation_no"]
    assert kedua.json()["idempotent_replay"] is True
    # stok tidak berkurang dua kali
    assert main.STOCK[(offer["sku"], offer["supplier_id"])] == before - offer["moq"]


def test_order_ditolak_bila_melanggar_kontrak():
    offer = main.CATALOG["offers"][20]
    base = {
        "po_id": "po-uji-2",
        "supplier_id": offer["supplier_id"],
        "items": [{"sku": offer["sku"], "qty": offer["moq"], "unit_price_idr": offer["unit_price_idr"]}],
    }
    # tanpa API key
    assert client.post("/v1/orders", json=base).status_code == 401
    # di bawah MOQ
    if offer["moq"] > 1:
        body = {**base, "items": [{**base["items"][0], "qty": offer["moq"] - 1}]}
        assert client.post("/v1/orders", headers={**HEADERS, "Idempotency-Key": "x1"}, json=body).status_code == 422
    # harga tidak sesuai katalog
    body = {**base, "items": [{**base["items"][0], "unit_price_idr": offer["unit_price_idr"] + 1}]}
    assert client.post("/v1/orders", headers={**HEADERS, "Idempotency-Key": "x2"}, json=body).status_code == 422
    # pemasok tidak ada
    body = {**base, "supplier_id": "ZZ"}
    assert client.post("/v1/orders", headers={**HEADERS, "Idempotency-Key": "x3"}, json=body).status_code == 404
    # qty melebihi stok
    body = {
        **base,
        "items": [{**base["items"][0], "qty": offer["stock_available"] + 500}],
    }
    assert client.post("/v1/orders", headers={**HEADERS, "Idempotency-Key": "x4"}, json=body).status_code == 409
    # SKU bukan milik pemasok tersebut
    body = {
        **base,
        "supplier_id": "ZZ",
        "items": [{"sku": "NOPE", "qty": 1, "unit_price_idr": 1000}],
    }
    assert client.post("/v1/orders", headers={**HEADERS, "Idempotency-Key": "x5"}, json=body).status_code == 404
