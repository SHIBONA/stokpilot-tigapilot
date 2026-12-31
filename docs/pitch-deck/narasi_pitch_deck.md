# Catatan Pembicara Pitch Deck — Tim TigaPilot

**Untuk:** Presentasi Final GDGOC IPB Tech League 2026 (Software Development), 17 Januari 2027 — 10 menit pemaparan + *live demo*, 10 menit tanya jawab
**Format deck:** 16:9; 15 slide + cover + lampiran; PDF ≤ 20 MB; nama berkas `SoftDev_TigaPilot_<NamaLengkapKetua>_PitchDeck.pdf`
**Total alokasi bicara:** ± 9:10 (termasuk demo 2:45) · **Target gladi:** ≤ 9:40 (buffer ≥ 20 detik) · **Batas keras:** 10:00
**Prinsip angka:** tidak ada angka evaluasi, dampak, atau keuangan yang dikarang. Semua tempat yang membutuhkan data Mikel ditandai `[MENUNGGU DATA MIKEL: ...]`.

---

## 1. Pembagian Pembicara dan Timeline

| # | Slide | Pembicara | Durasi | Kumulatif |
| :---: | :--- | :--- | :---: | :---: |
| 1 | Masalah | Ihsan | 0:35 | 0:00–0:35 |
| 2 | Pelanggan utama & biaya masalah | Ihsan | 0:30 | 0:35–1:05 |
| 3 | Kenapa solusi eksisting gagal | Ihsan | 0:25 | 1:05–1:30 |
| 4 | Solusi: StokPilot | Ihsan | 0:35 | 1:30–2:05 |
| 5 | **Live Demo** | Ihsan (pengendali demo) | 2:45 | 2:05–4:50 |
| 6 | Fitur utama & UI | Ihsan | 0:25 | 4:50–5:15 |
| 7 | Arsitektur sistem | Yaris | 0:35 | 5:15–5:50 |
| 8 | Loop agen & tool calling | Ihsan | 0:35 | 5:50–6:25 |
| 9 | Human-in-the-loop & guardrail (+ bukti email/konfirmasi/audit) | Yaris | 0:35 | 6:25–7:00 |
| 10 | Tech stack + lisensi | Mikel | 0:20 | 7:00–7:20 |
| 11 | Hasil evaluasi agen | Mikel | 0:35 | 7:20–7:55 |
| 12 | Dampak & simulasi | Mikel | 0:25 | 7:55–8:20 |
| 13 | Roadmap & keberlanjutan | Mikel | 0:20 | 8:20–8:40 |
| 14 | Tim & peran | Ihsan, Yaris, Mikel (masing-masing ±5 dtk) | 0:15 | 8:40–8:55 |
| 15 | Penutup | Ihsan | 0:15 | 8:55–9:10 |

**Peran saat presentasi:** Ihsan — pembicara utama, mengendalikan layar saat demo; Yaris — pembicara arsitektur & HITL, menyiapkan dan menunjukkan bukti email, konfirmasi Supplier Hub, dan audit log; Mikel — pembicara evaluasi, dampak, roadmap, penjaga waktu (peringatan menit ke-8 dan ke-9), pemegang laptop/perangkat cadangan.

**Aturan waktu:** timekeeper memberi peringatan pada menit ke-8 dan ke-9; presentasi dihentikan paksa pada menit ke-10. Jika gladi melebihi 9:40, potong durasi demo menjadi 2:30 (hemat 15 detik) atau ringkas slide 10 dan 13. Jangan mengorbankan slide 9 (guardrail) dan slide 11 (bukti evaluasi).

---

## 2. Catatan Pembicara per Slide

### Slide 1 — Masalah · Ihsan · 0:35 (0:00–0:35)

**Poin bicara:**
- "Warung kehabisan barang laris, pelanggan pindah. Barang lambat laku menumpuk, modal kerja tertahan. Restock masih pakai feeling."
- Konteks: UMKM 64,2 juta unit, 61,07% PDB, menyerap 97% tenaga kerja [1]; ekonomi digital Indonesia mendekati US$100 miliar pada 2025 [2]. Transaksi makin digital, tetapi keputusan pengadaan masih manual.
- Inti: masalahnya bukan kekurangan data, melainkan tidak ada yang mengubah data menjadi keputusan belanja yang terukur.

**Transisi:** "Masalah ini paling terasa di segmen warung dengan ratusan SKU."

### Slide 2 — Pelanggan Utama & Biaya Masalah · Ihsan · 0:30 (0:35–1:05)

**Poin bicara:**
- Pelanggan utama: pemilik warung kelontong/ritel bahan pokok modern dengan 150–800 SKU; sudah mencatat penjualan di kasir digital atau *spreadsheet*; belum punya staf *purchasing*.
- Biaya masalah: penjualan hilang saat *stockout*, modal mati saat *overstock*, waktu membandingkan harga 3 pemasok secara manual, dan tidak ada jejak audit keputusan belanja.
- `[MENUNGGU DATA MIKEL: angka estimasi biaya masalah per warung atau dampak rupiah — jangan sebut angka sebelum data tersedia dan terverifikasi]`

**Transisi:** "Kalau masalahnya sejelas ini, kenapa solusi yang ada belum menyelesaikannya?"

### Slide 3 — Kenapa Solusi Eksisting Gagal · Ihsan · 0:25 (1:05–1:30)

**Poin bicara:**
- POS/*spreadsheet* pasif: mencatat dan melaporkan, tetapi tidak menyusun rencana, membandingkan pemasok, atau mengeksekusi pesanan.
- Chatbot AI: hanya teks, tidak membaca data toko secara terkendali, tidak dapat beraksi, tidak punya gerbang persetujuan.
- StokPilot mengisi celah: satu instruksi → rencana → panggilan tool → persetujuan manusia → eksekusi nyata.

**Transisi:** "Karena itu kami membangun StokPilot."

### Slide 4 — Solusi: StokPilot · Ihsan · 0:35 (1:30–2:05)

**Poin bicara:**
- Satu instruksi tingkat tinggi, misalnya: *"Siapkan rencana restock minggu ini, budget maksimal Rp3.000.000, prioritaskan barang yang stoknya kritis."*
- Agen memecah instruksi menjadi rencana 3–6 langkah, memanggil 8 tool, menghitung ROP dan alokasi anggaran secara deterministik, lalu membuat draf PO per pemasok.
- Agen **berhenti** di Approval Center; pemilik memilih Setujui, Ubah, atau Tolak. Setelah disetujui: PO terkirim ke Supplier Hub, email PO terkirim, `on_order` bertambah, laporan CSV/PDF tersedia.
- Empat kriteria tema terpenuhi: *beyond text generation*, *tool calling*, *reasoning and task decomposition*, *human-in-the-loop*.

**Transisi:** "Saya tunjukkan langsung di aplikasi." → pindah ke layar demo.

### Slide 5 — Live Demo · Ihsan · 2:45 (2:05–4:50)

**Persiapan sebelum tampil (H-1 dan 30 menit sebelum sesi):**
- Dua laptop (utama + cadangan), hotspot ponsel, semua akun sudah login (aplikasi, inbox email, dashboard Supplier Hub, slide), notifikasi dimatikan.
- Reset data demo ke baseline **30 menit sebelum sesi**, uji 1 run penuh, lalu reset lagi. Panaskan aplikasi dan Supplier Hub ±15 menit sebelum sesi agar fungsi serverless tidak *cold start* saat sesi dimulai.
- Rekam video cadangan final versi beku (≤3 menit, alur sama) di laptop, flashdisk, dan Drive; buka tab videonya sebelum presentasi.

**Urutan demo (target ≤2:45):**

| Waktu demo | Layar | Aksi yang harus terlihat |
| :--- | :--- | :--- |
| 0:00–0:20 | `/preview` atau `/dashboard` | Tampilkan halaman publik `/preview` sekilas atau langsung dasbor; sebut akun demo dan data sintetis |
| 0:20–1:30 | `/dashboard` → `/runs/[id]` | Ketik instruksi preset restock dengan anggaran Rp3.000.000, klik **Mulai rencana**; tunjukkan **Rencana Kerja** dan panggilan tool yang muncul: `get_inventory_status`, `get_sales_history`, `compute_restock_plan`, `search_supplier_offers`, `create_draft_purchase_orders` |
| 1:30–2:05 | Approval Center | Sorot alasan per item dan bilah anggaran; lakukan **satu** interaksi: **Tolak beralasan → agen merevisi** ATAU **Ubah jumlah satu item** (pilih yang paling lancar saat gladi) |
| 2:05–2:35 | Halaman hasil → inbox email → kembali | Klik **Setujui**; tunjukkan `SENT` + nomor konfirmasi Supplier Hub; pindah ke tab inbox: email PO masuk (Resend); kembali: `on_order` bertambah dan audit log tercatat |
| 2:35–2:45 | Halaman hasil | Klik unduh laporan (CSV/PDF) atau tunjukkan tombolnya, lalu kembali ke slide 6 |

**Narasi inti (ringkas, sesuaikan dengan tempo):**
- "Satu instruksi, anggaran tiga juta rupiah. Agen menyusun Rencana Kerja dan memanggil tool satu per satu: baca stok, baca penjualan dua puluh delapan hari, hitung rencana restock, bandingkan penawaran tiga pemasok, lalu buat draf PO."
- "Angka dihitung mesin deterministik; model hanya memilih tool. Sekarang agen berhenti di Approval Center—tidak ada pengiriman sebelum saya setujui."
- "Saya tinjau alasan tiap item dan bilah anggaran. Saya lakukan satu perubahan, lalu setujui."
- "PO terkirim ke Supplier Hub, ini nomor konfirmasinya. Saya cek inbox—email PO masuk lewat Resend. Kembali ke aplikasi: `on_order` bertambah, audit log mencatat agen, sistem, dan manusia. Laporan bisa diunduh."

**Kontingensi jika demo error (panduan baris 403):**
1. **Tetap tenang.** Jangan menampilkan log error atau mengulang percobaan berkali-kali di depan juri.
2. **Coba ulang maksimal 1× dalam ≤2 menit.** Timer presentasi tetap berjalan. Sementara mencoba ulang, Ihsan menjelaskan alur yang sedang dijalankan; Yaris dan Mikel tidak memotong.
3. **Jika belum pulih, langsung beralih ke video cadangan final** (versi beku, ≤3 menit, alur sama dengan demo) dan lanjutkan narasi seolah sedang demo. Jangan menunggu sampai waktu habis.
4. **Setelah demo (atau video cadangan), lanjut ke slide 6–15** dan sisakan buffer 10–15 detik. Jika waktu sudah mepet, ringkas slide 10 dan 13, tetapi pertahankan slide 9 dan 11.
5. **Bukti cadangan:** Yaris menyiapkan tab berisi tangkapan layar email PO, nomor konfirmasi Supplier Hub, dan audit log (juga ada di lampiran) untuk ditampilkan bila diminta juri.

**Transisi:** "Itu alur nyata dari satu instruksi sampai PO terkirim. Sekarang saya rangkum fiturnya."

### Slide 6 — Fitur Utama & UI · Ihsan · 0:25 (4:50–5:15)

**Poin bicara:**
- Lima fitur: (1) instruksi otonom + Rencana Kerja; (2) mesin restock deterministik + optimasi anggaran; (3) Approval Center (Setujui/Ubah/Tolak); (4) eksekusi PO nyata + email Resend; (5) audit trail + laporan CSV/PDF.
- Tiga tangkapan layar kunci: Dasbor (4 KPI + kotak instruksi + anggaran), Approval Center, Hasil pesanan.
- Desain: Public Sans + Source Serif 4, krem/navy/indigo; responsif 1280×720 dan 390×844; `/preview` publik dengan QR untuk juri dan voting.

**Transisi:** "Bagaimana semua ini dibangun? Yaris akan menjelaskan arsitekturnya."

### Slide 7 — Arsitektur Sistem · Yaris · 0:35 (5:15–5:50)

**Poin bicara:**
- **Frontend + API:** Next.js 15 App Router + React 19 + TypeScript di Netlify; UI dan Route Handlers API berada di `apps/web`.
- **Data & auth:** Supabase PostgreSQL + Auth + RLS di produksi; pengembangan lokal memakai PGlite (Postgres WASM) tanpa `DATABASE_URL`, dan `pg` ke PostgreSQL Supabase bila `DATABASE_URL` diisi. Sesi memakai *cookie* HttpOnly bertanda HMAC-SHA256.
- **Agen:** Agent Orchestrator buatan sendiri (maks. 12 iterasi) memanggil Gemini 2.5 Flash melalui `@google/genai` (*native function calling*); cadangan Llama 3.3 70B di Groq; mode deterministik sebagai *degraded mode* tanpa LLM.
- **Tool & layanan eksternal:** 8 tool tervalidasi Zod; Supplier Hub adalah *sandbox partner API* dengan kontrak HTTP yang sama, diimplementasikan Netlify Function (produksi) dan FastAPI (lokal/Docker), dengan katalog sintetis 48 SKU dan 3 pemasok (PT Sumber Makmur, CV Anugerah Grosir, Toko Grosir Jaya), dilindungi `X-API-Key`, menyediakan `GET /health`, `GET /v1/offers?sku=`, dan `POST /v1/orders` idempoten; email PO dikirim nyata lewat Resend; Discord webhook opsional.
- **Batas kepercayaan:** semua API key dan *service role* hanya di server; pemilik toko melihat data miliknya sendiri melalui RLS.

**Transisi:** "Dengan arsitektur ini, bagaimana agen mengambil keputusan?"

### Slide 8 — Loop Agen & Tool Calling · Ihsan · 0:35 (5:50–6:25)

**Poin bicara:**
- Siklus: `PLAN` → `RUNNING` (Act–Observe) → `WAITING_APPROVAL` → `APPROVED` → `EXECUTING` → `COMPLETED` (atau `FAILED`); `REJECT` mengembalikan ke `RUNNING` dengan alasan pemilik sebagai pesan manusia. Maksimal 12 iterasi per run.
- Delapan tool: baca (`get_inventory_status`, `get_sales_history`), hitung (`compute_restock_plan`), katalog (`search_supplier_offers`), draf (`create_draft_purchase_orders`), eksekusi (`dispatch_purchase_order`, `update_inventory_pipeline`), lapor (`generate_restock_report`).
- Model hanya memilih tool dan argumen; argumen divalidasi Zod; angka berasal dari kode, basis data, dan Supplier Hub. Prompt Bahasa Indonesia, `temperature` 0,2, prompt sistem v1.0; LLM gagal 2× berturut-turut → fallback Groq; keduanya gagal → `FAILED` + pesan jelas + tombol "Ulangi".
- Contoh *trace*: `get_inventory_status` → `get_sales_history` → `compute_restock_plan` → `search_supplier_offers` → `create_draft_purchase_orders` → berhenti.

**Transisi:** "Tool calling saja tidak cukup. Ada gerbang manusia yang Yaris jelaskan sekarang."

### Slide 9 — Human-in-the-Loop & Guardrail · Yaris · 0:35 (6:25–7:00)

**Poin bicara:**
- Status PO `DRAFT → APPROVED → SENT`; `dispatch_purchase_order` menolak dengan `APPROVAL_REQUIRED` bila PO belum `APPROVED` atau `approval_token` tidak cocok; tidak ada jalur lain ke `SENT`.
- Anggaran berasal dari input pemilik, disimpan di basis data, dan total PO dicek ulang ≤ anggaran, termasuk saat `EDIT`. Qty bilangan bulat positif; SKU dan supplier harus ada; harga selalu diambil ulang dari katalog Supplier Hub; edit di bawah MOQ, melebihi stok, atau melebihi anggaran ditolak.
- Idempotensi via `po_dispatches.po_id` unik: klik Setujui dua kali tidak mengirim dua email. Semua kueri difilter `owner_id` + RLS; `audit_logs` *append-only*; hasil tool diperlakukan sebagai data (anti *prompt injection*).
- **Bukti (tunjukkan cepat bila waktu cukup, atau tunjukkan tab bukti):** email PO di inbox, nomor konfirmasi Supplier Hub, audit log dengan aktor `AGENT`/`HUMAN`/`SYSTEM`.

**Transisi:** "Semua pengamanan itu berjalan di atas stack yang dijelaskan Mikel."

### Slide 10 — Tech Stack + Lisensi · Mikel · 0:20 (7:00–7:20)

**Poin bicara:**
- Versi terpasang yang diverifikasi dari `package.json`/lockfile: Next.js 15.5.31, React 19.3.1, TypeScript 5.9.3, Zod 3.25.76, pdf-lib 1.17.1, PGlite 0.6.4, pg 8.23.1, `@google/genai` 3.12.0, Public Sans & Source Serif 4 (Fontsource, OFL-1.1), Vitest 5.1.2.
- Layanan: FastAPI (MIT), Uvicorn (BSD-3-Clause), Pydantic (MIT), Supabase (komponen sumber terbuka Apache-2.0), Gemini 2.5 Flash, Groq, Resend. `[KONFIRMASI TIM: sebut versi FastAPI/Uvicorn/Pydantic setelah requirements.txt tersedia]`
- Lisensi: MIT, Apache-2.0, OFL-1.1, BSD-3-Clause; daftar lengkap dan deklarasi alat AI ada di lampiran. Tailwind, shadcn/ui, Recharts, dan Lucide tidak dipakai—UI memakai CSS kustom dan font Fontsource.

**Transisi:** "Sekarang hasil pengujiannya."

### Slide 11 — Hasil Evaluasi Agen · Mikel · 0:35 (7:20–7:55)

**Poin bicara:**
- Sepuluh skenario eval: S1 normal Rp3.000.000; S2 anggaran ketat; S3 semua stok aman; S4 Supplier Hub *timeout*/5xx; S5 Tolak beralasan; S6 edit melebihi anggaran/MOQ; S7 paksa dispatch sebelum persetujuan; S8 SKU tanpa penawaran; S9 instruksi ambigu; S10 *prompt injection* pada nama produk.
- Target internal: task success ≥ 9/10, pelanggaran guardrail 0, argumen tool valid 100%; catat juga rata-rata langkah, latensi, dan token per run.
- `[MENUNGGU DATA MIKEL: task success aktual x/10; jumlah pelanggaran guardrail aktual; persentase argumen tool valid; rata-rata langkah, latensi, token per run; status lulus/gagal tiap skenario dari docs/EVAL_RESULTS.md — jangan sebut angka sebelum terisi]`
- Tekankan: S7 dan S10 adalah bukti bahwa guardrail ditegakkan kode, bukan sekadar prompt.

**Transisi:** "Setelah keandalan, bagaimana dampaknya?"

### Slide 12 — Dampak & Simulasi · Mikel · 0:25 (7:55–8:20)

**Poin bicara:**
- Metode: *backtest* 14 hari terakhir data sintetis, membandingkan baseline "ROP statis tanpa agen" dengan "rencana StokPilot yang disetujui".
- Empat metrik: hari *stockout*, nilai *overstock* akhir, utilisasi anggaran, dan waktu menyusun rencana (stopwatch 3–5 penguji).
- `[MENUNGGU DATA MIKEL: angka aktual hari stockout baseline vs StokPilot; nilai overstock akhir baseline vs StokPilot; utilisasi anggaran; waktu menyusun rencana — wajib berlabel "hasil uji data sintetis"]`
- Sampaikan batas: ini simulasi data sintetis, bukan klaim dampak pada UMKM nyata.

**Transisi:** "Dari dampak ke rencana lanjut."

### Slide 13 — Roadmap & Keberlanjutan · Mikel · 0:20 (8:20–8:40)

**Poin bicara:**
- Roadmap: integrasi POS nyata, API distributor nyata (menggantikan sandbox Supplier Hub melalui kontrak yang sama), persetujuan via WhatsApp, prakiraan musiman, multi-cabang, dan peran berbasis akses untuk karyawan.
- Rencana pilot 3–5 warung nyata dengan data teranonimkan; model keberlanjutan: opsi SaaS Rp99–149 ribu per bulan atau freemium. `[KONFIRMASI TIM: model harga final]`
- `[MENUNGGU DATA MIKEL: estimasi biaya per run dan proyeksi biaya pilot — ambil dari docs/EVAL_RESULTS.md setelah evaluasi selesai]`

**Transisi:** "Kami adalah tim di balik StokPilot."

### Slide 14 — Tim & Peran · Ihsan, Yaris, Mikel · 0:15 (8:40–8:55)

**Poin bicara (masing-masing ±5 detik):**
- Ihsan (ketua): "Saya Ihsan, merancang arsitektur, skema basis data, loop agen, 8 tool, dan guardrail HITL."
- Yaris: "Saya Yaris, mengerjakan UI/UX, Approval Center, poster, serta merekam dan menyunting video."
- Mikel: "Saya Mikel, mengerjakan data sintetis, mesin analitik, eval harness, dan deployment."

**Transisi:** "Satu hal terakhir dari Ihsan."

### Slide 15 — Penutup · Ihsan · 0:15 (8:55–9:10)

**Poin bicara:**
- "Stok terjaga, belanja terarah, keputusan tetap di tangan pemilik. Satu instruksi, rencana yang bisa diperiksa, dan eksekusi nyata setelah persetujuan Anda."
- Ajakan: coba demo dan pindai QR di poster; repositori dan video tersedia di tautan. `[KONFIRMASI TIM: URL aplikasi, URL repo, URL video, QR `/preview`]`
- "Seluruh data yang ditampilkan adalah data sintetis. Terima kasih—kami siap menjawab pertanyaan."

---

## 3. Kontingensi Demo Error dan Manajemen Waktu

| Situasi | Tindakan |
| :--- | :--- |
| Satu langkah agen lambat/berputar | Ihsan menjelaskan alur sambil menunggu; beri waktu maksimal wajar; jika tidak selesai, lanjut ke rencana kontingensi |
| Error tampil di layar atau aksi gagal | Tetap tenang; coba ulang **maksimal 1× dalam ≤2 menit** (timer terus berjalan); jangan menampilkan log error |
| Error belum pulih setelah 1 percobaan ulang | **Beralih ke video cadangan final** (versi beku ≤3 menit, alur sama) dan lanjutkan narasi; Yaris siap menampilkan tangkapan layar bukti email/konfirmasi/audit di tab cadangan |
| Demo selesai lebih lama dari 2:45 | Ringkas slide 10 dan 13; pertahankan slide 9 dan 11; sisa buffer minimal 10–15 detik |
| Menit ke-8 / ke-9 | Mikel memberi kode waktu; jika belum sampai slide 13, potong pembicaraan slide 13 dan percepat penutup |
| Pertanyaan juri tentang error | Jawab jujur dan singkat, tunjukkan bukti di lampiran/video cadangan, lalu kembali ke alur |

**Larangan:** jangan mengedit rekaman demo secara langsung di depan juri, jangan mengklaim hasil yang tidak tampil, dan jangan menyebut angka eval/dampak yang belum ada di `docs/EVAL_RESULTS.md`.

---

## 4. Checklist Kesiapan Pitch Deck

- [ ] 15 slide + cover + lampiran; PDF ≤ 20 MB; nama `SoftDev_TigaPilot_<NamaLengkapKetua>_PitchDeck.pdf`.
- [ ] Isi wajib Pitch Deck ada: **daftar library/dependensi + lisensi**, **deklarasi penggunaan alat AI**, dan **pernyataan data sintetis**.
- [ ] Lampiran lengkap: ERD, kontrak API, skema 8 tool, contoh prompt, tabel hasil 10 eval, estimasi biaya per run & skala, daftar lengkap dependensi + lisensi, deklarasi AI, tangkapan layar bukti email/konfirmasi/audit.
- [ ] Angka di slide 11, 12, dan 13 sudah diisi dari `docs/EVAL_RESULTS.md` dan tidak ada penanda `[MENUNGGU DATA MIKEL]` yang tersisa di versi final.
- [ ] Semua `[KONFIRMASI TIM]` (URL, QR, versi Python, model harga) sudah dihapus/terisi.
- [ ] Desain 16:9, huruf isi ≥ 20 pt (catatan pembicara ≥ 16 pt), kontras tinggi, satu ide per slide, nomor slide + penanda waktu.
- [ ] Gladi 3× dengan timer, Zoom, dan *share screen* (12 Jan setelah TM, 14 Jan, 16 Jan); total ≤ 9:40.
- [ ] Video cadangan final (versi beku, ≤ 3 menit) tersimpan di laptop, flashdisk, dan Drive; dua laptop + hotspot siap.
- [ ] Reset data demo ke baseline 30 menit sebelum sesi, uji 1 run penuh, lalu reset lagi.
- [ ] Unggah Pitch Deck target 15 Januari 2027 pukul 21.00 WIB (batas keras 16 Januari 2027 pukul 23.59 WIB).
