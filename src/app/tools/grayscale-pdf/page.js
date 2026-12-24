"use client";

import { useEffect, useState } from "react";
import { PDFDocument } from "pdf-lib";
import {
  Upload,
  Download,
  FileText,
  RefreshCw,
  Contrast,
} from "lucide-react";

export default function GrayscalePDF() {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    return () => {
      if (downloadUrl) {
        URL.revokeObjectURL(downloadUrl);
      }
    };
  }, [downloadUrl]);

  const handleFile = (selectedFile) => {
    setError("");
    setDownloadUrl("");
    setProgress(0);

    if (!selectedFile) {
      setFile(null);
      return;
    }

    if (
      selectedFile.type !== "application/pdf" &&
      !selectedFile.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("Please upload a valid PDF file.");
      setFile(null);
      return;
    }

    setFile(selectedFile);
  };

  const convertToGrayscale = async () => {
    if (!file || loading) return;

    setLoading(true);
    setError("");
    setProgress(0);
    setDownloadUrl("");

    let pdf = null;

    try {
      const pdfjs = await import("pdfjs-dist");

      pdfjs.GlobalWorkerOptions.workerSrc =
        "/pdf.worker.min.mjs";

      const fileData = new Uint8Array(
        await file.arrayBuffer()
      );

      pdf = await pdfjs.getDocument({
        data: fileData,
      }).promise;

      const outputPDF = await PDFDocument.create();

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);

        const originalViewport = page.getViewport({
          scale: 1,
        });

        const renderViewport = page.getViewport({
          scale: 1.5,
        });

        const canvas = document.createElement("canvas");

        canvas.width = Math.ceil(renderViewport.width);
        canvas.height = Math.ceil(renderViewport.height);

        const context = canvas.getContext("2d");

        if (!context) {
          throw new Error("Canvas is not supported.");
        }

        await page.render({
          canvasContext: context,
          viewport: renderViewport,
          background: "#ffffff",
        }).promise;

        const imageData = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height
        );

        const pixels = imageData.data;

        for (let j = 0; j < pixels.length; j += 4) {
          const gray = Math.round(
            0.299 * pixels[j] +
              0.587 * pixels[j + 1] +
              0.114 * pixels[j + 2]
          );

          pixels[j] = gray;
          pixels[j + 1] = gray;
          pixels[j + 2] = gray;
        }

        context.putImageData(imageData, 0, 0);

        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/png")
        );

        if (!blob) {
          throw new Error("Failed to convert page.");
        }

        const imageBytes = new Uint8Array(
          await blob.arrayBuffer()
        );

        const image = await outputPDF.embedPng(
          imageBytes
        );

        const outputPage = outputPDF.addPage([
          originalViewport.width,
          originalViewport.height,
        ]);

        outputPage.drawImage(image, {
          x: 0,
          y: 0,
          width: originalViewport.width,
          height: originalViewport.height,
        });

        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();

        setProgress(
          Math.round((i / pdf.numPages) * 100)
        );
      }

      const result = await outputPDF.save();

      const blob = new Blob([result], {
        type: "application/pdf",
      });

      setDownloadUrl(URL.createObjectURL(blob));
    } catch (err) {
      console.error(err);

      setError(
        "Conversion failed. Please try a valid, unlocked PDF."
      );
    } finally {
      if (pdf) {
        await pdf.destroy();
      }

      setLoading(false);
    }
  };

  const resetTool = () => {
    setFile(null);
    setDownloadUrl("");
    setProgress(0);
    setError("");
  };

  const buttonStyle = {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "10px",
    width: "100%",
    padding: "14px",
    borderRadius: "10px",
    border: "none",
    cursor: "pointer",
    fontSize: "16px",
    fontWeight: "600",
  };

  return (
    <main
      style={{
        maxWidth: "800px",
        margin: "40px auto",
        padding: "24px",
      }}
    >
      <div
        style={{
          textAlign: "center",
          marginBottom: "32px",
        }}
      >
        <Contrast size={48} />

        <h1>Grayscale PDF</h1>

        <p>
          Convert your colorful PDF documents into
          black and white grayscale PDFs.
        </p>
      </div>

      <div
        style={{
          border: "2px dashed #888",
          borderRadius: "16px",
          padding: "40px 20px",
          textAlign: "center",
        }}
      >
        <Upload size={40} />

        <h2>Upload PDF File</h2>

        <p>Select a PDF from your device.</p>

        <input
          type="file"
          accept=".pdf,application/pdf"
          disabled={loading}
          onChange={(e) =>
            handleFile(e.target.files?.[0])
          }
        />
      </div>

      {file && (
        <div
          style={{
            marginTop: "24px",
            padding: "16px",
            border: "1px solid #888",
            borderRadius: "12px",
            display: "flex",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <FileText size={30} />

          <div>
            <strong>{file.name}</strong>

            <p style={{ margin: "4px 0" }}>
              {(file.size / 1024 / 1024).toFixed(2)} MB
            </p>
          </div>
        </div>
      )}

      {file && !downloadUrl && (
        <button
          style={{
            ...buttonStyle,
            marginTop: "24px",
            background: "#2563eb",
            color: "white",
            opacity: loading ? 0.7 : 1,
          }}
          disabled={loading}
          onClick={convertToGrayscale}
        >
          <Contrast size={20} />

          {loading
            ? `Converting... ${progress}%`
            : "Convert to Grayscale"}
        </button>
      )}

      {loading && (
        <div style={{ marginTop: "20px" }}>
          <progress
            value={progress}
            max="100"
            style={{ width: "100%" }}
          />

          <p>{progress}% completed</p>
        </div>
      )}

      {error && (
        <p
          style={{
            color: "#ef4444",
            marginTop: "20px",
          }}
        >
          {error}
        </p>
      )}

      {downloadUrl && (
        <div
          style={{
            marginTop: "24px",
            textAlign: "center",
          }}
        >
          <h2>Conversion Successful!</h2>

          <p>
            Your grayscale PDF is ready to download.
          </p>

          <a
            href={downloadUrl}
            download={`grayscale-${file.name}`}
            style={{
              ...buttonStyle,
              background: "#16a34a",
              color: "white",
              textDecoration: "none",
              boxSizing: "border-box",
            }}
          >
            <Download size={20} />

            Download Grayscale PDF
          </a>

          <button
            onClick={resetTool}
            style={{
              ...buttonStyle,
              marginTop: "12px",
              background: "#64748b",
              color: "white",
            }}
          >
            <RefreshCw size={20} />

            Convert Another PDF
          </button>
        </div>
      )}
    </main>
  );
}
