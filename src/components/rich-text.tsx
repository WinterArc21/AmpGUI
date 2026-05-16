"use client";

import { Check, Copy } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

interface RichTextProps {
  content: string;
  inverted?: boolean;
  streaming?: boolean;
}

type Block =
  | { type: "code"; language: string; code: string; key: string }
  | { type: "text"; text: string; key: string };

export function RichText({ content, inverted = false, streaming = false }: RichTextProps) {
  const blocks = useMemo(() => parseBlocks(content), [content]);

  return (
    <div className={streaming ? "streaming-cursor" : undefined}>
      {blocks.map((block) => {
        if (block.type === "code") {
          return <CodeBlock key={block.key} language={block.language} code={block.code} />;
        }
        return <TextBlock key={block.key} text={block.text} inverted={inverted} />;
      })}
    </div>
  );
}

function parseBlocks(content: string): Block[] {
  const blocks: Block[] = [];
  const regex = /```([^\n`]*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = regex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      blocks.push({ type: "text", text: content.slice(lastIndex, match.index), key: `t-${index++}` });
    }
    blocks.push({
      type: "code",
      language: (match[1] || "text").trim(),
      code: match[2] || "",
      key: `c-${index++}`,
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < content.length) {
    blocks.push({ type: "text", text: content.slice(lastIndex), key: `t-${index++}` });
  }

  return blocks.length ? blocks : [{ type: "text", text: content, key: "t-0" }];
}

function TextBlock({ text, inverted }: { text: string; inverted: boolean }) {
  const lines = text.split(/\r?\n/);
  const nodes: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (isTableStart(lines, i)) {
      const tableLines = [line];
      i += 2;
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        tableLines.push(lines[i]);
        i += 1;
      }
      nodes.push(<TableBlock key={`table-${i}`} lines={tableLines} inverted={inverted} />);
      continue;
    }

    nodes.push(renderLine(line, i, inverted));
    i += 1;
  }

  return <div className="space-y-1.5">{nodes}</div>;
}

function renderLine(line: string, index: number, inverted: boolean) {
  if (!line.trim()) return <div key={index} className="h-2" />;

  if (/^\s*---+\s*$/.test(line)) {
    return <hr key={index} className={inverted ? "my-3 border-cream-50/20" : "my-3 border-cream-300"} />;
  }

  const heading = line.match(/^(#{1,4})\s+(.+)$/);
  if (heading) {
    const size =
      heading[1].length === 1 ? "text-xl" : heading[1].length === 2 ? "text-lg" : heading[1].length === 3 ? "text-base" : "text-sm";
    return (
      <div key={index} className={`font-serif font-semibold leading-snug ${size} ${inverted ? "text-cream-50" : "text-charcoal-800"}`}>
        {renderInline(heading[2], inverted)}
      </div>
    );
  }

  const quote = line.match(/^\s*>\s?(.+)$/);
  if (quote) {
    return (
      <blockquote
        key={index}
        className={`border-l-2 pl-3 italic ${inverted ? "border-cream-50/30 text-cream-200" : "border-warm-accent/50 text-charcoal-500"}`}
      >
        {renderInline(quote[1], inverted)}
      </blockquote>
    );
  }

  const task = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.+)$/);
  if (task) {
    const checked = task[1].toLowerCase() === "x";
    return (
      <div key={index} className="flex gap-2">
        <span className={`mt-0.5 inline-flex h-4 w-4 items-center justify-center rounded border text-[10px] ${inverted ? "border-cream-50/35" : "border-cream-400"}`}>
          {checked ? "✓" : ""}
        </span>
        <span className={checked ? "opacity-70 line-through" : undefined}>{renderInline(task[2], inverted)}</span>
      </div>
    );
  }

  const bullet = line.match(/^\s*[-*]\s+(.+)$/);
  if (bullet) {
    return (
      <div key={index} className="flex gap-2">
        <span className={inverted ? "text-cream-300" : "text-warm-accent"}>•</span>
        <span>{renderInline(bullet[1], inverted)}</span>
      </div>
    );
  }

  const numbered = line.match(/^\s*(\d+)\.\s+(.+)$/);
  if (numbered) {
    return (
      <div key={index} className="flex gap-2">
        <span className={inverted ? "text-cream-300" : "text-warm-accent"}>{numbered[1]}.</span>
        <span>{renderInline(numbered[2], inverted)}</span>
      </div>
    );
  }

  return <div key={index}>{renderInline(line, inverted)}</div>;
}

function isTableStart(lines: string[], index: number): boolean {
  const current = lines[index];
  const next = lines[index + 1];
  return /^\s*\|.*\|\s*$/.test(current || "") && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(next || "");
}

function TableBlock({ lines, inverted }: { lines: string[]; inverted: boolean }) {
  const rows = lines.map((line) =>
    line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim())
  );
  const header = rows[0] || [];
  const body = rows.slice(1);

  return (
    <div className="my-3 overflow-x-auto rounded-xl border border-cream-300">
      <table className="min-w-full border-collapse text-left text-xs">
        <thead className={inverted ? "bg-cream-50/10" : "bg-cream-200"}>
          <tr>
            {header.map((cell, i) => (
              <th key={i} className="border-b border-cream-300 px-3 py-2 font-semibold">
                {renderInline(cell, inverted)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, i) => (
            <tr key={i} className={i % 2 === 0 ? (inverted ? "bg-cream-50/5" : "bg-cream-50") : undefined}>
              {row.map((cell, j) => (
                <td key={j} className="border-t border-cream-200 px-3 py-2 align-top">
                  {renderInline(cell, inverted)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function renderInline(text: string, inverted: boolean): ReactNode[] {
  const parts = text.split(/(\[[^\]]+\]\([^\s)]+\)|`[^`]+`|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*]+\*)/g).filter(Boolean);

  return parts.map((part, index) => {
    const link = part.match(/^\[([^\]]+)\]\(([^\s)]+)\)$/);
    if (link) {
      return (
        <a
          key={index}
          href={link[2]}
          target="_blank"
          rel="noreferrer"
          className={inverted ? "underline decoration-cream-50/40 underline-offset-2" : "text-warm-accent underline decoration-warm-accent/30 underline-offset-2"}
        >
          {link[1]}
        </a>
      );
    }

    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={index} className={inverted ? "bg-cream-50/10 text-cream-100" : undefined}>
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("~~") && part.endsWith("~~")) {
      return <del key={index}>{part.slice(2, -2)}</del>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return <span key={index}>{part}</span>;
  });
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const lines = code.trimEnd().split(/\r?\n/);
  const label = language || "text";

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code.trimEnd());
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-charcoal-700/60 bg-charcoal-900 shadow-sm">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
        <span className="font-mono text-[11px] uppercase tracking-wide text-cream-400">
          {label}
        </span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] text-cream-300 transition-colors hover:bg-white/10 hover:text-cream-50"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="!m-0 !rounded-none !border-0 !bg-charcoal-900 !p-0">
        <code className="block min-w-full !bg-transparent !p-0">
          {lines.map((line, index) => (
            <span key={index} className="grid grid-cols-[3rem_1fr] border-b border-white/[0.03] last:border-b-0">
              <span className="select-none bg-white/[0.025] px-3 py-0.5 text-right text-[11px] text-cream-500/55">
                {index + 1}
              </span>
              <span className="px-3 py-0.5 text-cream-100">{line || " "}</span>
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}
