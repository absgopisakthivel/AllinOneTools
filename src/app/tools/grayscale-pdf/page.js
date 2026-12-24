"use client";

import { useRef, useState } from "react";
import {
  UploadCloud,
  FileText,
  Download,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Contrast,
  X,
} from "lucide-react";
import { PDFDocument } from "pdf-lib";

export default function GrayscalePDFPage() {
  const fileInputRef = useRef(null);

  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [downloadUrl, setDownloadUrl] = useState("");
  const [dragging, setDragging] = useState(false);

  const selectFile = (selectedFile) => {
    if (!selectedFile) return;

    if (
      selectedFile.type !== "application/pdf" &&
      !selectedFile.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("Please select a valid PDF file.");
      return;
    }

    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
    }

    setFile(selectedFile);
    setError("");
    setProgress(0);
    setDownloadUrl("");
  };

  const handleFileChange = (event) => {
    selectFile(event.target.files?.[0]);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    selectFile(event.dataTransfer.files?.[0]);
  };

  const convertToGrayscale = async () => {
    if (!file || loading) return;

    setLoading(true);
    setError("");
    setProgress(0);

    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl("");
    }

    let pdf = null;
    let loadingTask = null;

    try {
      const pdfjsLib = await import("pdfjs-dist");

      pdfjsLib.GlobalWorkerOptions.workerSrc =
        "/pdf.worker.min.mjs";

      const arrayBuffer = await file.arrayBuffer();

      loadingTask = pdfjsLib.getDocument({
        data: arrayBuffer,
      });

      pdf = await loadingTask.promise;

      const outputPdf = await PDFDocument.create();

      for (
        let pageNumber = 1;
        pageNumber <= pdf.numPages;
        pageNumber++
      ) {
        const page = await pdf.getPage(pageNumber);

        const originalViewport = page.getViewport({
          scale: 1,
        });

        const renderViewport = page.getViewport({
          scale: 1.5,
        });

        const canvas = document.createElement("canvas");

        canvas.width = Math.ceil(renderViewport.width);
        canvas.height = Math.ceil(renderViewport.height);

        const context = canvas.getContext("2d", {
          willReadFrequently: true,
        });

        if (!context) {
          throw new Error("Unable to process the PDF page.");
        }

        context.fillStyle = "#ffffff";
        context.fillRect(
          0,
          0,
          canvas.width,
          canvas.height
        );

        await page.render({
          canvasContext: context,
          viewport: renderViewport,
        }).promise;

        const imageData = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height
        );

        const pixels = imageData.data;

        for (let i = 0; i < pixels.length; i += 4) {
          const gray = Math.round(
            0.299 * pixels[i] +
            0.587 * pixels[i + 1] +
            0.114 * pixels[i + 2]
          );

          pixels[i] = gray;
          pixels[i + 1] = gray;
          pixels[i + 2] = gray;
        }

        context.putImageData(imageData, 0, 0);

        const pngBlob = await new Promise((resolve) => {
          canvas.toBlob(resolve, "image/png");
        });

        if (!pngBlob) {
          throw new Error("Unable to convert the PDF page.");
        }

        const pngBytes = await pngBlob.arrayBuffer();
        const pngImage = await outputPdf.embedPng(pngBytes);

        const outputPage = outputPdf.addPage([
          originalViewport.width,
          originalViewport.height,
        ]);

        outputPage.drawImage(pngImage, {
          x: 0,
          y: 0,
          width: originalViewport.width,
          height: originalViewport.height,
        });

        page.cleanup();

        setProgress(
          Math.round((pageNumber / pdf.numPages) * 100)
        );
      }

      const pdfBytes = await outputPdf.save();

      const blob = new Blob([pdfBytes], {
        type: "application/pdf",
      });

      const url = URL.createObjectURL(blob);

      setDownloadUrl(url);
      setProgress(100);
    } catch (err) {
      console.error(err);

      setError(
        "Conversion failed. Please check your PDF file and try again."
      );
    } finally {
      try {
        if (loadingTask && typeof loadingTask.destroy === "function") {
          await loadingTask.destroy();
        } else if (pdf && typeof pdf.cleanup === "function") {
          await pdf.cleanup();
        }
      } catch (cleanupError) {
        console.warn("PDF cleanup warning:", cleanupError);
      } finally {
        setLoading(false);
      }
    }
  };

  const downloadPDF = () => {
    if (!downloadUrl || !file) return;

    const link = document.createElement("a");

    link.href = downloadUrl;
    link.download = `${file.name.replace(
      /\.pdf$/i,
      ""
    )}-grayscale.pdf`;

    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const resetTool = () => {
    if (loading) return;

    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
    }

    setFile(null);
    setProgress(0);
    setError("");
    setDownloadUrl("");

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;

    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(2)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <main className="grayscale-page">
      <div className="grayscale-container">
        {/* PAGE HEADING */}
        <header className="page-heading">
          <div className="heading-icon">
            <Contrast size={32} strokeWidth={2} />
          </div>

          <h1>Grayscale PDF</h1>

          <p>
            Convert your PDF documents to grayscale while
            preserving the original page dimensions. Reduce
            color usage and make your documents suitable for
            black-and-white printing.
          </p>
        </header>

        {/* MAIN TOOL CARD */}
        <section className="tool-card">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            hidden
          />

          {!file && (
            <div
              className={`upload-area ${
                dragging ? "dragging" : ""
              }`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
            >
              <div className="upload-icon">
                <UploadCloud size={38} strokeWidth={1.8} />
              </div>

              <h2>Choose a PDF file</h2>

              <p>
                Drag and drop your PDF here, or browse
                files from your device.
              </p>

              <button
                type="button"
                className="primary-button browse-button"
                onClick={() =>
                  fileInputRef.current?.click()
                }
              >
                <UploadCloud size={19} />
                Browse Files
              </button>

              <span className="file-support">
                Supported format: PDF
              </span>
            </div>
          )}

          {file && !downloadUrl && (
            <>
              <div className="selected-file">
                <div className="file-information">
                  <div className="pdf-icon">
                    <FileText size={25} />
                  </div>

                  <div className="file-details">
                    <strong>{file.name}</strong>
                    <span>{formatFileSize(file.size)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  className="icon-button"
                  onClick={resetTool}
                  disabled={loading}
                  aria-label="Remove file"
                >
                  <X size={21} />
                </button>
              </div>

              {loading && (
                <div className="progress-section">
                  <div className="progress-label">
                    <span>Converting your PDF...</span>
                    <strong>{progress}%</strong>
                  </div>

                  <div
                    className="progress-track"
                    role="progressbar"
                    aria-valuenow={progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="progress-fill"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                className="primary-button action-button"
                onClick={convertToGrayscale}
                disabled={loading}
              >
                {loading ? (
                  <>
                    <RefreshCw
                      size={20}
                      className="spin"
                    />
                    Converting...
                  </>
                ) : (
                  <>
                    <Contrast size={20} />
                    Convert to Grayscale
                  </>
                )}
              </button>
            </>
          )}

          {downloadUrl && (
            <div className="success-section">
              <div className="success-icon">
                <CheckCircle2 size={42} />
              </div>

              <h2>Conversion Successful!</h2>

              <p>
                Your grayscale PDF is ready to download.
              </p>

              <div className="pdf-preview-section">
                <h3>Grayscale PDF Preview</h3>
                <p>Preview your converted PDF before downloading.</p>
                <div className="pdf-preview-container">
                  <iframe
                    src={`${downloadUrl}#toolbar=1&navpanes=0`}
                    title="Grayscale PDF Preview"
                    className="pdf-preview-frame"
                  />
                </div>
              </div>

              <button
                type="button"
                className="primary-button action-button"
                onClick={downloadPDF}
              >
                <Download size={20} />
                Download Grayscale PDF
              </button>

              <button
                type="button"
                className="secondary-button"
                onClick={resetTool}
              >
                <RefreshCw size={18} />
                Convert Another PDF
              </button>
            </div>
          )}

          {error && (
            <div className="error-message" role="alert">
              <AlertCircle size={20} />
              <span>{error}</span>
            </div>
          )}
        </section>

        {/* EXPLANATION */}
        <section className="information-section">
          <h2>How to convert PDF to grayscale?</h2>

          <div className="steps-grid">
            <article className="step-card">
              <span className="step-number">01</span>
              <h3>Upload your PDF</h3>
              <p>
                Select a PDF file from your device or drag
                and drop it into the upload area.
              </p>
            </article>

            <article className="step-card">
              <span className="step-number">02</span>
              <h3>Convert to grayscale</h3>
              <p>
                Click the convert button to transform the
                colors of each page into shades of gray.
              </p>
            </article>

            <article className="step-card">
              <span className="step-number">03</span>
              <h3>Download your PDF</h3>
              <p>
                Download your converted PDF and use it for
                reading, sharing or black-and-white printing.
              </p>
            </article>
          </div>

          <div className="privacy-note">
            <h3>Private and secure</h3>
            <p>
              Your PDF is processed directly in your browser.
              The conversion does not require uploading your
              document to a server.
            </p>
          </div>
        </section>
      </div>

      <style jsx>{`
        .grayscale-page {
          min-height: 100vh;
          padding: 48px 20px 80px;
          color: var(--foreground, #171717);
        }

        .grayscale-container {
          width: 100%;
          max-width: 850px;
          margin: 0 auto;
        }

        .page-heading {
          text-align: center;
          margin-bottom: 44px;
        }

        .heading-icon {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 68px;
          height: 68px;
          margin: 0 auto 22px;
          border-radius: 18px;
          background: #eff6ff;
          color: #2563eb;
        }

        .page-heading h1 {
          margin: 0 0 18px;
          font-size: clamp(32px, 5vw, 44px);
          font-weight: 750;
          line-height: 1.2;
          letter-spacing: -1.3px;
        }

        .page-heading p {
          max-width: 650px;
          margin: 0 auto;
          font-size: 16px;
          line-height: 1.75;
          opacity: 0.75;
        }

        .tool-card {
          padding: 30px;
          border: 1px solid rgba(128, 128, 128, 0.25);
          border-radius: 20px;
          background: var(--background, #ffffff);
          box-shadow: 0 8px 30px rgba(0, 0, 0, 0.05);
        }

        .upload-area {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          min-height: 330px;
          padding: 32px 20px;
          text-align: center;
          border: 2px dashed #94a3b8;
          border-radius: 15px;
          background: rgba(148, 163, 184, 0.04);
          transition: border-color 0.2s, background 0.2s;
        }

        .upload-area.dragging {
          border-color: #2563eb;
          background: rgba(37, 99, 235, 0.08);
        }

        .upload-icon {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 72px;
          height: 72px;
          margin-bottom: 22px;
          color: #2563eb;
          background: rgba(37, 99, 235, 0.09);
          border-radius: 50%;
        }

        .upload-area h2 {
          margin: 0 0 12px;
          font-size: 22px;
          font-weight: 650;
        }

        .upload-area p {
          margin: 0 0 26px;
          font-size: 15px;
          line-height: 1.6;
          opacity: 0.7;
        }

        .primary-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          min-height: 48px;
          padding: 12px 24px;
          border: none;
          border-radius: 9px;
          background: #2563eb;
          color: #ffffff;
          font: inherit;
          font-size: 15px;
          font-weight: 600;
          cursor: pointer;
          transition: background 0.2s, transform 0.2s;
        }

        .primary-button:hover:not(:disabled) {
          background: #1d4ed8;
          transform: translateY(-1px);
        }

        .primary-button:active:not(:disabled) {
          transform: translateY(0);
        }

        .primary-button:disabled {
          cursor: not-allowed;
          opacity: 0.65;
        }

        .primary-button:focus-visible,
        .secondary-button:focus-visible,
        .icon-button:focus-visible {
          outline: 3px solid #93c5fd;
          outline-offset: 3px;
        }

        .browse-button {
          min-width: 160px;
        }

        .file-support {
          margin-top: 18px;
          font-size: 13px;
          opacity: 0.6;
        }

        .selected-file {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          padding: 18px;
          border: 1px solid rgba(128, 128, 128, 0.3);
          border-radius: 12px;
        }

        .file-information {
          display: flex;
          align-items: center;
          gap: 14px;
          min-width: 0;
        }

        .pdf-icon {
          display: flex;
          flex-shrink: 0;
          align-items: center;
          justify-content: center;
          width: 50px;
          height: 50px;
          border-radius: 10px;
          color: #dc2626;
          background: #fee2e2;
        }

        .file-details {
          display: flex;
          flex-direction: column;
          gap: 6px;
          min-width: 0;
        }

        .file-details strong {
          overflow-wrap: anywhere;
          font-size: 15px;
        }

        .file-details span {
          font-size: 13px;
          opacity: 0.65;
        }

        .icon-button {
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          width: 42px;
          height: 42px;
          border: none;
          border-radius: 8px;
          background: transparent;
          color: inherit;
          cursor: pointer;
        }

        .icon-button:hover:not(:disabled) {
          background: rgba(128, 128, 128, 0.12);
        }

        .icon-button:disabled {
          cursor: not-allowed;
          opacity: 0.4;
        }

        .action-button {
          width: 100%;
          margin-top: 24px;
          min-height: 52px;
        }

        .progress-section {
          margin-top: 25px;
        }

        .progress-label {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 10px;
          font-size: 14px;
        }

        .progress-track {
          width: 100%;
          height: 9px;
          overflow: hidden;
          border-radius: 10px;
          background: rgba(128, 128, 128, 0.2);
        }

        .progress-fill {
          height: 100%;
          border-radius: 10px;
          background: #2563eb;
          transition: width 0.2s ease;
        }

        .success-section {
          padding: 15px 0 5px;
          text-align: center;
        }

        .success-icon {
          display: flex;
          justify-content: center;
          margin-bottom: 18px;
          color: #16a34a;
        }

        .success-section h2 {
          margin: 0 0 12px;
          font-size: 24px;
        }

        .success-section p {
          margin: 0 0 24px;
          line-height: 1.6;
          opacity: 0.75;
        }

        .pdf-preview-section {
          margin-top: 30px;
          margin-bottom: 24px;
          text-align: left;
        }

        .pdf-preview-section h3 {
          margin: 0 0 10px;
          font-size: 20px;
          font-weight: 600;
        }

        .pdf-preview-section p {
          margin: 0 0 18px;
          font-size: 14px;
          line-height: 1.6;
          opacity: 0.75;
        }

        .pdf-preview-container {
          width: 100%;
          overflow: hidden;
          border: 1px solid rgba(128, 128, 128, 0.3);
          border-radius: 12px;
          background: #f1f5f9;
        }

        .pdf-preview-frame {
          display: block;
          width: 100%;
          height: 600px;
          border: none;
        }

        .secondary-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 9px;
          min-height: 44px;
          margin-top: 16px;
          padding: 10px 18px;
          border: 1px solid rgba(128, 128, 128, 0.35);
          border-radius: 9px;
          background: transparent;
          color: inherit;
          font: inherit;
          cursor: pointer;
        }

        .secondary-button:hover {
          background: rgba(128, 128, 128, 0.08);
        }

        .error-message {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          margin-top: 20px;
          padding: 14px;
          border: 1px solid #fca5a5;
          border-radius: 9px;
          background: #fef2f2;
          color: #b91c1c;
          font-size: 14px;
          line-height: 1.5;
        }

        .error-message svg {
          flex-shrink: 0;
        }

        .information-section {
          margin-top: 64px;
        }

        .information-section > h2 {
          margin: 0 0 26px;
          text-align: center;
          font-size: clamp(24px, 4vw, 30px);
          line-height: 1.3;
        }

        .steps-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 18px;
        }

        .step-card {
          padding: 22px;
          border: 1px solid rgba(128, 128, 128, 0.25);
          border-radius: 14px;
        }

        .step-number {
          display: inline-block;
          margin-bottom: 14px;
          color: #2563eb;
          font-size: 24px;
          font-weight: 700;
        }

        .step-card h3 {
          margin: 0 0 12px;
          font-size: 17px;
          line-height: 1.4;
        }

        .step-card p {
          margin: 0;
          font-size: 14px;
          line-height: 1.7;
          opacity: 0.7;
        }

        .privacy-note {
          margin-top: 26px;
          padding: 22px;
          border-radius: 12px;
          background: rgba(37, 99, 235, 0.06);
        }

        .privacy-note h3 {
          margin: 0 0 10px;
          font-size: 17px;
        }

        .privacy-note p {
          margin: 0;
          font-size: 14px;
          line-height: 1.7;
          opacity: 0.75;
        }

        .spin {
          animation: spin 1s linear infinite;
        }

        @keyframes spin {
          from {
            transform: rotate(0deg);
          }

          to {
            transform: rotate(360deg);
          }
        }

        @media (max-width: 640px) {
          .grayscale-page {
            padding: 32px 16px 60px;
          }

          .page-heading {
            margin-bottom: 32px;
          }

          .page-heading h1 {
            margin-bottom: 16px;
          }

          .tool-card {
            padding: 18px;
            border-radius: 16px;
          }

          .upload-area {
            min-height: 300px;
            padding: 24px 14px;
          }

          .upload-area h2 {
            font-size: 20px;
          }

          .steps-grid {
            grid-template-columns: 1fr;
          }

          .information-section {
            margin-top: 48px;
          }

          .selected-file {
            padding: 13px;
          }

          .pdf-preview-frame {
            height: 450px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          *,
          *::before,
          *::after {
            animation-duration: 0.01ms !important;
            transition-duration: 0.01ms !important;
          }
        }
      `}</style>
    </main>
  );
}