"use client";

import { AmpThread, ThreadLoadState } from "@/lib/types";
import { canonicalWorkspace, projectNameFromWorkspace, workspaceLabel } from "@/lib/workspace";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Star,
  X,
} from "lucide-react";
import { motion } from "framer-motion";
import { useMemo, useState } from "react";

interface SidebarProps {
  threads: AmpThread[];
  activeThreadId: string | null;
  currentWorkspace?: string;
  pinnedThreadIds: string[];
  threadStates: Record<string, ThreadLoadState>;
  onSelectThread: (thread: AmpThread) => void;
  onPrefetchThread?: (thread: AmpThread) => void;
  onOpenThread: (value: string) => void;
  onTogglePin: (threadId: string) => void;
  onNewChat: () => void;
  onRefresh: () => void;
  onClose: () => void;
}

type FilterMode = "all" | "current" | "pinned";

type Group = {
  key: string;
  label: string;
  threads: AmpThread[];
};

function timeAgo(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "unknown";

  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;
  return `${Math.floor(diffDays / 30)}mo ago`;
}

export function Sidebar({
  threads,
  activeThreadId,
  currentWorkspace,
  pinnedThreadIds,
  threadStates,
  onSelectThread,
  onPrefetchThread,
  onOpenThread,
  onTogglePin,
  onNewChat,
  onRefresh,
  onClose,
}: SidebarProps) {
  const [query, setQuery] = useState("");
  const [threadLookup, setThreadLookup] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const pinned = useMemo(() => new Set(pinnedThreadIds), [pinnedThreadIds]);
  const currentWorkspaceKey = canonicalWorkspace(currentWorkspace);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return threads.filter((thread) => {
      const isPinned = pinned.has(thread.id);
      const isCurrent = currentWorkspaceKey
        ? canonicalWorkspace(thread.tree) === currentWorkspaceKey
        : false;

      if (filter === "pinned" && !isPinned) return false;
      if (filter === "current" && !isCurrent) return false;

      if (!q) return true;
      return [thread.title, thread.id, thread.tree, thread.agentMode, workspaceLabel(thread.tree)]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));
    });
  }, [threads, pinned, currentWorkspaceKey, filter, query]);

  const groups = useMemo(() => {
    const map = new Map<string, Group>();
    for (const thread of filtered) {
      const project = projectNameFromWorkspace(thread.tree);
      const key = filter === "pinned" ? "pinned" : project;
      const label = filter === "pinned" ? "Pinned" : project;
      const existing = map.get(key) || { key, label, threads: [] };
      existing.threads.push(thread);
      map.set(key, existing);
    }

    return Array.from(map.values()).map((group) => ({
      ...group,
      threads: group.threads.sort((a, b) => {
        const pinnedDelta = Number(pinned.has(b.id)) - Number(pinned.has(a.id));
        if (pinnedDelta) return pinnedDelta;
        return new Date(b.updated || b.lastUpdated).getTime() - new Date(a.updated || a.lastUpdated).getTime();
      }),
    }));
  }, [filtered, filter, pinned]);

  const counts = useMemo(() => {
    const current = currentWorkspaceKey
      ? threads.filter((thread) => canonicalWorkspace(thread.tree) === currentWorkspaceKey).length
      : 0;
    return {
      all: threads.length,
      current,
      pinned: pinned.size,
    };
  }, [threads, currentWorkspaceKey, pinned]);

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="flex h-full flex-col bg-cream-50">
      <div className="border-b border-cream-200 px-4 py-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-serif text-xl font-semibold tracking-tight text-charcoal-800">
              Amp Workbench
            </h1>
            <p className="mt-0.5 text-[11px] text-charcoal-400">Local coding-agent console</p>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={onRefresh}
              className="rounded-md p-1.5 text-charcoal-400 transition-colors hover:bg-cream-200 hover:text-charcoal-600"
              title="Refresh threads"
            >
              <RefreshCw size={15} />
            </button>
            <button
              onClick={onClose}
              className="rounded-md p-1.5 text-charcoal-400 transition-colors hover:bg-cream-200 hover:text-charcoal-600"
              title="Close sidebar"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-3 px-3 py-3">
        <button
          onClick={onNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-charcoal-800 bg-charcoal-800 px-3 py-2.5 text-sm font-medium text-cream-100 shadow-sm transition-all hover:bg-charcoal-700"
        >
          <Plus size={16} />
          New conversation
        </button>

        <label className="flex items-center gap-2 rounded-xl border border-cream-300 bg-cream-100 px-3 py-2 text-sm text-charcoal-500 transition-colors focus-within:border-warm-accent/60">
          <Search size={14} className="text-charcoal-300" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search title, project, mode"
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-charcoal-300"
          />
        </label>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            const value = threadLookup.trim();
            if (!value) return;
            onOpenThread(value);
            setThreadLookup("");
          }}
          className="flex items-center gap-2 rounded-xl border border-cream-300 bg-cream-100 px-3 py-2 text-sm text-charcoal-500 transition-colors focus-within:border-warm-accent/60"
        >
          <MessageSquare size={14} className="text-charcoal-300" />
          <input
            value={threadLookup}
            onChange={(event) => setThreadLookup(event.target.value)}
            placeholder="Open thread ID or URL"
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-charcoal-300"
          />
          <button
            type="submit"
            className="rounded-md px-2 py-1 text-xs font-medium text-warm-accent transition-colors hover:bg-cream-200"
          >
            Open
          </button>
        </form>

        <div className="grid grid-cols-3 gap-1 rounded-xl border border-cream-300 bg-cream-100 p-1">
          <FilterButton active={filter === "all"} onClick={() => setFilter("all")} label="All" count={counts.all} />
          <FilterButton active={filter === "current"} onClick={() => setFilter("current")} label="Current" count={counts.current} />
          <FilterButton active={filter === "pinned"} onClick={() => setFilter("pinned")} label="Pinned" count={counts.pinned} />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-2">
        <div className="flex items-center justify-between px-3 py-2 text-xs font-medium uppercase tracking-wider text-charcoal-400">
          <span>{filter === "all" ? "Recent by project" : filter === "current" ? "Current workspace" : "Pinned chats"}</span>
          <span>{filtered.length}</span>
        </div>

        <div className="space-y-2">
          {groups.map((group) => {
            const collapsed = collapsedGroups[group.key];
            return (
              <section key={group.key} className="rounded-2xl border border-cream-200 bg-cream-50/70 p-1">
                <button
                  onClick={() => toggleGroup(group.key)}
                  className="flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.16em] text-charcoal-400 hover:bg-cream-100"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                    <span className="truncate">{group.label}</span>
                  </span>
                  <span>{group.threads.length}</span>
                </button>

                {!collapsed && (
                  <div className="space-y-1 pt-1">
                    {group.threads.map((thread, i) => (
                      <ThreadRow
                        key={thread.id}
                        thread={thread}
                        index={i}
                        active={activeThreadId === thread.id}
                        pinned={pinned.has(thread.id)}
                        state={threadStates[thread.id] || "idle"}
                        onSelectThread={onSelectThread}
                        onPrefetchThread={onPrefetchThread}
                        onTogglePin={onTogglePin}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {filtered.length === 0 && (
          <div className="px-3 py-10 text-center">
            <p className="text-sm text-charcoal-400">
              {threads.length === 0 ? "No conversations yet" : "No matching conversations"}
            </p>
            <p className="mt-1 text-xs text-charcoal-300">
              {threads.length === 0 ? "Start a new one to begin" : "Try a different search or filter"}
            </p>
          </div>
        )}
      </div>

      <div className="border-t border-cream-200 px-4 py-3">
        <p className="text-center text-xs text-charcoal-400">
          Cached locally from `amp threads list --json`
        </p>
      </div>
    </div>
  );
}

function FilterButton({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-lg px-2 py-1.5 text-xs transition-colors ${
        active ? "bg-charcoal-800 text-cream-100 shadow-sm" : "text-charcoal-400 hover:bg-cream-200 hover:text-charcoal-700"
      }`}
    >
      <span>{label}</span>
      <span className="ml-1 opacity-70">{count}</span>
    </button>
  );
}

function ThreadRow({
  thread,
  index,
  active,
  pinned,
  state,
  onSelectThread,
  onPrefetchThread,
  onTogglePin,
}: {
  thread: AmpThread;
  index: number;
  active: boolean;
  pinned: boolean;
  state: ThreadLoadState;
  onSelectThread: (thread: AmpThread) => void;
  onPrefetchThread?: (thread: AmpThread) => void;
  onTogglePin: (threadId: string) => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: Math.min(index * 0.01, 0.12), duration: 0.18 }}
      onPointerEnter={() => onPrefetchThread?.(thread)}
      className={`group flex items-start gap-1 rounded-xl border transition-all ${
        active
          ? "border-cream-400 bg-cream-200 text-charcoal-800 shadow-sm"
          : "border-transparent text-charcoal-600 hover:bg-cream-100 hover:text-charcoal-800"
      }`}
    >
      <button
        onClick={() => onSelectThread(thread)}
        onFocus={() => onPrefetchThread?.(thread)}
        className="flex min-w-0 flex-1 items-start gap-2.5 rounded-xl px-2.5 py-2.5 text-left text-sm"
      >
        <MessageSquare
          size={15}
          className={`mt-0.5 flex-shrink-0 ${active ? "text-warm-accent" : "text-charcoal-300 group-hover:text-charcoal-400"}`}
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-start gap-2">
            <p className="line-clamp-2 min-w-0 flex-1 font-medium leading-snug">
              {thread.title || "Untitled"}
            </p>
            <ThreadStatePill state={state} />
          </div>
          <p className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-charcoal-400">
            <span>{timeAgo(thread.updated || thread.lastUpdated)}</span>
            {thread.messageCount > 0 && <span>{thread.messageCount} msg{thread.messageCount !== 1 ? "s" : ""}</span>}
            {thread.agentMode && <span>{thread.agentMode}</span>}
          </p>
          {thread.tree && <p className="mt-1 truncate text-[11px] text-charcoal-300">{workspaceLabel(thread.tree)}</p>}
        </div>
      </button>

      <div className="flex flex-col gap-0.5 py-2 pr-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin(thread.id);
          }}
          className={`rounded-md p-1 transition-colors ${pinned ? "text-warm-accent" : "text-charcoal-300 hover:bg-cream-200 hover:text-charcoal-600"}`}
          title={pinned ? "Unpin" : "Pin"}
        >
          <Star size={13} fill={pinned ? "currentColor" : "none"} />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            void navigator.clipboard.writeText(thread.id);
          }}
          className="rounded-md p-1 text-charcoal-300 transition-colors hover:bg-cream-200 hover:text-charcoal-600"
          title="Copy thread id"
        >
          <Copy size={13} />
        </button>
      </div>
    </motion.div>
  );
}

function ThreadStatePill({ state }: { state: ThreadLoadState }) {
  if (state === "idle") return null;

  const labelByState: Record<Exclude<ThreadLoadState, "idle">, string> = {
    prefetching: "warming",
    loading: "opening",
    refreshing: "refresh",
    cached: "cached",
    error: "error",
  };

  const tone =
    state === "error"
      ? "border-red-200 bg-red-50 text-red-700"
      : state === "cached"
        ? "border-green-200 bg-green-50 text-green-700"
        : "border-cream-300 bg-cream-50 text-warm-accent";

  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] ${tone}`}>
      {(state === "loading" || state === "prefetching" || state === "refreshing") && <Loader2 size={9} className="animate-spin" />}
      {labelByState[state]}
    </span>
  );
}
