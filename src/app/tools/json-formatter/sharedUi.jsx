"use client";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import s from "./JsonFormatter.module.css";

export async function copyText(text) {
  if (!text && text !== "") return false;
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function downloadJsonFile(content, filename = "data.json") {
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function StatusBanner({ variant = "info", title, children }) {
  const variantClass =
    variant === "success"
      ? s.bannerSuccess
      : variant === "error"
      ? s.bannerError
      : variant === "warning"
      ? s.bannerWarning
      : s.bannerInfo;

  const IconComp =
    variant === "success"
      ? CheckCircle2
      : variant === "error"
      ? AlertCircle
      : variant === "warning"
      ? AlertTriangle
      : Info;

  return (
    <div className={`${s.banner} ${variantClass}`} role={variant === "error" ? "alert" : "status"}>
      <IconComp size={20} className={s.bannerIcon} aria-hidden="true" />
      <div className={s.bannerBody}>
        {title && <div className={s.bannerTitle}>{title}</div>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function JsonErrorDetails({ result, label = "JSON Error" }) {
  if (!result || result.valid) return null;

  if (result.empty) {
    return (
      <StatusBanner variant="info" title="No JSON provided">
        {result.error}
      </StatusBanner>
    );
  }

  return (
    <StatusBanner variant="error" title={label}>
      <div>
        <strong>{result.error}</strong>
        {result.line != null && (
          <span>{` (Line ${result.line}, Column ${result.column ?? 1})`}</span>
        )}
      </div>
      {result.snippet && (
        <pre className={s.codeSnippet} aria-label="Error line preview">
          {`Line ${result.line}: ${result.snippet}`}
        </pre>
      )}
      {result.hints && result.hints.length > 0 && (
        <ul className={s.hintList}>
          {result.hints.slice(0, 5).map((h, i) => (
            <li key={`${h.kind}-${h.line}-${h.column}-${i}`}>
              <strong>{`Line ${h.line}, Col ${h.column}: `}</strong>
              {h.message}
            </li>
          ))}
        </ul>
      )}
    </StatusBanner>
  );
}
