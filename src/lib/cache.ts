import Database from "better-sqlite3";
import * as fs from "fs";
import * as path from "path";

export type CacheStats = {
  dbPath: string;
  entries: number;
  freshEntries: number;
  expiredEntries: number;
  bytesApprox: number;
  updatedAt?: string;
};

type CacheRow = {
  value: string;
  expires_at: number;
  updated_at: number;
};

let db: Database.Database | null = null;

function cacheDir() {
  return process.env.AMP_GUI_CACHE_DIR || path.join(process.cwd(), ".amp-gui-cache");
}

export function cacheDbPath() {
  return path.join(cacheDir(), "amp-gui-cache.sqlite");
}

function getDb() {
  if (db) return db;
  fs.mkdirSync(cacheDir(), { recursive: true });
  db = new Database(cacheDbPath());
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS kv_cache (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_kv_cache_expires ON kv_cache(expires_at);
  `);
  return db;
}

export function getCache<T>(key: string, options: { allowStale?: boolean } = {}): T | null {
  const row = getDb()
    .prepare("SELECT value, expires_at, updated_at FROM kv_cache WHERE key = ?")
    .get(key) as CacheRow | undefined;

  if (!row) return null;
  if (!options.allowStale && row.expires_at <= Date.now()) return null;

  try {
    return JSON.parse(row.value) as T;
  } catch {
    deleteCache(key);
    return null;
  }
}

export function setCache<T>(key: string, value: T, ttlMs: number) {
  const now = Date.now();
  getDb()
    .prepare(
      `INSERT INTO kv_cache (key, value, expires_at, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        expires_at = excluded.expires_at,
        updated_at = excluded.updated_at`
    )
    .run(key, JSON.stringify(value), now + ttlMs, now);
}

export function deleteCache(key: string) {
  getDb().prepare("DELETE FROM kv_cache WHERE key = ?").run(key);
}

export function clearCache(prefix?: string) {
  if (prefix) {
    getDb().prepare("DELETE FROM kv_cache WHERE key LIKE ?").run(`${prefix}%`);
    return;
  }
  getDb().prepare("DELETE FROM kv_cache").run();
}

export function pruneExpiredCache() {
  getDb().prepare("DELETE FROM kv_cache WHERE expires_at <= ?").run(Date.now());
}

export function cacheStats(): CacheStats {
  const database = getDb();
  const now = Date.now();
  const row = database
    .prepare(
      `SELECT
        COUNT(*) as entries,
        SUM(CASE WHEN expires_at > ? THEN 1 ELSE 0 END) as freshEntries,
        SUM(CASE WHEN expires_at <= ? THEN 1 ELSE 0 END) as expiredEntries,
        SUM(LENGTH(value)) as bytesApprox,
        MAX(updated_at) as updatedAt
       FROM kv_cache`
    )
    .get(now, now) as {
    entries?: number;
    freshEntries?: number;
    expiredEntries?: number;
    bytesApprox?: number;
    updatedAt?: number;
  };

  return {
    dbPath: cacheDbPath(),
    entries: Number(row.entries || 0),
    freshEntries: Number(row.freshEntries || 0),
    expiredEntries: Number(row.expiredEntries || 0),
    bytesApprox: Number(row.bytesApprox || 0),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : undefined,
  };
}
