export const DEFAULT_SAMPLE_JSON = `{
  "service": "AllinOneTools API",
  "version": "2.4.0",
  "active": true,
  "metadata": {
    "environment": "production",
    "region": "us-east-1",
    "rateLimit": 1200
  },
  "users": [
    {
      "id": 101,
      "name": "Amina Patel",
      "email": "amina@example.com",
      "roles": ["admin", "editor"],
      "verified": true
    },
    {
      "id": 102,
      "name": "Liam Chen",
      "email": null,
      "roles": ["viewer"],
      "verified": false
    }
  ],
  "tags": ["json", "developer", "formatter"]
}`;

export const DEFAULT_DIFF_ORIGINAL = `{
  "appName": "AllinOneTools",
  "version": "1.0.0",
  "features": ["format", "validate"],
  "config": {
    "indent": 2,
    "theme": "light",
    "timeout": 3000
  }
}`;

export const DEFAULT_DIFF_MODIFIED = `{
  "appName": "AllinOneTools",
  "version": "2.0.0",
  "features": ["format", "validate", "diff"],
  "config": {
    "indent": 4,
    "theme": "dark",
    "retries": 3
  }
}`;

export const DEFAULT_QUALITY_REFERENCE = `{
  "service": "string",
  "version": "string",
  "active": true,
  "metadata": {
    "environment": "string",
    "region": "string",
    "rateLimit": 0
  },
  "users": [
    {
      "id": 0,
      "name": "string",
      "email": "string",
      "roles": ["string"],
      "verified": true
    }
  ],
  "tags": ["string"]
}`;

export function formatJsonPath(basePath, key) {
  if (typeof key === "number") {
    return `${basePath}[${key}]`;
  }
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) {
    return `${basePath}.${key}`;
  }
  return `${basePath}[${JSON.stringify(key)}]`;
}

export function getValueType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

export function getUtf8Bytes(str) {
  if (!str) return 0;
  return new TextEncoder().encode(str).length;
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B (${(bytes / 1024).toFixed(2)} KB)`;
  return `${bytes.toLocaleString()} B (${(bytes / 1024).toFixed(2)} KB)`;
}

function indexToLineCol(text, index) {
  const safeIndex = Math.max(0, Math.min(index, text.length));
  const slice = text.slice(0, safeIndex);
  const lines = slice.split(/\r\n|\r|\n/);
  return {
    line: lines.length,
    column: lines[lines.length - 1].length + 1,
  };
}

function getLineSnippet(text, line) {
  const lines = text.split(/\r\n|\r|\n/);
  if (line < 1 || line > lines.length) return "";
  return lines[line - 1];
}

/**
 * Scans raw JSON text to surface common mistakes (trailing commas, missing commas,
 * single quotes, unquoted keys/strings, comments, unclosed brackets/strings).
 */
export function diagnoseJsonSyntax(text) {
  const diagnostics = [];
  const len = text.length;
  let i = 0;

  const tokens = [];
  const stack = [];

  const skipWs = () => {
    while (i < len && /\s/.test(text[i])) i++;
  };

  while (i < len) {
    skipWs();
    if (i >= len) break;

    const start = i;
    const ch = text[i];

    // Comments
    if (ch === "/" && (text[i + 1] === "/" || text[i + 1] === "*")) {
      const loc = indexToLineCol(text, i);
      diagnostics.push({
        kind: "comment",
        line: loc.line,
        column: loc.column,
        message: "Comments are not allowed in standard JSON.",
      });
      if (text[i + 1] === "/") {
        while (i < len && text[i] !== "\n") i++;
      } else {
        i += 2;
        while (i < len && !(text[i] === "*" && text[i + 1] === "/")) i++;
        i += 2;
      }
      continue;
    }

    // Double-quoted string
    if (ch === '"') {
      i++;
      let closed = false;
      while (i < len) {
        if (text[i] === "\\") {
          i += 2;
          continue;
        }
        if (text[i] === '"') {
          i++;
          closed = true;
          break;
        }
        if (text[i] === "\n" || text[i] === "\r") {
          break;
        }
        i++;
      }
      if (!closed) {
        const loc = indexToLineCol(text, start);
        diagnostics.push({
          kind: "unterminated-string",
          line: loc.line,
          column: loc.column,
          message: "Unterminated string literal — missing closing double quote (\").",
        });
      }
      tokens.push({ type: "string", value: text.slice(start, i), index: start });
      continue;
    }

    // Single-quoted string
    if (ch === "'") {
      const loc = indexToLineCol(text, start);
      diagnostics.push({
        kind: "single-quotes",
        line: loc.line,
        column: loc.column,
        message: "Single quotes are invalid in JSON. Use double quotes (\") for keys and strings.",
      });
      i++;
      while (i < len) {
        if (text[i] === "\\") {
          i += 2;
          continue;
        }
        if (text[i] === "'" || text[i] === "\n" || text[i] === "\r") {
          if (text[i] === "'") i++;
          break;
        }
        i++;
      }
      tokens.push({ type: "string", value: text.slice(start, i), index: start });
      continue;
    }

    // Punctuators
    if (ch === "{" || ch === "[" || ch === "}" || ch === "]" || ch === ":" || ch === ",") {
      if (ch === "{" || ch === "[") {
        stack.push({ ch, index: start });
      } else if (ch === "}" || ch === "]") {
        const expected = ch === "}" ? "{" : "[";
        if (stack.length === 0 || stack[stack.length - 1].ch !== expected) {
          const loc = indexToLineCol(text, start);
          diagnostics.push({
            kind: "mismatch",
            line: loc.line,
            column: loc.column,
            message: `Unexpected '${ch}' without a matching '${expected}'.`,
          });
        } else {
          stack.pop();
        }
      }
      tokens.push({ type: ch, value: ch, index: start });
      i++;
      continue;
    }

    // Numbers
    if (ch === "-" || (ch >= "0" && ch <= "9")) {
      while (i < len && /[0-9eE.+\-]/.test(text[i])) i++;
      const rawNum = text.slice(start, i);
      if (!/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(rawNum)) {
        const loc = indexToLineCol(text, start);
        diagnostics.push({
          kind: "invalid-number",
          line: loc.line,
          column: loc.column,
          message: `Invalid number format '${rawNum}'. Remove leading zeros, '+' signs, or trailing decimal points.`,
        });
      }
      tokens.push({ type: "number", value: rawNum, index: start });
      continue;
    }

    // Bare words (true, false, null, or unquoted keys/strings)
    if (/[A-Za-z_$]/.test(ch)) {
      while (i < len && /[A-Za-z0-9_$-]/.test(text[i])) i++;
      const word = text.slice(start, i);
      if (word === "true" || word === "false" || word === "null") {
        tokens.push({ type: "literal", value: word, index: start });
      } else {
        const loc = indexToLineCol(text, start);
        const afterWs = text.slice(i).match(/^\s*(.)/);
        const nextChar = afterWs ? afterWs[1] : "";
        if (nextChar === ":") {
          diagnostics.push({
            kind: "missing-quotes",
            line: loc.line,
            column: loc.column,
            message: `Missing quotation marks around object key '${word}'. Wrap keys in double quotes ("${word}").`,
          });
        } else {
          diagnostics.push({
            kind: "missing-quotes",
            line: loc.line,
            column: loc.column,
            message: `Unquoted value '${word}'. Strings in JSON must be wrapped in double quotes ("${word}").`,
          });
        }
        tokens.push({ type: "bare", value: word, index: start });
      }
      continue;
    }

    // Any other unexpected character
    const loc = indexToLineCol(text, start);
    diagnostics.push({
      kind: "unexpected-char",
      line: loc.line,
      column: loc.column,
      message: `Unexpected character '${ch}'.`,
    });
    i++;
  }

  // Check token pairs for trailing commas and missing commas
  for (let t = 0; t < tokens.length - 1; t++) {
    const cur = tokens[t];
    const next = tokens[t + 1];

    // Trailing comma: , followed by } or ]
    if (cur.type === "," && (next.type === "}" || next.type === "]")) {
      const loc = indexToLineCol(text, cur.index);
      diagnostics.push({
        kind: "trailing-comma",
        line: loc.line,
        column: loc.column,
        message: `Trailing comma detected before '${next.type}'. Remove the extra comma.`,
      });
    }

    // Missing comma between two values or key-value pairs
    const endsValue =
      cur.type === "string" ||
      cur.type === "number" ||
      cur.type === "literal" ||
      cur.type === "bare" ||
      cur.type === "}" ||
      cur.type === "]";

    const startsValueOrKey =
      next.type === "string" ||
      next.type === "number" ||
      next.type === "literal" ||
      next.type === "bare" ||
      next.type === "{" ||
      next.type === "[";

    if (endsValue && startsValueOrKey) {
      const loc = indexToLineCol(text, next.index);
      diagnostics.push({
        kind: "missing-comma",
        line: loc.line,
        column: loc.column,
        message: `Missing comma before ${next.value || next.type}. Separate object properties and array elements with a comma.`,
      });
    }

    // Missing colon between key and value in object context
    if (cur.type === "string" && (next.type === "{" || next.type === "[") && t > 0 && (tokens[t - 1].type === "{" || tokens[t - 1].type === ",")) {
      const loc = indexToLineCol(text, next.index);
      diagnostics.push({
        kind: "missing-colon",
        line: loc.line,
        column: loc.column,
        message: `Expected ':' after key ${cur.value}.`,
      });
    }
  }

  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1];
    const loc = indexToLineCol(text, unclosed.index);
    diagnostics.push({
      kind: "unclosed",
      line: loc.line,
      column: loc.column,
      message: `Unclosed '${unclosed.ch}' — missing matching '${unclosed.ch === "{" ? "}" : "]"}'.`,
    });
  }

  // Deduplicate by line+column+kind
  const seen = new Set();
  return diagnostics.filter((d) => {
    const key = `${d.kind}:${d.line}:${d.column}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function validateJson(raw) {
  if (typeof raw !== "string" || raw.trim() === "") {
    return {
      valid: false,
      empty: true,
      data: null,
      error: "Input is empty. Paste or type JSON to validate.",
      line: null,
      column: null,
      snippet: "",
      hints: [],
    };
  }

  try {
    const data = JSON.parse(raw);
    const bytes = getUtf8Bytes(raw);
    const rootType = getValueType(data);
    let topCount = 0;
    if (rootType === "object") topCount = Object.keys(data).length;
    else if (rootType === "array") topCount = data.length;

    return {
      valid: true,
      empty: false,
      data,
      rootType,
      topCount,
      bytes,
      error: null,
      line: null,
      column: null,
      snippet: "",
      hints: [],
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const hints = diagnoseJsonSyntax(raw);

    let line = null;
    let column = null;

    const lineColMatch = rawMsg.match(/line\s+(\d+)\s+column\s+(\d+)/i);
    const posMatch = rawMsg.match(/position\s+(\d+)/i);

    if (lineColMatch) {
      line = Number(lineColMatch[1]);
      column = Number(lineColMatch[2]);
    } else if (posMatch) {
      const loc = indexToLineCol(raw, Number(posMatch[1]));
      line = loc.line;
      column = loc.column;
    } else if (hints.length > 0) {
      line = hints[0].line;
      column = hints[0].column;
    }

    return {
      valid: false,
      empty: false,
      data: null,
      error: rawMsg,
      line,
      column,
      snippet: line ? getLineSnippet(raw, line) : "",
      hints,
    };
  }
}

export function formatJson(raw, indent = 2) {
  const res = validateJson(raw);
  if (!res.valid) return { ...res, output: "" };
  const output = JSON.stringify(res.data, null, indent);
  return { ...res, output };
}

export function minifyJson(raw) {
  const res = validateJson(raw);
  if (!res.valid) return { ...res, output: "" };
  const output = JSON.stringify(res.data);
  return { ...res, output };
}

function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;

  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }

  if (typeof a === "object") {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    for (const k of keysA) {
      if (!Object.hasOwn(b, k) || !deepEqual(a[k], b[k])) return false;
    }
    return true;
  }

  return false;
}

export function diffJson(originalRaw, modifiedRaw) {
  const origCheck = validateJson(originalRaw);
  const modCheck = validateJson(modifiedRaw);

  if (!origCheck.valid || !modCheck.valid) {
    return {
      valid: false,
      origError: origCheck.valid ? null : origCheck,
      modError: modCheck.valid ? null : modCheck,
      differences: [],
      summary: { total: 0, added: 0, removed: 0, modified: 0 },
    };
  }

  const differences = [];

  function compare(a, b, path) {
    if (deepEqual(a, b)) return;

    const typeA = getValueType(a);
    const typeB = getValueType(b);

    if (typeA !== typeB) {
      differences.push({
        kind: "modified",
        path,
        oldValue: a,
        newValue: b,
        oldType: typeA,
        newType: typeB,
        detail: `Type changed from ${typeA} to ${typeB}`,
      });
      return;
    }

    if (typeA === "object") {
      const allKeys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)]));
      for (const key of allKeys) {
        const nextPath = formatJsonPath(path, key);
        const inA = Object.hasOwn(a, key);
        const inB = Object.hasOwn(b, key);

        if (!inA && inB) {
          differences.push({
            kind: "added",
            path: nextPath,
            oldValue: undefined,
            newValue: b[key],
            oldType: null,
            newType: getValueType(b[key]),
            detail: "Key added",
          });
        } else if (inA && !inB) {
          differences.push({
            kind: "removed",
            path: nextPath,
            oldValue: a[key],
            newValue: undefined,
            oldType: getValueType(a[key]),
            newType: null,
            detail: "Key removed",
          });
        } else {
          compare(a[key], b[key], nextPath);
        }
      }
      return;
    }

    if (typeA === "array") {
      const maxLen = Math.max(a.length, b.length);
      for (let idx = 0; idx < maxLen; idx++) {
        const nextPath = formatJsonPath(path, idx);
        if (idx >= a.length) {
          differences.push({
            kind: "added",
            path: nextPath,
            oldValue: undefined,
            newValue: b[idx],
            oldType: null,
            newType: getValueType(b[idx]),
            detail: "Array item added",
          });
        } else if (idx >= b.length) {
          differences.push({
            kind: "removed",
            path: nextPath,
            oldValue: a[idx],
            newValue: undefined,
            oldType: getValueType(a[idx]),
            newType: null,
            detail: "Array item removed",
          });
        } else {
          compare(a[idx], b[idx], nextPath);
        }
      }
      return;
    }

    differences.push({
      kind: "modified",
      path,
      oldValue: a,
      newValue: b,
      oldType: typeA,
      newType: typeB,
      detail: "Value changed",
    });
  }

  compare(origCheck.data, modCheck.data, "$");

  const summary = {
    total: differences.length,
    added: differences.filter((d) => d.kind === "added").length,
    removed: differences.filter((d) => d.kind === "removed").length,
    modified: differences.filter((d) => d.kind === "modified").length,
  };

  return {
    valid: true,
    origError: null,
    modError: null,
    differences,
    summary,
  };
}

function detectStringPattern(str) {
  if (/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?)?$/.test(str)) {
    return "ISO Date";
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) {
    return "Email";
  }
  if (/^https?:\/\/\S+$/i.test(str)) {
    return "URL";
  }
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(str)) {
    return "UUID";
  }
  return null;
}

export function analyzeApiResponse(raw) {
  const check = validateJson(raw);
  if (!check.valid) return { ...check, analysis: null };

  const stats = {
    objects: 0,
    arrays: 0,
    keys: 0,
    values: 0,
    maxDepth: 0,
  };

  const typeCounts = {
    object: 0,
    array: 0,
    string: 0,
    number: 0,
    boolean: 0,
    null: 0,
  };

  const semanticPatterns = {};
  const nullPaths = [];
  const emptyStringPaths = [];
  const emptyCollectionPaths = [];
  const missingKeyFindings = [];
  const collections = [];

  function walk(node, path, depth) {
    stats.maxDepth = Math.max(stats.maxDepth, depth);
    const type = getValueType(node);
    typeCounts[type] = (typeCounts[type] || 0) + 1;

    if (type === "object") {
      stats.objects++;
      const keys = Object.keys(node);
      if (keys.length === 0) {
        emptyCollectionPaths.push({ path, kind: "Empty Object ({})" });
      }
      for (const k of keys) {
        stats.keys++;
        walk(node[k], formatJsonPath(path, k), depth + 1);
      }
      return;
    }

    if (type === "array") {
      stats.arrays++;
      collections.push({ path, length: node.length });
      if (node.length === 0) {
        emptyCollectionPaths.push({ path, kind: "Empty Array ([])" });
      } else {
        // Detect missing keys across object items inside this array
        const objectItems = [];
        const allItemKeys = new Set();
        node.forEach((item, idx) => {
          if (getValueType(item) === "object") {
            objectItems.push({ idx, item });
            Object.keys(item).forEach((k) => allItemKeys.add(k));
          }
        });

        if (objectItems.length > 1 && allItemKeys.size > 0) {
          for (const { idx, item } of objectItems) {
            for (const key of allItemKeys) {
              if (!Object.hasOwn(item, key)) {
                missingKeyFindings.push({
                  path: formatJsonPath(formatJsonPath(path, idx), key),
                  key,
                  reason: `Missing property '${key}' present in sibling objects of ${path}`,
                });
              }
            }
          }
        }

        node.forEach((item, idx) => {
          walk(item, formatJsonPath(path, idx), depth + 1);
        });
      }
      return;
    }

    stats.values++;
    if (type === "null") {
      nullPaths.push({ path });
    } else if (type === "string") {
      if (node.trim() === "") {
        emptyStringPaths.push({ path, isWhitespaceOnly: node.length > 0 });
      } else {
        const pattern = detectStringPattern(node);
        if (pattern) {
          semanticPatterns[pattern] = (semanticPatterns[pattern] || 0) + 1;
        }
      }
    }
  }

  walk(check.data, "$", 0);

  const rootType = getValueType(check.data);
  const topLevelKeys = rootType === "object" ? Object.keys(check.data) : [];
  const summaryLines = [];

  if (rootType === "object") {
    summaryLines.push(
      `Root payload is a JSON object with ${topLevelKeys.length} top-level ${topLevelKeys.length === 1 ? "property" : "properties"}${topLevelKeys.length ? ` (${topLevelKeys.slice(0, 8).join(", ")}${topLevelKeys.length > 8 ? ", ..." : ""})` : ""}.`
    );
  } else if (rootType === "array") {
    summaryLines.push(`Root payload is a JSON array containing ${check.data.length} ${check.data.length === 1 ? "item" : "items"}.`);
  } else {
    summaryLines.push(`Root payload is a single ${rootType} value.`);
  }

  summaryLines.push(
    `Structure contains ${stats.objects} ${stats.objects === 1 ? "object" : "objects"}, ${stats.arrays} ${stats.arrays === 1 ? "array" : "arrays"}, ${stats.keys} total ${stats.keys === 1 ? "key" : "keys"}, and ${stats.values} primitive ${stats.values === 1 ? "value" : "values"} across ${stats.maxDepth} nesting ${stats.maxDepth === 1 ? "level" : "levels"}.`
  );

  const issueTotal = nullPaths.length + emptyStringPaths.length + emptyCollectionPaths.length + missingKeyFindings.length;
  if (issueTotal === 0) {
    summaryLines.push("No null values, empty strings, empty collections, or inconsistent object keys were detected.");
  } else {
    summaryLines.push(
      `Found ${nullPaths.length} null ${nullPaths.length === 1 ? "value" : "values"}, ${emptyStringPaths.length} empty ${emptyStringPaths.length === 1 ? "string" : "strings"}, ${emptyCollectionPaths.length} empty ${emptyCollectionPaths.length === 1 ? "collection" : "collections"}, and ${missingKeyFindings.length} missing sibling ${missingKeyFindings.length === 1 ? "property" : "properties"}.`
    );
  }

  return {
    ...check,
    analysis: {
      stats,
      typeCounts,
      semanticPatterns,
      topLevelKeys,
      collections,
      nullPaths,
      emptyStringPaths,
      emptyCollectionPaths,
      missingKeyFindings,
      summaryLines,
    },
  };
}

function canonicalKey(value) {
  if (value === null || typeof value !== "object") {
    return `${typeof value}:${String(value)}`;
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalKey).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalKey(value[k])}`).join(",")}}`;
}

export function checkDataQuality(raw, referenceRaw = "") {
  const inputCheck = validateJson(raw);
  if (!inputCheck.valid) {
    return {
      valid: false,
      inputError: inputCheck,
      referenceError: null,
      errors: [],
      warnings: [],
      checkedReference: false,
    };
  }

  let referenceData = null;
  let checkedReference = false;
  if (typeof referenceRaw === "string" && referenceRaw.trim() !== "") {
    const refCheck = validateJson(referenceRaw);
    if (!refCheck.valid) {
      return {
        valid: false,
        inputError: null,
        referenceError: refCheck,
        errors: [],
        warnings: [],
        checkedReference: false,
      };
    }
    referenceData = refCheck.data;
    checkedReference = true;
  }

  const errors = [];
  const warnings = [];

  function inspectNode(node, path) {
    const type = getValueType(node);

    if (type === "null") {
      warnings.push({
        kind: "Null Value",
        path,
        message: "Value is null.",
      });
      return;
    }

    if (type === "string") {
      if (node.trim() === "") {
        warnings.push({
          kind: "Empty String",
          path,
          message: node.length === 0 ? "String value is empty (\"\")." : "String contains only whitespace.",
        });
      }
      return;
    }

    if (type === "array") {
      // Check duplicate values in array
      const seen = new Map();
      const elementTypes = new Set();

      node.forEach((item, idx) => {
        const itemPath = formatJsonPath(path, idx);
        const itemType = getValueType(item);
        elementTypes.add(itemType);

        const sig = canonicalKey(item);
        if (seen.has(sig)) {
          const firstIdx = seen.get(sig);
          const preview = itemType === "object" || itemType === "array" ? JSON.stringify(item).slice(0, 60) : JSON.stringify(item);
          warnings.push({
            kind: "Duplicate Array Value",
            path: itemPath,
            message: `Duplicate value ${preview} (first appeared at index ${firstIdx}).`,
          });
        } else {
          seen.set(sig, idx);
        }

        inspectNode(item, itemPath);
      });

      if (elementTypes.size > 1) {
        warnings.push({
          kind: "Mixed Array Types",
          path,
          message: `Array contains mixed data types: ${Array.from(elementTypes).join(", ")}.`,
        });
      }

      // Check inconsistent types for same key across objects in array
      const keyTypes = new Map();
      node.forEach((item, idx) => {
        if (getValueType(item) === "object") {
          for (const k of Object.keys(item)) {
            const valType = getValueType(item[k]);
            if (valType === "null") continue;
            if (!keyTypes.has(k)) keyTypes.set(k, new Map());
            const mapForK = keyTypes.get(k);
            if (!mapForK.has(valType)) mapForK.set(valType, []);
            mapForK.get(valType).push(idx);
          }
        }
      });

      for (const [k, typeMap] of keyTypes.entries()) {
        if (typeMap.size > 1) {
          const breakdown = Array.from(typeMap.entries())
            .map(([t, idxs]) => `${t} (at index ${idxs.slice(0, 3).join(", ")}${idxs.length > 3 ? ", ..." : ""})`)
            .join(" vs ");
          errors.push({
            kind: "Unexpected Data Type",
            path: `${path}[*].${k}`,
            message: `Inconsistent types for property '${k}' across array items: ${breakdown}.`,
          });
        }
      }
      return;
    }

    if (type === "object") {
      for (const key of Object.keys(node)) {
        inspectNode(node[key], formatJsonPath(path, key));
      }
    }
  }

  function compareReference(actual, ref, path) {
    const actualType = getValueType(actual);
    const refType = getValueType(ref);

    if (actualType !== refType) {
      errors.push({
        kind: "Unexpected Data Type",
        path,
        message: `Expected type '${refType}' from reference structure, but got '${actualType}'.`,
      });
      return;
    }

    if (refType === "object") {
      const refKeys = Object.keys(ref);
      const actualKeys = Object.keys(actual);

      for (const rk of refKeys) {
        const nextPath = formatJsonPath(path, rk);
        if (!Object.hasOwn(actual, rk)) {
          errors.push({
            kind: "Missing Required Field",
            path: nextPath,
            message: `Required field '${rk}' from reference structure is missing.`,
          });
        } else {
          compareReference(actual[rk], ref[rk], nextPath);
        }
      }

      for (const ak of actualKeys) {
        if (!Object.hasOwn(ref, ak)) {
          warnings.push({
            kind: "Unexpected Field",
            path: formatJsonPath(path, ak),
            message: `Field '${ak}' is not defined in the reference structure.`,
          });
        }
      }
      return;
    }

    if (refType === "array" && ref.length > 0) {
      const itemSchema = ref[0];
      actual.forEach((item, idx) => {
        compareReference(item, itemSchema, formatJsonPath(path, idx));
      });
    }
  }

  inspectNode(inputCheck.data, "$");
  if (checkedReference) {
    compareReference(inputCheck.data, referenceData, "$");
  }

  return {
    valid: true,
    inputError: null,
    referenceError: null,
    errors,
    warnings,
    checkedReference,
  };
}

export function analyzeJsonSizeAndStructure(raw) {
  const check = validateJson(raw);
  if (!check.valid) return { ...check, report: null };

  const rawBytes = getUtf8Bytes(raw);
  const formattedString = JSON.stringify(check.data, null, 2);
  const minifiedString = JSON.stringify(check.data);
  const formattedBytes = getUtf8Bytes(formattedString);
  const minifiedBytes = getUtf8Bytes(minifiedString);

  let totalKeys = 0;
  let totalObjects = 0;
  let totalArrays = 0;
  let maxDepth = 0;
  let deepestPath = "$";

  const deepPaths = [];
  const largeArrays = [];
  const largeObjects = [];

  const DEEP_THRESHOLD = 5;
  const LARGE_ARRAY_THRESHOLD = 20;
  const LARGE_OBJECT_THRESHOLD = 15;

  function walk(node, path, depth) {
    if (depth > maxDepth) {
      maxDepth = depth;
      deepestPath = path;
    }
    if (depth >= DEEP_THRESHOLD) {
      deepPaths.push({ path, depth });
    }

    const type = getValueType(node);
    if (type === "object") {
      totalObjects++;
      const keys = Object.keys(node);
      totalKeys += keys.length;
      if (keys.length >= LARGE_OBJECT_THRESHOLD) {
        largeObjects.push({
          path,
          keyCount: keys.length,
          serializedBytes: getUtf8Bytes(JSON.stringify(node)),
        });
      }
      for (const k of keys) {
        walk(node[k], formatJsonPath(path, k), depth + 1);
      }
    } else if (type === "array") {
      totalArrays++;
      if (node.length >= LARGE_ARRAY_THRESHOLD) {
        largeArrays.push({
          path,
          length: node.length,
          serializedBytes: getUtf8Bytes(JSON.stringify(node)),
        });
      }
      node.forEach((item, idx) => {
        walk(item, formatJsonPath(path, idx), depth + 1);
      });
    }
  }

  walk(check.data, "$", 0);

  largeArrays.sort((a, b) => b.length - a.length);
  largeObjects.sort((a, b) => b.keyCount - a.keyCount);

  const suggestions = [];
  if (rawBytes > minifiedBytes) {
    const saved = rawBytes - minifiedBytes;
    const pct = ((saved / rawBytes) * 100).toFixed(1);
    suggestions.push(
      `Measured whitespace overhead: minifying this payload reduces serialized size from ${rawBytes.toLocaleString()} B to ${minifiedBytes.toLocaleString()} B (a ${saved.toLocaleString()} B / ${pct}% size reduction).`
    );
  }
  if (deepPaths.length > 0) {
    suggestions.push(
      `Found ${deepPaths.length} ${deepPaths.length === 1 ? "node" : "nodes"} at depth ${DEEP_THRESHOLD} or deeper (deepest: ${deepestPath} at level ${maxDepth}). Consider flattening intermediate wrapper objects or moving deeply nested details into separate lookups.`
    );
  }
  if (largeArrays.length > 0) {
    const top = largeArrays[0];
    suggestions.push(
      `Large array detected at ${top.path} (${top.length} items, ${formatBytes(top.serializedBytes)}). Consider paginating large lists or projecting only the required fields per item.`
    );
  }
  if (largeObjects.length > 0) {
    const top = largeObjects[0];
    suggestions.push(
      `Wide object detected at ${top.path} (${top.keyCount} keys, ${formatBytes(top.serializedBytes)}). Grouping related fields into sub-objects or trimming unused keys can make the schema easier to maintain.`
    );
  }
  if (suggestions.length === 0) {
    suggestions.push(
      "Structure is compact and shallow: no deeply nested nodes (depth >= 5) or unusually large arrays/objects were detected."
    );
  }

  return {
    ...check,
    report: {
      rawBytes,
      rawKB: +(rawBytes / 1024).toFixed(3),
      formattedBytes,
      formattedKB: +(formattedBytes / 1024).toFixed(3),
      minifiedBytes,
      minifiedKB: +(minifiedBytes / 1024).toFixed(3),
      totalKeys,
      totalObjects,
      totalArrays,
      maxDepth,
      deepestPath,
      deepPaths,
      largeArrays,
      largeObjects,
      suggestions,
      thresholds: {
        deep: DEEP_THRESHOLD,
        largeArray: LARGE_ARRAY_THRESHOLD,
        largeObject: LARGE_OBJECT_THRESHOLD,
      },
    },
  };
}

function parseSampleArray(sampleValue) {
  const trimmed = (sampleValue ?? "").trim();
  if (!trimmed) return ["sample-1", "sample-2"];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // fall through to comma-separated parsing
    }
  }
  return trimmed.split(",").map((part) => {
    const p = part.trim();
    if (p === "true") return true;
    if (p === "false") return false;
    if (p === "null") return null;
    if (p !== "" && !Number.isNaN(Number(p))) return Number(p);
    return p;
  });
}

function parseSampleObject(sampleValue) {
  const trimmed = (sampleValue ?? "").trim();
  if (!trimmed) return { id: 1, label: "sample" };
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // fallback: key:value pairs separated by commas
  }
  const obj = {};
  trimmed.split(",").forEach((pair) => {
    const sep = pair.indexOf(":");
    if (sep > 0) {
      const k = pair.slice(0, sep).trim().replace(/^["']|["']$/g, "");
      const vRaw = pair.slice(sep + 1).trim();
      if (k) {
        if (vRaw === "true") obj[k] = true;
        else if (vRaw === "false") obj[k] = false;
        else if (vRaw === "null") obj[k] = null;
        else if (vRaw !== "" && !Number.isNaN(Number(vRaw))) obj[k] = Number(vRaw);
        else obj[k] = vRaw.replace(/^["']|["']$/g, "");
      }
    }
  });
  return Object.keys(obj).length ? obj : { note: trimmed };
}

function buildFieldValue(field, recordIndex, varyPerRecord) {
  const { type, sampleValue } = field;
  const raw = sampleValue ?? "";

  if (type === "string") {
    const base = raw || "sample";
    if (!varyPerRecord) return base;
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(base)) {
      const [local, domain] = base.split("@");
      return `${local}+${recordIndex + 1}@${domain}`;
    }
    return recordIndex === 0 ? base : `${base} ${recordIndex + 1}`;
  }

  if (type === "number") {
    const num = Number(raw);
    const base = raw.trim() !== "" && Number.isFinite(num) ? num : 1;
    return varyPerRecord ? base + recordIndex : base;
  }

  if (type === "boolean") {
    const normalized = String(raw).trim().toLowerCase();
    const base = normalized === "false" || normalized === "0" ? false : true;
    return varyPerRecord && recordIndex % 2 === 1 ? !base : base;
  }

  if (type === "array") {
    const arr = parseSampleArray(raw);
    if (!varyPerRecord) return arr;
    return arr.map((item) => (typeof item === "number" ? item + recordIndex : item));
  }

  if (type === "object") {
    const obj = parseSampleObject(raw);
    if (!varyPerRecord) return obj;
    const copy = structuredClone(obj);
    if (typeof copy.id === "number") copy.id += recordIndex;
    return copy;
  }

  return raw;
}

export function generateTestJson(fields, options = {}) {
  const {
    count = 3,
    varyPerRecord = true,
    wrapObject = false,
    rootKey = "records",
    indent = 2,
  } = options;

  const safeCount = Math.max(1, Math.min(100, Number(count) || 1));
  const validFields = fields.filter((f) => f.name && f.name.trim() !== "");

  const records = [];
  for (let i = 0; i < safeCount; i++) {
    const record = {};
    for (const field of validFields) {
      record[field.name.trim()] = buildFieldValue(field, i, varyPerRecord);
    }
    records.push(record);
  }

  let payload;
  if (wrapObject) {
    const safeRootKey = rootKey.trim() || "records";
    payload = {
      count: records.length,
      [safeRootKey]: records,
    };
  } else {
    payload = safeCount === 1 ? records[0] : records;
  }

  return {
    data: payload,
    json: JSON.stringify(payload, null, indent),
  };
}
