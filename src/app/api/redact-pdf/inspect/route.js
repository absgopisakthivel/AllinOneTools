import { NextResponse } from "next/server";
import {
  inspectPdfForRedaction,
  PdfValidationError,
} from "@/app/tools/redact-pdf/redactEngine";

export const runtime = "nodejs";

export async function POST(request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || typeof file === "string") {
      return NextResponse.json(
        { error: "Please upload a PDF file.", code: "MISSING_FILE" },
        { status: 400 }
      );
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    const result = await inspectPdfForRedaction(buffer, file.name || "document.pdf");
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof PdfValidationError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 422 }
      );
    }

    return NextResponse.json(
      {
        error: "An unexpected error occurred while reading the PDF file.",
        code: "INSPECT_FAILED",
      },
      { status: 500 }
    );
  }
}
