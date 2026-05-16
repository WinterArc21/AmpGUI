"use client";

import { useState, useRef, useCallback, KeyboardEvent, DragEvent, ClipboardEvent } from "react";
import { AmpDiagnostics, ChatOptions, ImageAttachment, RecentWorkspace } from "@/lib/types";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Folder,
  HardDrive,
  ImagePlus,
  Loader2,
  RefreshCw,
  Send,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface PromptBoxProps {
  draft: string;
  onDraftChange: (value: string) => void;
  options: ChatOptions;
  onOptionsChange: (options: ChatOptions) => void;
  onSend: (prompt: string, images: ImageAttachment[]) => void;
  onStop: () => void;
  isStreaming: boolean;
  recentWorkspaces: RecentWorkspace[];
}

const MAX_IMAGE_MB = 12;
const WORKSPACE_DATALIST_ID = "amp-workspace-suggestions";

export function PromptBox({
  draft,
  onDraftChange,
  options,
  onOptionsChange,
  onSend,
  onStop,
  isStreaming,
  recentWorkspaces,
}: PromptBoxProps) {
  const [images, setImages] = useState<ImageAttachment[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [diagnostics, setDiagnostics] = useState<AmpDiagnostics | null>(null);
  const [diagnosticsLoading, setDiagnosticsLoading] = useState(false);
  const [diagnosticsError, setDiagnosticsError] = useState<string | null>(null);
  const [cacheClearing, setCacheClearing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSend = useCallback(() => {
    const trimmed = draft.trim();
    if ((!trimmed && images.length === 0) || isStreaming) return;
    onSend(trimmed, images);
    onDraftChange("");
    setImages([]);
    setImageError(null);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
  }, [draft, images, isStreaming, onDraftChange, onSend]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const autoResize = () => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight, 220) + "px";
    }
  };

  const addImages = async (files: FileList | File[]) => {
    setImageError(null);
    const imageFiles = Array.from(files).filter((file) => file.type.startsWith("image/"));
    if (!imageFiles.length) return;

    const tooLarge = imageFiles.find((file) => file.size > MAX_IMAGE_MB * 1024 * 1024);
    if (tooLarge) {
      setImageError(`${tooLarge.name} is over ${MAX_IMAGE_MB}MB`);
      return;
    }

    const loaded = await Promise.all(
      imageFiles.map(
        (file) =>
          new Promise<ImageAttachment>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
              resolve({
                id: crypto.randomUUID(),
                dataUrl: e.target?.result as string,
                filename: file.name || "pasted-image.png",
              });
            };
            reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
            reader.readAsDataURL(file);
          })
      )
    );

    setImages((prev) => [...prev, ...loaded]);
  };

  const handlePaste = (e: ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    const imageFiles: File[] = [];
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) imageFiles.push(file);
      }
    }

    if (imageFiles.length > 0) void addImages(imageFiles);
  };

  const handleDragOver = (e: DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer?.files) void addImages(e.dataTransfer.files);
  };

  const updateOptions = (patch: Partial<ChatOptions>) => {
    onOptionsChange({ ...options, ...patch });
  };

  const loadDiagnostics = useCallback(async () => {
    setDiagnosticsLoading(true);
    setDiagnosticsError(null);
    try {
      const res = await fetch("/api/diagnostics");
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Failed to load diagnostics");
      setDiagnostics(body as AmpDiagnostics);
    } catch (error: any) {
      setDiagnosticsError(error.message || "Failed to load diagnostics");
    } finally {
      setDiagnosticsLoading(false);
    }
  }, []);

  const clearCache = useCallback(async () => {
    setCacheClearing(true);
    setDiagnosticsError(null);
    try {
      const res = await fetch("/api/cache", { method: "DELETE" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Failed to clear cache");
      await loadDiagnostics();
    } catch (error: any) {
      setDiagnosticsError(error.message || "Failed to clear cache");
    } finally {
      setCacheClearing(false);
    }
  }, [loadDiagnostics]);

  const openSettings = () => {
    const next = !settingsOpen;
    setSettingsOpen(next);
    if (next && !diagnostics && !diagnosticsLoading) void loadDiagnostics();
  };

  const canSend = draft.trim().length > 0 || images.length > 0;

  return (
    <div
      className={`border-t transition-colors ${
        isDragOver ? "border-warm-accent bg-cream-200" : "border-cream-200 bg-cream-50"
      }`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onPaste={handlePaste}
    >
      <div className="mx-auto max-w-4xl px-4 pt-3">
        <div className="mb-3 grid gap-2 lg:grid-cols-[1fr_auto_auto_auto]">
          <label className="flex min-w-0 items-center gap-2 rounded-xl border border-cream-300 bg-cream-100 px-3 py-2 text-xs text-charcoal-500 transition-colors focus-within:border-warm-accent/60">
            <Folder size={14} className="text-charcoal-300" />
            <span className="hidden text-charcoal-400 sm:inline">Workspace</span>
            <input
              value={options.cwd}
              onChange={(e) => updateOptions({ cwd: e.target.value })}
              disabled={isStreaming}
              list={WORKSPACE_DATALIST_ID}
              className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-charcoal-700 outline-none disabled:opacity-60"
              placeholder="Leave blank for launch folder, or enter C:\\code\\repo / /home/me/repo"
            />
            <datalist id={WORKSPACE_DATALIST_ID}>
              {recentWorkspaces.map((workspace) => (
                <option key={workspace.value} value={workspace.value} label={workspace.label} />
              ))}
            </datalist>
          </label>

          <label className="flex items-center gap-2 rounded-xl border border-cream-300 bg-cream-100 px-3 py-2 text-xs text-charcoal-500">
            <Sparkles size={14} className="text-warm-accent" />
            <span>Mode</span>
            <select
              value={options.mode}
              onChange={(e) => updateOptions({ mode: e.target.value as ChatOptions["mode"] })}
              disabled={isStreaming}
              className="bg-transparent text-charcoal-700 outline-none disabled:opacity-60"
            >
              <option value="smart">smart</option>
              <option value="deep">deep</option>
              <option value="rush">rush</option>
              <option value="large">large</option>
            </select>
          </label>

          <label className="flex items-center gap-2 rounded-xl border border-cream-300 bg-cream-100 px-3 py-2 text-xs text-charcoal-500">
            <input
              type="checkbox"
              checked={options.allowAll}
              onChange={(e) => updateOptions({ allowAll: e.target.checked })}
              disabled={isStreaming}
              className="accent-warm-accent"
            />
            <ShieldAlert size={14} className={options.allowAll ? "text-warm-accent" : "text-charcoal-300"} />
            <span>allow tools</span>
          </label>

          <button
            onClick={openSettings}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
              settingsOpen
                ? "border-charcoal-700 bg-charcoal-800 text-cream-100"
                : "border-cream-300 bg-cream-100 text-charcoal-500 hover:bg-cream-200"
            }`}
            title="Runtime settings and diagnostics"
          >
            <Settings2 size={14} />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>

        <AnimatePresence>
          {settingsOpen && (
            <motion.div
              initial={{ opacity: 0, y: 8, height: 0 }}
              animate={{ opacity: 1, y: 0, height: "auto" }}
              exit={{ opacity: 0, y: 8, height: 0 }}
              className="mb-3 overflow-hidden"
            >
              <div className="grid gap-3 rounded-2xl border border-cream-300 bg-cream-100 p-3 shadow-sm md:grid-cols-[1.15fr_0.85fr]">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-charcoal-400">
                    <SlidersHorizontal size={13} />
                    Runtime controls
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="rounded-xl border border-cream-300 bg-cream-50 px-3 py-2 text-xs text-charcoal-500">
                      <span className="mb-1 block font-medium text-charcoal-600">Reasoning effort</span>
                      <input
                        value={options.effort || ""}
                        onChange={(e) => updateOptions({ effort: e.target.value || undefined })}
                        disabled={isStreaming}
                        placeholder="optional"
                        className="w-full bg-transparent font-mono text-[12px] text-charcoal-700 outline-none placeholder:text-charcoal-300 disabled:opacity-60"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-3 rounded-xl border border-cream-300 bg-cream-50 px-3 py-2 text-xs text-charcoal-500">
                      <span>
                        <span className="block font-medium text-charcoal-600">IDE context</span>
                        <span className="text-charcoal-300">Pass Amp&apos;s editor context when available</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={options.useIde}
                        onChange={(e) => updateOptions({ useIde: e.target.checked })}
                        disabled={isStreaming}
                        className="accent-warm-accent"
                      />
                    </label>
                  </div>

                  {recentWorkspaces.length > 0 && (
                    <div>
                      <div className="mb-1.5 text-xs font-medium text-charcoal-500">Recent workspaces</div>
                      <div className="flex flex-wrap gap-1.5">
                        {recentWorkspaces.slice(0, 8).map((workspace) => (
                          <button
                            key={workspace.value}
                            onClick={() => updateOptions({ cwd: workspace.value })}
                            disabled={isStreaming}
                            className="max-w-[240px] truncate rounded-full border border-cream-300 bg-cream-50 px-2.5 py-1 text-[11px] text-charcoal-500 transition-colors hover:border-warm-accent/40 hover:text-charcoal-700 disabled:opacity-60"
                            title={workspace.value}
                          >
                            {workspace.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-cream-300 bg-cream-50 p-3">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-charcoal-400">
                      <HardDrive size={13} />
                      Diagnostics
                    </div>
                    <button
                      onClick={() => void loadDiagnostics()}
                      disabled={diagnosticsLoading}
                      className="rounded-md p-1.5 text-charcoal-400 transition-colors hover:bg-cream-200 hover:text-charcoal-700 disabled:opacity-60"
                      title="Refresh diagnostics"
                    >
                      <RefreshCw size={13} className={diagnosticsLoading ? "animate-spin" : undefined} />
                    </button>
                  </div>

                  {diagnosticsLoading && !diagnostics ? (
                    <div className="flex items-center gap-2 text-xs text-charcoal-400">
                      <Loader2 size={13} className="animate-spin" />
                      Reading Amp runtime
                    </div>
                  ) : diagnostics ? (
                    <div className="space-y-2 text-xs text-charcoal-500">
                      <DiagnosticRow label="Amp" value={diagnostics.version || diagnostics.ampCommand} />
                      <DiagnosticRow label="Path" value={diagnostics.ampPath || diagnostics.ampCommand} mono />
                      <DiagnosticRow label="Launch" value={diagnostics.windowsFromWsl ? "Windows Amp from WSL" : diagnostics.platform} />
                      <DiagnosticRow label="Cache" value={`${diagnostics.cache.entries} entries, ${formatBytes(diagnostics.cache.bytesApprox)}`} />
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="flex items-center gap-1.5 text-charcoal-400">
                          <Database size={12} />
                          {diagnostics.cache.freshEntries} fresh / {diagnostics.cache.expiredEntries} expired
                        </span>
                        <button
                          onClick={() => void clearCache()}
                          disabled={cacheClearing}
                          className="rounded-md border border-cream-300 px-2 py-1 text-[11px] text-charcoal-500 transition-colors hover:border-warm-accent/40 hover:text-charcoal-700 disabled:opacity-60"
                        >
                          {cacheClearing ? "Clearing" : "Clear cache"}
                        </button>
                      </div>
                      {diagnostics.versionError && (
                        <div className="flex gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-amber-800">
                          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                          <span className="line-clamp-2">{diagnostics.versionError}</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <button
                      onClick={() => void loadDiagnostics()}
                      className="flex items-center gap-2 rounded-lg border border-cream-300 px-3 py-2 text-xs text-charcoal-500 transition-colors hover:bg-cream-100"
                    >
                      <CheckCircle2 size={13} />
                      Load runtime diagnostics
                    </button>
                  )}

                  {diagnosticsError && (
                    <div className="mt-2 flex gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-700">
                      <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                      <span>{diagnosticsError}</span>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {(images.length > 0 || imageError) && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-3 overflow-hidden"
            >
              {imageError && (
                <div className="mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {imageError}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {images.map((img) => (
                  <motion.div
                    key={img.id}
                    initial={{ scale: 0.92, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.92, opacity: 0 }}
                    className="group relative overflow-hidden rounded-xl border border-cream-300 bg-cream-100 shadow-sm"
                  >
                    <img src={img.dataUrl} alt={img.filename} className="h-20 w-28 object-cover" />
                    <button
                      onClick={() => setImages((prev) => prev.filter((image) => image.id !== img.id))}
                      className="absolute right-1 top-1 rounded-full bg-charcoal-800/75 p-0.5 text-white opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      <X size={12} />
                    </button>
                    <div className="absolute bottom-0 left-0 right-0 bg-charcoal-800/65 px-1.5 py-0.5">
                      <p className="truncate text-[10px] text-white">{img.filename}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {isDragOver && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              className="mb-3 rounded-xl border border-dashed border-warm-accent bg-cream-100 px-4 py-3 text-center text-sm font-medium text-warm-accent"
            >
              Drop images into this prompt
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex items-end gap-3 rounded-2xl border border-cream-300 bg-cream-100 px-3 py-2 shadow-sm transition-colors focus-within:border-warm-accent/50">
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isStreaming}
            className="shrink-0 rounded-xl p-2 text-charcoal-400 transition-colors hover:bg-cream-200 hover:text-charcoal-600 disabled:opacity-50"
            title="Attach images"
          >
            <ImagePlus size={18} />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void addImages(e.target.files);
              e.target.value = "";
            }}
          />

          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onInput={autoResize}
            placeholder={isStreaming ? "Amp is responding..." : "Ask Amp to inspect, plan, edit, test, or review..."}
            disabled={isStreaming}
            rows={1}
            className="max-h-[220px] flex-1 resize-none bg-transparent py-2 text-sm text-charcoal-800 outline-none placeholder:text-charcoal-400 disabled:opacity-50"
          />

          {isStreaming ? (
            <button
              onClick={onStop}
              className="flex shrink-0 items-center gap-2 rounded-xl bg-charcoal-800 px-3 py-2 text-sm font-medium text-cream-100 shadow-sm transition-all hover:bg-charcoal-700"
              title="Stop run"
            >
              <Square size={14} fill="currentColor" />
              <span className="hidden sm:inline">Stop</span>
            </button>
          ) : (
            <button
              onClick={handleSend}
              disabled={!canSend}
              className={`shrink-0 rounded-xl p-2 transition-all ${
                canSend
                  ? "bg-warm-accent text-white shadow-sm hover:bg-warm-accent-dark"
                  : "cursor-not-allowed bg-cream-200 text-charcoal-300"
              } disabled:opacity-50`}
              title="Send message"
            >
              <Send size={18} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-[11px] text-charcoal-300">
          <span>Paste images directly</span>
          <span>Enter to send</span>
          <span>Shift+Enter for newline</span>
          <span>Stop cancels the Amp process</span>
        </div>
      </div>
    </div>
  );
}

function DiagnosticRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[64px_1fr] gap-2">
      <span className="text-charcoal-300">{label}</span>
      <span className={`truncate text-charcoal-600 ${mono ? "font-mono text-[11px]" : ""}`} title={value}>
        {value}
      </span>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}
