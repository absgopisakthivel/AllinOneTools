import { NextResponse } from "next/server";
import { buildPdfReport, buildTxtReport } from "@/app/tools/compare-pdf/compareEngine";

export const runtime = "nodejs";

export async function POST(request) {
  try {
    const body = await request.json();
    const format = body?.format === "txt" ? "txt" : "pdf";
    const reportData = body?.reportData;

    if (!reportData || !reportData.original || !reportData.modified || !Array.isArray(reportData.pages)) {
      return NextResponse.json(
        { error: "Missing comparison report data." },
        { status: 400 }
      );
    }

    if (format === "txt") {
      const text = buildTxtReport(reportData);
      return new NextResponse(text, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": 'attachment; filename="pdf-comparison-report.txt"',
        },
      });
    }

    const pdfBytes = await buildPdfReport(reportData);
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="pdf-comparison-report.pdf"',
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Could not generate the comparison report." },
      { status: 500 }
    );
  }
}
