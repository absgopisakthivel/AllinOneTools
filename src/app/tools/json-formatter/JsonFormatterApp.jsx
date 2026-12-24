"use client";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Braces,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FolderTree,
  Gauge,
  GitCompareArrows,
  Minimize2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import {
  DEFAULT_SAMPLE_JSON,
  formatBytes,
  formatJson,
  getUtf8Bytes,
  minifyJson,
  validateJson,
} from "./jsonUtils";
import { copyText, downloadJsonFile, JsonErrorDetails, StatusBanner } from "./sharedUi";
import JsonTreeViewer from "./JsonTreeViewer";
import JsonDiffPanel from "./JsonDiffPanel";
import { ApiAnalyzerPanel, QualityCheckerPanel, SizeStructurePanel } from "./JsonAnalyzerPanels";
import JsonGeneratorPanel from "./JsonGeneratorPanel";
import s from "./JsonFormatter.module.css";

const TABS = [
  { id: "formatter", label: "Format & Minify", Icon: Braces },
  { id: "validator", label: "Validator", Icon: CheckCircle2 },
  { id: "tree", label: "Tree Viewer", Icon: FolderTree },
  { id: "diff", label: "Diff Checker", Icon: GitCompareArrows },
  { id: "api-analyzer", label: "API Analyzer", Icon: Activity },
  { id: "quality", label: "Quality Checker", Icon: ShieldCheck },
  { id: "size", label: "Size & Structure", Icon: Gauge },
  { id: "generator", label: "Test Generator", Icon: Wand2 },
];

export default function JsonFormatterApp() {
  const [activeTab, setActiveTab] = useState("formatter");
  const [jsonInput, setJsonInput] = useState(DEFAULT_SAMPLE_JSON);
  const [outputJson, setOutputJson] = useState(() => JSON.stringify(JSON.parse(DEFAULT_SAMPLE_JSON), null, 2));
  const [indent, setIndent] = useState(2);
  const [formatFeedback, setFormatFeedback] = useState(null);
  const [copiedOutput, setCopiedOutput] = useState(false);

  const tabRefs = useRef([]);

  const validationResult = useMemo(() => validateJson(jsonInput), [jsonInput]);

  const handleTabKeyDown = (e, index) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = (index + 1) % TABS.length;
      setActiveTab(TABS[next].id);
      tabRefs.current[next]?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = (index - 1 + TABS.length) % TABS.length;
      setActiveTab(TABS[prev].id);
      tabRefs.current[prev]?.focus();
    }
  };

  const handleFormat = (spaces = indent) => {
    const res = formatJson(jsonInput, spaces);
    if (!res.valid) {
      setOutputJson("");
      setFormatFeedback({ kind: "error", result: res });
      return;
    }
    setOutputJson(res.output);
    setFormatFeedback({
      kind: "success",
      message: `Formatted valid JSON with ${spaces}-space indentation (${formatBytes(getUtf8Bytes(res.output))}).`,
    });
  };

  const handleMinify = () => {
    const res = minifyJson(jsonInput);
    if (!res.valid) {
      setOutputJson("");
      setFormatFeedback({ kind: "error", result: res });
      return;
    }
    setOutputJson(res.output);
    setFormatFeedback({
      kind: "success",
      message: `Minified valid JSON (${formatBytes(getUtf8Bytes(res.output))}).`,
    });
  };

  const handleClear = () => {
    setJsonInput("");
    setOutputJson("");
    setFormatFeedback(null);
  };

  const handleReset = () => {
    setIndent(2);
    setJsonInput(DEFAULT_SAMPLE_JSON);
    setOutputJson(JSON.stringify(JSON.parse(DEFAULT_SAMPLE_JSON), null, 2));
    setFormatFeedback(null);
  };

  const handleCopyOutput = async () => {
    if (!outputJson) return;
    const ok = await copyText(outputJson);
    if (ok) {
      setCopiedOutput(true);
      setTimeout(() => setCopiedOutput(false), 1600);
    }
  };

  const handleDownloadOutput = () => {
    if (!outputJson) return;
    downloadJsonFile(outputJson, "formatted.json");
  };

  const handleIndentChange = (spaces) => {
    setIndent(spaces);
    const res = formatJson(jsonInput, spaces);
    if (res.valid) {
      setOutputJson(res.output);
      setFormatFeedback({
        kind: "success",
        message: `Updated indentation to ${spaces} spaces.`,
      });
    }
  };

  const handleUseGenerated = (generatedText) => {
    setJsonInput(generatedText);
    const res = formatJson(generatedText, indent);
    if (res.valid) {
      setOutputJson(res.output);
      setFormatFeedback({
        kind: "success",
        message: "Loaded generated test data into the editor.",
      });
    }
    setActiveTab("formatter");
  };

  return (
    <div className={`wrap ${s.workspace}`}>
      <header className={s.header}>
        <Link href="/tools" className={s.breadcrumb}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back to All Tools
        </Link>
        <h1 className={s.title}>Advanced JSON Formatter</h1>
        <p className={s.subtitle}>
          Format, minify, validate, inspect trees, compare diffs, analyze API responses, check data quality, measure structure size, and generate test JSON — all locally in your browser.
        </p>
      </header>

      <div className={s.tabsWrap}>
        <div className={s.tabs} role="tablist" aria-label="Advanced JSON Formatter Features">
          {TABS.map(({ id, label, Icon }, idx) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`tab-${id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`panel-${id}`}
                tabIndex={selected ? 0 : -1}
                className={s.tab}
                onClick={() => setActiveTab(id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
              >
                <Icon size={17} className={s.tabIcon} aria-hidden="true" />
                <span className={s.tabText}>{`${idx + 1}. ${label}`}</span>
              </button>
            );
          })}
        </div>
      </div>

      <section id={`panel-${activeTab}`} role="tabpanel" aria-labelledby={`tab-${activeTab}`}>
        {activeTab === "formatter" && (
          <div className={s.panel}>
            <div className={s.panelHead}>
              <div>
                <h2 className={s.panelTitle}>JSON Beautifier & Minifier</h2>
                <p className={s.panelDesc}>
                  Paste JSON to beautify with 2-space or 4-space indentation, or minify to strip whitespace.
                </p>
              </div>
              <div className={s.segmented} role="group" aria-label="Indentation size">
                <button
                  type="button"
                  aria-pressed={indent === 2}
                  onClick={() => handleIndentChange(2)}
                >
                  2 Spaces
                </button>
                <button
                  type="button"
                  aria-pressed={indent === 4}
                  onClick={() => handleIndentChange(4)}
                >
                  4 Spaces
                </button>
              </div>
            </div>

            <div className={s.toolbar}>
              <button type="button" className={s.btnPrimary} onClick={() => handleFormat(indent)}>
                <Sparkles size={16} aria-hidden="true" />
                Format
              </button>
              <button type="button" className={s.btnSecondary} onClick={handleMinify}>
                <Minimize2 size={16} aria-hidden="true" />
                Minify
              </button>
              <button type="button" className={s.btnSecondary} onClick={handleReset}>
                <RotateCcw size={15} aria-hidden="true" />
                Reset
              </button>
              <button type="button" className={s.btnGhost} onClick={handleClear}>
                <Trash2 size={15} aria-hidden="true" />
                Clear
              </button>
              <span className={s.toolbarSpacer} />
              <button
                type="button"
                className={s.btnSecondary}
                onClick={handleCopyOutput}
                disabled={!outputJson}
              >
                {copiedOutput ? <Check size={15} /> : <Copy size={15} />}
                {copiedOutput ? "Copied" : "Copy Output"}
              </button>
              <button
                type="button"
                className={s.btnSecondary}
                onClick={handleDownloadOutput}
                disabled={!outputJson}
              >
                <Download size={15} aria-hidden="true" />
                Download
              </button>
            </div>

            {formatFeedback?.kind === "success" && (
              <StatusBanner variant="success" title="Success">
                {formatFeedback.message}
              </StatusBanner>
            )}
            {formatFeedback?.kind === "error" && (
              <JsonErrorDetails result={formatFeedback.result} label="Cannot format invalid JSON" />
            )}

            <div className={s.editorGrid}>
              <div className={s.editorCol}>
                <div className={s.editorLabelRow}>
                  <label htmlFor="json-formatter-input" className={s.editorLabel}>
                    JSON Input
                  </label>
                  <span className={s.metaPill}>
                    {`${jsonInput.length.toLocaleString()} chars • ${getUtf8Bytes(jsonInput).toLocaleString()} B`}
                  </span>
                </div>
                <textarea
                  id="json-formatter-input"
                  className={s.textarea}
                  value={jsonInput}
                  onChange={(e) => {
                    setJsonInput(e.target.value);
                    setFormatFeedback(null);
                  }}
                  placeholder="Paste or type your JSON here..."
                  spellCheck={false}
                />
              </div>

              <div className={s.editorCol}>
                <div className={s.editorLabelRow}>
                  <label htmlFor="json-formatter-output" className={s.editorLabel}>
                    Formatted / Minified Output
                  </label>
                  <span className={s.metaPill}>
                    {`${outputJson.length.toLocaleString()} chars • ${getUtf8Bytes(outputJson).toLocaleString()} B`}
                  </span>
                </div>
                <textarea
                  id="json-formatter-output"
                  className={s.textarea}
                  value={outputJson}
                  readOnly
                  placeholder="Formatted or minified JSON output will appear here..."
                  spellCheck={false}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "validator" && (
          <div className={s.panel}>
            <div className={s.panelHead}>
              <div>
                <h2 className={s.panelTitle}>JSON Validator</h2>
                <p className={s.panelDesc}>
                  Verify JSON syntax with line and column diagnostics for common mistakes like trailing commas, missing commas, and missing quotes.
                </p>
              </div>
            </div>

            <div className={s.toolbar}>
              <button
                type="button"
                className={s.btnSecondary}
                onClick={() => setJsonInput(DEFAULT_SAMPLE_JSON)}
              >
                <RotateCcw size={15} aria-hidden="true" />
                Load Valid Sample
              </button>
              <button
                type="button"
                className={s.btnSecondary}
                onClick={() =>
                  setJsonInput(`{\n  name: "Missing quotes",\n  "items": [1 2, 3,],\n}`)
                }
              >
                <Sparkles size={15} aria-hidden="true" />
                Load Common Mistakes Sample
              </button>
              <button type="button" className={s.btnGhost} onClick={() => setJsonInput("")}>
                <Trash2 size={15} aria-hidden="true" />
                Clear
              </button>
              <span className={s.toolbarSpacer} />
              <span className={s.metaPill}>
                {validationResult.valid ? "Syntax: Valid" : validationResult.empty ? "Empty" : "Syntax: Invalid"}
              </span>
            </div>

            {validationResult.valid ? (
              <StatusBanner variant="success" title="Valid JSON">
                {`Syntax is valid. Root type is ${validationResult.rootType} (${validationResult.topCount} top-level ${
                  validationResult.rootType === "array" ? "items" : "keys"
                }, ${formatBytes(validationResult.bytes)}).`}
              </StatusBanner>
            ) : (
              <JsonErrorDetails result={validationResult} label="Invalid JSON Detected" />
            )}

            <div className={s.editorCol}>
              <div className={s.editorLabelRow}>
                <label htmlFor="json-validator-input" className={s.editorLabel}>
                  JSON Input to Validate
                </label>
                <span className={s.metaPill}>{`${jsonInput.split(/\r\n|\r|\n/).length} lines`}</span>
              </div>
              <textarea
                id="json-validator-input"
                className={s.textarea}
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                placeholder="Paste JSON here to validate syntax..."
                spellCheck={false}
              />
            </div>
          </div>
        )}

        {activeTab === "tree" && (
          <JsonTreeViewer
            rawJson={jsonInput}
            onBackToEditor={() => setActiveTab("formatter")}
          />
        )}

        {activeTab === "diff" && <JsonDiffPanel />}

        {activeTab === "api-analyzer" && (
          <ApiAnalyzerPanel rawJson={jsonInput} onChangeJson={setJsonInput} />
        )}

        {activeTab === "quality" && (
          <QualityCheckerPanel rawJson={jsonInput} onChangeJson={setJsonInput} />
        )}

        {activeTab === "size" && (
          <SizeStructurePanel rawJson={jsonInput} onChangeJson={setJsonInput} />
        )}

        {activeTab === "generator" && (
          <JsonGeneratorPanel onSendToFormatter={handleUseGenerated} />
        )}
      </section>
    </div>
  );
}
