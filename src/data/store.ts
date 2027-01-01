import { STORAGE_PREFIX } from '../config.ts';
import { defaultCategories, defaultSettings } from '../domain/defaults.ts';
import { mergeRecords, type MergeResult } from '../domain/merge.ts';
import type { AppData, Category, Entry, Pot, Rec, Rule, Settings } from '../domain/types.ts';
import { isRecord } from '../domain/validate.ts';
import type { BackupContent } from './backup.ts';
import { openJson, sealJson } from './crypto.ts';
import { addSnapshot, AppDb, type StoredRecord } from './db.ts';
import { DATA_VERSION, migrate, MIGRATIONS } from './migrations.ts';
import type { NewVault } from './vault.ts';

export type Phase = 'laden' | 'neu' | 'gesperrt' | 'offen';

export interface State {
  phase: Phase;
  data: AppData | null;
  /** Datensätze, die sich nicht entschlüsseln ließen. Sie werden nie gelöscht. */
  damaged: number;
}

export interface Change {
  put?: Rec[];
  del?: string[];
}

/**
 * Hält die entschlüsselten Daten im Arbeitsspeicher. Jede Änderung wird zuerst
 * verschlüsselt auf die Platte geschrieben und erst danach angezeigt.
 */
export class Store {
  private state: State = { phase: 'laden', data: null, damaged: 0 };
  private listeners = new Set<() => void>();
  private records = new Map<string, Rec>();
  private key: CryptoKey | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`${STORAGE_PREFIX}-tabs`);

  constructor(readonly db: AppDb = new AppDb()) {
    // Zweites Fenster am PC: Änderungen übernehmen, statt sie zu überschreiben.
    this.channel?.addEventListener('message', (e: MessageEvent) => {
      if (e.data === 'geloescht') globalThis.location?.reload();
      else if (this.key) void this.enqueue(() => this.reload());
    });
  }

  getState = (): State => this.state;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  close(): void {
    this.channel?.close();
    this.db.close();
  }

  private emit(patch: Partial<State>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  async start(): Promise<void> {
    const vault = await this.db.meta.get('vault');
    this.emit({ phase: vault ? 'gesperrt' : 'neu' });
  }

  /** Schreibt Tresor und Startdaten in einem Zug. Vorher ist nichts gespeichert. */
  async setup({ vault, key }: NewVault): Promise<void> {
    const now = Date.now();
    const stored = await sealAll(key, [...defaultCategories(now), defaultSettings(now)]);
    await this.db.transaction('rw', this.db.meta, this.db.records, async () => {
      if (await this.db.meta.get('vault')) throw new Error('Es gibt schon einen Tresor');
      await this.db.meta.bulkPut([
        { key: 'vault', value: vault },
        { key: 'dataVersion', value: DATA_VERSION },
      ]);
      await this.db.records.bulkPut(stored);
    });
    await this.open(key);
  }

  async open(key: CryptoKey): Promise<void> {
    await this.enqueue(async () => {
      this.key = key;
      try {
        await this.upgradeData();
        await this.reload();
      } catch (error) {
        this.key = null;
        throw error;
      }
    });
  }

  lock(): void {
    this.key = null;
    this.records.clear();
    this.emit({ phase: 'gesperrt', data: null, damaged: 0 });
  }

  /** Bringt ältere Datensätze auf den aktuellen Stand, mit Sicherungspunkt davor. */
  async upgradeData(target = DATA_VERSION, steps = MIGRATIONS): Promise<void> {
    const key = this.requireKey();
    const current = ((await this.db.meta.get('dataVersion'))?.value as number | undefined) ?? 1;
    if (current > target) throw new Error('Die Daten stammen aus einer neueren App-Version.');
    if (current === target) return;
    // Unlesbares bleibt unverändert liegen und wird danach gemeldet. Es darf niemanden aussperren.
    const { records, opened } = await openAll(key, await this.db.records.toArray());
    const stored = await sealAll(key, migrate(records, current, target, steps) as Rec[]);
    await this.db.transaction('rw', this.db.meta, this.db.records, this.db.snapshots, async () => {
      await addSnapshot(this.db, 'update');
      await this.db.records.bulkDelete(opened);
      await this.db.records.bulkPut(stored);
      await this.db.meta.put({ key: 'dataVersion', value: target });
    });
  }

  private requireKey(): CryptoKey {
    if (!this.key) throw new Error('Die App ist gesperrt');
    return this.key;
  }

  private async reload(): Promise<void> {
    const key = this.requireKey();
    const { records, damaged } = await openAll(key, await this.db.records.toArray());
    if (this.key !== key) return; // inzwischen gesperrt
    const valid = records.filter(isRecord);
    this.records = new Map(valid.map((r) => [r.id, r]));
    this.publish(damaged + records.length - valid.length);
  }

  private publish(damaged = this.state.damaged): void {
    const all = [...this.records.values()];
    this.emit({
      phase: 'offen',
      damaged,
      data: {
        categories: all.filter((r): r is Category => r.type === 'category').sort((a, b) => a.order - b.order),
        entries: all.filter((r): r is Entry => r.type === 'entry'),
        rules: all.filter((r): r is Rule => r.type === 'rule').sort((a, b) => a.createdAt - b.createdAt),
        pots: all.filter((r): r is Pot => r.type === 'pot').sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)),
        settings: all.find((r): r is Settings => r.type === 'settings') ?? defaultSettings(0),
      },
    });
  }

  all(): Rec[] {
    this.requireKey();
    return [...this.records.values()];
  }

  /** Speichert Änderungen und liefert die Gegenänderung für „Rückgängig“. */
  commit(change: Change): Promise<Change> {
    return this.enqueue(async () => {
      const key = this.requireKey();
      const now = Date.now();
      const put = (change.put ?? []).map((r) => ({ ...r, updatedAt: now }));
      // Nie etwas schreiben, das die App beim nächsten Start nicht mehr lesen würde.
      if (!put.every(isRecord)) throw new Error('Ungültiger Eintrag');
      const del = change.del ?? [];
      const ids = [...put.map((r) => r.id), ...del];
      const inverse: Change = {
        put: ids.flatMap((id) => this.records.get(id) ?? []),
        del: put.filter((r) => !this.records.has(r.id)).map((r) => r.id),
      };
      const stored = await sealAll(key, put);
      await this.db.transaction('rw', this.db.records, async () => {
        await this.db.records.bulkPut(stored);
        await this.db.records.bulkDelete(del);
      });
      if (this.key === key) {
        for (const r of put) this.records.set(r.id, r);
        for (const id of del) this.records.delete(id);
        this.publish();
      }
      this.channel?.postMessage('geaendert');
      return inverse;
    });
  }

  updateSettings(patch: Partial<Settings>): Promise<Change> {
    const settings = this.requireData().settings;
    return this.commit({ put: [{ ...settings, ...patch }] });
  }

  private requireData(): AppData {
    if (!this.state.data) throw new Error('Die App ist gesperrt');
    return this.state.data;
  }

  // --- Backup ---------------------------------------------------------------

  previewMerge(backup: BackupContent): MergeResult {
    return mergeRecords(this.all(), backup.records);
  }

  mergeBackup(backup: BackupContent): Promise<void> {
    return this.enqueue(async () => {
      const stored = await sealAll(this.requireKey(), mergeRecords(this.all(), backup.records).put);
      await this.withSnapshot('import', () => this.db.records.bulkPut(stored));
    });
  }

  replaceWithBackup(backup: BackupContent): Promise<void> {
    return this.enqueue(async () => {
      const mine = this.requireData().settings;
      const records = backup.records.map((r) =>
        r.type === 'settings'
          ? { ...r, lastBackupAt: backup.createdAt, backupPassword: mine.backupPassword, onboarded: true, tour: false }
          : r,
      );
      const stored = await sealAll(this.requireKey(), records);
      await this.withSnapshot('import', async () => {
        await this.db.records.clear();
        await this.db.records.bulkPut(stored);
      });
    });
  }

  restoreSnapshot(id: number): Promise<void> {
    return this.enqueue(async () => {
      const key = this.requireKey();
      const snapshot = await this.db.snapshots.get(id);
      if (!snapshot) throw new Error('Sicherungspunkt nicht gefunden');
      // Erst prüfen, ob er sich wirklich lesen lässt.
      const { records, damaged } = await openAll(key, snapshot.records);
      if (damaged > 0) throw new Error('Der Sicherungspunkt ist beschädigt');
      const stored = await sealAll(key, migrate(records, snapshot.dataVersion) as Rec[]);
      await this.withSnapshot('ruecksprung', async () => {
        await this.db.records.clear();
        await this.db.records.bulkPut(stored);
      });
    });
  }

  /** Sicherungspunkt und Änderung in einer Transaktion: ganz oder gar nicht. */
  private async withSnapshot(reason: 'import' | 'ruecksprung', job: () => PromiseLike<unknown>): Promise<void> {
    await this.db.transaction('rw', this.db.meta, this.db.records, this.db.snapshots, async () => {
      await addSnapshot(this.db, reason);
      await job();
    });
    await this.reload();
    this.channel?.postMessage('geaendert');
  }

  async deleteEverything(): Promise<void> {
    await this.enqueue(async () => {
      this.key = null;
      this.records.clear();
      await this.db.delete();
      this.channel?.postMessage('geloescht');
    });
  }
}

function sealAll(key: CryptoKey, records: Rec[]): Promise<StoredRecord[]> {
  return Promise.all(records.map(async (r) => ({ id: r.id, ...(await sealJson(key, r, r.id)) })));
}

async function openAll(key: CryptoKey, stored: StoredRecord[]): Promise<{ records: unknown[]; opened: string[]; damaged: number }> {
  const results = await Promise.allSettled(stored.map((s) => openJson(key, s, s.id)));
  const records = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  const opened = stored.filter((_, i) => results[i]?.status === 'fulfilled').map((s) => s.id);
  return { records, opened, damaged: results.length - records.length };
}
