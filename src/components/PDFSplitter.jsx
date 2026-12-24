
"use client";

import { useEffect, useRef, useState } from "react";
import { PDFDocument } from "pdf-lib";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

// PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

// Convert a filename into a safe filename
const cleanFilename = (name) => {
  return name
    .replace(/\.pdf$/i, "")
    .replace(/[<>:"/\\|?*]/g, "")
    .trim();
};

// Parse page ranges such as 1-3, 5, 7-9
const parsePageRanges = (value, totalPages) => {
  const pages = new Set();

  const parts = value.split(",").map((part) => part.trim());

  for (const part of parts) {
    if (!part) continue;

    const match = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);

    if (!match) {
      throw new Error("Invalid range. Example: 1-3, 5, 7-9");
    }

    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;

    if (
      start < 1 ||
      end > totalPages ||
      start > end
    ) {
      throw new Error(
        `Enter page numbers between 1 and ${totalPages}.`
      );
    }

    for (let page = start; page <= end; page++) {
      pages.add(page);
    }
  }

  return Array.from(pages).sort((a, b) => a - b);
};

// Download a generated PDF
const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function PDFSplitter() {
  const [pdfDocument, setPdfDocument] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);

  const [fileName, setFileName] = useState("");
  const [outputName, setOutputName] = useState("split-document");

  const [pageCount, setPageCount] = useState(0);
  const [selectedPages, setSelectedPages] = useState([]);

  const [rangeInput, setRangeInput] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const canvasRefs = useRef([]);
  const fileInputRef = useRef(null);

  // Render PDF page previews
  useEffect(() => {
    if (!pdfDocument || !pageCount) return;

    let cancelled = false;
    const renderTasks = [];

    const renderPages = async () => {
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
        if (cancelled) break;

        const canvas = canvasRefs.current[pageNumber - 1];

        if (!canvas) continue;

        try {
          const page = await pdfDocument.getPage(pageNumber);

          if (cancelled) break;

          const originalViewport = page.getViewport({ scale: 1 });

          const scale = Math.min(
            1.2,
            220 / originalViewport.width
          );

          const viewport = page.getViewport({ scale });

          const context = canvas.getContext("2d");

          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);

          const task = page.render({
            canvasContext: context,
            viewport,
          });

          renderTasks.push(task);

          await task.promise;
        } catch (err) {
          if (!cancelled) {
            console.error("Page preview error:", err);
          }
        }
      }
    };

    renderPages();

    return () => {
      cancelled = true;

      renderTasks.forEach((task) => {
        try {
          task.cancel();
        } catch {
          // Ignore already completed tasks
        }
      });
    };
  }, [pdfDocument, pageCount]);

  // Upload and read PDF
  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0];

    if (!file) return;

    setError("");
    setSuccess("");

    if (file.type !== "application/pdf" &&
        !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please upload a valid PDF file.");
      event.target.value = "";
      return;
    }

    setLoading(true);

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());

      const loadingTask = pdfjsLib.getDocument({
        data: bytes.slice(),
      });

      const document = await loadingTask.promise;

      setPdfDocument(document);
      setPdfBytes(bytes);
      setFileName(file.name);

      const totalPages = document.numPages;

      setPageCount(totalPages);
      setSelectedPages(
        Array.from({ length: totalPages }, (_, index) => index + 1)
      );

      setRangeInput(`1-${totalPages}`);

      setOutputName(
        `${cleanFilename(file.name)}-split`
      );

      canvasRefs.current = [];

      setSuccess(
        `PDF uploaded successfully! ${totalPages} pages found.`
      );
    } catch (err) {
      console.error(err);
      setError("Unable to read this PDF. Please try another file.");
      setPdfDocument(null);
      setPdfBytes(null);
      setPageCount(0);
      setSelectedPages([]);
    } finally {
      setLoading(false);
      event.target.value = "";
    }
  };

  // Select or deselect an individual page
  const togglePage = (pageNumber) => {
    setSelectedPages((previous) =>
      previous.includes(pageNumber)
        ? previous.filter((page) => page !== pageNumber)
        : [...previous, pageNumber].sort((a, b) => a - b)
    );

    setError("");
    setSuccess("");
  };

  // Select all pages
  const selectAllPages = () => {
    setSelectedPages(
      Array.from({ length: pageCount }, (_, index) => index + 1)
    );

    setSuccess("All pages selected.");
    setError("");
  };

  // Clear selection
  const clearSelection = () => {
    setSelectedPages([]);
    setSuccess("Page selection cleared.");
    setError("");
  };

  // Apply custom page ranges
  const applyPageRange = () => {
    try {
      if (!rangeInput.trim()) {
        throw new Error("Please enter a page range.");
      }

      const pages = parsePageRanges(rangeInput, pageCount);

      if (!pages.length) {
        throw new Error("Please select at least one page.");
      }

      setSelectedPages(pages);
      setError("");
      setSuccess(`${pages.length} pages selected successfully.`);
    } catch (err) {
      setError(err.message);
      setSuccess("");
    }
  };

  // Create a PDF containing selected pages
  const createSelectedPDF = async () => {
    if (!pdfBytes || selectedPages.length === 0) {
      setError("Please select at least one page.");
      return;
    }

    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const sourcePDF = await PDFDocument.load(pdfBytes);
      const newPDF = await PDFDocument.create();

      const pageIndices = selectedPages.map((page) => page - 1);

      const copiedPages = await newPDF.copyPages(
        sourcePDF,
        pageIndices
      );

      copiedPages.forEach((page) => newPDF.addPage(page));

      const pdfData = await newPDF.save();

      const blob = new Blob([pdfData], {
        type: "application/pdf",
      });

      const safeName = cleanFilename(outputName) || "split-document";

      downloadBlob(
        blob,
        `${safeName}-selected-pages.pdf`
      );

      setSuccess(
        `${selectedPages.length} selected pages downloaded successfully.`
      );
    } catch (err) {
      console.error(err);
      setError("Something went wrong while extracting pages.");
    } finally {
      setLoading(false);
    }
  };

  // Download one individual page
  const downloadSinglePage = async (pageNumber) => {
    if (!pdfBytes) return;

    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const sourcePDF = await PDFDocument.load(pdfBytes);
      const newPDF = await PDFDocument.create();

      const [page] = await newPDF.copyPages(
        sourcePDF,
        [pageNumber - 1]
      );

      newPDF.addPage(page);

      const pdfData = await newPDF.save();

      const blob = new Blob([pdfData], {
        type: "application/pdf",
      });

      const safeName = cleanFilename(outputName) || "split-document";

      downloadBlob(
        blob,
        `${safeName}-page-${pageNumber}.pdf`
      );

      setSuccess(`Page ${pageNumber} downloaded successfully.`);
    } catch (err) {
      console.error(err);
      setError(`Unable to download page ${pageNumber}.`);
    } finally {
      setLoading(false);
    }
  };

  // Reset the tool
  const resetTool = () => {
    setPdfDocument(null);
    setPdfBytes(null);
    setFileName("");
    setOutputName("split-document");
    setPageCount(0);
    setSelectedPages([]);
    setRangeInput("");
    setError("");
    setSuccess("");

    canvasRefs.current = [];

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const styles = {
    container: {
      maxWidth: "1100px",
      margin: "30px auto",
      padding: "24px",
      color: "var(--foreground, #222)",
    },
    heading: {
      fontSize: "30px",
      fontWeight: "700",
      marginBottom: "8px",
    },
    subtitle: {
      color: "#777",
      marginBottom: "28px",
      lineHeight: 1.6,
    },
    uploadBox: {
      border: "2px dashed #aaa",
      borderRadius: "12px",
      padding: "35px 20px",
      textAlign: "center",
      marginBottom: "25px",
      background: "var(--card, #fafafa)",
    },
    button: {
      border: "none",
      borderRadius: "7px",
      padding: "11px 18px",
      cursor: "pointer",
      fontWeight: "600",
      fontSize: "14px",
    },
    primaryButton: {
      background: "#2563eb",
      color: "#fff",
    },
    secondaryButton: {
      background: "#e5e7eb",
      color: "#222",
    },
    input: {
      padding: "11px",
      border: "1px solid #ccc",
      borderRadius: "7px",
      width: "100%",
      maxWidth: "350px",
      fontSize: "14px",
      background: "var(--background, #fff)",
      color: "var(--foreground, #222)",
    },
    panel: {
      padding: "20px",
      border: "1px solid #ddd",
      borderRadius: "10px",
      marginBottom: "22px",
      background: "var(--card, #fff)",
    },
    pageGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
      gap: "20px",
      marginTop: "20px",
    },
    pageCard: {
      border: "1px solid #ddd",
      borderRadius: "10px",
      padding: "12px",
      textAlign: "center",
      background: "var(--card, #fff)",
    },
  };

  return (
    <main style={styles.container}>
      <h1 style={styles.heading}>PDF Splitter</h1>

      <p style={styles.subtitle}>
        Upload your PDF, preview its pages, select the pages you need,
        and download them individually or as one PDF.
      </p>

      {/* Upload section */}
      {!pdfDocument && (
        <section style={styles.uploadBox}>
          <div style={{ fontSize: "42px", marginBottom: "12px" }}>
            📄
          </div>

          <h2 style={{ fontSize: "20px", marginBottom: "8px" }}>
            Upload your PDF file
          </h2>

          <p style={{ color: "#777", marginBottom: "18px" }}>
            Choose a PDF document from your device.
          </p>

          <button
            type="button"
            style={{
              ...styles.button,
              ...styles.primaryButton,
            }}
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
          >
            {loading ? "Loading PDF..." : "Choose PDF"}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileUpload}
            style={{ display: "none" }}
          />
        </section>
      )}

      {/* Notifications */}
      {error && (
        <div
          role="alert"
          style={{
            padding: "12px",
            borderRadius: "7px",
            background: "#fee2e2",
            color: "#991b1b",
            marginBottom: "18px",
          }}
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          style={{
            padding: "12px",
            borderRadius: "7px",
            background: "#dcfce7",
            color: "#166534",
            marginBottom: "18px",
          }}
        >
          {success}
        </div>
      )}

      {/* PDF information */}
      {pdfDocument && (
        <>
          <section style={styles.panel}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
              }}
            >
              <div>
                <h2 style={{ fontSize: "18px", marginBottom: "8px" }}>
                  📄 {fileName}
                </h2>

                <p style={{ color: "#777", fontSize: "14px" }}>
                  Total pages: {pageCount} | Selected pages:{" "}
                  {selectedPages.length}
                </p>
              </div>

              <button
                type="button"
                style={{
                  ...styles.button,
                  ...styles.secondaryButton,
                }}
                onClick={resetTool}
              >
                Remove PDF
              </button>
            </div>
          </section>

          {/* Custom range selection */}
          <section style={styles.panel}>
            <h2 style={{ fontSize: "19px", marginBottom: "15px" }}>
              Select pages
            </h2>

            <label
              htmlFor="page-range"
              style={{
                display: "block",
                fontSize: "14px",
                marginBottom: "8px",
              }}
            >
              Enter page ranges
            </label>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "10px",
                alignItems: "center",
              }}
            >
              <input
                id="page-range"
                type="text"
                value={rangeInput}
                onChange={(event) => setRangeInput(event.target.value)}
                placeholder="Example: 1-3, 5, 7-9"
                style={styles.input}
              />

              <button
                type="button"
                style={{
                  ...styles.button,
                  ...styles.primaryButton,
                }}
                onClick={applyPageRange}
              >
                Apply Range
              </button>
            </div>

            <p style={{ color: "#777", fontSize: "13px", marginTop: "9px" }}>
              Example: 1-3, 5, 7-9 selects pages 1, 2, 3, 5, 7, 8 and 9.
            </p>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "10px",
                marginTop: "18px",
              }}
            >
              <button
                type="button"
                style={{
                  ...styles.button,
                  ...styles.secondaryButton,
                }}
                onClick={selectAllPages}
              >
                Select All
              </button>

              <button
                type="button"
                style={{
                  ...styles.button,
                  ...styles.secondaryButton,
                }}
                onClick={clearSelection}
              >
                Clear Selection
              </button>
            </div>
          </section>

          {/* Custom output filename */}
          <section style={styles.panel}>
            <h2 style={{ fontSize: "19px", marginBottom: "12px" }}>
              Output filename
            </h2>

            <input
              type="text"
              value={outputName}
              onChange={(event) => setOutputName(event.target.value)}
              placeholder="Enter output filename"
              style={styles.input}
            />

            <p style={{ color: "#777", fontSize: "13px", marginTop: "8px" }}>
              The .pdf extension will be added automatically.
            </p>
          </section>

          {/* Extract selected pages */}
          <section style={styles.panel}>
            <h2 style={{ fontSize: "19px", marginBottom: "10px" }}>
              Extract selected pages
            </h2>

            <p style={{ color: "#777", fontSize: "14px", marginBottom: "15px" }}>
              Combine all selected pages into one new PDF file.
            </p>

            <button
              type="button"
              style={{
                ...styles.button,
                ...styles.primaryButton,
                opacity: loading || selectedPages.length === 0 ? 0.6 : 1,
              }}
              onClick={createSelectedPDF}
              disabled={loading || selectedPages.length === 0}
            >
              {loading ? "Processing..." : "Download Selected Pages"}
            </button>
          </section>

          {/* Page previews */}
          <section>
            <h2 style={{ fontSize: "22px", marginBottom: "8px" }}>
              Page Preview
            </h2>

            <p style={{ color: "#777", fontSize: "14px" }}>
              Select or deselect pages using the checkbox. Download any page
              separately using its download button.
            </p>

            <div style={styles.pageGrid}>
              {Array.from({ length: pageCount }, (_, index) => {
                const pageNumber = index + 1;
                const isSelected = selectedPages.includes(pageNumber);

                return (
                  <div
                    key={pageNumber}
                    style={{
                      ...styles.pageCard,
                      border: isSelected
                        ? "2px solid #2563eb"
                        : "1px solid #ddd",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: "12px",
                      }}
                    >
                      <strong>Page {pageNumber}</strong>

                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => togglePage(pageNumber)}
                        aria-label={`Select page ${pageNumber}`}
                        style={{
                          width: "18px",
                          height: "18px",
                          cursor: "pointer",
                        }}
                      />
                    </div>

                    <div
                      style={{
                        minHeight: "170px",
                        display: "flex",
                        justifyContent: "center",
                        alignItems: "center",
                        overflow: "hidden",
                        background: "#f3f4f6",
                        borderRadius: "5px",
                        marginBottom: "12px",
                      }}
                    >
                      <canvas
                        ref={(element) => {
                          canvasRefs.current[index] = element;
                        }}
                        style={{
                          display: "block",
                          maxWidth: "100%",
                          height: "auto",
                          background: "#fff",
                        }}
                      />
                    </div>

                    <button
                      type="button"
                      style={{
                        ...styles.button,
                        ...styles.secondaryButton,
                        width: "100%",
                        opacity: loading ? 0.6 : 1,
                      }}
                      disabled={loading}
                      onClick={() => downloadSinglePage(pageNumber)}
                    >
                      Download Page {pageNumber}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
