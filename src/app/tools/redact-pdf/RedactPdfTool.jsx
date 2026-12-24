"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  MousePointer,
  PenTool,
  Phone,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
  UserRoundSearch,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import PdfRedactionCanvas from "./PdfRedactionCanvas";
import { rasterizeRedactedPages } from "./rasterizeRedactedPages";
import {
  escapeRegExp,
  findTextPatternMatches,
  PII_PATTERNS,
} from "./redactPatterns";
import s from "./RedactPdfTool.module.css";

const MAX_FILE_BYTES = 25 * 1024 * 1024;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isNearDuplicate(a, b) {
  return (
    a.pageNumber === b.pageNumber &&
    Math.abs(a.x - b.x) < 0.005 &&
    Math.abs(a.y - b.y) < 0.005 &&
    Math.abs(a.width - b.width) < 0.008 &&
    Math.abs(a.height - b.height) < 0.008
  );
}

export default function RedactPdfTool() {
  const fileInputId = useId();
  const searchInputId = useId();
  const confidentialInputId = useId();
  const inputRef = useRef(null);

  const [file, setFile] = useState(null);
  const [pdfMeta, setPdfMeta] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isApplying, setIsApplying] = useState(false);

  const [pageNumber, setPageNumber] = useState(1);
  const [scale, setScale] = useState(1.1);
  const [toolMode, setToolMode] = useState("draw");
  const [previewMode, setPreviewMode] = useState(false);

  const [redactions, setRedactions] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [confidentialTerm, setConfidentialTerm] = useState("");
  const [piiStatus, setPiiStatus] = useState("");

  const [errorMsg, setErrorMsg] = useState("");
  const [liveMsg, setLiveMsg] = useState("");
  const [redactedResult, setRedactedResult] = useState(null);

  useEffect(() => {
    return () => {
      if (redactedResult?.url) {
        URL.revokeObjectURL(redactedResult.url);
      }
    };
  }, [redactedResult]);

  function clearResult() {
    setRedactedResult(null);
  }

  async function handleFileSelect(selectedFile) {
    if (!selectedFile) return;

    setErrorMsg("");
    setPiiStatus("");
    clearResult();

    const looksLikePdf =
      selectedFile.type === "application/pdf" ||
      selectedFile.name.toLowerCase().endsWith(".pdf");

    if (!looksLikePdf) {
      setErrorMsg(`"${selectedFile.name}" is not a PDF file (.pdf).`);
      return;
    }

    if (selectedFile.size === 0) {
      setErrorMsg(`"${selectedFile.name}" is empty.`);
      return;
    }

    if (selectedFile.size > MAX_FILE_BYTES) {
      setErrorMsg(
        `"${selectedFile.name}" exceeds the ${formatBytes(MAX_FILE_BYTES)} limit.`
      );
      return;
    }

    setIsInspecting(true);
    setFile(null);
    setPdfMeta(null);
    setRedactions([]);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch("/api/redact-pdf/inspect", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data?.error || "Could not open this PDF file.");
        return;
      }

      setFile(selectedFile);
      setPdfMeta(data);
      setPageNumber(1);
      setScale(1.1);
      setPreviewMode(false);
      setToolMode(data.hasSelectableText ? "select" : "draw");
      setLiveMsg(
        `Loaded ${selectedFile.name} with ${data.pageCount} ${
          data.pageCount === 1 ? "page" : "pages"
        }.`
      );
    } catch {
      setErrorMsg("Failed to read the PDF on the server. Please try again.");
    } finally {
      setIsInspecting(false);
    }
  }

  function addRedaction(entry) {
    clearResult();
    const item = { ...entry, id: crypto.randomUUID() };
    setRedactions((prev) => {
      if (prev.some((existing) => isNearDuplicate(existing, item))) {
        return prev;
      }
      return [...prev, item];
    });
    setLiveMsg(`Added redaction on page ${entry.pageNumber}.`);
  }

  function addManyRedactions(entries) {
    if (!entries.length) return 0;
    clearResult();
    let addedCount = 0;

    setRedactions((prev) => {
      const next = [...prev];
      for (const entry of entries) {
        const candidate = { ...entry, id: crypto.randomUUID() };
        if (!next.some((existing) => isNearDuplicate(existing, candidate))) {
          next.push(candidate);
          addedCount++;
        }
      }
      return next;
    });

    return addedCount;
  }

  function removeRedaction(id) {
    clearResult();
    setRedactions((prev) => prev.filter((item) => item.id !== id));
    setLiveMsg("Removed redaction box.");
  }

  function clearAllRedactions() {
    clearResult();
    setRedactions([]);
    setPiiStatus("");
    setLiveMsg("Cleared all redactions.");
  }

  const searchMatches = useMemo(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed || !pdfMeta?.pages?.length) return [];
    const pattern = wholeWord
      ? `\\b${escapeRegExp(trimmed)}\\b`
      : escapeRegExp(trimmed);
    const regex = new RegExp(pattern, caseSensitive ? "g" : "gi");
    return findTextPatternMatches(pdfMeta.pages, regex, "Search");
  }, [searchQuery, wholeWord, caseSensitive, pdfMeta]);

  function handleRedactSearchMatches() {
    if (!searchMatches.length) return;
    addManyRedactions(
      searchMatches.map((m) => ({
        pageNumber: m.pageNumber,
        x: m.x,
        y: m.y,
        width: m.width,
        height: m.height,
        label: m.label,
        source: "Search",
      }))
    );
    const firstPage = searchMatches[0]?.pageNumber;
    if (firstPage) setPageNumber(firstPage);
    setPiiStatus(
      `Queued ${searchMatches.length} match${
        searchMatches.length === 1 ? "" : "es"
      } for "${searchQuery.trim()}".`
    );
  }

  function handleDetectPii(kind) {
    if (!pdfMeta?.pages?.length) return;
    const preset = PII_PATTERNS[kind];
    if (!preset) return;

    const matches = findTextPatternMatches(
      pdfMeta.pages,
      preset.regex,
      preset.label
    );
    if (!matches.length) {
      setPiiStatus(`No ${preset.label.toLowerCase()} patterns found in text.`);
      return;
    }

    addManyRedactions(
      matches.map((m) => ({
        pageNumber: m.pageNumber,
        x: m.x,
        y: m.y,
        width: m.width,
        height: m.height,
        label: m.label,
        source: preset.label,
      }))
    );
    setPageNumber(matches[0].pageNumber);
    setPiiStatus(
      `Detected & queued ${matches.length} ${preset.label.toLowerCase()} match${
        matches.length === 1 ? "" : "es"
      }.`
    );
  }

  function handleRedactConfidentialNames() {
    if (!pdfMeta?.pages?.length) return;
    const terms = confidentialTerm
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    if (!terms.length) return;

    let totalFound = 0;
    let firstMatchPage = null;

    for (const term of terms) {
      const regex = new RegExp(escapeRegExp(term), "gi");
      const matches = findTextPatternMatches(pdfMeta.pages, regex, "Confidential");
      if (matches.length) {
        totalFound += matches.length;
        if (!firstMatchPage) firstMatchPage = matches[0].pageNumber;
        addManyRedactions(
          matches.map((m) => ({
            pageNumber: m.pageNumber,
            x: m.x,
            y: m.y,
            width: m.width,
            height: m.height,
            label: m.label,
            source: "Confidential",
          }))
        );
      }
    }

    if (totalFound === 0) {
      setPiiStatus(`No occurrences found for "${confidentialTerm}".`);
    } else {
      if (firstMatchPage) setPageNumber(firstMatchPage);
      setPiiStatus(`Queued ${totalFound} confidential occurrence(s).`);
      setConfidentialTerm("");
    }
  }

  async function handleApplyRedactions() {
    if (!file || redactions.length === 0 || isApplying) return;

    setErrorMsg("");
    setIsApplying(true);
    clearResult();

    try {
      const flattenedPages = await rasterizeRedactedPages(file, redactions, 2.5);

      const formData = new FormData();
      formData.append("file", file);
      formData.append(
        "redactions",
        JSON.stringify(
          redactions.map(({ pageNumber: p, x, y, width, height }) => ({
            pageNumber: p,
            x,
            y,
            width,
            height,
          }))
        )
      );

      for (const [pNum, pngBlob] of flattenedPages.entries()) {
        formData.append(`pageImage_${pNum}`, pngBlob, `page-${pNum}.png`);
      }

      const res = await fetch("/api/redact-pdf/apply", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setErrorMsg(errData?.error || "Failed to apply redactions to this PDF.");
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const baseName = file.name.replace(/\.pdf$/i, "");
      const filename = `${baseName}-redacted.pdf`;

      const redactedPages = Number(res.headers.get("X-Redacted-Pages") || 0);
      const totalBoxes = Number(res.headers.get("X-Redacted-Boxes") || redactions.length);
      const verifiedClean = res.headers.get("X-Verification-Clean") === "true";

      setRedactedResult({
        url,
        filename,
        size: blob.size,
        redactedPages,
        totalBoxes,
        verifiedClean,
      });
      setLiveMsg(
        `Redaction complete: permanently removed ${totalBoxes} regions across ${redactedPages} pages.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unexpected error while generating the redacted PDF."
      );
    } finally {
      setIsApplying(false);
    }
  }

  const currentPageInfo = useMemo(() => {
    if (!pdfMeta?.pages) return null;
    return pdfMeta.pages.find((p) => p.pageNumber === pageNumber) || null;
  }, [pdfMeta, pageNumber]);

  const countsByPage = useMemo(() => {
    const map = new Map();
    for (const r of redactions) {
      map.set(r.pageNumber, (map.get(r.pageNumber) || 0) + 1);
    }
    return map;
  }, [redactions]);

  return (
    <div className={`wrap ${s.page}`}>
      <header className={s.header}>
        <Link className={s.backLink} href="/tools">
          <ArrowLeft size={16} aria-hidden="true" />
          All tools
        </Link>
        <span className={s.kicker}>Permanent PDF Sanitization</span>
        <h1>Redact PDF</h1>
        <p className="lead">
          Permanently remove names, emails, phone numbers, bank details, and
          confidential regions from your PDF—selected content is destroyed, not
          just hidden behind boxes.
        </p>
      </header>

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

      {!file || !pdfMeta ? (
        <div
          className={`${s.dropzone} ${isDragging ? s.dropzoneActive : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer?.files?.[0];
            if (dropped) handleFileSelect(dropped);
          }}
        >
          <span className={s.dropIcon} aria-hidden="true">
            {isInspecting ? (
              <Loader2 size={28} className={s.spin} />
            ) : (
              <Upload size={28} />
            )}
          </span>
          <p className={s.dropTitle}>
            {isInspecting ? "Inspecting PDF..." : "Drop your PDF file here"}
          </p>
          <p className={s.dropHint}>
            Upload a PDF (up to 25 MB) to select text, draw redaction boxes, or
            search and redact sensitive terms across every page.
          </p>
          <label htmlFor={fileInputId} className={s.srOnly}>
            Select a PDF file to redact
          </label>
          <input
            ref={inputRef}
            id={fileInputId}
            type="file"
            accept="application/pdf,.pdf"
            className={s.srOnly}
            onChange={(e) => {
              const picked = e.target.files?.[0];
              if (picked) handleFileSelect(picked);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className="btn"
            onClick={() => inputRef.current?.click()}
            disabled={isInspecting}
          >
            {isInspecting ? "Loading PDF…" : "Select PDF file"}
          </button>
        </div>
      ) : (
        <>
          {!pdfMeta.hasSelectableText && (
            <div className={s.warningBanner} role="status">
              <AlertTriangle size={20} aria-hidden="true" />
              <div>
                <strong>Scanned or image-only PDF detected:</strong> This PDF
                has no selectable text layer, so text search cannot match words.
                Use <strong>Draw Box</strong> mode to draw permanent black
                redaction boxes directly over sensitive regions.
              </div>
            </div>
          )}

          <div className={s.studio}>
            <section className={s.viewerCard} aria-label="PDF redaction editor">
              <div className={s.viewerTop}>
                <div className={s.fileMeta}>
                  <p className={s.fileName}>{pdfMeta.name}</p>
                  <p className={s.fileSub}>
                    {pdfMeta.pageCount}{" "}
                    {pdfMeta.pageCount === 1 ? "page" : "pages"} ·{" "}
                    {formatBytes(pdfMeta.size)}
                  </p>
                </div>
                <button
                  type="button"
                  className={s.secondaryBtn}
                  onClick={() => {
                    setFile(null);
                    setPdfMeta(null);
                    setRedactions([]);
                    clearResult();
                    setErrorMsg("");
                  }}
                  disabled={isApplying}
                >
                  Upload different PDF
                </button>
              </div>

              <div className={s.toolbar}>
                <div className={s.segmented} role="group" aria-label="Redaction input mode">
                  <button
                    type="button"
                    className={s.segBtn}
                    aria-pressed={toolMode === "draw" && !previewMode}
                    onClick={() => {
                      setPreviewMode(false);
                      setToolMode("draw");
                    }}
                  >
                    <PenTool size={15} aria-hidden="true" />
                    Draw Box
                  </button>
                  <button
                    type="button"
                    className={s.segBtn}
                    aria-pressed={toolMode === "select" && !previewMode}
                    disabled={!pdfMeta.hasSelectableText}
                    onClick={() => {
                      setPreviewMode(false);
                      setToolMode("select");
                    }}
                  >
                    <MousePointer size={15} aria-hidden="true" />
                    Select Text
                  </button>
                  <button
                    type="button"
                    className={s.segBtn}
                    aria-pressed={previewMode}
                    onClick={() => setPreviewMode((v) => !v)}
                  >
                    {previewMode ? (
                      <EyeOff size={15} aria-hidden="true" />
                    ) : (
                      <Eye size={15} aria-hidden="true" />
                    )}
                    {previewMode ? "Previewing Redacted" : "Preview Redacted"}
                  </button>
                </div>

                <div className={s.navControls}>
                  <button
                    type="button"
                    className={s.iconBtn}
                    onClick={() => setScale((v) => Math.max(0.6, +(v - 0.15).toFixed(2)))}
                    disabled={scale <= 0.6}
                    aria-label="Zoom out"
                  >
                    <ZoomOut size={16} aria-hidden="true" />
                  </button>
                  <span className={s.navValue}>{Math.round(scale * 100)}%</span>
                  <button
                    type="button"
                    className={s.iconBtn}
                    onClick={() => setScale((v) => Math.min(2.0, +(v + 0.15).toFixed(2)))}
                    disabled={scale >= 2.0}
                    aria-label="Zoom in"
                  >
                    <ZoomIn size={16} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    className={s.iconBtn}
                    onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                    disabled={pageNumber <= 1}
                    aria-label="Previous page"
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                  </button>
                  <span className={s.navValue}>
                    {pageNumber} / {pdfMeta.pageCount}
                  </span>
                  <button
                    type="button"
                    className={s.iconBtn}
                    onClick={() =>
                      setPageNumber((p) => Math.min(pdfMeta.pageCount, p + 1))
                    }
                    disabled={pageNumber >= pdfMeta.pageCount}
                    aria-label="Next page"
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <p className={s.modeTip}>
                {previewMode
                  ? "Preview mode: solid black boxes show how redacted areas will appear once permanently removed."
                  : toolMode === "draw"
                  ? "Draw Box mode: click and drag anywhere on the PDF page to draw a redaction rectangle."
                  : "Select Text mode: click any text element or drag across multiple lines to mark them for redaction."}
              </p>

              <PdfRedactionCanvas
                file={file}
                pageNumber={pageNumber}
                scale={scale}
                pageInfo={currentPageInfo}
                toolMode={toolMode}
                previewMode={previewMode}
                redactions={redactions}
                onAddRedaction={addRedaction}
                onAddManyRedactions={addManyRedactions}
                onRemoveRedaction={removeRedaction}
              />

              {pdfMeta.pageCount > 1 && (
                <div className={s.pagePills} role="group" aria-label="Page navigation">
                  {pdfMeta.pages.map((p) => {
                    const count = countsByPage.get(p.pageNumber) || 0;
                    return (
                      <button
                        key={p.pageNumber}
                        type="button"
                        className={s.pagePill}
                        aria-pressed={pageNumber === p.pageNumber}
                        onClick={() => setPageNumber(p.pageNumber)}
                      >
                        Page {p.pageNumber}
                        {count > 0 && <span className={s.countTag}>{count}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            <aside className={s.sidebar} aria-label="Redaction controls">
              <div className={s.sidebarCard}>
                <h2>Search & Redact All</h2>
                <p className={s.sectionDesc}>
                  Find any word or phrase across the entire PDF and redact all
                  occurrences at once.
                </p>
                <div className={s.searchRow}>
                  <label htmlFor={searchInputId} className={s.srOnly}>
                    Search words to redact
                  </label>
                  <input
                    id={searchInputId}
                    type="text"
                    className={s.textInput}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Word or phrase to redact..."
                    disabled={!pdfMeta.hasSelectableText || isApplying}
                  />
                  <button
                    type="button"
                    className={s.secondaryBtn}
                    onClick={handleRedactSearchMatches}
                    disabled={!searchMatches.length || isApplying}
                  >
                    <Search size={15} aria-hidden="true" />
                    Redact ({searchMatches.length})
                  </button>
                </div>
                <div className={s.checkRow}>
                  <label className={s.checkLabel}>
                    <input
                      type="checkbox"
                      checked={caseSensitive}
                      onChange={(e) => setCaseSensitive(e.target.checked)}
                    />
                    Case sensitive
                  </label>
                  <label className={s.checkLabel}>
                    <input
                      type="checkbox"
                      checked={wholeWord}
                      onChange={(e) => setWholeWord(e.target.checked)}
                    />
                    Whole word
                  </label>
                </div>
                {searchQuery.trim() && (
                  <p className={s.matchNote}>
                    {searchMatches.length > 0
                      ? `Found ${searchMatches.length} match${
                          searchMatches.length === 1 ? "" : "es"
                        } across PDF.`
                      : "No matches found."}
                  </p>
                )}
              </div>

              <div className={s.sidebarCard}>
                <h2>Detect Confidential Info</h2>
                <p className={s.sectionDesc}>
                  One-click scan for common sensitive data or custom names and
                  confidential keywords.
                </p>
                <div className={s.piiGrid}>
                  <button
                    type="button"
                    className={s.secondaryBtn}
                    onClick={() => handleDetectPii("email")}
                    disabled={!pdfMeta.hasSelectableText || isApplying}
                  >
                    <Mail size={15} aria-hidden="true" />
                    Emails
                  </button>
                  <button
                    type="button"
                    className={s.secondaryBtn}
                    onClick={() => handleDetectPii("phone")}
                    disabled={!pdfMeta.hasSelectableText || isApplying}
                  >
                    <Phone size={15} aria-hidden="true" />
                    Phones
                  </button>
                  <button
                    type="button"
                    className={s.secondaryBtn}
                    onClick={() => handleDetectPii("bank")}
                    disabled={!pdfMeta.hasSelectableText || isApplying}
                  >
                    <CreditCard size={15} aria-hidden="true" />
                    Bank / Card
                  </button>
                </div>

                <div className={s.searchRow}>
                  <label htmlFor={confidentialInputId} className={s.srOnly}>
                    Names or confidential keywords
                  </label>
                  <input
                    id={confidentialInputId}
                    type="text"
                    className={s.textInput}
                    value={confidentialTerm}
                    onChange={(e) => setConfidentialTerm(e.target.value)}
                    placeholder="Names or terms (comma-separated)..."
                    disabled={!pdfMeta.hasSelectableText || isApplying}
                  />
                  <button
                    type="button"
                    className={s.secondaryBtn}
                    onClick={handleRedactConfidentialNames}
                    disabled={!confidentialTerm.trim() || !pdfMeta.hasSelectableText || isApplying}
                  >
                    <UserRoundSearch size={15} aria-hidden="true" />
                    Mark
                  </button>
                </div>

                {piiStatus && <p className={s.matchNote}>{piiStatus}</p>}
              </div>

              <div className={s.sidebarCard}>
                <div className={s.queueHeader}>
                  <h2>Queued Redactions ({redactions.length})</h2>
                  {redactions.length > 0 && (
                    <button
                      type="button"
                      className={s.secondaryBtn}
                      onClick={clearAllRedactions}
                      disabled={isApplying}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      Clear
                    </button>
                  )}
                </div>

                {redactions.length === 0 ? (
                  <p className={s.sectionDesc}>
                    No redactions queued yet. Draw a box, select text, or search
                    for words to redact.
                  </p>
                ) : (
                  <ul className={s.queueList}>
                    {redactions.map((item) => (
                      <li key={item.id} className={s.queueItem}>
                        <button
                          type="button"
                          className={s.queueJump}
                          onClick={() => setPageNumber(item.pageNumber)}
                        >
                          <span className={s.queueLabel}>{item.label}</span>
                          <span className={s.queueMeta}>
                            Page {item.pageNumber} · {item.source}
                          </span>
                        </button>
                        <button
                          type="button"
                          className={s.iconBtn}
                          onClick={() => removeRedaction(item.id)}
                          disabled={isApplying}
                          aria-label={`Remove ${item.label}`}
                        >
                          <X size={14} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <button
                  type="button"
                  className={`btn ${s.primaryAction}`}
                  disabled={redactions.length === 0 || isApplying}
                  onClick={handleApplyRedactions}
                >
                  {isApplying ? (
                    <>
                      <Loader2 size={18} className={s.spin} aria-hidden="true" />
                      Applying Redactions…
                    </>
                  ) : (
                    <>
                      <Square size={16} aria-hidden="true" />
                      Apply Redactions ({redactions.length})
                    </>
                  )}
                </button>
              </div>

              {redactedResult && (
                <section className={s.resultCard} aria-label="Redacted PDF ready">
                  <div className={s.resultHead}>
                    <CheckCircle2 size={22} aria-hidden="true" />
                    <div>
                      <p className={s.resultTitle}>{redactedResult.filename}</p>
                      <p className={s.resultMeta}>
                        {redactedResult.totalBoxes} area(s) permanently removed
                        across {redactedResult.redactedPages} page(s) ·{" "}
                        {formatBytes(redactedResult.size)}
                      </p>
                    </div>
                  </div>
                  {redactedResult.verifiedClean && (
                    <p className={s.matchNote}>
                      <ShieldCheck
                        size={15}
                        style={{ verticalAlign: "text-bottom", marginRight: 4 }}
                        aria-hidden="true"
                      />
                      Verified: redacted text permanently destroyed and cannot
                      be copied or extracted.
                    </p>
                  )}
                  <a
                    className={`btn ${s.primaryAction}`}
                    href={redactedResult.url}
                    download={redactedResult.filename}
                  >
                    <Download size={16} aria-hidden="true" />
                    Download Redacted PDF
                  </a>
                </section>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
