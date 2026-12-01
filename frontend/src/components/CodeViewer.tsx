"use client";

import { useMemo } from "react";
import { highlightCode } from "@/lib/highlight";

interface CodeViewerProps {
  code: string;
  language?: string;
}

export function CodeViewer({ code, language }: CodeViewerProps) {
  const lines = useMemo(() => code.split("\n"), [code]);
  const highlighted = useMemo(
    () => highlightCode(code, language),
    [code, language]
  );

  return (
    <div className="flex overflow-x-auto bg-zinc-950/70 p-4 font-mono text-xs sm:text-sm leading-6">
      <div
        aria-hidden="true"
        className="select-none pr-4 text-right text-xs leading-6 text-zinc-600"
      >
        {lines.map((_, idx) => (
          <div key={idx}>{idx + 1}</div>
        ))}
      </div>
      <pre className="min-w-0 flex-1 overflow-x-auto">
        <code
          className="hljs block leading-6"
          dangerouslySetInnerHTML={{ __html: highlighted.html }}
        />
      </pre>
    </div>
  );
}
