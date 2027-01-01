import { ChevronLeft, ChevronRight, ListFilter, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  addDays, addMonths, dayOf, formatDate, formatDay, formatMonth, formatRange, isDate, isMonth,
  monthNumber, MONTHS, periodEnd, periodOf, periodStart, MONTHS_SHORT, weekday, yearOf,
} from '../domain/dates.ts';
import { formatDelta, formatEuro } from '../domain/money.ts';
import {
  applyFilter, figures, type Filter, isFiltered, NO_FILTER, type Posten, postenBetween, previousMonth, previousYear,
  slicesOf, splitPlanned, yearMonths,
} from '../domain/posten.ts';
import type { AppData, DateStr } from '../domain/types.ts';
import { useApp } from '../state/app.ts';
import { navigate } from '../state/router.ts';
import { Bars, type Column } from '../ui/Bars.tsx';
import { Donut } from '../ui/Donut.tsx';
import { Empty, Field, Head, HeadValue, PostenList, Section, Segmented } from '../ui/parts.tsx';
import { Sheet } from '../ui/Sheet.tsx';

type Period =
  | { type: 'tag'; from: DateStr; to: DateStr }
  | { type: 'monat'; from: DateStr; to: DateStr }
  | { type: 'jahr'; from: DateStr; to: DateStr }
  | { type: 'frei'; from: DateStr; to: DateStr };
type PeriodType = Period['type'];

function readPeriod([type, a = '', b = '']: string[], month: string, start: number): Period {
  if (type === 'tag' && isDate(a)) return { type, from: a, to: a };
  if (type === 'jahr' && isMonth(`${a}-01`)) return { type, from: periodStart(`${a}-01`, start), to: periodEnd(`${a}-12`, start) };
  if (type === 'frei' && isDate(a) && isDate(b) && a <= b) return { type, from: a, to: b };
  const m = type === 'monat' && isMonth(a) ? a : month;
  return { type: 'monat', from: periodStart(m, start), to: periodEnd(m, start) };
}

function periodPath(type: PeriodType, start: number, from: DateStr, to = from): string {
  const month = periodOf(from, start);
  const value = { tag: from, monat: month, jahr: month.slice(0, 4), frei: `${from}/${to}` }[type];
  return `berichte/${type}/${value}`;
}

const dayCount = (from: DateStr, to: DateStr) =>
  Math.round((Date.UTC(yearOf(to), monthNumber(to) - 1, dayOf(to)) - Date.UTC(yearOf(from), monthNumber(from) - 1, dayOf(from))) / 86_400_000) + 1;

function shift(p: Period, dir: 1 | -1, start: number): string {
  const month = periodOf(p.from, start);
  switch (p.type) {
    case 'tag': return periodPath('tag', start, addDays(p.from, dir));
    case 'monat': return `berichte/monat/${addMonths(month, dir)}`;
    case 'jahr': return `berichte/jahr/${String(yearOf(month) + dir).padStart(4, '0')}`;
    case 'frei': {
      const n = dayCount(p.from, p.to) * dir;
      return periodPath('frei', start, addDays(p.from, n), addDays(p.to, n));
    }
  }
}

function periodLabel(p: Period, start: number): string {
  switch (p.type) {
    case 'tag': return `${weekday(p.from).slice(0, 2)}, ${formatDate(p.from)}`;
    case 'monat': return formatMonth(periodOf(p.from, start));
    case 'jahr': return String(yearOf(periodOf(p.from, start)));
    case 'frei': return `${formatDay(p.from)} – ${formatDate(p.to)}`;
  }
}

// Bleibt beim Wechsel der Reiter erhalten.
let lastFilter: Filter = NO_FILTER;

export function Reports({ route }: { route: string[] }) {
  const { data, today, monthStart, thisMonth, month } = useApp();
  const [filter, setFilterState] = useState(lastFilter);
  const [filterOpen, setFilterOpen] = useState(false);
  const setFilter = (f: Filter) => {
    lastFilter = f;
    setFilterState(f);
  };
  const period = readPeriod(route, month, monthStart);
  const { from, to, type } = period;
  const shown = periodOf(from, monthStart);

  const posten = useMemo(
    () => applyFilter(postenBetween(data, from, to, today), filter),
    [data, from, to, today, filter],
  );
  const { actual, planned } = splitPlanned(posten);
  // Reicht der Zeitraum bis heute, zählt nur Bisheriges; rein künftige Zeiträume sind Planung.
  const isFuture = shown > thisMonth;
  const counted = isFuture ? planned : actual;
  const f = figures(counted);
  const onlyIncome = filter.kind === 'einnahme';
  const slices = slicesOf(counted, data.categories, onlyIncome ? 'einnahme' : 'ausgabe');
  const plannedSum = figures(planned).expenses;

  const switchType = (next: PeriodType) => {
    const inside = today >= from && today <= to ? today : from;
    navigate(next === 'frei' ? periodPath('frei', monthStart, periodStart(periodOf(inside, monthStart), monthStart), periodEnd(periodOf(inside, monthStart), monthStart)) : periodPath(next, monthStart, inside));
  };

  return (
    <>
      <Head title="Zusammenfassungen">
        <div className="zeitwahl">
          <a className="icon-knopf" href={`#/${shift(period, -1, monthStart)}`} aria-label="Zurück"><ChevronLeft size={22} /></a>
          <strong className="zeitwahl-label" aria-live="polite">{periodLabel(period, monthStart)}
            {monthStart !== 1 && (type === 'monat' || type === 'jahr') && <small>{type === 'jahr' ? `${formatDate(from)} – ${formatDate(to)}` : formatRange(from, to)}</small>}
          </strong>
          <a className="icon-knopf" href={`#/${shift(period, 1, monthStart)}`} aria-label="Vor"><ChevronRight size={22} /></a>
        </div>
        <HeadValue label={onlyIncome ? 'Einnahmen' : 'Ausgaben'} cents={onlyIncome ? f.income : f.expenses} planned={isFuture}
          sub={[
            !isFuture && plannedSum > 0 ? `Dazu geplant: ${formatEuro(plannedSum)}` : '',
            f.saved > 0 ? `Gespart: ${formatEuro(f.saved)}` : f.saved < 0 ? `Aus Erspartem: ${formatEuro(-f.saved)}` : '',
          ].filter(Boolean).join(' · ') || undefined} />
      </Head>
      <main className="inhalt">
        <div className="bericht-steuerung">
          <Segmented<PeriodType> label="Zeitraum" value={type} onChange={switchType}
            options={[['tag', 'Tag'], ['monat', 'Monat'], ['jahr', 'Jahr'], ['frei', 'Frei']]} />
          <button type="button" className={isFiltered(filter) ? 'knopf leise filter aktiv' : 'knopf leise filter'} onClick={() => setFilterOpen(true)}>
            <ListFilter size={18} aria-hidden="true" /> Filter
          </button>
        </div>
        {(type === 'frei' || type === 'tag') && (
          <div className="feld-paar">
            <Field label={type === 'tag' ? 'Tag' : 'Von'}>
              {(id) => <input id={id} type="date" value={from} max={type === 'frei' ? to : undefined}
                onChange={(e) => isDate(e.target.value) && navigate(periodPath(type, monthStart, e.target.value, e.target.value > to ? e.target.value : to))} />}
            </Field>
            {type === 'frei' && (
              <Field label="Bis">
                {(id) => <input id={id} type="date" value={to} min={from}
                  onChange={(e) => isDate(e.target.value) && e.target.value >= from && navigate(periodPath('frei', monthStart, from, e.target.value))} />}
              </Field>
            )}
          </div>
        )}
        {isFiltered(filter) && <ActiveFilters filter={filter} data={data} onChange={setFilter} />}

        <div className="zweispaltig">
          <section className="block" aria-label="Kreisdiagramm">
            <Donut slices={slices} label={isFuture ? 'Geplant' : onlyIncome ? 'Einnahmen' : 'Ausgaben'} emptyText="Nichts in diesem Zeitraum" />
          </section>
          <div>
            {type === 'monat' && <MonthChart posten={posten} from={from} to={to} />}
            {type === 'jahr' && <YearChart year={yearOf(shown)} filter={filter} />}
            {type === 'monat' && (
              <Compare title={`Vergleich mit ${formatMonth(addMonths(shown, -1))}`} current={counted}
                previous={previousMonth(data, shown, today, filter)} missing="Für den Vormonat gibt es keine Daten." data={data} />
            )}
            {type === 'jahr' && <CompareYear year={yearOf(shown)} filter={filter} current={counted} />}
          </div>
        </div>
        {type !== 'jahr' && (
          <Section title="Buchungen">
            {posten.length > 0 ? <PostenList posten={posten} showDate={type !== 'tag'} /> : <Empty text="In diesem Zeitraum gibt es keine Buchungen." />}
          </Section>
        )}
      </main>
      {filterOpen && <FilterSheet filter={filter} data={data} onChange={setFilter} onClose={() => setFilterOpen(false)} />}
    </>
  );
}

function MonthChart({ posten, from, to }: { posten: Posten[]; from: DateStr; to: DateStr }) {
  const expenses = posten.filter((p) => p.kind === 'ausgabe');
  if (expenses.length === 0) return null;
  const columns: Column[] = Array.from({ length: dayCount(from, to) }, (_, i) => {
    const date = addDays(from, i);
    const day = dayOf(date);
    const list = expenses.filter((p) => p.date === date);
    const f = figures(list);
    return {
      key: date, tick: i === 0 || (i > 2 && day % 5 === 0 && (date !== to || day === 30)) ? String(day) : '', name: formatDay(date),
      href: `#/berichte/tag/${date}`, planned: list.some((p) => p.status !== 'gebucht'),
      parts: [
        { key: 'fix', name: 'Fixkosten', color: 'akzent', amount: f.fixed },
        { key: 'variabel', name: 'Variabel', color: 'variabel', amount: f.variable },
      ],
    };
  });
  return (
    <Section title="Ausgaben pro Tag">
      <Bars label="Ausgaben pro Tag" hint="Tippe auf einen Balken, um den Tag zu öffnen." columns={columns} legend={[{ name: 'Fixkosten', color: 'akzent' }, { name: 'Variabel', color: 'variabel' }]} />
    </Section>
  );
}

function YearChart({ year, filter }: { year: number; filter: Filter }) {
  const { data, today } = useApp();
  const months = yearMonths(data, year, today, filter);
  if (months.every((m) => m.posten.every((p) => p.kind === 'sparen'))) return null;
  const legend = slicesOf(months.flatMap((m) => m.posten), data.categories);
  const columns: Column[] = months.map((m) => ({
    key: m.month, tick: (MONTHS_SHORT[monthNumber(m.month) - 1] ?? '').slice(0, 1), name: formatMonth(m.month),
    href: `#/berichte/monat/${m.month}`, planned: m.planned,
    parts: slicesOf(m.posten, data.categories).map((s) => ({ key: s.id, name: s.name, color: s.color, amount: s.amount })),
    line: m.figures.income,
  }));
  const hasIncome = months.some((m) => m.figures.income > 0);
  return (
    <Section title="Ausgaben pro Monat">
      <Bars label="Ausgaben pro Monat nach Kategorie" hint="Tippe auf einen Balken, um den Monat zu öffnen." columns={hasIncome ? columns : columns.map(({ line: _line, ...c }) => c)}
        legend={legend} lineName={hasIncome ? 'Einnahmen' : undefined} />
    </Section>
  );
}

function CompareYear({ year, filter, current }: { year: number; filter: Filter; current: Posten[] }) {
  const { data, today } = useApp();
  const prev = previousYear(data, year, today, filter);
  const range = prev && prev.until < 12 ? ` (Januar bis ${MONTHS[prev.until - 1]})` : '';
  return (
    <Compare title={`Vergleich mit ${year - 1}${range}`} current={current} previous={prev?.posten ?? null}
      missing="Für das Vorjahr gibt es keine Daten." data={data} />
  );
}

function Compare({ title, current, previous, missing, data }: {
  title: string; current: Posten[]; previous: Posten[] | null; missing: string; data: AppData;
}) {
  if (!previous) return <Section title={title}><p className="block-text">{missing}</p></Section>;
  const now = figures(current);
  const before = figures(previous);
  const nowBy = new Map(slicesOf(current, data.categories).map((s) => [s.id, s]));
  const beforeBy = new Map(slicesOf(previous, data.categories).map((s) => [s.id, s]));
  const changes = [...new Set([...nowBy.keys(), ...beforeBy.keys()])]
    .map((id) => ({ id, name: (nowBy.get(id) ?? beforeBy.get(id))!.name, now: nowBy.get(id)?.amount ?? 0, before: beforeBy.get(id)?.amount ?? 0 }))
    .filter((c) => c.now !== c.before)
    .sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before));
  const rows = [
    { id: 'einnahmen', name: 'Einnahmen', now: now.income, before: before.income },
    { id: 'ausgaben', name: 'Ausgaben', now: now.expenses, before: before.expenses },
    { id: 'gespart', name: 'Gespart', now: now.saved, before: before.saved },
  ].filter((r) => r.now !== 0 || r.before !== 0);
  if (rows.length === 0) return null;
  return (
    <Section title={title}>
      <ul className="liste vergleich">
        {[...rows, ...changes].map((r, i) => (
          <li key={r.id} className={i < rows.length ? 'zeile schmal haupt' : 'zeile schmal'}>
            <span className="zeile-text">
              <span className="zeile-titel">{r.name}</span>
              <span className="zeile-sub">vorher {formatEuro(r.before)}, jetzt {formatEuro(r.now)}</span>
            </span>
            <span className="betrag">{formatDelta(r.now - r.before)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ActiveFilters({ filter, data, onChange }: { filter: Filter; data: AppData; onChange: (f: Filter) => void }) {
  const chips: Array<[string, Filter]> = [
    ...filter.categories.map((id): [string, Filter] => [
      data.categories.find((c) => c.id === id)?.name ?? 'Kategorie',
      { ...filter, categories: filter.categories.filter((x) => x !== id) },
    ]),
    ...(filter.art !== 'alle' ? [[filter.art === 'fix' ? 'Fixkosten' : 'Variabel', { ...filter, art: 'alle' }] as [string, Filter]] : []),
    ...(filter.kind !== 'alle' ? [[filter.kind === 'ausgabe' ? 'Ausgaben' : 'Einnahmen', { ...filter, kind: 'alle' }] as [string, Filter]] : []),
  ];
  return (
    <div className="chips" role="group" aria-label="Aktive Filter">
      {chips.map(([name, next]) => (
        <button key={name} type="button" className="chip" aria-label={`Filter ${name} entfernen`} onClick={() => onChange(next)}>
          {name} <X size={15} aria-hidden="true" />
        </button>
      ))}
      <button type="button" className="text-knopf" onClick={() => onChange(NO_FILTER)}>Zurücksetzen</button>
    </div>
  );
}

function FilterSheet({ filter, data, onChange, onClose }: {
  filter: Filter; data: AppData; onChange: (f: Filter) => void; onClose: () => void;
}) {
  const toggle = (id: string) =>
    onChange({ ...filter, categories: filter.categories.includes(id) ? filter.categories.filter((x) => x !== id) : [...filter.categories, id] });
  return (
    <Sheet title="Filter" onClose={onClose}
      footer={
        <div className="knopf-reihe">
          <button type="button" className="knopf leise" onClick={() => onChange(NO_FILTER)}>Zurücksetzen</button>
          <button type="button" className="knopf" onClick={onClose}>Anzeigen</button>
        </div>
      }
    >
      <div className="stapel">
        <Segmented label="Einnahmen oder Ausgaben" value={filter.kind} onChange={(kind) => onChange({ ...filter, kind })}
          options={[['alle', 'Alles'], ['ausgabe', 'Ausgaben'], ['einnahme', 'Einnahmen']]} />
        <Segmented label="Fix oder variabel" value={filter.art} onChange={(art) => onChange({ ...filter, art })}
          options={[['alle', 'Alles'], ['fix', 'Fix'], ['variabel', 'Variabel']]} />
        <h3 className="zwischentitel">Kategorien</h3>
        <div className="chips">
          {data.categories.map((c) => (
            <button key={c.id} type="button" className="chip" aria-pressed={filter.categories.includes(c.id)} onClick={() => toggle(c.id)}>
              <span className="farbfeld" data-farbe={c.color} /> {c.name}{c.archived && ' (archiviert)'}
            </button>
          ))}
        </div>
        {filter.categories.length > 0 && <p className="feld-hinweis">Einnahmen haben keine Kategorie und sind dann ausgeblendet.</p>}
      </div>
    </Sheet>
  );
}
