export function extractSsePayloads(chunk: string, state: { buffer: string }): string[] {
  state.buffer += chunk;
  const events = state.buffer.split(/\n\n/);
  state.buffer = events.pop() || "";

  return events
    .map((event) =>
      event
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.replace(/^data:\s?/, ""))
        .join("\n")
        .trim()
    )
    .filter(Boolean);
}

export function flushSsePayloads(state: { buffer: string }): string[] {
  if (!state.buffer.trim()) return [];
  const payload = state.buffer
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.replace(/^data:\s?/, ""))
    .join("\n")
    .trim();
  state.buffer = "";
  return payload ? [payload] : [];
}
