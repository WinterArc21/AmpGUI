"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Sidebar } from "@/components/sidebar";
import { ChatArea } from "@/components/chat-area";
import { PromptBox } from "@/components/prompt-box";
import {
  AgentActivity,
  AmpThread,
  ChatMessage,
  ChatOptions,
  ContentBlock,
  ImageAttachment,
  RunSummary,
  StreamEvent,
  ThreadLoadState,
  UsageSummary,
} from "@/lib/types";
import { extractSsePayloads, flushSsePayloads } from "@/lib/sse";
import { buildRecentWorkspaces } from "@/lib/workspace";
import { AnimatePresence, motion } from "framer-motion";

const DEFAULT_OPTIONS: ChatOptions = {
  cwd: "",
  mode: "smart",
  allowAll: false,
  useIde: true,
};

type ThreadPayload = {
  thread?: AmpThread;
  messages: ChatMessage[];
  raw?: unknown;
};

type CachedThreadPayload = {
  data: ThreadPayload;
  fetchedAt: number;
};

type ActiveRun = {
  id: string;
  initialThreadId: string | null;
};

const THREAD_CACHE_MAX_AGE_MS = 2 * 60 * 1000;
const PREFETCH_LIMIT = 8;
const PREFETCH_CONCURRENCY = 2;

export default function Home() {
  const [threads, setThreads] = useState<AmpThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [activity, setActivity] = useState<AgentActivity[]>([]);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [draft, setDraft] = useState("");
  const [options, setOptions] = useState<ChatOptions>(DEFAULT_OPTIONS);
  const [historyStatus, setHistoryStatus] = useState<"idle" | "loading" | "refreshing">("idle");
  const [pinnedThreadIds, setPinnedThreadIds] = useState<string[]>([]);
  const [threadLoadStates, setThreadLoadStates] = useState<Record<string, ThreadLoadState>>({});
  const threadCacheRef = useRef<Map<string, CachedThreadPayload>>(new Map());
  const threadRequestsRef = useRef<Map<string, Promise<ThreadPayload>>>(new Map());
  const prefetchedThreadIdsRef = useRef<Set<string>>(new Set());
  const activeThreadIdRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeRunRef = useRef<ActiveRun | null>(null);
  const stopRequestedRef = useRef(false);
  const stateTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    activeThreadIdRef.current = activeThreadId;
  }, [activeThreadId]);

  useEffect(() => {
    const savedOptions = window.localStorage.getItem("amp-gui-options");
    if (savedOptions) {
      try {
        setOptions({ ...DEFAULT_OPTIONS, ...JSON.parse(savedOptions) });
      } catch {
        // ignore corrupt local settings
      }
    }

    const savedPins = window.localStorage.getItem("amp-gui-pinned-threads");
    if (savedPins) {
      try {
        const parsed = JSON.parse(savedPins);
        if (Array.isArray(parsed)) setPinnedThreadIds(parsed.filter((id) => typeof id === "string"));
      } catch {
        // ignore corrupt local pins
      }
    }
  }, []);

  useEffect(() => {
    const timers = stateTimersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const updateOptions = useCallback((next: ChatOptions) => {
    setOptions(next);
    window.localStorage.setItem("amp-gui-options", JSON.stringify(next));
  }, []);

  const setThreadState = useCallback((threadId: string, state: ThreadLoadState, autoClearMs = 0) => {
    const existingTimer = stateTimersRef.current.get(threadId);
    if (existingTimer) clearTimeout(existingTimer);
    stateTimersRef.current.delete(threadId);

    setThreadLoadStates((prev) => {
      const next = { ...prev };
      if (state === "idle") delete next[threadId];
      else next[threadId] = state;
      return next;
    });

    if (autoClearMs > 0 && state !== "idle") {
      const timer = setTimeout(() => {
        setThreadLoadStates((prev) => {
          if (prev[threadId] !== state) return prev;
          const next = { ...prev };
          delete next[threadId];
          return next;
        });
        stateTimersRef.current.delete(threadId);
      }, autoClearMs);
      stateTimersRef.current.set(threadId, timer);
    }
  }, []);

  const appendActivity = useCallback((items: AgentActivity[]) => {
    if (!items.length) return;
    setActivity((prev) => [...prev, ...items].slice(-80));
  }, []);

  const fetchThreads = useCallback(async (force = false) => {
    try {
      const res = await fetch(`/api/threads${force ? "?refresh=1" : ""}`);
      if (res.ok) {
        const data = await res.json();
        if (force) prefetchedThreadIdsRef.current.clear();
        setThreads(data);
      } else {
        const body = await res.json().catch(() => ({}));
        setError(body.error || "Failed to fetch Amp threads");
      }
    } catch (e) {
      console.error("Failed to fetch threads:", e);
      setError("Failed to fetch Amp threads");
    }
  }, []);

  useEffect(() => {
    void fetchThreads();
  }, [fetchThreads]);

  const getThreadData = useCallback(async (thread: AmpThread, force = false): Promise<ThreadPayload> => {
    const cached = threadCacheRef.current.get(thread.id);
    const isFresh = cached && Date.now() - cached.fetchedAt < THREAD_CACHE_MAX_AGE_MS;
    if (!force && isFresh) return cached.data;

    const inflight = threadRequestsRef.current.get(thread.id);
    if (!force && inflight) return inflight;

    const request = fetch(`/api/threads/${thread.id}${force ? "?refresh=1" : ""}`).then(async (res) => {
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Failed to load conversation history");
      }
      return (await res.json()) as ThreadPayload;
    });

    threadRequestsRef.current.set(thread.id, request);
    try {
      const data = await request;
      threadCacheRef.current.set(thread.id, { data, fetchedAt: Date.now() });
      return data;
    } finally {
      threadRequestsRef.current.delete(thread.id);
    }
  }, []);

  const applyThreadPayload = useCallback((data: ThreadPayload) => {
    setMessages(data.messages || []);
    if (data.thread) {
      setRunSummary({
        sessionId: data.thread.id,
        mode: data.thread.agentMode,
        cwd: data.thread.tree,
      });
    }
  }, []);

  const prefetchThread = useCallback(
    (thread: AmpThread) => {
      if (threadCacheRef.current.has(thread.id) || prefetchedThreadIdsRef.current.has(thread.id)) return;
      prefetchedThreadIdsRef.current.add(thread.id);
      setThreadState(thread.id, "prefetching");
      void getThreadData(thread)
        .then(() => setThreadState(thread.id, "cached", 1800))
        .catch(() => {
          prefetchedThreadIdsRef.current.delete(thread.id);
          setThreadState(thread.id, "error", 2500);
        });
    },
    [getThreadData, setThreadState]
  );

  useEffect(() => {
    if (!threads.length) return;
    let cancelled = false;
    const candidates = threads
      .slice(0, PREFETCH_LIMIT)
      .filter((thread) => !threadCacheRef.current.has(thread.id) && !prefetchedThreadIdsRef.current.has(thread.id));
    let cursor = 0;

    const worker = async () => {
      while (!cancelled) {
        const thread = candidates[cursor++];
        if (!thread) return;
        prefetchedThreadIdsRef.current.add(thread.id);
        setThreadState(thread.id, "prefetching");
        try {
          await getThreadData(thread);
          if (!cancelled) setThreadState(thread.id, "cached", 1600);
        } catch {
          prefetchedThreadIdsRef.current.delete(thread.id);
          if (!cancelled) setThreadState(thread.id, "error", 2500);
        }
      }
    };

    for (let i = 0; i < Math.min(PREFETCH_CONCURRENCY, candidates.length); i++) {
      void worker();
    }

    return () => {
      cancelled = true;
    };
  }, [threads, getThreadData, setThreadState]);

  const recentWorkspaces = useMemo(() => buildRecentWorkspaces(threads, options.cwd), [threads, options.cwd]);

  const handleNewChat = () => {
    if (isStreaming) {
      setError("Wait for the active Amp run to finish, or stop it before switching conversations.");
      return;
    }
    activeThreadIdRef.current = null;
    setActiveThreadId(null);
    setMessages([]);
    setStreamingContent("");
    setActivity([]);
    setRunSummary(null);
    setHistoryStatus("idle");
    setError(null);
  };

  const handleSelectThread = async (thread: AmpThread) => {
    if (isStreaming) {
      setError("Wait for the active Amp run to finish, or stop it before switching conversations.");
      return;
    }

    activeThreadIdRef.current = thread.id;
    setActiveThreadId(thread.id);
    setStreamingContent("");
    setActivity([]);
    setRunSummary({ sessionId: thread.id, mode: thread.agentMode, cwd: thread.tree });
    setError(null);

    const cached = threadCacheRef.current.get(thread.id);
    const isFresh = cached && Date.now() - cached.fetchedAt < THREAD_CACHE_MAX_AGE_MS;

    if (cached) {
      applyThreadPayload(cached.data);
      setThreadState(thread.id, isFresh ? "cached" : "refreshing", isFresh ? 1600 : 0);
      setHistoryStatus(isFresh ? "idle" : "refreshing");
      if (isFresh) return;
    } else {
      setMessages([]);
      setThreadState(thread.id, "loading");
      setHistoryStatus("loading");
    }

    try {
      const data = await getThreadData(thread, Boolean(cached && !isFresh));
      if (activeThreadIdRef.current !== thread.id) return;
      applyThreadPayload(data);
      setThreadState(thread.id, "cached", 1600);
      setHistoryStatus("idle");
    } catch (e: any) {
      if (activeThreadIdRef.current !== thread.id) return;
      console.error("Failed to load thread:", e);
      setError(e.message || "Failed to load conversation history");
      setThreadState(thread.id, "error", 2500);
      setHistoryStatus("idle");
    }
  };

  const handleOpenThread = async (value: string) => {
    if (isStreaming) {
      setError("Wait for the active Amp run to finish, or stop it before opening another conversation.");
      return;
    }

    const threadId = extractThreadId(value);
    if (!threadId) {
      setError("Enter a valid Amp thread id or ampcode.com thread URL.");
      return;
    }

    const existing = threads.find((thread) => thread.id === threadId);
    if (existing) {
      await handleSelectThread(existing);
      return;
    }

    const placeholder: AmpThread = {
      id: threadId,
      title: threadId,
      updated: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
      visibility: "private",
      messageCount: 0,
    };

    activeThreadIdRef.current = threadId;
    setActiveThreadId(threadId);
    setMessages([]);
    setStreamingContent("");
    setActivity([]);
    setRunSummary({ sessionId: threadId });
    setError(null);
    setThreadState(threadId, "loading");
    setHistoryStatus("loading");

    try {
      const data = await getThreadData(placeholder);
      if (activeThreadIdRef.current !== threadId) return;
      const thread = data.thread ? { ...data.thread, id: data.thread.id || threadId } : placeholder;
      setThreads((prev) => (prev.some((item) => item.id === thread.id) ? prev : [thread, ...prev]));
      applyThreadPayload({ ...data, thread });
      setThreadState(threadId, "cached", 1600);
      setHistoryStatus("idle");
    } catch (e: any) {
      if (activeThreadIdRef.current !== threadId) return;
      console.error("Failed to open thread:", e);
      setError(e.message || "Failed to open Amp thread");
      setThreadState(threadId, "error", 2500);
      setHistoryStatus("idle");
    }
  };

  const togglePin = useCallback((threadId: string) => {
    setPinnedThreadIds((prev) => {
      const next = prev.includes(threadId) ? prev.filter((id) => id !== threadId) : [threadId, ...prev];
      window.localStorage.setItem("amp-gui-pinned-threads", JSON.stringify(next));
      return next;
    });
  }, []);

  const handleStop = useCallback(() => {
    const controller = abortControllerRef.current;
    if (!controller || controller.signal.aborted) return;
    stopRequestedRef.current = true;
    appendActivity([
      {
        id: crypto.randomUUID(),
        kind: "system",
        title: "Stopping run",
        detail: "Terminating the Amp process and closing the stream.",
        status: "pending",
        timestamp: new Date().toISOString(),
      },
    ]);
    controller.abort();
  }, [appendActivity]);

  const handleStreamEvent = (
    event: StreamEvent,
    state: {
      assistantContent: string;
      usage?: UsageSummary;
      newThreadId: string | null;
    }
  ) => {
    appendActivity(activityFromEvent(event));

    if (event.type === "system" && event.subtype === "init") {
      state.newThreadId = event.session_id || state.newThreadId;
      setRunSummary((prev) => ({
        ...prev,
        sessionId: event.session_id,
        cwd: event.cwd,
        mode: event.agent_mode,
        tools: event.tools,
      }));
      if (event.session_id && !activeThreadIdRef.current) {
        activeThreadIdRef.current = event.session_id;
        setActiveThreadId(event.session_id);
      }
    }

    if (event.type === "assistant" && event.message) {
      const textBlocks = event.message.content
        .filter((block: ContentBlock) => block.type === "text")
        .map((block: any) => block.text)
        .join("");
      state.assistantContent += textBlocks;
      state.usage = normalizeStreamUsage(event.message.usage) || state.usage;
      setStreamingContent(state.assistantContent);
    }

    if (event.type === "result") {
      if (!state.assistantContent && event.result) {
        state.assistantContent = event.result;
        setStreamingContent(event.result);
      }
      if (event.session_id && !activeThreadIdRef.current) {
        state.newThreadId = event.session_id;
        activeThreadIdRef.current = event.session_id;
        setActiveThreadId(event.session_id);
      }
      setRunSummary((prev) => ({
        ...prev,
        sessionId: event.session_id || prev?.sessionId,
        durationMs: event.duration_ms,
        numTurns: event.num_turns,
        usage: state.usage || prev?.usage,
      }));
    }

    if (event.type === "error") {
      setError(event.error || "Unknown error from Amp");
    }
  };

  const handleSend = async (prompt: string, images: ImageAttachment[]) => {
    if (!prompt.trim() && images.length === 0) return;
    if (isStreaming) return;

    const runId = crypto.randomUUID();
    const initialThreadId = activeThreadId;
    activeRunRef.current = { id: runId, initialThreadId };

    setError(null);
    setIsStreaming(true);
    setStreamingContent("");
    setActivity([]);
    setRunSummary({ cwd: options.cwd, mode: options.mode });
    setHistoryStatus("idle");
    stopRequestedRef.current = false;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: prompt,
      timestamp: new Date().toISOString(),
      images,
    };

    setMessages((prev) => [...prev, userMsg]);

    const streamState = {
      assistantContent: "",
      usage: undefined as UsageSummary | undefined,
      newThreadId: activeThreadId,
    };

    let shouldRefreshThreads = false;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const imageData = images.flatMap((img) => {
        if (!img.dataUrl) return [];
        const base64 = img.dataUrl.split(",")[1] || "";
        const mimeMatch = img.dataUrl.match(/^data:(image\/[\w.+-]+);base64,/);
        return {
          data: base64,
          mediaType: mimeMatch ? mimeMatch[1] : "image/png",
        };
      });

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          prompt,
          threadId: activeThreadId,
          images: imageData,
          ...options,
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response body");

      const decoder = new TextDecoder();
      const sseState = { buffer: "" };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const payloads = extractSsePayloads(decoder.decode(value, { stream: true }), sseState);
        for (const payload of payloads) {
          const event = JSON.parse(payload) as StreamEvent;
          handleStreamEvent(event, streamState);
        }
      }

      for (const payload of flushSsePayloads(sseState)) {
        const event = JSON.parse(payload) as StreamEvent;
        handleStreamEvent(event, streamState);
      }

      const completedThreadId = streamState.newThreadId || activeThreadIdRef.current;
      if (completedThreadId) {
        threadCacheRef.current.delete(completedThreadId);
        prefetchedThreadIdsRef.current.delete(completedThreadId);
        setThreadState(completedThreadId, "idle");
      }

      shouldRefreshThreads = Boolean(streamState.newThreadId && streamState.newThreadId !== initialThreadId);
    } catch (e: any) {
      const aborted = e?.name === "AbortError" || controller.signal.aborted || stopRequestedRef.current;
      if (aborted) {
        setError(null);
        appendActivity([
          {
            id: crypto.randomUUID(),
            kind: "system",
            title: "Run stopped",
            detail: streamState.assistantContent ? "Partial response was kept in the transcript." : "No assistant text was received before cancellation.",
            status: "success",
            timestamp: new Date().toISOString(),
          },
        ]);
      } else {
        setError(e.message || "Failed to communicate with Amp");
        appendActivity([
          {
            id: crypto.randomUUID(),
            kind: "error",
            title: "Run failed",
            detail: e.message || "Unknown error",
            status: "error",
            timestamp: new Date().toISOString(),
          },
        ]);
      }
    } finally {
      const isCurrentRun = activeRunRef.current?.id === runId;
      if (isCurrentRun && streamState.assistantContent) {
        const assistantMsg: ChatMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          content: streamState.assistantContent,
          timestamp: new Date().toISOString(),
          usage: streamState.usage,
        };
        setMessages((prev) => [...prev, assistantMsg]);
      }

      if (isCurrentRun) {
        setIsStreaming(false);
        setStreamingContent("");
        abortControllerRef.current = null;
        activeRunRef.current = null;
        stopRequestedRef.current = false;
      }
    }

    if (shouldRefreshThreads) {
      await fetchThreads(true);
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-cream-100">
      <AnimatePresence>
        {sidebarOpen && (
          <motion.aside
            initial={{ x: -300, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -300, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
            className="w-[22rem] flex-shrink-0 border-r border-cream-300 bg-cream-50"
          >
            <Sidebar
              threads={threads}
              activeThreadId={activeThreadId}
              currentWorkspace={options.cwd}
              pinnedThreadIds={pinnedThreadIds}
              threadStates={threadLoadStates}
              onSelectThread={handleSelectThread}
              onPrefetchThread={prefetchThread}
              onOpenThread={(value) => void handleOpenThread(value)}
              onTogglePin={togglePin}
              onNewChat={handleNewChat}
              onRefresh={() => void fetchThreads(true)}
              onClose={() => setSidebarOpen(false)}
            />
          </motion.aside>
        )}
      </AnimatePresence>

      <main className="relative flex min-w-0 flex-1 flex-col">
        {!sidebarOpen && (
          <button
            onClick={() => setSidebarOpen(true)}
            className="absolute left-4 top-4 z-10 rounded-xl border border-cream-300 bg-cream-50 p-2 text-charcoal-500 shadow-sm transition-colors hover:bg-cream-200"
            title="Open sidebar"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M3 5h14M3 10h14M3 15h14" />
            </svg>
          </button>
        )}

        <ChatArea
          messages={messages}
          isStreaming={isStreaming}
          streamingContent={streamingContent}
          activity={activity}
          runSummary={runSummary}
          error={error}
          threadTitle={
            activeThreadId
              ? threads.find((t) => t.id === activeThreadId)?.title || "Conversation"
              : "New Conversation"
          }
          onPromptSuggestion={setDraft}
          historyStatus={historyStatus}
        />

        <PromptBox
          draft={draft}
          onDraftChange={setDraft}
          options={options}
          onOptionsChange={updateOptions}
          onSend={handleSend}
          onStop={handleStop}
          isStreaming={isStreaming}
          recentWorkspaces={recentWorkspaces}
        />
      </main>
    </div>
  );
}

function normalizeStreamUsage(
  usage:
    | {
        input_tokens?: number;
        output_tokens?: number;
        cache_read_input_tokens?: number;
        cache_creation_input_tokens?: number;
      }
    | undefined
): UsageSummary | undefined {
  if (!usage) return undefined;
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadInputTokens: usage.cache_read_input_tokens,
    cacheCreationInputTokens: usage.cache_creation_input_tokens,
  };
}

function extractThreadId(value: string): string | null {
  const match = value.trim().match(/(?:^|\/|@)(T-[A-Za-z0-9-]+)/);
  return match?.[1] || null;
}

function activityFromEvent(event: StreamEvent): AgentActivity[] {
  const timestamp = new Date().toISOString();

  if (event.type === "system" && event.subtype === "init") {
    return [
      {
        id: `system-${event.session_id || crypto.randomUUID()}`,
        kind: "system",
        title: "Session initialized",
        detail: `${event.agent_mode || "smart"} mode in ${event.cwd || "workspace"}`,
        status: "success",
        timestamp,
        raw: JSON.stringify(event, null, 2),
      },
    ];
  }

  if (event.type === "assistant" && event.message) {
    return event.message.content
      .filter((block: ContentBlock) => block.type === "tool_use" || block.type === "tool_result")
      .map((block: any) => {
        if (block.type === "tool_use") {
          return {
            id: block.id || crypto.randomUUID(),
            kind: "tool" as const,
            title: `Tool: ${block.name}`,
            detail: summarizeToolInput(block.input),
            status: "running" as const,
            timestamp,
            input: block.input,
            raw: JSON.stringify(block, null, 2),
          };
        }
        return {
          id: block.tool_use_id || crypto.randomUUID(),
          kind: "tool" as const,
          title: "Tool result",
          detail: typeof block.content === "string" ? block.content.slice(0, 220) : "Result received",
          status: "success" as const,
          timestamp,
          raw: typeof block.content === "string" ? block.content : JSON.stringify(block, null, 2),
        };
      });
  }

  if (event.type === "result") {
    return [
      {
        id: `result-${event.session_id || crypto.randomUUID()}`,
        kind: "result",
        title: event.is_error ? "Run completed with errors" : "Run completed",
        detail: event.duration_ms ? `${(event.duration_ms / 1000).toFixed(1)}s, ${event.num_turns || 1} turn(s)` : undefined,
        status: event.is_error ? "error" : "success",
        timestamp,
        raw: event.result || JSON.stringify(event, null, 2),
      },
    ];
  }

  if (event.type === "stderr" && event.data?.trim()) {
    const detail = event.data.trim();
    if (/^\[?amp stderr\]?$/i.test(detail)) return [];
    return [
      {
        id: crypto.randomUUID(),
        kind: "stderr",
        title: "Amp stderr",
        detail: detail.slice(0, 220),
        status: "pending",
        timestamp,
        raw: detail,
      },
    ];
  }

  if (event.type === "error") {
    return [
      {
        id: crypto.randomUUID(),
        kind: "error",
        title: "Run error",
        detail: event.error,
        status: "error",
        timestamp,
        raw: JSON.stringify(event, null, 2),
      },
    ];
  }

  return [];
}

function summarizeToolInput(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  const value = JSON.stringify(input);
  return value.length > 220 ? `${value.slice(0, 217)}...` : value;
}
