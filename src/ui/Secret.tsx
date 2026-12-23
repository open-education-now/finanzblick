import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { readLocal, writeLocal } from '../state/device.ts';
import { Field, Segmented } from './parts.tsx';

/** `null`, wenn PIN oder Passwort stark genug ist, sonst eine Erklärung. */
export function secretProblem(secret: string): string | null {
  if (/^\d*$/.test(secret)) {
    if (secret.length < 6) return 'Eine PIN braucht mindestens 6 Ziffern.';
    const steps = new Set([...secret].slice(1).map((d, i) => Number(d) - Number(secret[i])));
    if (steps.size === 1 && [0, 1, -1].includes([...steps][0]!)) return 'Diese PIN ist zu leicht zu erraten.';
    return null;
  }
  return secret.length < 8 ? 'Ein Passwort braucht mindestens 8 Zeichen.' : null;
}

/** Merkt sich nur, welche Tastatur passt, nicht die PIN. */
export const rememberSecretKind = (secret: string) => writeLocal('pin-art', /^\d+$/.test(secret) ? 'zahlen' : 'text');
const savedKind = () => (readLocal('pin-art') === 'text' ? 'text' : 'zahlen');

interface SecretFieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  numeric?: boolean;
  error?: string | null;
  hint?: string;
  autoFocus?: boolean;
  isNew?: boolean;
}

export function SecretField({ label, value, onChange, numeric, error, hint, autoFocus, isNew }: SecretFieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} error={error} hint={hint}>
      {(id, by) => (
        <div className="geheim">
          <input
            id={id} type={visible ? 'text' : 'password'} inputMode={numeric ? 'numeric' : 'text'} value={value}
            autoComplete={isNew ? 'new-password' : 'current-password'} autoCapitalize="none" autoCorrect="off" spellCheck={false}
            aria-invalid={Boolean(error)} aria-describedby={by} data-autofocus={autoFocus || undefined} autoFocus={autoFocus}
            onChange={(e) => onChange(e.target.value)}
          />
          <button type="button" className="icon-knopf" aria-label={visible ? 'Verbergen' : 'Anzeigen'} aria-pressed={visible} onClick={() => setVisible(!visible)}>
            {visible ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        </div>
      )}
    </Field>
  );
}

/** Feld für die bestehende PIN, mit der zuletzt passenden Tastatur. */
export function PinField(props: Omit<SecretFieldProps, 'numeric'>) {
  const [kind, setKind] = useState(savedKind);
  return (
    <>
      <SecretField {...props} numeric={kind === 'zahlen'} />
      <button type="button" className="text-knopf links" onClick={() => setKind(kind === 'zahlen' ? 'text' : 'zahlen')}>
        {kind === 'zahlen' ? 'Buchstaben-Tastatur anzeigen' : 'Zahlen-Tastatur anzeigen'}
      </button>
    </>
  );
}

/** Neue PIN oder neues Passwort mit Wiederholung. */
export function NewSecret({ busy, action, onSubmit }: { busy: boolean; action: string; onSubmit: (secret: string) => void }) {
  const [kind, setKind] = useState<'zahlen' | 'text'>('zahlen');
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [error, setError] = useState<{ first?: string; second?: string }>({});
  const word = kind === 'zahlen' ? 'PIN' : 'Passwort';
  return (
    <form
      className="stapel"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const problem = secretProblem(first);
        if (problem) return setError({ first: problem });
        if (first !== second) return setError({ second: 'Die beiden Eingaben sind verschieden.' });
        onSubmit(first);
      }}
    >
      <Segmented label="Art des Schutzes" value={kind} onChange={(k) => { setKind(k); setFirst(''); setSecond(''); setError({}); }}
        options={[['zahlen', 'PIN'], ['text', 'Passwort']]} />
      <SecretField label={`Neue${kind === 'text' ? 's' : ''} ${word}`} value={first} isNew numeric={kind === 'zahlen'} error={error.first}
        hint={kind === 'zahlen' ? 'Mindestens 6 Ziffern. Ein Passwort schützt stärker, falls jemand das Gerät ausliest.' : 'Mindestens 8 Zeichen, am besten mehrere Wörter.'}
        onChange={(v) => { setFirst(v); setError({}); }} />
      <SecretField label={`${word} wiederholen`} value={second} isNew numeric={kind === 'zahlen'} error={error.second}
        onChange={(v) => { setSecond(v); setError({}); }} />
      <button type="submit" className="knopf breit" disabled={busy}>{busy ? 'Einen Moment …' : action}</button>
    </form>
  );
}

/** Zeigt den Code und lässt zur Kontrolle den letzten Block abtippen. */
export function RecoveryCode({ code, onDone }: { code: string; onDone: () => void }) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const last = code.split('-').at(-1) ?? '';
  return (
    <form
      className="stapel"
      onSubmit={(e) => {
        e.preventDefault();
        if (typed.trim().toUpperCase() === last) onDone();
        else setError('Das stimmt nicht mit dem letzten Block überein.');
      }}
    >
      <p className="code" data-testid="code" aria-label={`Wiederherstellungscode: ${[...code].join(' ')}`}>
        {code.split('-').map((block, i) => <span key={i}>{block}</span>)}
      </p>
      <p className="hinweis warnung">
        <span><strong>Schreib den Code jetzt auf.</strong> Er wird nur dieses eine Mal angezeigt. Bewahre ihn getrennt vom Handy auf. Ohne PIN, Code und Backup kann niemand deine Daten retten.</span>
      </p>
      <Field label="Zur Kontrolle: die letzten 4 Zeichen" error={error}>
        {(id, by) => (
          <input id={id} aria-describedby={by} value={typed} maxLength={4} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
            onChange={(e) => { setTyped(e.target.value); setError(null); }} />
        )}
      </Field>
      <button type="submit" className="knopf breit">Ich habe den Code notiert</button>
    </form>
  );
}
