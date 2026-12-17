"use client";

import { useEffect, useRef, useState } from "react";
import { PDFDocument } from "pdf-lib";
import {
  FileUp,
  FileText,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
} from "lucide-react";

const formatBytes = (bytes) => {
  if (bytes === 0) return "0 Bytes";

  const units = ["Bytes", "KB", "MB", "GB"];
  const index = Math.floor(Math.log(bytes) / Math.log(1024));

  return (
    (bytes / Math.pow(1024, index)).toFixed(2) +
    " " +
    units[index]
  );
};

export default function CompressPDF() {
  const inputRef = useRef(null);

  const [file, setFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!downloadUrl) return;

    return () => URL.revokeObjectURL(downloadUrl);
  }, [downloadUrl]);

  const clearResult = () => {
    setResult(null);
    setDownloadUrl("");
  };

  const handleFile = (selectedFile) => {
    if (!selectedFile) return;

    setError("");
    clearResult();

    if (!selectedFile.name.toLowerCase().endsWith(".pdf")) {
      setError("Please select a valid PDF file.");
      return;
    }

    if (selectedFile.size > 50 * 1024 * 1024) {
      setError("File size must be less than 50 MB.");
      return;
    }

    setFile(selectedFile);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);

    const droppedFile = event.dataTransfer.files[0];
    handleFile(droppedFile);
  };

  const compressPDF = async () => {
    if (!file) {
      setError("Please upload a PDF file first.");
      return;
    }

    setIsProcessing(true);
    setError("");
    clearResult();

    try {
      const fileBytes = await file.arrayBuffer();

      const header = new Uint8Array(fileBytes).slice(0, 5);
      const headerText = String.fromCharCode(...header);

      if (headerText !== "%PDF-") {
        throw new Error("The selected file is not a valid PDF.");
      }

      const pdfDoc = await PDFDocument.load(fileBytes);

      const compressedBytes = await pdfDoc.save({
        useObjectStreams: true,
      });

      const blob = new Blob([compressedBytes], {
        type: "application/pdf",
      });

      const url = URL.createObjectURL(blob);

      const originalSize = file.size;
      const compressedSize = blob.size;

      const reduction =
        ((originalSize - compressedSize) / originalSize) * 100;

      setDownloadUrl(url);

      setResult({
        originalSize,
        compressedSize,
        reduction,
        blob,
      });
    } catch (err) {
      setError(
        err.message || "Unable to process this PDF. Please try another file."
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const resetTool = () => {
    setFile(null);
    setError("");
    clearResult();

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  return (
    <main className="compress-page">
      <div className="compress-container">
        <div className="compress-heading">
          <span className="compress-tag">PDF TOOL</span>

          <h1>Compress PDF</h1>

          <p>
            Optimize your PDF document and check the file size
            before downloading.
          </p>
        </div>

        {!file ? (
          <div
            className={`compress-upload ${
              isDragging ? "drag-active" : ""
            }`}
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
          >
            <div className="compress-upload-icon">
              <FileUp size={36} />
            </div>

            <h2>Upload your PDF</h2>

            <p>Drag and drop your PDF file here</p>

            <button
              className="compress-button"
              onClick={() => inputRef.current?.click()}
              type="button"
            >
              Browse Files
            </button>

            <span className="compress-hint">
              Supported format: PDF · Maximum size: 50 MB
            </span>

            <input
              ref={inputRef}
              type="file"
              accept=".pdf,application/pdf"
              hidden
              onChange={(event) =>
                handleFile(event.target.files[0])
              }
            />
          </div>
        ) : (
          <div className="compress-workspace">
            <div className="compress-file">
              <div className="compress-file-icon">
                <FileText size={30} />
              </div>

              <div className="compress-file-info">
                <strong>{file.name}</strong>
                <span>{formatBytes(file.size)}</span>
              </div>

              <button
                className="compress-remove"
                onClick={resetTool}
                type="button"
                aria-label="Remove selected file"
              >
                <X size={20} />
              </button>
            </div>

            <div className="compress-options">
              <h2>Compression</h2>

              <div className="compress-option">
                <div>
                  <strong>PDF structure optimization</strong>
                  <p>
                    Re-save the PDF using optimized object streams.
                  </p>
                </div>

                <CheckCircle2 size={22} />
              </div>

              <p className="compress-note">
                Note: Embedded images are not recompressed by
                this method. Actual size reduction depends on
                the PDF structure.
              </p>
            </div>

            {!result && (
              <button
                className="compress-button compress-main-button"
                onClick={compressPDF}
                disabled={isProcessing}
                type="button"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="spin" size={19} />
                    Processing PDF...
                  </>
                ) : (
                  "Optimize PDF"
                )}
              </button>
            )}

            {result && (
              <div className="compress-result">
                <div className="compress-success">
                  <CheckCircle2 size={25} />

                  <div>
                    <strong>PDF processing completed!</strong>
                    <p>Your optimized PDF is ready.</p>
                  </div>
                </div>

                <div className="compress-stats">
                  <div>
                    <span>Original Size</span>
                    <strong>
                      {formatBytes(result.originalSize)}
                    </strong>
                  </div>

                  <div>
                    <span>New Size</span>
                    <strong>
                      {formatBytes(result.compressedSize)}
                    </strong>
                  </div>
                </div>

                <div className="compress-reduction">
                  {result.reduction > 0
                    ? `${result.reduction.toFixed(2)}% smaller`
                    : result.reduction < 0
                    ? `${Math.abs(result.reduction).toFixed(
                        2
                      )}% larger`
                    : "No change in file size"}
                </div>

                {result.reduction <= 0 && (
                  <p className="compress-note">
                    This PDF could not be reduced further using
                    basic structure optimization.
                  </p>
                )}

                <a
                  className="compress-button compress-download"
                  href={downloadUrl}
                  download={`optimized-${file.name}`}
                >
                  <Download size={19} />
                  Download PDF
                </a>

                <button
                  className="compress-reset"
                  onClick={resetTool}
                  type="button"
                >
                  <RefreshCw size={16} />
                  Compress another PDF
                </button>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="compress-error">
            <AlertCircle size={19} />
            {error}
          </div>
        )}
      </div>
    </main>
  );
}