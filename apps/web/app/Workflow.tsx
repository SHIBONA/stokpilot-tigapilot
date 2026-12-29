"use client";
import { useState, useEffect, useRef } from "react";
import { demo, api, load, save, Run, money } from "./model";

type Offer = {
  supplier_id: string;
  supplier_name: string;
  unit_price_idr: number;
};
type Item = {
  sku: string;
  name: string;
  qty: number;
  rationale: string;
  offers?: Offer[];
};
type Line = Item & Offer;
type Order = Omit<Offer, "unit_price_idr"> & {
  id: string;
  status: string;
  external_confirmation?: string;
  email_message_id?: string;
  items: (Item & { unit_price_idr: number })[];
};
type Step = {
  type: string;
  tool_name?: string;
  args?: unknown;
  result?: unknown;
  duration_ms?: number;
};
type Event = { created_at: string; actor: string; action: string };
const now = () => new Date().toISOString();
const stamp = (value: string) =>
  new Date(value).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) +
  " WIB";
const price = (line: Line) => line.qty * line.unit_price_idr;
const sum = (lines: Line[]) =>
  lines.reduce((total, line) => total + price(line), 0);
function unpack(orders: Order[]): Line[] {
  return orders.flatMap(({ supplier_id, supplier_name, items }) =>
    items.map((item) => ({ ...item, supplier_id, supplier_name })),
  );
}
function group(lines: Line[], id: string) {
  const result: Order[] = [];
  for (const line of lines) {
    const { supplier_id, supplier_name, ...item } = line;
    let po = result.find((order) => order.supplier_id === supplier_id);
    if (!po) {
      po = {
        id: "PO-" + id.slice(-5) + "-" + (result.length + 1),
        supplier_id,
        supplier_name,
        status: "DRAFT",
        items: [],
      };
      result.push(po);
    }
    po.items.push(item);
  }
  return result;
}
function example(budget: number) {
  const lines: Line[] = [];
  function add(
    sku: string,
    name: string,
    qty: number,
    unit: number,
    rationale: string,
    first: boolean,
  ) {
    const offers = [
      {
        supplier_id: "A",
        supplier_name: "Sinar Tani",
        unit_price_idr: unit + (first ? 0 : 1500),
      },
      {
        supplier_id: "B",
        supplier_name: "Prima Niaga",
        unit_price_idr: unit + (first ? 1500 : 0),
      },
    ];
    qty = Math.min(qty, Math.floor((budget - sum(lines)) / unit));
    if (qty > 0)
      lines.push({
        sku,
        name,
        qty,
        rationale,
        offers,
        ...offers[first ? 0 : 1],
      });
  }
  add("BR05", "Beras 5 kg", 16, 72000, "Sisa stok cukup untuk dua hari.", true);
  add(
    "MG02",
    "Minyak goreng 2 L",
    24,
    34500,
    "Penjualan naik 18% pekan ini.",
    false,
  );
  add(
    "GP01",
    "Gula pasir 1 kg",
    20,
    16500,
    "Stok sudah di bawah batas pemesanan.",
    false,
  );
  return lines;
}
const plan = [
  "Periksa stok",
  "Baca penjualan",
  "Hitung kebutuhan",
  "Bandingkan harga",
  "Buat draf",
];
function audit(r: Run, actor: string, action: string) {
  (r.audit_logs ??= []).push({ created_at: now(), actor, action });
}
function simulate(state: Run) {
  const r = structuredClone(state);
  if (r.status === "PLANNING") {
    r.status = "RUNNING";
    r.plan = plan;
    r.steps = [{ type: "PLAN", result: plan.join(" · ") }];
    audit(r, "AGENT", "Memulai pemeriksaan stok");
    r.cursor = 0;
    return r;
  }
  const safe = /stok aman/i.test(r.instruction);
  const lines: Line[] = r.revision ?? example(r.budget_idr);
  const stages = [
    [
      "get_inventory_status",
      "24 SKU",
      safe ? "Stok mencukupi" : "3 SKU kritis",
    ],
    ["get_sales_history", "28 hari", "Riwayat penjualan tersedia"],
    [
      "compute_restock_plan",
      money(r.budget_idr),
      safe ? "Tidak perlu belanja" : lines.length + " barang",
    ],
    [
      "search_supplier_offers",
      lines.map((l) => l.sku).join(", "),
      "2 pemasok dibandingkan",
    ],
    ["create_draft_purchase_orders", money(sum(lines)), "Draf siap diperiksa"],
    [
      "dispatch_purchase_order",
      r.orders?.map((o: Order) => o.id).join(", "),
      "Konfirmasi simulasi diterima",
    ],
    ["update_inventory_pipeline", r.id, "Stok masuk diperbarui"],
    ["generate_restock_report", r.id, "Laporan siap"],
  ];
  const [tool_name, args, result] = stages[r.cursor++];
  r.steps.push(
    { type: "TOOL_CALL", tool_name, args },
    {
      type: "TOOL_RESULT",
      tool_name,
      result,
      duration_ms: 183 + r.cursor * 47,
    },
  );
  if (safe && r.cursor === 3) {
    r.status = "COMPLETED";
    r.orders = [];
    r.summary = "Semua stok aman. Tidak ada PO.";
    audit(r, "AGENT", r.summary);
  } else if (r.cursor === 5) {
    r.orders = group(lines, r.id);
    r.status = "WAITING_APPROVAL";
    r.steps.push({
      type: "APPROVAL_REQUEST",
      result: "Menunggu keputusan pemilik",
    });
    audit(r, "AGENT", "Mengajukan draf untuk diperiksa");
  } else if (r.cursor === 6) {
    r.status = "EXECUTING";
    for (const order of r.orders) {
      order.status = "SENT";
      order.external_confirmation = "SIM-" + order.id;
      order.email_message_id = "demo-" + order.id;
    }
    audit(r, "SYSTEM", "Simulasi pengiriman PO dan email");
  } else if (r.cursor === 8) {
    r.status = "COMPLETED";
    audit(r, "SYSTEM", "Memperbarui stok masuk dan menyiapkan laporan");
  }
  return r;
}

function csv(run: Run) {
  const rows = [
    [
      "PO",
      "Pemasok",
      "SKU",
      "Barang",
      "Jumlah",
      "Harga",
      "Subtotal",
      "Alasan",
      "Persetujuan",
      "Konfirmasi",
      "Email",
    ],
  ];
  for (const po of run.orders as Order[]) {
    for (const item of po.items)
      rows.push([
        po.id,
        po.supplier_name,
        item.sku,
        item.name,
        String(item.qty),
        String(item.unit_price_idr),
        String(item.qty * item.unit_price_idr),
        item.rationale,
        run.approved_at,
        po.external_confirmation ?? "",
        po.email_message_id ?? "",
      ]);
  }
  const data = rows
    .map((row) =>
      row.map((value) => '"' + value.replaceAll('"', '""') + '"').join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff", data], { type: "text/csv" }),
  );
  a.download = "StokPilot-simulasi-" + run.id + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function Audit({ run }: { run: Run }) {
  return (
    <details>
      <summary>Log audit</summary>
      {(run.audit_logs ?? []).map((entry: Event, i: number) => (
        <p key={i}>
          <small>{stamp(entry.created_at)}</small> ·{" "}
          <strong>{entry.actor}</strong> · {entry.action}
        </p>
      ))}
    </details>
  );
}
const describe = (value: unknown) =>
  typeof value === "string" ? value : JSON.stringify(value)?.slice(0, 200);
const labels: Record<string, string> = {
  PLANNING: "Perencanaan",
  RUNNING: "Berjalan",
  WAITING_APPROVAL: "Menunggu persetujuan",
  APPROVED: "Disetujui",
  EXECUTING: "Diproses",
  COMPLETED: "Selesai",
  REJECTED: "Ditolak",
  FAILED: "Gagal",
};

type Props = { id?: string; go: (path: string) => void };
export function Workflow(props: Props) {
  return <Screen key={props.id ?? "history"} {...props} />;
}
function Screen({ id, go }: Props) {
  const [run, setRun] = useState<Run>();
  const [history, setHistory] = useState<Run[]>();
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState<Line[]>();
  const [reason, setReason] = useState<string>();
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const endpoint = "/api/agent/runs/" + encodeURIComponent(id ?? "");
  useEffect(() => {
    let active = true;
    async function read() {
      if (id) {
        const found = demo
          ? load().find((r) => r.id === id)
          : await api(endpoint);
        if (!found) throw Error("Rencana tidak ditemukan.");
        if (active) setRun(found);
      } else {
        const runs = demo ? load() : (await api("/api/history")).runs;
        if (active) setHistory(runs);
      }
    }
    read().catch((e) => {
      if (active) setError(e.message);
    });
    return () => {
      active = false;
    };
  }, [id, endpoint]);
  useEffect(() => {
    if (!run || error) return;
    const planning = ["PLANNING", "RUNNING"].includes(run.status);
    if (!planning && !["APPROVED", "EXECUTING"].includes(run.status)) return;
    let active = true;
    const timer = setTimeout(
      async () => {
        try {
          const next = demo
            ? simulate(run)
            : planning
              ? await api(endpoint + "/step", {})
              : await api(endpoint);
          if (!active) return;
          if (demo) save(next);
          setRun(next);
        } catch (e) {
          if (active) setError((e as Error).message);
        }
      },
      demo && planning && !run.revision ? 930 : 700,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [run, endpoint, error]);

  if (error)
    return (
      <section role="alert" className="panel">
        {error} <button onClick={() => location.reload()}>Muat ulang</button>
      </section>
    );
  if (history) {
    const visible = history.filter((r) => !filter || r.status === filter);
    return (
      <>
        <div className="row">
          <h1>Riwayat</h1>
          <label>
            Filter status
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">Semua status</option>
              {Object.entries(labels).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!visible.length && <p>Belum ada rencana yang sesuai.</p>}
        {visible.map((r) => (
          <section className="panel" key={r.id}>
            <div className="row">
              <small>{stamp(r.created_at)}</small>
              <span className="tag">{labels[r.status]}</span>
            </div>
            <h3>{r.instruction}</h3>
            {(r.orders ?? []).map((o: Order) => (
              <p key={o.id}>
                {o.id} · {o.supplier_name} · {o.status}
              </p>
            ))}
            <Audit run={r} />
            <button onClick={() => go("/runs/" + encodeURIComponent(r.id))}>
              Buka rencana
            </button>
          </section>
        ))}
      </>
    );
  }
  if (!run) return <p role="status">Memuat data…</p>;
  const waiting = run.status === "WAITING_APPROVAL",
    done = run.status === "COMPLETED";
  const orders: Order[] = run.orders ?? [];
  const lines = draft ?? unpack(orders);
  const total = sum(lines);
  const valid =
    lines.length > 0 &&
    lines.every(
      (l) => Number.isSafeInteger(l.qty) && l.qty > 0 && l.unit_price_idr > 0,
    ) &&
    total <= run.budget_idr;
  function patch(index: number, value: Partial<Line>) {
    setDraft(
      lines.map((line, i) => (index === i ? { ...line, ...value } : line)),
    );
  }
  async function decide(decision: "APPROVE" | "EDIT" | "REJECT") {
    if (
      !run ||
      !waiting ||
      lock.current ||
      (decision === "REJECT" ? !reason?.trim() : !valid)
    )
      return;
    lock.current = true;
    setBusy(true);
    setActionError("");
    try {
      if (demo) {
        const latest = load().find((item) => item.id === run.id);
        if (
          !latest ||
          latest.status !== run.status ||
          latest.steps.length !== run.steps.length
        )
          throw Error("Rencana telah berubah. Muat ulang untuk memeriksa.");
        const r = structuredClone(run);
        const declined = decision === "REJECT";
        const action = declined
          ? "Tolak · " + reason
          : decision === "EDIT"
            ? "Setujui perubahan"
            : "Setujui semua";
        audit(r, "HUMAN", action);
        r.steps.push({ type: "APPROVAL_DECISION", result: action });
        if (declined) {
          r.revision = unpack(orders).map((line, i) =>
            i ? line : { ...line, qty: Math.max(1, line.qty - 4) },
          );
          r.orders = [];
          r.cursor = 2;
          r.status = "RUNNING";
          r.summary =
            "Revisi simulasi untuk alasan “" +
            reason +
            "”. Jumlah beras dikurangi hingga empat kemasan, minimal satu.";
        } else {
          r.orders = group(lines, r.id).map((po) => ({
            ...po,
            status: "APPROVED",
          }));
          r.approved_at = now();
          r.status = "APPROVED";
          r.summary = "";
        }
        save(r);
        setRun(r);
      } else {
        const edits = draft?.map(({ sku, qty, supplier_id }) => ({
          sku,
          qty,
          supplier_id,
        }));
        await api("/api/approvals/" + encodeURIComponent(run.id), {
          decision,
          reason: reason?.trim(),
          edits,
        });
        setRun(await api(endpoint));
      }
      setDraft(undefined);
      setReason(undefined);
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function retry() {
    if (!run || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (demo) {
        const next: Run = {
          id: crypto.randomUUID(),
          instruction: run.instruction,
          budget_idr: run.budget_idr,
          status: "PLANNING",
          created_at: now(),
        };
        save(next);
        go("/runs/" + encodeURIComponent(next.id));
      } else {
        const next = await api("/api/agent/runs", {
          instruction: run.instruction,
          budget_idr: run.budget_idr,
        });
        go("/runs/" + encodeURIComponent(next.id));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const report = "/api/reports/" + encodeURIComponent(run.id) + "?format=";
  let index = 0;
  return (
    <div style={{ overflowWrap: "anywhere" }}>
      <div className="row">
        <h1>
          {waiting
            ? "Approval Center"
            : done
              ? "Hasil pesanan"
              : "Rencana Kerja"}
        </h1>
        <span
          role="status"
          className="tag"
          style={
            waiting ? { color: "#7a4000", background: "#fff0cf" } : undefined
          }
        >
          {labels[run.status]}
        </span>
      </div>
      <p>{run.instruction}</p>
      {run.summary && <p>{run.summary}</p>}
      {actionError && (
        <section role="alert" className="panel">
          {actionError}
        </section>
      )}
      {run.status === "FAILED" && (
        <div className="actions">
          <button className="primary" disabled={busy} onClick={retry}>
            Ulangi
          </button>
        </div>
      )}
      {!waiting && !done && run.plan && (
        <section className="panel">
          <h2>Langkah agen</h2>
          <ol>
            {run.plan.map((step: string, i: number) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </section>
      )}
      {!!orders.length && (
        <>
          <section className="panel">
            <div className="row">
              <strong>Anggaran terpakai</strong>
              <strong>
                {money(total)} / {money(run.budget_idr)}
              </strong>
            </div>
            <progress
              aria-label="Anggaran terpakai"
              style={{ width: "100%", accentColor: "#5560d8" }}
              value={total}
              max={run.budget_idr}
            />
            {!valid && (
              <p role="alert">
                {total > run.budget_idr
                  ? "Total melebihi anggaran."
                  : "Jumlah harus bilangan bulat positif."}
              </p>
            )}
            {waiting && (
              <div className="actions">
                {reason !== undefined ? (
                  <>
                    <label>
                      Alasan penolakan
                      <textarea
                        required
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                    </label>
                    <button
                      className="danger"
                      disabled={busy || !reason.trim()}
                      onClick={() => decide("REJECT")}
                    >
                      Minta revisi
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="primary"
                      disabled={busy || !valid}
                      onClick={() => decide(draft ? "EDIT" : "APPROVE")}
                    >
                      {draft ? "Setujui perubahan" : "Setujui Semua"}
                    </button>
                    {!draft && (
                      <>
                        <button disabled={busy} onClick={() => setDraft(lines)}>
                          Ubah
                        </button>
                        <button
                          className="danger"
                          disabled={busy}
                          onClick={() => setReason("")}
                        >
                          Tolak
                        </button>
                      </>
                    )}
                  </>
                )}
                {(draft || reason !== undefined) && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      setDraft(undefined);
                      setReason(undefined);
                    }}
                  >
                    Batal
                  </button>
                )}
              </div>
            )}
          </section>

          <div className="grid">
            {orders.map((order) => (
              <section className="panel" key={order.id}>
                <div className="row">
                  <small className="eyebrow">{order.id}</small>
                  <span className="tag">{order.status}</span>
                </div>
                <h3>
                  {draft ? "Pemasok awal · " : ""}
                  {order.supplier_name}
                </h3>
                {done && (
                  <p>
                    Supplier Hub ·{" "}
                    {order.external_confirmation ?? "Belum dikonfirmasi"}
                    <br />
                    Resend ·{" "}
                    {order.email_message_id
                      ? "Diterima layanan email · " + order.email_message_id
                      : "Menunggu konfirmasi"}
                  </p>
                )}
                {order.items.map(() => {
                  const i = index++,
                    line = lines[i];
                  return (
                    <article
                      key={line.sku}
                      style={{
                        borderTop: "1px solid #e9e5db",
                        padding: "10px 0",
                      }}
                    >
                      <div className="row">
                        <strong>{line.name}</strong>
                        <strong>{money(price(line))}</strong>
                      </div>
                      {draft && (
                        <div className="row">
                          <label>
                            Jumlah {line.name}
                            <input
                              type="number"
                              min="1"
                              required
                              value={line.qty || ""}
                              onChange={(e) =>
                                patch(i, { qty: Number(e.target.value) })
                              }
                            />
                          </label>
                          <label>
                            Pemasok {line.name}
                            <select
                              value={line.supplier_id}
                              disabled={!line.offers?.length}
                              onChange={(e) =>
                                patch(
                                  i,
                                  line.offers!.find(
                                    (o) => o.supplier_id === e.target.value,
                                  )!,
                                )
                              }
                            >
                              {(line.offers?.length ? line.offers : [line]).map(
                                (o) => (
                                  <option
                                    key={o.supplier_id}
                                    value={o.supplier_id}
                                  >
                                    {o.supplier_name} ·{" "}
                                    {money(o.unit_price_idr)}
                                  </option>
                                ),
                              )}
                            </select>
                          </label>
                        </div>
                      )}
                      <div>
                        {line.qty} × {money(line.unit_price_idr)}{" "}
                        {done && order.status === "SENT" && (
                          <b> · Stok masuk +{line.qty}</b>
                        )}
                      </div>
                      <small className="muted">{line.rationale}</small>
                    </article>
                  );
                })}
              </section>
            ))}
          </div>
        </>
      )}
      {done && (
        <div className="actions">
          {!!orders.length &&
            (demo ? (
              <>
                <button onClick={() => csv(run)}>Unduh CSV</button>
                <button onClick={() => window.print()}>Cetak PDF</button>
              </>
            ) : (
              <>
                <a href={report + "csv"}>Unduh CSV</a>
                <a href={report + "pdf"}>Unduh PDF</a>
              </>
            ))}
          <button className="primary" onClick={() => go("/dashboard")}>
            Jalankan Lagi
          </button>
        </div>
      )}
      <details className="panel" open={!waiting && !done}>
        <summary>Aktivitas agen · {run.steps?.length ?? 0} langkah</summary>
        {(run.steps ?? []).map((step: Step, i: number) => (
          <div key={i} style={{ padding: "6px 0" }}>
            <small className="eyebrow">{step.type}</small>{" "}
            <b>{step.tool_name}</b> {describe(step.args)}{" "}
            {describe(step.result)}{" "}
            {step.duration_ms != null && step.duration_ms + " ms"}
          </div>
        ))}
      </details>
      <Audit run={run} />
    </div>
  );
}
