"use client";

import { useState } from "react";
import { Check } from "./ui";

export function CodeBlock({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="group relative border border-line bg-[#050507]">
      <div className="flex items-center justify-between border-b border-line-soft px-4 py-2">
        <span className="label">{label ?? "shell"}</span>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            } catch {
              /* clipboard blocked */
            }
          }}
          className="label flex items-center gap-1.5 transition-colors hover:text-acid"
        >
          {copied ? <Check size={10} /> : null}
          {copied ? "copied" : "copy"}
        </button>
      </div>
      <pre className="thin-scroll overflow-x-auto p-4">
        <code className="mono text-[11.5px] leading-[1.9] text-ink/85">{code}</code>
      </pre>
    </div>
  );
}
