# Hasil Evaluasi StokPilot

Semua angka di dokumen ini berasal dari **simulasi data sintetis**, bukan dari warung sungguhan.

| Bagian | Status |
| :--- | :--- |
| Backtest dampak 14 hari | Selesai, 1 Januari 2027 |
| 10 skenario (S1–S10) dengan LLM | Belum dijalankan |
| Waktu menyusun rencana (3–5 penguji) | Belum diukur |

## Backtest dampak 14 hari

Penjualan 16–29 Desember 2026 diputar ulang hari demi hari untuk dua warung dengan stok awal, pemasok, hari pemesanan, dan anggaran yang sama. Ulangi dengan `cd apps/web && bun run backtest`.

### Target dan hasil

Target ditetapkan sebelum simulasi pertama dijalankan.

| Metrik | Target | Titik pesan statis | StokPilot | Tercapai |
| :--- | :--- | ---: | ---: | :--- |
| Hari stok habis (hari-produk, dari 672) | Lebih sedikit | 46 (6,8%) | **24 (3,6%)** | Ya, turun 48% |
| Nilai stok berlebih akhir | Tidak lebih tinggi | Rp0 | Rp0 | Ya, tetapi tidak ada selisih |
| Belanja terbesar per pemesanan | ≤ Rp3.000.000 | Rp2.944.700 | Rp2.996.000 | Ya |
| Pemakaian anggaran (dari Rp12.000.000) | Tanpa target | 66,3% | 74,8% | – |
| Total belanja | Tanpa target | Rp7.960.500 | Rp8.977.900 | – |
| Permintaan tak terpenuhi (dari 2.628 unit) | Tanpa target | 128 (4,9%) | 70 (2,7%) | – |

Satu hari-produk berarti satu barang tidak bisa memenuhi seluruh permintaan pada satu hari (48 barang × 14 hari = 672).

### Cara membaca hasil

- **Sebagian besar perbaikan berasal dari memesan lebih awal.** Bila titik pesan statis ikut memesan saat stok tinggal L+3 hari (aturan Waspada), hari stok habisnya turun dari 46 ke 29. Perhitungan jumlah dan pembaruan data harian menurunkannya lagi ke 24.
- **StokPilot berbelanja 12,8% lebih banyak** dalam periode ini. Stok habis berkurang karena barang dibeli lebih cepat, bukan karena lebih hemat.
- **Backtest ini tidak membuktikan StokPilot mengurangi stok berlebih.** Nilainya nol di kedua sisi karena stok awal hanya cukup untuk sekitar 10–15 hari.
- **Hasilnya bukan kebetulan satu data.** Pada 300 data acak (SEED 1–300), StokPilot lebih sedikit stok habis di 296. Mediannya 53 (statis), 37 (statis yang memesan lebih awal), dan 32 (StokPilot).

### Aturan simulasi

| Hal | Aturan |
| :--- | :--- |
| Data | SEED=42, 48 produk, tanggal akhir 2026-12-29 |
| Hari pemesanan | Hari ke-1, 4, 8, 11, pagi sebelum buka |
| Anggaran | Rp3.000.000 per pemesanan, sisa tidak dibawa ke pemesanan berikutnya |
| Stok awal | Stok dari data seed (6 Kritis, 2 Waspada, 40 Aman) |
| Titik pesan statis | ROP dan jumlah pesan (7 hari penjualan) dihitung sekali dari 28 hari sebelum simulasi, lalu tidak berubah. Pemasok termurah; barang yang paling cepat habis didahulukan; barang yang tidak muat anggaran dilewati |
| StokPilot | Mesin analitik yang sama dengan aplikasi (`docs/ANALYTICS.md`), horizon 7 hari, semua draf disetujui tanpa perubahan |
| Data yang dilihat | Hanya penjualan yang tercatat sampai kemarin. Permintaan yang tidak terpenuhi tidak tercatat |
| Kedatangan barang | Pagi hari, sesuai lead time pemasok |
| Stok berlebih | Stok akhir ditambah barang yang masih dikirim, di atas permintaan 14 hari yang sebenarnya, dikali harga modal |

### Keterbatasan

- Yang diuji adalah mesin analitik. LLM tidak ikut, sehingga hasil ini tidak mengukur kualitas keputusan LLM.
- Data tidak punya catatan stok tanggal 16 Desember, jadi stok tanggal 29 Desember dipakai sebagai stok awal.
- Stok habis naik di hari-hari terakhir pada kedua sisi (13 dan 9 barang di hari ke-14), karena stok awal banyak barang habis hampir bersamaan sementara anggaran terbatas.
- Stok pemasok dianggap selalu tersedia kembali, dan pola penjualan sintetis lebih teratur daripada warung sungguhan.
