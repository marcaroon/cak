import { VEHICLE_CONFIG_ID } from "../vehicle/config";
import { GhostPlayer } from "./ghost";

export interface TrialRecord {
  time: number;
  splits: number[];
  /** ISO 8601. */
  achievedAt: string;
}

/**
 * Penyimpanan rekor. Implementasi lokal di bawah bisa diganti dengan versi
 * daring tanpa mengubah logika permainan.
 */
export interface RecordStore {
  best(key: string): TrialRecord | null;
  ghost(key: string): Promise<Float32Array | null>;
  save(key: string, record: TrialRecord, ghost: Float32Array): Promise<void>;
}

/** Rekor hanya sebanding bila rute, versi peta, dan konfigurasi mobil sama persis. */
export function recordKey(routeId: string, mapVersion: string, vehicle: string = VEHICLE_CONFIG_ID): string {
  return `${routeId}|${mapVersion}|${vehicle}`;
}

const RECORDS = "surabaya-drive:records";
const DB = "surabaya-drive";
const GHOSTS = "ghosts";

function isRecord(v: unknown): v is TrialRecord {
  const r = v as TrialRecord;
  return !!r && Number.isFinite(r.time) && r.time > 0 && Array.isArray(r.splits) && r.splits.every(Number.isFinite);
}

export class LocalRecordStore implements RecordStore {
  constructor(
    private readonly storage: Pick<Storage, "getItem" | "setItem"> | null = typeof localStorage === "undefined" ? null : localStorage,
    private readonly idb: IDBFactory | null = typeof indexedDB === "undefined" ? null : indexedDB,
  ) {}

  private all(): Record<string, unknown> {
    try {
      return JSON.parse(this.storage?.getItem(RECORDS) ?? "{}") ?? {};
    } catch {
      return {};
    }
  }

  best(key: string): TrialRecord | null {
    const r = this.all()[key];
    return isRecord(r) ? r : null;
  }

  async save(key: string, record: TrialRecord, ghost: Float32Array): Promise<void> {
    const previous = this.best(key);
    if (previous && previous.time <= record.time) return;
    this.storage?.setItem(RECORDS, JSON.stringify({ ...this.all(), [key]: record }));
    // Ghost opsional: kegagalan IndexedDB tidak boleh menghapus rekor waktu.
    try {
      const db = await this.open();
      if (db) await request(db.transaction(GHOSTS, "readwrite").objectStore(GHOSTS).put({ time: record.time, samples: ghost }, key));
      db?.close();
    } catch (error) {
      console.warn("Ghost tidak tersimpan", error);
    }
  }

  async ghost(key: string): Promise<Float32Array | null> {
    try {
      const db = await this.open();
      if (!db) return null;
      const row = await request<{ time: number; samples: unknown } | undefined>(db.transaction(GHOSTS).objectStore(GHOSTS).get(key));
      db.close();
      // Ghost harus milik rekor yang sedang berlaku.
      return row && row.time === this.best(key)?.time && GhostPlayer.isValid(row.samples) ? row.samples : null;
    } catch {
      return null;
    }
  }

  private async open(): Promise<IDBDatabase | null> {
    if (!this.idb) return null;
    const open = this.idb.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(GHOSTS);
    return request(open);
  }
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
