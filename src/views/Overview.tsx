import { CloudUpload } from 'lucide-react';
import { useMemo } from 'react';
import { formatDate, monthOf, today as localDate } from '../domain/dates.ts';
import { figures, postenOfMonth, slicesOf } from '../domain/posten.ts';
import type { AppData } from '../domain/types.ts';
import { useApp } from '../state/app.ts';
import { Donut } from '../ui/Donut.tsx';
import { Amount, Empty, Head, HeadValue, MonthPicker, PostenList, Section } from '../ui/parts.tsx';
import { WidgetHint } from './Widget.tsx';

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
  const { data, today, month, edit } = useApp();
  const posten = useMemo(() => postenOfMonth(data, month, today), [data, month, today]);
  const f = figures(posten);
  const slices = useMemo(() => slicesOf(posten, data.categories), [posten, data.categories]);
  const planned = month > monthOf(today);
  const recent = posten.filter((p) => !p.fix).slice(0, 5);
  const open = posten.filter((p) => p.fix && p.kind === 'ausgabe' && p.status !== 'gebucht').reverse();
  const openSum = open.reduce((s, p) => s + p.amount, 0);

  return (
    <>
      <Head title="Übersicht">
        <MonthPicker />
        <HeadValue label="Noch übrig" cents={f.left} planned={planned} />
        <dl className="kennzahlen">
          <div><dt>Einnahmen</dt><dd><Amount cents={f.income} /></dd></div>
          <div><dt>Fixkosten</dt><dd><Amount cents={f.fixed} /></dd></div>
          <div><dt>Variabel</dt><dd><Amount cents={f.variable} /></dd></div>
        </dl>
      </Head>
      <main className="inhalt zweispaltig">
        <section className="block" aria-label="Ausgaben nach Kategorie">
          <Donut slices={slices} label={planned ? 'Geplante Ausgaben' : 'Ausgaben'} emptyText="Noch nichts erfasst" />
        </section>
        <div>
          {backupDue(data) && (
            <a className="hinweis" href="#/einstellungen/backup">
              <CloudUpload size={22} aria-hidden="true" />
              <span><strong>Zeit für ein Backup</strong> Es gibt neue Einträge. Letztes Backup: {backupDate(data.settings.lastBackupAt)}.</span>
            </a>
          )}
          <WidgetHint />
          {open.length > 0 && (
            <Section title={planned ? 'Geplante Fixkosten' : 'Noch fällig'} action={<Amount cents={openSum} className="blass" />}>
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
    </>
  );
}
