import { CircleCheck, Copy, SquarePen } from 'lucide-react';
import { APP_NAME } from '../config.ts';
import { STANDARD_SCHEME } from '../domain/colors.ts';
import { SCRIPT_NAME, statusOn, widgetScript } from '../domain/widget.ts';
import { useApp } from '../state/app.ts';
import { sendToWidget, setWidgetConnected, useReportedDay, useWidgetConnected } from '../state/widget.ts';
import { Head, Section } from '../ui/parts.tsx';

/** Hinweis auf der Übersicht, solange das Widget für heute noch offen ist. */
export function WidgetHint() {
  const { data, today } = useApp();
  const connected = useWidgetConnected();
  const reported = useReportedDay();
  if (!connected || reported === today) return null;
  const done = statusOn(data, today) === 'erledigt';
  return (
    <section className="block" aria-label="Widget">
      <p className="block-text widget-hinweis">{done ? 'Das Widget weiß noch nichts von deinem Eintrag.' : 'Für heute ist noch keine Ausgabe eingetragen.'}</p>
      <button type="button" className="knopf leise breit" onClick={() => sendToWidget(today, 'erledigt')}>
        {done ? 'Widget aktualisieren' : 'Heute nichts ausgegeben'}
      </button>
    </section>
  );
}

export function WidgetPage() {
  const { data, today, notify } = useApp();
  const connected = useWidgetConnected();
  const reported = useReportedDay();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(widgetScript(data.settings.scheme ?? STANDARD_SCHEME));
      notify('Script kopiert');
    } catch {
      notify('Kopieren hat nicht geklappt');
    }
  };
  // „Heute nichts ausgegeben“ bleibt beim erneuten Senden erhalten.
  const send = () => sendToWidget(today, reported === today ? 'erledigt' : statusOn(data, today));
  return (
    <>
      <Head title="Widget" back="#/einstellungen" />
      <main className="inhalt">
        <Section title="So sieht es aus">
          <div className="widget-vorschau">
            <div className="widget-bild offen"><SquarePen size={30} aria-hidden="true" /><strong>Heutige Ausgaben eintragen</strong></div>
            <div className="widget-bild erledigt"><CircleCheck size={30} aria-hidden="true" /><strong>Heute eingetragen</strong></div>
          </div>
          <p className="block-text">Das Widget erinnert dich jeden Tag neu. Nach deiner ersten Ausgabe mit heutigem Datum wechselt es auf erledigt.</p>
        </Section>
        <Section title="Einrichten">
          <ol className="schritte">
            <li>Installiere die kostenlose App <a className="verweis" href="https://apps.apple.com/de/app/scriptable/id1405459188" target="_blank" rel="noreferrer">Scriptable</a>. Web-Apps dürfen auf dem iPhone kein eigenes Widget anlegen.</li>
            <li>
              Kopiere das Script.
              <button type="button" className="knopf breit" onClick={() => void copy()}><Copy size={19} aria-hidden="true" /> Script kopieren</button>
            </li>
            <li>Tippe in Scriptable auf das Plus und füge das Script ein. Nenne es genau „{SCRIPT_NAME}“.</li>
            <li>Halte den Homebildschirm gedrückt und füge ein kleines Scriptable-Widget hinzu. Halte dann das Widget gedrückt, öffne „Widget bearbeiten“ und wähle als Script „{SCRIPT_NAME}“.</li>
            <li>
              {connected ? 'Verbunden. Du kannst den Status jederzeit erneut senden.' : 'Komm hierher zurück und verbinde das Widget.'}
              <button type="button" className="knopf breit" onClick={() => { setWidgetConnected(true); send(); }}>{connected ? 'Status erneut senden' : 'Widget verbinden'}</button>
            </li>
          </ol>
        </Section>
        <Section title="Gut zu wissen">
          <ul className="stapel block-text">
            <li>Beim ersten Eintrag des Tages öffnet sich kurz Scriptable. Oben links kommst du zurück zu {APP_NAME}.</li>
            <li>Wann genau sich das Widget erneuert, bestimmt iOS. Das kann etwas dauern.</li>
            <li>Das Widget erfährt nur, für welchen Tag etwas eingetragen ist. Dieses Datum ist nicht verschlüsselt. Beträge gibt die App nie weiter.</li>
            <li>Nach einem Wechsel des Farbschemas kopierst du das Script neu.</li>
          </ul>
        </Section>
        {connected && <button type="button" className="knopf leise breit" onClick={() => { setWidgetConnected(false); notify('Widget getrennt'); }}>Verbindung trennen</button>}
      </main>
    </>
  );
}
