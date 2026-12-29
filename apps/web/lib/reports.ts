import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Db } from "./db";
import { loadRun } from "./agent/repo";
import { toIso } from "./agent/dto";
import { rupiah } from "./analytics";

export type ReportItem = {
  sku: string;
  name: string;
  qty: number;
  unit_price_idr: number;
  subtotal_idr: number;
  rationale: string;
};

export type ReportOrder = {
  id: string;
  supplier_id: string;
  supplier_name: string;
  status: string;
  total_idr: number;
  external_confirmation: string | null;
  email_message_id: string | null;
  approved_at: string | null;
  sent_at: string | null;
  items: ReportItem[];
};

export type ReportData = {
  run: {
    id: string;
    instruction: string;
    budget_idr: number;
    status: string;
    summary: string | null;
    provider: string | null;
    created_at: string;
    finished_at: string | null;
  };
  orders: ReportOrder[];
  total_idr: number;
};

export async function loadReportData(db: Db, ownerId: string, runId: string): Promise<ReportData | null> {
  const run = await loadRun(db, ownerId, runId);
  if (!run) return null;
  const posRes = await db.query(
    `select * from purchase_orders where run_id = $1 and owner_id = $2 and status <> 'REJECTED'
     order by created_at, supplier_id`,
    [runId, ownerId],
  );
  const orders: ReportOrder[] = [];
  for (const po of posRes.rows) {
    const itemsRes = await db.query(
      "select sku, name, qty, unit_price_idr, subtotal_idr, rationale from purchase_order_items where po_id = $1 order by sku",
      [po.id],
    );
    orders.push({
      id: po.id,
      supplier_id: po.supplier_id,
      supplier_name: po.supplier_name,
      status: po.status,
      total_idr: Number(po.total_idr),
      external_confirmation: po.external_confirmation ?? null,
      email_message_id: po.email_message_id ?? null,
      approved_at: toIso(po.approved_at),
      sent_at: toIso(po.sent_at),
      items: itemsRes.rows.map((i) => ({
        sku: i.sku,
        name: i.name,
        qty: Number(i.qty),
        unit_price_idr: Number(i.unit_price_idr),
        subtotal_idr: Number(i.subtotal_idr),
        rationale: i.rationale ?? "",
      })),
    });
  }
  return {
    run: {
      id: run.id,
      instruction: run.instruction,
      budget_idr: Number(run.budget_idr),
      status: run.status,
      summary: run.summary ?? null,
      provider: run.provider ?? null,
      created_at: toIso(run.created_at)!,
      finished_at: toIso(run.finished_at),
    },
    orders,
    total_idr: orders.reduce((sum, o) => sum + o.total_idr, 0),
  };
}

function csvCell(value: string): string {
  return '"' + value.replaceAll('"', '""') + '"';
}

/** CSV laporan restock; kolom sama dengan demo UI (PO, Pemasok, SKU, Barang, Jumlah, Harga, Subtotal, Alasan, Persetujuan, Konfirmasi, Email). */
export function buildCsv(data: ReportData): string {
  const rows: string[][] = [
    ["PO", "Pemasok", "SKU", "Barang", "Jumlah", "Harga", "Subtotal", "Alasan", "Persetujuan", "Konfirmasi", "Email"],
  ];
  for (const po of data.orders) {
    for (const item of po.items) {
      rows.push([
        po.id,
        po.supplier_name,
        item.sku,
        item.name,
        String(item.qty),
        String(item.unit_price_idr),
        String(item.subtotal_idr),
        item.rationale,
        po.approved_at ?? "",
        po.external_confirmation ?? "",
        po.email_message_id ?? "",
      ]);
    }
  }
  const body = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  return "\ufeff" + body + "\r\n";
}

const PDF_CHAR_MAP: Record<string, string> = {
  "≤": "<=",
  "≥": ">=",
  "→": "->",
  "←": "<-",
  "±": "+/-",
  "✓": "OK",
  "•": "-",
  "–": "-",
  "—": "-",
  "‘": "'",
  "’": "'",
  "“": '"',
  "”": '"',
  "…": "...",
  "\u00a0": " ",
};

function pdfSafe(text: string): string {
  return Array.from(String(text ?? ""))
    .map((ch) => {
      if (PDF_CHAR_MAP[ch] !== undefined) return PDF_CHAR_MAP[ch];
      const code = ch.codePointAt(0)!;
      if (code < 32) return " ";
      if (code <= 255) return ch;
      return "?";
    })
    .join("");
}

function wrap(text: string, font: any, size: number, maxWidth: number): string[] {
  const words = pdfSafe(text).split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? current + " " + word : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      // potong kata yang terlalu panjang
      let rest = word;
      while (font.widthOfTextAtSize(rest, size) > maxWidth) {
        let cut = rest.length;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > maxWidth) cut--;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      current = rest;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

export async function buildPdf(data: ReportData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`StokPilot — Laporan Restock ${data.run.id}`);
  pdf.setAuthor("StokPilot — TigaPilot");
  pdf.setSubject("Laporan restock (data sintetis)");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;
  const ink = rgb(0.07, 0.1, 0.15);
  const muted = rgb(0.36, 0.4, 0.45);
  const accent = rgb(0.31, 0.35, 0.85);

  let page = pdf.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const newPageIfNeeded = (needed: number) => {
    if (y - needed < margin + 24) {
      page = pdf.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };
  const draw = (text: string, opts: { font?: any; size?: number; color?: any; gap?: number; x?: number } = {}) => {
    const font = opts.font ?? regular;
    const size = opts.size ?? 10;
    const gap = opts.gap ?? 4;
    const lines = wrap(text, font, size, maxWidth - ((opts.x ?? margin) - margin));
    for (const line of lines) {
      newPageIfNeeded(size + gap);
      page.drawText(line, { x: opts.x ?? margin, y: y - size, size, font, color: opts.color ?? ink });
      y -= size + gap;
    }
  };

  draw("StokPilot — Laporan Restock", { font: bold, size: 20, color: accent, gap: 8 });
  draw(`Run ${data.run.id}`, { size: 9, color: muted });
  draw(`Dibuat: ${data.run.created_at}${data.run.finished_at ? " · Selesai: " + data.run.finished_at : ""}`, {
    size: 9,
    color: muted,
    gap: 10,
  });
  draw(`Instruksi pemilik: "${data.run.instruction}"`, { size: 10, gap: 4 });
  draw(
    `Status: ${data.run.status} · Anggaran: ${rupiah(data.run.budget_idr)} · Total PO: ${rupiah(data.total_idr)} · Provider: ${data.run.provider ?? "-"}`,
    { size: 10, gap: 4 },
  );
  if (data.run.summary) draw(`Ringkasan: ${data.run.summary}`, { size: 10, gap: 10 });
  y -= 6;

  if (data.orders.length === 0) {
    draw("Tidak ada Purchase Order pada run ini.", { size: 11, gap: 8 });
  }

  for (const po of data.orders) {
    newPageIfNeeded(70);
    y -= 6;
    page.drawLine({
      start: { x: margin, y },
      end: { x: pageWidth - margin, y },
      thickness: 1,
      color: rgb(0.85, 0.83, 0.78),
    });
    y -= 14;
    draw(`PO ${po.id.slice(0, 8).toUpperCase()} · ${po.supplier_name} · ${po.status}`, { font: bold, size: 12, gap: 6 });
    draw(
      `Konfirmasi Supplier Hub: ${po.external_confirmation ?? "belum ada"} · Email Resend: ${po.email_message_id ?? "belum ada"} · Total: ${rupiah(po.total_idr)}`,
      { size: 9, color: muted, gap: 6 },
    );
    for (const item of po.items) {
      draw(`${item.sku} · ${item.name}`, { font: bold, size: 10, gap: 2 });
      draw(`   ${item.qty} × ${rupiah(item.unit_price_idr)} = ${rupiah(item.subtotal_idr)}`, { size: 10, gap: 2 });
      draw(`   Alasan: ${item.rationale}`, { size: 9, color: muted, gap: 6 });
    }
  }

  draw(
    "Data sintetis untuk demo TigaPilot — StokPilot. Angka dihitung mesin deterministik dan dicatat di basis data.",
    { size: 8, color: muted, gap: 2 },
  );

  return pdf.save();
}
