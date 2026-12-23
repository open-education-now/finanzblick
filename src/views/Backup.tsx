import { Download, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { APP_NAME } from '../config.ts';
import { BACKUP_MESSAGES, type BackupContent, BackupError, createBackup, readBackup } from '../data/backup.ts';
import type { Snapshot } from '../data/db.ts';
import { today as localDate } from '../domain/dates.ts';
import { useApp } from '../state/app.ts';
import { Field, Head, Section } from '../ui/parts.tsx';
import { SecretField } from '../ui/Secret.tsx';
import { Confirm } from '../ui/Sheet.tsx';
import { backupDate } from './Overview.tsx';

export const fileName = (kind: string, ending: string, date = localDate()) =>
  `${APP_NAME.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${kind}-${date}.${ending}`;

export function download(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const time = (at: number) => new Date(at).toLocaleString('de-DE', { dateStyle: 'long', timeStyle: 'short' });
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Datei fürs Teilen-Menü: .json, sonst .txt mit gleichem Inhalt, sonst nur Download. */
function shareable(text: string): File | null {
  const candidates = [
    new File([text], fileName('backup', 'json'), { type: 'application/json' }),
    new File([text], fileName('backup', 'txt'), { type: 'text/plain' }),
  ];
  return candidates.find((f) => typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] })) ?? null;
}

export function BackupPage() {
  const { data, store } = useApp();
  return (
    <>
      <Head title="Backup" back="#/einstellungen">
        <div className="kopf-wert">
          <p className="kopf-label">Letztes Backup</p>
          <p className="kopf-zahl klein">{backupDate(data.settings.lastBackupAt)}</p>
        </div>
      </Head>
      <main className="inhalt">
        <Section title="Backup erstellen"><CreateBackup /></Section>
        <Section title="Erinnerung">
          <Field label="Auf der Übersicht erinnern">
            {(id) => (
              <select id={id} value={data.settings.backupEvery} onChange={(e) => void store.updateSettings({ backupEvery: Number(e.target.value) })}>
                <option value={1}>täglich</option>
                <option value={7}>nach 7 Tagen</option>
                <option value={14}>nach 14 Tagen</option>
                <option value={30}>nach 30 Tagen</option>
                <option value={0}>nie</option>
              </select>
            )}
          </Field>
        </Section>
        <Section title="Backup wiederherstellen"><Restore onDone={() => undefined} /></Section>
        <Snapshots />
      </main>
    </>
  );
}

function CreateBackup() {
  const { data, store, notify } = useApp();
  const saved = data.settings.backupPassword;
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<{ password?: string; repeat?: string; other?: string }>({});
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<{ text: string; share: File | null; at: number } | null>(null);
  const [show, setShow] = useState(false);

  const prepare = async () => {
    const pw = saved ?? password;
    if (saved === null) {
      if (pw.length < 10) return setError({ password: 'Das Backup-Passwort braucht mindestens 10 Zeichen.' });
      if (pw !== repeat) return setError({ repeat: 'Die beiden Eingaben sind verschieden.' });
    }
    setBusy(true);
    setError({});
    try {
      const at = Date.now();
      const text = await createBackup(store.all(), pw, at);
      await readBackup(text, pw); // Nur ein nachweislich lesbares Backup anbieten.
      if (saved === null && remember) await store.updateSettings({ backupPassword: pw });
      setReady({ text, share: shareable(text), at });
    } catch {
      setError({ other: 'Das Backup konnte nicht erstellt werden. Bitte versuche es erneut.' });
    }
    setBusy(false);
  };

  const done = async (message: string) => {
    if (ready) await store.updateSettings({ lastBackupAt: ready.at });
    notify(message);
  };
  const share = async (file: File) => {
    try {
      await navigator.share({ files: [file] });
      await done('Backup weitergegeben');
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError({ other: 'Teilen hat nicht geklappt. Nutze stattdessen den Download.' });
    }
  };

  if (ready) {
    return (
      <div className="stapel">
        <p className="block-text">Das Backup ist fertig und verschlüsselt. Speichere es außerhalb des Handys, zum Beispiel in iCloud Drive oder Google Drive.</p>
        {ready.share && (
          <button type="button" className="knopf breit" onClick={() => void share(ready.share!)}><Share2 size={19} aria-hidden="true" /> Teilen oder sichern</button>
        )}
        <button type="button" className={ready.share ? 'knopf leise breit' : 'knopf breit'} onClick={() => {
          download(new File([ready.text], fileName('backup', 'json'), { type: 'application/json' }));
          void done('Backup heruntergeladen');
        }}><Download size={19} aria-hidden="true" /> Herunterladen</button>
        {error.other && <p className="fehler" role="alert">{error.other}</p>}
        <button type="button" className="text-knopf" onClick={() => setReady(null)}>Fertig</button>
      </div>
    );
  }
  return (
    <form className="stapel" noValidate onSubmit={(e) => { e.preventDefault(); void prepare(); }}>
      {saved === null ? (
        <>
          <p className="block-text">Wähle ein eigenes Passwort für Backups. Du brauchst es auf einem neuen Handy, notiere es deshalb wie den Wiederherstellungscode.</p>
          <SecretField label="Backup-Passwort" isNew value={password} error={error.password} hint="Mindestens 10 Zeichen, am besten mehrere Wörter." onChange={(v) => { setPassword(v); setError({}); }} />
          <SecretField label="Backup-Passwort wiederholen" isNew value={repeat} error={error.repeat} onChange={(v) => { setRepeat(v); setError({}); }} />
          <label className="haken"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Auf diesem Gerät verschlüsselt merken</label>
        </>
      ) : (
        <div className="gemerkt">
          <p>Backup-Passwort ist gemerkt{show ? <>: <code>{saved}</code></> : '.'}</p>
          <button type="button" className="text-knopf" onClick={() => setShow(!show)}>{show ? 'Verbergen' : 'Anzeigen'}</button>
          <button type="button" className="text-knopf" onClick={() => void store.updateSettings({ backupPassword: null })}>Ändern</button>
        </div>
      )}
      {error.other && <p className="fehler" role="alert">{error.other}</p>}
      <button type="submit" className="knopf breit" disabled={busy}>{busy ? 'Wird vorbereitet …' : 'Backup vorbereiten'}</button>
    </form>
  );
}

/** Datei und Passwort prüfen, Vorschau zeigen, erst dann ändern. */
export function Restore({ onDone }: { onDone: () => void }) {
  const { data, store, notify } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [content, setContent] = useState<BackupContent | null>(null);
  const [replace, setReplace] = useState(false);
  const isEmpty = data.entries.length === 0 && data.rules.length === 0;

  const check = async () => {
    if (!file) return setError('Bitte wähle zuerst eine Datei.');
    if (!password) return setError('Bitte gib das Backup-Passwort ein.');
    setBusy(true);
    setError(null);
    try {
      if (file.size > 100_000_000) throw new BackupError('format');
      setContent(await readBackup(await file.text(), password));
    } catch (e) {
      setError(e instanceof BackupError ? BACKUP_MESSAGES[e.problem] : 'Die Datei ließ sich nicht lesen.');
    }
    setBusy(false);
  };

  const apply = async (job: Promise<void>, message: string) => {
    setBusy(true);
    try {
      await job;
      if (!store.getState().data?.settings.onboarded) await store.updateSettings({ onboarded: true });
      notify(message);
      setContent(null);
      setFile(null);
      setPassword('');
      onDone();
    } catch {
      setError('Das hat nicht geklappt. Deine Daten sind unverändert.');
    }
    setReplace(false);
    setBusy(false);
  };

  if (content) {
    const entries = content.records.filter((r) => r.type === 'entry').length;
    const rules = content.records.filter((r) => r.type === 'rule').length;
    const merge = store.previewMerge(content);
    return (
      <div className="stapel">
        <dl className="vorschau" data-testid="vorschau">
          <div><dt>Erstellt am</dt><dd>{time(content.createdAt)}</dd></div>
          <div><dt>Inhalt</dt><dd>{count(entries, 'Buchung', 'Buchungen')}, {count(rules, 'Regel', 'Regeln')} (Fixkosten und Gehalt)</dd></div>
        </dl>
        <button type="button" className="auswahl" disabled={busy} onClick={() => (isEmpty ? void apply(store.replaceWithBackup(content), 'Backup wiederhergestellt') : setReplace(true))}>
          <strong>Ersetzen</strong>
          <span>{isEmpty ? 'Übernimmt den Stand aus dem Backup.' : 'Löscht den jetzigen Stand und übernimmt das Backup.'}</span>
        </button>
        {!isEmpty && (
          <button type="button" className="auswahl" disabled={busy} onClick={() => void apply(store.mergeBackup(content), 'Backup zusammengeführt')}>
            <strong>Zusammenführen</strong>
            <span>
              {merge.added + merge.updated === 0 ? 'Es ist schon alles vorhanden.' : `${merge.added} neu, ${merge.updated} aktualisiert. Nichts wird doppelt angelegt. Bei Unterschieden gilt die neuere Fassung.`}
              {merge.similar.length > 0 && ` Bitte danach prüfen, weil es den Namen schon gibt: ${merge.similar.join(', ')}.`}
            </span>
          </button>
        )}
        {error && <p className="fehler" role="alert">{error}</p>}
        <button type="button" className="text-knopf" onClick={() => setContent(null)}>Abbrechen</button>
        {replace && (
          <Confirm title="Alles ersetzen?" action="Ersetzen" danger onClose={() => setReplace(false)}
            text="Der jetzige Stand wird durch das Backup ersetzt. Vorher legt die App einen Sicherungspunkt an."
            onConfirm={() => void apply(store.replaceWithBackup(content), 'Backup wiederhergestellt')} />
        )}
      </div>
    );
  }
  return (
    <form className="stapel" noValidate onSubmit={(e) => { e.preventDefault(); void check(); }}>
      <Field label="Backup-Datei" hint="Die Datei endet auf .json oder .txt.">
        {(id, by) => (
          <div className="datei">
            <input id={id} aria-describedby={by} type="file" accept=".json,.txt,application/json,text/plain" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(null); }} />
            <span className="knopf leise klein" aria-hidden="true">Datei wählen</span>
            <span className="datei-name">{file?.name ?? 'Noch keine gewählt'}</span>
          </div>
        )}
      </Field>
      <SecretField label="Passwort der Datei" value={password} onChange={(v) => { setPassword(v); setError(null); }} />
      {error && <p className="fehler" role="alert">{error}</p>}
      <button type="submit" className="knopf leise breit" disabled={busy}>{busy ? 'Wird geprüft …' : 'Datei prüfen'}</button>
    </form>
  );
}

const REASONS: Record<Snapshot['reason'], string> = {
  import: 'vor einem Import', update: 'vor einem App-Update', ruecksprung: 'vor einer Rückkehr',
};

function Snapshots() {
  const { store, data, notify } = useApp();
  const [list, setList] = useState<Snapshot[]>([]);
  const [chosen, setChosen] = useState<Snapshot | null>(null);
  useEffect(() => {
    void store.db.snapshots.orderBy('id').reverse().toArray().then(setList);
  }, [store, data]);
  return (
    <Section title="Sicherungspunkte">
      <p className="block-text">Vor jedem Import und jedem Datenbank-Update merkt sich die App den alten Stand, höchstens fünf. Das hilft bei Bedienfehlern, aber nicht, wenn das Handy verloren geht. Dafür brauchst du ein Backup.</p>
      {list.length === 0 ? <p className="block-text">Noch keine vorhanden.</p> : (
        <ul className="liste">
          {list.map((s) => (
            <li key={s.id}>
              <button type="button" className="zeile" onClick={() => setChosen(s)}>
                <span className="zeile-text"><span className="zeile-titel">{time(s.createdAt)}</span><span className="zeile-sub">{REASONS[s.reason]}</span></span>
                <span className="text-knopf">Zurückkehren</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {chosen && (
        <Confirm title="Zu diesem Stand zurück?" action="Zurückkehren" onClose={() => setChosen(null)}
          text={`Der Stand vom ${time(chosen.createdAt)} ersetzt den jetzigen. Auch der jetzige wird vorher gemerkt.`}
          onConfirm={() => {
            void store.restoreSnapshot(chosen.id ?? 0).then(
              () => notify('Früherer Stand wiederhergestellt'),
              () => notify('Das hat nicht geklappt. Deine Daten sind unverändert.'),
            );
            setChosen(null);
          }} />
      )}
    </Section>
  );
}
