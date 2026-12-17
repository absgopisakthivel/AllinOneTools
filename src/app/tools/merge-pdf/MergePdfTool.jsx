"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { PDFDocument } from "pdf-lib";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Combine,
  Download,
  FilePlus2,
  GripVertical,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import s from "./MergePdfTool.module.css";

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function normalizePdfFilename(rawName) {
  const cleaned = rawName.trim().replace(/[<>:"/\\|?*]+/g, "-");
  const base = cleaned || "merged";
  return base.toLowerCase().endsWith(".pdf") ? base : `${base}.pdf`;
}

async function readPdfFile(file) {
  const isPdfType =
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!isPdfType) {
    throw new Error(`"${file.name}" is not a PDF file.`);
  }

  try {
    const buffer = await file.arrayBuffer();
    const doc = await PDFDocument.load(buffer);
    const pageCount = doc.getPageCount();
    if (pageCount === 0) {
      throw new Error(`"${file.name}" has no pages.`);
    }
    return {
      id: crypto.randomUUID(),
      file,
      name: file.name,
      size: file.size,
      pageCount,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes("encrypted")) {
      throw new Error(
        `"${file.name}" is password-protected. Unlock it before merging.`,
        { cause: err },
      );
    }
    if (err instanceof Error && err.message.startsWith(`"${file.name}"`)) {
      throw err;
    }
    throw new Error(`Could not read "${file.name}" as a valid PDF.`, {
      cause: err,
    });
  }
}

export default function MergePdfTool() {
  const fileInputId = useId();
  const outputNameId = useId();
  const outputHintId = useId();
  const inputRef = useRef(null);

  const [items, setItems] = useState([]);
  const [outputName, setOutputName] = useState("merged.pdf");
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [isReading, setIsReading] = useState(false);
  const [isMerging, setIsMerging] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [liveMsg, setLiveMsg] = useState("");
  const [mergedResult, setMergedResult] = useState(null);

  useEffect(() => {
    return () => {
      if (mergedResult?.url) {
        URL.revokeObjectURL(mergedResult.url);
      }
    };
  }, [mergedResult]);

  function clearMergedResult() {
    setMergedResult(null);
  }

  async function addFiles(fileList) {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    setErrorMsg("");
    setIsReading(true);
    clearMergedResult();

    const loaded = [];
    const errors = [];

    for (const file of incoming) {
      try {
        loaded.push(await readPdfFile(file));
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Failed to load ${file.name}.`);
      }
    }

    if (loaded.length) {
      setItems((prev) => [...prev, ...loaded]);
      setLiveMsg(
        `Added ${loaded.length} ${loaded.length === 1 ? "PDF file" : "PDF files"}.`,
      );
    }

    if (errors.length) {
      setErrorMsg(errors.join(" "));
    }

    setIsReading(false);
  }

  function moveItem(fromIndex, toIndex) {
    if (toIndex < 0 || toIndex >= items.length || fromIndex === toIndex) return;
    const moved = items[fromIndex];
    setItems((prev) => {
      const target = prev[fromIndex];
      if (!target) return prev;
      return prev.toSpliced(fromIndex, 1).toSpliced(toIndex, 0, target);
    });
    clearMergedResult();
    setLiveMsg(`Moved ${moved.name} to position ${toIndex + 1}.`);
  }

  function removeItem(index) {
    const target = items[index];
    if (!target) return;
    setItems((prev) => prev.toSpliced(index, 1));
    clearMergedResult();
    setLiveMsg(`Removed ${target.name}.`);
  }

  function clearAll() {
    setItems([]);
    setErrorMsg("");
    clearMergedResult();
    setLiveMsg("Cleared all PDF files.");
  }

  async function handleMerge() {
    if (items.length < 2 || isMerging) return;

    setErrorMsg("");
    setIsMerging(true);
    clearMergedResult();

    try {
      const mergedPdf = await PDFDocument.create();

      for (const item of items) {
        const bytes = await item.file.arrayBuffer();
        const srcPdf = await PDFDocument.load(bytes);
        const copiedPages = await mergedPdf.copyPages(
          srcPdf,
          srcPdf.getPageIndices(),
        );
        for (const page of copiedPages) {
          mergedPdf.addPage(page);
        }
      }

      const mergedBytes = await mergedPdf.save();
      const filename = normalizePdfFilename(outputName);
      const blob = new Blob([mergedBytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);

      setMergedResult({
        url,
        filename,
        size: mergedBytes.byteLength,
        pageCount: mergedPdf.getPageCount(),
        fileCount: items.length,
      });
      setLiveMsg(
        `Merged ${items.length} files into ${filename} (${mergedPdf.getPageCount()} pages).`,
      );

      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Merge failed: ${err.message}`
          : "Merge failed. Please check that all files are valid PDFs.",
      );
    } finally {
      setIsMerging(false);
    }
  }

  const totalPages = items.reduce((sum, item) => sum + item.pageCount, 0);
  const totalBytes = items.reduce((sum, item) => sum + item.size, 0);

  return (
    <div className={`wrap ${s.page}`}>
      <header className={s.header}>
        <Link className={s.backLink} href="/tools">
          <ArrowLeft size={16} aria-hidden="true" />
          All tools
        </Link>
        <h1>Merge PDF</h1>
        <p className="lead">
          Combine multiple PDF documents into a single file in the exact order
          you want—processed locally in your browser.
        </p>
      </header>

      <div className={s.workspace}>
        <div
          className={`${s.dropzone} ${isDraggingFiles ? s.dropzoneActive : ""}`}
          onDragOver={(e) => {
            if (dragIndex !== null) return;
            e.preventDefault();
            setIsDraggingFiles(true);
          }}
          onDragLeave={() => setIsDraggingFiles(false)}
          onDrop={(e) => {
            if (dragIndex !== null) return;
            e.preventDefault();
            setIsDraggingFiles(false);
            if (e.dataTransfer?.files?.length) {
              addFiles(e.dataTransfer.files);
            }
          }}
        >
          <span className={s.dropIcon} aria-hidden="true">
            <Upload size={28} />
          </span>
          <p className={s.dropTitle}>Drop PDF files here</p>
          <p className={s.dropHint}>
            Select two or more PDFs, reorder them as needed, and merge them into
            one document.
          </p>
          <label htmlFor={fileInputId} className={s.srOnly}>
            Select PDF files to merge
          </label>
          <input
            ref={inputRef}
            id={fileInputId}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className={s.srOnly}
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className="btn"
            onClick={() => inputRef.current?.click()}
            disabled={isReading}
          >
            {isReading ? "Reading PDFs…" : "Select PDF files"}
          </button>
          <p className={s.privacyNote}>
            Your files stay on your device—nothing is uploaded to a server.
          </p>
        </div>

        {errorMsg && (
          <div className={s.alert} role="alert">
            <div className={s.alertBody}>
              <AlertCircle size={20} aria-hidden="true" />
              <p>{errorMsg}</p>
            </div>
            <button
              type="button"
              className={s.iconBtn}
              aria-label="Dismiss error"
              onClick={() => setErrorMsg("")}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        <p className={s.srOnly} aria-live="polite" aria-atomic="true">
          {liveMsg}
        </p>

        {items.length > 0 && (
          <section className={s.panel} aria-labelledby="pdf-queue-heading">
            <div className={s.panelTop}>
              <div>
                <h2 id="pdf-queue-heading">Files to merge ({items.length})</h2>
                <p className={s.summary}>
                  {totalPages} {totalPages === 1 ? "page" : "pages"} total ·{" "}
                  {formatBytes(totalBytes)}
                </p>
              </div>
              <div className={s.panelActions}>
                <button
                  type="button"
                  className={s.secondaryBtn}
                  onClick={() => inputRef.current?.click()}
                  disabled={isReading || isMerging}
                >
                  <FilePlus2 size={16} aria-hidden="true" />
                  Add more PDFs
                </button>
                <button
                  type="button"
                  className={s.secondaryBtn}
                  onClick={clearAll}
                  disabled={isMerging}
                >
                  <Trash2 size={16} aria-hidden="true" />
                  Clear all
                </button>
              </div>
            </div>

            <ol className={s.fileList}>
              {items.map((item, index) => (
                <li
                  key={item.id}
                  draggable
                  onDragStart={() => setDragIndex(index)}
                  onDragOver={(e) => {
                    if (dragIndex === null) return;
                    e.preventDefault();
                    setDragOverIndex(index);
                  }}
                  onDragLeave={() => {
                    if (dragOverIndex === index) setDragOverIndex(null);
                  }}
                  onDrop={(e) => {
                    if (dragIndex === null) return;
                    e.preventDefault();
                    moveItem(dragIndex, index);
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  className={`${s.fileItem} ${
                    dragIndex === index ? s.fileItemDragging : ""
                  } ${dragOverIndex === index ? s.fileItemDragOver : ""}`}
                >
                  <span className={s.dragGrip} aria-hidden="true">
                    <GripVertical size={18} />
                  </span>
                  <span className={s.orderBadge} aria-hidden="true">
                    {index + 1}
                  </span>
                  <div className={s.fileMeta}>
                    <p className={s.fileName}>{item.name}</p>
                    <p className={s.fileDetails}>
                      {item.pageCount} {item.pageCount === 1 ? "page" : "pages"}{" "}
                      · {formatBytes(item.size)}
                    </p>
                  </div>
                  <div className={s.itemControls}>
                    <button
                      type="button"
                      className={s.iconBtn}
                      onClick={() => moveItem(index, index - 1)}
                      disabled={index === 0 || isMerging}
                      aria-label={`Move ${item.name} up`}
                    >
                      <ArrowUp size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={s.iconBtn}
                      onClick={() => moveItem(index, index + 1)}
                      disabled={index === items.length - 1 || isMerging}
                      aria-label={`Move ${item.name} down`}
                    >
                      <ArrowDown size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={`${s.iconBtn} ${s.dangerBtn}`}
                      onClick={() => removeItem(index)}
                      disabled={isMerging}
                      aria-label={`Remove ${item.name}`}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ol>

            <div className={s.mergeBar}>
              <div className={s.fieldGroup}>
                <label htmlFor={outputNameId}>Output file name</label>
                <span id={outputHintId} className={s.fieldHint}>
                  Saved automatically with a .pdf extension.
                </span>
                <input
                  id={outputNameId}
                  type="text"
                  className={s.textInput}
                  value={outputName}
                  onChange={(e) => setOutputName(e.target.value)}
                  aria-describedby={outputHintId}
                  placeholder="merged.pdf"
                />
              </div>

              <div className={s.mergeAction}>
                <button
                  type="button"
                  className={`btn ${s.mergeBtn}`}
                  disabled={items.length < 2 || isMerging || isReading}
                  onClick={handleMerge}
                >
                  <Combine size={18} aria-hidden="true" />
                  {isMerging
                    ? "Merging PDFs…"
                    : `Merge ${items.length} PDF${items.length === 1 ? "" : "s"}`}
                </button>
                {items.length < 2 && (
                  <p className={s.fieldHint}>
                    Add at least 2 PDF files to merge.
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {mergedResult && (
          <section className={s.resultCard} aria-label="Merged PDF ready">
            <div className={s.resultInfo}>
              <span className={s.resultIcon} aria-hidden="true">
                <CheckCircle2 size={24} />
              </span>
              <div>
                <p className={s.resultTitle}>{mergedResult.filename} is ready</p>
                <p className={s.resultMeta}>
                  Combined {mergedResult.fileCount} files ·{" "}
                  {mergedResult.pageCount}{" "}
                  {mergedResult.pageCount === 1 ? "page" : "pages"} ·{" "}
                  {formatBytes(mergedResult.size)}
                </p>
              </div>
            </div>
            <a
              className={`btn ${s.mergeBtn}`}
              href={mergedResult.url}
              download={mergedResult.filename}
            >
              <Download size={16} aria-hidden="true" /> Download PDF
            </a>
          </section>
        )}
      </div>
    </div>
  );
}
