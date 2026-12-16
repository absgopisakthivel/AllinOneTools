
"use client";

import { useEffect, useRef, useState } from "react";
import { PDFDocument, degrees } from "pdf-lib";
import {
  Upload, X, RotateCw, ArrowUp, ArrowDown,
  FileText, Download, Trash2, LoaderCircle
} from "lucide-react";

export default function PDFConverter() {
  const [images, setImages] = useState([]);
  const [pageSize, setPageSize] = useState("A4");
  const [orientation, setOrientation] = useState("portrait");
  const [margin, setMargin] = useState(20);
  const [quality, setQuality] = useState("high");
  const [pdfName, setPdfName] = useState("Image-to-PDF");
  const [preview, setPreview] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fileSize, setFileSize] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);
  const getImageDimensions = async (file) => {
  const image = await createImageBitmap(file);

  const dimensions = {
    width: image.width,
    height: image.height
  };

  image.close();
  return dimensions;
};

const formatFileSize = (bytes) => {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024)
    return (bytes / 1024).toFixed(2) + " KB";

  return (bytes / (1024 * 1024)).toFixed(2) + " MB";
};
  const addImages = async (files) => {
    setError("");

    const valid = Array.from(files).filter(file =>
      ["image/jpeg", "image/png", "image/webp"].includes(file.type)
    );

    if (valid.length !== files.length) {
      setError("Only JPG, PNG and WEBP images are supported.");
    }

    const existing = new Set(
      await Promise.all(images.map(async img => {
        const buffer = await img.file.arrayBuffer();
        const hash = await crypto.subtle.digest("SHA-256", buffer);
        return Array.from(new Uint8Array(hash)).join(",");
      }))
    );

    const newImages = [];

    for (const file of valid) {
      const buffer = await file.arrayBuffer();
      const hash = await crypto.subtle.digest("SHA-256", buffer);
      const key = Array.from(new Uint8Array(hash)).join(",");

      if (existing.has(key)) {
        setError("Duplicate images were skipped.");
        continue;
      }

      existing.add(key);

      const dimensions = await getImageDimensions(file);

newImages.push({
  id: crypto.randomUUID(),
  file,
  url: URL.createObjectURL(file),
  rotation: 0,
  width: dimensions.width,
  height: dimensions.height,
  size: file.size
});
    }

    setImages(prev => [...prev, ...newImages]);
    setPreview("");
  };

  const removeImage = (id) => {
    setImages(prev => {
      const selected = prev.find(img => img.id === id);

      if (selected) URL.revokeObjectURL(selected.url);

      return prev.filter(img => img.id !== id);
    });

    setPreview("");
  };

  const rotateImage = (id) => {
    setImages(prev => prev.map(img =>
      img.id === id
        ? { ...img, rotation: (img.rotation + 90) % 360 }
        : img
    ));

    setPreview("");
  };

  const moveImage = (index, direction) => {
    const updated = [...images];
    const target = index + direction;

    if (target < 0 || target >= updated.length) return;

    [updated[index], updated[target]] =
      [updated[target], updated[index]];

    setImages(updated);
    setPreview("");
  };

  const getImageBytes = async (img) => {
    const { file } = img;

    if (file.type === "image/jpeg" || file.type === "image/png") {
      return {
        bytes: await file.arrayBuffer(),
        type: file.type
      };
    }

    const image = new Image();
    image.src = img.url;

    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
    });

    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;

    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);

    const blob = await new Promise(resolve =>
      canvas.toBlob(
        resolve,
        "image/jpeg",
        quality === "small" ? 0.55 :
        quality === "medium" ? 0.75 : 0.95
      )
    );

    if (!blob) {
      throw new Error("Image conversion failed.");
    }

    return {
      bytes: await blob.arrayBuffer(),
      type: "image/jpeg"
    };
  };

  const generatePDF = async () => {
    if (!images.length) {
      setError("Please upload at least one image.");
      return;
    }

    if (!pdfName.trim()) {
      setError("Please enter a PDF file name.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const pdf = await PDFDocument.create();

      const sizes = {
        A4: [595.28, 841.89],
        A3: [841.89, 1190.55],
        Letter: [612, 792]
      };

      let [pageWidth, pageHeight] = sizes[pageSize];

      if (orientation === "landscape") {
        [pageWidth, pageHeight] = [pageHeight, pageWidth];
      }

      for (const img of images) {
        const { bytes, type } = await getImageBytes(img);

        const embedded = type === "image/png"
          ? await pdf.embedPng(bytes)
          : await pdf.embedJpg(bytes);

        const page = pdf.addPage([pageWidth, pageHeight]);

        const padding = margin * 2.83465;
        const availableWidth = pageWidth - padding * 2;
        const availableHeight = pageHeight - padding * 2;

        const rotated = img.rotation % 180 !== 0;

        const imageWidth = rotated
          ? embedded.height
          : embedded.width;

        const imageHeight = rotated
          ? embedded.width
          : embedded.height;

        const scale = Math.min(
          availableWidth / imageWidth,
          availableHeight / imageHeight
        );

        const width = imageWidth * scale;
        const height = imageHeight * scale;

        page.drawImage(embedded, {
          x: (pageWidth - width) / 2,
          y: (pageHeight - height) / 2,
          width,
          height,
          rotate: degrees(img.rotation)
        });
      }

      const pdfBytes = await pdf.save();

      const blob = new Blob([pdfBytes], {
        type: "application/pdf"
      });

      setFileSize((blob.size / 1024).toFixed(2) + " KB");

      setPreview(URL.createObjectURL(blob));

    } catch (err) {
      console.error(err);
      setError("Unable to generate PDF. Please check your images.");
    } finally {
      setLoading(false);
    }
  };

  const downloadPDF = () => {
    if (!preview) return;

    const safeName = pdfName.trim()
      .replace(/\.pdf$/i, "")
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "-")
      .replace(/[. ]+$/g, "");

    if (!safeName) {
      setError("Please enter a valid PDF file name.");
      return;
    }

    const link = document.createElement("a");

    link.href = preview;
    link.download = `${safeName}.pdf`;

    link.click();
  };

  const styles = {
    container: {
      maxWidth: "1200px",
      margin: "40px auto",
      padding: "24px",
      color: "var(--foreground)"
    },

    panel: {
      background: "var(--card, rgba(255,255,255,0.04))",
      border: "1px solid var(--border, rgba(255,255,255,0.12))",
      borderRadius: "16px",
      padding: "22px",
      marginBottom: "22px"
    },

    button: {
      border: "none",
      borderRadius: "9px",
      padding: "11px 18px",
      cursor: "pointer",
      background: "linear-gradient(110deg,#f47759,#f8a15d)",
      color: "#24152b",
      fontWeight: "700"
    },

    secondary: {
      background: "rgba(255,255,255,0.08)",
      color: "inherit",
      border: "1px solid rgba(255,255,255,0.15)",
      borderRadius: "8px",
      padding: "8px 11px",
      cursor: "pointer"
    },

    input: {
      width: "100%",
      padding: "10px",
      borderRadius: "8px",
      background: "rgba(255,255,255,0.06)",
      color: "inherit",
      border: "1px solid rgba(255,255,255,0.15)",
      marginTop: "8px"
    }
  };

  return (
    <main style={styles.container}>

      <div style={{ marginBottom: 28 }}>
        <p style={{ color: "#f49a64", fontWeight: 700 }}>
          PDF TOOLS / IMAGE CONVERTER
        </p>

        <h1 style={{ fontSize: "clamp(28px,4vw,40px)" }}>
          Image to PDF Converter
        </h1>

        <p style={{ opacity: 0.7 }}>
          Convert multiple images into a professional PDF.
          Preview your document before downloading.
        </p>
      </div>

      {/* IMAGE UPLOAD */}

      <section style={styles.panel}>
        <h2>1. Upload Images</h2>

        <div
          onClick={() => inputRef.current.click()}
          onDragOver={e => e.preventDefault()}
          onDrop={e => {
            e.preventDefault();
            addImages(e.dataTransfer.files);
          }}
          style={{
            border: "2px dashed #e88b68",
            borderRadius: 14,
            padding: "40px 15px",
            textAlign: "center",
            cursor: "pointer"
          }}
        >
          <Upload size={35} color="#f49a64" />

          <h3>Click or drag images here</h3>

          <p style={{ opacity: 0.65 }}>
            JPG, PNG and WEBP supported
          </p>

          <button style={styles.button}>
            Choose Images
          </button>

          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            hidden
            onChange={e => {
              addImages(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {error && (
          <p role="alert" style={{ color: "#ff7777", marginTop: 12 }}>
            {error}
          </p>
        )}

        {images.length > 0 && (
          <>
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
              margin: "20px 0"
            }}>
              <h3>{images.length} Images Selected</h3>

              <button
                style={styles.secondary}
                onClick={() => {
                  images.forEach(img => URL.revokeObjectURL(img.url));
                  setImages([]);
                  setPreview("");
                  setError("");
                }}
              >
                <Trash2 size={15} /> Clear All
              </button>
            </div>

            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))",
              gap: 15
            }}>
              {images.map((img, index) => (
                <div key={img.id} style={{
                  border: "1px solid rgba(255,255,255,0.15)",
                  borderRadius: 12,
                  padding: 10
                }}>
                  <div style={{
                    height: 130,
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    overflow: "hidden"
                  }}>
                    <img
                      src={img.url}
                      alt={img.file.name}
                      style={{
                        maxWidth: "100%",
                        maxHeight: "100%",
                        transform: `rotate(${img.rotation}deg)`,
                        objectFit: "contain"
                      }}
                    />
                  </div>

                  <p style={{
  fontSize: 12,
  overflowWrap: "anywhere",
  marginBottom: 6
}}>
  {index + 1}. {img.file.name}
</p>

<div style={{
  fontSize: 11,
  opacity: 0.7,
  lineHeight: 1.7
}}>
  <p>Dimensions: {img.width} × {img.height} px</p>
  <p>File Size: {formatFileSize(img.size)}</p>
</div>

                  <div style={{
                    display: "flex",
                    gap: 5,
                    justifyContent: "center",
                    flexWrap: "wrap"
                  }}>
                    <button
                      style={styles.secondary}
                      onClick={() => moveImage(index, -1)}
                      aria-label="Move image up"
                    >
                      <ArrowUp size={15} />
                    </button>

                    <button
                      style={styles.secondary}
                      onClick={() => moveImage(index, 1)}
                      aria-label="Move image down"
                    >
                      <ArrowDown size={15} />
                    </button>

                    <button
                      style={styles.secondary}
                      onClick={() => rotateImage(img.id)}
                      aria-label="Rotate image"
                    >
                      <RotateCw size={15} />
                    </button>

                    <button
                      style={styles.secondary}
                      onClick={() => removeImage(img.id)}
                      aria-label="Remove image"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* PDF SETTINGS */}

      <section style={styles.panel}>
        <h2>2. PDF Settings</h2>

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))",
          gap: 18,
          marginTop: 18
        }}>
          <label>
            Page Size

            <select
              style={styles.input}
              value={pageSize}
              onChange={e => {
                setPageSize(e.target.value);
                setPreview("");
              }}
            >
              <option value="A4">A4</option>
              <option value="A3">A3</option>
              <option value="Letter">Letter</option>
            </select>
          </label>

          <label>
            Orientation

            <select
              style={styles.input}
              value={orientation}
              onChange={e => {
                setOrientation(e.target.value);
                setPreview("");
              }}
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </label>

          <label>
            Margins (mm)

            <input
              style={styles.input}
              type="number"
              min="0"
              max="50"
              value={margin}
              onChange={e => {
                setMargin(Math.max(
                  0,
                  Math.min(50, Number(e.target.value))
                ));
                setPreview("");
              }}
            />
          </label>

          <label>
            Image Quality

            <select
              style={styles.input}
              value={quality}
              onChange={e => {
                setQuality(e.target.value);
                setPreview("");
              }}
            >
              <option value="high">High</option>
              <option value="medium">Balanced</option>
              <option value="small">Small File</option>
            </select>
          </label>
        </div>

        {/* CUSTOM PDF NAME */}

        <div style={{ marginTop: 22 }}>
          <label htmlFor="pdfName">
            <strong>PDF File Name</strong>
          </label>

          <input
            id="pdfName"
            type="text"
            style={styles.input}
            value={pdfName}
            onChange={e => {
              setPdfName(e.target.value);
              setError("");
            }}
            placeholder="Enter your PDF file name"
            maxLength={100}
          />

          <p style={{
            fontSize: 12,
            opacity: 0.65,
            marginTop: 7
          }}>
            Your PDF will be downloaded as:{" "}
            <strong>
              {pdfName.trim() || "Your-File-Name"}
              .pdf
            </strong>
          </p>
        </div>

        <button
          style={{
            ...styles.button,
            marginTop: 22,
            opacity: loading || !images.length ? 0.6 : 1
          }}
          onClick={generatePDF}
          disabled={loading || !images.length}
        >
          {loading ? (
            <>
              <LoaderCircle size={16} />
              Generating...
            </>
          ) : (
            <>
              <FileText size={16} />
              Generate PDF
            </>
          )}
        </button>
      </section>

      {/* PDF PREVIEW */}

      {preview && (
        <section style={styles.panel}>
          <h2>3. PDF Preview</h2>

          <p style={{ opacity: 0.7 }}>
            Your PDF is ready. Review it before downloading.
          </p>

          <p>
            File Name: <strong>{pdfName.trim()}.pdf</strong>
          </p>

          <p>
            File Size: <strong>{fileSize}</strong>
          </p>

          <iframe
            title="Generated PDF Preview"
            src={preview}
            style={{
              width: "100%",
              height: "650px",
              border: "1px solid rgba(255,255,255,0.2)",
              borderRadius: 10,
              background: "#fff"
            }}
          />

          <button
            style={{
              ...styles.button,
              marginTop: 18
            }}
            onClick={downloadPDF}
          >
            <Download size={17} />
            Download PDF
          </button>
        </section>
      )}

    </main>
  );
}
