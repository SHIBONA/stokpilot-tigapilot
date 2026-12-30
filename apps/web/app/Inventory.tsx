"use client";
import { useEffect, useState } from "react";
import { api, demo, money } from "./model";

type Product = {
  id: string;
  sku: string;
  name: string;
  category: string;
  pack_size: number;
  on_hand: number;
  on_order: number;
  unit_cost_idr: number;
  lead_time_days: number;
  daily_sales_estimate: number | null;
  active: boolean;
};

type SalesSummary = {
  rows: number;
  products: number;
  first_sold_at: string | null;
  last_sold_at: string | null;
};

const emptyForm = {
  sku: "",
  name: "",
  category: "",
  pack_size: "1",
  on_hand: "0",
  on_order: "0",
  unit_cost_idr: "0",
  lead_time_days: "2",
  daily_sales_estimate: "",
};

export function Inventory() {
  const [products, setProducts] = useState<Product[]>();
  const [sales, setSales] = useState<SalesSummary>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<Product | null>(null);
  const [csv, setCsv] = useState("");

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

  async function load() {
    const data = await api("/api/inventory");
    setProducts(data.products ?? []);
    setSales(data.sales);
  }

  useEffect(() => {
    if (!demo) perform(load);
  }, []);

  if (demo) {
    return (
      <>
        <div className="eyebrow">Stok toko</div>
        <h1>Inventori</h1>
        <section className="panel">
          <p className="muted">
            Kelola produk, stok awal, dan riwayat penjualan tersedia di mode
            live (server berjalan). Di mode simulasi/offline, data toko memakai
            katalog bawaan.
          </p>
        </section>
      </>
    );
  }

  function startEdit(p: Product) {
    setEditing(p);
    setForm({
      sku: p.sku,
      name: p.name,
      category: p.category,
      pack_size: String(p.pack_size),
      on_hand: String(p.on_hand),
      on_order: String(p.on_order),
      unit_cost_idr: String(p.unit_cost_idr),
      lead_time_days: String(p.lead_time_days),
      daily_sales_estimate: p.daily_sales_estimate === null ? "" : String(p.daily_sales_estimate),
    });
    setNotice("");
    requestAnimationFrame(() => document.getElementById("product-form")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function resetForm() {
    setEditing(null);
    setForm(emptyForm);
  }

  function saveProduct(e: React.FormEvent) {
    e.preventDefault();
    perform(async () => {
      const payload = {
        name: form.name,
        category: form.category,
        pack_size: Number(form.pack_size),
        on_hand: Number(form.on_hand),
        on_order: Number(form.on_order || "0"),
        unit_cost_idr: Number(form.unit_cost_idr || "0"),
        lead_time_days: Number(form.lead_time_days || "2"),
        daily_sales_estimate: form.daily_sales_estimate === "" ? null : Number(form.daily_sales_estimate),
      };
      if (editing) {
        await api("/api/inventory", { id: editing.id, ...payload }, "PATCH");
        setNotice(`Produk ${editing.sku} diperbarui.`);
      } else {
        await api("/api/inventory", { sku: form.sku, ...payload });
        setNotice(`Produk ${form.sku.trim().toUpperCase()} ditambahkan.`);
      }
      resetForm();
      await load();
    });
  }

  function toggleActive(p: Product) {
    perform(async () => {
      await api("/api/inventory", { id: p.id, active: !p.active }, "PATCH");
      setNotice(`Produk ${p.sku} ${p.active ? "dinonaktifkan" : "diaktifkan"}.`);
      await load();
    });
  }

  async function readCsvFile(file: File | null) {
    if (!file) return;
    try {
      setCsv(await file.text());
      setError("");
    } catch {
      setError("Gagal membaca berkas CSV.");
    }
  }

  function importSales(e: React.FormEvent) {
    e.preventDefault();
    perform(async () => {
      const res = await api("/api/inventory/sales", { csv });
      setCsv("");
      setNotice(
        `Impor penjualan berhasil: ${res.imported_rows} baris (${res.aggregated_rows} baris unik, ${res.skus} SKU, ${res.from} s.d. ${res.to}).`,
      );
      await load();
    });
  }

  return (
    <>
      <div className="row">
        <div>
          <div className="eyebrow">Stok toko</div>
          <h1>Inventori</h1>
        </div>
      </div>
      <p className="muted">
        Tambahkan produk beserta stok awal, ubah stok hasil hitung fisik (stok
        opname), dan impor riwayat penjualan agar agen bisa menghitung kebutuhan
        restock. Setelah menambah produk baru, lengkapi penawaran pemasoknya di
        halaman <strong>Pemasok</strong>.
      </p>

      {error && (
        <section role="alert" className="panel">
          {error}
        </section>
      )}
      {notice && (
        <section role="status" className="panel">
          {notice}
        </section>
      )}

      <section className="panel">
        <h2>Riwayat penjualan</h2>
        {!sales ? (
          <p role="status">Memuat…</p>
        ) : sales.rows === 0 ? (
          <p className="muted">
            Belum ada riwayat penjualan. Agen memakai <em>estimasi penjualan harian</em>{" "}
            per produk bila diisi; produk tanpa penjualan dan tanpa estimasi dianggap
            Aman dan tidak direstock.
          </p>
        ) : (
          <p className="muted">
            {sales.rows.toLocaleString("id-ID")} baris penjualan untuk {sales.products} SKU
            {sales.first_sold_at && sales.last_sold_at
              ? ` (${sales.first_sold_at} s.d. ${sales.last_sold_at})`
              : ""}
            .
          </p>
        )}
      </section>

      <form className="panel" id="product-form" onSubmit={saveProduct}>
        <h2>{editing ? `Ubah produk ${editing.sku}` : "Tambah produk"}</h2>
        <div className="fields">
          <label>
            SKU
            <input
              required
              value={form.sku}
              disabled={!!editing}
              maxLength={24}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
              placeholder="BR05"
            />
          </label>
          <label>
            Nama produk
            <input
              required
              value={form.name}
              maxLength={100}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Beras 5 kg"
            />
          </label>
        </div>
        <div className="fields">
          <label>
            Kategori
            <input
              required
              value={form.category}
              maxLength={40}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              placeholder="Sembako"
            />
          </label>
          <label>
            Isi per pack
            <input
              required
              type="number"
              min={1}
              max={100000}
              value={form.pack_size}
              onChange={(e) => setForm({ ...form, pack_size: e.target.value })}
            />
          </label>
        </div>
        <div className="fields">
          <label>
            {editing ? "Stok saat ini" : "Stok awal"}
            <input
              required
              type="number"
              min={0}
              max={1000000}
              value={form.on_hand}
              onChange={(e) => setForm({ ...form, on_hand: e.target.value })}
            />
          </label>
          <label>
            Dalam pesanan (opsional)
            <input
              type="number"
              min={0}
              max={1000000}
              value={form.on_order}
              onChange={(e) => setForm({ ...form, on_order: e.target.value })}
            />
          </label>
        </div>
        <div className="fields">
          <label>
            Harga modal (Rp)
            <input
              required
              type="number"
              min={0}
              max={1000000000}
              value={form.unit_cost_idr}
              onChange={(e) => setForm({ ...form, unit_cost_idr: e.target.value })}
            />
          </label>
          <label>
            Lead time (hari)
            <input
              required
              type="number"
              min={1}
              max={14}
              value={form.lead_time_days}
              onChange={(e) => setForm({ ...form, lead_time_days: e.target.value })}
            />
          </label>
        </div>
        <div className="fields">
          <label>
            Estimasi penjualan harian (opsional)
            <input
              type="number"
              min={0}
              step="0.01"
              value={form.daily_sales_estimate}
              onChange={(e) => setForm({ ...form, daily_sales_estimate: e.target.value })}
              placeholder="mis. 3.5 — dipakai bila belum ada riwayat penjualan"
            />
          </label>
        </div>
        <div className="actions">
          <button
            className="primary"
            disabled={busy || !form.sku.trim() || !form.name.trim() || !form.category.trim()}
          >
            {editing ? "Simpan perubahan" : "Simpan produk"}
          </button>
          {editing && (
            <button type="button" disabled={busy} onClick={resetForm}>
              Batal
            </button>
          )}
        </div>
      </form>

      {!products ? (
        <p role="status">Memuat…</p>
      ) : products.length === 0 ? (
        <section className="panel">
          <p className="muted">Belum ada produk. Tambahkan produk pertama beserta stok awalnya.</p>
        </section>
      ) : (
        <section className="panel">
          <h2>Daftar produk</h2>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: "left" }}>SKU</th>
                  <th style={{ textAlign: "left" }}>Produk</th>
                  <th style={{ textAlign: "right" }}>Stok</th>
                  <th style={{ textAlign: "right" }}>Harga modal</th>
                  <th style={{ textAlign: "right" }}>Lead (hari)</th>
                  <th style={{ textAlign: "right" }}>Est. jual/hari</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id} style={p.active ? undefined : { opacity: 0.55 }}>
                    <td>
                      {p.sku} {!p.active && <span className="tag FAILED">Nonaktif</span>}
                    </td>
                    <td>
                      {p.name}
                      <br />
                      <small className="muted">
                        {p.category} · isi {p.pack_size}
                      </small>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      {p.on_hand.toLocaleString("id-ID")}
                      {p.on_order > 0 && (
                        <>
                          <br />
                          <small className="muted">+{p.on_order.toLocaleString("id-ID")} dalam pesanan</small>
                        </>
                      )}
                    </td>
                    <td style={{ textAlign: "right" }}>{money(p.unit_cost_idr)}</td>
                    <td style={{ textAlign: "right" }}>{p.lead_time_days}</td>
                    <td style={{ textAlign: "right" }}>
                      {p.daily_sales_estimate === null ? "—" : p.daily_sales_estimate.toLocaleString("id-ID")}
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <button type="button" disabled={busy} onClick={() => startEdit(p)}>
                        Ubah
                      </button>{" "}
                      <button type="button" disabled={busy} onClick={() => toggleActive(p)}>
                        {p.active ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <form className="panel" onSubmit={importSales}>
        <h2>Impor riwayat penjualan (CSV)</h2>
        <p className="muted">
          Format: <code>sold_at,sku,qty,unit_price_idr</code> — contoh{" "}
          <code>2026-12-01,BR05,3,72000</code>. Kolom <code>unit_price_idr</code> opsional
          (default harga modal). Impor ulang untuk SKU dan tanggal yang sama akan
          mengganti baris lama, bukan menggandakan.
        </p>
        <div className="fields">
          <label>
            Berkas CSV
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => readCsvFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>
        <label>
          Atau tempel isi CSV
          <textarea
            rows={4}
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            placeholder={"sold_at,sku,qty,unit_price_idr\n2026-12-01,BR05,3,72000"}
          />
        </label>
        <div className="actions">
          <button className="primary" disabled={busy || !csv.trim()}>
            Impor penjualan
          </button>
        </div>
      </form>
    </>
  );
}
