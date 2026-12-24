function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const PII_PATTERNS = {
  email: {
    label: "Email",
    regex: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi,
  },
  phone: {
    label: "Phone",
    regex: /(?<![\d-])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{3})[\s.-]?\d{3,4}[\s.-]?\d{4}(?![\d-])/g,
  },
  bank: {
    label: "Bank / Card",
    regex: /\b(?:[A-Z]{2}\d{2}[A-Z0-9]{10,26}|(?:\d{4}[\s-]?){3,4}\d{1,4}|\d{9,18})\b/g,
  },
};

/**
 * Finds normalized redaction boxes matching a RegExp across inspected pages.
 */
export function findTextPatternMatches(pages, regex, labelPrefix = "Match") {
  const matches = [];
  if (!Array.isArray(pages)) return matches;

  const flags = regex.flags.includes("g") ? regex.flags : `${regex.flags}g`;

  for (const page of pages) {
    for (const item of page.textItems || []) {
      const text = item.str;
      if (!text) continue;

      const localRe = new RegExp(regex.source, flags);
      let m;
      while ((m = localRe.exec(text)) !== null) {
        const matchedText = m[0];
        if (!matchedText) {
          localRe.lastIndex += 1;
          continue;
        }

        const startRatio = m.index / text.length;
        const lengthRatio = matchedText.length / text.length;
        const padX = Math.min(0.003, item.width * 0.05);
        const padY = Math.min(0.002, item.height * 0.08);

        const x = clamp01(item.x + item.width * startRatio - padX);
        const y = clamp01(item.y - padY);
        const width = Math.min(1 - x, Math.max(0.008, item.width * lengthRatio + padX * 2));
        const height = Math.min(1 - y, Math.max(0.008, item.height + padY * 2));

        matches.push({
          pageNumber: page.pageNumber,
          x,
          y,
          width,
          height,
          label: `${labelPrefix}: ${matchedText}`,
          matchedText,
        });
      }
    }
  }

  return matches;
}
