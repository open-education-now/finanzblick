import type { Rec } from '../domain/types.ts';
import { isRecord } from '../domain/validate.ts';
import { deriveKey, fromBase64, openJson, PBKDF2_ITERATIONS, randomBytes, sealJson, toBase64 } from './crypto.ts';
import { DATA_VERSION, migrate } from './migrations.ts';

// Kennung der Datei. Nie ändern, sonst sind alte Backups nicht mehr lesbar.
const FORMAT = 'hhb-backup';
const FILE_VERSION = 1;

interface BackupFile {
  format: typeof FORMAT;
  version: number;
  createdAt: number;
  iterations: number;
  salt: string;
  iv: string;
  ct: string;
}

export interface BackupContent {
  createdAt: number;
  records: Rec[];
}

export type BackupProblem = 'format' | 'version' | 'passwort' | 'inhalt';

export class BackupError extends Error {
  constructor(readonly problem: BackupProblem) {
    super(problem);
  }
}

const context = (f: Pick<BackupFile, 'version' | 'createdAt'>) => `${FORMAT}:${f.version}:${f.createdAt}`;

export async function createBackup(records: Rec[], password: string, now = Date.now()): Promise<string> {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, PBKDF2_ITERATIONS);
  // Das gemerkte Backup-Passwort bleibt auf dem Gerät.
  const clean = records.map((r) => (r.type === 'settings' ? { ...r, backupPassword: null } : r));
  const head = { version: FILE_VERSION, createdAt: now };
  const { iv, ct } = await sealJson(key, { dataVersion: DATA_VERSION, records: clean }, context(head));
  const file: BackupFile = {
    format: FORMAT, ...head, iterations: PBKDF2_ITERATIONS,
    salt: toBase64(salt), iv: toBase64(iv), ct: toBase64(ct),
  };
  return JSON.stringify(file);
}

function parseFile(text: string): BackupFile {
  let f: Partial<BackupFile> | null;
  try {
    f = JSON.parse(text.replace(/^\uFEFF/, '')) as Partial<BackupFile> | null;
  } catch {
    throw new BackupError('format');
  }
  if (f?.format !== FORMAT || typeof f.version !== 'number') throw new BackupError('format');
  if (f.version > FILE_VERSION) throw new BackupError('version');
  const { iterations, createdAt } = f;
  if (
    typeof createdAt !== 'number' || typeof iterations !== 'number' ||
    !Number.isInteger(iterations) || iterations < 1 || iterations > 10_000_000 ||
    typeof f.salt !== 'string' || typeof f.iv !== 'string' || typeof f.ct !== 'string'
  ) {
    throw new BackupError('format');
  }
  return f as BackupFile;
}

/** Liest und prüft eine Datei vollständig, ohne irgendetwas zu verändern. */
export async function readBackup(text: string, password: string): Promise<BackupContent> {
  const file = parseFile(text);
  let payload: { dataVersion?: unknown; records?: unknown };
  try {
    const key = await deriveKey(password, fromBase64(file.salt), file.iterations);
    payload = (await openJson(key, { iv: fromBase64(file.iv), ct: fromBase64(file.ct) }, context(file))) as typeof payload;
  } catch {
    // AES-GCM unterscheidet nicht zwischen falschem Passwort und beschädigter Datei.
    throw new BackupError('passwort');
  }
  if (typeof payload.dataVersion !== 'number' || !Array.isArray(payload.records)) throw new BackupError('inhalt');
  if (payload.dataVersion > DATA_VERSION) throw new BackupError('version');
  const records = migrate(payload.records, payload.dataVersion);
  if (!records.every(isRecord)) throw new BackupError('inhalt');
  if (new Set(records.map((r) => r.id)).size !== records.length) throw new BackupError('inhalt');
  if (records.filter((r) => r.type === 'settings').length !== 1) throw new BackupError('inhalt');
  return { createdAt: file.createdAt, records };
}

export const BACKUP_MESSAGES: Record<BackupProblem, string> = {
  format: 'Das ist keine Backup-Datei dieser App oder sie ist beschädigt.',
  version: 'Dieses Backup stammt aus einer neueren App-Version. Bitte aktualisiere zuerst die App.',
  passwort: 'Das Passwort stimmt nicht oder die Datei ist beschädigt.',
  inhalt: 'Der Inhalt der Datei ist unvollständig oder beschädigt.',
};
