export function workspacePathFromTree(tree?: string): string | undefined {
  if (!tree) return undefined;

  let value = tree;
  try {
    const url = new URL(tree);
    value = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  } catch {
    value = tree;
  }

  value = value.replace(/\\/g, "/");

  const driveMatch = value.match(/^([a-zA-Z]):\/?(.*)$/);
  if (driveMatch) {
    const drive = driveMatch[1].toLowerCase();
    const rest = driveMatch[2] || "";
    if (drive === "z" && rest.toLowerCase().startsWith("home/")) {
      return `/${rest}`;
    }
    return `/mnt/${drive}/${rest}`.replace(/\/$/, "");
  }

  if (value.startsWith("file://")) return value.replace(/^file:\/\//, "");
  return value;
}

export function workspaceLabel(workspace?: string): string {
  if (!workspace) return "Unknown workspace";
  const path = workspacePathFromTree(workspace) || workspace;
  const parts = path.split(/[\\/]/).filter(Boolean);
  if (!parts.length) return path;
  return parts.slice(-2).join("/");
}

export function projectNameFromWorkspace(workspace?: string): string {
  if (!workspace) return "No workspace";
  const path = workspacePathFromTree(workspace) || workspace;
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || path;
}

export function canonicalWorkspace(workspace?: string): string {
  return (workspacePathFromTree(workspace) || workspace || "").replace(/\\/g, "/").replace(/\/$/, "").toLowerCase();
}

export function buildRecentWorkspaces(threads: { tree?: string }[], current?: string) {
  const seen = new Set<string>();
  const items: { value: string; label: string }[] = [];

  const add = (workspace?: string) => {
    const value = workspacePathFromTree(workspace) || workspace;
    if (!value) return;
    const key = canonicalWorkspace(value);
    if (!key || seen.has(key)) return;
    seen.add(key);
    items.push({ value, label: workspaceLabel(value) });
  };

  add(current);
  for (const thread of threads) add(thread.tree);
  return items.slice(0, 16);
}
