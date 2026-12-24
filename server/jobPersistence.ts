import fs from 'fs';
import os from 'os';
import path from 'path';
import { logWarn } from './logger';

const SAFE_KEY_REGEX = /^[a-zA-Z0-9_-]{3,128}$/;

export interface DurableRecordBase {
  updatedAt: number;
}

/**
 * Durable, TTL-bounded key-value job store backed by an in-memory Map and atomic
 * filesystem snapshots inside a confined temporary directory. Ensures background
 * AI analysis/package jobs survive hot restarts and unexpected process recycling.
 */
export class DurableJobStore<T extends DurableRecordBase> {
  private readonly memory = new Map<string, T>();
  private readonly baseDir: string;
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly persistEnabled: boolean;

  constructor(options: {
    namespace: string;
    ttlMs: number;
    maxEntries: number;
    rootDir?: string;
    persistEnabled?: boolean;
  }) {
    const safeNs = options.namespace.replace(/[^a-zA-Z0-9_-]/g, '_');
    const root = options.rootDir || path.join(os.tmpdir(), 'smart-teacher-jobs');
    this.baseDir = path.resolve(root, safeNs);
    this.ttlMs = options.ttlMs;
    this.maxEntries = options.maxEntries;
    this.persistEnabled = options.persistEnabled ?? true;

    if (this.persistEnabled) {
      try {
        fs.mkdirSync(this.baseDir, { recursive: true, mode: 0o700 });
        this.hydrateFromDisk();
      } catch (err) {
        logWarn('durable_job_store_init_failed', {
          namespace: safeNs,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  private resolveSafePath(key: string): string | null {
    if (!SAFE_KEY_REGEX.test(key)) return null;
    const candidate = path.resolve(this.baseDir, `${key}.json`);
    if (!candidate.startsWith(this.baseDir + path.sep)) return null;
    return candidate;
  }

  private hydrateFromDisk(): void {
    const now = Date.now();
    let files: string[] = [];
    try {
      files = fs.readdirSync(this.baseDir);
    } catch {
      return;
    }

    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      const key = file.slice(0, -5);
      const filePath = this.resolveSafePath(key);
      if (!filePath) continue;
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as T;
        if (!parsed || typeof parsed.updatedAt !== 'number') {
          fs.unlinkSync(filePath);
          continue;
        }
        if (now - parsed.updatedAt > this.ttlMs) {
          fs.unlinkSync(filePath);
          continue;
        }
        this.memory.set(key, parsed);
      } catch {
        try {
          fs.unlinkSync(filePath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
    this.prune();
  }

  private writeThrough(key: string, value: T): void {
    if (!this.persistEnabled) return;
    const target = this.resolveSafePath(key);
    if (!target) return;
    const tmpPath = `${target}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(tmpPath, JSON.stringify(value), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, target);
    } catch {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore temp cleanup failure
      }
    }
  }

  private deleteFromDisk(key: string): void {
    if (!this.persistEnabled) return;
    const target = this.resolveSafePath(key);
    if (!target) return;
    try {
      if (fs.existsSync(target)) fs.unlinkSync(target);
    } catch {
      // ignore delete error
    }
  }

  get(key: string): T | undefined {
    const inMem = this.memory.get(key);
    if (inMem) {
      if (Date.now() - inMem.updatedAt > this.ttlMs) {
        this.delete(key);
        return undefined;
      }
      return inMem;
    }

    if (!this.persistEnabled) return undefined;
    const filePath = this.resolveSafePath(key);
    if (!filePath || !fs.existsSync(filePath)) return undefined;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
      if (!parsed || typeof parsed.updatedAt !== 'number' || Date.now() - parsed.updatedAt > this.ttlMs) {
        this.deleteFromDisk(key);
        return undefined;
      }
      this.memory.set(key, parsed);
      return parsed;
    } catch {
      return undefined;
    }
  }

  set(key: string, value: T): void {
    this.memory.set(key, value);
    this.writeThrough(key, value);
  }

  /** Persists in-place mutations to a record retrieved via get(). */
  save(key: string, value: T): void {
    this.memory.set(key, value);
    this.writeThrough(key, value);
  }

  delete(key: string): boolean {
    const existed = this.memory.delete(key);
    this.deleteFromDisk(key);
    return existed;
  }

  values(): IterableIterator<T> {
    return this.memory.values();
  }

  entries(): IterableIterator<[string, T]> {
    return this.memory.entries();
  }

  get size(): number {
    return this.memory.size;
  }

  prune(): number {
    const now = Date.now();
    let removed = 0;
    for (const [id, record] of this.memory.entries()) {
      if (now - record.updatedAt > this.ttlMs) {
        this.delete(id);
        removed += 1;
      }
    }
    if (this.memory.size > this.maxEntries) {
      const oldest = Array.from(this.memory.entries()).sort(
        (a, b) => a[1].updatedAt - b[1].updatedAt
      );
      for (const [id] of oldest.slice(0, this.memory.size - this.maxEntries)) {
        this.delete(id);
        removed += 1;
      }
    }
    return removed;
  }
}
