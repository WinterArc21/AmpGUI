"use client";

import { ChatMessage } from "@/lib/types";
import { motion } from "framer-motion";
import { Bot, Image as ImageIcon, User } from "lucide-react";
import { RichText } from "./rich-text";

interface MessageBubbleProps {
  message: ChatMessage;
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === "user";
  const usage = message.usage;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={`flex gap-3 ${isUser ? "justify-end" : ""}`}
    >
      {!isUser && <Avatar kind="amp" />}

      <div className={`flex-1 min-w-0 ${isUser ? "flex flex-col items-end" : ""}`}>
        <div
          className={`text-xs font-medium mb-1 ${
            isUser ? "text-charcoal-400" : "text-warm-accent"
          }`}
        >
          {isUser ? "You" : "Amp"}
        </div>

        <div
          className={`rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
            isUser
              ? "bg-charcoal-800 text-cream-100 max-w-[85%]"
              : "bg-cream-50 border border-cream-200 text-charcoal-700"
          }`}
        >
          {message.images && message.images.length > 0 && (
            <div className="grid grid-cols-2 gap-2 mb-3 max-w-lg">
              {message.images.map((img) => (
                <div
                  key={img.id}
                  className="relative rounded-xl overflow-hidden border border-cream-300 bg-cream-100"
                >
                  {img.dataUrl && !img.unavailable ? (
                    <img
                      src={img.dataUrl}
                      alt={img.filename}
                      className="max-h-56 w-full object-contain"
                    />
                  ) : (
                    <div className="flex min-h-28 flex-col items-center justify-center gap-2 px-4 py-5 text-center text-charcoal-400">
                      <ImageIcon size={22} />
                      <div className="text-xs font-medium text-charcoal-500">Image attachment</div>
                      {img.description && <div className="text-[11px] leading-snug">{img.description}</div>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {message.content && (
            <RichText content={message.content} inverted={isUser} />
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-charcoal-300 mt-1 px-1">
          <span>{formatTime(message.timestamp)}</span>
          {usage?.inputTokens || usage?.outputTokens ? (
            <span>
              {usage.inputTokens ? `${usage.inputTokens.toLocaleString()} in` : ""}
              {usage.inputTokens && usage.outputTokens ? " / " : ""}
              {usage.outputTokens ? `${usage.outputTokens.toLocaleString()} out` : ""}
            </span>
          ) : null}
        </div>
      </div>

      {isUser && <Avatar kind="user" />}
    </motion.div>
  );
}

function Avatar({ kind }: { kind: "amp" | "user" }) {
  if (kind === "user") {
    return (
      <div className="w-8 h-8 rounded-full bg-charcoal-700 flex items-center justify-center flex-shrink-0 mt-0.5 shadow-sm">
        <User size={14} className="text-cream-100" />
      </div>
    );
  }

  return (
    <div className="w-8 h-8 rounded-full bg-warm-accent flex items-center justify-center flex-shrink-0 mt-0.5 shadow-sm">
      <Bot size={15} className="text-white" />
    </div>
  );
}

function formatTime(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
