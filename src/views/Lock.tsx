import { useEffect, useState } from 'react';
import { APP_NAME } from '../config.ts';
import type { Store } from '../data/store.ts';
import { lockedUntil, resetPinWithCode, unlockWithPin } from '../data/vault.ts';
import { Field } from '../ui/parts.tsx';
import { NewSecret, PinField, rememberSecretKind } from '../ui/Secret.tsx';
import { UpdateBanner } from './UpdateBanner.tsx';

function useCountdown(until: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    if (until <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [until]);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

export function Lock({ store }: { store: Store }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [until, setUntil] = useState(0);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const wait = useCountdown(until);

  useEffect(() => {
    void lockedUntil(store.db).then(setUntil);
  }, [store]);

  const unlock = async () => {
    if (!pin || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await unlockWithPin(store.db, pin);
      if (result.ok) {
        rememberSecretKind(pin);
        await store.open(result.key);
        return;
      }
      setUntil(result.until);
      setError('Das war nicht richtig.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Entsperren hat nicht geklappt.');
    }
    setPin('');
    setBusy(false);
  };

  return (
    <div className="einstieg">
      <header className="einstieg-kopf">
        <img src="./icon.svg" alt="" width={64} height={64} />
        <h1>{forgot ? 'PIN zurücksetzen' : APP_NAME}</h1>
      </header>
      <main className="einstieg-inhalt">
        <UpdateBanner />
        {forgot ? <Reset store={store} onBack={() => setForgot(false)} /> : (
          <form className="stapel" onSubmit={(e) => { e.preventDefault(); void unlock(); }}>
            <PinField label="PIN oder Passwort" value={pin} autoFocus error={wait > 0 ? null : error} onChange={(v) => { setPin(v); setError(null); }} />
            {wait > 0 && <p className="fehler" role="alert">Zu viele Fehlversuche. Weiter in {wait >= 60 ? `${Math.floor(wait / 60)} min ${wait % 60} s` : `${wait} s`}.</p>}
            <button type="submit" className="knopf breit" disabled={busy || wait > 0}>{busy ? 'Wird entsperrt …' : 'Entsperren'}</button>
            <button type="button" className="text-knopf" onClick={() => setForgot(true)}>PIN vergessen?</button>
          </form>
        )}
      </main>
    </div>
  );
}

function Reset({ store, onBack }: { store: Store; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (secret: string) => {
    setBusy(true);
    try {
      const key = await resetPinWithCode(store.db, code, secret);
      if (key) {
        rememberSecretKind(secret);
        await store.open(key);
        return;
      }
      setError('Dieser Code stimmt nicht.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Zurücksetzen hat nicht geklappt.');
    }
    setBusy(false);
  };
  return (
    <div className="stapel">
      <Field label="Wiederherstellungscode" error={error} hint="24 Zeichen, die du beim ersten Start notiert hast.">
        {(id, by) => (
          <input id={id} aria-describedby={by} className="code-eingabe" value={code} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
            placeholder="XXXX-XXXX-…" onChange={(e) => { setCode(e.target.value); setError(null); }} />
        )}
      </Field>
      <NewSecret busy={busy} action="PIN zurücksetzen" onSubmit={(s) => void submit(s)} />
      <button type="button" className="text-knopf" onClick={onBack}>Zurück</button>
    </div>
  );
}
