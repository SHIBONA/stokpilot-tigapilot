# Draf Surat Pernyataan Orisinalitas Karya — Tim TigaPilot

**Status:** Draf, 29 Desember 2026 — belum ditandatangani dan belum dipindahkan ke template resmi
**PIC:** Ihsan (ketua tim)
**Nama berkas final:** `SoftDev_TigaPilot_<NamaLengkapKetua>_Orisinalitas.pdf` (PDF, maksimal 2 MB)
**Tenggat unggah:** 6 Januari 2027, 23.59 WIB (target internal 5 Januari 2027, 21.00 WIB)

---

## 0. Catatan Template Resmi

Pada 29 Desember 2026, kedua tautan template berikut dicoba dibuka secara otomatis:

- `https://ipb.link/orisinalitas-tech-league`
- `https://ipb.link/cover-proposal-tech-league`

Keduanya mengarah ke penampil Google Dokumen yang hanya menampilkan kerangka "MAKE A COPY!" tanpa isi naskah yang dapat dibaca tanpa login (versi peramban tidak didukung). **Isi template resmi tidak berhasil diambil secara otomatis.** Karena itu:

1. Template resmi **wajib diunduh manual**: buka `https://ipb.link/orisinalitas-tech-league` di peramban yang login Google, pilih **File → Make a copy** (atau **Salin template**), lalu unduh/ekspor sebagai DOCX/PDF.
2. Draf di bawah disusun dengan struktur bernomor agar mudah dipindahkan ke template. **Jika kalimat baku template resmi berbeda, kalimat template resmi yang dipakai**; draf ini menjadi sumber isi.
3. Jangan mengunggah draf ini sebelum semua penanda `[KONFIRMASI TIM: ...]` dihapus dan template resmi terisi lengkap.

---

## 1. Draf Isi Surat Pernyataan Orisinalitas

### SURAT PERNYATAAN ORISINALITAS KARYA

**GDGOC IPB Tech League 2026 — Cabang Software Development**
Tema: *"Agentic Era: Human-AI Collaboration in the Digital Economy"*

### A. Identitas Tim dan Karya

| Uraian | Keterangan |
| :--- | :--- |
| Nama tim | **TigaPilot** |
| Ketua tim | `[KONFIRMASI TIM: nama lengkap ketua sesuai pendaftaran]` |
| NIM/NISN ketua | `[KONFIRMASI TIM: NIM/NISN ketua sesuai pendaftaran]` |
| Institusi/program studi ketua | `[KONFIRMASI TIM: institusi & program studi ketua]` |
| Anggota 1 | `[KONFIRMASI TIM: nama lengkap, NIM/NISN, institusi — Yaris]` |
| Anggota 2 | `[KONFIRMASI TIM: nama lengkap, NIM/NISN, institusi — Mikel]` |
| Email/telepon kontak ketua | `[KONFIRMASI TIM: email dan nomor yang terdaftar di Dashboard Peserta]` |
| Judul karya | **StokPilot — Agen AI *Back-Office* untuk Restock UMKM Berbasis *Tool Calling* dan Kendali Manusia (*Human-in-the-Loop*)** |
| Jenis karya | Perangkat lunak web (aplikasi dan layanan pendukung) |

### B. Pernyataan Orisinalitas

Yang bertanda tangan di bawah ini, atas nama Tim **TigaPilot**, dengan ini menyatakan bahwa:

1. Karya berjudul **StokPilot** yang kami ikutkan dalam GDGOC IPB Tech League 2026 Cabang Software Development adalah **karya orisinal murni hasil kerja tim TigaPilot** (Ihsan, Yaris, dan Mikel), bukan hasil menyalin, menjiplak, atau mengakui karya pihak lain.
2. Karya ini **belum pernah diikutsertakan, dinilai, atau dimenangkan dalam kompetisi mana pun** dan tidak sedang diajukan pada kompetisi lain pada waktu yang sama.
3. Seluruh kutipan, data, pustaka, aset, font, dan komponen pihak ketiga yang digunakan telah dicantumkan sumbernya dan digunakan sesuai lisensinya; daftar dependensi dan lisensi tercantum pada Bagian E surat ini.
4. Karya ini disusun sesuai ketentuan orisinalitas dan aturan GDGOC IPB Tech League 2026. Apabila pernyataan ini terbukti tidak benar, kami bersedia menerima sanksi sesuai ketentuan panitia, termasuk diskualifikasi.

### C. Deklarasi Penggunaan Alat AI

Kami menyatakan secara jujur bahwa alat AI digunakan sebagai alat bantu pengembangan dan sebagai komponen produk, dengan rincian berikut.

> `[KONFIRMASI TIM: tabel di bawah memuat baris usulan. Centang baris yang BENAR-BENAR dipakai tim, hapus baris yang tidak dipakai, dan tambahkan alat lain yang terlewat. Kolom "Kegunaan nyata" dan "Bagian terdampak" wajib sesuai pemakaian aktual. Jangan mencantumkan alat yang tidak dipakai.]`

| No. | Alat AI | Peran | Kegunaan nyata | Bagian yang terdampak | Status |
| :---: | :--- | :--- | :--- | :--- | :--- |
| 1 | **Google Gemini 2.5 Flash** (melalui API `@google/genai`) | Komponen AI di dalam produk (runtime) | Memilih tool berikutnya dan menyusun argumen melalui *native function calling*; seluruh angka dihitung kode deterministik, bukan oleh model | `apps/web` — loop agen, prompt, 8 tool | **Wajib dicantumkan** (bagian dari produk) |
| 2 | **Llama 3.3 70B via Groq** | Komponen AI di dalam produk (runtime, cadangan) | LLM cadangan saat Gemini gagal dua kali berturut-turut; tetap hanya memilih tool dan argumen | `apps/web` — loop agen | **Wajib dicantumkan** (bagian dari produk) |
| 3 | Google Gemini / Google AI Studio | Alat bantu pengembangan | `[KONFIRMASI TIM: dipakai/tidak — brainstorming, debugging, penjelasan API]` | `[KONFIRMASI TIM: kode/dokumentasi]` | `[KONFIRMASI TIM: centang bila dipakai]` |
| 4 | ChatGPT (OpenAI) | Alat bantu pengembangan | `[KONFIRMASI TIM: dipakai/tidak — brainstorming, debugging, penyuntingan bahasa]` | `[KONFIRMASI TIM: kode/dokumen]` | `[KONFIRMASI TIM: centang bila dipakai]` |
| 5 | Claude (Anthropic) | Alat bantu pengembangan | `[KONFIRMASI TIM: dipakai/tidak — telaah arsitektur, dokumentasi, penulisan]` | `[KONFIRMASI TIM: kode/proposal]` | `[KONFIRMASI TIM: centang bila dipakai]` |
| 6 | GitHub Copilot | Alat bantu pengembangan | `[KONFIRMASI TIM: dipakai/tidak — saran penyelesaian kode]` | `[KONFIRMASI TIM: kode]` | `[KONFIRMASI TIM: centang bila dipakai]` |
| 7 | OpenCode / agen koding AI | Alat bantu pengembangan | `[KONFIRMASI TIM: dipakai/tidak — scaffolding, debugging, penulisan dokumen]` | `[KONFIRMASI TIM: kode/docs]` | `[KONFIRMASI TIM: centang bila dipakai]` |
| 8 | Perplexity / alat pencarian AI | Alat bantu riset | `[KONFIRMASI TIM: dipakai/tidak — pencarian dan verifikasi referensi]` | `[KONFIRMASI TIM: proposal]` | `[KONFIRMASI TIM: centang bila dipakai]` |

**Pernyataan terkait penggunaan AI:**

- Alat AI hanya berfungsi sebagai alat bantu; seluruh keluaran kode, teks, dan keputusan teknis ditinjau, diuji, dan diverifikasi oleh anggota tim, dan tim bertanggung jawab penuh atas kebenaran serta orisinalitas karya.
- Tidak ada alat AI yang dicantumkan sebagai penulis atau kontributor resmi karya.
- Dalam produk, LLM hanya berwenang memilih tool dan menyusun argumen yang divalidasi Zod; angka stok, penjualan, harga, dan anggaran berasal dari basis data, mesin deterministik, dan API Supplier Hub. Aksi ireversibel (pengiriman PO dan email) hanya berjalan setelah persetujuan manusia dan lolos pemeriksaan `approval_token` di server.

### D. Deklarasi Data Sintetis dan Layanan Simulasi

1. **Seluruh data yang digunakan dalam aplikasi, tangkapan layar, poster, video, dan evaluasi adalah data sintetis** yang dihasilkan skrip *seed* deterministik (`SEED=42`): 24 SKU (6 kategori × 4 SKU: minuman; mi dan makanan instan; bumbu dan bahan masak; perawatan diri; kebersihan rumah; kebutuhan bayi), 60 hari riwayat penjualan, dan 3 pemasok fiktif (PT Sumber Makmur, CV Anugerah Grosir, Toko Grosir Jaya).
2. **Tidak ada data pribadi, data pelanggan, data keuangan, atau data pemasok nyata** yang diproses, disimpan, atau ditampilkan. Nama toko dan akun demo juga fiktif.
3. **Supplier Hub adalah *sandbox partner API***: layanan FastAPI terpisah dengan kontrak HTTP nyata (header `X-API-Key`, endpoint `GET /health`, `GET /v1/offers?sku=`, `POST /v1/orders` yang idempoten), tetapi katalog dan pesanannya sintetis. Pengiriman email PO melalui Resend adalah pengiriman nyata ke inbox tim bila `RESEND_API_KEY` diisi; tanpa kunci tersebut, mode lokal menjalankan simulasi yang ditandai jelas di antarmuka.
4. Seluruh materi lomba (proposal, poster, video, Pitch Deck) mencantumkan keterangan "data sintetis" atau "hasil uji data sintetis" pada bagian yang menampilkan angka.

### E. Daftar Dependensi *Open-Source* dan Lisensi

Diverifikasi pada 29 Desember 2026 dari `apps/web/package.json`, `apps/web/package-lock.json` (lockfile v3), `apps/web/node_modules/<paket>/package.json` beserta berkas `LICENSE` tiap paket, metadata PyPI, dan dokumentasi resmi.

| Komponen | Versi | Lisensi | Dasar verifikasi |
| :--- | :--- | :--- | :--- |
| Next.js | 15.5.31 | MIT | `node_modules/next/license.md` |
| React / React DOM | 19.3.1 / 19.3.1 | MIT | `node_modules/react/LICENSE`, `react-dom/LICENSE` |
| TypeScript | 5.9.3 | Apache-2.0 | `node_modules/typescript/LICENSE.txt` |
| Zod | 3.25.76 | MIT | `node_modules/zod/LICENSE` |
| pdf-lib | 1.17.1 | MIT | `node_modules/pdf-lib/LICENSE.md` |
| PGlite (`@electric-sql/pglite`) | 0.6.4 | Apache-2.0 | `node_modules/@electric-sql/pglite/LICENSE` |
| pg | 8.23.1 | MIT | `node_modules/pg/LICENSE` |
| `@google/genai` | 3.12.0 | Apache-2.0 | `node_modules/@google/genai/LICENSE` |
| Public Sans (font, via `@fontsource-variable/public-sans`) | 6.0.1 (paket) | SIL Open Font License 1.1 | `node_modules/@fontsource-variable/public-sans/LICENSE` |
| Source Serif 4 (font, via `@fontsource-variable/source-serif-4`) | 6.0.2 (paket) | SIL Open Font License 1.1 | `node_modules/@fontsource-variable/source-serif-4/LICENSE` |
| Vitest | 5.1.2 | MIT | `node_modules/vitest/package.json` & `LICENSE.md` |
| tsx | 4.23.16 | MIT | `node_modules/tsx/package.json` & `LICENSE` |
| esbuild | 0.28.2 | MIT | `node_modules/esbuild/package.json` & `LICENSE.md` |
| Prettier | 3.10.3 | MIT | `node_modules/prettier/package.json` & `LICENSE` |
| `@types/node`, `@types/pg`, `@types/react`, `@types/react-dom` | 26.6.12, 8.23.1, 19.3.4, 19.3.0 | MIT | `node_modules/@types/*/package.json` & `LICENSE` |
| FastAPI | `[KONFIRMASI TIM: versi di services/supplier-hub/requirements.txt]` | MIT | Metadata PyPI (`license_expression: MIT`) dan halaman dokumentasi resmi |
| Uvicorn | `[KONFIRMASI TIM: versi di services/supplier-hub/requirements.txt]` | BSD-3-Clause | Metadata PyPI (`license_expression: BSD-3-Clause`) |
| Pydantic | `[KONFIRMASI TIM: versi di services/supplier-hub/requirements.txt]` | MIT | Metadata PyPI (`license_expression: MIT`) |
| Supabase (PostgreSQL, Auth, RLS) | Layanan terkelola | Komponen sumber terbuka Supabase berlisensi Apache-2.0; penggunaan layanan tunduk pada ketentuan Supabase | Repositori resmi Supabase |
| Node.js (runtime) | 20+ (verifikasi lokal 22.19.0) | MIT | Situs resmi Node.js |
| Python (runtime `services/supplier-hub`) | 3.12 | PSF License | Situs resmi Python |

**Catatan penting:**

- **Tailwind CSS, shadcn/ui, Recharts, dan Lucide TIDAK dipakai** pada repositori aktual dan tidak boleh dicantumkan sebagai dependensi terpakai. Antarmuka memakai CSS kustom (`apps/web/app/style.css`) dan font lokal melalui Fontsource. Daftar di panduan awal (Tailwind MIT, shadcn/ui MIT, Recharts MIT, Lucide ISC) adalah asumsi yang tidak sesuai kode.
- Dependensi transitif mengikuti lisensi masing-masing paket yang tercatat di `package-lock.json`; inventaris lengkap dapat dilampirkan pada Pitch Deck dan README.
- Berkas `LICENSE` repositori memakai lisensi MIT dan README wajib memuat bagian *acknowledgments*; `[KONFIRMASI TIM: pastikan LICENSE dan README sudah memuat daftar lisensi yang sama dengan tabel ini]`.

### F. Pernyataan Tidak Ada Bagian dari Proyek Lama

Tidak ada bagian dari proyek lama, karya kompetisi sebelumnya, atau karya pihak lain yang digunakan dalam StokPilot. Seluruh modul—aplikasi web, layanan Supplier Hub, skema basis data dan RLS, mesin analitik, loop agen, delapan tool, guardrail, data sintetis, dokumentasi, poster, dan video—dikembangkan oleh tim TigaPilot untuk GDGOC IPB Tech League 2026 pada periode **7 Desember 2026 – 6 Januari 2027**. `[KONFIRMASI TIM: sesuaikan tanggal mulai pengembangan aktual bila berbeda]`

### G. Pernyataan Konsekuensi

Apabila di kemudian hari terbukti ada bagian karya yang bukan hasil kerja tim, pernah menang di kompetisi lain, melanggar hak kekayaan intelektual, atau pernyataan ini tidak benar, tim TigaPilot bersedia menerima sanksi sesuai ketentuan panitia GDGOC IPB Tech League 2026, termasuk pembatalan kemenangan dan diskualifikasi. Surat pernyataan ini berlaku untuk seluruh tahap kompetisi.

### H. Blok Tanda Tangan

> `[KONFIRMASI TIM: isi kota dan tanggal; gunakan 4 atau 5 Januari 2027]`

Dibuat di: `[KONFIRMASI TIM: kota]`
Tanggal: `[KONFIRMASI TIM: 4/5 Januari 2027]`

Yang membuat pernyataan,
**Ketua Tim TigaPilot**

| | |
| :--- | :--- |
| Meterai digital | `[tempel e-Meterai / meterai Rp10.000]` |
| Tanda tangan digital | `[tanda tangan basah digital atau tanda tangan elektronik tersertifikasi]` |
| Nama lengkap | `[KONFIRMASI TIM: nama lengkap ketua sesuai pendaftaran]` |
| NIM/NISN | `[KONFIRMASI TIM: NIM/NISN ketua]` |
| Institusi | `[KONFIRMASI TIM: institusi ketua]` |

Mengetahui,
Anggota Tim TigaPilot:

1. `[KONFIRMASI TIM: nama lengkap Yaris]` — `[KONFIRMASI TIM: tanda tangan]`
2. `[KONFIRMASI TIM: nama lengkap Mikel]` — `[KONFIRMASI TIM: tanda tangan]`

> Catatan: beberapa template hanya meminta tanda tangan ketua. Jika template resmi tidak menyediakan kolom anggota, hapus baris anggota di atas dan ikuti struktur template.

---

## 2. Checklist Penyerahan Surat Orisinalitas

- [ ] Template resmi diunduh manual dari `https://ipb.link/orisinalitas-tech-league` (akses otomatis 29 Des 2026 tidak berhasil mengambil isi).
- [ ] Isi draf dipindahkan ke template resmi; kalimat baku template resmi dipertahankan bila berbeda.
- [ ] Semua penanda `[KONFIRMASI TIM: ...]` sudah dihapus dan diisi.
- [ ] Identitas (nama lengkap, NIM/NISN, institusi, kontak) sama persis dengan data di Dashboard Peserta.
- [ ] Deklarasi alat AI sudah dikonfirmasi seluruh anggota: hanya alat yang benar-benar dipakai yang dicantumkan; Gemini 2.5 Flash dan Llama 3.3 70B via Groq tercantum sebagai komponen runtime produk.
- [ ] Deklarasi data sintetis dan sandbox Supplier Hub sudah sesuai (24 SKU, 60 hari, 3 pemasok, data sintetis, Resend nyata bila API key diisi).
- [ ] Daftar dependensi dan lisensi sama dengan `apps/web/package.json`, `package-lock.json`, `services/supplier-hub/requirements.txt`, dan README; Tailwind/shadcn/ui/Recharts/Lucide tidak tercantum sebagai dependensi terpakai.
- [ ] Versi FastAPI, Uvicorn, dan Pydantic sudah diisi dari `requirements.txt`.
- [ ] Pernyataan tidak ada bagian dari proyek lama sudah diisi dan tanggal pengembangan dikonfirmasi.
- [ ] Ditandatangani ketua dengan tanda tangan digital + meterai digital (e-Meterai) dan bertanggal 4–5 Januari 2027.
- [ ] Diekspor ke PDF, ukuran ≤ 2 MB, nama berkas `SoftDev_TigaPilot_<NamaLengkapKetua>_Orisinalitas.pdf`.
- [ ] Render PDF dicek di laptop dan ponsel (tanda tangan, meterai, dan tabel tidak terpotong).
- [ ] Diunggah ke Dashboard Peserta target 5 Januari 2027 pukul 21.00 WIB (batas keras 6 Januari 2027 pukul 23.59 WIB) dan salinan disimpan di folder `submission/`.
- [ ] Status unggahan diverifikasi ulang 6 Januari 2027 pukul 18.00 WIB.
