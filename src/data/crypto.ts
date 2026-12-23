type Bytes = Uint8Array<ArrayBuffer>;

export interface Sealed {
  iv: Bytes;
  ct: Bytes;
}

export const PBKDF2_ITERATIONS = 600_000;

export const randomBytes = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
const utf8 = (s: string): Bytes => new TextEncoder().encode(s) as Bytes;

export function toBase64(bytes: Bytes): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

export function fromBase64(s: string): Bytes {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

/** Leitet aus PIN, Code oder Passwort einen AES-Schlüssel ab. Absichtlich langsam. */
export async function deriveKey(secret: string, salt: Bytes, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', utf8(secret.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export const importDataKey = (raw: Bytes): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

/** `context` bindet das Chiffrat an seinen Platz, vertauschte Datensätze fallen auf. */
export async function sealBytes(key: CryptoKey, data: Bytes, context: string): Promise<Sealed> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(context) }, key, data);
  return { iv, ct: new Uint8Array(ct) };
}

/** Wirft, wenn Schlüssel oder Daten nicht stimmen. */
export async function openBytes(key: CryptoKey, sealed: Sealed, context: string): Promise<Bytes> {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: sealed.iv, additionalData: utf8(context) }, key, sealed.ct,
  );
  return new Uint8Array(plain);
}

export const sealJson = (key: CryptoKey, value: unknown, context: string): Promise<Sealed> =>
  sealBytes(key, utf8(JSON.stringify(value)), context);

export async function openJson(key: CryptoKey, sealed: Sealed, context: string): Promise<unknown> {
  return JSON.parse(new TextDecoder().decode(await openBytes(key, sealed, context)));
}

// Ohne I, L, O und U, damit man sich beim Abschreiben nicht vertut.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 24 Zeichen mit 120 Bit Zufall, in Vierergruppen. */
export function createRecoveryCode(): string {
  const chars = Array.from(randomBytes(24), (b) => ALPHABET[b % 32]);
  return Array.from({ length: 6 }, (_, i) => chars.slice(i * 4, i * 4 + 4).join('')).join('-');
}

export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}
