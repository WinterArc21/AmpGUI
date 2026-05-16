"use client";

import { AgentActivity, ChatMessage, RunSummary } from "@/lib/types";
import { workspaceLabel } from "@/lib/workspace";
import { MessageBubble } from "./message-bubble";
import { useRef, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  CircleDot,
  Clock,
  Copy,
  FileText,
  Loader2,
  Search,
  Terminal,
  X,
} from "lucide-react";
import { RichText } from "./rich-text";

interface ChatAreaProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  streamingContent: string;
  activity: AgentActivity[];
  runSummary: RunSummary | null;
  error: string | null;
  threadTitle: string;
  onPromptSuggestion: (prompt: string) => void;
  historyStatus?: "idle" | "loading" | "refreshing";
}

const suggestions = [
  "Review this codebase and identify the highest leverage improvements.",
  "Plan a clean implementation before editing. Do not write code yet.",
  "Run the tests, inspect failures, and fix the root cause.",
  "Use subagents where useful and summarize the changed files.",
];

export function ChatArea({
  messages,
  isStreaming,
  streamingContent,
  activity,
  runSummary,
  error,
  threadTitle,
  onPromptSuggestion,
  historyStatus = "idle",
}: ChatAreaProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [activityOpen, setActivityOpen] = useState(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent, activity.length]);

  const isEmpty = messages.length === 0 && !isStreaming && historyStatus === "idle";
  const isLoadingHistory = messages.length === 0 && historyStatus === "loading";

  return (
    <div className="flex-1 overflow-y-auto bg-[radial-gradient(circle_at_top,#fffdf7_0%,#fef9f0_42%,#fbf3e4_100%)]">
      {isLoadingHistory ? (
        <HistoryLoadingState threadTitle={threadTitle} />
      ) : isEmpty ? (
        <EmptyState onPromptSuggestion={onPromptSuggestion} />
      ) : (
        <div className="mx-auto max-w-4xl px-5 py-6">
          <div className="mb-6 flex items-start justify-between gap-4 border-b border-cream-200 pb-4">
            <div className="min-w-0">
              <h2 className="truncate font-serif text-xl font-semibold text-charcoal-800">
                {threadTitle}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-charcoal-400">
                <span>{messages.length} messages</span>
                {runSummary?.mode && <span>Mode: {runSummary.mode}</span>}
                {runSummary?.cwd && <span className="max-w-[360px] truncate">Workspace: {workspaceLabel(runSummary.cwd)}</span>}
                {historyStatus === "refreshing" && (
                  <span className="inline-flex items-center gap-1 text-warm-accent">
                    <Loader2 size={11} className="animate-spin" />
                    Refreshing history
                  </span>
                )}
              </div>
            </div>
            <div className="hidden items-center gap-2 sm:flex">
              {activity.length > 0 && (
                <button
                  onClick={() => setActivityOpen(true)}
                  className="flex items-center gap-2 rounded-full border border-cream-300 bg-cream-50 px-3 py-1.5 text-xs text-charcoal-500 transition-colors hover:bg-cream-100 hover:text-charcoal-700"
                >
                  <Terminal size={13} />
                  {activity.length} events
                </button>
              )}
              {runSummary?.durationMs ? (
                <div className="flex items-center gap-2 rounded-full border border-cream-300 bg-cream-50 px-3 py-1.5 text-xs text-charcoal-500">
                  <Clock size={13} />
                  {(runSummary.durationMs / 1000).toFixed(1)}s
                </div>
              ) : null}
            </div>
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              >
                <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {activity.length > 0 && (
            <ActivityRail activity={activity} isStreaming={isStreaming} onOpen={() => setActivityOpen(true)} />
          )}

          <div className="space-y-6">
            <AnimatePresence>
              {messages.map((msg) => (
                <MessageBubble key={msg.id} message={msg} />
              ))}
            </AnimatePresence>

            {isStreaming && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex gap-3"
              >
                <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-warm-accent shadow-sm">
                  <Bot size={15} className="text-white" />
                </div>
                <div className="min-w-0 flex-1 rounded-2xl border border-cream-200 bg-cream-50 px-4 py-3 text-sm text-charcoal-700 shadow-sm">
                  {streamingContent ? (
                    <RichText content={streamingContent} streaming />
                  ) : (
                    <div className="flex items-center gap-2 text-charcoal-400">
                      <Loader2 size={14} className="animate-spin" />
                      <span className="text-sm">Amp is preparing the run...</span>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </div>

          <div ref={bottomRef} />
        </div>
      )}

      <ActivityDrawer open={activityOpen} onClose={() => setActivityOpen(false)} activity={activity} isStreaming={isStreaming} />
    </div>
  );
}

function HistoryLoadingState({ threadTitle }: { threadTitle: string }) {
  return (
    <div className="flex h-full items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border border-cream-300 bg-cream-50 px-5 py-4 text-center shadow-sm"
      >
        <Loader2 size={18} className="mx-auto mb-3 animate-spin text-warm-accent" />
        <div className="font-serif text-lg font-semibold text-charcoal-800">Opening conversation</div>
        <div className="mt-1 max-w-sm truncate text-sm text-charcoal-400">{threadTitle}</div>
      </motion.div>
    </div>
  );
}

function EmptyState({ onPromptSuggestion }: { onPromptSuggestion: (prompt: string) => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="max-w-2xl text-center"
      >
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-charcoal-800 shadow-lg shadow-charcoal-900/10">
          <Bot size={25} className="text-cream-100" />
        </div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.22em] text-warm-accent">
          Coding agent workbench
        </p>
        <h2 className="mb-3 font-serif text-4xl font-semibold tracking-tight text-charcoal-800">
          Amp, without the terminal friction.
        </h2>
        <p className="mx-auto max-w-xl text-sm leading-relaxed text-charcoal-500">
          Pick a workspace, choose an Amp mode, paste screenshots or UI references, and stream a full agent run while keeping recent threads one click away.
        </p>
        <div className="mt-8 grid gap-2 text-left sm:grid-cols-2">
          {suggestions.map((suggestion, i) => (
            <motion.button
              key={suggestion}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 + i * 0.07 }}
              onClick={() => onPromptSuggestion(suggestion)}
              className="rounded-xl border border-cream-300 bg-cream-50 px-4 py-3 text-left text-sm text-charcoal-600 shadow-sm transition-all hover:-translate-y-0.5 hover:border-warm-accent/40 hover:text-charcoal-800"
            >
              {suggestion}
            </motion.button>
          ))}
        </div>
      </motion.div>
    </div>
  );
}

function ActivityRail({
  activity,
  isStreaming,
  onOpen,
}: {
  activity: AgentActivity[];
  isStreaming: boolean;
  onOpen: () => void;
}) {
  const visible = activity.slice(-6);
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="mb-5 rounded-2xl border border-cream-300 bg-cream-50/80 p-3 shadow-sm"
    >
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-charcoal-400">
          <Terminal size={13} />
          Live agent activity
        </div>
        <div className="flex items-center gap-3">
          {isStreaming && (
            <span className="flex items-center gap-1.5 text-xs text-warm-accent">
              <CircleDot size={12} className="animate-pulse" /> Running
            </span>
          )}
          <button onClick={onOpen} className="text-xs font-medium text-charcoal-400 transition-colors hover:text-charcoal-700">
            Open drawer
          </button>
        </div>
      </div>
      <div className="space-y-1.5">
        {visible.map((item) => (
          <div key={`${item.id}-${item.timestamp}`} className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-xs text-charcoal-600">
            <ActivityIcon item={item} />
            <div className="min-w-0">
              <div className="font-medium text-charcoal-700">{item.title}</div>
              {item.detail && <div className="max-w-[680px] truncate text-charcoal-400">{item.detail}</div>}
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

function ActivityDrawer({
  open,
  onClose,
  activity,
  isStreaming,
}: {
  open: boolean;
  onClose: () => void;
  activity: AgentActivity[];
  isStreaming: boolean;
}) {
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = activity.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [item.kind, item.title, item.detail, item.raw]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(q));
  });

  const copy = async (item: AgentActivity) => {
    await navigator.clipboard.writeText(item.raw || item.detail || item.title);
    setCopiedId(item.id);
    window.setTimeout(() => setCopiedId(null), 1200);
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.button
            aria-label="Close activity drawer overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-30 bg-charcoal-900/18"
          />
          <motion.aside
            initial={{ x: 420, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 420, opacity: 0 }}
            transition={{ type: "spring", stiffness: 280, damping: 32 }}
            className="fixed right-0 top-0 z-40 flex h-screen w-full max-w-[420px] flex-col border-l border-cream-300 bg-cream-50 shadow-2xl"
          >
            <div className="border-b border-cream-200 px-4 py-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-warm-accent">
                    <Terminal size={13} />
                    Activity drawer
                  </div>
                  <h3 className="mt-1 font-serif text-xl font-semibold text-charcoal-800">Agent run details</h3>
                  <p className="mt-1 text-xs text-charcoal-400">
                    {activity.length} captured events{isStreaming ? " while running" : ""}
                  </p>
                </div>
                <button onClick={onClose} className="rounded-lg p-1.5 text-charcoal-400 transition-colors hover:bg-cream-200 hover:text-charcoal-700">
                  <X size={16} />
                </button>
              </div>

              <label className="mt-3 flex items-center gap-2 rounded-xl border border-cream-300 bg-cream-100 px-3 py-2 text-sm text-charcoal-500 focus-within:border-warm-accent/60">
                <Search size={14} className="text-charcoal-300" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter tools, stderr, results"
                  className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-charcoal-300"
                />
              </label>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {filtered.length > 0 ? (
                <div className="space-y-2">
                  {filtered.map((item) => (
                    <article key={`${item.id}-${item.timestamp}`} className="rounded-2xl border border-cream-200 bg-cream-100 p-3">
                      <div className="flex items-start gap-2">
                        <ActivityIcon item={item} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h4 className="text-sm font-semibold text-charcoal-800">{item.title}</h4>
                              <div className="mt-0.5 flex flex-wrap gap-2 text-[11px] text-charcoal-400">
                                <span>{item.kind}</span>
                                <span>{formatTime(item.timestamp)}</span>
                                {item.status && <span>{item.status}</span>}
                              </div>
                            </div>
                            <button
                              onClick={() => void copy(item)}
                              className="rounded-md p-1.5 text-charcoal-300 transition-colors hover:bg-cream-200 hover:text-charcoal-700"
                              title="Copy detail"
                            >
                              {copiedId === item.id ? <CheckCircle2 size={14} /> : <Copy size={14} />}
                            </button>
                          </div>
                          {item.detail && <p className="mt-2 text-xs leading-relaxed text-charcoal-500">{item.detail}</p>}
                          {Boolean(item.input) && (
                            <pre className="mt-2 max-h-40 overflow-auto rounded-xl border border-cream-300 bg-cream-50 p-2 font-mono text-[11px] leading-relaxed text-charcoal-600">
                              {JSON.stringify(item.input, null, 2)}
                            </pre>
                          )}
                          {item.raw && !item.input && (
                            <pre className="mt-2 max-h-48 overflow-auto rounded-xl border border-charcoal-800 bg-charcoal-900 p-2 font-mono text-[11px] leading-relaxed text-cream-100">
                              {item.raw}
                            </pre>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="flex h-full items-center justify-center text-center text-sm text-charcoal-400">
                  <div>
                    <FileText size={20} className="mx-auto mb-2" />
                    No matching activity
                  </div>
                </div>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function ActivityIcon({ item }: { item: AgentActivity }) {
  if (item.status === "success") return <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-green-700" />;
  if (item.status === "error") return <AlertCircle size={14} className="mt-0.5 shrink-0 text-red-700" />;
  if (item.kind === "stderr") return <Terminal size={14} className="mt-0.5 shrink-0 text-charcoal-400" />;
  return <CircleDot size={14} className="mt-0.5 shrink-0 text-warm-accent" />;
}

function formatTime(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
