# Naskah Narasi Video Demonstrasi StokPilot

**Tim:** TigaPilot (Ihsan, Yaris, Mikel)
**Narator & aktor demo:** Ihsan · **Perekam & penyunting:** Yaris · **Pemeriksa skenario:** Mikel
**Target durasi:** 2:35–2:45 (naskah ini 2:40) · **Batas wajib guidebook:** 90–180 detik
**Format:** 1080p (minimal 720p), 30 fps, **satu take layar berkelanjutan**, narasi Bahasa Indonesia, data sintetis
**Tenggat unggah:** target 4 Januari 2027, 23.59 WIB; tautan YouTube *Unlisted* atau Google Drive *anyone with the link* aktif minimal hingga 19 Januari 2027, 23.59 WIB

> Catatan naskah: kolom "Perkiraan ucap" dihitung pada kecepatan 2,4 kata per detik (rentang wajar 2,2–2,6 kata/detik). Selisih antara durasi slot dan perkiraan ucap adalah ruang untuk jeda klik, animasi, dan perpindahan tab. Angka pasti hasil run (jumlah PO, nomor konfirmasi, jumlah `on_order`) mengikuti *seed* dan run final saat rekaman.

---

## 1. Tabel Naskah per Segmen

| Waktu | Durasi | Tampilan layar | Aksi yang harus terlihat | Narasi yang diucapkan | Perkiraan ucap |
| :--- | :---: | :--- | :--- | :--- | :---: |
| **0:00–0:12** | 12 dtk | Kartu judul + teks masalah di atas latar krem/navy; penanda "Data sintetis" | Judul "StokPilot" dan kalimat masalah muncul; tanpa rekaman stok nyata | "Warung kehabisan barang laris, sementara stok lambat menumpuk. Restock masih pakai feeling. StokPilot mengubah satu instruksi menjadi rencana belanja yang bisa Anda periksa dan setujui." | 25 kata · ±10,4 dtk |
| **0:12–0:30** | 18 dtk | `/login` → `/dashboard` | Klik **Masuk sebagai Akun Demo**; dasbor tampil: 4 KPI (SKU kritis, nilai stok, anggaran terakhir, status terakhir); ketik instruksi restock; anggaran terisi Rp3.000.000; klik **Mulai rencana** | "Saya masuk dengan Akun Demo. Ini dasbor Warung Kenanga: empat KPI, yaitu SKU kritis, nilai stok, anggaran terakhir, dan status terakhir. Saya tulis instruksi restock minggu ini dengan anggaran tiga juta rupiah, lalu klik Mulai rencana." | 36 kata · ±15,0 dtk |
| **0:30–1:05** | 35 dtk | `/runs/[id]` — status `RUNNING` | **Rencana Kerja** tampil 3–6 langkah; linimasa langkah bergulir: `PLAN`, lalu `TOOL_CALL`/`TOOL_RESULT` untuk `get_inventory_status`, `get_sales_history`, `compute_restock_plan`, `search_supplier_offers`, `create_draft_purchase_orders`; status berubah menjadi `WAITING_APPROVAL`; agen berhenti | "Rencana Kerja langsung tersusun: periksa stok, baca penjualan, hitung kebutuhan, bandingkan harga, lalu buat draf. Agen memanggil get_inventory_status untuk membaca stok, lalu get_sales_history untuk penjualan dua puluh delapan hari. compute_restock_plan menghitung kebutuhan dan mengalokasikan anggaran. search_supplier_offers membandingkan harga, MOQ, dan lead time dari tiga pemasok. Terakhir, create_draft_purchase_orders menyusun draf pesanan per pemasok, lengkap dengan token persetujuan. Semua angka dihitung mesin deterministik, bukan dikarang model bahasa. Di sini agen berhenti dan menunggu keputusan saya." | 73 kata · ±30,4 dtk |
| **1:05–1:30** | 25 dtk | `/runs/[id]` — **Approval Center** | 2–3 kartu draf PO per pemasok muncul (item, jumlah, harga, subtotal, alasan per item); sorot bilah anggaran; klik **Ubah**, ubah jumlah **satu** item, validasi dan bilah anggaran tetap sah; sorot tombol **Tolak** (tidak perlu diklik); klik **Setujui** / **Setujui perubahan** | "Di Approval Center, dua sampai tiga draf PO menunggu keputusan. Periksa alasan tiap item dan bilah anggaran. Saya klik Ubah, kurangi jumlah satu item, dan validasi langsung memastikan total tetap di bawah anggaran. Kalau draf kurang tepat, Tolak dengan alasan akan dikembalikan ke agen untuk revisi. Sekarang saya klik Setujui." | 50 kata · ±20,8 dtk |
| **1:30–1:55** | 25 dtk | `/runs/[id]` — `EXECUTING` → `COMPLETED`; pindah tab inbox email lalu kembali | Status PO menjadi `SENT`; tampil **nomor konfirmasi Supplier Hub** dan status email Resend; pindah ke tab inbox: **email PO masuk**; kembali ke aplikasi: `on_order` bertambah ("Stok masuk +qty") dan **audit log** mencatat aktor `AGENT`, `HUMAN`, `SYSTEM`; sebut `dispatch_purchase_order` dan `update_inventory_pipeline` | "Setelah disetujui, dispatch_purchase_order mengirim PO ke Supplier Hub dan email lewat Resend. Status berubah menjadi SENT dengan nomor konfirmasi Supplier Hub. Saya cek inbox: email PO masuk. Kembali ke aplikasi, update_inventory_pipeline menambah on_order, dan audit log mencatat aksi agen, sistem, dan manusia." | 42 kata · ±17,5 dtk |
| **1:55–2:10** | 15 dtk | Halaman hasil → `/history` → `/preview` | Klik **Unduh CSV** dan **Unduh PDF** (`generate_restock_report`); buka `/history`: filter status + audit log; buka `/preview`: halaman publik dengan QR dan video | "generate_restock_report menyusun laporan CSV dan PDF langsung dari basis data. Riwayat di /history menyimpan filter status dan jejak audit. Halaman /preview terbuka tanpa login, lengkap dengan QR dan video." | 29 kata · ±12,1 dtk |
| **2:10–2:25** | 15 dtk | Overlay arsitektur di atas rekaman | Diagram: Next.js 15 + Supabase (PostgreSQL, Auth, RLS) + Gemini 2.5 Flash (fallback Llama 3.3 70B di Groq) + 8 tool + Supplier Hub API (`X-API-Key`) + Resend; sorot **gerbang persetujuan manusia** | "Arsitekturnya: Next.js dan Supabase dengan RLS, agen Gemini 2.5 Flash dengan cadangan Llama 3.3 70B di Groq, delapan tool, Supplier Hub dengan API key, serta email Resend. Gerbang persetujuan manusia ditegakkan di server." | 33 kata · ±13,8 dtk |
| **2:25–2:40** | 15 dtk | Kartu penutup | Teks "Stok terjaga. Belanja terarah."; **Tim TigaPilot: Ihsan, Yaris, Mikel**; URL aplikasi + QR ke `/preview`; keterangan **"Data sintetis"**; ajakan mencoba demo | "Stok terjaga, belanja terarah, keputusan tetap di tangan pemilik. Kami Tim TigaPilot: Ihsan, Yaris, dan Mikel. Coba demo dan pindai QR di poster. Seluruh data adalah data sintetis." | 28 kata · ±11,7 dtk |

### Ringkasan Durasi

| Segmen | Slot waktu | Durasi slot | Perkiraan ucap (2,4 kata/dtk) | Sisa ruang untuk jeda/klik |
| :--- | :--- | :---: | :---: | :---: |
| 1. Judul + masalah | 0:00–0:12 | 12 dtk | 10,4 dtk | 1,6 dtk |
| 2. Login → dasbor | 0:12–0:30 | 18 dtk | 15,0 dtk | 3,0 dtk |
| 3. Rencana Kerja + tool | 0:30–1:05 | 35 dtk | 30,4 dtk | 4,6 dtk |
| 4. Approval Center + Ubah | 1:05–1:30 | 25 dtk | 20,8 dtk | 4,2 dtk |
| 5. Eksekusi + email + audit | 1:30–1:55 | 25 dtk | 17,5 dtk | 7,5 dtk (perpindahan tab) |
| 6. Laporan + history + preview | 1:55–2:10 | 15 dtk | 12,1 dtk | 2,9 dtk |
| 7. Overlay arsitektur | 2:10–2:25 | 15 dtk | 13,8 dtk | 1,2 dtk |
| 8. Penutup | 2:25–2:40 | 15 dtk | 11,7 dtk | 3,3 dtk |
| **Total** | **0:00–2:40** | **160 dtk (2:40)** | **131,7 dtk (2:12)** | **28,3 dtk** |

Total kata narasi: **316 kata**. Pada rentang 2,2–2,6 kata/detik, durasi ucap berada di **121,5–143,6 detik**, sehingga seluruh narasi muat dalam 2:40 dan tetap berada dalam rentang wajib 90–180 detik.

### Catatan Akting dan Sinkronisasi

- **Tool yang wajib terbaca/terlihat:** `get_inventory_status`, `get_sales_history`, `compute_restock_plan`, `search_supplier_offers`, `create_draft_purchase_orders`, `dispatch_purchase_order`, `update_inventory_pipeline`, `generate_restock_report`. Jika tempo melambat, tulis nama tool sebagai teks overlay saat tool muncul di linimasa.
- **Interaksi Approval Center:** naskah memilih **Ubah jumlah satu item** karena paling cepat dan pasti. Jika saat latihan **Tolak dengan alasan → agen merevisi** ternyata lebih lancar, ganti kalimat segmen 4 dengan: *"Saya klik Tolak, tulis alasan bahwa harga minyak terlalu tinggi, lalu agen merevisi draf dan kembali ke Approval Center. Sekarang saya klik Setujui."* — dan pastikan durasi segmen 4 tetap ≤25 detik atau geser 2–3 detik dari segmen 5.
- **Angka yang diucapkan:** "dua sampai tiga draf PO" mengikuti target S1 (2–3 PO untuk anggaran Rp3.000.000). Saat run final, sesuaikan dengan jumlah PO aktual; jangan menyebut angka yang tidak tampil di layar.
- **Suara:** rekam narasi terpisah dengan mikrofon yang sama (atau *voice-over* langsung saat OBS merekam); hindari musik yang menutupi suara. Musik hanya boleh bebas royalti.
- **Teks di layar:** setiap segmen sebaiknya memiliki label kecil yang memperkuat narasi (nama tool, "Gerbang persetujuan manusia", "Konfirmasi Supplier Hub", "Email PO (Resend)", "on_order bertambah", "Audit log", "Data sintetis").

---

## 2. Catatan Wajib: Rekaman Harus Satu Take dari Versi Produksi

1. **Rekaman final wajib berupa satu take layar berkelanjutan** dari versi produksi yang **sama** dengan repositori dan *deployment* (commit yang sama). Tidak boleh ada potongan yang menyembunyikan error, percobaan ulang, atau perbedaan tampilan antara video, repo, dan aplikasi.
2. **Aset `apps/web/public/Tur.mp4` milik Yaris saat ini BUKAN rekaman final.** Hasil pemeriksaan ffprobe (29 Des 2026): 1536×864, 30 fps, H.264, durasi 107,83 detik, **tanpa aliran suara**. Menurut catatan Yaris (`Mulai.txt`), video itu adalah rekaman simulasi dengan teks penjelas, dibuat dari demo offline yang **tidak menghubungi AI, pemasok, atau layanan email**, dan belum dipublikasikan. Konsekuensinya:
   - durasi 108 detik masih di bawah target 2:35–2:45 (meski masuk rentang wajib 90–180 detik);
   - resolusi 1536×864 bukan 1920×1080;
   - tidak ada suara narasi;
   - bukti eksekusi nyata (nomor konfirmasi Supplier Hub, email Resend di inbox, `on_order` bertambah) belum ada karena hanya simulasi.
3. Video final harus direkam ulang dari aplikasi produksi dengan alur nyata: agen memanggil Gemini/Groq dan 8 tool, membuat draf PO, menunggu persetujuan, lalu mengirim PO ke Supplier Hub dan email melalui Resend. `[KONFIRMASI TIM: pastikan URL produksi, repo, dan rekaman memakai commit yang sama; simpan hash commit di catatan rilis]`
4. Jangan mengunggah `Tur.mp4` lama sebagai video lomba. Setelah video final diunggah, perbarui `NEXT_PUBLIC_VIDEO_URL` (dan folder `submission/links.txt`) dengan tautan video final.

---

## 3. Daftar Persiapan Rekaman

### H-1 dan 30 Menit Sebelum Rekaman

- [ ] Pastikan aplikasi produksi, Supabase, dan Supplier Hub (Netlify Function `/supplier-hub`) hidup; lakukan *ping* `GET /health` lalu panaskan aplikasi dengan 1 run singkat ±15 menit sebelum merekam agar fungsi serverless tidak *cold start* di tengah rekaman.
- [ ] Reset basis data ke *seed* baseline **30 menit sebelum rekaman** (akun demo, 48 SKU, 8 kategori, 60 hari, 3 pemasok, 8 SKU di bawah ROP); jalankan 1 run penuh untuk uji, lalu **reset lagi** agar rekaman dimulai dari kondisi bersih. `[KONFIRMASI TIM: pastikan skrip reset/seed produksi tersedia dan idempoten]`
- [ ] Uji alur penuh sekali tanpa merekam (login demo → instruksi Rp3.000.000 → tool → Approval Center → Ubah satu item → Setujui → SENT → email masuk → laporan). Lakukan latihan bicara **2× tanpa merekam** dengan stopwatch.
- [ ] Siapkan akun inbox email (`PO_SANDBOX_INBOX`) dalam keadaan login di tab terpisah dan bersih dari email PO lama; siapkan juga dashboard Supplier Hub bila ingin menunjukkan konfirmasi.
- [ ] Pastikan kuota Gemini/Groq dan Resend aman; siapkan API key cadangan; catat `AGENT_MODE=auto`.
- [ ] Bersihkan data lama di browser (riwayat run demo) atau gunakan profil peramban khusus rekaman; pastikan `/preview` tidak menampilkan tautan rusak.

### Perangkat dan Layar

- [ ] Browser 1920×1080, zoom 100%, mode layar penuh; tutup semua tab dan notifikasi lain (mode Jangan Ganggu).
- [ ] Rekam dengan OBS: 1920×1080, 30 fps, format MP4 (H.264 + audio AAC), kualitas tinggi; uji rekaman 10 detik dan cek audio sebelum take penuh.
- [ ] Siapkan mikrofon eksternal/headset, ruangan tenang, dan skrip narasi tercetak; atur kecepatan bicara santai (2,2–2,6 kata/detik).
- [ ] Timer OBS terlihat di layar kedua (bukan di layar rekaman) untuk menjaga target 2:40.
- [ ] Jangan menampilkan `.env`, API key, token, atau data pribadi apa pun di layar.

### Saat Rekaman

- [ ] Tekan rekam, tarik napas, tampilkan judul, lalu jalankan alur **tanpa terputus**.
- [ ] Jika terjadi error atau salah bicara: **jangan potong**; hentikan take, reset bila perlu, dan ulangi dari awal. Editing hanya boleh menambah judul, teks overlay, dan musik bebas royalti — tidak memotong alur atau menyembunyikan error.
- [ ] Pastikan urutan bukti terlihat jelas: Rencana Kerja → linimasa 8 tool → Approval Center (alasan + bilah anggaran) → Ubah satu item → Setujui → `SENT` + nomor konfirmasi Supplier Hub → email Resend di inbox → `on_order` bertambah → audit log → unduh CSV/PDF → `/history` → `/preview` → overlay arsitektur → penutup Tim TigaPilot + "Data sintetis".

### Setelah Rekaman dan Unggah

- [ ] Periksa durasi akhir 90–180 detik (target 2:35–2:45), resolusi ≥720p (idealnya 1080p), 30 fps, audio jelas, dan tidak ada bagian alur yang terpotong.
- [ ] Tambahkan overlay judul, label tool, overlay arsitektur, kartu penutup (Tim TigaPilot, URL/QR `/preview`, keterangan "Data sintetis"), dan musik bebas royalti bila perlu.
- [ ] Unggah ke **YouTube Unlisted** atau **Google Drive (anyone with the link)**; tonton ulang di jendela *incognito* tanpa login.
- [ ] Simpan tautan video di `submission/links.txt`, README, dan variabel `NEXT_PUBLIC_VIDEO_URL`; pastikan tautan aktif sampai **19 Januari 2027, 23.59 WIB**.
- [ ] Target unggah: **4 Januari 2027, 23.59 WIB**; salinan video lokal disimpan di flashdisk dan Drive sebagai cadangan.
