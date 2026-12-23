import { type ReactNode, useEffect, useState } from 'react';
import { APP_NAME } from '../config.ts';
import type { Store } from '../data/store.ts';
import { createVault, type NewVault } from '../data/vault.ts';
import { firstDay, formatMonth, monthOf } from '../domain/dates.ts';
import { parseAmount } from '../domain/money.ts';
import { anchorOptions, INTERVAL_LABEL, INTERVALS } from '../domain/rules.ts';
import type { Category, Interval, MonthStr, Rec, Rule } from '../domain/types.ts';
import { useApp } from '../state/app.ts';
import { isAndroid, isIos, isStandalone, requestPersistence } from '../state/device.ts';
import { CategoryIcon } from '../ui/icons.tsx';
import { Field, MonthPicker } from '../ui/parts.tsx';
import { newSalary } from '../ui/SalaryEditor.tsx';
import { NewSecret, RecoveryCode, rememberSecretKind } from '../ui/Secret.tsx';
import { InstallGuide } from './Install.tsx';
import { Restore } from './Backup.tsx';

function Frame({ step, title, intro, children }: { step?: number; title: string; intro?: ReactNode; children: ReactNode }) {
  useEffect(() => void window.scrollTo(0, 0), [title]);
  return (
    <div className="einstieg">
      <header className="einstieg-kopf">
        {step ? <p className="kopf-label">Schritt {step} von 4</p> : <img src="./icon.svg" alt="" width={64} height={64} />}
        <h1>{title}</h1>
        {intro && <p>{intro}</p>}
      </header>
      <main className="einstieg-inhalt">{children}</main>
    </div>
  );
}

/** Vor dem Tresor: Installation, PIN, Code. Gespeichert wird erst nach dem Code. */
export function SetupVault({ store }: { store: Store }) {
  const [step, setStep] = useState<'installation' | 'pin' | 'code'>((isIos || isAndroid) && !isStandalone ? 'installation' : 'pin');
  const [vault, setVault] = useState<NewVault | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (step === 'installation') {
    return (
      <Frame title={`${APP_NAME} installieren`} intro="Leg die App zuerst auf deinen Homebildschirm. Danach richtest du sie dort ein.">
        <InstallGuide />
        <button type="button" className="text-knopf" onClick={() => setStep('pin')}>Ohne Installation im Browser fortfahren</button>
      </Frame>
    );
  }
  if (step === 'pin' || !vault) {
    return (
      <Frame step={1} title="Schütze deine Daten" intro="Mit PIN oder Passwort wird alles verschlüsselt, was du einträgst.">
        <NewSecret busy={busy} action="Weiter" onSubmit={(secret) => {
          setBusy(true);
          void createVault(secret).then((v) => {
            rememberSecretKind(secret);
            setVault(v);
            setStep('code');
          });
        }} />
      </Frame>
    );
  }
  return (
    <Frame step={2} title="Dein Wiederherstellungscode" intro="Damit kommst du an deine Daten, falls du die PIN vergisst.">
      {error && <p className="fehler" role="alert">{error}</p>}
      <RecoveryCode code={vault.recoveryCode} onDone={() => {
        void requestPersistence();
        store.setup(vault).catch(() => setError('Die Daten konnten nicht angelegt werden. Ist der Speicher voll oder der private Modus aktiv?'));
      }} />
    </Frame>
  );
}

interface Row {
  key: string;
  category: Category;
  name: string;
  amount: string;
  interval: Interval;
  dueDay: number;
  anchor: MonthStr;
}

/** Nach dem Tresor: Gehalt und Fixkosten. Alles lässt sich überspringen. */
export function SetupData() {
  const { data, store, today, month, setMonth } = useApp();
  const thisMonth = monthOf(today);
  const [step, setStep] = useState<'gehalt' | 'fix' | 'backup'>(data.rules.some((r) => r.kind === 'gehalt') ? 'fix' : 'gehalt');
  const [amount, setAmount] = useState('');
  const [payday, setPayday] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Row[]>(() =>
    data.categories.filter((c) => c.preset === 'fix' && !c.archived)
      .map((c) => ({ key: c.id, category: c, name: c.name, amount: '', interval: c.presetInterval, dueDay: 1, anchor: month })),
  );
  const patch = (key: string, p: Partial<Row>) => {
    setRows(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));
    setError(null);
  };

  const saveSalary = async () => {
    const cents = parseAmount(amount);
    if (!cents) return setError('Bitte gib einen Betrag ein, zum Beispiel 2.500,00.');
    await store.commit({ put: [newSalary(month, cents, payday)] });
    setError(null);
    setStep('fix');
  };

  const finish = async () => {
    const filled = rows.filter((r) => r.amount.trim() !== '');
    const wrong = filled.find((r) => !parseAmount(r.amount));
    if (wrong) return setError(`Den Betrag bei „${wrong.name}“ verstehe ich nicht.`);
    if (busy) return;
    setBusy(true);
    const now = Date.now();
    const rules: Rule[] = filled.map((r, i) => ({
      type: 'rule', kind: 'fix', id: crypto.randomUUID(), name: r.name, start: firstDay(month), end: null, overrides: {},
      createdAt: now + i, updatedAt: now,
      versions: [{ from: month, amount: parseAmount(r.amount) ?? 0, interval: r.interval, dueDay: r.dueDay, anchor: validAnchor(month, r), categoryId: r.category.id }],
    }));
    const put: Rec[] = [...rules, { ...data.settings, onboarded: true }];
    try {
      await store.commit({ put });
      setMonth(thisMonth);
    } catch {
      setBusy(false);
      setError('Speichern hat nicht geklappt. Bitte versuche es erneut.');
    }
  };

  if (step === 'backup') {
    return (
      <Frame title="Backup wiederherstellen" intro="Wähle deine Backup-Datei und gib das Backup-Passwort ein.">
        <Restore onDone={() => undefined} />
        <button type="button" className="text-knopf" onClick={() => setStep('gehalt')}>Doch neu anfangen</button>
      </Frame>
    );
  }

  if (step === 'gehalt') {
    return (
      <Frame step={3} title="Dein Gehalt" intro="Einmal eintragen, es zählt dann jeden Monat.">
        <form className="stapel" noValidate onSubmit={(e) => { e.preventDefault(); void saveSalary(); }}>
          <button type="button" className="auswahl" onClick={() => setStep('backup')}>
            <strong>Ich habe schon ein Backup</strong>
            <span>Alle Daten aus der Datei wiederherstellen.</span>
          </button>
          <Field label="Betrag (netto) in Euro" error={error}>
            {(id, by) => <input id={id} aria-describedby={by} inputMode="decimal" placeholder="0,00" value={amount} onChange={(e) => { setAmount(e.target.value); setError(null); }} />}
          </Field>
          <Field label="Zahltag">
            {(id) => (
              <select id={id} value={payday} onChange={(e) => setPayday(Number(e.target.value))}>
                {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}. des Monats</option>)}
              </select>
            )}
          </Field>
          <div className="feld">
            <span className="feld-label">Gilt ab</span>
            <div className="monatsfeld"><MonthPicker /></div>
          </div>
          <button type="submit" className="knopf breit">Weiter</button>
          <button type="button" className="text-knopf" onClick={() => { setError(null); setStep('fix'); }}>Überspringen</button>
        </form>
      </Frame>
    );
  }

  return (
    <Frame step={4} title="Deine Fixkosten" intro={`Trage ein, was regelmäßig abgeht. Leere Zeilen werden übersprungen. Alles gilt ab ${formatMonth(month)}.`}>
      <form className="stapel" noValidate autoComplete="off" onSubmit={(e) => { e.preventDefault(); void finish(); }}>
        {rows.map((r) => (
          <fieldset key={r.key} className="fix-zeile">
            <legend className="nur-vorlesen">{r.name}</legend>
            <div className="fix-haupt">
              <CategoryIcon icon={r.category.icon} color={r.category.color} />
              <label htmlFor={`fix-${r.key}`}>{r.name}</label>
              <input id={`fix-${r.key}`} inputMode="decimal" placeholder="0,00" aria-label={`${r.name}, Betrag in Euro`} value={r.amount} onChange={(e) => patch(r.key, { amount: e.target.value })} />
              <span aria-hidden="true">€</span>
            </div>
            {r.amount.trim() !== '' && (
              <div className="feld-paar">
                <Field label="Rhythmus">
                  {(id) => (
                    <select id={id} value={r.interval} onChange={(e) => patch(r.key, { interval: Number(e.target.value) as Interval, anchor: month })}>
                      {INTERVALS.map((i) => <option key={i} value={i}>{INTERVAL_LABEL[i]}</option>)}
                    </select>
                  )}
                </Field>
                <Field label="Fälligkeitstag">
                  {(id) => (
                    <select id={id} value={r.dueDay} onChange={(e) => patch(r.key, { dueDay: Number(e.target.value) })}>
                      {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}.</option>)}
                    </select>
                  )}
                </Field>
                {r.interval > 1 && <AnchorField from={month} row={r} onChange={(anchor) => patch(r.key, { anchor })} />}
              </div>
            )}
          </fieldset>
        ))}
        {error && <p className="fehler" role="alert">{error}</p>}
        <button type="submit" className="knopf breit" disabled={busy}>Fertig</button>
        <p className="feld-hinweis mittig">Weitere Fixkosten kannst du später jederzeit ergänzen.</p>
      </form>
    </Frame>
  );
}

/** Der Startmonat kann sich nach der Auswahl noch geändert haben. */
function validAnchor(from: MonthStr, row: Row): MonthStr {
  return anchorOptions(from, row.interval).includes(row.anchor) ? row.anchor : from;
}

function AnchorField({ from, row, onChange }: { from: MonthStr; row: Row; onChange: (m: MonthStr) => void }) {
  return (
    <Field label="Erstmals fällig im">
      {(id) => (
        <select id={id} value={validAnchor(from, row)} onChange={(e) => onChange(e.target.value)}>
          {anchorOptions(from, row.interval).map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
        </select>
      )}
    </Field>
  );
}
