"use client";
import { useEffect, useState, useRef } from "react";
import { demo, load, save, money, api, Run } from "./model";
import { Preview, assets } from "./Preview";
import { Workflow } from "./Workflow";
import { ThemeToggle } from "./ThemeToggle";
import { Suppliers } from "./Suppliers";
import { Inventory } from "./Inventory";

type Nav = (url: string) => void;
type Summary = {
  store_name: string;
  critical: number;
  value_idr: number;
  runs: Run[];
};
const prompts = [
  "Prioritaskan barang kritis",
  "Rencanakan belanja 7 hari",
  "Cek stok aman",
];
const states: Record<string, string> = {
  PLANNING: "Merencanakan",
  RUNNING: "Berjalan",
  APPROVED: "Disetujui",
  WAITING_APPROVAL: "Perlu ditinjau",
  EXECUTING: "Diproses",
  COMPLETED: "Selesai",
  FAILED: "Gagal",
  REJECTED: "Ditolak",
};
export function App({
  path,
  go,
  replace,
}: {
  path: string;
  go: Nav;
  replace: Nav;
}) {
  const preview = path === "/" || path === "/preview",
    login = path === "/login";
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    lock = useRef(false);
  const [text, setText] = useState(
    "Cek stok beras, minyak goreng, dan gula pasir untuk 7 hari ke depan. Dahulukan yang hampir habis.",
  );
  const [budget, setBudget] = useState("3000000"),
    [data, setData] = useState<Summary>();
  async function perform(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Terjadi kesalahan. Coba lagi.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function enter(body: object) {
    perform(async () => {
      if (demo) sessionStorage.setItem("stokpilot.demo", "1");
      else await api("/api/auth/login", body);
      replace("/dashboard");
    });
  }
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (preview) return;
    if (login) {
      if (
        new URLSearchParams(
          location.protocol === "file:"
            ? location.hash.split("?")[1]
            : location.search,
        ).get("demo") === "1"
      )
        enter({ demo: true });
      return;
    }
    if (demo && !sessionStorage.getItem("stokpilot.demo")) {
      replace("/login");
      return;
    }
    setReady(true);
    if (path === "/dashboard")
      perform(async () =>
        setData(
          demo
            ? {
                store_name: "Warung Kenanga",
                critical: 3,
                value_idr: 18750000,
                runs: load(),
              }
            : await api("/api/dashboard"),
        ),
      );
  }, [path]);
  const last = data?.runs[0];
  return (
    <>
      <header className={preview ? "public" : ""}>
        <nav>
          <button className="brand" onClick={() => go("/preview")}>
            <img src={assets + "Logo.svg"} width="32" height="32" alt="" />
            StokPilot
          </button>
          {demo && <small className="tag">Simulasi</small>}
          <ThemeToggle />
          {preview && (
            <>
              <button onClick={() => window.scrollTo(0, 0)}>Beranda</button>
              <button
                onClick={() =>
                  document.getElementById("alur")?.scrollIntoView()
                }
              >
                Alur kerja
              </button>
              <button
                onClick={() => document.getElementById("tur")?.scrollIntoView()}
              >
                Galeri
              </button>
              <button
                onClick={() =>
                  document
                    .querySelector("video")
                    ?.scrollIntoView({ block: "center" })
                }
              >
                Video
              </button>
              <button className="primary" onClick={() => go("/login")}>
                Masuk
              </button>
            </>
          )}
          {ready && (
            <>
              <button onClick={() => go("/dashboard")}>Dasbor</button>
              <button onClick={() => go("/inventory")}>Inventori</button>
              <button onClick={() => go("/suppliers")}>Pemasok</button>
              <button onClick={() => go("/history")}>Riwayat</button>
              <button
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    if (!demo) await api("/api/auth/logout", {});
                    sessionStorage.removeItem("stokpilot.demo");
                    replace("/login");
                  })
                }
              >
                Keluar
              </button>
            </>
          )}
        </nav>
      </header>
      <main>
        {error && (
          <section role="alert">
            {error}{" "}
            <button onClick={() => location.reload()}>Muat ulang</button>
          </section>
        )}
        {preview ? (
          <Preview go={go} />
        ) : login ? (
          <section className="login">
            <div className="eyebrow">Ruang pemilik toko</div>
            <h1>Selamat datang</h1>
            <p>
              {demo
                ? "Gunakan akun demo untuk menjelajahi toko dengan data sintetis."
                : "Masuk untuk mengatur belanja toko Anda."}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                enter(Object.fromEntries(new FormData(e.currentTarget)));
              }}
            >
              <label>
                Email
                <input
                  autoComplete="username"
                  type="email"
                  name="email"
                  disabled={demo}
                  required
                />
              </label>
              <label>
                Kata sandi
                <input
                  autoComplete="current-password"
                  name="password"
                  type="password"
                  disabled={demo}
                  required
                />
              </label>
              <button disabled={demo || busy}>Masuk</button>
            </form>
            <button
              className="primary"
              disabled={busy}
              onClick={() => enter({ demo: true })}
            >
              Masuk sebagai Akun Demo
            </button>
          </section>
        ) : !ready ? (
          <p>Memuat…</p>
        ) : path === "/history" || path.startsWith("/runs/") ? (
          <Workflow id={path.split("/")[2]} go={go} />
        ) : path === "/suppliers" ? (
          <Suppliers />
        ) : path === "/inventory" ? (
          <Inventory />
        ) : path !== "/dashboard" ? (
          <button onClick={() => go("/dashboard")}>Kembali ke dasbor</button>
        ) : !data ? (
          busy && <p>Memuat toko…</p>
        ) : (
          <>
            <div className="row">
              <div>
                <div className="eyebrow">Ringkasan toko</div>
                <h1>Halo, {data.store_name}</h1>
              </div>
              <button onClick={() => go("/history")}>Riwayat belanja ↗</button>
            </div>
            <div className="kpis">
              {[
                "SKU kritis",
                "Nilai stok",
                "Anggaran terakhir",
                "Status terakhir",
              ].map((name, i) => (
                <section key={name}>
                  {name}
                  <strong>
                    {
                      [
                        data.critical,
                        money(data.value_idr),
                        last ? money(last.budget_idr) : "—",
                        last ? states[last.status] || last.status : "Belum ada",
                      ][i]
                    }
                  </strong>
                </section>
              ))}
            </div>
            {demo && (
              <div className="stock-list" aria-label="Stok sembako">
                
                <div>
                  <b>Beras 5 kg</b>
                  <small>Cukup untuk 2 hari</small>
                </div>
                <div>
                  <b>Minyak goreng 2 L</b>
                  <small>Penjualan naik 18% pekan ini</small>
                </div>
                <div>
                  <b>Gula pasir 1 kg</b>
                  <small>Di bawah batas pemesanan</small>
                </div>
              </div>
            )}
            <form
              className="composer"
              onSubmit={(e) => {
                e.preventDefault();
                perform(async () => {
                  const input = {
                    instruction: text.trim(),
                    budget_idr: Number(budget),
                  };
                  const run = demo
                    ? {
                        ...input,
                        id: crypto.randomUUID(),
                        created_at: new Date().toISOString(),
                        status: "PLANNING",
                      }
                    : await api("/api/agent/runs", input);
                  if (demo) save(run);
                  go("/runs/" + encodeURIComponent(run.id));
                });
              }}
            >
              <h2>Rencanakan belanja</h2>
              <div className="fields">
                <label>
                  Instruksi agen
                  <textarea
                    required
                    rows={2}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                </label>
                <label>
                  Anggaran (Rp)
                  <input
                    type="number"
                    required
                    min={100000}
                    max={10000000}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                  />
                  <small>{money(+budget)}</small>
                </label>
              </div>
              <div className="row">
                <div className="actions">
                  {prompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      className="chip"
                      onClick={() => setText(p)}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <button className="primary" disabled={busy || !text.trim()}>
                  Mulai rencana
                </button>
              </div>
            </form>
            {last && (
              <section>
                <button onClick={() => go("/runs/" + last.id)}>
                  Buka rencana terakhir
                </button>
              </section>
            )}
          </>
        )}
        <p className="muted">
          <small>
            TigaPilot ·{" "}
            {demo
              ? "Data sintetis. Pesanan dan email hanya simulasi."
              : "StokPilot"}
          </small>
        </p>
      </main>
    </>
  );
}
