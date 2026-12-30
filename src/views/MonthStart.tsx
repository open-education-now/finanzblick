import { useState } from 'react';
import { formatDate, formatMonth, MAX_MONTH_START, periodEnd, periodOf, periodStart } from '../domain/dates.ts';
import { changeStart, dueMonth, followsStart, movePayday, versionFor } from '../domain/rules.ts';
import type { Rec } from '../domain/types.ts';
import { useApp } from '../state/app.ts';
import { Field, Head, Section } from '../ui/parts.tsx';

export function MonthStartPage() {
  const { data, save, today, monthStart, thisMonth } = useApp();
  const [day, setDay] = useState(monthStart);
  const [move, setMove] = useState(true);
  const [error, setError] = useState(false);
  const salary = data.rules.find((r) => r.kind === 'gehalt');
  const payday = salary ? versionFor(salary, dueMonth(salary, thisMonth, monthStart)).dueDay : null;
  const canMove = Boolean(salary && followsStart(salary, monthStart)) && day !== monthStart;
  const fitting = payday === null ? null : Math.min(payday, MAX_MONTH_START);
  const period = periodOf(today, day);

  const submit = async () => {
    const put: Rec[] = [{ ...data.settings, monthStart: day }];
    for (const rule of data.rules) {
      const next = rule === salary && canMove && move ? movePayday(rule, monthStart, day) : changeStart(rule, monthStart, day);
      if (next !== rule) put.push(next);
    }
    setError(!(await save({ put }, day === 1 ? 'Monat beginnt am 1.' : `Monat beginnt am ${day}.`)));
  };

  return (
    <>
      <Head title="Monatsbeginn" back="#/einstellungen" />
      <main className="inhalt">
        <Section title="Wann beginnt dein Monat?">
          <p className="block-text">Kommt dein Gehalt gegen Monatsende, kann dein Monat am Zahltag beginnen. „Noch übrig“ zeigt dann, was vom letzten Gehalt bis zum nächsten bleibt.</p>
          <Field label="Beginn">
            {(id) => (
              <select id={id} value={day} onChange={(e) => { setDay(Number(e.target.value)); setError(false); }}>
                {Array.from({ length: MAX_MONTH_START }, (_, i) => <option key={i} value={i + 1}>{i + 1}. des Monats</option>)}
              </select>
            )}
          </Field>
          <p className="feld-hinweis" aria-live="polite">
            Dein laufender Monat heißt dann {formatMonth(period)} und geht vom {formatDate(periodStart(period, day))} bis {formatDate(periodEnd(period, day))}.
          </p>
          {canMove && (
            <>
              <label className="haken">
                <input type="checkbox" checked={move} onChange={(e) => setMove(e.target.checked)} /> Zahltag auch auf den {day}. stellen
              </label>
              <p className="feld-hinweis">Dein Gehalt ist bisher zum {monthStart}. eingetragen. Der Betrag jedes Monats bleibt gleich.</p>
            </>
          )}
          {!canMove && fitting !== null && day !== 1 && day !== monthStart && day !== fitting && (
            <p className="feld-hinweis">Dein Gehalt kommt am {payday}. Am besten passt dann der {fitting}. als Beginn.</p>
          )}
          {error && <p className="fehler" role="alert">Speichern hat nicht geklappt. Bitte versuche es erneut.</p>}
          <button type="button" className="knopf breit abstand" disabled={day === monthStart} onClick={() => void submit()}>Speichern</button>
        </Section>
        <Section title="Gut zu wissen">
          <p className="block-text">Die Einteilung gilt für alle Monate, auch für vergangene. Deine Buchungen bleiben, wie sie sind, und du kannst den Beginn jederzeit wieder ändern. Budgets und Berichte richten sich danach.</p>
          <p className="block-text">Hast du einen Zahltag oder Fälligkeitstag einmal geändert, behält trotzdem jeder Monat genau seine Zahlung. Ihr Datum kann dafür um einen Monat rücken.</p>
          <p className="block-text">Kommt das Gehalt wegen eines Wochenendes früher, musst du nichts tun. Die App rechnet es immer zum eingetragenen Zahltag.</p>
          <p className="block-text">Spätestens am {MAX_MONTH_START}. kann ein Monat beginnen, weil es spätere Tage nicht in jedem Monat gibt.</p>
        </Section>
      </main>
    </>
  );
}
