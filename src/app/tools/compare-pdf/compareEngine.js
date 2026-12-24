import { diffArrays, diffWordsWithSpace } from "diff";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export const MAX_PDF_BYTES = 25 * 1024 * 1024;

export class PdfValidationError extends Error {
  /**
   * Represents a user-facing PDF validation or parsing failure.
   */
  constructor(code, message, target = null, options = undefined) {
    super(message, options);
    this.name = "PdfValidationError";
    this.code = code;
    this.target = target;
  }
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function hasPdfSignature(bytes) {
  const limit = Math.min(bytes.length, 1024);
  let header = "";
  for (let i = 0; i < limit; i++) {
    header += String.fromCharCode(bytes[i]);
  }
  return header.includes("%PDF-");
}

function reconstructLinesFromItems(items) {
  if (!Array.isArray(items) || items.length === 0) return [];

  const positioned = [];
  for (const item of items) {
    if (!item || typeof item.str !== "string") continue;
    if (!item.str.trim() && !item.hasEOL) continue;
    const transform = item.transform || [1, 0, 0, 1, 0, 0];
    positioned.push({
      str: item.str,
      x: Number(transform[4]) || 0,
      y: Number(transform[5]) || 0,
      width: Number(item.width) || 0,
      hasEOL: Boolean(item.hasEOL),
    });
  }

  if (positioned.length === 0) return [];

  // Sort top-to-bottom (descending Y in PDF user space), then left-to-right.
  positioned.sort((a, b) => {
    const dy = b.y - a.y;
    if (Math.abs(dy) > 3.5) return dy;
    return a.x - b.x;
  });

  const rows = [];
  for (const item of positioned) {
    const lastRow = rows.at(-1);
    if (!lastRow || Math.abs(lastRow.y - item.y) > 3.5) {
      rows.push({ y: item.y, items: [item] });
    } else {
      lastRow.items.push(item);
    }
  }

  const lines = [];
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    let lineText = "";
    let prevEnd = null;
    for (const part of row.items) {
      const piece = part.str;
      if (prevEnd !== null && part.x - prevEnd > 2.5 && !lineText.endsWith(" ") && !piece.startsWith(" ")) {
        lineText += " ";
      }
      lineText += piece;
      prevEnd = part.x + part.width;
    }
    const normalized = lineText.replace(/\s+/g, " ").trim();
    if (normalized) {
      lines.push(normalized);
    }
  }

  return lines;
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

/**
 * Validates raw PDF bytes and extracts structured text per page using pdfjs-dist.
 */
export async function validateAndExtractPdf(buffer, fileName, targetLabel) {
  if (!buffer || buffer.byteLength === 0) {
    throw new PdfValidationError(
      "EMPTY_FILE",
      `${targetLabel} ("${fileName}") is empty.`,
      targetLabel
    );
  }

  if (buffer.byteLength > MAX_PDF_BYTES) {
    throw new PdfValidationError(
      "FILE_TOO_LARGE",
      `${targetLabel} ("${fileName}") exceeds the ${formatBytes(MAX_PDF_BYTES)} limit.`,
      targetLabel
    );
  }

  const bytes = Buffer.isBuffer(buffer)
    ? new Uint8Array(buffer)
    : buffer instanceof Uint8Array
    ? buffer
    : new Uint8Array(buffer);
  if (!hasPdfSignature(bytes)) {
    throw new PdfValidationError(
      "INVALID_PDF",
      `${targetLabel} ("${fileName}") is not a valid PDF file (missing %PDF header).`,
      targetLabel
    );
  }

  const pdfjs = await getPdfJs();
  const { OPS } = pdfjs;

  let doc;
  try {
    const loadingTask = pdfjs.getDocument({
      data: bytes.slice(),
      useSystemFonts: true,
      isEvalSupported: false,
      verbosity: 0,
    });
    doc = await loadingTask.promise;
  } catch (err) {
    if (err?.name === "PasswordException") {
      throw new PdfValidationError(
        "ENCRYPTED_PDF",
        `${targetLabel} ("${fileName}") is password-protected or encrypted. Unlock it before comparing.`,
        targetLabel,
        { cause: err }
      );
    }
    throw new PdfValidationError(
      "CORRUPTED_PDF",
      `${targetLabel} ("${fileName}") appears invalid or corrupted and could not be parsed.`,
      targetLabel,
      { cause: err }
    );
  }

  try {
    const pageCount = doc.numPages || 0;
    if (pageCount === 0) {
      throw new PdfValidationError(
        "EMPTY_PDF",
        `${targetLabel} ("${fileName}") contains 0 pages.`,
        targetLabel
      );
    }

    const pages = [];
    const scannedPages = [];
    let totalChars = 0;

    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await doc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const lines = reconstructLinesFromItems(textContent.items);
      const text = lines.join("\n");
      totalChars += text.length;

      let hasImages = false;
      if (lines.length === 0) {
        try {
          const ops = await page.getOperatorList();
          hasImages = ops.fnArray.some(
            (fn) =>
              fn === OPS.paintImageXObject ||
              fn === OPS.paintInlineImageXObject ||
              fn === OPS.paintImageMaskXObject
          );
        } catch {
          hasImages = false;
        }
        scannedPages.push(pageNum);
      }

      pages.push({
        pageNumber: pageNum,
        lines,
        text,
        hasImages,
        isScannedPage: lines.length === 0,
      });

      page.cleanup?.();
    }

    const isScanned = totalChars === 0;

    return {
      name: fileName,
      size: bytes.byteLength,
      pageCount,
      totalChars,
      isScanned,
      scannedPages,
      pages,
    };
  } finally {
    await doc.destroy?.();
  }
}

function buildWordDiff(oldText, newText) {
  return diffWordsWithSpace(oldText, newText).map((part) => ({
    value: part.value,
    type: part.added ? "added" : part.removed ? "removed" : "unchanged",
  }));
}

function lineSimilarity(a, b) {
  const wordsA = a.toLowerCase().split(/\s+/).filter(Boolean);
  const wordsB = b.toLowerCase().split(/\s+/).filter(Boolean);
  if (wordsA.length === 0 || wordsB.length === 0) return 0;
  const setB = new Set(wordsB);
  let shared = 0;
  for (const w of wordsA) {
    if (setB.has(w)) shared++;
  }
  return (2 * shared) / (wordsA.length + wordsB.length);
}

/**
 * Compares two extracted PDF page objects and classifies lines as added, removed, modified, or unchanged.
 */
function compareSinglePage(pageNumber, origPage, modPage) {
  if (origPage && !modPage) {
    const rows = origPage.lines.map((line, idx) => ({
      type: "removed",
      origLineNum: idx + 1,
      modLineNum: null,
      oldText: line,
      newText: null,
      wordDiff: null,
    }));
    return {
      pageNumber,
      status: "removed-page",
      origExists: true,
      modExists: false,
      origScanned: origPage.isScannedPage,
      modScanned: false,
      counts: {
        added: 0,
        removed: rows.length,
        modified: 0,
        unchanged: 0,
      },
      hasChanges: true,
      rows,
    };
  }

  if (!origPage && modPage) {
    const rows = modPage.lines.map((line, idx) => ({
      type: "added",
      origLineNum: null,
      modLineNum: idx + 1,
      oldText: null,
      newText: line,
      wordDiff: null,
    }));
    return {
      pageNumber,
      status: "added-page",
      origExists: false,
      modExists: true,
      origScanned: false,
      modScanned: modPage.isScannedPage,
      counts: {
        added: rows.length,
        removed: 0,
        modified: 0,
        unchanged: 0,
      },
      hasChanges: true,
      rows,
    };
  }

  const chunks = diffArrays(origPage.lines, modPage.lines);

  const rows = [];
  let origLineNum = 1;
  let modLineNum = 1;
  let added = 0;
  let removed = 0;
  let modified = 0;
  let unchanged = 0;

  let i = 0;
  while (i < chunks.length) {
    const curr = chunks[i];
    const next = chunks[i + 1];

    if (curr.removed && next?.added) {
      const oldLines = curr.value;
      const newLines = next.value;
      const pairedCount = Math.min(oldLines.length, newLines.length);

      for (let k = 0; k < pairedCount; k++) {
        if (lineSimilarity(oldLines[k], newLines[k]) >= 0.25) {
          rows.push({
            type: "modified",
            origLineNum: origLineNum++,
            modLineNum: modLineNum++,
            oldText: oldLines[k],
            newText: newLines[k],
            wordDiff: buildWordDiff(oldLines[k], newLines[k]),
          });
          modified++;
        } else {
          rows.push({
            type: "removed",
            origLineNum: origLineNum++,
            modLineNum: null,
            oldText: oldLines[k],
            newText: null,
            wordDiff: null,
          });
          removed++;
          rows.push({
            type: "added",
            origLineNum: null,
            modLineNum: modLineNum++,
            oldText: null,
            newText: newLines[k],
            wordDiff: null,
          });
          added++;
        }
      }

      for (let k = pairedCount; k < oldLines.length; k++) {
        rows.push({
          type: "removed",
          origLineNum: origLineNum++,
          modLineNum: null,
          oldText: oldLines[k],
          newText: null,
          wordDiff: null,
        });
        removed++;
      }

      for (let k = pairedCount; k < newLines.length; k++) {
        rows.push({
          type: "added",
          origLineNum: null,
          modLineNum: modLineNum++,
          oldText: null,
          newText: newLines[k],
          wordDiff: null,
        });
        added++;
      }

      i += 2;
      continue;
    }

    if (curr.removed) {
      for (const line of curr.value) {
        rows.push({
          type: "removed",
          origLineNum: origLineNum++,
          modLineNum: null,
          oldText: line,
          newText: null,
          wordDiff: null,
        });
        removed++;
      }
      i += 1;
      continue;
    }

    if (curr.added) {
      for (const line of curr.value) {
        rows.push({
          type: "added",
          origLineNum: null,
          modLineNum: modLineNum++,
          oldText: null,
          newText: line,
          wordDiff: null,
        });
        added++;
      }
      i += 1;
      continue;
    }

    for (const line of curr.value) {
      rows.push({
        type: "unchanged",
        origLineNum: origLineNum++,
        modLineNum: modLineNum++,
        oldText: line,
        newText: line,
        wordDiff: null,
      });
      unchanged++;
    }
    i += 1;
  }

  const hasChanges = added > 0 || removed > 0 || modified > 0;
  const bothScanned = origPage.isScannedPage && modPage.isScannedPage;

  return {
    pageNumber,
    status: bothScanned ? "scanned" : hasChanges ? "changed" : "identical",
    origExists: true,
    modExists: true,
    origScanned: origPage.isScannedPage,
    modScanned: modPage.isScannedPage,
    counts: { added, removed, modified, unchanged },
    hasChanges,
    rows,
  };
}

/**
 * Compares two validated PDF files and returns summary statistics, warnings, and page-wise diffs.
 */
export async function comparePdfBuffers(origBuffer, origName, modBuffer, modName) {
  const [original, modified] = await Promise.all([
    validateAndExtractPdf(origBuffer, origName, "Original PDF"),
    validateAndExtractPdf(modBuffer, modName, "Modified PDF"),
  ]);

  const totalPages = Math.max(original.pageCount, modified.pageCount);
  const pages = [];

  let addedLines = 0;
  let removedLines = 0;
  let modifiedLines = 0;
  let unchangedLines = 0;
  let pagesWithChanges = 0;
  let identicalPages = 0;

  for (let p = 1; p <= totalPages; p++) {
    const origPage = original.pages[p - 1] || null;
    const modPage = modified.pages[p - 1] || null;
    const pageDiff = compareSinglePage(p, origPage, modPage);
    pages.push(pageDiff);

    addedLines += pageDiff.counts.added;
    removedLines += pageDiff.counts.removed;
    modifiedLines += pageDiff.counts.modified;
    unchangedLines += pageDiff.counts.unchanged;

    if (pageDiff.hasChanges) {
      pagesWithChanges++;
    } else if (!pageDiff.origScanned && !pageDiff.modScanned) {
      identicalPages++;
    }
  }

  const totalChanges = addedLines + removedLines + modifiedLines;
  const totalEvaluated = totalChanges + unchangedLines;
  const similarityPercent =
    totalEvaluated > 0
      ? Math.round((unchangedLines / totalEvaluated) * 1000) / 10
      : original.isScanned || modified.isScanned
      ? null
      : 100;

  const warnings = [];
  if (original.isScanned) {
    warnings.push(
      `Original PDF ("${original.name}") appears to be a scanned/image-only PDF (0 extractable text characters across ${original.pageCount} page${original.pageCount === 1 ? "" : "s"}). Text diffing requires selectable text or OCR; you can still inspect pages visually side by side.`
    );
  } else if (original.scannedPages.length > 0) {
    warnings.push(
      `Original PDF has no selectable text on page(s): ${original.scannedPages.join(", ")}.`
    );
  }

  if (modified.isScanned) {
    warnings.push(
      `Modified PDF ("${modified.name}") appears to be a scanned/image-only PDF (0 extractable text characters across ${modified.pageCount} page${modified.pageCount === 1 ? "" : "s"}). Text diffing requires selectable text or OCR; you can still inspect pages visually side by side.`
    );
  } else if (modified.scannedPages.length > 0) {
    warnings.push(
      `Modified PDF has no selectable text on page(s): ${modified.scannedPages.join(", ")}.`
    );
  }

  return {
    generatedAt: new Date().toISOString(),
    original: {
      name: original.name,
      size: original.size,
      pageCount: original.pageCount,
      isScanned: original.isScanned,
      scannedPages: original.scannedPages,
    },
    modified: {
      name: modified.name,
      size: modified.size,
      pageCount: modified.pageCount,
      isScanned: modified.isScanned,
      scannedPages: modified.scannedPages,
    },
    summary: {
      totalPages,
      pagesWithChanges,
      identicalPages,
      addedLines,
      removedLines,
      modifiedLines,
      unchangedLines,
      totalChanges,
      similarityPercent,
    },
    warnings,
    pages,
  };
}

/**
 * Generates a plain-text comparison report from comparePdfBuffers output.
 */
export function buildTxtReport(data) {
  const lines = [
    "================================================================",
    "AllinOneTools - PDF Comparison Report",
    "================================================================",
    `Generated: ${data.generatedAt}`,
    `Original : ${data.original.name} (${data.original.pageCount} pages, ${formatBytes(data.original.size)})`,
    `Modified : ${data.modified.name} (${data.modified.pageCount} pages, ${formatBytes(data.modified.size)})`,
    "",
    "SUMMARY OF CHANGES",
    "----------------------------------------------------------------",
    `Total Pages Compared : ${data.summary.totalPages}`,
    `Pages With Changes   : ${data.summary.pagesWithChanges}`,
    `Identical Pages      : ${data.summary.identicalPages}`,
    `Added Lines   [GREEN]: ${data.summary.addedLines}`,
    `Removed Lines [RED]  : ${data.summary.removedLines}`,
    `Modified Lines[YELLOW]: ${data.summary.modifiedLines}`,
    `Total Changes        : ${data.summary.totalChanges}`,
    `Text Similarity      : ${data.summary.similarityPercent === null ? "N/A (scanned PDF)" : `${data.summary.similarityPercent}%`}`,
    "",
  ];

  if (data.warnings?.length) {
    lines.push("WARNINGS");
    lines.push("----------------------------------------------------------------");
    for (const w of data.warnings) {
      lines.push(`! ${w}`);
    }
    lines.push("");
  }

  lines.push("PAGE-BY-PAGE DIFFERENCES");
  lines.push("================================================================");

  for (const page of data.pages) {
    lines.push("");
    lines.push(
      `--- Page ${page.pageNumber} [${page.status.toUpperCase()}] (+${page.counts.added} added, -${page.counts.removed} removed, ~${page.counts.modified} modified) ---`
    );

    if (page.origScanned || page.modScanned) {
      lines.push(
        `  Note: ${page.origScanned ? "Original page has no selectable text. " : ""}${page.modScanned ? "Modified page has no selectable text." : ""}`.trim()
      );
    }

    const changes = page.rows.filter((r) => r.type !== "unchanged");
    if (changes.length === 0) {
      lines.push("  No text differences on this page.");
      continue;
    }

    for (const row of changes) {
      if (row.type === "added") {
        lines.push(`  [+ ADDED | Mod L${row.modLineNum}] ${row.newText}`);
      } else if (row.type === "removed") {
        lines.push(`  [- REMOVED | Orig L${row.origLineNum}] ${row.oldText}`);
      } else if (row.type === "modified") {
        lines.push(`  [~ MODIFIED | Orig L${row.origLineNum} -> Mod L${row.modLineNum}]`);
        lines.push(`     Original: ${row.oldText}`);
        lines.push(`     Modified: ${row.newText}`);
      }
    }
  }

  lines.push("");
  return lines.join("\n");
}

function toWinAnsiSafe(text) {
  return String(text ?? "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "*")
    .replace(/\u2192/g, "->")
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

function wrapText(text, font, fontSize, maxWidth) {
  const safe = toWinAnsiSafe(text);
  const words = safe.split(" ");
  const out = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) out.push(current);
      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        current = word;
      } else {
        // Hard-break long tokens so lines never overflow margins
        let chunk = "";
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth) {
            out.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) out.push(current);
  return out.length ? out : [""];
}

/**
 * Generates a color-coded PDF comparison report using pdf-lib.
 */
export async function buildPdfReport(data) {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 42;
  const contentWidth = pageWidth - margin * 2;

  const colors = {
    plum: rgb(0.188, 0.129, 0.231),
    coral: rgb(0.906, 0.435, 0.318),
    cream: rgb(1, 0.973, 0.941),
    muted: rgb(0.42, 0.345, 0.404),
    border: rgb(0.91, 0.84, 0.8),
    addedBg: rgb(0.91, 0.98, 0.93),
    addedBorder: rgb(0.086, 0.639, 0.29),
    removedBg: rgb(0.996, 0.918, 0.918),
    removedBorder: rgb(0.863, 0.149, 0.149),
    modifiedBg: rgb(0.996, 0.976, 0.86),
    modifiedBorder: rgb(0.79, 0.54, 0.02),
    neutralBg: rgb(0.98, 0.965, 0.955),
  };

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ensureSpace = (neededHeight) => {
    if (y - neededHeight < margin) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  // Top Header Banner
  page.drawRectangle({
    x: margin,
    y: y - 58,
    width: contentWidth,
    height: 58,
    color: colors.plum,
  });
  page.drawRectangle({
    x: margin,
    y: y - 58,
    width: contentWidth,
    height: 4,
    color: colors.coral,
  });
  page.drawText("AllinOneTools - PDF Comparison Report", {
    x: margin + 16,
    y: y - 26,
    size: 16,
    font: fontBold,
    color: colors.cream,
  });
  page.drawText(toWinAnsiSafe(`Generated: ${new Date(data.generatedAt).toUTCString()}`), {
    x: margin + 16,
    y: y - 44,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.88, 0.8, 0.84),
  });
  y -= 74;

  // Document Metadata
  const metaLines = [
    `Original PDF : ${data.original.name} (${data.original.pageCount} pages, ${formatBytes(data.original.size)})`,
    `Modified PDF : ${data.modified.name} (${data.modified.pageCount} pages, ${formatBytes(data.modified.size)})`,
  ];
  for (const line of metaLines) {
    for (const wrapped of wrapText(line, fontRegular, 10, contentWidth)) {
      page.drawText(wrapped, { x: margin, y, size: 10, font: fontRegular, color: colors.plum });
      y -= 14;
    }
  }
  y -= 8;

  // Summary Box
  ensureSpace(76);
  page.drawRectangle({
    x: margin,
    y: y - 64,
    width: contentWidth,
    height: 64,
    color: colors.neutralBg,
    borderColor: colors.border,
    borderWidth: 1,
  });
  page.drawText("Summary of Changes", {
    x: margin + 12,
    y: y - 18,
    size: 11,
    font: fontBold,
    color: colors.plum,
  });
  const simText =
    data.summary.similarityPercent === null ? "N/A (Scanned)" : `${data.summary.similarityPercent}%`;
  page.drawText(
    `Pages Compared: ${data.summary.totalPages}   |   Pages Changed: ${data.summary.pagesWithChanges}   |   Total Changes: ${data.summary.totalChanges}   |   Similarity: ${simText}`,
    {
      x: margin + 12,
      y: y - 36,
      size: 9.5,
      font: fontRegular,
      color: colors.plum,
    }
  );
  page.drawText(`Added (Green): ${data.summary.addedLines}`, {
    x: margin + 12,
    y: y - 52,
    size: 9.5,
    font: fontBold,
    color: colors.addedBorder,
  });
  page.drawText(`Removed (Red): ${data.summary.removedLines}`, {
    x: margin + 160,
    y: y - 52,
    size: 9.5,
    font: fontBold,
    color: colors.removedBorder,
  });
  page.drawText(`Modified (Yellow): ${data.summary.modifiedLines}`, {
    x: margin + 315,
    y: y - 52,
    size: 9.5,
    font: fontBold,
    color: colors.modifiedBorder,
  });
  y -= 82;

  // Warnings
  if (data.warnings?.length) {
    for (const warning of data.warnings) {
      const wrapped = wrapText(`Warning: ${warning}`, fontRegular, 9.5, contentWidth - 20);
      const boxH = wrapped.length * 13 + 14;
      ensureSpace(boxH + 8);
      page.drawRectangle({
        x: margin,
        y: y - boxH,
        width: contentWidth,
        height: boxH,
        color: colors.modifiedBg,
        borderColor: colors.modifiedBorder,
        borderWidth: 1,
      });
      let wy = y - 16;
      for (const wLine of wrapped) {
        page.drawText(wLine, { x: margin + 10, y: wy, size: 9.5, font: fontRegular, color: colors.plum });
        wy -= 13;
      }
      y -= boxH + 10;
    }
  }

  // Page-by-page diff blocks
  for (const p of data.pages) {
    ensureSpace(34);
    page.drawText(
      `Page ${p.pageNumber} - ${p.status.toUpperCase()} (+${p.counts.added} added, -${p.counts.removed} removed, ~${p.counts.modified} modified)`,
      {
        x: margin,
        y: y - 14,
        size: 11.5,
        font: fontBold,
        color: colors.plum,
      }
    );
    y -= 24;

    const changes = p.rows.filter((r) => r.type !== "unchanged");
    if (changes.length === 0) {
      ensureSpace(20);
      page.drawText(
        p.origScanned || p.modScanned
          ? "No selectable text found on this page (scanned/image page)."
          : "No differences detected on this page.",
        {
          x: margin + 8,
          y: y - 10,
          size: 9.5,
          font: fontRegular,
          color: colors.muted,
        }
      );
      y -= 24;
      continue;
    }

    for (const row of changes) {
      let bg = colors.addedBg;
      let accent = colors.addedBorder;
      let contentLines = [];

      if (row.type === "added") {
        bg = colors.addedBg;
        accent = colors.addedBorder;
        contentLines = wrapText(`[+ ADDED | Mod L${row.modLineNum}] ${row.newText}`, fontRegular, 9, contentWidth - 18);
      } else if (row.type === "removed") {
        bg = colors.removedBg;
        accent = colors.removedBorder;
        contentLines = wrapText(`[- REMOVED | Orig L${row.origLineNum}] ${row.oldText}`, fontRegular, 9, contentWidth - 18);
      } else {
        bg = colors.modifiedBg;
        accent = colors.modifiedBorder;
        contentLines = [
          ...wrapText(`[~ MODIFIED | Orig L${row.origLineNum} -> Mod L${row.modLineNum}]`, fontBold, 9, contentWidth - 18),
          ...wrapText(`Original: ${row.oldText}`, fontRegular, 9, contentWidth - 18),
          ...wrapText(`Modified: ${row.newText}`, fontRegular, 9, contentWidth - 18),
        ];
      }

      const blockH = contentLines.length * 12.5 + 10;
      ensureSpace(blockH + 4);

      page.drawRectangle({
        x: margin,
        y: y - blockH,
        width: contentWidth,
        height: blockH,
        color: bg,
      });
      page.drawRectangle({
        x: margin,
        y: y - blockH,
        width: 4,
        height: blockH,
        color: accent,
      });

      let ty = y - 13;
      for (const textLine of contentLines) {
        page.drawText(textLine, {
          x: margin + 10,
          y: ty,
          size: 9,
          font: fontRegular,
          color: colors.plum,
        });
        ty -= 12.5;
      }
      y -= blockH + 5;
    }

    y -= 8;
  }

  return pdfDoc.save();
}
