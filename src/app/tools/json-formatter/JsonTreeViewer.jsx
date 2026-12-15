"use client";
import { useMemo, useState } from "react";
import { ArrowLeft, Check, ChevronDown, ChevronRight, Copy, FolderTree, Maximize2, Minimize2 } from "lucide-react";
import { formatJsonPath, getValueType, validateJson } from "./jsonUtils";
import { copyText, JsonErrorDetails } from "./sharedUi";
import s from "./JsonFormatter.module.css";

function matchesFilter(node, keyName, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  if (keyName !== null && String(keyName).toLowerCase().includes(q)) return true;
  const t = getValueType(node);
  if (t !== "object" && t !== "array") {
    return String(node).toLowerCase().includes(q);
  }
  if (t === "array") {
    return node.some((item, i) => matchesFilter(item, `[${i}]`, q));
  }
  return Object.entries(node).some(([k, v]) => matchesFilter(v, k, q));
}

function renderScalar(value) {
  const t = getValueType(value);
  if (t === "string") return <span className={s.valString}>{JSON.stringify(value)}</span>;
  if (t === "number") return <span className={s.valNumber}>{String(value)}</span>;
  if (t === "boolean") return <span className={s.valBoolean}>{String(value)}</span>;
  return <span className={s.valNull}>null</span>;
}

function TreeNode({
  name,
  value,
  path,
  depth,
  collapsedPaths,
  togglePath,
  copiedPath,
  onCopyPath,
  filterQuery,
}) {
  const type = getValueType(value);
  const isBranch = type === "object" || type === "array";
  const isCollapsed = collapsedPaths.has(path) && !filterQuery;

  if (filterQuery && !matchesFilter(value, name, filterQuery)) {
    return null;
  }

  const entries = isBranch
    ? type === "array"
      ? value.map((v, idx) => [idx, v])
      : Object.entries(value)
    : [];

  const summary =
    type === "array"
      ? `[${entries.length} ${entries.length === 1 ? "item" : "items"}]`
      : `{${entries.length} ${entries.length === 1 ? "key" : "keys"}}`;

  return (
    <div className={depth === 0 ? s.treeRoot : s.treeNode}>
      <div className={s.treeRow}>
        {isBranch ? (
          <button
            type="button"
            className={s.treeToggle}
            onClick={() => togglePath(path)}
            aria-expanded={!isCollapsed}
            aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${name ?? "root"}`}
          >
            {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
        ) : (
          <span style={{ width: 22, display: "inline-block", flexShrink: 0 }} aria-hidden="true" />
        )}

        {name !== null && (
          <>
            <span className={s.treeKey}>{typeof name === "number" ? `[${name}]` : JSON.stringify(name)}</span>
            <span className={s.treePunct}>:</span>
          </>
        )}

        {isBranch ? (
          <>
            <span className={s.treePunct}>{type === "array" ? "[" : "{"}</span>
            <span className={s.treeMeta}>{summary}</span>
            {isCollapsed && <span className={s.treePunct}>{type === "array" ? "]" : "}"}</span>}
          </>
        ) : (
          <>
            {renderScalar(value)}
            <span className={s.treeMeta}>{type}</span>
          </>
        )}

        <button
          type="button"
          className={s.copyPathBtn}
          onClick={() => onCopyPath(path)}
          title={`Copy JSON path ${path}`}
          aria-label={`Copy path ${path}`}
        >
          {copiedPath === path ? (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
              <Check size={12} /> Copied
            </span>
          ) : (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
              <Copy size={12} /> {path}
            </span>
          )}
        </button>
      </div>

      {isBranch && !isCollapsed && (
        <div>
          {entries.length === 0 ? (
            <div className={s.treeNode} style={{ color: "var(--muted)", paddingLeft: "1rem" }}>
              (empty)
            </div>
          ) : (
            entries.map(([k, childVal]) => (
              <TreeNode
                key={`${path}-${String(k)}`}
                name={k}
                value={childVal}
                path={formatJsonPath(path, k)}
                depth={depth + 1}
                collapsedPaths={collapsedPaths}
                togglePath={togglePath}
                copiedPath={copiedPath}
                onCopyPath={onCopyPath}
                filterQuery={filterQuery}
              />
            ))
          )}
          <div className={s.treeRow} style={{ paddingLeft: 28 }}>
            <span className={s.treePunct}>{type === "array" ? "]" : "}"}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function collectBranchPaths(node, path, out) {
  const t = getValueType(node);
  if (t === "object") {
    out.push(path);
    for (const k of Object.keys(node)) {
      collectBranchPaths(node[k], formatJsonPath(path, k), out);
    }
  } else if (t === "array") {
    out.push(path);
    node.forEach((item, idx) => {
      collectBranchPaths(item, formatJsonPath(path, idx), out);
    });
  }
}

export default function JsonTreeViewer({ rawJson, onBackToEditor }) {
  const parsed = useMemo(() => validateJson(rawJson), [rawJson]);
  const [collapsedPaths, setCollapsedPaths] = useState(() => new Set());
  const [filterQuery, setFilterQuery] = useState("");
  const [copiedPath, setCopiedPath] = useState("");

  const allBranchPaths = useMemo(() => {
    if (!parsed.valid) return [];
    const paths = [];
    collectBranchPaths(parsed.data, "$", paths);
    return paths;
  }, [parsed]);

  const togglePath = (path) => {
    setCollapsedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const expandAll = () => setCollapsedPaths(new Set());
  const collapseAll = () => setCollapsedPaths(new Set(allBranchPaths.filter((p) => p !== "$")));

  const handleCopyPath = async (path) => {
    const ok = await copyText(path);
    if (ok) {
      setCopiedPath(path);
      setTimeout(() => setCopiedPath((cur) => (cur === path ? "" : cur)), 1500);
    }
  };

  return (
    <div className={s.panel}>
      <div className={s.panelHead}>
        <div>
          <h2 className={s.panelTitle}>Interactive JSON Tree Viewer</h2>
          <p className={s.panelDesc}>
            Inspect objects, arrays, keys, and typed primitive values in an expandable hierarchy. Click any node path to copy it.
          </p>
        </div>
        <button type="button" className={s.btnSecondary} onClick={onBackToEditor}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back to Text Editor
        </button>
      </div>

      {!parsed.valid ? (
        <>
          <JsonErrorDetails result={parsed} label="Cannot build tree: Invalid JSON" />
          <div className={s.emptyState}>
            <FolderTree size={34} aria-hidden="true" />
            <p>Fix or paste valid JSON in the text editor to explore its interactive tree.</p>
            <button type="button" className={s.btnPrimary} onClick={onBackToEditor}>
              <ArrowLeft size={16} aria-hidden="true" />
              Return to JSON Text Editor
            </button>
          </div>
        </>
      ) : (
        <>
          <div className={s.toolbar}>
            <button type="button" className={s.btnSecondary} onClick={expandAll}>
              <Maximize2 size={15} aria-hidden="true" />
              Expand All
            </button>
            <button type="button" className={s.btnSecondary} onClick={collapseAll}>
              <Minimize2 size={15} aria-hidden="true" />
              Collapse All
            </button>
            <input
              type="search"
              className={s.searchInput}
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter keys or values..."
              aria-label="Filter tree keys or values"
            />
            <span className={s.toolbarSpacer} />
            <span className={s.metaPill}>
              {`Root: ${parsed.rootType} | ${allBranchPaths.length} nested ${allBranchPaths.length === 1 ? "container" : "containers"}`}
            </span>
          </div>

          <div className={s.treeBox} role="region" aria-label="JSON Tree Structure">
            <TreeNode
              name={null}
              value={parsed.data}
              path="$"
              depth={0}
              collapsedPaths={collapsedPaths}
              togglePath={togglePath}
              copiedPath={copiedPath}
              onCopyPath={handleCopyPath}
              filterQuery={filterQuery.trim()}
            />
          </div>
        </>
      )}
    </div>
  );
}
