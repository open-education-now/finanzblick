import Dexie, { type Table } from 'dexie';
import { STORAGE_PREFIX } from '../config.ts';
import type { Sealed } from './crypto.ts';

/** Ein Datensatz auf der Platte: nur zufällige ID und Chiffrat. */
export interface StoredRecord extends Sealed {
  id: string;
}

export interface Snapshot {
  id?: number;
  createdAt: number;
  reason: SnapshotReason;
  /** Kopie der verschlüsselten Datensätze, dafür ist kein Schlüssel nötig. */
  records: StoredRecord[];
  dataVersion: number;
}

export type SnapshotReason = 'import' | 'update' | 'ruecksprung';

export interface MetaRow {
  key: string;
  value: unknown;
}

export const DB_NAME = `${STORAGE_PREFIX}-daten`;
export const MAX_SNAPSHOTS = 5;

export class AppDb extends Dexie {
  meta!: Table<MetaRow, string>;
  records!: Table<StoredRecord, string>;
  snapshots!: Table<Snapshot, number>;

  constructor(name = DB_NAME) {
    // „strict“: Der Browser meldet erst Erfolg, wenn die Daten wirklich auf der Platte sind.
    super(name, { chromeTransactionDurability: 'strict' });
    this.version(1).stores({ meta: 'key', records: 'id', snapshots: '++id' });
    // Neue Tabellenstruktur? Weitere version(n) ergänzen und im upgrade()
    // zuerst `await addSnapshot(tx, 'update')` aufrufen. Alte Versionen nie ändern.
  }
}

/** Datenbank oder laufende Transaktion, beide liefern Tabellen. */
interface TableSource {
  table(name: string): Table<any, any>;
}

/** Legt innerhalb einer laufenden Transaktion einen Sicherungspunkt an und behält die letzten 5. */
export async function addSnapshot(tx: TableSource, reason: SnapshotReason): Promise<void> {
  const records: StoredRecord[] = await tx.table('records').toArray();
  if (records.length === 0) return;
  const row: MetaRow | undefined = await tx.table('meta').get('dataVersion');
  const version = row?.value;
  const snapshots: Table<Snapshot, number> = tx.table('snapshots');
  await snapshots.add({
    createdAt: Date.now(), reason, records, dataVersion: typeof version === 'number' ? version : 1,
  });
  const keys = await snapshots.orderBy('id').primaryKeys();
  await snapshots.bulkDelete(keys.slice(0, Math.max(0, keys.length - MAX_SNAPSHOTS)));
}
