import { PDFDocument, rgb } from "pdf-lib";

export const MAX_PDF_BYTES = 25 * 1024 * 1024;

export class PdfValidationError extends Error {
  /**
   * Represents a user-facing PDF validation or parsing failure.
   */
  constructor(code, message, options = undefined) {
    super(message, options);
    this.name = "PdfValidationError";
    this.code = code;
  }
}

let pdfjsPromise = null;

async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      if (!globalThis.pdfjsWorker) {
        globalThis.pdfjsWorker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
      }
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      if (!pdfjs.GlobalWorkerOptions.workerSrc) {
        pdfjs.GlobalWorkerOptions.workerSrc = "pdfjs-dist/legacy/build/pdf.worker.mjs";
      }
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

export function toPureUint8Array(buffer) {
  if (!buffer) return new Uint8Array(0);
  if (typeof Buffer !== "undefined" && Buffer.isBuffer(buffer)) {
    return new Uint8Array(buffer);
  }
  if (buffer instanceof Uint8Array) {
    return buffer;
  }
  return new Uint8Array(buffer);
}

function hasPdfSignature(bytes) {
  const limit = Math.min(bytes.length, 1024);
  let header = "";
  for (let i = 0; i < limit; i++) {
    header += String.fromCharCode(bytes[i]);
  }
  return header.includes("%PDF-");
}

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function buildTextBoxes(items, viewport, pdfjsUtil) {
  const boxes = [];
  for (const item of items) {
    if (!item || typeof item.str !== "string" || !item.str.trim()) continue;

    const tx = pdfjsUtil.transform(viewport.transform, item.transform);
    const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(item.height) || 12;
    const rawWidth = Math.max(Number(item.width) || 0, fontHeight * 0.35);

    const leftPx = tx[4];
    const topPx = tx[5] - fontHeight * 0.86;
    const boxHeightPx = fontHeight * 1.16;

    const x = clamp01(leftPx / viewport.width);
    const y = clamp01(topPx / viewport.height);
    const width = clamp01(rawWidth / viewport.width);
    const height = clamp01(boxHeightPx / viewport.height);

    if (width <= 0 || height <= 0) continue;

    boxes.push({
      str: item.str,
      x,
      y,
      width: Math.min(width, 1 - x),
      height: Math.min(height, 1 - y),
    });
  }
  return boxes;
}

/**
 * Validates raw PDF bytes and extracts per-page dimensions and normalized text bounding boxes.
 */
export async function inspectPdfForRedaction(buffer, fileName = "document.pdf") {
  const bytes = toPureUint8Array(buffer);

  if (bytes.byteLength === 0) {
    throw new PdfValidationError("EMPTY_FILE", `"${fileName}" is empty.`);
  }

  if (bytes.byteLength > MAX_PDF_BYTES) {
    throw new PdfValidationError(
      "FILE_TOO_LARGE",
      `"${fileName}" exceeds the 25 MB limit.`
    );
  }

  if (!hasPdfSignature(bytes)) {
    throw new PdfValidationError(
      "INVALID_PDF",
      `"${fileName}" is not a valid PDF file (missing %PDF header).`
    );
  }

  const pdfjs = await getPdfJs();
  let doc;

  try {
    doc = await pdfjs.getDocument({
      data: bytes.slice(),
      useSystemFonts: true,
      isEvalSupported: false,
      verbosity: 0,
    }).promise;
  } catch (err) {
    if (err?.name === "PasswordException") {
      throw new PdfValidationError(
        "ENCRYPTED_PDF",
        `"${fileName}" is password-protected or encrypted. Unlock it before redacting.`,
        { cause: err }
      );
    }
    throw new PdfValidationError(
      "CORRUPTED_PDF",
      `"${fileName}" appears invalid or corrupted and could not be opened.`,
      { cause: err }
    );
  }

  try {
    const pageCount = doc.numPages || 0;
    if (pageCount === 0) {
      throw new PdfValidationError(
        "EMPTY_PDF",
        `"${fileName}" contains 0 pages.`
      );
    }

    const pages = [];
    let totalChars = 0;

    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await doc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      const textItems = buildTextBoxes(textContent.items, viewport, pdfjs.Util);

      for (const item of textItems) {
        totalChars += item.str.trim().length;
      }

      pages.push({
        pageNumber: pageNum,
        width: viewport.width,
        height: viewport.height,
        textItems,
      });

      page.cleanup?.();
    }

    return {
      name: fileName,
      size: bytes.byteLength,
      pageCount,
      hasSelectableText: totalChars > 0,
      pages,
    };
  } finally {
    await doc.destroy?.();
  }
}

/**
 * Builds a clean, permanently redacted PDF by replacing redacted pages with flattened
 * high-DPI rasterized images (with opaque black redaction regions baked in) so no
 * original text operators, fonts, or selectable text survive on redacted pages.
 */
export async function applyRedactionsToPdf({
  pdfBytes,
  redactions = [],
  pageImages = new Map(),
}) {
  const bytes = toPureUint8Array(pdfBytes);
  if (bytes.byteLength === 0) {
    throw new PdfValidationError("EMPTY_FILE", "The PDF file is empty.");
  }
  if (!hasPdfSignature(bytes)) {
    throw new PdfValidationError(
      "INVALID_PDF",
      "The file is not a valid PDF document."
    );
  }
  if (!Array.isArray(redactions) || redactions.length === 0) {
    throw new PdfValidationError(
      "NO_REDACTIONS",
      "Add at least one redaction box before applying redactions."
    );
  }

  // Validate with pdfjs first so encrypted/corrupted files yield clear errors.
  const pdfjs = await getPdfJs();
  let checkDoc;
  try {
    checkDoc = await pdfjs.getDocument({
      data: bytes.slice(),
      useSystemFonts: true,
      isEvalSupported: false,
      verbosity: 0,
    }).promise;
    await checkDoc.destroy?.();
  } catch (err) {
    if (err?.name === "PasswordException") {
      throw new PdfValidationError(
        "ENCRYPTED_PDF",
        "This PDF is password-protected or encrypted. Unlock it before redacting.",
        { cause: err }
      );
    }
    throw new PdfValidationError(
      "CORRUPTED_PDF",
      "This PDF appears invalid or corrupted and could not be processed.",
      { cause: err }
    );
  }

  let srcDoc;
  try {
    srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  } catch (err) {
    throw new PdfValidationError(
      "CORRUPTED_PDF",
      "Could not load the PDF structure for redaction.",
      { cause: err }
    );
  }

  const pageCount = srcDoc.getPageCount();
  const redactionsByPage = new Map();

  for (const box of redactions) {
    const pageNum = Number(box?.pageNumber);
    if (!Number.isInteger(pageNum) || pageNum < 1 || pageNum > pageCount) continue;
    const x = clamp01(Number(box.x));
    const y = clamp01(Number(box.y));
    const width = clamp01(Number(box.width));
    const height = clamp01(Number(box.height));
    if (width <= 0 || height <= 0) continue;

    if (!redactionsByPage.has(pageNum)) {
      redactionsByPage.set(pageNum, []);
    }
    redactionsByPage.get(pageNum).push({ x, y, width, height });
  }

  if (redactionsByPage.size === 0) {
    throw new PdfValidationError(
      "NO_REDACTIONS",
      "No valid redaction areas were provided."
    );
  }

  const outDoc = await PDFDocument.create();
  outDoc.setProducer("AllinOneTools Redact PDF");
  outDoc.setCreator("AllinOneTools");

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const boxes = redactionsByPage.get(pageNum);
    if (!boxes || boxes.length === 0) {
      const [copied] = await outDoc.copyPages(srcDoc, [pageNum - 1]);
      outDoc.addPage(copied);
      continue;
    }

    const srcPage = srcDoc.getPage(pageNum - 1);
    const { width, height } = srcPage.getSize();
    const cleanPage = outDoc.addPage([width, height]);

    const pngBytes = pageImages.get(pageNum);
    if (!pngBytes || pngBytes.byteLength === 0) {
      throw new PdfValidationError(
        "MISSING_FLATTENED_PAGE",
        `Missing rasterized image for redacted page ${pageNum}.`
      );
    }

    const embeddedPng = await outDoc.embedPng(pngBytes);
    cleanPage.drawImage(embeddedPng, {
      x: 0,
      y: 0,
      width,
      height,
    });

    // Also stamp crisp vector black boxes over the exact redacted regions on the flattened page.
    for (const box of boxes) {
      const rectW = box.width * width;
      const rectH = box.height * height;
      const rectX = box.x * width;
      const rectY = height - (box.y + box.height) * height;

      cleanPage.drawRectangle({
        x: rectX,
        y: rectY,
        width: rectW,
        height: rectH,
        color: rgb(0, 0, 0),
      });
    }
  }

  const finalBytes = new Uint8Array(await outDoc.save({ useObjectStreams: true }));

  // Post-redaction verification: verify 0 extractable text chars remain on redacted pages.
  let remainingTextCharsOnRedactedPages = 0;
  const verifyDoc = await pdfjs.getDocument({
    data: finalBytes.slice(),
    useSystemFonts: true,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;

  try {
    for (const pageNum of redactionsByPage.keys()) {
      const p = await verifyDoc.getPage(pageNum);
      const tc = await p.getTextContent();
      for (const item of tc.items) {
        if (item?.str) {
          remainingTextCharsOnRedactedPages += item.str.trim().length;
        }
      }
      p.cleanup?.();
    }
  } finally {
    await verifyDoc.destroy?.();
  }

  return {
    pdfBytes: finalBytes,
    verification: {
      redactedPageCount: redactionsByPage.size,
      totalBoxesApplied: Array.from(redactionsByPage.values()).reduce(
        (sum, list) => sum + list.length,
        0
      ),
      remainingTextCharsOnRedactedPages,
      verifiedClean: remainingTextCharsOnRedactedPages === 0,
    },
  };
}
