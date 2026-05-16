import { ChildProcess, execFile, spawn, spawnSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import {
  AmpThread,
  ChatMessage,
  ChatOptions,
  ContentBlock,
  ImageAttachment,
  StreamEvent,
  UsageSummary,
} from "./types";
import { cacheStats, clearCache as clearPersistentCache, deleteCache, getCache, setCache } from "./cache";

const AMP_CMD = process.env.AMP_CMD || "amp";
const FALLBACK_WINDOWS_LAUNCH_CWD = process.env.AMP_GUI_WINDOWS_LAUNCH_CWD || "/mnt/c/Users";

export interface StreamChatRequest extends ChatOptions {
  prompt: string;
  threadId: string | null;
  images: { data: string; mediaType: string }[];
}

export function getAmpPath(): string {
  try {
    const locator = process.platform === "win32" ? "where" : "which";
    const result = spawnSync(locator, [AMP_CMD], { encoding: "utf8" });
    return result.stdout.trim();
  } catch {
    return "";
  }
}

export function isWindowsAmpFromWsl(): boolean {
  if (process.platform !== "linux") return false;
  const ampPath = getAmpPath();
  return ampPath.startsWith("/mnt/c/") || ampPath.includes("/AppData/Roaming/npm/");
}

function windowsLaunchCwd(): string {
  if (process.platform === "win32") return process.env.USERPROFILE || process.cwd();
  return FALLBACK_WINDOWS_LAUNCH_CWD;
}

function normalizeWorkspacePath(cwd: string): string {
  const raw = (cwd || process.cwd()).trim();
  if (process.platform === "win32") return path.win32.resolve(raw);
  const absolute = raw.startsWith("/") ? raw : `${process.cwd()}/${raw}`;
  return path.posix.normalize(absolute);
}

function toWindowsPath(inputPath: string): { value: string; needsQuotes: boolean; isWslUnc: boolean } {
  const normalized = inputPath || process.cwd();
  const mntMatch = normalized.match(/^\/mnt\/([a-zA-Z])(?:\/(.*))?$/);
  if (mntMatch) {
    const drive = mntMatch[1].toUpperCase();
    const rest = (mntMatch[2] || "").split("/").filter(Boolean).join("\\");
    const value = rest ? `${drive}:\\${rest}` : `${drive}:\\`;
    return { value, needsQuotes: /\s/.test(value), isWslUnc: false };
  }

  const distro = process.env.WSL_DISTRO_NAME || "Ubuntu";
  const unc = `\\\\wsl.localhost\\${distro}${normalized.replace(/\//g, "\\")}`;
  return { value: unc, needsQuotes: /\s/.test(unc), isWslUnc: true };
}

function quoteCmdArg(arg: string): string {
  if (/^[A-Za-z0-9_./:=@-]+$/.test(arg)) return arg;
  return `"${arg.replace(/(["^&|<>%])/g, "^$1")}"`;
}

function windowsAmpCommand(args: string[]): string {
  const executable = quoteCmdArg(AMP_CMD);
  const ampArgs = args.map(quoteCmdArg).join(" ");
  return ampArgs ? `${executable} ${ampArgs}` : executable;
}

function quotePushdPath(winPath: string, _needsQuotes: boolean, _isWslUnc: boolean): string {
  // WSL -> Windows interop passes cmd.exe arguments without a normal shell quoting layer.
  // In this mode quoted paths produced "volume label syntax" failures in testing, while
  // caret-escaped spaces worked for both drive paths and WSL UNC paths.
  return winPath.replace(/([ &()^|<>])/g, "^$1");
}

function ampInvocation(args: string[], cwd?: string): { command: string; args: string[]; cwd?: string } {
  if (process.platform === "win32") {
    return {
      command: "cmd.exe",
      args: ["/d", "/s", "/c", windowsAmpCommand(args)],
      cwd: cwd || windowsLaunchCwd(),
    };
  }

  if (!isWindowsAmpFromWsl()) {
    return { command: AMP_CMD, args, cwd };
  }

  const target = toWindowsPath(cwd || process.cwd());
  const ampArgs = args.map(quoteCmdArg).join(" ");
  const pushdTarget = quotePushdPath(target.value, target.needsQuotes, target.isWslUnc);
  const command = `pushd ${pushdTarget} && ${AMP_CMD} ${ampArgs}`;

  return {
    command: "cmd.exe",
    args: ["/d", "/c", command],
    cwd: windowsLaunchCwd(),
  };
}

function parseJson<T>(stdout: string): T {
  const trimmed = stdout.trim().replace(/^\uFEFF/, "");
  return JSON.parse(trimmed) as T;
}

function runAmpToString(args: string[], cwd?: string): Promise<string> {
  const invocation = ampInvocation(args, cwd);

  return new Promise((resolve, reject) => {
    const child = execFile(invocation.command, invocation.args, {
      cwd: invocation.cwd,
      maxBuffer: 100 * 1024 * 1024,
      env: { ...process.env, AMP_NO_COLOR: "1" },
    });

    let stdout = "";
    let stderr = "";

    child.stdout?.on("data", (d: Buffer) => {
      stdout += d.toString();
    });
    child.stderr?.on("data", (d: Buffer) => {
      stderr += d.toString();
    });

    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `amp exited with code ${code}`));
        return;
      }
      resolve(stdout);
    });

    child.on("error", reject);
  });
}

function normalizeThread(raw: any): AmpThread {
  const updated = raw.updated || raw.updatedAt || raw.lastUpdated || raw.modifiedAt || new Date().toISOString();
  const rawCount = raw.messageCount ?? raw.message_count;
  const messageCount = typeof rawCount === "number" ? rawCount : Array.isArray(raw.messages) ? raw.messages.length : 0;
  return {
    id: raw.id || raw.threadId || raw.threadID,
    title: raw.title || raw.name || "Untitled",
    updated,
    lastUpdated: updated,
    visibility: raw.visibility || raw.meta?.visibility || "private",
    messageCount,
    tree: raw.tree || raw.env?.initial?.trees?.[0]?.uri,
    agentMode: raw.agentMode || raw.meta?.agentMode,
  };
}

function timestampFromMessage(raw: any): string {
  const value = raw.timestamp || raw.createdAt || raw.updatedAt || raw.usage?.timestamp || raw.meta?.sentAt;
  if (typeof value === "number") return new Date(value).toISOString();
  if (typeof value === "string") return value;
  return new Date().toISOString();
}

function contentToText(blocks: ContentBlock[] | string | undefined): string {
  if (!blocks) return "";
  if (typeof blocks === "string") return blocks;
  return blocks
    .filter((block: any) => block.type === "text")
    .map((block: any) => block.text || "")
    .join("\n");
}

function contentToImages(blocks: ContentBlock[] | string | undefined): ImageAttachment[] | undefined {
  if (!Array.isArray(blocks)) return undefined;

  const images = blocks
    .map((block: any, index) => imageFromBlock(block, index))
    .filter((img): img is ImageAttachment => Boolean(img));

  return images.length ? images : undefined;
}

function imageFromBlock(block: any, index: number): ImageAttachment | null {
  const source = block?.source || block?.image || block?.image_url || block?.imageUrl;
  const maybeUrl =
    typeof source === "string"
      ? source
      : source?.url || source?.image_url || block?.url || block?.image_url?.url || block?.imageUrl?.url;
  const mediaType = source?.media_type || source?.mediaType || block?.media_type || block?.mimeType || "image/png";
  const data = source?.data || block?.data || block?.base64 || "";
  const isImageLike =
    block?.type === "image" ||
    block?.type === "input_image" ||
    block?.type === "image_url" ||
    Boolean(source?.type === "base64" || source?.type === "url" || data || maybeUrl);

  if (!isImageLike) return null;

  if (typeof maybeUrl === "string" && maybeUrl.startsWith("data:image/")) {
    return {
      id: `image-${index}-${maybeUrl.slice(0, 24)}`,
      filename: block?.filename || `image-${index + 1}`,
      dataUrl: maybeUrl,
      mediaType,
    };
  }

  if (typeof maybeUrl === "string" && /^https?:\/\//.test(maybeUrl)) {
    return {
      id: `image-${index}-${maybeUrl.slice(-18)}`,
      filename: block?.filename || `image-${index + 1}`,
      dataUrl: maybeUrl,
      mediaType,
    };
  }

  if (typeof data === "string" && data.length > 20) {
    return {
      id: `image-${index}-${data.slice(0, 8)}`,
      filename: block?.filename || `image-${index + 1}`,
      dataUrl: data.startsWith("data:") ? data : `data:${mediaType};base64,${data}`,
      mediaType,
    };
  }

  return {
    id: `image-${index}-unavailable`,
    filename: block?.filename || `image-${index + 1}`,
    mediaType,
    unavailable: true,
    description: "Image attachment is present in the Amp thread, but the export did not include retrievable image data.",
  };
}

function normalizeUsage(raw: any): UsageSummary | undefined {
  const usage = raw.usage || raw.message?.usage;
  if (!usage) return undefined;
  return {
    inputTokens: usage.inputTokens ?? usage.input_tokens,
    outputTokens: usage.outputTokens ?? usage.output_tokens,
    cacheReadInputTokens: usage.cacheReadInputTokens ?? usage.cache_read_input_tokens,
    cacheCreationInputTokens: usage.cacheCreationInputTokens ?? usage.cache_creation_input_tokens,
    totalInputTokens: usage.totalInputTokens,
  };
}

function normalizeMessage(raw: any): ChatMessage | null {
  const content = contentToText(raw.content);
  const images = contentToImages(raw.content);

  // Amp exports represent tool results as user-role messages. Rendering those as chat
  // bubbles creates the small empty black pills shown in old threads. Keep the main
  // transcript to user-visible text/image messages; tool activity belongs in the rail.
  if (!content.trim() && (!images || images.length === 0)) return null;

  return {
    id: String(raw.protocolMessageID || raw.protocolMessageId || raw.messageId || raw.id || crypto.randomUUID()),
    role: raw.role === "user" || raw.role === "assistant" ? raw.role : "system",
    content,
    timestamp: timestampFromMessage(raw),
    images,
    usage: normalizeUsage(raw),
  };
}

type ExportedThread = { thread: AmpThread; messages: ChatMessage[]; raw?: any };

type Cached<T> = {
  data: T;
  expiresAt: number;
};

const THREAD_LIST_TTL_MS = 2 * 60_000;
const THREAD_EXPORT_TTL_MS = 10 * 60_000;
const THREAD_LIST_DISK_TTL_MS = 10 * 60_000;
const THREAD_EXPORT_DISK_TTL_MS = 24 * 60 * 60_000;
const THREAD_LIST_CACHE_KEY = "threads:list";
const THREAD_EXPORT_CACHE_PREFIX = "thread:export:";

let listCache: Cached<AmpThread[]> | null = null;
let listInflight: Promise<AmpThread[]> | null = null;
const exportCache = new Map<string, Cached<ExportedThread>>();
const exportInflight = new Map<string, Promise<ExportedThread>>();

export async function listThreads(options: { force?: boolean } = {}): Promise<AmpThread[]> {
  const now = Date.now();
  if (!options.force && listCache && listCache.expiresAt > now) return listCache.data;

  if (!options.force) {
    const persisted = getCache<AmpThread[]>(THREAD_LIST_CACHE_KEY);
    if (persisted) {
      listCache = { data: persisted, expiresAt: Date.now() + THREAD_LIST_TTL_MS };
      return persisted;
    }
  }

  if (!options.force && listInflight) return listInflight;

  listInflight = (async () => {
    const stdout = await runAmpToString(["threads", "list", "--json", "--include-archived"]);
    const rawThreads = parseJson<any[]>(stdout);
    const threads = rawThreads.map(normalizeThread).filter((thread) => Boolean(thread.id));
    listCache = { data: threads, expiresAt: Date.now() + THREAD_LIST_TTL_MS };
    setCache(THREAD_LIST_CACHE_KEY, threads, THREAD_LIST_DISK_TTL_MS);
    return threads;
  })();

  try {
    return await listInflight;
  } finally {
    listInflight = null;
  }
}

export async function exportThread(
  threadId: string,
  options: { force?: boolean } = {}
): Promise<ExportedThread> {
  if (!/^T-[A-Za-z0-9-]+$/.test(threadId)) {
    throw new Error("Invalid Amp thread id");
  }

  const now = Date.now();
  const cached = exportCache.get(threadId);
  if (!options.force && cached && cached.expiresAt > now) return cached.data;

  const persistentKey = `${THREAD_EXPORT_CACHE_PREFIX}${threadId}`;
  if (!options.force) {
    const persisted = getCache<ExportedThread>(persistentKey);
    if (persisted) {
      exportCache.set(threadId, { data: persisted, expiresAt: Date.now() + THREAD_EXPORT_TTL_MS });
      return persisted;
    }
  }

  const inflight = exportInflight.get(threadId);
  if (!options.force && inflight) return inflight;

  const promise = (async () => {
    const stdout = await runAmpToString(["threads", "export", threadId]);
    const raw = parseJson<any>(stdout);
    const exported: ExportedThread = {
      thread: normalizeThread(raw),
      messages: Array.isArray(raw.messages)
        ? (raw.messages as unknown[])
            .map(normalizeMessage)
            .filter((message): message is ChatMessage => Boolean(message))
        : [],
      raw,
    };
    exportCache.set(threadId, { data: exported, expiresAt: Date.now() + THREAD_EXPORT_TTL_MS });
    setCache(
      persistentKey,
      { thread: exported.thread, messages: exported.messages } satisfies ExportedThread,
      THREAD_EXPORT_DISK_TTL_MS
    );
    return exported;
  })();

  exportInflight.set(threadId, promise);
  try {
    return await promise;
  } finally {
    exportInflight.delete(threadId);
  }
}

export function clearThreadCache(threadId?: string) {
  if (threadId) {
    exportCache.delete(threadId);
    deleteCache(`${THREAD_EXPORT_CACHE_PREFIX}${threadId}`);
    return;
  }
  listCache = null;
  exportCache.clear();
  clearPersistentCache();
}

export function ampDiagnostics() {
  const ampPath = getAmpPath();
  const windowsFromWsl = isWindowsAmpFromWsl();
  let version = "unknown";
  let versionError: string | undefined;

  try {
    const invocation = ampInvocation(["--version"]);
    const result = spawnSync(invocation.command, invocation.args, {
      cwd: invocation.cwd,
      encoding: "utf8",
      timeout: 5000,
      env: { ...process.env, AMP_NO_COLOR: "1" },
    });
    const output = `${result.stdout || ""}${result.stderr || ""}`.trim();
    if (result.status === 0 && output) {
      version = output.split(/\r?\n/)[0];
    } else if (output) {
      versionError = output.slice(0, 300);
    }
  } catch (error: any) {
    versionError = error.message || "Could not read Amp version";
  }

  return {
    ampCommand: AMP_CMD,
    ampPath,
    version,
    versionError,
    platform: process.platform,
    cwd: process.cwd(),
    windowsFromWsl,
    launchCwd: windowsLaunchCwd(),
    cache: cacheStats(),
  };
}

export function validateCwd(cwd: string): string {
  const resolved = normalizeWorkspacePath(cwd);
  try {
    if (!fs.statSync(resolved).isDirectory()) {
      throw new Error(`Workspace path is not a directory: ${resolved}`);
    }
  } catch {
    throw new Error(`Workspace path is not a directory: ${resolved}`);
  }

  if (isWindowsAmpFromWsl()) {
    const target = toWindowsPath(resolved);
    if (target.isWslUnc && /\s/.test(target.value)) {
      throw new Error(
        "This Windows Amp install cannot reliably pushd into WSL paths containing spaces. Move the project to a path without spaces or install Amp natively in WSL."
      );
    }
  }

  return resolved;
}

function chatArgs(options: StreamChatRequest): string[] {
  const args: string[] = ["--no-color", "--no-notifications"];

  if (options.allowAll) args.push("--dangerously-allow-all");
  if (options.useIde === false) args.push("--no-ide");
  if (options.mode) args.push("--mode", options.mode);
  if (options.effort) args.push("--effort", options.effort);

  if (options.threadId) {
    args.push("threads", "continue", options.threadId, "-x", "--stream-json", "--stream-json-input");
  } else {
    args.push("-x", "--stream-json", "--stream-json-input");
  }

  return args;
}

function userMessage(options: StreamChatRequest): string {
  const content: ContentBlock[] = [{ type: "text", text: options.prompt }];

  for (const img of options.images) {
    content.push({
      type: "image",
      source: {
        type: "base64",
        media_type: img.mediaType,
        data: img.data,
      },
    });
  }

  return (
    JSON.stringify({
      type: "user",
      message: {
        role: "user",
        content,
      },
    }) + "\n"
  );
}

export function streamChat(
  options: StreamChatRequest,
  onEvent: (event: StreamEvent) => void,
  onError: (error: Error) => void,
  onClose: (code: number | null) => void
): ChildProcess {
  const cwd = validateCwd(options.cwd);
  const invocation = ampInvocation(chatArgs(options), cwd);
  const child = spawn(invocation.command, invocation.args, {
    cwd: invocation.cwd,
    env: { ...process.env, AMP_NO_COLOR: "1" },
    stdio: ["pipe", "pipe", "pipe"],
  });

  let stdoutBuffer = "";
  let stderrBuffer = "";

  child.stdout?.on("data", (chunk: Buffer) => {
    stdoutBuffer += chunk.toString();
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        onEvent(JSON.parse(trimmed) as StreamEvent);
      } catch {
        onEvent({
          type: "stderr",
          data: `Unparsed Amp output: ${trimmed.slice(0, 500)}`,
        });
      }
    }
  });

  child.stderr?.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    stderrBuffer += text;
    onEvent({ type: "stderr", data: text });
  });

  child.on("error", onError);
  child.on("close", (code) => {
    const trailing = stdoutBuffer.trim();
    if (trailing) {
      try {
        onEvent(JSON.parse(trailing) as StreamEvent);
      } catch {
        onEvent({ type: "stderr", data: `Unparsed Amp output: ${trailing.slice(0, 500)}` });
      }
    }

    if (code && code !== 0) {
      onError(new Error(stderrBuffer.trim() || `Amp exited with code ${code}`));
      return;
    }

    onClose(code);
  });

  child.stdin?.write(userMessage(options));
  child.stdin?.end();

  return child;
}
