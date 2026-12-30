import { useMemo } from 'react';
import { formatDay, formatMonth, MONTHS, monthNumber, monthsOfYear, yearOf } from '../domain/dates.ts';
import { figures, postenOfMonth } from '../domain/posten.ts';
import { formatEuro } from '../domain/money.ts';
import { dueMonth, occurrence } from '../domain/rules.ts';
import { useApp } from '../state/app.ts';
import { Empty, Head, HeadValue, MonthPicker, PostenList, Section } from '../ui/parts.tsx';

export function Income({ tab }: { tab: 'gehalt' | 'sonstiges' }) {
  const { data, today, monthStart, thisMonth, month, edit } = useApp();
  const posten = useMemo(() => postenOfMonth(data, month, today).filter((p) => p.kind === 'einnahme'), [data, month, today]);
  const others = posten.filter((p) => !p.fix);
  const salary = data.rules.find((r) => r.kind === 'gehalt');
  const year = yearOf(month);

  return (
    <>
      <Head title="Einnahmen">
        <MonthPicker />
        <HeadValue label="Einnahmen" cents={figures(posten).income} planned={month > thisMonth} />
      </Head>
      <main className="inhalt">
        <nav className="umschalter" aria-label="Art der Einnahme">
          <a href="#/einnahmen/gehalt" aria-current={tab === 'gehalt' ? 'page' : undefined}>Gehalt</a>
          <a href="#/einnahmen/sonstiges" aria-current={tab === 'sonstiges' ? 'page' : undefined}>Sonstiges</a>
        </nav>

        {tab === 'gehalt' && !salary && (
          <Empty text="Trage dein Gehalt einmal ein, dann zählt es automatisch jeden Monat." action="Gehalt eintragen" onAction={() => edit({ mode: 'gehalt', month })} />
        )}
        {tab === 'gehalt' && salary && (
          <Section title={`Gehalt ${year}`}>
            <p className="block-text">Tippe einen Monat an, um ihn oder alle folgenden zu ändern.</p>
            <ul className="liste">
              {monthsOfYear(year).map((m) => {
                const occ = occurrence(salary, dueMonth(salary, m, monthStart));
                const sub = [monthStart !== 1 && occ && `am ${formatDay(occ.date)}`, occ?.overridden && 'abweichend', m === thisMonth && 'aktueller Monat', m > thisMonth && 'geplant'].filter(Boolean).join(' · ');
                return (
                  <li key={m}>
                    <button type="button" className="zeile" onClick={() => edit({ mode: 'gehalt', month: m })}>
                      <span className="zeile-text">
                        <span className="zeile-titel">{MONTHS[monthNumber(m) - 1]}</span>
                        {sub && <span className="zeile-sub">{sub}</span>}
                      </span>
                      <span className={m > thisMonth || !occ ? 'betrag blass' : 'betrag'}>{occ ? formatEuro(occ.amount) : '–'}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Section>
        )}

        {tab === 'sonstiges' && (others.length > 0 ? (
          <Section title={formatMonth(month)} action={<button type="button" className="text-knopf" onClick={() => edit({ mode: 'neu', kind: 'einnahme' })}>Hinzufügen</button>}>
            <PostenList posten={others} showDate />
          </Section>
        ) : (
          <Empty text="Hier stehen einmalige Einnahmen, zum Beispiel ein Verkauf oder eine Erstattung." action="Einnahme eintragen" onAction={() => edit({ mode: 'neu', kind: 'einnahme' })} />
        ))}
      </main>
    </>
  );
}
