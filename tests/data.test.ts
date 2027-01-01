import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { BackupError, createBackup, readBackup } from '../src/data/backup.ts';
import { createRecoveryCode, normalizeRecoveryCode, PBKDF2_ITERATIONS } from '../src/data/crypto.ts';
import { createCsv } from '../src/data/csv.ts';
import { addSnapshot, AppDb } from '../src/data/db.ts';
import { DATA_VERSION, migrate } from '../src/data/migrations.ts';
import { Store } from '../src/data/store.ts';
import {
  changePin, createVault, loadVault, renewRecoveryCode, resetPinWithCode, unlockWithPin, waitSeconds,
} from '../src/data/vault.ts';
import { defaultCategories, SALARY_ID, SETTINGS_ID } from '../src/domain/defaults.ts';
import { mergeRecords } from '../src/domain/merge.ts';
import { figures, postenOfMonth } from '../src/domain/posten.ts';
import { changeFrom, occurrence } from '../src/domain/rules.ts';
import type { Rec, Rule } from '../src/domain/types.ts';
import { isRecord } from '../src/domain/validate.ts';
import { buy, cat, data, fix, salary, uuid } from './helpers.ts';

const stores: Store[] = [];
let n = 0;
async function freshStore(pin = '482915') {
  const store = new Store(new AppDb(`test-${process.pid}-${++n}`));
  stores.push(store);
  await store.start();
  const vault = await createVault(pin);
  await store.setup(vault);
  return { store, code: vault.recoveryCode };
}
afterEach(() => {
  for (const s of stores.splice(0)) s.close();
});

/** Sucht Text in allem, was auf der Platte steht. */
async function diskText(db: AppDb): Promise<string> {
  const rows = (await Promise.all(db.tables.map((t) => t.toArray()))).flat();
  const dump = (v: unknown): string =>
    v instanceof Uint8Array ? Buffer.from(v).toString('latin1') + Buffer.from(v).toString('utf8')
      : typeof v === 'object' && v !== null ? Object.entries(v).map(([k, x]) => k + dump(x)).join('|') : String(v);
  return rows.map(dump).join('\n');
}

describe('Tresor', () => {
  it('öffnet mit PIN, nicht mit falscher PIN', async () => {
    const { store } = await freshStore();
    expect((await unlockWithPin(store.db, '111111')).ok).toBe(false);
    expect((await unlockWithPin(store.db, '482915')).ok).toBe(true);
    const vault = await loadVault(store.db);
    expect(vault?.pin.iterations).toBeGreaterThanOrEqual(600_000);
    expect(PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(600_000);
  });
  it('PIN ändern und mit Code zurücksetzen, Daten bleiben', async () => {
    const { store, code } = await freshStore();
    await store.commit({ put: [buy(6235, '2027-03-06')] });
    expect(await changePin(store.db, 'falsch', 'neu-neu-1')).toBe(false);
    expect(await changePin(store.db, '482915', 'neu-neu-1')).toBe(true);
    expect((await unlockWithPin(store.db, '482915')).ok).toBe(false);
    expect(await resetPinWithCode(store.db, 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA', 'x')).toBeNull();
    const key = await resetPinWithCode(store.db, code.toLowerCase().replaceAll('-', ' '), '135790');
    store.lock();
    await store.open(key!);
    expect(store.getState().data?.entries[0]?.amount).toBe(6235);
    expect((await unlockWithPin(store.db, '135790')).ok).toBe(true);
  });
  it('neuer Code gilt erst nach Bestätigung', async () => {
    const { store, code } = await freshStore();
    const renewed = await renewRecoveryCode(store.db, '482915');
    expect(await resetPinWithCode(store.db, code, '482915')).not.toBeNull();
    await renewed!.confirm();
    expect(await resetPinWithCode(store.db, code, '482915')).toBeNull();
    expect(await resetPinWithCode(store.db, renewed!.code, '482915')).not.toBeNull();
  });
  it('sperrt nach mehreren Fehlversuchen, auch für die richtige PIN', async () => {
    const { store } = await freshStore();
    for (let i = 0; i < 5; i++) await unlockWithPin(store.db, 'falsch');
    const r = await unlockWithPin(store.db, '482915');
    expect(r.ok).toBe(false);
    expect(!r.ok && r.until).toBeGreaterThan(Date.now());
    expect([1, 4, 5, 6, 20].map(waitSeconds)).toEqual([0, 0, 30, 60, 900]);
  });
  it('Codes sind eindeutig und fehlertolerant', () => {
    expect(createRecoveryCode()).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(normalizeRecoveryCode('oil0-ab')).toBe('0110AB');
  });
});

describe('Speicher', () => {
  it('legt nichts im Klartext ab', async () => {
    const { store } = await freshStore();
    await store.commit({ put: [buy(6235, '2027-03-06', 'Lebensmittel', 'Wochenmarkt'), fix('Miete', 80000), salary(250000)] });
    await store.replaceWithBackup({ createdAt: 5, records: store.all() });
    const text = await diskText(store.db);
    for (const s of ['Wochenmarkt', 'Miete', 'Lebensmittel', 'Gehalt', 'Yoga', ':6235', ':80000', ':250000', '2027-03', 'amount', 'categoryId', '482915']) {
      expect(text.includes(s), s).toBe(false);
    }
  });
  it('Rundgang startet nach einer Wiederherstellung nicht', async () => {
    const { store } = await freshStore();
    await store.updateSettings({ tour: true });
    await store.replaceWithBackup({ createdAt: 5, records: store.all() });
    expect(store.getState().data!.settings).toMatchObject({ onboarded: true, tour: false });
  });
  it('macht Anlegen, Ändern und Löschen rückgängig', async () => {
    const { store } = await freshStore();
    const e = buy(1000, '2027-03-06');
    const entries = () => store.getState().data!.entries.map((x) => x.amount);
    const undoAdd = await store.commit({ put: [e] });
    const undoEdit = await store.commit({ put: [{ ...e, amount: 2000 }] });
    expect(entries()).toEqual([2000]);
    await store.commit(undoEdit);
    expect(entries()).toEqual([1000]);
    const undoDelete = await store.commit({ del: [e.id] });
    expect(entries()).toEqual([]);
    await store.commit(undoDelete);
    expect(entries()).toEqual([1000]);
    await store.commit(undoAdd);
    expect(await store.db.records.get(e.id)).toBeUndefined();
  });
  it('behält alles nach Sperren und Neustart', async () => {
    const { store } = await freshStore();
    await Promise.all(Array.from({ length: 40 }, (_, i) => store.commit({ put: [buy(i + 1, '2027-03-06')] })));
    store.lock();
    expect(store.getState().data).toBeNull();
    expect(() => store.all()).toThrow();
    const second = new Store(new AppDb(store.db.name));
    stores.push(second);
    await second.start();
    expect(second.getState().phase).toBe('gesperrt');
    const r = await unlockWithPin(second.db, '482915');
    if (!r.ok) throw new Error('PIN');
    await second.open(r.key);
    expect(second.getState().data!.entries.reduce((s, e) => s + e.amount, 0)).toBe(820);
  });
  it('meldet beschädigte Datensätze, statt sie zu löschen', async () => {
    const { store } = await freshStore();
    const e = buy(1, '2027-03-06');
    await store.commit({ put: [e] });
    const row = (await store.db.records.get(e.id))!;
    row.ct[0]! ^= 1;
    await store.db.records.put(row);
    store.lock();
    const r = await unlockWithPin(store.db, '482915');
    if (r.ok) await store.open(r.key);
    expect(store.getState().damaged).toBe(1);
    expect(await store.db.records.get(e.id)).toBeDefined();
  });
});

describe('Backup', () => {
  const records = (): Rec[] => {
    const d = data([salary(250000), changeFrom(fix('Miete', 80000), '2027-04', { amount: 85000 })], [buy(6235, '2027-03-06', 'Lebensmittel', 'Käse; "Öl" 🧀')]);
    return [...d.categories, ...d.entries, ...d.rules, { ...d.settings, backupPassword: 'geheim-geheim' }];
  };
  it('stellt nach dem Löschen aller Daten den vollständigen Stand her', async () => {
    const first = await freshStore();
    await first.store.commit({ put: records() });
    const before = first.store.all();
    const file = await createBackup(before, 'mein-backup-passwort');
    await first.store.deleteEverything();

    const { store } = await freshStore('999999');
    await store.replaceWithBackup(await readBackup(file, 'mein-backup-passwort'));
    const plain = (list: Rec[]) => list.filter((r) => r.type !== 'settings').sort((a, b) => (a.id < b.id ? -1 : 1));
    expect(plain(store.all())).toEqual(plain(before));
    expect(figures(postenOfMonth(store.getState().data!, '2027-03', '2027-03-31')).left).toBe(250000 - 80000 - 6235);
    expect(await store.db.snapshots.count()).toBe(1);
  });
  it('enthält weder Klartext noch das gemerkte Passwort', async () => {
    const file = await createBackup(records(), 'mein-backup-passwort');
    // Mit Doppelpunkt, denn bloße Ziffern stecken manchmal zufällig im Zeitstempel.
    const plain = /Miete|:6235\b|Käse/;
    expect(JSON.stringify(records())).toMatch(/:6235\b/);
    expect(file).not.toMatch(plain);
    const settings = (await readBackup(file, 'mein-backup-passwort')).records.find((r) => r.type === 'settings');
    expect(settings).toMatchObject({ backupPassword: null });
  });
  it('lehnt falsches Passwort und defekte Dateien ab', async () => {
    const file = await createBackup(records(), 'mein-backup-passwort');
    const problem = (text: string, pw = 'mein-backup-passwort') =>
      readBackup(text, pw).then(() => 'gelesen', (e: unknown) => (e instanceof BackupError ? e.problem : 'anderer Fehler'));
    const json = JSON.parse(file) as Record<string, unknown>;
    expect(await problem(file, 'falsch')).toBe('passwort');
    expect(await problem(file.slice(0, -40))).toBe('format');
    expect(await problem('hallo')).toBe('format');
    expect(await problem('null')).toBe('format');
    expect(await problem(JSON.stringify({ ...json, version: 99 }))).toBe('version');
    expect(await problem(JSON.stringify({ ...json, createdAt: 1 }))).toBe('passwort');
    expect(await problem(JSON.stringify({ ...json, ct: 'AAAA' }))).toBe('passwort');
    const broken = await createBackup([...records(), { ...buy(1, '2027-01-01'), amount: 1.5 }], 'mein-backup-passwort');
    expect(await problem(broken)).toBe('inhalt');
  });
  it('liest das eingefrorene Backup der Version 1', async () => {
    const text = readFileSync(new URL('./fixtures/sicherung-v1.json', import.meta.url), 'utf8');
    const { records: old } = await readBackup(text, 'test-passwort-v1');
    const miete = old.find((r): r is Rule => r.type === 'rule' && r.name === 'Miete')!;
    expect(occurrence(miete, '2027-03')?.amount).toBe(80000);
    expect(occurrence(miete, '2027-04')?.amount).toBe(85000);
    expect(old.filter((r) => r.type === 'entry')).toHaveLength(2);
  });
  it('wandelt ältere Datenformate Stufe für Stufe um', () => {
    const steps = { 1: (r: unknown[]) => [...r, 'a'], 2: (r: unknown[]) => [...r, 'b'] };
    expect(migrate([], 1, 3, steps)).toEqual(['a', 'b']);
    expect(() => migrate([], 1, 4, steps)).toThrow();
  });
});

describe('Zusammenführen', () => {
  it('erzeugt keine Doppelungen, auch nicht beim zweiten Mal', async () => {
    const { store } = await freshStore();
    const e = buy(6235, '2027-03-06');
    await store.commit({ put: [e, fix('Miete', 80000)] });
    const backup = { createdAt: 1, records: [...store.all(), buy(1890, '2027-03-20')] };
    expect(store.previewMerge(backup)).toMatchObject({ added: 1, updated: 0 });
    await store.mergeBackup(backup);
    await store.mergeBackup(backup);
    const d = store.getState().data!;
    expect(d.entries.map((x) => x.amount).sort()).toEqual([1890, 6235]);
    expect(d.rules).toHaveLength(1);
    expect(d.categories).toHaveLength(defaultCategories(1).length);
  });
  it('nimmt die neuere Fassung', () => {
    const mine = { ...buy(1, '2027-01-01'), updatedAt: 10 };
    expect(mergeRecords([mine], [{ ...mine, amount: 2, updatedAt: 5 }]).put).toEqual([]);
    expect(mergeRecords([mine], [{ ...mine, amount: 2, updatedAt: 20 }]).put).toMatchObject([{ amount: 2 }]);
  });
  it('leitet gleichnamige eigene Kategorien um', () => {
    const base = data([]).categories[0]!;
    const mine = { ...base, id: uuid(), name: 'Garten' };
    const theirs = { ...base, id: uuid(), name: ' garten' };
    const entry = { ...buy(5, '2027-01-01'), categoryId: theirs.id };
    expect(mergeRecords([mine], [theirs, entry]).put).toEqual([{ ...entry, categoryId: mine.id }]);
  });
  it('vereinigt den Gehaltsverlauf', () => {
    const fresh = { ...salary(260000, '2027-06'), updatedAt: 99 };
    const old = changeFrom(salary(240000, '2027-01'), '2027-03', { amount: 250000 });
    const merged = mergeRecords([fresh], [old]).put[0] as Rule;
    expect(merged.id).toBe(SALARY_ID);
    expect(['2027-01', '2027-03', '2027-06'].map((m) => occurrence(merged, m)?.amount)).toEqual([240000, 250000, 260000]);
    expect(isRecord(merged)).toBe(true);
    expect(mergeRecords([merged], [old]).put).toEqual([]);
  });
  it('erkennt identische und ähnliche Fixkosten', () => {
    const mine = fix('Miete', 80000);
    expect(mergeRecords([mine], [{ ...mine, id: uuid() }]).put).toEqual([]);
    expect(mergeRecords([mine], [fix('Miete', 70000)]).similar).toEqual(['Miete']);
  });
});

describe('Sicherungspunkte', () => {
  it('behalten die letzten 5 und lassen sich zurückspielen', async () => {
    const { store } = await freshStore();
    const e = buy(4711, '2027-03-06');
    await store.commit({ put: [e] });
    const empty = { createdAt: 1, records: store.all().filter((r) => r.type !== 'entry') };
    await store.replaceWithBackup(empty);
    expect(store.getState().data!.entries).toHaveLength(0);
    const [first] = await store.db.snapshots.toArray();
    await store.restoreSnapshot(first!.id!);
    expect(store.getState().data!.entries).toHaveLength(1);
    for (let i = 0; i < 6; i++) await store.mergeBackup(empty);
    expect(await store.db.snapshots.count()).toBe(5);
  });
  it('entstehen vor einer Umwandlung der Daten', async () => {
    const { store } = await freshStore();
    await store.upgradeData(DATA_VERSION + 1, { [DATA_VERSION]: (r) => r });
    expect((await store.db.snapshots.toArray())[0]).toMatchObject({ reason: 'update', dataVersion: DATA_VERSION });
    expect((await store.db.meta.get('dataVersion'))?.value).toBe(DATA_VERSION + 1);
  });
  it('Unlesbares sperrt bei einer Umwandlung niemanden aus und bleibt liegen', async () => {
    const { store } = await freshStore();
    const broken = { id: uuid(), iv: new Uint8Array(12), ct: new Uint8Array(40) };
    await store.db.records.put(broken);
    const count = await store.db.records.count();
    await store.upgradeData(DATA_VERSION + 1, { [DATA_VERSION]: (r) => r.slice(1) });
    expect(await store.db.records.count()).toBe(count - 1);
    expect(await store.db.records.get(broken.id)).toEqual(broken);
  });
  it('bricht eine Umwandlung ohne Schaden ab', async () => {
    const { store } = await freshStore();
    const before = await store.db.records.toArray();
    await expect(store.upgradeData(DATA_VERSION + 1, {})).rejects.toThrow();
    expect(await store.db.records.toArray()).toEqual(before);
  });
  it('funktionieren im Upgrade der Datenbankstruktur, ohne Schlüssel', async () => {
    const { store } = await freshStore();
    const { name } = store.db;
    const count = await store.db.records.count();
    store.close();
    const next = new Dexie(name);
    next.version(1).stores({ meta: 'key', records: 'id', snapshots: '++id' });
    next.version(2).stores({ budgets: 'id' }).upgrade((tx) => addSnapshot(tx, 'update'));
    await next.open();
    const [snapshot] = await next.table('snapshots').toArray();
    expect(snapshot.records).toHaveLength(count);
    next.close();
  });
});

describe('CSV', () => {
  it('passt zu deutschem Excel', () => {
    const d = data([salary(250000), fix('Miete', 80000)], [buy(123456, '2027-01-06', 'Lebensmittel', 'Käse; "Öl"'), buy(5, '2027-03-01', 'Auto', '=1+1')]);
    const csv = createCsv(d, '2027-01-15');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines).toContain('06.01.2027;Ausgabe;variabel;Lebensmittel;"Käse; ""Öl""";-1234,56;gebucht');
    expect(lines).toContain('01.01.2027;Einnahme;fix;Gehalt;Gehalt;2500,00;gebucht');
    expect(lines).toContain("01.03.2027;Ausgabe;variabel;Auto;'=1+1;-0,05;geplant");
    expect(lines.filter((l) => l.includes('Miete'))).toHaveLength(1);
  });
});

describe('Prüfung', () => {
  it('erkennt unbrauchbare Datensätze', () => {
    const e = buy(1, '2027-01-01');
    expect(isRecord(e)).toBe(true);
    expect(isRecord(fix('Miete', 1))).toBe(true);
    expect(cat('Miete')).not.toBe(SETTINGS_ID);
    for (const bad of [null, {}, { ...e, amount: -1 }, { ...e, amount: '5' }, { ...e, date: '2027-02-30' }, { ...e, id: 'x' }, { ...e, type: 'x' }, { ...fix('A', 1, { category: 'Auto' }), versions: [] }]) {
      expect(isRecord(bad)).toBe(false);
    }
  });
});
