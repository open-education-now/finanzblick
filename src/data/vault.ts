import {
  createRecoveryCode, deriveKey, importDataKey, normalizeRecoveryCode, openBytes,
  PBKDF2_ITERATIONS, randomBytes, sealBytes, type Sealed,
} from './crypto.ts';
import type { AppDb } from './db.ts';

type Bytes = Uint8Array<ArrayBuffer>;

/** Der Datenschlüssel, verpackt mit einem abgeleiteten Schlüssel. */
interface WrappedKey extends Sealed {
  salt: Bytes;
  iterations: number;
}

export interface Vault {
  version: 1;
  pin: WrappedKey;
  recovery: WrappedKey;
}

export interface NewVault {
  vault: Vault;
  recoveryCode: string;
  key: CryptoKey;
}

async function wrap(raw: Bytes, secret: string, slot: string): Promise<WrappedKey> {
  const salt = randomBytes(16);
  const key = await deriveKey(secret, salt, PBKDF2_ITERATIONS);
  return { salt, iterations: PBKDF2_ITERATIONS, ...(await sealBytes(key, raw, `schluessel:${slot}`)) };
}

async function unwrap(w: WrappedKey, secret: string, slot: string): Promise<Bytes | null> {
  const key = await deriveKey(secret, w.salt, w.iterations);
  try {
    return await openBytes(key, w, `schluessel:${slot}`);
  } catch {
    return null;
  }
}

export async function createVault(secret: string): Promise<NewVault> {
  const raw = randomBytes(32);
  const recoveryCode = createRecoveryCode();
  const [pin, recovery, key] = await Promise.all([
    wrap(raw, secret, 'pin'),
    wrap(raw, normalizeRecoveryCode(recoveryCode), 'code'),
    importDataKey(raw),
  ]);
  raw.fill(0);
  return { vault: { version: 1, pin, recovery }, recoveryCode, key };
}

export async function loadVault(db: AppDb): Promise<Vault | null> {
  return ((await db.meta.get('vault'))?.value as Vault | undefined) ?? null;
}

const saveVault = (db: AppDb, vault: Vault) => db.meta.put({ key: 'vault', value: vault });

async function requireVault(db: AppDb): Promise<Vault> {
  const vault = await loadVault(db);
  if (!vault) throw new Error('Kein Tresor vorhanden');
  return vault;
}

// --- Fehlversuche -----------------------------------------------------------

interface Attempts {
  fails: number;
  until: number;
}

/** Ab dem 5. Fehlversuch 30 s, dann jeweils doppelt so lange, höchstens 15 min. */
export function waitSeconds(fails: number): number {
  return fails < 5 ? 0 : Math.min(900, 30 * 2 ** (fails - 5));
}

export async function lockedUntil(db: AppDb): Promise<number> {
  return ((await db.meta.get('versuche'))?.value as Attempts | undefined)?.until ?? 0;
}

export type UnlockResult = { ok: true; key: CryptoKey } | { ok: false; until: number };

/** Zählt den Versuch vor der Prüfung, damit Schließen der App nichts zurücksetzt. */
export async function unlockWithPin(db: AppDb, secret: string): Promise<UnlockResult> {
  const raw = await tryPin(db, secret);
  if (raw instanceof Uint8Array) {
    const key = await importDataKey(raw);
    raw.fill(0);
    return { ok: true, key };
  }
  return { ok: false, until: raw.until };
}

async function tryPin(db: AppDb, secret: string): Promise<Bytes | { until: number }> {
  const vault = await requireVault(db);
  const attempts = await db.transaction('rw', db.meta, async () => {
    const old = ((await db.meta.get('versuche'))?.value as Attempts | undefined) ?? { fails: 0, until: 0 };
    if (old.until > Date.now()) return { ...old, blocked: true };
    const fails = old.fails + 1;
    const next: Attempts = { fails, until: Date.now() + waitSeconds(fails) * 1000 };
    await db.meta.put({ key: 'versuche', value: next });
    return { ...next, blocked: false };
  });
  if (attempts.blocked) return { until: attempts.until };
  const raw = await unwrap(vault.pin, secret, 'pin');
  if (!raw) return { until: waitSeconds(attempts.fails) > 0 ? attempts.until : 0 };
  await db.meta.delete('versuche');
  return raw;
}

// --- Schlüssel ändern -------------------------------------------------------

/** Neue PIN mit der alten. Die Daten selbst müssen nicht neu verschlüsselt werden. */
export async function changePin(db: AppDb, oldSecret: string, newSecret: string): Promise<boolean> {
  const raw = await tryPin(db, oldSecret);
  if (!(raw instanceof Uint8Array)) return false;
  const pin = await wrap(raw, newSecret, 'pin');
  raw.fill(0);
  await saveVault(db, { ...(await requireVault(db)), pin });
  return true;
}

/** Neuer Wiederherstellungscode; der alte wird damit ungültig. */
export async function renewRecoveryCode(
  db: AppDb, secret: string,
): Promise<{ code: string; confirm: () => Promise<void> } | null> {
  const raw = await tryPin(db, secret);
  if (!(raw instanceof Uint8Array)) return null;
  const code = createRecoveryCode();
  const recovery = await wrap(raw, normalizeRecoveryCode(code), 'code');
  raw.fill(0);
  // Erst nach der Bestätigung speichern, sonst stünde man ohne notierten Code da.
  return { code, confirm: async () => void (await saveVault(db, { ...(await requireVault(db)), recovery })) };
}

/** PIN vergessen: Der Code öffnet den Tresor, danach gilt die neue PIN. */
export async function resetPinWithCode(db: AppDb, code: string, newSecret: string): Promise<CryptoKey | null> {
  const vault = await requireVault(db);
  const raw = await unwrap(vault.recovery, normalizeRecoveryCode(code), 'code');
  if (!raw) return null;
  const pin = await wrap(raw, newSecret, 'pin');
  const key = await importDataKey(raw);
  raw.fill(0);
  await db.transaction('rw', db.meta, async () => {
    await saveVault(db, { ...vault, pin });
    await db.meta.delete('versuche');
  });
  return key;
}
