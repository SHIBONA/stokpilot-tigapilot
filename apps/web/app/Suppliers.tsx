"use client";
import { useEffect, useState } from "react";
import { api, demo, money } from "./model";

type Offer = {
  id: string;
  supplier_id: string;
  sku: string;
  unit_price_idr: number;
  moq: number;
  lead_time_days: number;
  stock_available: number;
};
type Supplier = {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  city: string | null;
  notes: string | null;
  active: boolean;
  created_at: string;
  offers: Offer[];
};
type Product = { sku: string; name: string };

export function Suppliers() {
  const [suppliers, setSuppliers] = useState<Supplier[]>();
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: "", code: "", phone: "", city: "" });
  const [offerFor, setOfferFor] = useState<string | null>(null);
  const [offer, setOffer] = useState({ sku: "", unit_price_idr: "", moq: "1", lead_time_days: "2", stock_available: "100" });

  async function load() {
    try {
      const data = await api("/api/suppliers");
      setSuppliers(data.suppliers);
      setProducts(data.products ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat pemasok.");
    }
  }
  useEffect(() => {
    if (!demo) load();
  }, []);
  if (demo) {
    return (
      <>
        <div className="eyebrow">Katalog agen</div>
        <h1>Pemasok</h1>
        <section className="panel">
          <p className="muted">
            Tambah pemasok manual tersedia di mode live (server berjalan). Di
            mode simulasi/offline, katalog bawaan Supplier Hub yang dipakai.
          </p>
        </section>
      </>
    );
  }

  async function perform(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan.");
    } finally {
      setBusy(false);
    }
  }

  function addSupplier(e: React.FormEvent) {
    e.preventDefault();
    perform(async () => {
      await api("/api/suppliers", {
        name: form.name,
        code: form.code || undefined,
        phone: form.phone || undefined,
        city: form.city || undefined,
      });
      setForm({ name: "", code: "", phone: "", city: "" });
      await load();
    });
  }

  function addOffer(supplierId: string) {
    perform(async () => {
      await api("/api/suppliers", {
        supplier_id: supplierId,
        sku: offer.sku,
        unit_price_idr: Number(offer.unit_price_idr),
        moq: Number(offer.moq),
        lead_time_days: Number(offer.lead_time_days),
        stock_available: Number(offer.stock_available),
      });
      setOfferFor(null);
      setOffer({ sku: "", unit_price_idr: "", moq: "1", lead_time_days: "2", stock_available: "100" });
      await load();
    });
  }

  return (
    <>
      <div className="row">
        <div>
          <div className="eyebrow">Katalog agen</div>
          <h1>Pemasok</h1>
        </div>
      </div>
      <p className="muted">
        Pemasok bawaan (Supplier Hub) selalu dipakai. Tambahkan pemasok langganan
        Anda sendiri beserta harga, MOQ, dan lead time — agen akan membandingkannya
        saat menyusun rencana restock.
      </p>
      {error && (
        <section role="alert" className="panel">
          {error}
        </section>
      )}

      <form className="panel" onSubmit={addSupplier}>
        <h2>Tambah pemasok</h2>
        <div className="fields">
          <label>
            Nama pemasok
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Toko Grosir Sumber Rezeki"
            />
          </label>
          <label>
            Kode (opsional)
            <input
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              placeholder="SR"
              maxLength={8}
            />
          </label>
        </div>
        <div className="fields">
          <label>
            Telepon (opsional)
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="0812…"
            />
          </label>
          <label>
            Kota (opsional)
            <input
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              placeholder="Bogor"
            />
          </label>
        </div>
        <div className="actions">
          <button className="primary" disabled={busy || !form.name.trim()}>
            Simpan pemasok
          </button>
        </div>
      </form>

      {!suppliers ? (
        <p role="status">Memuat…</p>
      ) : suppliers.length === 0 ? (
        <section className="panel">
          <p className="muted">
            Belum ada pemasok manual. Katalog bawaan Supplier Hub tetap dipakai
            oleh agen sampai Anda menambahkan pemasok sendiri.
          </p>
        </section>
      ) : (
        suppliers.map((s) => (
          <section className="panel" key={s.id}>
            <div className="row">
              <div>
                <span className="tag">{s.code}</span>{" "}
                <h3 style={{ display: "inline", marginLeft: 8 }}>{s.name}</h3>
                {!s.active && <span className="tag FAILED">Nonaktif</span>}
              </div>
              <button
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    await api("/api/suppliers", { id: s.id, active: !s.active }, "PATCH");
                    await load();
                  })
                }
              >
                {s.active ? "Nonaktifkan" : "Aktifkan"}
              </button>
            </div>
            <p className="muted">
              {[s.city, s.phone].filter(Boolean).join(" · ") || "Tanpa kontak"}
            </p>
            {s.offers.length === 0 ? (
              <p className="muted">Belum ada penawaran.</p>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: "left" }}>SKU</th>
                    <th style={{ textAlign: "right" }}>Harga</th>
                    <th style={{ textAlign: "right" }}>MOQ</th>
                    <th style={{ textAlign: "right" }}>Lead (hari)</th>
                    <th style={{ textAlign: "right" }}>Stok</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {s.offers.map((o) => (
                    <tr key={o.id}>
                      <td>{o.sku}</td>
                      <td style={{ textAlign: "right" }}>{money(o.unit_price_idr)}</td>
                      <td style={{ textAlign: "right" }}>{o.moq}</td>
                      <td style={{ textAlign: "right" }}>{o.lead_time_days}</td>
                      <td style={{ textAlign: "right" }}>{o.stock_available}</td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          disabled={busy}
                          onClick={() =>
                            perform(async () => {
                              await api("/api/suppliers", { supplier_id: s.id, sku: o.sku }, "DELETE");
                              await load();
                            })
                          }
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {offerFor === s.id ? (
              <div className="fields" style={{ marginTop: 12 }}>
                <label>
                  SKU
                  <select
                    required
                    value={offer.sku}
                    onChange={(e) => setOffer({ ...offer, sku: e.target.value })}
                  >
                    <option value="">Pilih SKU…</option>
                    {products.map((p) => (
                      <option key={p.sku} value={p.sku}>
                        {p.sku} · {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Harga (Rp)
                  <input
                    type="number"
                    required
                    min={1}
                    value={offer.unit_price_idr}
                    onChange={(e) => setOffer({ ...offer, unit_price_idr: e.target.value })}
                  />
                </label>
                <label>
                  MOQ
                  <input
                    type="number"
                    min={1}
                    value={offer.moq}
                    onChange={(e) => setOffer({ ...offer, moq: e.target.value })}
                  />
                </label>
                <label>
                  Lead time (hari)
                  <input
                    type="number"
                    min={1}
                    max={14}
                    value={offer.lead_time_days}
                    onChange={(e) => setOffer({ ...offer, lead_time_days: e.target.value })}
                  />
                </label>
                <label>
                  Stok tersedia
                  <input
                    type="number"
                    min={0}
                    value={offer.stock_available}
                    onChange={(e) => setOffer({ ...offer, stock_available: e.target.value })}
                  />
                </label>
                <div className="actions" style={{ alignSelf: "end" }}>
                  <button className="primary" disabled={busy || !offer.sku || !offer.unit_price_idr} onClick={() => addOffer(s.id)}>
                    Simpan penawaran
                  </button>
                  <button type="button" disabled={busy} onClick={() => setOfferFor(null)}>
                    Batal
                  </button>
                </div>
              </div>
            ) : (
              <div className="actions">
                <button disabled={busy} onClick={() => setOfferFor(s.id)}>
                  Tambah penawaran
                </button>
              </div>
            )}
          </section>
        ))
      )}
    </>
  );
}
