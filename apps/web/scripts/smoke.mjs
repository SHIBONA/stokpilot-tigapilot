/**
 * Smoke test HTTP end-to-end terhadap server StokPilot yang sedang berjalan.
 * Pemakaian: bun run build && bun run start -- -p 3187  (terminal 1)
 *            node scripts/smoke.mjs                   (terminal 2)
 * Server harus memakai DB demo yang sudah di-seed (bun run seed -- --reset).
 */
import assert from "node:assert/strict";

const BASE = process.env.SMOKE_BASE_URL || "http://127.0.0.1:3187";
let cookie = "";

async function call(path, opts = {}) {
  const res = await fetch(BASE + path, {
    ...opts,
    redirect: "manual",
    headers: {
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(opts.headers || {}),
    },
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) {
    const match = setCookie.match(/stokpilot_session=[^;]+/);
    if (match) cookie = match[0];
    if (/stokpilot_session=;/.test(setCookie)) cookie = "";
  }
  return res;
}

function log(ok, msg) {
  console.log(`${ok ? "OK  " : "FAIL"} ${msg}`);
  assert.ok(ok, msg);
}

const unauth = await call("/api/dashboard");
log(unauth.status === 401, "GET /api/dashboard tanpa sesi → 401");

const preview = await call("/preview");
const previewHtml = await preview.text();
log(preview.status === 200 && previewHtml.includes("StokPilot"), "GET /preview publik → 200");

const login = await call("/api/auth/login", { method: "POST", body: JSON.stringify({ demo: true }) });
log(login.status === 200 && cookie.startsWith("stokpilot_session="), "POST /api/auth/login {demo:true} → cookie sesi");
log(/HttpOnly/i.test(login.headers.get("set-cookie") || ""), "Cookie sesi HttpOnly");

const dash = await call("/api/dashboard");
const dashJson = await dash.json();
log(dash.status === 200 && dashJson.store_name === "Warung Kenanga", `GET /api/dashboard → toko ${dashJson.store_name}`);
log(dashJson.critical === 6 && dashJson.value_idr > 0, `KPI: ${dashJson.critical} SKU kritis, nilai stok ${dashJson.value_idr}`);

const badBudget = await call("/api/agent/runs", {
  method: "POST",
  body: JSON.stringify({ instruction: "Restock", budget_idr: 50000 }),
});
log(badBudget.status === 400, "POST /api/agent/runs anggaran 50.000 → 400");

const created = await call("/api/agent/runs", {
  method: "POST",
  body: JSON.stringify({
    instruction: "Siapkan restock minggu ini, anggaran Rp3.000.000, prioritaskan barang kritis.",
    budget_idr: 3000000,
  }),
});
const run = await created.json();
log(created.status === 201 && run.id, `POST /api/agent/runs → run ${run.id} (${run.status})`);

let state = run;
let steps = 0;
while (["PLANNING", "RUNNING"].includes(state.status) && steps < 12) {
  const res = await call(`/api/agent/runs/${run.id}/step`, { method: "POST", body: "{}" });
  assert.equal(res.status, 200, "step harus 200");
  state = await res.json();
  steps++;
}
log(state.status === "WAITING_APPROVAL", `Step agen (${steps} panggilan) → ${state.status}`);
log(state.orders.length === 3, `Draf PO: ${state.orders.length} PO`);
const total = state.orders.reduce((s, o) => s + o.total_idr, 0);
log(total === 2985300 && total <= 3000000, `Total draf Rp${total.toLocaleString("id-ID")} ≤ anggaran`);
log(state.orders.every((o) => o.status === "DRAFT"), "Semua PO berstatus DRAFT sebelum persetujuan");
log(!JSON.stringify(state).includes("approval_token"), "approval_token tidak bocor di respons API");
log(
  state.steps.filter((s) => s.type === "TOOL_CALL").length === 12,
  `Timeline langkah tercatat: ${state.steps.length} baris (12 panggilan tool)`,
);
log(state.orders.every((o) => o.items.every((i) => Array.isArray(i.offers) && i.offers.length >= 3)), "Item draf membawa daftar offers untuk edit pemasok");

const lines = state.orders.flatMap((o) => o.items.map((i) => ({ sku: i.sku, qty: i.qty, supplier_id: o.supplier_id })));
const belowMoq = await call(`/api/approvals/${run.id}`, {
  method: "POST",
  body: JSON.stringify({
    decision: "EDIT",
    edits: lines.map((l) => (l.sku === "MI01" ? { ...l, qty: 5 } : l)),
  }),
});
const belowMoqBody = await belowMoq.json();
log(belowMoq.status === 400 && /MOQ/i.test(belowMoqBody.error), `EDIT qty di bawah MOQ ditolak: ${belowMoqBody.error}`);

const overBudget = await call(`/api/approvals/${run.id}`, {
  method: "POST",
  body: JSON.stringify({
    decision: "EDIT",
    edits: lines.map((l) => (l.sku === "BR05" ? { ...l, qty: 50 } : l)),
  }),
});
const overBudgetBody = await overBudget.json();
log(overBudget.status === 400 && /anggaran/i.test(overBudgetBody.error), `EDIT melebihi anggaran ditolak: ${overBudgetBody.error}`);

const approve = await call(`/api/approvals/${run.id}`, {
  method: "POST",
  body: JSON.stringify({ decision: "APPROVE" }),
});
const done = await approve.json();
log(approve.status === 200 && done.status === "COMPLETED", `Setujui → ${done.status}: ${done.summary}`);
log(done.orders.every((o) => o.status === "SENT"), "Semua PO berstatus SENT");
log(done.orders.every((o) => /^(SIM-|SH-)/.test(o.external_confirmation || "")), `Konfirmasi Supplier Hub: ${done.orders.map((o) => o.external_confirmation).join(", ")}`);
log(done.orders.every((o) => typeof o.email_message_id === "string" && o.email_message_id.length > 0), "Email PO tercatat dengan message id (simulasi atau Resend)");
log(done.audit_logs.some((a) => a.actor === "HUMAN") && done.audit_logs.some((a) => a.actor === "SYSTEM"), "Audit log mencatat HUMAN + SYSTEM");

const again = await call(`/api/approvals/${run.id}`, {
  method: "POST",
  body: JSON.stringify({ decision: "APPROVE" }),
});
log(again.status === 409, "Klik Setujui dua kali → 409 (tidak kirim ulang)");

const csvRes = await call(`/api/reports/${run.id}?format=csv`);
const csv = await csvRes.text();
log(csvRes.status === 200 && /text\/csv/.test(csvRes.headers.get("content-type") || ""), "GET laporan CSV → text/csv");
log(csv.includes('"BR05","Beras 5 kg","13"') && /(SIM-|SH-)/.test(csv), "CSV memuat item, harga, konfirmasi");

const pdfRes = await call(`/api/reports/${run.id}?format=pdf`);
const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
log(pdfRes.status === 200 && pdfBuf.subarray(0, 5).toString("latin1") === "%PDF-", `GET laporan PDF → ${pdfBuf.length} byte`);

const hist = await call("/api/history");
const histJson = await hist.json();
log(hist.status === 200 && histJson.runs[0].id === run.id && histJson.runs[0].status === "COMPLETED", "GET /api/history memuat run terbaru");

const dash2 = await call("/api/dashboard");
const dash2Json = await dash2.json();
log(dash2Json.critical === 0, `Setelah restock: ${dash2Json.critical} SKU kritis`);

const created2 = await call("/api/agent/runs", {
  method: "POST",
  body: JSON.stringify({ instruction: "Cek stok aman setelah restock.", budget_idr: 3000000 }),
});
let state2 = await created2.json();
let steps2 = 0;
while (["PLANNING", "RUNNING"].includes(state2.status) && steps2 < 12) {
  const res = await call(`/api/agent/runs/${state2.id}/step`, { method: "POST", body: "{}" });
  state2 = await res.json();
  steps2++;
}
log(state2.status === "COMPLETED" && state2.orders.length === 0, `Run kedua → ${state2.status}: ${state2.summary}`);

const logout = await call("/api/auth/logout", { method: "POST", body: "{}" });
log(logout.status === 200 && cookie === "", "POST /api/auth/logout menghapus cookie");
const afterLogout = await call("/api/dashboard");
log(afterLogout.status === 401, "Setelah logout GET /api/dashboard → 401");

console.log("\nSMOKE TEST LULUS");
