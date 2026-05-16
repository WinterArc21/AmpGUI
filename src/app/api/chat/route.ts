import { NextRequest } from "next/server";
import { streamChat, validateCwd } from "@/lib/amp";
import { AmpMode, StreamEvent } from "@/lib/types";

export const runtime = "nodejs";

export const maxDuration = 300;

const VALID_MODES = new Set<AmpMode>(["smart", "deep", "rush", "large"]);

function jsonError(message: string, status = 400) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body");
  }

  const prompt = typeof body.prompt === "string" ? body.prompt : "";
  const images = Array.isArray(body.images) ? body.images : [];

  if (!prompt.trim() && images.length === 0) {
    return jsonError("prompt or at least one image is required");
  }

  const cwd = typeof body.cwd === "string" && body.cwd.trim() ? body.cwd.trim() : process.cwd();
  const mode = VALID_MODES.has(body.mode) ? body.mode : "smart";
  const effort = typeof body.effort === "string" && body.effort.trim() ? body.effort.trim() : undefined;
  const threadId = typeof body.threadId === "string" && body.threadId ? body.threadId : null;
  const allowAll = Boolean(body.allowAll);
  const useIde = body.useIde !== false;

  if (threadId && !/^T-[A-Za-z0-9-]+$/.test(threadId)) {
    return jsonError("Invalid Amp thread id");
  }

  try {
    validateCwd(cwd);
  } catch (error: any) {
    return jsonError(error.message || "Invalid workspace path");
  }

  const encoder = new TextEncoder();

  const readable = new ReadableStream({
    start(controller) {
      let closed = false;

      const sendEvent = (event: StreamEvent | Record<string, unknown>) => {
        if (!closed) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        }
      };

      const close = () => {
        if (!closed) {
          closed = true;
          controller.close();
        }
      };

      const child = streamChat(
        {
          prompt,
          threadId,
          images,
          cwd,
          mode,
          effort,
          allowAll,
          useIde,
        },
        (event: StreamEvent) => sendEvent(event),
        (error: Error) => {
          sendEvent({ type: "error", error: error.message });
          close();
        },
        (code: number | null) => {
          sendEvent({ type: "close", exitCode: code });
          close();
        }
      );

      let killTimer: ReturnType<typeof setTimeout> | null = null;
      const terminateChild = () => {
        if (child.killed || child.exitCode !== null || child.signalCode !== null) return;
        child.kill("SIGTERM");
        killTimer = setTimeout(() => {
          if (!child.killed && child.exitCode === null && child.signalCode === null) {
            child.kill("SIGKILL");
          }
        }, 1500);
      };

      child.once("close", () => {
        if (killTimer) clearTimeout(killTimer);
      });

      req.signal.addEventListener("abort", () => {
        terminateChild();
        close();
      });
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
