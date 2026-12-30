import { Delete } from 'lucide-react';
import { type SyntheticEvent, useState } from 'react';
import { isTouch } from '../state/device.ts';

/** Ein angetippter Betrag wird markiert, und die nächste Taste ersetzt ihn. Mit einer echten Tastatur macht das der Browser. */
export function useReplace(initial: boolean) {
  const [replace, setReplace] = useState(initial);
  const mark = (e: SyntheticEvent<HTMLInputElement>) => {
    e.currentTarget.select();
    setReplace(true);
  };
  // Fokus allein markiert nichts neu: Nach Sperre oder App-Wechsel geht die angefangene Eingabe weiter.
  const onFocus = (e: SyntheticEvent<HTMLInputElement>) => {
    if (replace) e.currentTarget.select();
  };
  return { replace, typed: () => setReplace(false), field: { onFocus, onClick: isTouch ? mark : undefined } };
}

/** Eigene Zahlentastatur: immer mit Komma, große Tasten im Daumenbereich. */
export function Keypad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const press = (key: string) => {
    if (key === 'zurueck') return onChange(value.slice(0, -1));
    if (key === ',' && value.includes(',')) return;
    if (/,\d\d$/.test(value) || value.length >= 12) return;
    onChange(key === ',' && value === '' ? '0,' : value + key);
  };
  return (
    <div className="tastatur" role="group" aria-label="Zahlentastatur">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'zurueck'].map((key) => (
        <button key={key} type="button" aria-label={key === 'zurueck' ? 'Letzte Ziffer löschen' : key === ',' ? 'Komma' : key}
          onPointerDown={(e) => e.preventDefault()} onClick={() => press(key)}>
          {key === 'zurueck' ? <Delete size={22} aria-hidden="true" /> : key}
        </button>
      ))}
    </div>
  );
}
