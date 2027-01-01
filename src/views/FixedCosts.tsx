import { ChevronRight } from 'lucide-react';
import { formatDay, formatMonth, yearOf, formatDate } from '../domain/dates.ts';
import { formatEuro } from '../domain/money.ts';
import { figures, postenOfMonth } from '../domain/posten.ts';
import { averagePerMonth, dueDate, dueMonth, periodOfDue, hasEnded, INTERVAL_LABEL, nextDue, occurrenceIn, versionFor } from '../domain/rules.ts';
import type { Rule } from '../domain/types.ts';
import { useApp } from '../state/app.ts';
import { CategoryIcon } from '../ui/icons.tsx';
import { Empty, Head, HeadValue, MonthPicker, Section } from '../ui/parts.tsx';

export function FixedCosts() {
  const { data, today, monthStart, thisMonth, month, edit } = useApp();
  const cal = (r: Rule) => dueMonth(r, month, monthStart);
  const rules = data.rules.filter((r) => r.kind === 'fix' && r.potId === undefined);
  const saved = postenOfMonth(data, month, today).filter((p) => p.kind === 'sparen' && p.fix).reduce((s, p) => s + p.amount, 0);
  const isDue = (r: Rule) => dueDate(r, cal(r)) !== null && periodOfDue(r, cal(r), monthStart) === month;
  const due = rules.filter((r) => !hasEnded(r, month, monthStart) && isDue(r));
  const other = rules.filter((r) => !hasEnded(r, month, monthStart) && !isDue(r));
  const ended = rules.filter((r) => hasEnded(r, month, monthStart));
  const year = yearOf(month);

  const row = (rule: Rule) => {
    const m = cal(rule);
    const v = versionFor(rule, m);
    const occ = occurrenceIn(rule, month, monthStart);
    const category = data.categories.find((c) => c.id === v.categoryId);
    const next = nextDue(rule, today);
    const skipped = rule.overrides[m]?.skipped;
    const status = skipped ? 'ausgesetzt'
      : occ && month === thisMonth && occ.date > today ? `noch offen bis ${formatDay(occ.date)}`
        : occ?.overridden ? 'Betrag weicht ab' : '';
    return (
      <li key={rule.id}>
        <button type="button" className="zeile" onClick={() => edit({ mode: 'rule', rule, month: m })}>
          <CategoryIcon icon={category?.icon ?? 'dots'} color={category?.color ?? 'grau'} />
          <span className="zeile-text">
            <span className="zeile-titel">{rule.name}</span>
            <span className="zeile-sub">
              {[category && category.name !== rule.name ? category.name : '', INTERVAL_LABEL[v.interval]].filter(Boolean).join(' · ')}
            </span>
            <span className="zeile-sub">{next ? `Nächstes Mal am ${formatDate(next)}` : 'Keine weitere Fälligkeit'}</span>
            {status && <span className="zeile-status">{status}</span>}
          </span>
          <span className={skipped ? 'betrag blass' : 'betrag'}>{formatEuro(occ?.amount ?? v.amount)}</span>
        </button>
      </li>
    );
  };

  const add = () => edit({ mode: 'neu', kind: 'ausgabe', fix: true });
  return (
    <>
      <Head title="Fixkosten">
        <MonthPicker />
        <HeadValue label="Fixkosten im Monat" cents={figures(postenOfMonth(data, month, today)).fixed} planned={month > thisMonth}
          sub={`Im Schnitt ${formatEuro(averagePerMonth(rules, year, monthStart))} pro Monat (${year})`} />
      </Head>
      <main className="inhalt">
        {rules.length === 0 && (
          <Empty text="Hier stehen Kosten, die regelmäßig wiederkommen, zum Beispiel Miete oder Verträge." action="Fixkosten eintragen" onAction={add} />
        )}
        {due.length > 0 && (
          <Section title={`Fällig im ${formatMonth(month)}`} action={<button type="button" className="text-knopf" onClick={add}>Hinzufügen</button>}>
            <ul className="liste">{due.map(row)}</ul>
          </Section>
        )}
        {other.length > 0 && (
          <Section title="In anderen Monaten" action={due.length === 0 && <button type="button" className="text-knopf" onClick={add}>Hinzufügen</button>}>
            <ul className="liste">{other.map(row)}</ul>
          </Section>
        )}
        {ended.length > 0 && (
          <details className="block beendet">
            <summary>Beendet ({ended.length})</summary>
            <ul className="liste">{ended.map(row)}</ul>
          </details>
        )}
        {saved > 0 && (
          <a className="block zeile sparen-link" href="#/sparen">
            <CategoryIcon icon="piggy" color="gruen" />
            <span className="zeile-text">
              <span className="zeile-titel">Sparraten</span>
              <span className="zeile-sub">Zählen nicht zu den Fixkosten</span>
            </span>
            <span className="betrag">{formatEuro(saved)}</span>
            <ChevronRight size={20} aria-hidden="true" className="blass" />
          </a>
        )}
      </main>
    </>
  );
}
