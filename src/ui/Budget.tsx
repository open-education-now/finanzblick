import { ChevronRight, TriangleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { budgetFor, budgetState, type BudgetState, setBudget } from '../domain/budget.ts';
import { addMonths, formatMonth, monthNumber, monthOf, MONTHS } from '../domain/dates.ts';
import { formatEuro, formatPlain, parseAmount } from '../domain/money.ts';
import { postenOfMonth } from '../domain/posten.ts';
import type { Category, Cent, MonthStr } from '../domain/types.ts';
import { useApp } from '../state/app.ts';
import { isTouch } from '../state/device.ts';
import { CategoryIcon } from './icons.tsx';
import { Keypad, useReplace } from './Keypad.tsx';
import { Amount, Section } from './parts.tsx';
import { Sheet } from './Sheet.tsx';

type Phase = 'vergangen' | 'laufend' | 'geplant';
const phaseOf = (month: MonthStr, thisMonth: MonthStr): Phase =>
  month > thisMonth ? 'geplant' : month < thisMonth ? 'vergangen' : 'laufend';

function BudgetText({ state: { budget, used, rest }, phase }: { state: BudgetState; phase: Phase }) {
  if (phase === 'geplant') return <>geplant <Amount cents={used} /> von {formatEuro(budget)}</>;
  if (rest < 0) return <><Amount cents={-rest} /> über dem Budget von {formatEuro(budget)}</>;
  if (rest === 0) return <>Budget von {formatEuro(budget)} aufgebraucht</>;
  if (phase === 'vergangen') return <><Amount cents={rest} /> von {formatEuro(budget)} nicht ausgegeben</>;
  return <>noch <Amount cents={rest} /> von {formatEuro(budget)}</>;
}

/** Name oder Überschrift, Zustand in Worten und Balken. */
function BudgetInfo({ state, phase, title }: { state: BudgetState; phase: Phase; title: string }) {
  const { budget, used, rest, fixed, open, excluded } = state;
  const over = rest < 0 && phase !== 'geplant';
  const parts = over ? [budget / used, -rest / used] : [Math.min(1, used / budget)];
  return (
    <span className={over ? 'budget-text drueber' : 'budget-text'}>
      <span className="budget-kopf">
        <span className="zeile-titel">{title}</span>
        {over && <span className="budget-marke"><TriangleAlert size={13} aria-hidden="true" /> Überschritten</span>}
      </span>
      <span className="budget-rest"><BudgetText state={state} phase={phase} /></span>
      {fixed > 0 && (
        <span className="budget-fix">davon Fixkosten {formatEuro(fixed)}{open > 0 && `, ${open === fixed ? '' : `${formatEuro(open)} `}noch offen`}</span>
      )}
      {excluded > 0 && <span className="budget-fix">{formatEuro(excluded)} Fixkosten nicht eingerechnet</span>}
      <span className="budget-balken" aria-hidden="true">
        {parts.map((p, i) => <i key={i} style={{ width: `${p * 100}%` }} />)}
      </span>
    </span>
  );
}

export function BudgetBlock({ states, month, onOpen, onEdit }: {
  states: BudgetState[]; month: MonthStr; onOpen: (categoryId: string) => void; onEdit: () => void;
}) {
  const { today } = useApp();
  return (
    <Section title="Budgets" action={<button type="button" className="text-knopf" aria-label="Budgets bearbeiten" onClick={onEdit}>Bearbeiten</button>}>
      <ul className="liste" aria-label="Budgets">
        {states.map((s) => (
          <li key={s.category.id}>
            <button type="button" className="budget-zeile" onClick={() => onOpen(s.category.id)}>
              <CategoryIcon icon={s.category.icon} color={s.category.color} />
              <BudgetInfo state={s} phase={phaseOf(month, monthOf(today))} title={s.category.name} />
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Budget innerhalb der Kategorieansicht. */
export function BudgetBox({ category, state, month, onEdit }: {
  category: Category; state: BudgetState | undefined; month: MonthStr; onEdit: () => void;
}) {
  const { today } = useApp();
  const current = budgetFor(category, monthOf(today));
  // Geändert wird immer ab dem laufenden Monat. In anderen Monaten steht das dabei.
  const since = month === monthOf(today) ? '' : `ab ${formatMonth(monthOf(today))} `;
  const label = `Budget ${since}${current === null ? 'festlegen' : 'ändern'}`;
  // Bei reinen Fixkosten und Archiviertem nur anbieten, was es schon gibt.
  const offer = current !== null || (category.preset !== 'fix' && !category.archived);
  if (!state && !offer) return null;
  return (
    <div className="budget-kasten">
      {state && <BudgetInfo state={state} phase={phaseOf(month, monthOf(today))} title="Budget" />}
      {offer && <button type="button" className="knopf leise breit" onClick={onEdit}>{label}</button>}
    </div>
  );
}

/** Auswahl der Kategorie. Gezeigt wird immer das Budget des laufenden Monats, denn nur das lässt sich ändern. */
export function BudgetList({ onPick, onClose }: { onPick: (categoryId: string) => void; onClose: () => void }) {
  const { data, today } = useApp();
  const thisMonth = monthOf(today);
  const active = data.categories.filter((c) => !c.archived || budgetFor(c, thisMonth) !== null);
  const list = (items: Category[]) => (
    <ul className="liste">
      {items.map((c) => {
        const budget = budgetFor(c, thisMonth);
        return (
          <li key={c.id}>
            <button type="button" className="zeile" onClick={() => onPick(c.id)}>
              <CategoryIcon icon={c.icon} color={c.color} />
              <span className="zeile-text"><span className="zeile-titel">{c.name}</span></span>
              {budget === null ? <span className="gedaempft">kein Budget</span> : <Amount cents={budget} />}
              <ChevronRight size={20} aria-hidden="true" className="blass" />
            </button>
          </li>
        );
      })}
    </ul>
  );
  const fix = active.filter((c) => c.preset === 'fix');
  return (
    <Sheet full title="Monatsbudgets" onClose={onClose}>
      <p className="text">Wähle eine Kategorie und lege fest, wie viel du dort im Monat ausgeben willst.</p>
      {list(active.filter((c) => c.preset !== 'fix'))}
      {fix.length > 0 && (
        <>
          <h3 className="zwischentitel">Fixkosten</h3>
          <p className="block-text">Hier steht der Betrag meist schon fest. Ein Budget ist selten nötig.</p>
          {list(fix)}
        </>
      )}
    </Sheet>
  );
}

export function BudgetEditor({ category, onClose, onSaved }: { category: Category; onClose: () => void; onSaved: () => void }) {
  const { data, save, today } = useApp();
  const thisMonth = monthOf(today);
  const before = addMonths(thisMonth, -1);
  const current = budgetFor(category, thisMonth);
  const [amount, setAmount] = useState(current === null ? '' : formatPlain(current));
  const { replace, typed, field } = useReplace(current !== null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const change = (value: string) => {
    setAmount(value);
    typed();
    setError(null);
  };
  const store = async (value: Cent | null, message: string) => {
    if (busy) return;
    setBusy(true);
    if (await save({ put: [setBudget(category, thisMonth, value)] }, message)) {
      onSaved();
      return onClose();
    }
    setBusy(false);
    setError('Speichern hat nicht geklappt. Bitte versuche es erneut.');
  };
  const submit = () => {
    const cents = parseAmount(amount);
    if (cents) return void store(cents, `Budget ab ${formatMonth(thisMonth)}: ${formatEuro(cents)}`);
    setError(cents === 0 ? 'Der Betrag muss größer als 0 sein.'
      : amount.trim() ? 'Diesen Betrag verstehe ich nicht. Beispiel: 300 oder 12,50' : 'Bitte gib einen Betrag ein.');
    input.current?.focus();
  };
  const spent = (m: MonthStr) => {
    const { used, excluded } = budgetState(category, 0, postenOfMonth(data, m, today));
    return (
      <div>
        <dt>Ausgaben im {MONTHS[monthNumber(m) - 1]}</dt>
        <dd><Amount cents={used} />{excluded > 0 && <small>ohne {formatEuro(excluded)} Fixkosten</small>}</dd>
      </div>
    );
  };

  return (
    <Sheet full title={`Budget: ${category.name}`} onClose={onClose}
      footer={
        <>
          {isTouch && <Keypad value={replace ? '' : amount} onChange={change} />}
          <button type="submit" form="budget" className="knopf breit" disabled={busy}>Speichern</button>
        </>
      }>
      <form id="budget" noValidate autoComplete="off" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="betrag-feld">
          <label htmlFor="budget-betrag" className="nur-vorlesen">Budget pro Monat in Euro</label>
          <input
            ref={input} id="budget-betrag" data-autofocus inputMode={isTouch ? 'none' : 'decimal'} placeholder="0,00"
            value={amount} onChange={(e) => change(e.target.value)} {...field}
            aria-invalid={Boolean(error)} aria-describedby={error ? 'budget-fehler budget-gilt' : 'budget-gilt'}
          />
          <span aria-hidden="true">€</span>
        </div>
        {error && <p id="budget-fehler" className="fehler mittig" role="alert">{error}</p>}
        <p id="budget-gilt" className="feld-hinweis mittig">Gilt ab {formatMonth(thisMonth)} jeden Monat. Frühere Monate bleiben unverändert.</p>
        {category.budgets?.some((b) => b.from > thisMonth) && (
          <p className="feld-hinweis mittig">Es gibt schon Budgets für spätere Monate, sie werden ersetzt. Stimmt das Datum deines Geräts?</p>
        )}
        <dl className="budget-vergleich">{spent(thisMonth)}{spent(before)}</dl>
      </form>
      {current !== null && (
        <button type="button" className="knopf leise gefahr-text breit" disabled={busy} onClick={() => void store(null, 'Budget entfernt')}>Budget entfernen</button>
      )}
    </Sheet>
  );
}

/** Knapper Hinweis beim Eintragen: was nach dieser Ausgabe vom Budget bleibt. */
export function BudgetHint({ id, state, amount, month }: { id: string; state: BudgetState; amount: Cent; month: MonthStr }) {
  const { today } = useApp();
  const rest = state.rest - amount;
  const after = amount > 0 ? 'danach ' : '';
  const planned = month > monthOf(today);
  const name = month === monthOf(today) ? 'Budget' : `Budget ${MONTHS[monthNumber(month) - 1]}`;
  return (
    <p id={id} className="budget-hinweis">
      {!planned && rest < 0 ? (
        <><span className="budget-marke"><TriangleAlert size={13} aria-hidden="true" /> {name}</span><span>{after}<Amount cents={-rest} /> darüber</span></>
      ) : planned ? (
        <span>{name}: {after}geplant <Amount cents={state.used + amount} /> von {formatEuro(state.budget)}</span>
      ) : rest === 0 ? (
        <span>{name}: {after}aufgebraucht</span>
      ) : (
        <span>{name}: {after}noch <Amount cents={rest} /> von {formatEuro(state.budget)}</span>
      )}
    </p>
  );
}
