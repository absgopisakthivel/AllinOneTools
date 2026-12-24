/**
 * Renders every PDF page that contains redactions to a high-DPI offscreen canvas,
 * burns solid black (#000000) pixels directly over every redaction box, and returns
 * a Map<pageNumber, Blob> of flattened PNGs so zero underlying text survives.
 */
export async function rasterizeRedactedPages(file, redactions, renderScale = 2.5) {
  const pageNumbers = Array.from(
    new Set(redactions.map((r) => Number(r.pageNumber)).filter((n) => n >= 1))
  ).sort((a, b) => a - b);

  const result = new Map();
  if (pageNumbers.length === 0) return result;

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdfDoc = await pdfjs.getDocument({
    data: bytes,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;

  try {
    for (const pageNum of pageNumbers) {
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: renderScale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);

      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;

      // Burn opaque black rectangles directly into the pixel buffer.
      ctx.fillStyle = "#000000";
      const pageBoxes = redactions.filter((r) => Number(r.pageNumber) === pageNum);
      for (const box of pageBoxes) {
        const pad = 1.5;
        const rx = Math.max(0, box.x * canvas.width - pad);
        const ry = Math.max(0, box.y * canvas.height - pad);
        const rw = Math.min(canvas.width - rx, box.width * canvas.width + pad * 2);
        const rh = Math.min(canvas.height - ry, box.height * canvas.height + pad * 2);
        ctx.fillRect(rx, ry, rw, rh);
      }

      const pngBlob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error(`Failed to encode redacted page ${pageNum}.`));
          },
          "image/png",
          1.0
        );
      });

      result.set(pageNum, pngBlob);
      page.cleanup?.();
    }
  } finally {
    await pdfDoc.destroy?.();
  }

  return result;
}
