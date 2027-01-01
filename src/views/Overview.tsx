import { ChevronRight, CloudUpload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { budgetFor, budgetsOf } from '../domain/budget.ts';
import { formatDate, today as localDate } from '../domain/dates.ts';
import { figures, postenOfMonth, slicesOf } from '../domain/posten.ts';
import type { AppData } from '../domain/types.ts';
import { SavingsLink } from './Savings.tsx';
import { useApp } from '../state/app.ts';
import { BudgetBlock, BudgetBox, BudgetEditor, BudgetList } from '../ui/Budget.tsx';
import { Donut } from '../ui/Donut.tsx';
import { Amount, Empty, Head, HeadValue, MonthPicker, PostenList, Section, SliceSheet } from '../ui/parts.tsx';

const DAY = 86_400_000;

export const backupDate = (at: number | null): string => (at === null ? 'noch nie' : formatDate(localDate(new Date(at))));

/** Backup zu alt und seitdem etwas eingetragen oder geändert? */
export function backupDue(data: AppData, now = Date.now()): boolean {
  const { backupEvery, lastBackupAt, createdAt } = data.settings;
  if (backupEvery === 0 || now - (lastBackupAt ?? createdAt) < backupEvery * DAY) return false;
  const items = [...data.entries, ...data.rules];
  return items.some((r) => r.updatedAt > (lastBackupAt ?? 0));
}

export function Overview() {
  const { data, today, monthStart, thisMonth, month, edit } = useApp();
  const posten = useMemo(() => postenOfMonth(data, month, today), [data, month, today]);
  const f = figures(posten);
  const slices = useMemo(() => slicesOf(posten, data.categories), [posten, data.categories]);
  const budgets = useMemo(() => budgetsOf(data, month, posten), [data, month, posten]);
  const anyBudget = budgets.length > 0 || data.categories.some((c) => budgetFor(c, thisMonth, monthStart) !== null);
  const [sheet, setSheet] = useState<{ kind: 'liste' } | { kind: 'kategorie' | 'budget'; id: string } | null>(null);
  // Das erste Budget erscheint weiter oben als der Knopf dafür. Dann dorthin rollen.
  const isFirst = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isFirst.current || sheet || budgets.length === 0) return;
    isFirst.current = false;
    window.scrollTo(0, 0);
    list.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [sheet, budgets.length]);
  const chosen = sheet && sheet.kind !== 'liste' ? data.categories.find((c) => c.id === sheet.id) : undefined;
  const planned = month > thisMonth;
  const recent = posten.filter((p) => !p.fix).slice(0, 5);
  const open = posten.filter((p) => p.fix && p.kind !== 'einnahme' && p.status !== 'gebucht').reverse();
  const openSum = open.reduce((s, p) => s + p.amount, 0);

  return (
    <>
      <Head title="Übersicht">
        <MonthPicker />
        <HeadValue label="Noch übrig" cents={f.left} planned={planned} />
        <dl className={data.pots.length > 0 ? 'kennzahlen vier' : 'kennzahlen'}>
          <div><dt>Einnahmen</dt><dd><Amount cents={f.income} /></dd></div>
          <div><dt>Fixkosten</dt><dd><Amount cents={f.fixed} /></dd></div>
          <div><dt>Variabel</dt><dd><Amount cents={f.variable} /></dd></div>
          {data.pots.length > 0 && <div><dt>{f.saved < 0 ? 'Aus Erspartem' : 'Gespart'}</dt><dd><Amount cents={Math.abs(f.saved)} /></dd></div>}
        </dl>
      </Head>
      <main className="inhalt zweispaltig">
        <div>
          {budgets.length > 0 && (
            <div ref={list}><BudgetBlock states={budgets} month={month} onOpen={(id) => setSheet({ kind: 'kategorie', id })} onEdit={() => setSheet({ kind: 'liste' })} /></div>
          )}
          <section className="block" aria-label="Ausgaben nach Kategorie">
            <Donut slices={slices} label={planned ? 'Geplante Ausgaben' : 'Ausgaben'} emptyText="Noch nichts erfasst"
              onCategory={(id) => {
                const known = data.categories.some((c) => c.id === id);
                if (known) setSheet({ kind: 'kategorie', id });
                return known;
              }} />
            {!anyBudget && (
              <button type="button" className="zeile schmal budget-link" onClick={() => setSheet({ kind: 'liste' })}>
                <span className="zeile-text">Monatsbudget festlegen</span>
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            )}
          </section>
          <SavingsLink />
        </div>
        <div>
          {backupDue(data) && (
            <a className="hinweis" href="#/einstellungen/backup">
              <CloudUpload size={22} aria-hidden="true" />
              <span><strong>Zeit für ein Backup</strong> Es gibt neue Einträge. Letztes Backup: {backupDate(data.settings.lastBackupAt)}.</span>
            </a>
          )}
          {open.length > 0 && (
            <Section title={planned ? (open.some((p) => p.kind === 'sparen') ? 'Geplante Zahlungen' : 'Geplante Fixkosten') : 'Noch fällig'} action={<Amount cents={openSum} className="blass" />}>
              <PostenList posten={open} showDate />
            </Section>
          )}
          <Section title="Letzte Buchungen" action={recent.length > 0 && <a className="text-knopf" href="#/ausgaben">Alle</a>}>
            {recent.length > 0 ? <PostenList posten={recent} showDate /> : (
              <Empty text="Hier stehen deine letzten Einkäufe und Einnahmen." action="Ausgabe eintragen" onAction={() => edit({ mode: 'neu', kind: 'ausgabe' })} />
            )}
          </Section>
          <p className="fussnote">Letztes Backup: {backupDate(data.settings.lastBackupAt)}</p>
        </div>
      </main>
      {sheet?.kind === 'liste' && <BudgetList onPick={(id) => setSheet({ kind: 'budget', id })} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'budget' && chosen && <BudgetEditor category={chosen} onClose={() => setSheet(null)} onSaved={() => { isFirst.current = budgets.length === 0 && month >= thisMonth; }} />}
      {sheet?.kind === 'kategorie' && chosen && (
        <SliceSheet name={chosen.name} onClose={() => setSheet(null)}
          slices={[slices.find((s) => s.id === chosen.id) ?? { ...chosen, amount: 0, share: 0, posten: [] }]}>
          <BudgetBox category={chosen} state={budgets.find((b) => b.category.id === chosen.id)} month={month}
            onEdit={() => setSheet({ kind: 'budget', id: chosen.id })} />
        </SliceSheet>
      )}
    </>
  );
}
