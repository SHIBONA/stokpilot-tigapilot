"use client";

import { useEffect, useRef } from "react";

function Field() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const parent = canvas.parentElement!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0,
      height = 0,
      frame = 0,
      last = -100,
      visible = true;
    let px = -500,
      py = -500;
    function draw(now: number) {
      if (!ctx || !visible) return;
      if (!reduce.matches) frame = requestAnimationFrame(draw);
      if (now - last < 32) return;
      last = now;
      const t = reduce.matches ? 0 : now * 0.00058;
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < 150; i++) {
        const k = i / 150;
        let x = width * (0.22 + k * 0.88),
          y = height + 2;
        const step =
          (height *
            (0.28 + 0.51 * k + 0.16 * Math.sin(9 * k + 0.4 * Math.sin(t)))) /
          70;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let j = 0; j < 70; j++) {
          const dx = x - px,
            dy = y - py;
          const a =
            0.45 * Math.sin(x / 230 + y / 135 + 0.6 * Math.sin(t)) +
            0.39 * Math.sin(y / 88 - x / 340 - t * 0.45) +
            (dx * 90) / (dx * dx + dy * dy + 1800);
          x += step * Math.sin(a);
          y -= step * Math.cos(a);
          ctx.lineTo(x, y);
        }
        ctx.strokeStyle = i % 7 ? "#5560d870" : "#b9774ab8";
        ctx.stroke();
      }
    }
    function resize() {
      cancelAnimationFrame(frame);
      const scale = Math.min(devicePixelRatio, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * scale;
      canvas.height = height * scale;
      ctx?.setTransform(scale, 0, 0, scale, 0, 0);
      last = -100;
      draw(performance.now());
    }
    function move(e: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      px = e.clientX - rect.left;
      py = e.clientY - rect.top;
    }
    function leave() {
      px = py = -500;
    }
    const size = new ResizeObserver(resize);
    size.observe(canvas);
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      resize();
    });
    view.observe(canvas);
    parent.addEventListener("pointermove", move);
    parent.addEventListener("pointerleave", leave);
    reduce.addEventListener("change", resize);
    return () => {
      size.disconnect();
      view.disconnect();
      cancelAnimationFrame(frame);
      parent.removeEventListener("pointermove", move);
      parent.removeEventListener("pointerleave", leave);
      reduce.removeEventListener("change", resize);
    };
  }, []);
  return <canvas className="field" ref={ref} aria-hidden="true" />;
}

const steps = [
  ["Tentukan prioritas", "Sebutkan kebutuhan toko dan batas belanja."],
  ["Bandingkan harga", "Agen memeriksa stok, penjualan, dan harga pemasok."],
  ["Tinjau pesanan", "Ubah jumlah, minta revisi, atau setujui pesanan."],
  ["Lacak hasil", "Periksa konfirmasi, stok masuk, dan laporan belanja."],
];

export function Preview({ go }: { go: (path: string) => void }) {
  const assets =
    process.env.NEXT_PUBLIC_STOK_MODE === "offline" ? "apps/web/public/" : "/";
  const repo = process.env.NEXT_PUBLIC_REPO_URL;
  return (
    <div className="preview">
      <div className="cover">
        <Field />
        <div className="intro">
          <div className="eyebrow">Asisten belanja untuk warung</div>
          <h1>
            Stok terjaga.
            <br />
            <em>Belanja terarah.</em>
          </h1>
          <p>
            StokPilot menyusun pesanan dari data penjualan dan anggaran toko.
            Pesanan hanya dikirim setelah Anda setujui.
          </p>
          <div className="actions">
            <button className="primary" onClick={() => go("/login?demo=1")}>
              Coba Demo <span aria-hidden="true">↗</span>
            </button>
            <a
              href="#tur"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById("tur")?.scrollIntoView();
              }}
            >
              Lihat cara kerja ↓
            </a>
          </div>
        </div>
      </div>
      <ol className="steps">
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
                height="720"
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
