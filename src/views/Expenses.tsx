import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatDay, monthOf, weekday } from '../domain/dates.ts';
import { figures, type Posten, postenOfMonth } from '../domain/posten.ts';
import { formatEuro, formatPlain } from '../domain/money.ts';
import { useApp } from '../state/app.ts';
import { Amount, Empty, Head, HeadValue, MonthPicker, PostenList } from '../ui/parts.tsx';

export function Expenses() {
  const { data, today, month, edit } = useApp();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const all = useMemo(
    () => postenOfMonth(data, month, today).filter((p) => p.kind === 'ausgabe'),
    [data, month, today],
  );
  const names = new Map(data.categories.map((c) => [c.id, c.name]));
  const needle = query.trim().toLocaleLowerCase('de');
  const shown = all.filter(
    (p) =>
      (!category || p.categoryId === category) &&
      (!needle || `${p.title} ${names.get(p.categoryId ?? '') ?? ''} ${formatPlain(p.amount)}`.toLocaleLowerCase('de').includes(needle)),
  );
  const days = new Map<string, Posten[]>();
  for (const p of shown) days.set(p.date, [...(days.get(p.date) ?? []), p]);
  const f = figures(all);
  const used = data.categories.filter((c) => all.some((p) => p.categoryId === c.id));
  const filtering = needle !== '' || category !== '';

  return (
    <>
      <Head title="Ausgaben">
        <MonthPicker />
        <HeadValue label="Ausgaben" cents={f.expenses} planned={month > monthOf(today)}
          sub={`${formatEuro(f.fixed)} fix · ${formatEuro(f.variable)} variabel`} />
      </Head>
      <main className="inhalt">
        {all.length > 0 && (
          <div className="suchzeile">
            <div className="suche">
              <Search size={18} aria-hidden="true" />
              <input type="search" aria-label="Ausgaben durchsuchen" placeholder="Suchen" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <select aria-label="Nach Kategorie filtern" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Alle Kategorien</option>
              {used.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        )}
        {filtering && shown.length > 0 && (
          <p className="treffer" role="status">{shown.length} Treffer, zusammen {formatEuro(figures(shown).expenses)}</p>
        )}
        {[...days].map(([date, posten]) => (
          <section key={date} className="block tag">
            <div className="block-kopf">
              <h2>{date === today ? 'Heute' : weekday(date)}, {formatDay(date)}</h2>
              <Amount cents={figures(posten).expenses} className="blass" />
            </div>
            <PostenList posten={posten} />
          </section>
        ))}
        {all.length === 0 && (
          <Empty text="Hier erscheinen alle Ausgaben des Monats, nach Tagen sortiert." action="Ausgabe eintragen" onAction={() => edit({ mode: 'neu', kind: 'ausgabe' })} />
        )}
        {all.length > 0 && shown.length === 0 && (
          <Empty text="Dazu gibt es in diesem Monat keine Ausgabe." action="Suche zurücksetzen" onAction={() => { setQuery(''); setCategory(''); }} />
        )}
      </main>
    </>
  );
}
