"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, FileX2, Loader2, ZoomIn, ZoomOut } from "lucide-react";
import s from "./ComparePdfTool.module.css";

function SinglePdfPageCanvas({ file, pageNumber, scale, label }) {
  const canvasRef = useRef(null);
  const [status, setStatus] = useState("idle");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!file || !pageNumber) {
      setStatus("missing");
      return;
    }

    let cancelled = false;
    let renderTask = null;
    let pdfDoc = null;

    async function renderPage() {
      setStatus("loading");
      setErrorMsg("");

      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const bytes = new Uint8Array(await file.arrayBuffer());
        if (cancelled) return;

        pdfDoc = await pdfjs.getDocument({
          data: bytes,
          isEvalSupported: false,
          verbosity: 0,
        }).promise;
        if (cancelled) return;

        if (pageNumber > pdfDoc.numPages) {
          setStatus("missing");
          return;
        }

        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        const ctx = canvas.getContext("2d");
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;

        if (!cancelled) {
          setStatus("ready");
        }
      } catch (err) {
        if (cancelled || err?.name === "RenderingCancelledException") return;
        setErrorMsg(err instanceof Error ? err.message : "Could not render page.");
        setStatus("error");
      }
    }

    renderPage();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {}
      try {
        pdfDoc?.destroy();
      } catch {}
    };
  }, [file, pageNumber, scale]);

  if (status === "missing") {
    return (
      <div className={s.canvasEmpty}>
        <FileX2 size={28} aria-hidden="true" />
        <p>Page {pageNumber} does not exist in {label}.</p>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className={s.canvasEmpty}>
        <AlertTriangle size={28} aria-hidden="true" />
        <p>{errorMsg || `Unable to preview page ${pageNumber}.`}</p>
      </div>
    );
  }

  return (
    <div className={s.canvasWrap}>
      {status === "loading" && (
        <div className={s.canvasLoading}>
          <Loader2 size={22} className={s.spin} aria-hidden="true" />
          <span>Rendering page {pageNumber}...</span>
        </div>
      )}
      <canvas
        ref={canvasRef}
        className={s.pdfCanvas}
        aria-label={`${label} page ${pageNumber} visual preview`}
      />
    </div>
  );
}

export default function PdfCanvasPreview({
  originalFile,
  modifiedFile,
  pageInfo,
  pageNumber,
}) {
  const [scale, setScale] = useState(1.1);

  return (
    <div className={s.visualSection}>
      <div className={s.visualToolbar}>
        <span className={s.summaryMeta}>
          Visual Side-by-Side Preview — Page {pageNumber}
        </span>
        <div className={s.zoomControls}>
          <button
            type="button"
            className={s.iconBtn}
            onClick={() => setScale((v) => Math.max(0.6, +(v - 0.15).toFixed(2)))}
            disabled={scale <= 0.6}
            aria-label="Zoom out PDF preview"
          >
            <ZoomOut size={16} aria-hidden="true" />
          </button>
          <span className={s.zoomValue}>{Math.round(scale * 100)}%</span>
          <button
            type="button"
            className={s.iconBtn}
            onClick={() => setScale((v) => Math.min(2.0, +(v + 0.15).toFixed(2)))}
            disabled={scale >= 2.0}
            aria-label="Zoom in PDF preview"
          >
            <ZoomIn size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className={s.sideBySideGrid}>
        <div className={s.sidePane}>
          <div className={s.sidePaneHeader}>
            <strong>Original PDF — Page {pageNumber}</strong>
            <div className={s.paneBadges}>
              {pageInfo?.origScanned && (
                <span className={`${s.badge} ${s.badgeModified}`}>Scanned / No text</span>
              )}
              {pageInfo?.counts?.removed > 0 && (
                <span className={`${s.badge} ${s.badgeRemoved}`}>
                  -{pageInfo.counts.removed} removed
                </span>
              )}
              {pageInfo?.counts?.modified > 0 && (
                <span className={`${s.badge} ${s.badgeModified}`}>
                  ~{pageInfo.counts.modified} modified
                </span>
              )}
            </div>
          </div>
          <SinglePdfPageCanvas
            file={originalFile}
            pageNumber={pageNumber}
            scale={scale}
            label="Original PDF"
          />
        </div>

        <div className={s.sidePane}>
          <div className={s.sidePaneHeader}>
            <strong>Modified PDF — Page {pageNumber}</strong>
            <div className={s.paneBadges}>
              {pageInfo?.modScanned && (
                <span className={`${s.badge} ${s.badgeModified}`}>Scanned / No text</span>
              )}
              {pageInfo?.counts?.added > 0 && (
                <span className={`${s.badge} ${s.badgeAdded}`}>
                  +{pageInfo.counts.added} added
                </span>
              )}
              {pageInfo?.counts?.modified > 0 && (
                <span className={`${s.badge} ${s.badgeModified}`}>
                  ~{pageInfo.counts.modified} modified
                </span>
              )}
            </div>
          </div>
          <SinglePdfPageCanvas
            file={modifiedFile}
            pageNumber={pageNumber}
            scale={scale}
            label="Modified PDF"
          />
        </div>
      </div>
    </div>
  );
}
