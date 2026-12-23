import { Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { complement, hueName, isStandard, type Mode, PRESETS, schemeColors, schemeName, STANDARD_SCHEME } from '../domain/colors.ts';
import type { Scheme } from '../domain/types.ts';
import { useApp } from '../state/app.ts';
import { previewScheme, setScheme } from '../state/device.ts';
import { Field, Head, Section, Segmented } from '../ui/parts.tsx';

/** Hauptfarbe wählen, die passende Komplementärfarbe rechnet die App aus. */
export function ColorPage() {
  const { data, store, notify } = useApp();
  const saved = data.settings.scheme ?? STANDARD_SCHEME;
  // Beim Ziehen am Regler gilt der Zwischenstand, gespeichert wird beim Loslassen.
  const [draft, setDraft] = useState<Scheme | null>(null);
  const scheme = draft ?? saved;
  const slider = useRef<HTMLInputElement>(null);
  const mode = document.documentElement.dataset.theme as Mode;

  const save = (next: Scheme) => {
    setScheme(next);
    store.updateSettings({ scheme: next }).then(() => setDraft(null), () => {
      setScheme(saved);
      setDraft(null);
      notify('Speichern hat nicht geklappt');
    });
  };
  const latest = useRef(save);
  latest.current = save;
  const pair = scheme.pair;
  useEffect(() => {
    // Das echte change-Ereignis kommt erst beim Loslassen, anders als onChange in React.
    const input = slider.current;
    const commit = () => input && latest.current({ hue: Number(input.value), pair });
    input?.addEventListener('change', commit);
    return () => input?.removeEventListener('change', commit);
  }, [pair]);
  // Wird die Seite mitten im Ziehen verlassen, gilt wieder der gespeicherte Stand.
  const savedRef = useRef(saved);
  savedRef.current = saved;
  useEffect(() => () => previewScheme(savedRef.current), []);

  const second = hueName(complement(scheme.hue));
  return (
    <>
      <Head title="Farbschema" back="#/einstellungen" />
      <main className="inhalt">
        <Section title="Hauptfarbe">
          <div className="farbwahl" role="group" aria-label="Hauptfarbe">
            {PRESETS.map(([name, hue]) => {
              const colors = schemeColors({ hue, pair }, mode);
              return (
                <button key={name} type="button" aria-pressed={hue === scheme.hue} onClick={() => save({ hue, pair })}>
                  <span className="farbpaar" style={{ background: colors.akzent }}>
                    {pair === 'komplementaer' && <i style={{ background: colors.kontrast }} />}
                  </span>
                  {name}
                </button>
              );
            })}
          </div>
          <Field label="Eigener Farbton" hint={`Gewählt: ${schemeName(scheme.hue)}`}>
            {(id, by) => (
              <input ref={slider} id={id} aria-describedby={by} className="farbton" type="range" min={0} max={359} value={scheme.hue}
                aria-valuetext={hueName(scheme.hue)}
                onChange={(e) => {
                  const next = { hue: Number(e.target.value), pair };
                  setDraft(next);
                  previewScheme(next);
                }} />
            )}
          </Field>
        </Section>
        <Section title="Akzentfarbe">
          <Segmented<Scheme['pair']> label="Akzentfarbe" value={pair} options={[['ton', 'Ton in Ton'], ['komplementaer', 'Komplementär']]}
            onChange={(next) => save({ hue: scheme.hue, pair: next })} />
          <div className="farbprobe" aria-hidden="true">
            <span className="farbprobe-knopf"><Plus size={24} /></span>
            <span className="farbprobe-balken"><span data-farbe="akzent" /><span data-farbe="variabel" /></span>
          </div>
          <p className="block-text">
            {pair === 'komplementaer'
              ? `${second} liegt im Farbkreis genau gegenüber. Die App setzt diese Farbe sparsam ein, zum Beispiel für den Plus-Knopf, damit Wichtiges auffällt.`
              : 'Knöpfe und Markierungen bleiben im Ton der Hauptfarbe. Das wirkt besonders ruhig.'}
          </p>
        </Section>
        <p className="fussnote">Kategorien behalten ihre eigenen Farben. Text bleibt in jedem Farbschema gleich gut lesbar.</p>
        {!isStandard(scheme) && (
          <button type="button" className="knopf leise breit" onClick={() => save(STANDARD_SCHEME)}>Standard wiederherstellen</button>
        )}
      </main>
    </>
  );
}
