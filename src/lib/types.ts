export type AmpMode = "smart" | "deep" | "rush" | "large";

export interface AmpThread {
  id: string;
  title: string;
  updated: string;
  lastUpdated: string;
  visibility: string;
  messageCount: number;
  tree?: string;
  agentMode?: AmpMode | string;
}

export interface ChatOptions {
  cwd: string;
  mode: AmpMode;
  effort?: string;
  allowAll: boolean;
  useIde: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
  toolCalls?: ToolCall[];
  images?: ImageAttachment[];
  usage?: UsageSummary;
}

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  result?: string;
}

export interface ImageAttachment {
  id: string;
  dataUrl?: string;
  filename: string;
  mediaType?: string;
  unavailable?: boolean;
  description?: string;
}

export interface AgentActivity {
  id: string;
  kind: "system" | "tool" | "result" | "error" | "stderr";
  title: string;
  detail?: string;
  status?: "pending" | "running" | "success" | "error";
  timestamp: string;
  raw?: string;
  input?: unknown;
}

export type ThreadLoadState = "idle" | "prefetching" | "loading" | "refreshing" | "cached" | "error";

export interface RecentWorkspace {
  value: string;
  label: string;
}

export interface AmpDiagnostics {
  ampCommand: string;
  ampPath: string;
  version: string;
  versionError?: string;
  platform: string;
  cwd: string;
  windowsFromWsl: boolean;
  launchCwd: string;
  cache: {
    dbPath: string;
    entries: number;
    freshEntries: number;
    expiredEntries: number;
    bytesApprox: number;
    updatedAt?: string;
  };
}

export interface UsageSummary {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadInputTokens?: number;
  cacheCreationInputTokens?: number;
  totalInputTokens?: number;
}

export interface RunSummary {
  sessionId?: string;
  durationMs?: number;
  numTurns?: number;
  usage?: UsageSummary;
  cwd?: string;
  mode?: string;
  tools?: string[];
}

export interface StreamEvent {
  type: "system" | "user" | "assistant" | "result" | "error" | "close" | "stderr";
  subtype?: string;
  message?: {
    type?: string;
    role: string;
    content: ContentBlock[];
    stop_reason?: string;
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
      max_tokens?: number;
      service_tier?: string;
    };
  };
  result?: string;
  session_id?: string;
  is_error?: boolean;
  duration_ms?: number;
  num_turns?: number;
  error?: string;
  exitCode?: number;
  cwd?: string;
  tools?: string[];
  agent_mode?: string;
  reasoning_effort?: string;
  data?: string;
}

export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "thinking"; thinking: string }
  | { type: "tool_use"; name: string; input: Record<string, unknown>; id: string }
  | { type: "tool_result"; tool_use_id: string; content: string }
  | { type: "image"; source?: { type: "base64"; media_type: string; data: string }; data?: string; mimeType?: string };
