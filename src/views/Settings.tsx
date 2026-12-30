import { ArrowDown, ArrowUp, ChevronRight, Plus } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { APP_NAME } from '../config.ts';
import { createCsv } from '../data/csv.ts';
import { changePin, renewRecoveryCode } from '../data/vault.ts';
import { setBudget } from '../domain/budget.ts';
import { schemeName, STANDARD_SCHEME } from '../domain/colors.ts';
import { COLORS } from '../domain/defaults.ts';
import { INTERVAL_LABEL, INTERVALS } from '../domain/rules.ts';
import type { Category, Interval, Preset, Theme } from '../domain/types.ts';
import { useApp } from '../state/app.ts';
import { clearLocal, requestPersistence, setTheme, type StorageStatus } from '../state/device.ts';
import { CATEGORY_ICONS, CategoryIcon } from '../ui/icons.tsx';
import { Field, Head, Section, Segmented } from '../ui/parts.tsx';
import { NewSecret, PinField, RecoveryCode, rememberSecretKind } from '../ui/Secret.tsx';
import { Confirm, Sheet } from '../ui/Sheet.tsx';
import { ColorPage } from './Colors.tsx';
import { BackupPage, download, fileName } from './Backup.tsx';
import { MonthStartPage } from './MonthStart.tsx';
import { InstallGuide } from './Install.tsx';
import { backupDate } from './Overview.tsx';

function LinkRow({ href, title, sub }: { href: string; title: string; sub?: ReactNode }) {
  return (
    <li>
      <a className="zeile" href={href}>
        <span className="zeile-text"><span className="zeile-titel">{title}</span>{sub && <span className="zeile-sub">{sub}</span>}</span>
        <ChevronRight size={20} aria-hidden="true" className="blass" />
      </a>
    </li>
  );
}

const STORAGE_TEXT: Record<StorageStatus, string> = {
  dauerhaft: 'Dauerhaft. Der Browser löscht die Daten nicht von selbst.',
  begrenzt: 'Nicht zugesichert. Bei Platzmangel könnte der Browser Daten löschen. Installiere die App und mach regelmäßig Backups.',
  unbekannt: 'Dieser Browser gibt darüber keine Auskunft. Mach regelmäßig Backups.',
};

export function Settings({ page }: { page?: string }) {
  switch (page) {
    case 'backup': return <BackupPage />;
    case 'farben': return <ColorPage />;
    case 'kategorien': return <Categories />;
    case 'monatsbeginn': return <MonthStartPage />;
    case 'sicherheit': return <Security />;
    case 'installation':
      return <><Head title="Installation" back="#/einstellungen" /><main className="inhalt"><section className="block"><InstallGuide /></section></main></>;
    default: return <Main />;
  }
}

function Main() {
  const { data, store, today, monthStart, notify, lock } = useApp();
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const [ask, setAsk] = useState<'csv' | 'loeschen' | null>(null);
  useEffect(() => {
    void requestPersistence().then(setStatus);
  }, []);
  const scheme = data.settings.scheme ?? STANDARD_SCHEME;
  return (
    <>
      <Head title="Einstellungen" back="#/uebersicht" />
      <main className="inhalt">
        <Section title="Darstellung">
          <Segmented<Theme> label="Design" value={data.settings.theme} options={[['system', 'System'], ['hell', 'Hell'], ['dunkel', 'Dunkel']]}
            onChange={(theme) => { setTheme(theme); void store.updateSettings({ theme }); }} />
          <ul className="liste">
            <LinkRow href="#/einstellungen/farben" title="Farbschema" sub={`${schemeName(scheme.hue)}, ${scheme.pair === 'ton' ? 'Ton in Ton' : 'mit Komplementärfarbe'}`} />
          </ul>
        </Section>
        <section className="block">
          <ul className="liste">
            <LinkRow href="#/einstellungen/backup" title="Backup" sub={`Letztes Backup: ${backupDate(data.settings.lastBackupAt)}`} />
            <LinkRow href="#/einstellungen/kategorien" title="Kategorien" sub="Hinzufügen, umbenennen, sortieren" />
            <LinkRow href="#/einstellungen/monatsbeginn" title="Monatsbeginn" sub={monthStart === 1 ? 'Am 1., wie im Kalender' : `Am ${monthStart}. des Monats`} />
            <LinkRow href="#/einstellungen/sicherheit" title="PIN und Sperre" sub="PIN ändern, automatische Sperre, Code" />
            <LinkRow href="#/einstellungen/installation" title="Auf dem Homebildschirm installieren" />
            <li>
              <button type="button" className="zeile" onClick={() => void store.updateSettings({ tour: true })}>
                <span className="zeile-text"><span className="zeile-titel">Einweisung</span><span className="zeile-sub">Kurzer Rundgang durch die App</span></span>
                <ChevronRight size={20} aria-hidden="true" className="blass" />
              </button>
            </li>
          </ul>
        </section>
        <Section title="Speicher">
          <p className="block-text" data-testid="speicher">{status ? STORAGE_TEXT[status] : 'Wird geprüft …'}</p>
          <p className="hinweis warnung"><span><strong>Vorsicht beim Löschen der App.</strong> Wenn du sie vom Homebildschirm entfernst oder die Websitedaten löschst, können alle Einträge verloren gehen. Mach vorher ein Backup.</span></p>
        </Section>
        <Section title="Export für Excel">
          <p className="block-text">Alle Buchungen als CSV-Datei.</p>
          <button type="button" className="knopf leise breit" onClick={() => setAsk('csv')}>CSV-Datei erstellen</button>
        </Section>
        <div className="stapel">
          <button type="button" className="knopf leise breit" onClick={lock}>Jetzt sperren</button>
          <button type="button" className="knopf leise gefahr-text breit" onClick={() => setAsk('loeschen')}>Alle Daten löschen</button>
        </div>
        <p className="fussnote">{APP_NAME} · Stand {__BUILD_DATE__.split('-').reverse().join('.')} · Alle Daten bleiben auf diesem Gerät.</p>
      </main>
      {ask === 'csv' && (
        <Confirm title="Unverschlüsselte Datei" action="Trotzdem erstellen" onClose={() => setAsk(null)}
          text="Diese Datei ist nicht verschlüsselt. Jeder, der sie öffnet, sieht alle Beträge und Notizen. Lösche sie, wenn du sie nicht mehr brauchst."
          onConfirm={() => {
            download(new File([createCsv(data, today)], fileName('buchungen', 'csv', today), { type: 'text/csv;charset=utf-8' }));
            setAsk(null);
            notify('CSV-Datei erstellt');
          }} />
      )}
      {ask === 'loeschen' && <DeleteAll onClose={() => setAsk(null)} />}
    </>
  );
}

function DeleteAll({ onClose }: { onClose: () => void }) {
  const { store } = useApp();
  const [word, setWord] = useState('');
  const remove = async () => {
    await store.deleteEverything();
    clearLocal();
    window.location.hash = '';
    window.location.reload();
  };
  return (
    <Sheet title="Alle Daten löschen?" onClose={onClose}
      footer={
        <div className="knopf-reihe">
          <button type="button" className="knopf leise" onClick={onClose}>Abbrechen</button>
          <button type="button" className="knopf gefahr" disabled={word.trim().toLowerCase() !== 'löschen'} onClick={() => void remove()}>Endgültig löschen</button>
        </div>
      }
    >
      <p className="text">Alle Einträge, Sicherungspunkte und die PIN werden von diesem Gerät entfernt. Das lässt sich nur mit einem Backup rückgängig machen.</p>
      <Field label="Tippe zur Bestätigung „löschen“">
        {(id) => <input id={id} value={word} autoCapitalize="none" autoComplete="off" onChange={(e) => setWord(e.target.value)} />}
      </Field>
    </Sheet>
  );
}

function Security() {
  const { data, store, notify } = useApp();
  const [mode, setMode] = useState<'pin' | 'code' | null>(null);
  return (
    <>
      <Head title="PIN und Sperre" back="#/einstellungen" />
      <main className="inhalt">
        <Section title="Automatische Sperre">
          <Field label="Sperren, wenn die App im Hintergrund war">
            {(id) => (
              <select id={id} value={data.settings.lockAfter} onChange={(e) => void store.updateSettings({ lockAfter: Number(e.target.value) })}>
                <option value={0}>sofort</option>
                <option value={30}>nach 30 Sekunden</option>
                <option value={120}>nach 2 Minuten</option>
                <option value={300}>nach 5 Minuten</option>
                <option value={900}>nach 15 Minuten</option>
              </select>
            )}
          </Field>
        </Section>
        <section className="block">
          <div className="stapel">
            <button type="button" className="knopf leise breit" onClick={() => setMode('pin')}>PIN ändern</button>
            <button type="button" className="knopf leise breit" onClick={() => setMode('code')}>Neuen Wiederherstellungscode erstellen</button>
          </div>
        </section>
        <Section title="Was die PIN schützt">
          <p className="block-text">Alle Einträge sind mit einem Schlüssel verschlüsselt, den nur deine PIN oder dein Code öffnet. Eine kurze PIN hält neugierige Blicke ab. Gegen jemanden, der das Gerät technisch ausliest, schützt nur ein langes Passwort.</p>
        </Section>
      </main>
      {mode === 'pin' && <ChangePin onClose={() => setMode(null)} onDone={() => { setMode(null); notify('PIN geändert'); }} />}
      {mode === 'code' && <RenewCode onClose={() => setMode(null)} onDone={() => { setMode(null); notify('Neuer Code gilt ab jetzt'); }} />}
    </>
  );
}

const WRONG_PIN = 'Die bisherige PIN stimmt nicht oder die Wartezeit läuft noch.';

function ChangePin({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { store } = useApp();
  const [old, setOld] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title="PIN ändern" onClose={onClose}>
      <div className="stapel">
        <PinField label="Bisherige PIN oder Passwort" value={old} autoFocus error={error} onChange={(v) => { setOld(v); setError(null); }} />
        <NewSecret busy={busy} action="PIN ändern" onSubmit={(secret) => {
          setBusy(true);
          void changePin(store.db, old, secret).then((ok) => {
            setBusy(false);
            if (!ok) return setError(WRONG_PIN);
            rememberSecretKind(secret);
            onDone();
          });
        }} />
      </div>
    </Sheet>
  );
}

function RenewCode({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { store } = useApp();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [next, setNext] = useState<{ code: string; confirm: () => Promise<void> } | null>(null);
  return (
    <Sheet title="Neuer Wiederherstellungscode" onClose={onClose}>
      {next ? <RecoveryCode code={next.code} onDone={() => void next.confirm().then(onDone)} /> : (
        <form className="stapel" onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          void renewRecoveryCode(store.db, pin).then((r) => {
            setBusy(false);
            if (r) setNext(r);
            else setError(WRONG_PIN);
          });
        }}>
          <p className="block-text">Der bisherige Code gilt danach nicht mehr.</p>
          <PinField label="PIN oder Passwort" value={pin} autoFocus error={error} onChange={(v) => { setPin(v); setError(null); }} />
          <button type="submit" className="knopf breit" disabled={busy}>Weiter</button>
        </form>
      )}
    </Sheet>
  );
}

const PRESET_LABEL: Record<Preset, string> = { fix: 'Fixkosten', variabel: 'einmalig', gemischt: 'gemischt' };

function Categories() {
  const { data, store } = useApp();
  const [editing, setEditing] = useState<Category | 'neu' | null>(null);
  const active = data.categories.filter((c) => !c.archived);
  const archived = data.categories.filter((c) => c.archived);
  const move = (index: number, by: -1 | 1) => {
    const list = [...active];
    const [item] = list.splice(index, 1);
    if (!item) return;
    list.splice(index + by, 0, item);
    void store.commit({ put: [...list, ...archived].map((c, order) => ({ ...c, order })) });
  };
  return (
    <>
      <Head title="Kategorien" back="#/einstellungen" />
      <main className="inhalt">
        <section className="block">
          <ul className="liste">
            {active.map((c, i) => (
              <li key={c.id} className="kategorie-zeile">
                <button type="button" className="zeile" onClick={() => setEditing(c)}>
                  <CategoryIcon icon={c.icon} color={c.color} />
                  <span className="zeile-text"><span className="zeile-titel">{c.name}</span><span className="zeile-sub">{PRESET_LABEL[c.preset]}</span></span>
                  <span className="nur-vorlesen">bearbeiten</span>
                </button>
                <button type="button" className="icon-knopf" aria-label={`${c.name} nach oben`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={19} /></button>
                <button type="button" className="icon-knopf" aria-label={`${c.name} nach unten`} disabled={i === active.length - 1} onClick={() => move(i, 1)}><ArrowDown size={19} /></button>
              </li>
            ))}
          </ul>
        </section>
        <button type="button" className="knopf breit" onClick={() => setEditing('neu')}><Plus size={19} aria-hidden="true" /> Neue Kategorie</button>
        {archived.length > 0 && (
          <Section title="Archiviert">
            <p className="block-text">Erscheinen nicht mehr beim Eintragen, bleiben aber in alten Auswertungen.</p>
            <ul className="liste">
              {archived.map((c) => (
                <li key={c.id}>
                  <button type="button" className="zeile" onClick={() => setEditing(c)}>
                    <CategoryIcon icon={c.icon} color={c.color} />
                    <span className="zeile-text"><span className="zeile-titel">{c.name}</span></span>
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </main>
      {editing && <CategoryEditor category={editing === 'neu' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function CategoryEditor({ category, onClose }: { category: Category | null; onClose: () => void }) {
  const { data, save, thisMonth } = useApp();
  const unusedColor = COLORS.find(([key]) => !data.categories.some((c) => c.color === key && !c.archived))?.[0] ?? 'grau';
  const [name, setName] = useState(category?.name ?? '');
  const [color, setColor] = useState(category?.color ?? unusedColor);
  const [icon, setIcon] = useState(category?.icon ?? 'heart');
  const [preset, setPreset] = useState<Preset>(category?.preset ?? 'variabel');
  const [interval, setInterval] = useState<Interval>(category?.presetInterval ?? 1);
  const [error, setError] = useState<string | null>(null);
  const used = category !== null && (
    data.entries.some((e) => e.categoryId === category.id) ||
    data.rules.some((r) => r.versions.some((v) => v.categoryId === category.id))
  );
  const sameColor = data.categories.find((c) => c.id !== category?.id && !c.archived && c.color === color);

  const finish = async (change: Parameters<typeof save>[0], message: string) => {
    if (await save(change, message)) onClose();
    else setError('Speichern hat nicht geklappt. Bitte versuche es erneut.');
  };
  const submit = () => {
    const clean = name.trim();
    if (!clean) return setError('Bitte gib einen Namen ein.');
    if (data.categories.some((c) => c.id !== category?.id && c.name.toLocaleLowerCase('de') === clean.toLocaleLowerCase('de'))) {
      return setError('Diesen Namen gibt es schon.');
    }
    const now = Date.now();
    const next: Category = {
      ...category, // behält auch das Budget
      type: 'category', id: category?.id ?? crypto.randomUUID(), name: clean, color, icon, preset, presetInterval: interval,
      order: category?.order ?? data.categories.length, archived: category?.archived ?? false,
      createdAt: category?.createdAt ?? now, updatedAt: now,
    };
    void finish({ put: [next] }, category ? 'Kategorie geändert' : 'Kategorie angelegt');
  };

  return (
    <Sheet full title={category ? 'Kategorie bearbeiten' : 'Neue Kategorie'} onClose={onClose}
      footer={<button type="submit" form="kategorie" className="knopf breit">Speichern</button>}>
      <form id="kategorie" noValidate autoComplete="off" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Name" error={error}>
          {(id, by) => <input id={id} aria-describedby={by} data-autofocus maxLength={40} value={name} onChange={(e) => { setName(e.target.value); setError(null); }} />}
        </Field>
        <h3 className="zwischentitel">Farbe</h3>
        <div className="farben" role="group" aria-label="Farbe">
          {COLORS.map(([key, label]) => (
            <button key={key} type="button" aria-label={label} aria-pressed={key === color} onClick={() => setColor(key)}><span className="farbfeld" data-farbe={key} /></button>
          ))}
        </div>
        {sameColor && <p className="feld-hinweis">Diese Farbe nutzt schon „{sameColor.name}“. In Diagrammen sind beide dann schwer zu unterscheiden.</p>}
        <h3 className="zwischentitel">Symbol</h3>
        <div className="symbole" role="group" aria-label="Symbol">
          {Object.entries(CATEGORY_ICONS).map(([key, [, label]]) => (
            <button key={key} type="button" aria-label={label} aria-pressed={key === icon} onClick={() => setIcon(key)}><CategoryIcon icon={key} color={key === icon ? color : 'grau'} /></button>
          ))}
        </div>
        <h3 className="zwischentitel">Voreinstellung beim Eintragen</h3>
        <Segmented<Preset> label="Voreinstellung" value={preset} onChange={setPreset} options={[['variabel', 'Einmalig'], ['fix', 'Fixkosten'], ['gemischt', 'Gemischt']]} />
        {preset === 'fix' && (
          <Field label="Rhythmus">
            {(id) => (
              <select id={id} value={interval} onChange={(e) => setInterval(Number(e.target.value) as Interval)}>
                {INTERVALS.map((i) => <option key={i} value={i}>{INTERVAL_LABEL[i]}</option>)}
              </select>
            )}
          </Field>
        )}
      </form>
      {category && (category.archived ? (
        <button type="button" className="knopf leise breit" onClick={() => void finish({ put: [{ ...category, archived: false }] }, 'Kategorie wieder aktiv')}>Wieder verwenden</button>
      ) : used ? (
        <>
          <button type="button" className="knopf leise breit" onClick={() => void finish({ put: [{ ...setBudget(category, thisMonth, null), archived: true }] }, 'Kategorie archiviert')}>Archivieren</button>
          <p className="feld-hinweis">Es gibt schon Buchungen dazu. Archivierte Kategorien bleiben in alten Auswertungen erhalten.</p>
        </>
      ) : (
        <button type="button" className="knopf leise gefahr-text breit" onClick={() => void finish({ del: [category.id] }, 'Kategorie gelöscht')}>Löschen</button>
      ))}
    </Sheet>
  );
}
