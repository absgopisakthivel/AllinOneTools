import { NextResponse } from "next/server";
import {
  applyRedactionsToPdf,
  PdfValidationError,
} from "@/app/tools/redact-pdf/redactEngine";

export const runtime = "nodejs";

function sanitizeOutputName(rawName) {
  const base = String(rawName || "document")
    .replace(/\.pdf$/i, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${base || "document"}-redacted.pdf`;
}

export async function POST(request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const redactionsRaw = formData.get("redactions");

    if (!file || typeof file === "string") {
      return NextResponse.json(
        { error: "Please upload a PDF file.", code: "MISSING_FILE" },
        { status: 400 }
      );
    }

    if (typeof redactionsRaw !== "string") {
      return NextResponse.json(
        { error: "Missing redactions payload.", code: "MISSING_REDACTIONS" },
        { status: 400 }
      );
    }

    let redactions;
    try {
      redactions = JSON.parse(redactionsRaw);
    } catch {
      return NextResponse.json(
        { error: "Invalid redactions JSON payload.", code: "INVALID_REDACTIONS" },
        { status: 400 }
      );
    }

    const pageImages = new Map();
    for (const [key, value] of formData.entries()) {
      if (!key.startsWith("pageImage_") || typeof value === "string") continue;
      const pageNum = Number(key.replace("pageImage_", ""));
      if (Number.isInteger(pageNum) && pageNum >= 1) {
        pageImages.set(pageNum, new Uint8Array(await value.arrayBuffer()));
      }
    }

    const pdfBytes = new Uint8Array(await file.arrayBuffer());
    const { pdfBytes: outputBytes, verification } = await applyRedactionsToPdf({
      pdfBytes,
      redactions,
      pageImages,
    });

    const outName = sanitizeOutputName(file.name);

    return new NextResponse(Buffer.from(outputBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${outName}"`,
        "X-Redacted-Pages": String(verification.redactedPageCount),
        "X-Redacted-Boxes": String(verification.totalBoxesApplied),
        "X-Verification-Clean": String(verification.verifiedClean),
      },
    });
  } catch (err) {
    if (err instanceof PdfValidationError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 422 }
      );
    }

    return NextResponse.json(
      {
        error: "An unexpected error occurred while redacting the PDF.",
        code: "REDACT_FAILED",
      },
      { status: 500 }
    );
  }
}
