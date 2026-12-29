# STATUS — Tim TigaPilot (StokPilot)

Diperbarui: 29 Desember 2026 (draf awal dari Ihsan). Perbarui setiap sync harian 20.00 WIB.

## Ringkasan status per area

| Area | PIC | Status | Bukti / catatan |
| :--- | :--- | :--- | :--- |
| Arsitektur, skema DB + RLS, loop agen, 8 tool, guardrail HITL | Ihsan | **Selesai (kode + tes)** | `supabase/migrations/0001_schema.sql`, `0002_rls.sql`, `apps/web/lib/agent/*`, `apps/web/tests/*` (50 tes lulus) |
| Integrasi LLM provider-agnostic (Gemini 2.5 Flash → Groq → gateway OpenAI-compatible Harouter 22 model), prompt v1.0, skema Zod | Ihsan | **Uji live Harouter lulus 29 Des**: 5 iterasi (7–18 dtk/langkah) → 3 PO Rp2.985.300 → disetujui → `SENT` (`SH-20261229-…`); uji deterministik dengan email Resend nyata juga lulus (3 email `delivered`); uji penuh di Netlify produksi lulus 2x (29 Des 2026) | `lib/agent/llm.ts`, `prompts.ts`, `schemas.ts`; 50 tes Vitest lulus; `.env.local` aktif memakai Harouter |
| Supplier Hub API + katalog | Ihsan | **Permanen di Netlify Function** `https://stokpilot-tigapilot.netlify.app/supplier-hub` (port kontrak FastAPI: `/health`, `/v1/offers`, `/v1/orders` + `X-API-Key`; 4 tes Vitest + 5 tes pytest lulus; uji live produksi konfirmasi `SH-20261229-…`); FastAPI `services/supplier-hub` tetap untuk lokal/Docker; Render **tertahan 402** | `apps/web/lib/supplier-hub/handler.ts`, `apps/web/netlify/functions/supplier-hub.mts`, `services/supplier-hub/*` |
| Resend + Discord webhook | Ihsan | **Resend selesai + uji live 29 Des**: 3 email PO `delivered` ke `ihsan.hailan06@gmail.com` dari `StokPilot <onboarding@resend.dev>`; Discord webhook opsional belum | `lib/agent/email.ts`; kunci *sending-access* `StokPilot App` tersimpan di `apps/web/.env.local` (tidak di-commit); login CLI full-access via OAuth (Windows Credential Manager) |
| Route API live (`/api/auth/*`, `/api/dashboard`, `/api/history`, `/api/agent/runs*`, `/api/approvals/*`, `/api/reports/*`) | Ihsan | **Selesai + smoke test HTTP lulus** | `apps/web/app/api/**`, `apps/web/scripts/smoke.mjs` |
| UI/UX semua layar, poster, video simulasi | Yaris | **Draf diterima** | `StokPilot-Yaris-Mandiri/Yaris` disalin ke `stokpilot/apps/web` + `stokpilot/design` |
| Integrasi UI mode `live` ke API tim | Ihsan/Yaris | **Terverifikasi di browser (Chromium/Playwright) 29 Des**: login demo → dashboard (6 kritis) → 3 PO draf → EDIT di bawah MOQ ditolak dengan pesan → Tolak beralasan → revisi BR05 12→9 → Setujui → SENT + laporan CSV/PDF → reload persisten → run kedua 0 PO → riwayat → logout; tanpa page error & tanpa overflow di 390×844 | Uji browser memakai Playwright lokal (skrip tidak di-commit); Yaris tetap perlu uji di perangkatnya |
| Dataset sintetis, mesin analitik, eval harness | Mikel | **Implementasi awal oleh Ihsan (dependency)**, menunggu review Mikel | `lib/seed.ts`, `lib/analytics/*`, `docs/ANALYTICS.md`, `data/seed/*` |
| 10 skenario eval + backtest dampak + `EVAL_RESULTS.md` | Mikel | **Belum** | Skenario S1–S10 sebagian sudah tertutup tes otomatis: `tests/analytics.test.ts`, `agent-flow.test.ts`, `agent-llm.test.ts` |
| Deployment Vercel + Supabase + Render | Mikel (Ihsan backup) | **NETLIFY LIVE 29 Des**: https://stokpilot-tigapilot.netlify.app (site `stokpilot-tigapilot`, tim Galaxy Games) + Postgres **Supabase** (`stokpilot`, `hyvzohwenvkyftfueemx`, `ap-southeast-1`; `0001_schema.sql` + `0002_rls.sql` diterapkan, RLS aktif semua tabel; akun demo via Supabase Auth Admin API) via `DATABASE_URL`; Supplier Hub permanen di Netlify Function `/supplier-hub`; Render tertahan 402 payment info | `netlify.toml`, `apps/web`, `.env.local` tidak di-commit; migrasi Neon via `bun run seed` (bukan Netlify DB: fitur DB ditolak 403 untuk akun Free); build Netlify memakai Bun (`bun.lock`, `BUN_VERSION=1.4.4`) |
| Proposal Teknis bagian B, C, D, G | Ihsan | **Draf lengkap** | `docs/proposal/bagian_B_C_D_G.md`, `referensi_ieee.md` (15 referensi terverifikasi) |
| Proposal bagian A, E, F, H, I + kompilasi PDF | Mikel | **Belum** | Data eval/dampak masih `[MENUNGGU DATA MIKEL]` |
| Surat Pernyataan Orisinalitas | Ihsan | **Draf isi lengkap**; tinggal pindah ke template resmi, meterai, tanda tangan | `docs/orisinalitas/draf_orisinalitas.md` |
| Naskah narasi video | Ihsan | **Selesai** | `docs/video/naskah_narasi.md` (rekaman final butuh versi produksi) |
| Catatan pembicara Pitch Deck | Ihsan | **Draf lengkap** | `docs/pitch-deck/narasi_pitch_deck.md` |
| Poster final + QR + video final | Yaris (+Mikel data) | **Draf poster & video simulasi ada**; QR menunggu URL produksi | `design/poster/`, `apps/web/public/Tur.mp4` |
| README 9 bagian | Mikel | **Draf awal oleh Ihsan** | `README.md` — finalisasi setelah URL deploy & data eval ada |
| Registrasi, bukti twibbon, unggah Dashboard | Ihsan | **Belum (di luar repo, butuh akun)** | Tenggat registrasi 4 Jan; unggah target 5 Jan 21.00 WIB |

## Yang sudah bisa dijalankan sekarang

```bash
cd stokpilot/apps/web
bun install
bun run seed -- --reset     # tulis data/seed + services/supplier-hub/catalog.json + isi DB lokal
bun run check               # tsc --noEmit
bun run test                # 50 tes Vitest (analitik, guardrail, loop, fallback LLM, HTTP Supplier Hub)
bun run build && bun run start -- -p 3187
node scripts/smoke.mjs      # smoke test HTTP end-to-end (terminal lain)

cd ../../services/supplier-hub && python -m venv .venv && .venv/Scripts/pip install -r requirements-dev.txt && .venv/Scripts/python -m pytest -q
```

## Blocker & langkah berikutnya

1. **Ihsan**: tambahkan metode pembayaran di **Render** (`dashboard.render.com/billing`) agar layanan `services/supplier-hub` bisa dibuat (CLI Render sudah login; workspace `Muhammad Ihsan Rafiqi Hailan's workspace`); opsional domain terverifikasi Resend (sekarang memakai `onboarding@resend.dev` → hanya boleh ke `ihsan.hailan06@gmail.com`); deploy Supabase/Vercel atau Netlify (butuh Postgres via `DATABASE_URL`/`NETLIFY_DB_URL`); selesaikan Orisinalitas di template resmi + tanda tangan/meterai; koordinasi unggah Dashboard. Gemini/Groq opsional bila ingin sesuai penyedia di panduan (kode sudah mendukung; `.env.local` aktif memakai Harouter).
2. **Mikel**: review `lib/analytics` & `lib/seed`; jalankan 10 skenario eval + backtest dampak → `docs/EVAL_RESULTS.md`; lengkapi Proposal A/E/F/H/I; deploy Vercel + Supabase + Render; finalisasi README.
3. **Yaris**: uji ulang UI mode live di perangkat sendiri (desktop 1280×720 & HP 390×844); perbarui tangkapan layar & rekam video final dari versi produksi (setelah deploy); finalisasi poster + QR setelah URL publik ada; jalankan ulang `bun run offline` bila ingin memperbarui `Buka.html`.
4. **Tim**: putuskan apakah Tailwind/shadcn (panduan) tetap ditinggalkan (UI Yaris memakai CSS kustom — sudah dicatat di `DECISIONS.md` dan Proposal D.4).
