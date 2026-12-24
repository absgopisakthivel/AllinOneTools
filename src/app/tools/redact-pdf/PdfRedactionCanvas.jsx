"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";
import s from "./RedactPdfTool.module.css";

function boxesIntersect(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export default function PdfRedactionCanvas({
  file,
  pageNumber,
  scale,
  pageInfo,
  toolMode,
  previewMode,
  redactions,
  onAddRedaction,
  onAddManyRedactions,
  onRemoveRedaction,
}) {
  const canvasRef = useRef(null);
  const stageRef = useRef(null);

  const [status, setStatus] = useState("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [draftRect, setDraftRect] = useState(null);

  const dragOriginRef = useRef(null);

  useEffect(() => {
    if (!file || !pageNumber) return;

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

        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        const cssW = Math.floor(viewport.width);
        const cssH = Math.floor(viewport.height);

        const ctx = canvas.getContext("2d");
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${cssH}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;

        if (!cancelled) {
          setStageSize({ width: cssW, height: cssH });
          setStatus("ready");
        }
      } catch (err) {
        if (cancelled || err?.name === "RenderingCancelledException") return;
        setErrorMsg(err instanceof Error ? err.message : "Could not render PDF page.");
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

  function getNormalizedPoint(clientX, clientY) {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return { x, y };
  }

  function handlePointerDown(e) {
    if (previewMode || status !== "ready") return;
    if (e.target.closest("button[data-redact-remove]")) return;
    if (toolMode === "select" && e.target.closest("button[data-text-item]")) return;

    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    dragOriginRef.current = pt;
    setDraftRect({ x: pt.x, y: pt.y, width: 0, height: 0 });
  }

  function handlePointerMove(e) {
    const origin = dragOriginRef.current;
    if (!origin) return;
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    setDraftRect({
      x: Math.min(origin.x, pt.x),
      y: Math.min(origin.y, pt.y),
      width: Math.abs(pt.x - origin.x),
      height: Math.abs(pt.y - origin.y),
    });
  }

  function handlePointerUp() {
    const origin = dragOriginRef.current;
    dragOriginRef.current = null;
    if (!origin || !draftRect) {
      setDraftRect(null);
      return;
    }

    const pxW = draftRect.width * stageSize.width;
    const pxH = draftRect.height * stageSize.height;

    if (pxW >= 8 && pxH >= 8) {
      if (toolMode === "draw") {
        onAddRedaction({
          pageNumber,
          x: draftRect.x,
          y: draftRect.y,
          width: draftRect.width,
          height: draftRect.height,
          label: "Manual box",
          source: "Drawn",
        });
      } else if (toolMode === "select" && pageInfo?.textItems?.length) {
        const hitItems = pageInfo.textItems.filter((item) =>
          boxesIntersect(draftRect, item)
        );
        if (hitItems.length > 0) {
          onAddManyRedactions(
            hitItems.map((item) => ({
              pageNumber,
              x: item.x,
              y: item.y,
              width: item.width,
              height: item.height,
              label: `Text: ${item.str}`,
              source: "Text",
            }))
          );
        }
      }
    }

    setDraftRect(null);
  }

  const pageRedactions = redactions.filter((r) => r.pageNumber === pageNumber);

  if (status === "error") {
    return (
      <div className={s.canvasEmpty}>
        <AlertTriangle size={28} aria-hidden="true" />
        <p>{errorMsg || "Unable to display this PDF page."}</p>
      </div>
    );
  }

  return (
    <div className={s.canvasViewport}>
      <div
        ref={stageRef}
        className={`${s.canvasStage} ${
          previewMode
            ? s.stagePreview
            : toolMode === "draw"
            ? s.stageDraw
            : s.stageSelect
        }`}
        style={
          stageSize.width
            ? { width: stageSize.width, height: stageSize.height }
            : undefined
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragOriginRef.current = null;
          setDraftRect(null);
        }}
      >
        <canvas
          ref={canvasRef}
          className={s.pdfCanvas}
          aria-label={`PDF page ${pageNumber}`}
        />

        {status === "loading" && (
          <div className={s.canvasLoading}>
            <Loader2 size={22} className={s.spin} aria-hidden="true" />
            <span>Rendering page {pageNumber}...</span>
          </div>
        )}

        {status === "ready" &&
          !previewMode &&
          toolMode === "select" &&
          (pageInfo?.textItems || []).map((item, idx) => (
            <button
              key={`${pageNumber}-txt-${idx}`}
              type="button"
              data-text-item="true"
              className={s.textHitbox}
              style={{
                left: `${item.x * 100}%`,
                top: `${item.y * 100}%`,
                width: `${item.width * 100}%`,
                height: `${item.height * 100}%`,
              }}
              aria-label={`Redact text "${item.str}"`}
              onClick={() =>
                onAddRedaction({
                  pageNumber,
                  x: item.x,
                  y: item.y,
                  width: item.width,
                  height: item.height,
                  label: `Text: ${item.str}`,
                  source: "Text",
                })
              }
            />
          ))}

        {status === "ready" &&
          pageRedactions.map((box) => (
            <div
              key={box.id}
              className={`${s.redactBox} ${
                previewMode ? s.redactBoxPreview : s.redactBoxEdit
              }`}
              style={{
                left: `${box.x * 100}%`,
                top: `${box.y * 100}%`,
                width: `${box.width * 100}%`,
                height: `${box.height * 100}%`,
              }}
              title={box.label}
            >
              {!previewMode && (
                <button
                  type="button"
                  data-redact-remove="true"
                  className={s.boxDeleteBtn}
                  onClick={() => onRemoveRedaction(box.id)}
                  aria-label={`Remove redaction ${box.label}`}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              )}
            </div>
          ))}

        {draftRect && (
          <div
            className={`${s.draftBox} ${
              toolMode === "select" ? s.draftMarquee : ""
            }`}
            style={{
              left: `${draftRect.x * 100}%`,
              top: `${draftRect.y * 100}%`,
              width: `${draftRect.width * 100}%`,
              height: `${draftRect.height * 100}%`,
            }}
          />
        )}
      </div>
    </div>
  );
}
