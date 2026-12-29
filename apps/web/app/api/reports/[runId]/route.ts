import { NextResponse } from "next/server";
import { getReadyDb } from "../../../../lib/runtime";
import { authed, jsonError } from "../../../../lib/api";
import { loadReportData, buildCsv, buildPdf } from "../../../../lib/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const db = await getReadyDb();
    const { ctx } = await authed(request, db);
    const format = (new URL(request.url).searchParams.get("format") || "csv").toLowerCase();
    if (!["csv", "pdf"].includes(format)) {
      return NextResponse.json({ error: "format harus csv atau pdf." }, { status: 400 });
    }
    const data = await loadReportData(db, ctx.ownerId, runId);
    if (!data) return NextResponse.json({ error: "Rencana tidak ditemukan." }, { status: 404 });
    const shortId = data.run.id.slice(0, 8);
    if (format === "csv") {
      const csv = buildCsv(data);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="StokPilot-${shortId}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }
    const pdf = await buildPdf(data);
    return new NextResponse(Buffer.from(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="StokPilot-${shortId}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
