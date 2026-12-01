"use client";

import { useMemo, useRef } from "react";
import { highlightCode } from "@/lib/highlight";

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language: string;
  placeholder?: string;
  showLineNumbers?: boolean;
  wordWrap?: boolean;
}

export function CodeEditor({
  value,
  onChange,
  language,
  placeholder,
  showLineNumbers = true,
  wordWrap = false,
}: CodeEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const lines = useMemo(() => value.split("\n"), [value]);
  const highlightedHtml = useMemo(() => {
    const source = value.endsWith("\n") ? `${value} ` : value;
    return highlightCode(source, language).html;
  }, [value, language]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = `${value.slice(0, start)}  ${value.slice(end)}`;
      onChange(next);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 2;
          textareaRef.current.selectionEnd = start + 2;
        }
      });
    }
  };

  const wrapClasses = wordWrap
    ? "whitespace-pre-wrap break-words"
    : "whitespace-pre";

  return (
    <div className="flex min-h-[360px] max-h-[600px] overflow-auto bg-zinc-950/60 font-mono text-sm leading-6">
      {showLineNumbers && (
        <div
          aria-hidden="true"
          className="select-none border-r border-zinc-800/70 bg-zinc-950/80 px-3 py-4 text-right text-xs leading-6 text-zinc-600"
        >
          {lines.map((_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>
      )}

      {/* Synchronized overlay grid */}
      <div className="relative grid flex-1 min-w-0">
        <pre
          aria-hidden="true"
          className={`col-start-1 row-start-1 m-0 p-4 font-mono text-sm leading-6 ${wrapClasses} pointer-events-none`}
        >
          <code
            className="hljs block font-mono text-sm leading-6"
            dangerouslySetInnerHTML={{
              __html:
                value.length > 0
                  ? highlightedHtml
                  : `<span class="text-zinc-600">${placeholder ?? ""}</span>`,
            }}
          />
        </pre>

        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          spellCheck={wordWrap}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          aria-label={
            language === "markdown" ? "Editor de Markdown" : "Editor de código"
          }
          className={`col-start-1 row-start-1 w-full h-full min-h-[360px] resize-none overflow-hidden bg-transparent p-4 font-mono text-sm leading-6 ${wrapClasses} text-transparent caret-emerald-400 selection:bg-emerald-500/30 focus:outline-none`}
        />
      </div>
    </div>
  );
}
