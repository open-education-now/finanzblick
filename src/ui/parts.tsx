import { ChevronLeft, ChevronRight, Settings, TriangleAlert } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import {
  addMonths, formatDay, formatMonth, formatRange, monthNumber, MONTHS, MONTHS_SHORT, monthsOfYear, periodEnd, periodStart, yearOf,
} from '../domain/dates.ts';
import { formatEuro, formatPermille } from '../domain/money.ts';
import type { Posten, Slice } from '../domain/posten.ts';
import type { Cent, MonthStr } from '../domain/types.ts';
import { useApp } from '../state/app.ts';
import { CategoryIcon } from './icons.tsx';
import { Sheet } from './Sheet.tsx';

export function Amount({ cents, className = '' }: { cents: Cent; className?: string }) {
  return <span className={`betrag ${className}`}>{formatEuro(cents)}</span>;
}

/** Kopfbereich, auf allen Seiten gleich: Titel, Zeitraum, wichtigste Zahl. */
export function Head({ title, children, back }: { title: string; children?: ReactNode; back?: string }) {
  return (
    <header className="kopf">
      <div className="kopf-innen">
        <div className="kopf-zeile">
          {back && (
            <a className="icon-knopf" href={back} aria-label="Zurück"><ChevronLeft size={24} /></a>
          )}
          <h1>{title}</h1>
          {!back && (
            <a className="icon-knopf" href="#/einstellungen" aria-label="Einstellungen"><Settings size={22} /></a>
          )}
        </div>
        {children}
      </div>
    </header>
  );
}

export function HeadValue({ label, cents, sub, planned }: {
  label: string; cents: Cent; sub?: ReactNode; planned?: boolean;
}) {
  const negative = cents < 0;
  return (
    <div className={negative ? 'kopf-wert minus' : 'kopf-wert'}>
      <p className="kopf-label">
        {label}
        {planned && <span className="marke">Geplant</span>}
        {negative && <span className="marke warn"><TriangleAlert size={13} aria-hidden="true" /> Im Minus</span>}
      </p>
      <p className="kopf-zahl"><Amount cents={cents} /></p>
      {sub && <p className="kopf-sub">{sub}</p>}
    </div>
  );
}

export function MonthPicker() {
  const { month, setMonth, monthStart, thisMonth } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <div className="zeitwahl">
      <button type="button" className="icon-knopf" aria-label="Vorheriger Monat" onClick={() => setMonth(addMonths(month, -1))}>
        <ChevronLeft size={22} />
      </button>
      <button type="button" className="zeitwahl-label" onClick={() => setOpen(true)} aria-label={`${formatMonth(month)}, Monat wählen`}>
        {formatMonth(month)}
        {monthStart !== 1 && <small>{formatRange(periodStart(month, monthStart), periodEnd(month, monthStart))}</small>}
      </button>
      <button type="button" className="icon-knopf" aria-label="Nächster Monat" onClick={() => setMonth(addMonths(month, 1))}>
        <ChevronRight size={22} />
      </button>
      {open && (
        <MonthSheet
          value={month}
          current={thisMonth}
          onClose={() => setOpen(false)}
          onPick={(m) => {
            setMonth(m);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function MonthSheet({ value, current, onPick, onClose }: {
  value: MonthStr; current: MonthStr; onPick: (m: MonthStr) => void; onClose: () => void;
}) {
  const [year, setYear] = useState(yearOf(value));
  return (
    <Sheet
      title="Monat wählen"
      onClose={onClose}
      footer={<button type="button" className="knopf leise" onClick={() => onPick(current)}>Zum aktuellen Monat</button>}
    >
      <div className="zeitwahl hell">
        <button type="button" className="icon-knopf" aria-label="Vorheriges Jahr" onClick={() => setYear(year - 1)}><ChevronLeft size={22} /></button>
        <strong className="zeitwahl-label" aria-live="polite">{year}</strong>
        <button type="button" className="icon-knopf" aria-label="Nächstes Jahr" onClick={() => setYear(year + 1)}><ChevronRight size={22} /></button>
      </div>
      <div className="monate">
        {monthsOfYear(year).map((m) => (
          <button
            key={m}
            type="button"
            className="wahl"
            aria-pressed={m === value}
            onClick={() => onPick(m)}
          >
            <span aria-hidden="true">{MONTHS_SHORT[monthNumber(m) - 1]}</span>
            <span className="nur-vorlesen">{MONTHS[monthNumber(m) - 1]} {year}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void;
}) {
  return (
    <div className="umschalter" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}

/** Beschriftetes Feld. `children` bekommt die ID für das Eingabeelement. */
export function Field({ label, hint, error, children }: {
  label: string; hint?: ReactNode; error?: string | null; children: (id: string, describedBy: string | undefined) => ReactNode;
}) {
  const id = useId();
  const describedBy = hint || error ? `${id}-hinweis` : undefined;
  return (
    <div className="feld">
      <label htmlFor={id}>{label}</label>
      {children(id, describedBy)}
      {(error || hint) && (
        <p id={describedBy} className={error ? 'feld-hinweis fehler' : 'feld-hinweis'} role={error ? 'alert' : undefined}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="block">
      <div className="block-kopf"><h2>{title}</h2>{action}</div>
      {children}
    </section>
  );
}

export function Empty({ text, action, onAction }: { text: string; action?: string; onAction?: () => void }) {
  return (
    <div className="leer">
      <p>{text}</p>
      {action && <button type="button" className="knopf" onClick={onAction}>{action}</button>}
    </div>
  );
}

const STATUS_TEXT = { offen: 'noch offen', geplant: 'geplant', gebucht: '' } as const;

export function PostenRow({ p, showDate, onOpen }: { p: Posten; showDate?: boolean; onOpen?: () => void }) {
  const { data, editPosten } = useApp();
  const income = p.kind === 'einnahme';
  const pot = p.kind === 'sparen' ? data.pots.find((x) => x.id === p.potId) : undefined;
  const category = pot ?? data.categories.find((c) => c.id === p.categoryId);
  const savingName = p.fix ? 'Sparrate' : p.amount < 0 ? 'Entnahme' : 'Einzahlung';
  const kindName = p.kind === 'sparen' ? savingName : income ? (p.fix ? 'Gehalt' : 'Einnahme') : (category?.name ?? 'Ohne Kategorie');
  const title = p.title || pot?.name || kindName;
  const details = [
    title !== kindName ? kindName : '',
    pot && title !== pot.name ? pot.name : '',
    showDate ? formatDay(p.date) : '',
    p.fix && p.kind === 'ausgabe' ? 'fix' : '',
    STATUS_TEXT[p.status],
  ].filter(Boolean).join(' · ');
  return (
    <li>
      <button type="button" className="zeile" onClick={() => { onOpen?.(); editPosten(p); }}>
        <CategoryIcon icon={income ? 'wallet' : (category?.icon ?? 'dots')} color={income ? 'gruen' : (category?.color ?? 'grau')} />
        <span className="zeile-text">
          <span className="zeile-titel">{title}</span>
          {details && <span className="zeile-sub">{details}</span>}
        </span>
        <span className={p.status === 'gebucht' ? 'betrag' : 'betrag blass'}>
          {income || p.amount < 0 ? '+' : ''}{formatEuro(Math.abs(p.amount))}
        </span>
      </button>
    </li>
  );
}

export function PostenList({ posten, showDate, onOpen }: { posten: Posten[]; showDate?: boolean; onOpen?: () => void }) {
  return (
    <ul className="liste">
      {posten.map((p) => <PostenRow key={p.key} p={p} showDate={showDate} onOpen={onOpen} />)}
    </ul>
  );
}

/** Buchungen zu einem Segment des Kreisdiagramms. */
export function SliceSheet({ name, slices, onClose, children }: { name: string; slices: Slice[]; onClose: () => void; children?: ReactNode }) {
  const amount = slices.reduce((s, x) => s + x.amount, 0);
  const share = slices.reduce((s, x) => s + x.share, 0);
  const only = slices.length === 1 ? slices[0] : undefined;
  return (
    <Sheet title={name} onClose={onClose}>
      <div className="segment-kopf">
        {only && <CategoryIcon icon={only.icon} color={only.color} />}
        <div>
          <p className="segment-zahl"><Amount cents={amount} /></p>
          <p className="gedaempft">{formatPermille(share)} der Summe</p>
        </div>
      </div>
      {children}
      {amount === 0 && <p className="block-text">In diesem Monat gibt es noch keine Ausgaben.</p>}
      {slices.map((s) => (
        <div key={s.id}>
          {!only && <h3 className="zwischentitel">{s.name}</h3>}
          <PostenList posten={s.posten} showDate onOpen={onClose} />
        </div>
      ))}
    </Sheet>
  );
}

/** Zeichen der App in den Farben des gewählten Farbschemas. */
export function Logo() {
  return (
    <svg className="logo" viewBox="90 90 332 332" width={56} height={56} aria-hidden="true">
      <path d="M256 122a134 134 0 0 1 128.900 170.700" />
      <path d="M369.600 327a134 134 0 0 1-218.600 11.800" />
      <path d="M131.500 306.500a134 134 0 0 1 84.300-178.300" />
    </svg>
  );
}
