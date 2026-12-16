"use client";
import { useMemo, useState } from "react";
import { ArrowRight, Check, Copy, Download, Plus, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { generateTestJson } from "./jsonUtils";
import { copyText, downloadJsonFile, StatusBanner } from "./sharedUi";
import s from "./JsonFormatter.module.css";

const INITIAL_FIELDS = [
  { id: "f1", name: "id", type: "number", sampleValue: "1001" },
  { id: "f2", name: "fullName", type: "string", sampleValue: "Sara Kim" },
  { id: "f3", name: "email", type: "string", sampleValue: "sara@example.com" },
  { id: "f4", name: "isActive", type: "boolean", sampleValue: "true" },
  { id: "f5", name: "roles", type: "array", sampleValue: '["member", "tester"]' },
  { id: "f6", name: "profile", type: "object", sampleValue: '{"tier": "pro", "id": 1}' },
];

const PLACEHOLDERS = {
  string: "e.g. Sara Kim",
  number: "e.g. 100",
  boolean: "true or false",
  array: 'e.g. ["a", "b"] or a, b',
  object: 'e.g. {"key": "value"}',
};

export default function JsonGeneratorPanel({ onSendToFormatter }) {
  const [fields, setFields] = useState(INITIAL_FIELDS);
  const [recordCount, setRecordCount] = useState(3);
  const [varyPerRecord, setVaryPerRecord] = useState(true);
  const [wrapObject, setWrapObject] = useState(false);
  const [rootKey, setRootKey] = useState("records");
  const [indent, setIndent] = useState(2);
  const [copied, setCopied] = useState(false);

  const generated = useMemo(
    () =>
      generateTestJson(fields, {
        count: recordCount,
        varyPerRecord,
        wrapObject,
        rootKey,
        indent,
      }),
    [fields, recordCount, varyPerRecord, wrapObject, rootKey, indent]
  );

  const hasValidFields = fields.some((f) => f.name.trim() !== "");

  const addField = () => {
    setFields((prev) => [
      ...prev,
      {
        id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: `field${prev.length + 1}`,
        type: "string",
        sampleValue: "sample",
      },
    ]);
  };

  const updateField = (id, patch) => {
    setFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  };

  const removeField = (id) => {
    setFields((prev) => prev.filter((f) => f.id !== id));
  };

  const handleReset = () => {
    setFields(INITIAL_FIELDS);
    setRecordCount(3);
    setVaryPerRecord(true);
    setWrapObject(false);
    setRootKey("records");
    setIndent(2);
  };

  const handleCopy = async () => {
    const ok = await copyText(generated.json);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  const handleDownload = () => {
    downloadJsonFile(generated.json, "test-data.json");
  };

  return (
    <div className={s.panel}>
      <div className={s.panelHead}>
        <div>
          <h2 className={s.panelTitle}>JSON Test Data Generator</h2>
          <p className={s.panelDesc}>
            Define custom fields with string, number, boolean, array, and object types to generate valid sample JSON payloads for APIs and automated tests.
          </p>
        </div>
      </div>

      <div className={s.controlsGrid}>
        <label className={s.controlItem}>
          <span>Number of Records (1–100)</span>
          <input
            type="number"
            min={1}
            max={100}
            className={s.input}
            value={recordCount}
            onChange={(e) => setRecordCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
          />
        </label>

        <label className={s.controlItem}>
          <span>Output Indentation</span>
          <select
            className={s.select}
            value={indent}
            onChange={(e) => setIndent(Number(e.target.value))}
          >
            <option value={2}>2 spaces (Beautified)</option>
            <option value={4}>4 spaces (Beautified)</option>
            <option value={0}>0 spaces (Minified)</option>
          </select>
        </label>

        <div className={s.controlItem}>
          <span>Record Variation</span>
          <label className={s.checkboxLabel}>
            <input
              type="checkbox"
              checked={varyPerRecord}
              onChange={(e) => setVaryPerRecord(e.target.checked)}
            />
            Vary values across records
          </label>
        </div>

        <div className={s.controlItem}>
          <span>Wrap in Envelope Object</span>
          <label className={s.checkboxLabel}>
            <input
              type="checkbox"
              checked={wrapObject}
              onChange={(e) => setWrapObject(e.target.checked)}
            />
            {`Wrap under "${rootKey || "records"}"`}
          </label>
        </div>
      </div>

      {wrapObject && (
        <div style={{ marginBottom: "1rem", maxWidth: 320 }}>
          <label className={s.controlItem}>
            <span>Envelope Array Key Name</span>
            <input
              type="text"
              className={s.input}
              value={rootKey}
              onChange={(e) => setRootKey(e.target.value)}
              placeholder="records"
            />
          </label>
        </div>
      )}

      <div className={s.toolbar}>
        <button type="button" className={s.btnPrimary} onClick={addField}>
          <Plus size={16} aria-hidden="true" />
          Add Field
        </button>
        <button type="button" className={s.btnSecondary} onClick={handleReset}>
          <RotateCcw size={15} aria-hidden="true" />
          Reset Fields
        </button>
        <span className={s.toolbarSpacer} />
        <button type="button" className={s.btnSecondary} onClick={handleCopy} disabled={!hasValidFields}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? "Copied JSON" : "Copy Output"}
        </button>
        <button type="button" className={s.btnSecondary} onClick={handleDownload} disabled={!hasValidFields}>
          <Download size={15} aria-hidden="true" />
          Download .json
        </button>
        <button
          type="button"
          className={s.btnSecondary}
          onClick={() => onSendToFormatter(generated.json)}
          disabled={!hasValidFields}
        >
          <ArrowRight size={15} aria-hidden="true" />
          Open in Formatter
        </button>
      </div>

      <div className={s.editorGrid}>
        <div className={s.editorCol}>
          <div className={s.editorLabelRow}>
            <span className={s.editorLabel}>Field Definitions</span>
            <span className={s.metaPill}>{`${fields.length} ${fields.length === 1 ? "field" : "fields"}`}</span>
          </div>

          {fields.length === 0 ? (
            <div className={s.emptyState}>
              <Sparkles size={28} aria-hidden="true" />
              <p>No fields defined yet. Add a field to start generating JSON.</p>
              <button type="button" className={s.btnPrimary} onClick={addField}>
                <Plus size={15} /> Add Field
              </button>
            </div>
          ) : (
            <div className={s.list}>
              {fields.map((field, index) => (
                <div key={field.id} className={s.fieldRow}>
                  <input
                    type="text"
                    className={s.input}
                    value={field.name}
                    onChange={(e) => updateField(field.id, { name: e.target.value })}
                    placeholder="Field name"
                    aria-label={`Field ${index + 1} name`}
                  />
                  <select
                    className={s.select}
                    value={field.type}
                    onChange={(e) => updateField(field.id, { type: e.target.value })}
                    aria-label={`Field ${index + 1} type`}
                  >
                    <option value="string">string</option>
                    <option value="number">number</option>
                    <option value="boolean">boolean</option>
                    <option value="array">array</option>
                    <option value="object">object</option>
                  </select>
                  <input
                    type="text"
                    className={s.input}
                    value={field.sampleValue}
                    onChange={(e) => updateField(field.id, { sampleValue: e.target.value })}
                    placeholder={PLACEHOLDERS[field.type] || "Sample value"}
                    aria-label={`Field ${index + 1} sample value`}
                  />
                  <button
                    type="button"
                    className={s.btnGhost}
                    onClick={() => removeField(field.id)}
                    aria-label={`Remove field ${field.name || index + 1}`}
                    title="Remove field"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {!hasValidFields && fields.length > 0 && (
            <StatusBanner variant="warning" title="Field names needed">
              Enter at least one non-empty field name to generate JSON properties.
            </StatusBanner>
          )}
        </div>

        <div className={s.editorCol}>
          <div className={s.editorLabelRow}>
            <label htmlFor="generated-json-output" className={s.editorLabel}>
              Generated JSON Output
            </label>
            <span className={s.metaPill}>{`${generated.json.length.toLocaleString()} chars`}</span>
          </div>
          <textarea
            id="generated-json-output"
            className={s.textarea}
            value={generated.json}
            readOnly
            spellCheck={false}
          />
        </div>
      </div>
    </div>
  );
}
