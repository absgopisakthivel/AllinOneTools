
"use client";

import { useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";
import {
  Upload, Download, Type, Highlighter, Pencil,
  RotateCw, Image as ImageIcon, ZoomIn, ZoomOut,
  ChevronLeft, ChevronRight, Trash2, FileText,
  Square, Circle, X, Move
} from "lucide-react";
import styles from "./PDFEditor.module.css";

pdfjs.GlobalWorkerOptions.workerSrc =
  `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

export default function PDFEditor() {
  const [pdfBytes, setPdfBytes] = useState(null);
  const [pageCount, setPageCount] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(0.85);
  const [pageSize, setPageSize] = useState({ width: 612, height: 792 });

  const [objects, setObjects] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [text, setText] = useState("Your text here");
  const [fontSize, setFontSize] = useState(20);
  const [fileName, setFileName] = useState("document.pdf");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [rotations, setRotations] = useState({});

  const stageRef = useRef(null);
  const imageInputRef = useRef(null);
  const dragRef = useRef(null);

  const displayWidth = 680 * zoom;
  const displayHeight =
    displayWidth * pageSize.height / pageSize.width;

  const currentObjects = objects.filter(
    (item) => item.page === pageNumber
  );

  const selectedObject = objects.find(
    (item) => item.id === selectedId
  );

  useEffect(() => {
    if (!pdfBytes) return;

    let cancelled = false;

    async function getPageSize() {
      try {
        const doc = await PDFDocument.load(pdfBytes);
        const page = doc.getPage(pageNumber - 1);
        const size = page.getSize();

        if (!cancelled) {
          setPageSize(size);
        }
      } catch {
        if (!cancelled) {
          setMessage("Unable to read PDF page size.");
        }
      }
    }

    getPageSize();

    return () => {
      cancelled = true;
    };
  }, [pdfBytes, pageNumber]);

  const uploadPDF = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.type !== "application/pdf") {
      setMessage("Please select a PDF file.");
      event.target.value = "";
      return;
    }

    try {
      setBusy(true);
      setMessage("");

      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const doc = await PDFDocument.load(bytes);

      setPdfBytes(bytes);
      setPageCount(doc.getPageCount());
      setPageNumber(1);
      setFileName(file.name);
      setObjects([]);
      setSelectedId(null);
      setRotations({});
      setMessage("PDF uploaded successfully.");
    } catch (error) {
      setMessage("Unable to open this PDF: " + error.message);
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  };

  const addObject = (type, extra = {}) => {
    const id = `${Date.now()}-${Math.random()}`;

    const defaults = {
      text: { w: 0.42, h: 0.055 },
      rectangle: { w: 0.25, h: 0.12 },
      circle: { w: 0.16, h: 0.16 },
      line: { w: 0.3, h: 0.015 },
      highlight: { w: 0.35, h: 0.055 },
      image: { w: 0.25, h: 0.2 },
    };

    const size = defaults[type];

    const item = {
      id,
      type,
      page: pageNumber,
      x: (1 - size.w) / 2,
      y: 0.35,
      w: size.w,
      h: size.h,
      text: type === "text" ? text : "",
      fontSize: Number(fontSize) || 20,
      color: "#A9432A",
      ...extra,
    };

    setObjects((previous) => [...previous, item]);
    setSelectedId(id);
    setMessage(`${type} added. Drag it to move.`);
  };

  const addImage = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!["image/png", "image/jpeg"].includes(file.type)) {
      setMessage("Choose a PNG or JPG image.");
      event.target.value = "";
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      addObject("image", {
        imageData: reader.result,
        imageType: file.type,
      });
    };

    reader.onerror = () => setMessage("Unable to read image.");

    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const updateObject = (id, changes) => {
    setObjects((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, ...changes } : item
      )
    );
  };

  const startDrag = (event, item) => {
    event.preventDefault();
    event.stopPropagation();

    const stage = stageRef.current;
    if (!stage) return;

    const rect = stage.getBoundingClientRect();

    dragRef.current = {
      id: item.id,
      startX: event.clientX,
      startY: event.clientY,
      originalX: item.x,
      originalY: item.y,
      stageWidth: rect.width,
      stageHeight: rect.height,
    };

    setSelectedId(item.id);

    try {
      stage.setPointerCapture(event.pointerId);
    } catch {}
  };

  const moveObject = (event) => {
    const drag = dragRef.current;
    if (!drag) return;

    const dx = (event.clientX - drag.startX) / drag.stageWidth;
    const dy = (event.clientY - drag.startY) / drag.stageHeight;

    setObjects((previous) =>
      previous.map((item) => {
        if (item.id !== drag.id) return item;

        return {
          ...item,
          x: Math.max(0, Math.min(1 - item.w, drag.originalX + dx)),
          y: Math.max(0, Math.min(1 - item.h, drag.originalY + dy)),
        };
      })
    );
  };

  const stopDrag = () => {
    dragRef.current = null;
  };

  const deleteSelected = () => {
    if (!selectedId) return;

    setObjects((previous) =>
      previous.filter((item) => item.id !== selectedId)
    );

    setSelectedId(null);
    setMessage("Object deleted.");
  };

  const rotatePage = () => {
    setRotations((previous) => ({
      ...previous,
      [pageNumber]: ((previous[pageNumber] || 0) + 90) % 360,
    }));

    setMessage("Page rotation will be applied when saving.");
  };

  const savePDF = async () => {
    if (!pdfBytes || busy) return;

    try {
      setBusy(true);
      setMessage("Saving PDF...");

      const doc = await PDFDocument.load(pdfBytes);
      const font = await doc.embedFont(StandardFonts.Helvetica);

      for (const item of objects) {
        const page = doc.getPage(item.page - 1);
        const { width, height } = page.getSize();

        const x = item.x * width;
        const y = height - (item.y + item.h) * height;
        const w = item.w * width;
        const h = item.h * height;

        if (item.type === "text") {
          page.drawText(item.text || "", {
            x,
            y,
            size: Number(item.fontSize) || 20,
            font,
            color: rgb(0.66, 0.26, 0.16),
            maxWidth: w,
          });
        }

        if (item.type === "rectangle") {
          page.drawRectangle({
            x, y, width: w, height: h,
            borderColor: rgb(0.66, 0.26, 0.16),
            borderWidth: 2,
          });
        }

        if (item.type === "circle") {
          page.drawEllipse({
            x: x + w / 2,
            y: y + h / 2,
            xScale: w / 2,
            yScale: h / 2,
            borderColor: rgb(0.66, 0.26, 0.16),
            borderWidth: 2,
          });
        }

        if (item.type === "line") {
          page.drawLine({
            start: { x, y: y + h / 2 },
            end: { x: x + w, y: y + h / 2 },
            thickness: 3,
            color: rgb(0.66, 0.26, 0.16),
          });
        }

        if (item.type === "highlight") {
          page.drawRectangle({
            x, y, width: w, height: h,
            color: rgb(1, 0.85, 0.2),
            opacity: 0.4,
          });
        }

        if (item.type === "image" && item.imageData) {
          const base64 = item.imageData.split(",")[1];
          const binary = atob(base64);
          const imageBytes = Uint8Array.from(binary, (c) =>
            c.charCodeAt(0)
          );

          const image =
            item.imageType === "image/png"
              ? await doc.embedPng(imageBytes)
              : await doc.embedJpg(imageBytes);

          page.drawImage(image, { x, y, width: w, height: h });
        }
      }

      Object.entries(rotations).forEach(([number, angle]) => {
        if (angle) {
          doc.getPage(Number(number) - 1).setRotation(degrees(angle));
        }
      });

      const result = await doc.save();
      const blob = new Blob([result], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = `edited-${fileName.replace(/\.pdf$/i, "")}.pdf`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setMessage("Edited PDF downloaded successfully.");
    } catch (error) {
      setMessage("Save failed: " + error.message);
    } finally {
      setBusy(false);
    }
  };

  const closePDF = () => {
    setPdfBytes(null);
    setPageCount(0);
    setPageNumber(1);
    setObjects([]);
    setSelectedId(null);
    setRotations({});
    setMessage("");
  };

  return (
    <main className={styles.editorPage}>
      {!pdfBytes ? (
        <div className={styles.uploadScreen}>
          <div className={styles.uploadCard}>
            <div className={styles.uploadIcon}>
              <Upload size={38} />
            </div>
            <h1>PDF Editor</h1>
            <p>Upload a PDF to edit and customize your document.</p>

            <label className={styles.uploadButton}>
              <Upload size={18} />
              Select PDF File
              <input
                type="file"
                accept="application/pdf"
                hidden
                onChange={uploadPDF}
              />
            </label>
          </div>
        </div>
      ) : (
        <div className={styles.editorShell}>
          <header className={styles.topToolbar}>
            <div className={styles.modeGroup}>
              <span className={styles.modeButton}>✎ Annotate</span>
              <span className={styles.activeMode}>
                <Move size={14} /> Move objects
              </span>
            </div>

            <button className={styles.iconTool} title="Add text" onClick={() => addObject("text")}>
              <Type />
            </button>

            <button className={styles.iconTool} title="Highlight" onClick={() => addObject("highlight")}>
              <Highlighter />
            </button>

            <button className={styles.iconTool} title="Draw line" onClick={() => addObject("line")}>
              <Pencil />
            </button>

            <button className={styles.iconTool} title="Rectangle" onClick={() => addObject("rectangle")}>
              <Square />
            </button>

            <button className={styles.iconTool} title="Circle" onClick={() => addObject("circle")}>
              <Circle />
            </button>

            <button className={styles.iconTool} title="Insert image" onClick={() => imageInputRef.current?.click()}>
              <ImageIcon />
            </button>

            <input
              ref={imageInputRef}
              type="file"
              accept="image/png,image/jpeg"
              hidden
              onChange={addImage}
            />

            <button className={styles.iconTool} title="Rotate page" onClick={rotatePage}>
              <RotateCw />
            </button>

            <div className={styles.toolbarSpacer} />

            <button className={styles.saveTopButton} onClick={savePDF} disabled={busy}>
              <Download size={17} /> Save
            </button>
          </header>

          <div className={styles.editorBody}>
            <aside className={styles.thumbnailSidebar}>
              <div className={styles.sidebarHeading}>
                Pages <span>{pageCount}</span>
              </div>

              <div className={styles.thumbnailList}>
                {Array.from({ length: pageCount }, (_, index) => (
                  <button
                    key={index}
                    className={`${styles.thumbnailItem} ${pageNumber === index + 1 ? styles.selectedThumbnail : ""}`}
                    onClick={() => {
                      setPageNumber(index + 1);
                      setSelectedId(null);
                    }}
                  >
                    <Document file={{ data: pdfBytes }}>
                      <Page
                        pageNumber={index + 1}
                        width={105}
                        renderTextLayer={false}
                        renderAnnotationLayer={false}
                      />
                    </Document>
                    <span>{index + 1}</span>
                  </button>
                ))}
              </div>
            </aside>

            <section className={styles.documentWorkspace}>
              <div
                ref={stageRef}
                className={styles.pageStage}
                style={{
                  width: displayWidth,
                  height: displayHeight,
                }}
                onPointerMove={moveObject}
                onPointerUp={stopDrag}
                onPointerCancel={stopDrag}
                onClick={(event) => {
                  if (event.target === stageRef.current) {
                    setSelectedId(null);
                  }
                }}
              >
                <div className={styles.pdfPageLayer}>
                  <Document
                    file={{ data: pdfBytes }}
                    loading={<div className={styles.loadingState}>Loading PDF...</div>}
                    error={<div className={styles.loadingState}>Unable to display PDF.</div>}
                  >
                    <Page
                      pageNumber={pageNumber}
                      width={displayWidth}
                      renderTextLayer={false}
                      renderAnnotationLayer={false}
                    />
                  </Document>
                </div>

                <div className={styles.objectLayer}>
                  {currentObjects.map((item) => (
                    <div
                      key={item.id}
                      className={`${styles.movableObject} ${selectedId === item.id ? styles.selectedObject : ""}`}
                      style={{
                        left: `${item.x * 100}%`,
                        top: `${item.y * 100}%`,
                        width: `${item.w * 100}%`,
                        height: `${item.h * 100}%`,
                        fontSize: `${item.fontSize * displayWidth / pageSize.width}px`,
                      }}
                      onPointerDown={(event) => startDrag(event, item)}
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedId(item.id);
                      }}
                    >
                      {item.type === "text" && (
                        <div className={styles.textObject}>
                          {item.text}
                        </div>
                      )}

                      {item.type === "rectangle" && (
                        <div className={styles.rectangleShape} />
                      )}

                      {item.type === "circle" && (
                        <div className={styles.circleShape} />
                      )}

                      {item.type === "line" && (
                        <div className={styles.lineShape} />
                      )}

                      {item.type === "highlight" && (
                        <div className={styles.highlightShape} />
                      )}

                      {item.type === "image" && (
                        <img
                          src={item.imageData}
                          alt="Inserted image"
                          draggable="false"
                        />
                      )}

                      {selectedId === item.id && (
                        <span className={styles.moveHandle}>
                          <Move size={13} />
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className={styles.bottomControls}>
                <button
                  onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                  disabled={pageNumber === 1}
                >
                  <ChevronLeft />
                </button>

                <input
                  type="number"
                  min="1"
                  max={pageCount}
                  value={pageNumber}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (value >= 1 && value <= pageCount) {
                      setPageNumber(value);
                      setSelectedId(null);
                    }
                  }}
                />

                <span>/ {pageCount}</span>

                <button
                  onClick={() => setPageNumber((p) => Math.min(pageCount, p + 1))}
                  disabled={pageNumber === pageCount}
                >
                  <ChevronRight />
                </button>

                <button
                  onClick={() => setZoom((z) => Math.max(0.5, z - 0.1))}
                  disabled={zoom <= 0.5}
                >
                  <ZoomOut />
                </button>

                <span>{Math.round(zoom * 100)}%</span>

                <button
                  onClick={() => setZoom((z) => Math.min(1.5, z + 0.1))}
                  disabled={zoom >= 1.5}
                >
                  <ZoomIn />
                </button>
              </div>
            </section>

            <aside className={styles.propertiesSidebar}>
              <div className={styles.propertiesHeading}>
                <h2>Edit PDF</h2>
              </div>

              <div className={styles.propertiesContent}>
                <div className={styles.infoBox}>
                  <Move size={18} />
                  Select an object and drag it to move.
                </div>

                <h3 className={styles.currentPageTitle}>
                  Page {pageNumber}
                </h3>

                <div className={styles.toolGrid}>
                  <button onClick={() => addObject("text")}><Type /> Text</button>
                  <button onClick={() => addObject("highlight")}><Highlighter /> Highlight</button>
                  <button onClick={() => addObject("rectangle")}><Square /> Rectangle</button>
                  <button onClick={() => addObject("circle")}><Circle /> Circle</button>
                  <button onClick={() => addObject("line")}><Pencil /> Line</button>
                  <button onClick={() => imageInputRef.current?.click()}><ImageIcon /> Image</button>
                </div>

                {selectedObject && (
                  <div className={styles.editPanel}>
                    <h3>Selected: {selectedObject.type}</h3>

                    {selectedObject.type === "text" && (
                      <>
                        <label>Text content</label>
                        <textarea
                          rows={3}
                          value={selectedObject.text}
                          onChange={(event) =>
                            updateObject(selectedId, { text: event.target.value })
                          }
                        />

                        <label>Font size</label>
                        <input
                          type="number"
                          min="8"
                          max="72"
                          value={selectedObject.fontSize}
                          onChange={(event) =>
                            updateObject(selectedId, {
                              fontSize: Math.max(8, Math.min(72, Number(event.target.value))),
                            })
                          }
                        />
                      </>
                    )}

                    <button
                      className={styles.deleteButton}
                      onClick={deleteSelected}
                    >
                      <Trash2 size={17} /> Delete selected object
                    </button>
                  </div>
                )}

                <button className={styles.removePdfButton} onClick={closePDF}>
                  <X size={17} /> Close PDF
                </button>
              </div>

              <div className={styles.savePanel}>
                <button onClick={savePDF} disabled={busy}>
                  <Download size={18} />
                  {busy ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </aside>
          </div>

          {message && (
            <div className={styles.messageBar}>
              <span>{message}</span>
              <button onClick={() => setMessage("")}>
                <X size={16} />
              </button>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
