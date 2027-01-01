# Mesin Analitik StokPilot (`lib/analytics/`)

Dokumen ini mencatat rumus, asumsi, dan interpretasi yang dipakai kode. **PIC panduan: Mikel** — implementasi awal ditulis Ihsan agar tool agen dapat diuji end-to-end; Mikel meninjau/menyesuaikan bila perlu.

## 1. Data & periode

- Penjualan harian dihitung dari tabel `sales` per SKU selama **28 hari terakhir** relatif terhadap tanggal penjualan terakhir (`as_of`). Hari tanpa penjualan tetap dihitung sebagai 0.
- `μ` = rata-rata harian; `σ` = simpangan baku **populasi** (dibagi N=28).
- `L` = `products.lead_time_days` (lead time baseline per SKU; pada seed = lead time pemasok termurah).
- `posisi_stok = on_hand + on_order`.
- `safety_stock = ceil(1,645 × σ × √L)` (tingkat layanan 95%).
- `ROP = ceil(μ × L + safety_stock)`.
- `hari_tutup = posisi_stok / μ` (tak hingga bila μ = 0).

## 2. Prioritas

- **Kritis**: `μ > 0` dan `posisi_stok ≤ ROP`.
- **Waspada**: bukan Kritis, `μ > 0`, dan `hari_tutup ≤ L + 3`.
- **Aman**: lainnya (termasuk SKU tanpa penjualan, μ = 0).

## 3. Kuantitas target & interpretasi panduan

`qty_target = ceil(μ × (L + horizon) + safety_stock − posisi_stok)`, `horizon` bawaan 7 hari; dibulatkan **ke atas** ke kelipatan `pack_size`, minimal `MOQ` baseline (MOQ penawaran termurah yang memiliki stok).

**Catatan interpretasi (keputusan 29 Des 2026):** panduan menulis "0 bila posisi_stok > ROP", tetapi juga mendefinisikan Waspada sebagai `posisi_stok > ROP` dengan `hari_tutup ≤ L+3` dan meminta Waspada ikut didanai setelah Kritis. Agar keduanya konsisten, `qty_target` dihitung untuk SKU **Kritis dan Waspada**; SKU **Aman** tidak menjadi kandidat (qty 0). Bila `qty_target ≤ 0` atau tidak ada penawaran pemasok, SKU dilewati dan alasannya dicatat di `skipped`.

## 4. Pemilihan pemasok (`selectSuppliersWithinBudget`)

Untuk tiap item, urut kandidat berdasarkan `unit_price_idr`, lalu `lead_time_days`:

1. Pilih penawaran **termurah** yang memenuhi `qty ≥ MOQ` dan `stock_available ≥ qty`.
2. Bila tidak ada: untuk tiap pemasok, hitung qty terdekat ke kebutuhan yang sanggup dipenuhinya (kelipatan `pack_size`, ≥ MOQ, ≤ stok), lalu pilih yang rasionya paling dekat ke kebutuhan; bila seri, yang termurah. Qty di bawah kebutuhan ditandai **parsial**; qty yang naik ke MOQ dicatat pada alasan item. Contoh: butuh 13, pemasok termurah tersisa 5 dan pemasok lain MOQ 24 → 24; bila MOQ-nya 1.000 → 5 (parsial).
3. Total belanja aktual dicek terhadap sisa anggaran. Bila melebihi, qty diturunkan per kelipatan `pack_size` sampai batas minimum (`ceil(MOQ/pack) × pack`). Bila tetap tidak cukup, item dilewati dengan alasan.
4. Harga yang dipakai pada PO selalu harga katalog Supplier Hub saat tool `create_draft_purchase_orders` dipanggil (bukan harga estimasi/teks LLM).

## 5. Revisi deterministik setelah penolakan (mode tanpa LLM)

- Item yang disebut dalam alasan (SKU atau kata pada nama barang; stopword diabaikan) diturunkan ±25% (`floor(ceil(0,75 × qty)/pack) × pack`), minimal MOQ.
- Bila alasan tidak menyebut barang, item dengan subtotal terbesar yang diturunkan.
- Item yang sudah berada di MOQ dihapus dari draf; bila tidak ada item tersisa, run selesai tanpa PO dan alasannya dicatat.
- Pada mode LLM, alasan penolakan dikirim sebagai pesan manusia dalam konteks keputusan berikutnya.

## 6. Hasil seed final (SEED=42, tanggal akhir 29 Des 2026)

- 48 SKU (8 kategori × 6), 5.615 baris penjualan 60 hari, 3 pemasok (PT Sumber Makmur, CV Anugerah Grosir, Toko Grosir Jaya), 144 penawaran.
- Baseline: **6 Kritis, 2 Waspada, 40 Aman**.
- Anggaran Rp3.000.000 → **8 item kandidat, 8 didanai** (estimasi Rp2.985.300), **3 PO** setelah pemilihan pemasok (PT Sumber Makmur, CV Anugerah Grosir, Toko Grosir Jaya), total aktual **Rp2.985.300** (99,5% anggaran). Tidak ada kandidat yang terbuang; MR02 (Waspada) otomatis diturunkan dari 20 → 10 pcs agar muat anggaran.
- Anggaran Rp300.000 → MI01 100 pcs (Rp300.000); item lain dilewati dengan alasan.
- Setelah run pertama disetujui (`on_order` bertambah), run kedua dengan anggaran yang sama menghasilkan **0 kandidat** → selesai "Semua stok aman. Tidak ada PO yang perlu dibuat."

Nilai-nilai ini berasal dari `bun run seed -- --reset` dan diuji di `apps/web/tests/analytics.test.ts` serta smoke test HTTP.
