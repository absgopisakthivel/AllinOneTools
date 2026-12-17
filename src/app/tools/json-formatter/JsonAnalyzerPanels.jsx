"use client";
import { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  FileCode2,
  Gauge,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  analyzeApiResponse,
  analyzeJsonSizeAndStructure,
  checkDataQuality,
  DEFAULT_QUALITY_REFERENCE,
  DEFAULT_SAMPLE_JSON,
  formatBytes,
  formatJson,
} from "./jsonUtils";
import { copyText, JsonErrorDetails, StatusBanner } from "./sharedUi";
import s from "./JsonFormatter.module.css";

const SAMPLE_API_RESPONSE = `{
  "status": "ok",
  "requestId": "550e8400-e29b-41d4-a716-446655440000",
  "timestamp": "2026-12-15T08:45:00Z",
  "pagination": {
    "page": 1,
    "perPage": 2,
    "total": 2
  },
  "data": [
    {
      "id": 1,
      "name": "Maya Lin",
      "email": "maya@example.com",
      "avatarUrl": "https://cdn.example.com/u/1.png",
      "bio": "",
      "notes": null,
      "tags": ["pro", "verified"]
    },
    {
      "id": 2,
      "name": "Noah Brooks",
      "avatarUrl": "",
      "tags": []
    }
  ],
  "warnings": {}
}`;

function JsonInputToolbar({ rawJson, onChangeJson, sampleJson, sampleLabel, onLoadSample }) {
  return (
    <div className={s.toolbar}>
      <button
        type="button"
        className={s.btnSecondary}
        onClick={() => {
          const res = formatJson(rawJson, 2);
          if (res.valid) onChangeJson(res.output);
        }}
      >
        <Sparkles size={15} aria-hidden="true" />
        Format Input
      </button>
      <button type="button" className={s.btnSecondary} onClick={() => onLoadSample(sampleJson)}>
        <RotateCcw size={15} aria-hidden="true" />
        {sampleLabel}
      </button>
      <button type="button" className={s.btnGhost} onClick={() => onChangeJson("")}>
        <Trash2 size={15} aria-hidden="true" />
        Clear
      </button>
      <span className={s.toolbarSpacer} />
      <span className={s.metaPill}>{`${rawJson.length.toLocaleString()} chars`}</span>
    </div>
  );
}

export function ApiAnalyzerPanel({ rawJson, onChangeJson }) {
  const result = useMemo(() => analyzeApiResponse(rawJson), [rawJson]);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const a = result.analysis;

  const handleCopySummary = async () => {
    if (!a) return;
    const ok = await copyText(JSON.stringify(a, null, 2));
    if (ok) {
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 1600);
    }
  };

  return (
    <div className={s.panel}>
      <div className={s.panelHead}>
        <div>
          <h2 className={s.panelTitle}>JSON API Response Analyzer</h2>
          <p className={s.panelDesc}>
            Inspect API payloads to count objects, arrays, keys, and values, detect data types, and pinpoint missing, null, or empty fields with exact JSON paths.
          </p>
        </div>
        {a && (
          <button type="button" className={s.btnSecondary} onClick={handleCopySummary}>
            {copiedSummary ? <Check size={15} /> : <Copy size={15} />}
            {copiedSummary ? "Copied Analysis" : "Copy Analysis JSON"}
          </button>
        )}
      </div>

      <JsonInputToolbar
        rawJson={rawJson}
        onChangeJson={onChangeJson}
        sampleJson={SAMPLE_API_RESPONSE}
        sampleLabel="Load Sample API Response"
        onLoadSample={onChangeJson}
      />

      <div className={s.editorCol} style={{ marginBottom: "1rem" }}>
        <label htmlFor="api-analyzer-input" className={s.editorLabel}>
          <Activity size={16} aria-hidden="true" />
          API JSON Response Input
        </label>
        <textarea
          id="api-analyzer-input"
          className={`${s.textarea} ${s.textareaCompact}`}
          value={rawJson}
          onChange={(e) => onChangeJson(e.target.value)}
          placeholder="Paste an API JSON response here..."
          spellCheck={false}
        />
      </div>

      {!result.valid ? (
        <JsonErrorDetails result={result} label="Cannot analyze API response: Invalid JSON" />
      ) : (
        <>
          <StatusBanner variant="info" title="Readable Summary">
            <ul className={s.hintList} style={{ marginTop: "0.25rem" }}>
              {a.summaryLines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </StatusBanner>

          <div className={s.statsGrid}>
            <div className={s.statCard}>
              <span className={s.statLabel}>Objects</span>
              <span className={s.statValue}>{a.stats.objects.toLocaleString()}</span>
            </div>
            <div className={s.statCard}>
              <span className={s.statLabel}>Arrays</span>
              <span className={s.statValue}>{a.stats.arrays.toLocaleString()}</span>
            </div>
            <div className={s.statCard}>
              <span className={s.statLabel}>Total Keys</span>
              <span className={s.statValue}>{a.stats.keys.toLocaleString()}</span>
            </div>
            <div className={s.statCard}>
              <span className={s.statLabel}>Primitive Values</span>
              <span className={s.statValue}>{a.stats.values.toLocaleString()}</span>
            </div>
            <div className={s.statCard}>
              <span className={s.statLabel}>Nesting Depth</span>
              <span className={s.statValue}>{a.stats.maxDepth}</span>
            </div>
          </div>

          <div className={s.sectionBox}>
            <h3 className={s.sectionBoxTitle}>Detected Data Types & Formats</h3>
            <div className={s.chipRow}>
              {Object.entries(a.typeCounts).map(([type, count]) => (
                <span key={type} className={s.typeChip}>
                  <strong>{type}:</strong> {count.toLocaleString()}
                </span>
              ))}
              {Object.entries(a.semanticPatterns).map(([pattern, count]) => (
                <span key={pattern} className={s.typeChip}>
                  <strong>{pattern}:</strong> {count}
                </span>
              ))}
            </div>
          </div>

          <div className={s.sectionBox}>
            <h3 className={s.sectionBoxTitle}>
              <span>Missing, Null & Empty Findings</span>
              <span className={s.metaPill}>
                {a.nullPaths.length +
                  a.emptyStringPaths.length +
                  a.emptyCollectionPaths.length +
                  a.missingKeyFindings.length}{" "}
                findings
              </span>
            </h3>

            {a.nullPaths.length === 0 &&
            a.emptyStringPaths.length === 0 &&
            a.emptyCollectionPaths.length === 0 &&
            a.missingKeyFindings.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>
                No null values, empty strings, empty arrays/objects, or missing sibling keys were found.
              </p>
            ) : (
              <div className={s.list}>
                {a.missingKeyFindings.map((item, i) => (
                  <div key={`missing-${i}`} className={`${s.listItem} ${s.diffRemoved}`}>
                    <div className={s.itemTop}>
                      <span className={`${s.badge} ${s.badgeRemoved}`}>Missing Property</span>
                      <code className={s.pathCode}>{item.path}</code>
                    </div>
                    <p style={{ fontSize: "0.9rem" }}>{item.reason}</p>
                  </div>
                ))}
                {a.nullPaths.map((item, i) => (
                  <div key={`null-${i}`} className={`${s.listItem} ${s.diffModified}`}>
                    <div className={s.itemTop}>
                      <span className={`${s.badge} ${s.badgeModified}`}>Null Value</span>
                      <code className={s.pathCode}>{item.path}</code>
                    </div>
                  </div>
                ))}
                {a.emptyStringPaths.map((item, i) => (
                  <div key={`empty-str-${i}`} className={`${s.listItem} ${s.diffModified}`}>
                    <div className={s.itemTop}>
                      <span className={`${s.badge} ${s.badgeModified}`}>
                        {item.isWhitespaceOnly ? "Whitespace String" : "Empty String"}
                      </span>
                      <code className={s.pathCode}>{item.path}</code>
                    </div>
                  </div>
                ))}
                {a.emptyCollectionPaths.map((item, i) => (
                  <div key={`empty-col-${i}`} className={s.listItem}>
                    <div className={s.itemTop}>
                      <span className={s.metaPill}>{item.kind}</span>
                      <code className={s.pathCode}>{item.path}</code>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function QualityCheckerPanel({ rawJson, onChangeJson }) {
  const [referenceRaw, setReferenceRaw] = useState(DEFAULT_QUALITY_REFERENCE);

  const report = useMemo(
    () => checkDataQuality(rawJson, referenceRaw),
    [rawJson, referenceRaw]
  );

  const handleUseInputAsReference = () => {
    const formatted = formatJson(rawJson, 2);
    if (formatted.valid) {
      setReferenceRaw(formatted.output);
    }
  };

  return (
    <div className={s.panel}>
      <div className={s.panelHead}>
        <div>
          <h2 className={s.panelTitle}>JSON Data Quality Checker</h2>
          <p className={s.panelDesc}>
            Detect empty strings, null values, duplicate array values, inconsistent types, and compare against an optional reference JSON structure for missing required or unexpected fields.
          </p>
        </div>
      </div>

      <div className={s.toolbar}>
        <button type="button" className={s.btnSecondary} onClick={() => onChangeJson(DEFAULT_SAMPLE_JSON)}>
          <RotateCcw size={15} aria-hidden="true" />
          Load Sample Input
        </button>
        <button
          type="button"
          className={s.btnSecondary}
          onClick={() => setReferenceRaw(DEFAULT_QUALITY_REFERENCE)}
        >
          <FileCode2 size={15} aria-hidden="true" />
          Load Sample Reference
        </button>
        <button type="button" className={s.btnSecondary} onClick={handleUseInputAsReference}>
          <Sparkles size={15} aria-hidden="true" />
          Copy Input as Reference
        </button>
        <button type="button" className={s.btnGhost} onClick={() => setReferenceRaw("")}>
          <Trash2 size={15} aria-hidden="true" />
          Clear Reference
        </button>
      </div>

      <div className={s.editorGrid}>
        <div className={s.editorCol}>
          <div className={s.editorLabelRow}>
            <label htmlFor="quality-input" className={s.editorLabel}>
              JSON Data to Check
            </label>
            <span className={s.metaPill}>{`${rawJson.length.toLocaleString()} chars`}</span>
          </div>
          <textarea
            id="quality-input"
            className={`${s.textarea} ${s.textareaCompact}`}
            value={rawJson}
            onChange={(e) => onChangeJson(e.target.value)}
            placeholder="Paste JSON data to check quality..."
            spellCheck={false}
          />
          {report.inputError && (
            <JsonErrorDetails result={report.inputError} label="Input JSON is invalid" />
          )}
        </div>

        <div className={s.editorCol}>
          <div className={s.editorLabelRow}>
            <label htmlFor="quality-reference" className={s.editorLabel}>
              Reference JSON Structure (Optional)
            </label>
            <span className={s.metaPill}>
              {referenceRaw.trim() ? "Active" : "Optional"}
            </span>
          </div>
          <textarea
            id="quality-reference"
            className={`${s.textarea} ${s.textareaCompact}`}
            value={referenceRaw}
            onChange={(e) => setReferenceRaw(e.target.value)}
            placeholder="Optional: paste a reference JSON object/array to check missing required fields, unexpected fields, and type mismatches..."
            spellCheck={false}
          />
          {report.referenceError && (
            <JsonErrorDetails result={report.referenceError} label="Reference JSON is invalid" />
          )}
        </div>
      </div>

      {report.valid && (
        <div className={s.sectionBox}>
          <div className={s.statsGrid}>
            <div className={s.statCard}>
              <span className={s.statLabel}>Errors</span>
              <span className={s.statValue}>{report.errors.length}</span>
              <span className={s.statSub}>Missing required / type mismatches</span>
            </div>
            <div className={s.statCard}>
              <span className={s.statLabel}>Warnings</span>
              <span className={s.statValue}>{report.warnings.length}</span>
              <span className={s.statSub}>Nulls, empty strings, duplicates, extra keys</span>
            </div>
            <div className={s.statCard}>
              <span className={s.statLabel}>Reference Check</span>
              <span className={s.statValue}>{report.checkedReference ? "Enabled" : "Off"}</span>
              <span className={s.statSub}>
                {report.checkedReference ? "Compared against reference" : "Add reference JSON to compare"}
              </span>
            </div>
          </div>

          {report.errors.length === 0 && report.warnings.length === 0 && (
            <StatusBanner variant="success" title="No data quality issues found">
              All values passed quality checks without errors or warnings.
            </StatusBanner>
          )}

          <div style={{ display: "grid", gap: "1rem" }}>
            <div>
              <h3 className={s.sectionBoxTitle}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
                  <AlertCircle size={18} aria-hidden="true" />
                  Errors ({report.errors.length})
                </span>
              </h3>
              {report.errors.length === 0 ? (
                <p style={{ color: "var(--muted)", fontSize: "0.92rem" }}>No errors detected.</p>
              ) : (
                <div className={s.list}>
                  {report.errors.map((err, i) => (
                    <div key={`err-${i}`} className={`${s.listItem} ${s.diffRemoved}`}>
                      <div className={s.itemTop}>
                        <span className={`${s.badge} ${s.badgeRemoved}`}>{err.kind}</span>
                        <code className={s.pathCode}>{err.path}</code>
                      </div>
                      <p style={{ fontSize: "0.9rem" }}>{err.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className={s.sectionBoxTitle}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
                  <AlertTriangle size={18} aria-hidden="true" />
                  Warnings ({report.warnings.length})
                </span>
              </h3>
              {report.warnings.length === 0 ? (
                <p style={{ color: "var(--muted)", fontSize: "0.92rem" }}>No warnings detected.</p>
              ) : (
                <div className={s.list}>
                  {report.warnings.map((warn, i) => (
                    <div key={`warn-${i}`} className={`${s.listItem} ${s.diffModified}`}>
                      <div className={s.itemTop}>
                        <span className={`${s.badge} ${s.badgeModified}`}>{warn.kind}</span>
                        <code className={s.pathCode}>{warn.path}</code>
                      </div>
                      <p style={{ fontSize: "0.9rem" }}>{warn.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SizeStructurePanel({ rawJson, onChangeJson }) {
  const result = useMemo(() => analyzeJsonSizeAndStructure(rawJson), [rawJson]);
  const r = result.report;

  return (
    <div className={s.panel}>
      <div className={s.panelHead}>
        <div>
          <h2 className={s.panelTitle}>JSON Size & Structure Analyzer</h2>
          <p className={s.panelDesc}>
            Measure exact UTF-8 byte and KB sizes, count nesting depth, highlight deeply nested nodes or large collections, and review factual simplification suggestions.
          </p>
        </div>
      </div>

      <JsonInputToolbar
        rawJson={rawJson}
        onChangeJson={onChangeJson}
        sampleJson={DEFAULT_SAMPLE_JSON}
        sampleLabel="Load Sample JSON"
        onLoadSample={onChangeJson}
      />

      <div className={s.editorCol} style={{ marginBottom: "1rem" }}>
        <label htmlFor="size-analyzer-input" className={s.editorLabel}>
          <Gauge size={16} aria-hidden="true" />
          JSON Payload
        </label>
        <textarea
          id="size-analyzer-input"
          className={`${s.textarea} ${s.textareaCompact}`}
          value={rawJson}
          onChange={(e) => onChangeJson(e.target.value)}
          placeholder="Paste JSON here to measure size and structure..."
          spellCheck={false}
        />
      </div>

      {!result.valid ? (
        <JsonErrorDetails result={result} label="Cannot analyze size & structure: Invalid JSON" />
      ) : (
        <>
          <div className={s.statsGrid}>
            <div className={s.statCard}>
              <span className={s.statLabel}>Current Raw Size</span>
              <span className={s.statValue}>{`${r.rawBytes.toLocaleString()} B`}</span>
              <span className={s.statSub}>{`${r.rawKB} KB`}</span>
            </div>
            <div className={s.statCard}>
              <span className={s.statLabel}>Minified Size</span>
              <span className={s.statValue}>{`${r.minifiedBytes.toLocaleString()} B`}</span>
              <span className={s.statSub}>{`${r.minifiedKB} KB`}</span>
            </div>
            <div className={s.statCard}>
              <span className={s.statLabel}>Total Keys</span>
              <span className={s.statValue}>{r.totalKeys.toLocaleString()}</span>
              <span className={s.statSub}>{`${r.totalObjects} objects, ${r.totalArrays} arrays`}</span>
            </div>
            <div className={s.statCard}>
              <span className={s.statLabel}>Max Nesting Depth</span>
              <span className={s.statValue}>{r.maxDepth}</span>
              <span className={s.statSub}>{`Deepest: ${r.deepestPath}`}</span>
            </div>
          </div>

          <StatusBanner variant="info" title="Practical Structure Suggestions">
            <ul className={s.hintList} style={{ marginTop: "0.25rem" }}>
              {r.suggestions.map((msg, i) => (
                <li key={i}>{msg}</li>
              ))}
            </ul>
          </StatusBanner>

          <div className={s.editorGrid}>
            <div className={s.sectionBox} style={{ marginTop: 0 }}>
              <h3 className={s.sectionBoxTitle}>
                <span>{`Deeply Nested Nodes (depth >= ${r.thresholds.deep})`}</span>
                <span className={s.metaPill}>{r.deepPaths.length}</span>
              </h3>
              {r.deepPaths.length === 0 ? (
                <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>
                  No nodes exceed depth {r.thresholds.deep - 1}.
                </p>
              ) : (
                <div className={s.list}>
                  {r.deepPaths.slice(0, 25).map((item, i) => (
                    <div key={`deep-${i}`} className={s.listItem}>
                      <div className={s.itemTop}>
                        <span className={`${s.badge} ${s.badgeModified}`}>{`Depth ${item.depth}`}</span>
                        <code className={s.pathCode}>{item.path}</code>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className={s.sectionBox} style={{ marginTop: 0 }}>
              <h3 className={s.sectionBoxTitle}>
                <span>Large Arrays & Objects</span>
                <span className={s.metaPill}>{r.largeArrays.length + r.largeObjects.length}</span>
              </h3>
              {r.largeArrays.length === 0 && r.largeObjects.length === 0 ? (
                <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>
                  {`No arrays (>= ${r.thresholds.largeArray} items) or objects (>= ${r.thresholds.largeObject} keys) exceeded the threshold.`}
                </p>
              ) : (
                <div className={s.list}>
                  {r.largeArrays.map((arr, i) => (
                    <div key={`larr-${i}`} className={`${s.listItem} ${s.diffModified}`}>
                      <div className={s.itemTop}>
                        <span className={`${s.badge} ${s.badgeModified}`}>
                          {`Array (${arr.length} items)`}
                        </span>
                        <code className={s.pathCode}>{arr.path}</code>
                      </div>
                      <span style={{ fontSize: "0.85rem", color: "var(--muted)" }}>
                        {`Measured size: ${formatBytes(arr.serializedBytes)}`}
                      </span>
                    </div>
                  ))}
                  {r.largeObjects.map((obj, i) => (
                    <div key={`lobj-${i}`} className={`${s.listItem} ${s.diffModified}`}>
                      <div className={s.itemTop}>
                        <span className={`${s.badge} ${s.badgeModified}`}>
                          {`Object (${obj.keyCount} keys)`}
                        </span>
                        <code className={s.pathCode}>{obj.path}</code>
                      </div>
                      <span style={{ fontSize: "0.85rem", color: "var(--muted)" }}>
                        {`Measured size: ${formatBytes(obj.serializedBytes)}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
