import { useState } from 'react';
import { SALARY_ID } from '../domain/defaults.ts';
import { firstDay, formatDay, formatMonth, monthOf, periodStart } from '../domain/dates.ts';
import { formatPlain, parseAmount } from '../domain/money.ts';
import { changeOnly, clearOverride, dueMonth, occurrence, setSalaryInPeriod, versionFor } from '../domain/rules.ts';
import type { MonthStr, Rule } from '../domain/types.ts';
import { useApp } from '../state/app.ts';
import { Field } from './parts.tsx';
import { Sheet } from './Sheet.tsx';

export function newSalary(month: MonthStr, amount: number, dueDay: number, start = firstDay(month)): Rule {
  const from = monthOf(start);
  return {
    type: 'rule', kind: 'gehalt', id: SALARY_ID, name: 'Gehalt', start, end: null, overrides: {},
    createdAt: Date.now(), updatedAt: Date.now(),
    versions: [{ from, amount, interval: 1, dueDay, anchor: from, categoryId: null }],
  };
}

export function SalaryEditor({ month, onClose }: { month: MonthStr; onClose: () => void }) {
  const { data, save, monthStart, thisMonth } = useApp();
  const rule = data.rules.find((r) => r.kind === 'gehalt');
  // `month` ist der angezeigte Monat, `cal` der Kalendermonat der Zahlung.
  const cal = rule ? dueMonth(rule, month, monthStart) : month;
  const occ = rule ? occurrence(rule, cal) : null;
  const [amount, setAmount] = useState(occ ? formatPlain(occ.amount) : '');
  const [scope, setScope] = useState<'ab' | 'nur'>(occ?.overridden ? 'nur' : 'ab');
  const [dueDay, setDueDay] = useState(rule ? versionFor(rule, cal).dueDay : monthStart);
  const [error, setError] = useState<string | null>(null);

  const store = async (next: Rule, message: string) => {
    if (await save({ put: [next] }, message)) onClose();
    else setError('Speichern hat nicht geklappt. Bitte versuche es erneut.');
  };
  const submit = () => {
    const cents = parseAmount(amount);
    if (cents === null) return setError('Bitte gib einen Betrag ein, zum Beispiel 2.500,00.');
    if (!rule) return void store(newSalary(month, cents, dueDay, periodStart(month, monthStart)), 'Gehalt gespeichert');
    if (scope === 'nur') return void store(changeOnly(rule, cal, cents), `Gehalt im ${formatMonth(month)} geändert`);
    void store(setSalaryInPeriod(rule, month, monthStart, cents, dueDay), `Gehalt ab ${formatMonth(month)} geändert`);
  };

  // Rückt der Zahltag ans Ende, liegt die nächste Zahlung womöglich erst im folgenden Zeitraum.
  const changed = rule && dueDay !== versionFor(rule, cal).dueDay ? setSalaryInPeriod(rule, month, monthStart, 1, dueDay) : null;
  const gap = changed && !occurrence(changed, dueMonth(changed, month, monthStart));

  return (
    <Sheet
      title={rule ? `Gehalt ${formatMonth(month)}` : 'Gehalt eintragen'}
      onClose={onClose}
      footer={<button type="submit" form="gehalt" className="knopf breit">Speichern</button>}
    >
      <form id="gehalt" noValidate autoComplete="off" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Betrag (netto) in Euro" error={error}>
          {(id, by) => (
            <input id={id} aria-describedby={by} data-autofocus inputMode="decimal" placeholder="0,00" value={amount}
              onChange={(e) => { setAmount(e.target.value); setError(null); }} />
          )}
        </Field>
        {rule && occ && (
          <fieldset className="stapel">
            <legend className="nur-vorlesen">Gültigkeit</legend>
            <label className="auswahl">
              <input type="radio" name="gueltig" checked={scope === 'ab'} onChange={() => setScope('ab')} />
              <span><strong>Ab diesem Monat</strong><span>
                Gilt ab {formatMonth(month)}. Frühere Monate bleiben unverändert.
                {month < thisMonth && ' Achtung: Das ändert auch die Monate von dort bis heute.'}
              </span></span>
            </label>
            <label className="auswahl">
              <input type="radio" name="gueltig" checked={scope === 'nur'} onChange={() => setScope('nur')} />
              <span><strong>Nur dieser Monat</strong><span>Zum Beispiel bei einer Sonderzahlung.</span></span>
            </label>
          </fieldset>
        )}
        {(!rule || scope === 'ab') && (
          <Field label="Zahltag" hint={rule ? undefined : `Gilt ab ${formatMonth(month)} jeden Monat, bis du es änderst.`}>
            {(id) => (
              <select id={id} value={dueDay} onChange={(e) => setDueDay(Number(e.target.value))}>
                {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}. des Monats</option>)}
              </select>
            )}
          </Field>
        )}
        {scope === 'ab' && gap && (
          <p className="feld-hinweis">Die erste Zahlung am {dueDay}. liegt erst im nächsten Monat. Im {formatMonth(month)} steht dann kein Gehalt.</p>
        )}
        {scope === 'ab' && monthStart === 1 && dueDay > 15 && (
          <p className="feld-hinweis">Lebst du von diesem Gehalt erst im Monat danach? Unter Einstellungen, „Monatsbeginn“ kann dein Monat am Zahltag beginnen.</p>
        )}
        {monthStart !== 1 && occ && <p className="feld-hinweis">Zahlung am {formatDay(occ.date)}, zählt für {formatMonth(month)}.</p>}
      </form>
      {rule && occ?.overridden && (
        <button type="button" className="knopf leise breit" onClick={() => void store(clearOverride(rule, cal), 'Abweichung entfernt')}>
          Abweichung entfernen
        </button>
      )}
    </Sheet>
  );
}
