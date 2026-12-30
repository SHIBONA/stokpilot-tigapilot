"use client";

export const assets =
  process.env.NEXT_PUBLIC_STOK_MODE === "offline" ? "apps/web/public/" : "/";
const steps = [
  [
    "Tentukan prioritas",
    "Pilih sembako yang hampir habis dan tetapkan anggaran.",
  ],
  ["Bandingkan harga", "Cek harga dan jumlah minimum dari tiap pemasok."],
  ["Tinjau pesanan", "Ubah jumlah, minta revisi, atau setujui pesanan."],
  ["Lacak hasil", "Periksa konfirmasi, stok masuk, dan laporan belanja."],
];
const nota = [
  { name: "Mi Instan Goreng", sku: "MI01", qty: "140", unit: "Rp3.000", price: "Rp420.000" },
  { name: "Beras 5 kg", sku: "BR05", qty: "13", unit: "Rp70.000", price: "Rp910.000" },
  { name: "Minyak Goreng 2 L", sku: "MG02", qty: "18", unit: "Rp34.000", price: "Rp612.000" },
  { name: "Gula Pasir 1 kg", sku: "GP01", qty: "23", unit: "Rp15.500", price: "Rp356.500" },
  { name: "Sabun Cuci Piring 400 ml", sku: "KB02", qty: "24", unit: "Rp8.500", price: "Rp204.000" },
];

export function Preview({ go }: { go: (path: string) => void }) {
  const repo = process.env.NEXT_PUBLIC_REPO_URL;
  return (
    <div className="preview">
      <div className="cover">
        <div className="intro">
          <div className="eyebrow">
            Asisten belanja untuk warung <span className="sticker">beta</span>
          </div>
          <h1>
            Stok terjaga. <em>Belanja terarah.</em>
          </h1>
          <p>
            Beras tinggal dua hari? StokPilot menghitung kebutuhan warung dan
            membandingkan harga pemasok. Anda yang menyetujui pesanan.
          </p>
          <div className="actions">
            <button className="primary" onClick={() => go("/login?demo=1")}>
              Coba Demo <span aria-hidden="true">→</span>
            </button>
            <a
              href="#alur"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById("alur")?.scrollIntoView();
              }}
            >
              Lihat cara kerja ↓
            </a>
          </div>
        </div>
        <div className="nota-wrap">
          <div className="nota" aria-label="Contoh nota restock dari data sintetis">
            <div className="nota-top">
              <b>Warung Kenanga</b>
              <small>Nota restock (draf)</small>
            </div>
            <div className="nota-meta">
              <span>No. nota</span>
              <span>RS-2912-014</span>
              <span>Tanggal</span>
              <span>29-12-2026 20:14</span>
              <span>Dibuat</span>
              <span>StokPilot (agen)</span>
              <span>Anggaran</span>
              <span>Rp3.000.000</span>
              <span>Pemasok</span>
              <span>Supplier Hub</span>
            </div>
            <hr className="nota-rule" />
            <table>
              <thead>
                <tr>
                  <th scope="col">Barang</th>
                  <th scope="col">Toko</th>
                  <th scope="col">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {nota.map((row) => (
                  <tr key={row.sku}>
                    <td>
                      {row.name}
                      <span className="qty">{row.qty} x {row.unit}</span>
                    </td>
                    <td>{row.sku === "MG02" || row.sku === "KB02" ? "AG" : "SM"}</td>
                    <td>{row.price}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>TOTAL 5 BARANG</td>
                  <td></td>
                  <td>Rp2.502.500</td>
                </tr>
                <tr>
                  <td>Sisa anggaran</td>
                  <td></td>
                  <td>Rp497.500</td>
                </tr>
              </tfoot>
            </table>
            <div className="nota-foot">
              <span className="nota-stamp">Menunggu persetujuan</span>
              <br />
              Belum ada pesanan yang dikirim
              <span className="nota-barcode">*RS-2912-014*</span>
              <span className="nota-barcode-text">RS-2912-014</span>
            </div>
          </div>
          <small className="nota-caption">Data sintetis · contoh draf</small>
        </div>
      </div>
      <ol className="steps" id="alur">
        {steps.map(([title, desc], i) => (
          <li key={title}>
            <span>0{i + 1}</span>
            <h3>{title}</h3>
            <p>{desc}</p>
          </li>
        ))}
      </ol>
      <div id="tur">
        <div className="eyebrow">Tur produk · Data sintetis</div>
        <h2>Dari stok hingga pesanan</h2>
        <div className="gallery">
          {["Dasbor", "Persetujuan", "Hasil"].map((name) => (
            <a key={name} href={assets + name + ".png"}>
              <img
                width="1280"
                height="800"
                src={assets + name + ".png"}
                alt={"Tampilan " + name}
              />
              {name} ↗
            </a>
          ))}
        </div>
        <video
          aria-label="Video demonstrasi StokPilot"
          controls
          preload="none"
          poster={assets + "Dasbor.png"}
          src={process.env.NEXT_PUBLIC_VIDEO_URL || assets + "Tur.mp4"}
        />
        {repo && <a href={repo}>Repositori StokPilot ↗</a>}
      </div>
    </div>
  );
}
