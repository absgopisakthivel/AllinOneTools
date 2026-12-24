"use client";

import { useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  Eye,
  FileDiff,
  FileText,
  ListChecks,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import PdfCanvasPreview from "./PdfCanvasPreview";
import s from "./ComparePdfTool.module.css";

const MAX_FILE_BYTES = 25 * 1024 * 1024;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderModifiedText(row, side) {
  if (!row.wordDiff) {
    return side === "original" ? row.oldText : row.newText;
  }

  return row.wordDiff.map((part, idx) => {
    if (side === "original") {
      if (part.type === "added") return null;
      if (part.type === "removed") {
        return (
          <mark key={idx} className={s.wordHighlightOld}>
            {part.value}
          </mark>
        );
      }
      return <span key={idx}>{part.value}</span>;
    }

    if (part.type === "removed") return null;
    if (part.type === "added") {
      return (
        <mark key={idx} className={s.wordHighlightNew}>
          {part.value}
        </mark>
      );
    }
    return <span key={idx}>{part.value}</span>;
  });
}

function UploadSlot({
  label,
  hint,
  file,
  onSelectFile,
  onClearFile,
  disabled,
  inputId,
}) {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  return (
    <div
      className={`${s.dropzone} ${isDragging ? s.dropzoneActive : ""} ${
        file ? s.dropzoneLoaded : ""
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const dropped = e.dataTransfer?.files?.[0];
        if (dropped) onSelectFile(dropped);
      }}
    >
      <span className={s.dropBadge}>{label}</span>
      <span className={s.dropIcon} aria-hidden="true">
        {file ? <FileText size={24} /> : <Upload size={24} />}
      </span>

      <label htmlFor={inputId} className={s.srOnly}>
        Upload {label}
      </label>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept="application/pdf,.pdf"
        className={s.srOnly}
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) onSelectFile(picked);
          e.target.value = "";
        }}
      />

      {file ? (
        <div className={s.fileChosen}>
          <p className={s.dropTitle}>{file.name}</p>
          <p className={s.fileChosenMeta}>{formatBytes(file.size)}</p>
          <div className={s.fileActions}>
            <button
              type="button"
              className={s.secondaryBtn}
              onClick={() => inputRef.current?.click()}
              disabled={disabled}
            >
              Replace file
            </button>
            <button
              type="button"
              className={s.secondaryBtn}
              onClick={onClearFile}
              disabled={disabled}
              aria-label={`Remove ${label}`}
            >
              <Trash2 size={15} aria-hidden="true" />
              Remove
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className={s.dropTitle}>Drop {label} here</p>
          <p className={s.dropHint}>{hint}</p>
          <button
            type="button"
            className={s.secondaryBtn}
            onClick={() => inputRef.current?.click()}
            disabled={disabled}
          >
            Choose PDF file
          </button>
        </>
      )}
    </div>
  );
}

export default function ComparePdfTool() {
  const originalInputId = useId();
  const modifiedInputId = useId();
  const onlyChangesId = useId();

  const [originalFile, setOriginalFile] = useState(null);
  const [modifiedFile, setModifiedFile] = useState(null);
  const [isComparing, setIsComparing] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [liveMsg, setLiveMsg] = useState("");
  const [result, setResult] = useState(null);

  const [viewMode, setViewMode] = useState("diff");
  const [filterType, setFilterType] = useState("all");
  const [onlyChangedLines, setOnlyChangedLines] = useState(false);
  const [selectedPage, setSelectedPage] = useState(1);
  const [showAllPages, setShowAllPages] = useState(true);

  function validateQuickSelection(file, label) {
    const looksLikePdf =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!looksLikePdf) {
      setErrorMsg(`${label} ("${file.name}") must be a PDF file (.pdf).`);
      return false;
    }
    if (file.size === 0) {
      setErrorMsg(`${label} ("${file.name}") is empty.`);
      return false;
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg(
        `${label} ("${file.name}") exceeds the ${formatBytes(MAX_FILE_BYTES)} size limit.`
      );
      return false;
    }
    return true;
  }

  function handleSelectOriginal(file) {
    setErrorMsg("");
    if (!validateQuickSelection(file, "Original PDF")) return;
    setOriginalFile(file);
    setResult(null);
    setLiveMsg(`Selected ${file.name} as Original PDF.`);
  }

  function handleSelectModified(file) {
    setErrorMsg("");
    if (!validateQuickSelection(file, "Modified PDF")) return;
    setModifiedFile(file);
    setResult(null);
    setLiveMsg(`Selected ${file.name} as Modified PDF.`);
  }

  function handleSwap() {
    if (!originalFile && !modifiedFile) return;
    setOriginalFile(modifiedFile);
    setModifiedFile(originalFile);
    setResult(null);
    setErrorMsg("");
    setLiveMsg("Swapped Original and Modified PDF files.");
  }

  function handleReset() {
    setOriginalFile(null);
    setModifiedFile(null);
    setResult(null);
    setErrorMsg("");
    setFilterType("all");
    setOnlyChangedLines(false);
    setSelectedPage(1);
    setShowAllPages(true);
    setViewMode("diff");
    setLiveMsg("Cleared uploaded PDFs and comparison results.");
  }

  async function handleCompare() {
    if (!originalFile || !modifiedFile || isComparing) return;

    setErrorMsg("");
    setIsComparing(true);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append("original", originalFile);
      formData.append("modified", modifiedFile);

      const res = await fetch("/api/compare-pdf", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || "Could not compare the selected PDF files.");
        return;
      }

      setResult(data);
      setSelectedPage(1);
      setShowAllPages(data.pages.length <= 5);
      setFilterType("all");
      setLiveMsg(
        `Comparison complete: ${data.summary.totalChanges} changes found across ${data.summary.totalPages} pages.`
      );
    } catch {
      setErrorMsg("Network or server error while comparing PDFs. Please try again.");
    } finally {
      setIsComparing(false);
    }
  }

  async function handleDownloadReport(format) {
    if (!result || downloadingFormat) return;

    setErrorMsg("");
    setDownloadingFormat(format);

    try {
      const res = await fetch("/api/compare-pdf/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, reportData: result }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setErrorMsg(errData?.error || `Failed to generate ${format.toUpperCase()} report.`);
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        format === "txt"
          ? "pdf-comparison-report.txt"
          : "pdf-comparison-report.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setLiveMsg(`Downloaded ${format.toUpperCase()} comparison report.`);
    } catch {
      setErrorMsg(`Failed to download ${format.toUpperCase()} report.`);
    } finally {
      setDownloadingFormat(null);
    }
  }

  const visiblePages = useMemo(() => {
    if (!result?.pages) return [];
    if (viewMode === "diff" && showAllPages) return result.pages;
    return result.pages.filter((p) => p.pageNumber === selectedPage);
  }, [result, viewMode, showAllPages, selectedPage]);

  const currentPageInfo = useMemo(() => {
    if (!result?.pages) return null;
    return result.pages.find((p) => p.pageNumber === selectedPage) || result.pages[0];
  }, [result, selectedPage]);

  const filterRows = (rows) => {
    return rows.filter((row) => {
      if (onlyChangedLines && row.type === "unchanged") return false;
      if (filterType !== "all" && row.type !== filterType) return false;
      return true;
    });
  };

  return (
    <div className={`wrap ${s.page}`}>
      <header className={s.header}>
        <Link className={s.backLink} href="/tools">
          <ArrowLeft size={16} aria-hidden="true" />
          All tools
        </Link>
        <span className={s.kicker}>PDF Comparison Engine</span>
        <h1>Compare PDF</h1>
        <p className="lead">
          Upload an Original PDF and a Modified PDF to inspect added, removed,
          and modified text side by side, review page-wise changes, and export a
          PDF or TXT report.
        </p>
      </header>

      <div className={s.workspace}>
        <section className={s.uploadSection} aria-label="Upload PDFs to compare">
          <div className={s.uploadGrid}>
            <UploadSlot
              label="Original PDF"
              hint="Drop the baseline PDF document here (up to 25 MB)."
              file={originalFile}
              onSelectFile={handleSelectOriginal}
              onClearFile={() => {
                setOriginalFile(null);
                setResult(null);
                setErrorMsg("");
              }}
              disabled={isComparing}
              inputId={originalInputId}
            />
            <UploadSlot
              label="Modified PDF"
              hint="Drop the updated PDF document here (up to 25 MB)."
              file={modifiedFile}
              onSelectFile={handleSelectModified}
              onClearFile={() => {
                setModifiedFile(null);
                setResult(null);
                setErrorMsg("");
              }}
              disabled={isComparing}
              inputId={modifiedInputId}
            />
          </div>

          <div className={s.uploadToolbar}>
            <div className={s.uploadToolbarLeft}>
              <button
                type="button"
                className={s.secondaryBtn}
                onClick={handleSwap}
                disabled={(!originalFile && !modifiedFile) || isComparing}
              >
                <ArrowLeftRight size={16} aria-hidden="true" />
                Swap PDFs
              </button>
              <button
                type="button"
                className={s.secondaryBtn}
                onClick={handleReset}
                disabled={(!originalFile && !modifiedFile && !result) || isComparing}
              >
                <RotateCcw size={16} aria-hidden="true" />
                Reset
              </button>
            </div>

            <button
              type="button"
              className={`btn ${s.primaryAction}`}
              disabled={!originalFile || !modifiedFile || isComparing}
              onClick={handleCompare}
            >
              {isComparing ? (
                <>
                  <Loader2 size={18} className={s.spin} aria-hidden="true" />
                  Comparing PDFs…
                </>
              ) : (
                <>
                  <FileDiff size={18} aria-hidden="true" />
                  Compare PDFs
                </>
              )}
            </button>
          </div>
        </section>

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

        {result && (
          <section className={s.resultsPanel} aria-labelledby="compare-results-heading">
            <div className={s.summaryHeader}>
              <div>
                <h2 id="compare-results-heading">Comparison Results</h2>
                <p className={s.summaryMeta}>
                  <strong>{result.original.name}</strong> ({result.original.pageCount}{" "}
                  {result.original.pageCount === 1 ? "page" : "pages"}) vs{" "}
                  <strong>{result.modified.name}</strong> ({result.modified.pageCount}{" "}
                  {result.modified.pageCount === 1 ? "page" : "pages"})
                </p>
              </div>
              <div className={s.downloadGroup}>
                <button
                  type="button"
                  className={s.secondaryBtn}
                  onClick={() => handleDownloadReport("txt")}
                  disabled={Boolean(downloadingFormat)}
                >
                  {downloadingFormat === "txt" ? (
                    <Loader2 size={16} className={s.spin} aria-hidden="true" />
                  ) : (
                    <Download size={16} aria-hidden="true" />
                  )}
                  Download TXT
                </button>
                <button
                  type="button"
                  className={`btn ${s.primaryAction}`}
                  onClick={() => handleDownloadReport("pdf")}
                  disabled={Boolean(downloadingFormat)}
                >
                  {downloadingFormat === "pdf" ? (
                    <Loader2 size={16} className={s.spin} aria-hidden="true" />
                  ) : (
                    <Download size={16} aria-hidden="true" />
                  )}
                  Download PDF Report
                </button>
              </div>
            </div>

            {result.warnings?.length > 0 && (
              <div className={s.warningBanner} role="status">
                <AlertTriangle size={20} aria-hidden="true" />
                <div>
                  <strong>Scanned or image-only PDF notice</strong>
                  {result.warnings.map((w, idx) => (
                    <p key={idx}>{w}</p>
                  ))}
                </div>
              </div>
            )}

            <div className={s.statsGrid}>
              <div className={s.statCard}>
                <span className={s.statLabel}>Total Changes</span>
                <span className={s.statValue}>{result.summary.totalChanges}</span>
              </div>
              <div className={`${s.statCard} ${s.statAdded}`}>
                <span className={s.statLabel}>Added (Green)</span>
                <span className={s.statValue}>{result.summary.addedLines}</span>
              </div>
              <div className={`${s.statCard} ${s.statRemoved}`}>
                <span className={s.statLabel}>Removed (Red)</span>
                <span className={s.statValue}>{result.summary.removedLines}</span>
              </div>
              <div className={`${s.statCard} ${s.statModified}`}>
                <span className={s.statLabel}>Modified (Yellow)</span>
                <span className={s.statValue}>{result.summary.modifiedLines}</span>
              </div>
              <div className={s.statCard}>
                <span className={s.statLabel}>Pages Changed</span>
                <span className={s.statValue}>
                  {result.summary.pagesWithChanges} / {result.summary.totalPages}
                </span>
              </div>
              <div className={s.statCard}>
                <span className={s.statLabel}>Text Similarity</span>
                <span className={s.statValue}>
                  {result.summary.similarityPercent === null
                    ? "N/A"
                    : `${result.summary.similarityPercent}%`}
                </span>
              </div>
            </div>

            <div className={s.legendRow} aria-label="Difference color legend">
              <span className={s.legendItem}>
                <span className={`${s.dot} ${s.dotAdded}`} aria-hidden="true" />
                Green — Added text
              </span>
              <span className={s.legendItem}>
                <span className={`${s.dot} ${s.dotRemoved}`} aria-hidden="true" />
                Red — Removed text
              </span>
              <span className={s.legendItem}>
                <span className={`${s.dot} ${s.dotModified}`} aria-hidden="true" />
                Yellow — Modified text
              </span>
            </div>

            <div className={s.controlsBar}>
              <div className={s.tablist} role="tablist" aria-label="Comparison view mode">
                <button
                  type="button"
                  role="tab"
                  className={s.tabBtn}
                  aria-selected={viewMode === "diff"}
                  onClick={() => setViewMode("diff")}
                >
                  <Columns2 size={16} aria-hidden="true" />
                  Side-by-Side Diff
                </button>
                <button
                  type="button"
                  role="tab"
                  className={s.tabBtn}
                  aria-selected={viewMode === "visual"}
                  onClick={() => setViewMode("visual")}
                >
                  <Eye size={16} aria-hidden="true" />
                  Visual PDF Pages
                </button>
                <button
                  type="button"
                  role="tab"
                  className={s.tabBtn}
                  aria-selected={viewMode === "summary"}
                  onClick={() => setViewMode("summary")}
                >
                  <ListChecks size={16} aria-hidden="true" />
                  Page Summary
                </button>
              </div>

              {viewMode === "diff" && (
                <div className={s.filterGroup}>
                  {[
                    ["all", "All"],
                    ["added", "Added"],
                    ["removed", "Removed"],
                    ["modified", "Modified"],
                  ].map(([key, text]) => (
                    <button
                      key={key}
                      type="button"
                      className={s.chipBtn}
                      aria-pressed={filterType === key}
                      onClick={() => setFilterType(key)}
                    >
                      {text}
                    </button>
                  ))}
                  <label htmlFor={onlyChangesId} className={s.toggleLabel}>
                    <input
                      id={onlyChangesId}
                      type="checkbox"
                      checked={onlyChangedLines}
                      onChange={(e) => setOnlyChangedLines(e.target.checked)}
                    />
                    Only changed lines
                  </label>
                </div>
              )}
            </div>

            {viewMode !== "summary" && (
              <div className={s.pageNav}>
                <div className={s.pagePills} role="group" aria-label="Select page">
                  {viewMode === "diff" && (
                    <button
                      type="button"
                      className={s.pagePill}
                      aria-pressed={showAllPages}
                      onClick={() => setShowAllPages(true)}
                    >
                      All Pages ({result.pages.length})
                    </button>
                  )}
                  {result.pages.map((p) => {
                    const isActive =
                      (viewMode === "visual" || !showAllPages) &&
                      selectedPage === p.pageNumber;
                    return (
                      <button
                        key={p.pageNumber}
                        type="button"
                        className={s.pagePill}
                        aria-pressed={isActive}
                        onClick={() => {
                          setSelectedPage(p.pageNumber);
                          setShowAllPages(false);
                        }}
                      >
                        Page {p.pageNumber}
                        {p.hasChanges && (
                          <span
                            className={s.changedMark}
                            title="This page has changes"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {(viewMode === "visual" || !showAllPages) && (
                  <div className={s.pageStepBtns}>
                    <button
                      type="button"
                      className={s.iconBtn}
                      onClick={() => setSelectedPage((p) => Math.max(1, p - 1))}
                      disabled={selectedPage <= 1}
                      aria-label="Previous page"
                    >
                      <ChevronLeft size={17} aria-hidden="true" />
                    </button>
                    <span className={s.summaryMeta}>
                      {selectedPage} / {result.summary.totalPages}
                    </span>
                    <button
                      type="button"
                      className={s.iconBtn}
                      onClick={() =>
                        setSelectedPage((p) =>
                          Math.min(result.summary.totalPages, p + 1)
                        )
                      }
                      disabled={selectedPage >= result.summary.totalPages}
                      aria-label="Next page"
                    >
                      <ChevronRight size={17} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {viewMode === "diff" && (
              <div className={s.pageBlocks}>
                {visiblePages.map((page) => {
                  const filtered = filterRows(page.rows);
                  return (
                    <article key={page.pageNumber} className={s.pageCard}>
                      <div className={s.pageCardHead}>
                        <h3>Page {page.pageNumber}</h3>
                        <div className={s.paneBadges}>
                          {page.counts.added > 0 && (
                            <span className={`${s.badge} ${s.badgeAdded}`}>
                              +{page.counts.added} added
                            </span>
                          )}
                          {page.counts.removed > 0 && (
                            <span className={`${s.badge} ${s.badgeRemoved}`}>
                              -{page.counts.removed} removed
                            </span>
                          )}
                          {page.counts.modified > 0 && (
                            <span className={`${s.badge} ${s.badgeModified}`}>
                              ~{page.counts.modified} modified
                            </span>
                          )}
                          {!page.hasChanges && (
                            <span className={`${s.badge} ${s.badgeNeutral}`}>
                              {page.origScanned || page.modScanned
                                ? "Scanned / No selectable text"
                                : "No changes"}
                            </span>
                          )}
                        </div>
                      </div>

                      {filtered.length === 0 ? (
                        <div className={s.emptyState}>
                          <CheckCircle2 size={24} aria-hidden="true" />
                          <p>
                            {page.origScanned && page.modScanned
                              ? "No selectable text found on either PDF for this page. Switch to Visual PDF Pages to inspect them side by side."
                              : "No lines match the selected filter on this page."}
                          </p>
                        </div>
                      ) : (
                        <div className={s.sideBySideGrid}>
                          <div className={s.sidePane}>
                            <div className={s.sidePaneHeader}>
                              <strong>Original: {result.original.name}</strong>
                              <span className={s.summaryMeta}>
                                Page {page.pageNumber}
                              </span>
                            </div>
                            <div className={s.diffLines}>
                              {filtered.map((row, idx) => {
                                if (row.type === "added") {
                                  return (
                                    <div
                                      key={idx}
                                      className={`${s.diffRow} ${s.rowEmpty}`}
                                    >
                                      <span className={s.lineNum}>—</span>
                                      <span>(Added in Modified PDF)</span>
                                    </div>
                                  );
                                }
                                const cls =
                                  row.type === "removed"
                                    ? s.rowRemoved
                                    : row.type === "modified"
                                    ? s.rowModified
                                    : "";
                                return (
                                  <div key={idx} className={`${s.diffRow} ${cls}`}>
                                    <span className={s.lineNum}>
                                      {row.origLineNum ?? "—"}
                                    </span>
                                    <span>
                                      {row.type === "modified"
                                        ? renderModifiedText(row, "original")
                                        : row.oldText}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          <div className={s.sidePane}>
                            <div className={s.sidePaneHeader}>
                              <strong>Modified: {result.modified.name}</strong>
                              <span className={s.summaryMeta}>
                                Page {page.pageNumber}
                              </span>
                            </div>
                            <div className={s.diffLines}>
                              {filtered.map((row, idx) => {
                                if (row.type === "removed") {
                                  return (
                                    <div
                                      key={idx}
                                      className={`${s.diffRow} ${s.rowEmpty}`}
                                    >
                                      <span className={s.lineNum}>—</span>
                                      <span>(Removed from Original PDF)</span>
                                    </div>
                                  );
                                }
                                const cls =
                                  row.type === "added"
                                    ? s.rowAdded
                                    : row.type === "modified"
                                    ? s.rowModified
                                    : "";
                                return (
                                  <div key={idx} className={`${s.diffRow} ${cls}`}>
                                    <span className={s.lineNum}>
                                      {row.modLineNum ?? "—"}
                                    </span>
                                    <span>
                                      {row.type === "modified"
                                        ? renderModifiedText(row, "modified")
                                        : row.newText}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            {viewMode === "visual" && (
              <PdfCanvasPreview
                originalFile={originalFile}
                modifiedFile={modifiedFile}
                pageInfo={currentPageInfo}
                pageNumber={selectedPage}
              />
            )}

            {viewMode === "summary" && (
              <div className={s.tableWrap}>
                <table className={s.summaryTable}>
                  <thead>
                    <tr>
                      <th scope="col">Page</th>
                      <th scope="col">Status</th>
                      <th scope="col">Added</th>
                      <th scope="col">Removed</th>
                      <th scope="col">Modified</th>
                      <th scope="col">Inspect</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.pages.map((p) => (
                      <tr key={p.pageNumber}>
                        <td>Page {p.pageNumber}</td>
                        <td>
                          <span
                            className={`${s.badge} ${
                              p.hasChanges
                                ? s.badgeModified
                                : s.badgeNeutral
                            }`}
                          >
                            {p.status}
                          </span>
                        </td>
                        <td>{p.counts.added}</td>
                        <td>{p.counts.removed}</td>
                        <td>{p.counts.modified}</td>
                        <td>
                          <button
                            type="button"
                            className={s.secondaryBtn}
                            onClick={() => {
                              setSelectedPage(p.pageNumber);
                              setShowAllPages(false);
                              setViewMode("diff");
                            }}
                          >
                            View Page {p.pageNumber}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
