import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../state/app.ts';
import { useRoute } from '../state/router.ts';

interface Step {
  /** Seite, auf der die Stelle zu sehen ist. */
  page: 'uebersicht' | 'fixkosten' | 'berichte' | 'einstellungen';
  /** Trifft das mehrere Stellen, wird der Bereich um alle hervorgehoben. */
  target: string;
  title: string;
  text: string;
}

export const STEPS: Step[] = [
  {
    page: 'uebersicht', target: '.kopf .zeitwahl, .kopf .kopf-wert', title: 'Was noch übrig ist',
    text: 'Deine Einnahmen minus Fixkosten und Ausgaben. Mit den Pfeilen wechselst du den Monat.',
  },
  {
    page: 'uebersicht', target: '.plus', title: 'Etwas eintragen',
    text: 'Tippe auf das Plus, sobald du etwas ausgegeben hast. Betrag und Kategorie genügen. Im Reiter „Einnahmen“ trägst du damit Einnahmen ein.',
  },
  {
    page: 'uebersicht', target: 'main .sparen-link', title: 'Sparen',
    text: 'Lege hier Spartöpfe an, zum Beispiel für den Urlaub. Mit Ziel, fester Rate oder einzelnen Einzahlungen.',
  },
  {
    page: 'fixkosten', target: '.leiste a[href="#/fixkosten"]', title: 'Fixkosten',
    text: 'Miete, Strom oder Verträge trägst du nur einmal ein. Danach zählen sie automatisch mit, sooft sie fällig sind.',
  },
  {
    page: 'berichte', target: '.leiste a[href="#/berichte"]', title: 'Berichte',
    text: 'Hier siehst du, wofür dein Geld weggeht: für einen Tag, einen Monat, ein Jahr oder einen eigenen Zeitraum.',
  },
  {
    page: 'uebersicht', target: '.kopf a[href="#/einstellungen"]', title: 'Einstellungen',
    text: 'Das Zahnrad bringt dich zu den Einstellungen. Die wichtigsten zeige ich dir jetzt.',
  },
  {
    page: 'einstellungen', target: 'main > .block:first-child', title: 'Aussehen',
    text: 'Wähle zwischen hell und dunkel und such dir ein Farbschema aus.',
  },
  {
    page: 'einstellungen', target: 'main a[href="#/einstellungen/backup"]', title: 'Backup',
    text: 'Deine Daten liegen nur auf diesem Gerät. Geht es verloren, hilft nur ein Backup. Speichere es am besten regelmäßig an einem anderen Ort.',
  },
  {
    page: 'einstellungen', target: 'main a[href="#/einstellungen/kategorien"]', title: 'Kategorien',
    text: 'Hier fügst du Kategorien hinzu, benennst sie um oder änderst Farbe und Symbol.',
  },
  {
    page: 'einstellungen', target: 'main a[href="#/einstellungen/sicherheit"]', title: 'PIN und Sperre',
    text: 'Hier änderst du deine PIN und legst fest, wann sich die App von selbst sperrt. Den Rundgang findest du auch in den Einstellungen, unter „Einweisung“.',
  },
];

interface Box { left: number; top: number; width: number; height: number }

const GAP = 14;
const EDGE = 16;
const PAD = 6;

/** Fläche um alle Treffer, mit etwas Rand und nie über den Bildschirm hinaus. */
function boxAround(selector: string): Box | null {
  const rects = [...document.querySelectorAll(selector)].map((el) => el.getBoundingClientRect());
  if (rects.length === 0) return null;
  const left = Math.max(4, Math.min(...rects.map((r) => r.left)) - PAD);
  const top = Math.max(4, Math.min(...rects.map((r) => r.top)) - PAD);
  const right = Math.min(document.documentElement.clientWidth - 4, Math.max(...rects.map((r) => r.right)) + PAD);
  const bottom = Math.min(window.innerHeight - 4, Math.max(...rects.map((r) => r.bottom)) + PAD);
  return { left, top, width: right - left, height: bottom - top };
}

/** Die Karte steht neben der Stelle, auf der Seite mit mehr Platz. */
function cardStyle(box: Box | null): React.CSSProperties {
  const screen = document.documentElement.clientWidth;
  const width = Math.min(400, screen - 2 * EDGE);
  if (!box) return { width, left: (screen - width) / 2, top: '30%' };
  const left = Math.min(Math.max(EDGE, box.left + box.width / 2 - width / 2), screen - width - EDGE);
  const above = box.top;
  const below = window.innerHeight - box.top - box.height;
  const maxHeight = Math.max(above, below) - GAP - EDGE;
  return below >= above
    ? { width, left, maxHeight, top: box.top + box.height + GAP }
    : { width, left, maxHeight, bottom: window.innerHeight - box.top + GAP };
}

/**
 * Rundgang durch die echte App. Der Dialog liegt über allem, deshalb lässt sich
 * währenddessen nichts versehentlich ändern.
 */
export function Tour() {
  const { store } = useApp();
  const [page = ''] = useRoute();
  const [startedInSettings] = useState(() => window.location.hash.startsWith('#/einstellungen'));
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [closed, setClosed] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const ending = useRef(false);
  const titleId = useId();
  const step = STEPS[index]!;
  const last = index === STEPS.length - 1;

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog?.open) dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    if (ending.current) return;
    if (page !== step.page) {
      // Ersetzen statt anhängen: „Zurück“ soll später nicht durch den Rundgang führen.
      window.location.replace(`#/${step.page}`);
      return;
    }
    const measure = () => setBox(boxAround(step.target));
    // Erst nach dem Zeichnen, weil die App beim Seitenwechsel selbst nach oben rollt.
    const place = () => {
      const el = document.querySelector(step.target);
      const top = el?.closest('main') ? el.getBoundingClientRect().top + window.scrollY - 90 : 0;
      window.scrollTo(0, top);
      measure();
    };
    const frame = requestAnimationFrame(place);
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    // Beim Drehen des Handys rutscht die Stelle sonst aus dem Bild.
    window.addEventListener('resize', place);
    window.addEventListener('scroll', measure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', measure);
    };
  }, [step, page]);

  const end = useCallback(() => {
    if (ending.current) return;
    ending.current = true;
    window.location.replace(startedInSettings ? '#/einstellungen' : '#/uebersicht');
    // Erst speichern, dann schließen. Scheitert das, kommt der Rundgang nur noch einmal.
    void store.updateSettings({ tour: false }).catch(console.error).then(() => setClosed(true));
  }, [startedInSettings, store]);

  if (closed) return null;
  return (
    <dialog ref={ref} className="tour" aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); end(); }}
      onClose={() => { if (ref.current?.isConnected && !ref.current.open) end(); }}>
      <div className="tour-licht" data-testid="tour-licht" style={box ?? { left: '50%', top: '50%', width: 0, height: 0 }} />
      <div className="tour-karte" data-testid="tour-karte" style={cardStyle(box)}>
        <div className="tour-kopf">
          <p>{index + 1} von {STEPS.length}</p>
          {!last && <button type="button" className="text-knopf" onClick={end}>Überspringen</button>}
        </div>
        <div aria-live="polite">
          <h2 id={titleId}>{step.title}</h2>
          <p className="tour-text">{step.text}</p>
        </div>
        <div className={index > 0 ? 'knopf-reihe' : undefined}>
          {index > 0 && <button key="zurueck" type="button" className="knopf leise" onClick={() => setIndex(index - 1)}>Zurück</button>}
          <button key="weiter" type="button" className="knopf breit" autoFocus onClick={() => (last ? end() : setIndex(index + 1))}>{last ? 'Fertig' : 'Weiter'}</button>
        </div>
      </div>
    </dialog>
  );
}
