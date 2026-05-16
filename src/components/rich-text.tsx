"use client";

import { Check, Copy } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useState, type ReactNode } from "react";

interface RichTextProps {
  content: string;
  inverted?: boolean;
  streaming?: boolean;
}

const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:", "file:"]);

export function RichText({ content, inverted = false, streaming = false }: RichTextProps) {
  return (
    <div className={streaming ? "streaming-cursor" : undefined}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeUrlTransform}
        components={{
          a: ({ children, href }) => (
            <a
              href={href || "#"}
              target="_blank"
              rel="noreferrer"
              className={
                inverted
                  ? "underline decoration-cream-50/40 underline-offset-2"
                  : "text-warm-accent underline decoration-warm-accent/30 underline-offset-2"
              }
            >
              {children}
            </a>
          ),
          blockquote: ({ children }) => (
            <blockquote
              className={`my-2 border-l-2 pl-3 italic ${
                inverted ? "border-cream-50/30 text-cream-200" : "border-warm-accent/50 text-charcoal-500"
              }`}
            >
              {children}
            </blockquote>
          ),
          code: ({ className, children, ...props }: any) => {
            const match = /language-(\w+)/.exec(className || "");
            const code = String(children).replace(/\n$/, "");
            const inline = !String(children).includes("\n") && !className;

            if (inline) {
              return (
                <code className={inverted ? "bg-cream-50/10 text-cream-100" : undefined} {...props}>
                  {children}
                </code>
              );
            }

            return <CodeBlock language={match?.[1] || "text"} code={code} />;
          },
          h1: ({ children }) => <Heading level={1} inverted={inverted}>{children}</Heading>,
          h2: ({ children }) => <Heading level={2} inverted={inverted}>{children}</Heading>,
          h3: ({ children }) => <Heading level={3} inverted={inverted}>{children}</Heading>,
          h4: ({ children }) => <Heading level={4} inverted={inverted}>{children}</Heading>,
          hr: () => <hr className={inverted ? "my-3 border-cream-50/20" : "my-3 border-cream-300"} />,
          li: ({ children, className }) => (
            <li className={`${className || ""} my-0.5 pl-1 marker:text-warm-accent`}>{children}</li>
          ),
          ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
          p: ({ children }) => <p className="my-1.5 leading-relaxed first:mt-0 last:mb-0">{children}</p>,
          pre: ({ children }) => <>{children}</>,
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-xl border border-cream-300">
              <table className="min-w-full border-collapse text-left text-xs">{children}</table>
            </div>
          ),
          tbody: ({ children }) => <tbody>{children}</tbody>,
          td: ({ children }) => <td className="border-t border-cream-200 px-3 py-2 align-top">{children}</td>,
          th: ({ children }) => <th className="border-b border-cream-300 px-3 py-2 font-semibold">{children}</th>,
          thead: ({ children }) => <thead className={inverted ? "bg-cream-50/10" : "bg-cream-200"}>{children}</thead>,
          tr: ({ children }) => <tr>{children}</tr>,
          ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

function safeUrlTransform(url: string): string {
  if (url.startsWith("#") || url.startsWith("/")) return url;
  try {
    const parsed = new URL(url);
    return SAFE_PROTOCOLS.has(parsed.protocol) ? url : "#";
  } catch {
    return url;
  }
}

function Heading({ children, level, inverted }: { children: ReactNode; level: 1 | 2 | 3 | 4; inverted: boolean }) {
  const size = level === 1 ? "text-xl" : level === 2 ? "text-lg" : level === 3 ? "text-base" : "text-sm";
  return (
    <div className={`my-2 font-serif font-semibold leading-snug ${size} ${inverted ? "text-cream-50" : "text-charcoal-800"}`}>
      {children}
    </div>
  );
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
