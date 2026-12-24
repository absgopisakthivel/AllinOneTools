
"use client";

import { useEffect, useState } from "react";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  FileText,
  Upload,
  Hash,
  Eye,
  Download,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  Loader2,
} from "lucide-react";

export default function PageNumber() {
  const [file, setFile] = useState(null);
  const [position, setPosition] = useState("bottom");
  const [alignment, setAlignment] = useState("center");
  const [startNumber, setStartNumber] = useState(1);
  const [fontSize, setFontSize] = useState(12);

  const [previewUrl, setPreviewUrl] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const clearPreview = () => {
    setPreviewUrl(null);
    setPdfBytes(null);
  };

  const handleFileChange = (e) => {
    const selectedFile = e.target.files?.[0];

    if (!selectedFile) return;

    if (
      selectedFile.type !== "application/pdf" &&
      !selectedFile.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("Please upload a valid PDF file.");
      return;
    }

    setFile(selectedFile);
    setError("");
    clearPreview();
  };

  const updateSetting = (setter, value) => {
    setter(value);
    clearPreview();
    setError("");
  };

  const generatePDF = async () => {
    if (!file) {
      throw new Error("Please upload a PDF file.");
    }

    const number = Number(startNumber);
    const size = Number(fontSize);

    if (!Number.isInteger(number) || number < 1) {
      throw new Error("Starting number must be a positive integer.");
    }

    if (!Number.isFinite(size) || size < 6 || size > 40) {
      throw new Error("Font size must be between 6 and 40.");
    }

    const originalBytes = await file.arrayBuffer();
    const pdfDoc = await PDFDocument.load(originalBytes);

    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const pages = pdfDoc.getPages();

    pages.forEach((page, index) => {
      const { width, height } = page.getSize();
      const pageNumber = String(number + index);
      const textWidth = font.widthOfTextAtSize(pageNumber, size);

      let x;

      if (alignment === "left") {
        x = 35;
      } else if (alignment === "right") {
        x = width - textWidth - 35;
      } else {
        x = (width - textWidth) / 2;
      }

      const y = position === "top" ? height - 35 : 20;

      page.drawText(pageNumber, {
        x,
        y,
        size,
        font,
        color: rgb(0.2, 0.2, 0.2),
      });
    });

    return await pdfDoc.save();
  };

  const handlePreview = async () => {
    if (!file) {
      setError("Please upload a PDF file first.");
      return;
    }

    setLoading(true);
    setError("");
    clearPreview();

    try {
      const bytes = await generatePDF();
      const blob = new Blob([bytes], {
        type: "application/pdf",
      });

      const url = URL.createObjectURL(blob);

      setPdfBytes(bytes);
      setPreviewUrl(url);
    } catch (err) {
      setError(err.message || "Unable to generate PDF preview.");
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = () => {
    if (!pdfBytes) return;

    const blob = new Blob([pdfBytes], {
      type: "application/pdf",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `numbered-${file.name}`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleReset = () => {
    setFile(null);
    setPosition("bottom");
    setAlignment("center");
    setStartNumber(1);
    setFontSize(12);
    setError("");
    clearPreview();
  };

  return (
    <main className="compress-page">
      <div className="compress-container">
        <div className="compress-heading">
          <span className="compress-tag">PDF TOOL</span>
          <h1>Add Page Numbers</h1>
          <p>
            Add customized page numbers to your PDF documents.
            Preview every page before downloading.
          </p>
        </div>

        {!file ? (
          <label className="compress-upload page-number-upload">
            <div className="compress-upload-icon">
              <Upload size={32} />
            </div>

            <h2>Upload your PDF</h2>
            <p>Select a PDF file to add page numbers.</p>

            <span className="compress-button">
              <Upload size={18} />
              Choose PDF
            </span>

            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleFileChange}
              hidden
            />

            <span className="compress-hint">
              Only PDF files are supported.
            </span>
          </label>
        ) : (
          <section className="compress-workspace">
            <div className="compress-file">
              <div className="compress-file-icon">
                <FileText size={26} />
              </div>

              <div className="compress-file-info">
                <strong>{file.name}</strong>
                <span>
                  {(file.size / 1024 / 1024).toFixed(2)} MB
                </span>
              </div>

              <CheckCircle color="var(--accent)" />
            </div>

            <div className="compress-options">
              <h2>
                <Hash
                  size={19}
                  style={{ verticalAlign: "middle" }}
                />{" "}
                Page Number Settings
              </h2>

              <div className="page-number-fields">
                <label className="page-number-field">
                  Position
                  <select
                    value={position}
                    onChange={(e) =>
                      updateSetting(setPosition, e.target.value)
                    }
                  >
                    <option value="top">Top</option>
                    <option value="bottom">Bottom</option>
                  </select>
                </label>

                <label className="page-number-field">
                  Alignment
                  <select
                    value={alignment}
                    onChange={(e) =>
                      updateSetting(setAlignment, e.target.value)
                    }
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </label>

                <label className="page-number-field">
                  Starting Number
                  <input
                    type="number"
                    min="1"
                    value={startNumber}
                    onChange={(e) =>
                      updateSetting(setStartNumber, e.target.value)
                    }
                  />
                </label>

                <label className="page-number-field">
                  Font Size
                  <input
                    type="number"
                    min="6"
                    max="40"
                    value={fontSize}
                    onChange={(e) =>
                      updateSetting(setFontSize, e.target.value)
                    }
                  />
                </label>
              </div>
            </div>

            <button
              className="compress-button compress-main-button"
              onClick={handlePreview}
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 className="spin" size={19} />
                  Generating Preview...
                </>
              ) : (
                <>
                  <Eye size={19} />
                  Preview PDF
                </>
              )}
            </button>

            {previewUrl && (
              <div className="page-number-preview">
                <div className="page-number-preview-heading">
                  <h2>
                    <Eye size={19} /> PDF Preview
                  </h2>
                  <span>All pages</span>
                </div>

                <iframe
                  src={`${previewUrl}#toolbar=1&navpanes=1&scrollbar=1`}
                  title="PDF Preview"
                  className="page-number-iframe"
                />

                <button
                  className="compress-button compress-download"
                  onClick={handleDownload}
                >
                  <Download size={19} />
                  Download Numbered PDF
                </button>
              </div>
            )}

            {error && (
              <div className="compress-error">
                <AlertCircle size={19} />
                {error}
              </div>
            )}

            <button
              className="compress-reset"
              onClick={handleReset}
            >
              <RefreshCw size={16} />
              Remove PDF and Start Again
            </button>
          </section>
        )}

        {error && !file && (
          <div className="compress-error">
            <AlertCircle size={19} />
            {error}
          </div>
        )}
      </div>

      <style jsx>{`
        .page-number-upload {
          display: block;
          cursor: pointer;
        }

        .page-number-fields {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 1rem;
          margin-top: 1.2rem;
        }

        .page-number-field {
          display: grid;
          gap: 0.5rem;
          font-weight: 600;
        }

        .page-number-field input,
        .page-number-field select {
          width: 100%;
          min-width: 0;
          padding: 0.8rem 1rem;
          border: 1px solid var(--line);
          border-radius: 12px;
          background: var(--bg);
          color: var(--text);
          font: inherit;
          outline: none;
        }

        .page-number-field input:focus,
        .page-number-field select:focus {
          border-color: var(--accent);
        }

        .page-number-preview {
          margin-top: 1.5rem;
          padding-top: 1.5rem;
          border-top: 1px solid var(--line);
        }

        .page-number-preview-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 1rem;
          margin-bottom: 1rem;
        }

        .page-number-preview-heading h2 {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          font-size: 1.2rem;
        }

        .page-number-preview-heading span {
          color: var(--muted);
          font-size: 0.85rem;
        }

        .page-number-iframe {
          display: block;
          width: 100%;
          height: 650px;
          border: 1px solid var(--line);
          border-radius: 14px;
          background: var(--bg);
        }

        @media (max-width: 600px) {
          .page-number-fields {
            grid-template-columns: 1fr;
          }

          .page-number-iframe {
            height: 480px;
          }
        }
      `}</style>
    </main>
  );
}
