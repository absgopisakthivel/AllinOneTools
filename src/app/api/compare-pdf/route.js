import { NextResponse } from "next/server";
import { comparePdfBuffers, PdfValidationError } from "@/app/tools/compare-pdf/compareEngine";

export const runtime = "nodejs";

export async function POST(request) {
  try {
    const formData = await request.formData();
    const originalFile = formData.get("original");
    const modifiedFile = formData.get("modified");

    if (!originalFile || typeof originalFile === "string") {
      return NextResponse.json(
        { error: "Please upload the Original PDF file.", code: "MISSING_ORIGINAL" },
        { status: 400 }
      );
    }

    if (!modifiedFile || typeof modifiedFile === "string") {
      return NextResponse.json(
        { error: "Please upload the Modified PDF file.", code: "MISSING_MODIFIED" },
        { status: 400 }
      );
    }

    const [origArrayBuffer, modArrayBuffer] = await Promise.all([
      originalFile.arrayBuffer(),
      modifiedFile.arrayBuffer(),
    ]);

    const result = await comparePdfBuffers(
      new Uint8Array(origArrayBuffer),
      originalFile.name || "original.pdf",
      new Uint8Array(modArrayBuffer),
      modifiedFile.name || "modified.pdf"
    );

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof PdfValidationError) {
      return NextResponse.json(
        { error: err.message, code: err.code, target: err.target },
        { status: 422 }
      );
    }

    return NextResponse.json(
      {
        error: "An unexpected error occurred while comparing the PDF files.",
        code: "COMPARE_FAILED",
      },
      { status: 500 }
    );
  }
}
