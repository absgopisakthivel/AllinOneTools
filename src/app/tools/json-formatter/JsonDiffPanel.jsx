"use client";
import { useMemo, useState } from "react";
import { ArrowLeftRight, Check, Copy, GitCompareArrows, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import {
  DEFAULT_DIFF_MODIFIED,
  DEFAULT_DIFF_ORIGINAL,
  diffJson,
  formatJson,
} from "./jsonUtils";
import { copyText, JsonErrorDetails, StatusBanner } from "./sharedUi";
import s from "./JsonFormatter.module.css";

function formatPreview(val) {
  if (val === undefined) return "—";
  return JSON.stringify(val, null, 2);
}

export default function JsonDiffPanel() {
  const [originalRaw, setOriginalRaw] = useState(DEFAULT_DIFF_ORIGINAL);
  const [modifiedRaw, setModifiedRaw] = useState(DEFAULT_DIFF_MODIFIED);
  const [filterKind, setFilterKind] = useState("all");
  const [copied, setCopied] = useState(false);

  const diffResult = useMemo(
    () => diffJson(originalRaw, modifiedRaw),
    [originalRaw, modifiedRaw]
  );

  const visibleDiffs = useMemo(() => {
    if (filterKind === "all") return diffResult.differences;
    return diffResult.differences.filter((d) => d.kind === filterKind);
  }, [diffResult.differences, filterKind]);

  const handleSwap = () => {
    setOriginalRaw(modifiedRaw);
    setModifiedRaw(originalRaw);
  };

  const handleFormatBoth = () => {
    const f1 = formatJson(originalRaw, 2);
    const f2 = formatJson(modifiedRaw, 2);
    if (f1.valid) setOriginalRaw(f1.output);
    if (f2.valid) setModifiedRaw(f2.output);
  };

  const handleResetSample = () => {
    setOriginalRaw(DEFAULT_DIFF_ORIGINAL);
    setModifiedRaw(DEFAULT_DIFF_MODIFIED);
    setFilterKind("all");
  };

  const handleClear = () => {
    setOriginalRaw("");
    setModifiedRaw("");
  };

  const handleCopyReport = async () => {
    const report = {
      summary: diffResult.summary,
      differences: diffResult.differences,
    };
    const ok = await copyText(JSON.stringify(report, null, 2));
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <div className={s.panel}>
      <div className={s.panelHead}>
        <div>
          <h2 className={s.panelTitle}>JSON Diff Checker</h2>
          <p className={s.panelDesc}>
            Compare Original JSON and Modified JSON side by side to detect added, removed, and modified keys and values.
          </p>
        </div>
      </div>

      <div className={s.toolbar}>
        <button type="button" className={s.btnSecondary} onClick={handleFormatBoth}>
          <Sparkles size={15} aria-hidden="true" />
          Format Both
        </button>
        <button type="button" className={s.btnSecondary} onClick={handleSwap}>
          <ArrowLeftRight size={15} aria-hidden="true" />
          Swap Sides
        </button>
        <button type="button" className={s.btnSecondary} onClick={handleResetSample}>
          <RotateCcw size={15} aria-hidden="true" />
          Load Sample Diff
        </button>
        <button type="button" className={s.btnGhost} onClick={handleClear}>
          <Trash2 size={15} aria-hidden="true" />
          Clear Both
        </button>
      </div>

      <div className={s.editorGrid}>
        <div className={s.editorCol}>
          <div className={s.editorLabelRow}>
            <label htmlFor="diff-original" className={s.editorLabel}>
              Original JSON
            </label>
            <span className={s.metaPill}>{`${originalRaw.length.toLocaleString()} chars`}</span>
          </div>
          <textarea
            id="diff-original"
            className={`${s.textarea} ${s.textareaCompact}`}
            value={originalRaw}
            onChange={(e) => setOriginalRaw(e.target.value)}
            placeholder="Paste original JSON here..."
            spellCheck={false}
          />
          {diffResult.origError && (
            <JsonErrorDetails result={diffResult.origError} label="Original JSON is invalid" />
          )}
        </div>

        <div className={s.editorCol}>
          <div className={s.editorLabelRow}>
            <label htmlFor="diff-modified" className={s.editorLabel}>
              Modified JSON
            </label>
            <span className={s.metaPill}>{`${modifiedRaw.length.toLocaleString()} chars`}</span>
          </div>
          <textarea
            id="diff-modified"
            className={`${s.textarea} ${s.textareaCompact}`}
            value={modifiedRaw}
            onChange={(e) => setModifiedRaw(e.target.value)}
            placeholder="Paste modified JSON here..."
            spellCheck={false}
          />
          {diffResult.modError && (
            <JsonErrorDetails result={diffResult.modError} label="Modified JSON is invalid" />
          )}
        </div>
      </div>

      {diffResult.valid && (
        <div className={s.sectionBox}>
          <div className={s.statsGrid}>
            <div className={s.statCard}>
              <span className={s.statLabel}>Total Changes</span>
              <span className={s.statValue}>{diffResult.summary.total}</span>
            </div>
            <div className={s.statCard}>
              <span className={s.statLabel}>Added</span>
              <span className={s.statValue}>{diffResult.summary.added}</span>
            </div>
            <div className={s.statCard}>
              <span className={s.statLabel}>Removed</span>
              <span className={s.statValue}>{diffResult.summary.removed}</span>
            </div>
            <div className={s.statCard}>
              <span className={s.statLabel}>Modified</span>
              <span className={s.statValue}>{diffResult.summary.modified}</span>
            </div>
          </div>

          {diffResult.summary.total === 0 ? (
            <StatusBanner variant="success" title="No structural differences found">
              Original JSON and Modified JSON are structurally identical.
            </StatusBanner>
          ) : (
            <>
              <div className={s.toolbar}>
                <div className={s.segmented} role="group" aria-label="Filter differences">
                  {[
                    ["all", `All (${diffResult.summary.total})`],
                    ["added", `Added (${diffResult.summary.added})`],
                    ["removed", `Removed (${diffResult.summary.removed})`],
                    ["modified", `Modified (${diffResult.summary.modified})`],
                  ].map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={filterKind === k}
                      onClick={() => setFilterKind(k)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className={s.toolbarSpacer} />
                <button type="button" className={s.btnSecondary} onClick={handleCopyReport}>
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  {copied ? "Copied Report" : "Copy Diff Report"}
                </button>
              </div>

              {visibleDiffs.length === 0 ? (
                <div className={s.emptyState}>
                  <GitCompareArrows size={30} aria-hidden="true" />
                  <p>{`No "${filterKind}" differences in this comparison.`}</p>
                </div>
              ) : (
                <div className={s.list}>
                  {visibleDiffs.map((diff, index) => {
                    const rowClass =
                      diff.kind === "added"
                        ? s.diffAdded
                        : diff.kind === "removed"
                        ? s.diffRemoved
                        : s.diffModified;
                    const badgeClass =
                      diff.kind === "added"
                        ? s.badgeAdded
                        : diff.kind === "removed"
                        ? s.badgeRemoved
                        : s.badgeModified;

                    return (
                      <div key={`${diff.path}-${diff.kind}-${index}`} className={`${s.listItem} ${rowClass}`}>
                        <div className={s.itemTop}>
                          <span className={`${s.badge} ${badgeClass}`}>{diff.kind}</span>
                          <code className={s.pathCode}>{diff.path}</code>
                          <span style={{ fontSize: "0.85rem", color: "var(--muted)" }}>{diff.detail}</span>
                        </div>
                        <div className={s.diffValues}>
                          {diff.kind !== "added" && (
                            <div className={s.diffBox}>
                              <strong>Original: </strong>
                              {formatPreview(diff.oldValue)}
                            </div>
                          )}
                          {diff.kind !== "removed" && (
                            <div className={s.diffBox}>
                              <strong>Modified: </strong>
                              {formatPreview(diff.newValue)}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
