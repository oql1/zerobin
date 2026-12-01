import hljs from "highlight.js";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Highlight source code to safe HTML using highlight.js.
 * For "plain" / "plaintext", returns escaped HTML with no token colors.
 * Falls back to auto-detection if no valid language is provided.
 */
export function highlightCode(
  code: string,
  language?: string
): { html: string; detectedLanguage: string } {
  const normalized = language?.trim().toLowerCase();

  if (normalized === "plain" || normalized === "plaintext") {
    return { html: escapeHtml(code), detectedLanguage: "texto" };
  }

  if (normalized && hljs.getLanguage(normalized)) {
    const result = hljs.highlight(code, {
      language: normalized,
      ignoreIllegals: true,
    });
    return { html: result.value, detectedLanguage: normalized };
  }

  const auto = hljs.highlightAuto(code);
  return {
    html: auto.value,
    detectedLanguage: auto.language || "texto",
  };
}
