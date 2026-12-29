# Daftar Referensi IEEE — Proposal Teknis StokPilot (Tim TigaPilot)

**Status:** Draf terverifikasi, 29 Desember 2026
**Untuk:** Bagian H Proposal Teknis (maks. 1 halaman) dan sitasi bernomor pada Bagian B–G
**Jumlah entri:** 15 (batas guidebook 10–15)
**Rentang tahun:** 15 dari 15 entri (100%) berada pada 2021–2026 (syarat minimum ≥60% terpenuhi)

> Catatan: seluruh entri di bawah sudah diverifikasi satu per satu pada 29 Desember 2026. Tidak ada DOI, URL, nama penulis, volume, atau nomor halaman yang dikarang. Metode verifikasi tercantum di bagian akhir dokumen ini.

---

## Daftar Referensi (Format IEEE)

[1] Kementerian Keuangan Republik Indonesia, Direktorat Jenderal Perbendaharaan, KPPN Curup, "UMKM Hebat, Perekonomian Nasional Meningkat," 4 Nov. 2024. [Online]. Available: https://djpb.kemenkeu.go.id/kppn/curup/id/data-publikasi/artikel/2885-umkm-hebat,-perekonomian-nasional-meningkat.html (accessed Dec. 29, 2026).

[2] Google, Temasek, and Bain & Company, "e-Conomy SEA 2025: From Digital Decade to AI Reality," Nov. 2025. [Online]. Available: https://services.google.com/fh/files/misc/indonesia_e_conomy_sea_2025_report.pdf (accessed Dec. 29, 2026).

[3] K. Sweeney, J. Riley, and Y. Duan, "Product variety in retail: the moderating influence of demand variability," *International Journal of Physical Distribution & Logistics Management*, vol. 52, no. 4, pp. 351–369, 2022, doi: 10.1108/IJPDLM-12-2020-0407.

[4] G. Avlijas, V. Vukanovic Dumanovic, and M. Radunovic, "Measuring the effects of automatic replenishment on product availability in retail stores," *Sustainability*, vol. 13, no. 3, art. no. 1391, 2021, doi: 10.3390/su13031391.

[5] M. J. Marzolf, J. W. Miller, and S. T. Peinkofer, "Retail & wholesale inventories: A literature review and path forward," *Journal of Business Logistics*, vol. 45, no. 1, art. no. e12367, 2024, doi: 10.1111/jbl.12367.

[6] R. Fildes, S. Ma, and S. Kolassa, "Retail forecasting: Research and practice," *International Journal of Forecasting*, vol. 38, no. 4, pp. 1283–1318, 2022, doi: 10.1016/j.ijforecast.2019.06.004.

[7] S. Yao et al., "ReAct: Synergizing reasoning and acting in language models," arXiv:2210.03629 [cs.CL], Oct. 2022. [Online]. Available: https://arxiv.org/abs/2210.03629

[8] T. Schick et al., "Toolformer: Language models can teach themselves to use tools," arXiv:2302.04761 [cs.CL], Feb. 2023. [Online]. Available: https://arxiv.org/abs/2302.04761

[9] L. Wang et al., "A survey on large language model based autonomous agents," *Frontiers of Computer Science*, vol. 18, no. 6, 2024, doi: 10.1007/s11704-024-40231-1.

[10] K. Greshake et al., "Not what you've signed up for: Compromising real-world LLM-integrated applications with indirect prompt injection," in *Proc. 16th ACM Workshop on Artificial Intelligence and Security (AISec '23)*, Copenhagen, Denmark, 2023, pp. 79–90, doi: 10.1145/3605764.3623985.

[11] X. Wu, L. Xiao, Y. Sun, J. Zhang, T. Ma, and L. He, "A survey of human-in-the-loop for machine learning," *Future Generation Computer Systems*, vol. 135, pp. 364–381, 2022, doi: 10.1016/j.future.2022.05.014.

[12] Google AI for Developers, "Function calling with the Gemini API," Gemini API Docs. [Online]. Available: https://ai.google.dev/gemini-api/docs/function-calling (accessed Dec. 29, 2026).

[13] Supabase, "Row level security," Supabase Docs. [Online]. Available: https://supabase.com/docs/guides/database/postgres/row-level-security (accessed Dec. 29, 2026).

[14] Vercel, "App Router," Next.js Docs. [Online]. Available: https://nextjs.org/docs/app (accessed Dec. 29, 2026).

[15] S. Ramírez, "FastAPI," FastAPI Documentation. [Online]. Available: https://fastapi.tiangolo.com/ (accessed Dec. 29, 2026).

---

## Pemetaan Sitasi ke Bagian Naskah

| Bagian | Sitasi yang dipakai | Klaim yang didukung |
| :--- | :--- | :--- |
| B. Latar Belakang Masalah | [1], [2], [3], [4], [5], [6], [7], [8], [9], [10], [11] | Kontribusi UMKM; pertumbuhan ekonomi digital; hubungan variabilitas permintaan–persediaan–*stockout*; dampak *replenishment* otomatis; literatur persediaan ritel; peramalan ritel; agen berbasis LLM dan *tool use*; risiko *prompt injection*; pentingnya kendali manusia |
| C. Solusi yang Ditawarkan | [7], [8], [9], [11] | Dasar konseptual *tool calling*, dekomposisi tugas, dan *human-in-the-loop* |
| D. Rancangan Teknis | [1], [5], [10], [11], [12], [13], [14], [15] | Tidak ada sitasi baru untuk fakta produk; [12]–[15] sumber dokumentasi resmi komponen; [10]–[11] dasar guardrail; [4], [6] dasar mesin analitik |
| G. Kesimpulan dan Saran | [1], [2], [3], [4] | Konteks dampak dan keberlanjutan |

---

## Verifikasi Referensi

**Tanggal akses dan verifikasi:** 29 Desember 2026 (WIB).

| No. | Jenis | Tahun | Metode verifikasi | Hasil |
| :---: | :--- | :---: | :--- | :--- |
| [1] | Artikel situs resmi Kemenkeu (mengutip data Kemenkop UKM) | 2024 | HTTP GET halaman (status 200) dan pembacaan isi halaman | Judul, tanggal 4 Nov. 2024, dan angka 64,2 juta UMKM, 61,07% PDB (Rp8.573,89 triliun), ±117 juta pekerja (97%), 60,4% investasi terbaca langsung di halaman |
| [2] | Laporan industri (Google, Temasek, Bain & Company) | 2025 | HTTP partial GET berkas PDF (status 206, `application/pdf`) dan pengecekan halaman resmi/blog Google | Berkas PDF Indonesia tersedia; angka GMV mendekati US$100 miliar (+14%), *e-commerce* US$71 miliar, transaksi *video commerce* +90% YoY (2,6 miliar transaksi) dari rilis resmi Google |
| [3] | Artikel jurnal (Emerald) | 2022 | Crossref REST API (`api.crossref.org/works/10.1108/IJPDLM-12-2020-0407`) | Penulis, judul, jurnal, vol. 52, no. 4, hlm. 351–369, tahun 2022 cocok |
| [4] | Artikel jurnal (MDPI) | 2021 | Crossref REST API (`api.crossref.org/works/10.3390/su13031391`) | Penulis, judul, jurnal, vol. 13, no. 3, artikel 1391, tahun 2021 cocok |
| [5] | Artikel jurnal (Wiley) | 2024 | Crossref REST API (`api.crossref.org/works/10.1111/jbl.12367`) | Penulis, judul, vol. 45, no. 1, artikel e12367; *published-print* Jan. 2024, *published-online* 20 Nov. 2023 |
| [6] | Artikel jurnal (Elsevier) | 2022 | Crossref REST API (`api.crossref.org/works/10.1016/j.ijforecast.2019.06.004`) | Penulis, judul, jurnal, vol. 38, no. 4, hlm. 1283–1318, tahun 2022 cocok |
| [7] | *Preprint* arXiv | 2022 | arXiv API (`export.arxiv.org/api/query?id_list=2210.03629`) | Penulis, judul, tanggal 6 Okt. 2022 cocok |
| [8] | *Preprint* arXiv | 2023 | arXiv API (`export.arxiv.org/api/query?id_list=2302.04761`) | Penulis, judul, tanggal 9 Feb. 2023 cocok |
| [9] | Artikel jurnal (Springer) | 2024 | Crossref REST API (`api.crossref.org/works/10.1007/s11704-024-40231-1`) | Penulis, judul, jurnal, vol. 18, no. 6, tahun 2024 cocok |
| [10] | Artikel konferensi (ACM) | 2023 | Crossref REST API (`api.crossref.org/works/10.1145/3605764.3623985`) | Penulis, judul, prosiding AISec '23, hlm. 79–90, tahun 2023 cocok |
| [11] | Artikel jurnal (Elsevier) | 2022 | Crossref REST API (`api.crossref.org/works/10.1016/j.future.2022.05.014`) dan arXiv API (`2108.00941`) | Penulis, judul, jurnal, vol. 135, hlm. 364–381, tahun 2022 cocok |
| [12] | Dokumentasi resmi | 2026 (akses) | HTTP GET (status 200) dan pembacaan halaman | Judul "Function calling with the Gemini API" dan isi halaman cocok |
| [13] | Dokumentasi resmi | 2026 (akses) | HTTP GET (status 200) dan pembacaan halaman | Judul "Row Level Security" dan isi halaman cocok |
| [14] | Dokumentasi resmi | 2026 (akses) | HTTP GET (status 200) dan pembacaan halaman | Judul "App Router" cocok |
| [15] | Dokumentasi resmi | 2026 (akses) | HTTP GET (status 200) dan pembacaan halaman | Halaman resmi FastAPI cocok; lisensi MIT tercantum di halaman |

### Komposisi

- Artikel jurnal/konferensi/*preprint*: 9 entri ([3]–[11]).
- Laporan resmi/artikel instansi: 2 entri ([1], [2]).
- Dokumentasi resmi perangkat lunak: 4 entri ([12]–[15]).
- Tahun terbit: 2021 (1), 2022 (4), 2023 (2), 2024 (3), 2025 (1), 2026 akses dokumentasi (4). Seluruhnya dalam rentang 2021–2026.

### Catatan Kejujuran Akademik

- [7] dan [8] adalah *preprint* arXiv, bukan artikel yang telah melalui *peer review*; keduanya dipakai untuk konsep *reasoning–acting* dan *tool use*, bukan sebagai klaim empiris produk.
- [1] mengutip data Kementerian Koperasi dan UKM; angka investasi 60,4% berasal dari data Semester I 2021. Sitasi ditulis sebagai "data Kementerian Koperasi dan UKM yang dikutip Kementerian Keuangan [1]" agar sumber asli tetap jelas.
- [2] memuat data proyeksi/estimasi laporan industri, bukan statistik resmi pemerintah.
- Dokumentasi daring ([12]–[15]) dapat berubah; akses dicantumkan sebagai 29 Desember 2026 dan perlu dicek ulang sebelum finalisasi 4 Januari 2027.
