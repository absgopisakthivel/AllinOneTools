
"use client";

import { useRef, useState } from "react";
import {
  Upload,
  Download,
  Trash2,
  RefreshCw,
  FileArchive,
} from "lucide-react";
import { toPng } from "html-to-image";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { renderAsync } from "docx-preview";

export default function ImageConverter() {
  const inputRef = useRef(null);

  const [files, setFiles] = useState([]);
  const [results, setResults] = useState([]);
  const [format, setFormat] = useState("png");
  const [quality, setQuality] = useState(90);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  const acceptedFormats = [
    ".pdf",
    ".docx",
    ".xlsx",
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
  ];

  const addFiles = (selectedFiles) => {
    const validFiles = Array.from(selectedFiles).filter((file) => {
      const extension = file.name
        .substring(file.name.lastIndexOf("."))
        .toLowerCase();

      return acceptedFormats.includes(extension);
    });

    if (validFiles.length !== selectedFiles.length) {
      setError("Some files were skipped because their formats are not supported.");
    } else {
      setError("");
    }

    setFiles((previous) => [...previous, ...validFiles]);

    results.forEach((item) => URL.revokeObjectURL(item.url));
    setResults([]);
    setProgress("");
  };

  const removeFile = (index) => {
    setFiles((previous) => previous.filter((_, i) => i !== index));

    results.forEach((item) => URL.revokeObjectURL(item.url));
    setResults([]);
    setProgress("");
  };

  const getExtension = (filename) =>
    filename.substring(filename.lastIndexOf(".")).toLowerCase();

  const convertBlob = async (source, outputFormat) => {
    const image = new Image();

    const sourceUrl =
      typeof source === "string"
        ? source
        : URL.createObjectURL(source);

    try {
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () =>
          reject(new Error("Unable to load the image."));
        image.src = sourceUrl;
      });

      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;

      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("Unable to create image canvas.");
      }

      if (outputFormat === "jpg") {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
      }

      context.drawImage(image, 0, 0);

      const mimeType =
        outputFormat === "jpg"
          ? "image/jpeg"
          : `image/${outputFormat}`;

      return await new Promise((resolve, reject) => {
        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve(blob);
            } else {
              reject(new Error("Image conversion failed."));
            }
          },
          mimeType,
          quality / 100
        );
      });
    } finally {
      if (typeof source !== "string") {
        URL.revokeObjectURL(sourceUrl);
      }
    }
  };

  const captureElement = async (element) => {
    const dataUrl = await toPng(element, {
      pixelRatio: 2,
      cacheBust: true,
      backgroundColor: "#ffffff",
    });

    return convertBlob(dataUrl, format);
  };

  // PDF: Convert every page into a separate image.
  const convertPDF = async (file, output) => {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");

    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
      import.meta.url
    ).toString();

    const buffer = await file.arrayBuffer();

    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
    });

    const pdf = await loadingTask.promise;

    try {
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        setProgress(
          `Converting ${file.name} - Page ${pageNumber} of ${pdf.numPages}`
        );

        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 2 });

        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");

        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);

        await page.render({
          canvasContext: context,
          viewport,
        }).promise;

        const blob = await convertBlob(
          canvas.toDataURL("image/png"),
          format
        );

        output.push({
          name: `${file.name.replace(/\.pdf$/i, "")}_page_${pageNumber}.${format}`,
          blob,
          url: URL.createObjectURL(blob),
        });

        page.cleanup();
        canvas.width = 0;
        canvas.height = 0;
      }
    } finally {
      // Destroy the loading task, not the PDF document.
      await loadingTask.destroy();
    }
  };

  // Word: Render DOCX pages and convert them separately.
  const convertWord = async (file, output) => {
    const container = document.createElement("div");

    container.style.position = "fixed";
    container.style.left = "-10000px";
    container.style.top = "0";
    container.style.background = "#ffffff";
    container.style.width = "1000px";

    document.body.appendChild(container);

    try {
      setProgress(`Rendering Word document: ${file.name}`);

      await renderAsync(file, container, undefined, {
        className: "docx",
        inWrapper: true,
        breakPages: true,
        ignoreWidth: false,
        ignoreHeight: false,
      });

      const pages = container.querySelectorAll("section.docx");

      const pageElements =
        pages.length > 0 ? Array.from(pages) : [container];

      for (let i = 0; i < pageElements.length; i++) {
        setProgress(
          `Converting ${file.name} - Page ${i + 1} of ${pageElements.length}`
        );

        const blob = await captureElement(pageElements[i]);

        output.push({
          name: `${file.name.replace(/\.docx$/i, "")}_page_${i + 1}.${format}`,
          blob,
          url: URL.createObjectURL(blob),
        });
      }
    } finally {
      document.body.removeChild(container);
    }
  };

  // Excel: Convert every worksheet into a separate image.
  const convertExcel = async (file, output) => {
    const buffer = await file.arrayBuffer();

    const workbook = XLSX.read(buffer, {
      type: "array",
    });

    for (let i = 0; i < workbook.SheetNames.length; i++) {
      const sheetName = workbook.SheetNames[i];
      const sheet = workbook.Sheets[sheetName];

      setProgress(
        `Converting ${file.name} - Worksheet ${i + 1} of ${workbook.SheetNames.length}`
      );

      const container = document.createElement("div");

      container.style.position = "fixed";
      container.style.left = "-10000px";
      container.style.top = "0";
      container.style.background = "#ffffff";
      container.style.padding = "24px";
      container.style.width = "1000px";
      container.style.color = "#222222";
      container.style.fontFamily = "Arial, sans-serif";

      const heading = document.createElement("h3");
      heading.textContent = sheetName;
      heading.style.marginBottom = "16px";

      const tableContainer = document.createElement("div");
      tableContainer.innerHTML = XLSX.utils.sheet_to_html(sheet);

      const table = tableContainer.querySelector("table");

      if (table) {
        table.style.borderCollapse = "collapse";
        table.style.width = "100%";

        table.querySelectorAll("td, th").forEach((cell) => {
          cell.style.border = "1px solid #cccccc";
          cell.style.padding = "8px";
          cell.style.textAlign = "left";
          cell.style.color = "#222222";
        });
      }

      container.appendChild(heading);
      container.appendChild(tableContainer);
      document.body.appendChild(container);

      try {
        const blob = await captureElement(container);

        const safeSheetName = sheetName.replace(/[\\/:*?"<>|]/g, "_");

        output.push({
          name: `${file.name.replace(/\.xlsx$/i, "")}_${safeSheetName}.${format}`,
          blob,
          url: URL.createObjectURL(blob),
        });
      } finally {
        document.body.removeChild(container);
      }
    }
  };

  // Images: Convert JPG, PNG and WEBP.
  const convertImage = async (file, output) => {
    setProgress(`Converting image: ${file.name}`);

    const blob = await convertBlob(file, format);

    output.push({
      name: `${file.name.substring(0, file.name.lastIndexOf("."))}.${format}`,
      blob,
      url: URL.createObjectURL(blob),
    });
  };

  // Main conversion function.
  const startConversion = async () => {
    if (files.length === 0) {
      setError("Please upload at least one file.");
      return;
    }

    setLoading(true);
    setError("");
    setProgress("");

    results.forEach((item) => URL.revokeObjectURL(item.url));
    setResults([]);

    const output = [];

    try {
      for (const file of files) {
        const extension = getExtension(file.name);

        if (extension === ".pdf") {
          await convertPDF(file, output);
        } else if (extension === ".docx") {
          await convertWord(file, output);
        } else if (extension === ".xlsx") {
          await convertExcel(file, output);
        } else {
          await convertImage(file, output);
        }
      }

      setResults(output);
      setProgress("Conversion completed successfully!");
    } catch (err) {
      console.error("Conversion error:", err);

      output.forEach((item) => URL.revokeObjectURL(item.url));

      setError(
        err.message ||
          "Something went wrong while converting your files."
      );

      setProgress("");
    } finally {
      setLoading(false);
    }
  };

  // Download an individual image.
  const downloadImage = (item) => {
    const link = document.createElement("a");

    link.href = item.url;
    link.download = item.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  // Download all images in ZIP format.
  const downloadAll = async () => {
    if (results.length === 0) return;

    try {
      const zip = new JSZip();

      results.forEach((item) => {
        zip.file(item.name, item.blob);
      });

      const zipBlob = await zip.generateAsync({
        type: "blob",
      });

      const url = URL.createObjectURL(zipBlob);
      const link = document.createElement("a");

      link.href = url;
      link.download = "converted-images.zip";

      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      setError("Unable to create ZIP file.");
    }
  };

  // Clear uploaded files and converted images.
  const clearAll = () => {
    results.forEach((item) => URL.revokeObjectURL(item.url));

    setFiles([]);
    setResults([]);
    setError("");
    setProgress("");

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  const styles = {
    page: {
      maxWidth: "1100px",
      margin: "0 auto",
      padding: "32px 20px",
      color: "var(--foreground)",
    },

    heading: {
      fontSize: "30px",
      fontWeight: "700",
      marginBottom: "8px",
    },

    description: {
      color: "var(--muted-foreground, #777)",
      marginBottom: "28px",
      lineHeight: "1.6",
    },

    panel: {
      border: "1px solid var(--border, #ddd)",
      borderRadius: "14px",
      padding: "24px",
      marginBottom: "24px",
    },

    upload: {
      border: "2px dashed var(--border, #aaa)",
      borderRadius: "12px",
      padding: "42px 20px",
      textAlign: "center",
      cursor: "pointer",
    },

    button: {
      border: "none",
      borderRadius: "8px",
      padding: "12px 18px",
      background: "var(--primary, #2563eb)",
      color: "#ffffff",
      cursor: "pointer",
      fontWeight: "600",
    },

    secondaryButton: {
      border: "1px solid var(--border, #ccc)",
      borderRadius: "8px",
      padding: "10px 14px",
      background: "transparent",
      color: "inherit",
      cursor: "pointer",
    },

    select: {
      padding: "10px",
      borderRadius: "8px",
      border: "1px solid #777",
      background: "#30263a",
      color: "#ffffff",
    },
  };

  return (
    <div style={styles.page}>
      <h1 style={styles.heading}>Image Converter</h1>

      <p style={styles.description}>
        Convert PDF pages, Word documents, Excel worksheets and images
        into JPG, PNG or WEBP formats.
      </p>

      {/* File Upload */}
      <div style={styles.panel}>
        <div
          style={styles.upload}
          onClick={() => inputRef.current?.click()}
        >
          <Upload size={38} style={{ margin: "0 auto 12px" }} />

          <h3>Upload your files</h3>

          <p style={{ color: "#888", marginTop: "8px" }}>
            PDF, DOCX, XLSX, JPG, PNG and WEBP
          </p>

          <button type="button" style={styles.button}>
            Choose Files
          </button>

          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png,.webp"
            hidden
            onChange={(e) => addFiles(e.target.files)}
          />
        </div>

        {files.length > 0 && (
          <div style={{ marginTop: "24px" }}>
            <h3>Selected Files ({files.length})</h3>

            {files.map((file, index) => (
              <div
                key={`${file.name}-${index}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  padding: "12px",
                  borderBottom: "1px solid var(--border, #ddd)",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <strong style={{ overflowWrap: "anywhere" }}>
                    {file.name}
                  </strong>

                  <p style={{ fontSize: "13px", color: "#888" }}>
                    {(file.size / 1024 / 1024).toFixed(2)} MB
                  </p>
                </div>

                <button
                  type="button"
                  style={styles.secondaryButton}
                  onClick={() => removeFile(index)}
                  aria-label={`Remove ${file.name}`}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Conversion Settings */}
      <div style={styles.panel}>
        <h3 style={{ marginBottom: "18px" }}>
          Conversion Settings
        </h3>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "24px",
            alignItems: "center",
          }}
        >
          <div>
            <label
              htmlFor="output-format"
              style={{
                display: "block",
                marginBottom: "8px",
              }}
            >
              Output Format
            </label>

            <select
              id="output-format"
              style={styles.select}
              value={format}
              onChange={(e) => setFormat(e.target.value)}
            >
              <option value="png">PNG</option>
              <option value="jpg">JPG</option>
              <option value="webp">WEBP</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="quality"
              style={{
                display: "block",
                marginBottom: "8px",
              }}
            >
              Image Quality: {quality}%
            </label>

            <input
              id="quality"
              type="range"
              min="10"
              max="100"
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
            />
          </div>
        </div>

        <button
          type="button"
          style={{
            ...styles.button,
            marginTop: "24px",
            opacity: loading || files.length === 0 ? 0.6 : 1,
          }}
          onClick={startConversion}
          disabled={loading || files.length === 0}
        >
          {loading ? (
            <>
              <RefreshCw
                size={16}
                style={{
                  display: "inline",
                  marginRight: "8px",
                }}
              />
              Converting...
            </>
          ) : (
            "Convert Files"
          )}
        </button>

        {progress && (
          <p
            style={{
              marginTop: "16px",
              color: "#16a34a",
            }}
          >
            {progress}
          </p>
        )}

        {error && (
          <p
            style={{
              marginTop: "16px",
              color: "#dc2626",
            }}
          >
            {error}
          </p>
        )}
      </div>

      {/* Converted Images */}
      {results.length > 0 && (
        <div style={styles.panel}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "12px",
              marginBottom: "20px",
            }}
          >
            <div>
              <h2>Converted Images</h2>

              <p style={{ color: "#888", marginTop: "6px" }}>
                {results.length} image(s) created successfully.
              </p>
            </div>

            <div
              style={{
                display: "flex",
                gap: "10px",
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                style={styles.button}
                onClick={downloadAll}
              >
                <FileArchive
                  size={16}
                  style={{
                    display: "inline",
                    marginRight: "6px",
                  }}
                />
                Download ZIP
              </button>

              <button
                type="button"
                style={styles.secondaryButton}
                onClick={clearAll}
              >
                Clear All
              </button>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fill, minmax(210px, 1fr))",
              gap: "18px",
            }}
          >
            {results.map((item, index) => (
              <div
                key={`${item.name}-${index}`}
                style={{
                  border: "1px solid var(--border, #ddd)",
                  borderRadius: "10px",
                  padding: "12px",
                  minWidth: 0,
                }}
              >
                <img
                  src={item.url}
                  alt={item.name}
                  style={{
                    width: "100%",
                    height: "170px",
                    objectFit: "contain",
                    background: "#f5f5f5",
                    borderRadius: "8px",
                  }}
                />

                <p
                  style={{
                    fontSize: "13px",
                    margin: "12px 0",
                    overflowWrap: "anywhere",
                  }}
                >
                  {item.name}
                </p>

                <button
                  type="button"
                  style={{
                    ...styles.button,
                    width: "100%",
                  }}
                  onClick={() => downloadImage(item)}
                >
                  <Download
                    size={15}
                    style={{
                      display: "inline",
                      marginRight: "6px",
                    }}
                  />
                  Download
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
