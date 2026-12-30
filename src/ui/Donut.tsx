import { type KeyboardEvent, useState } from 'react';
import { formatEuro, formatPermille } from '../domain/money.ts';
import type { Slice } from '../domain/posten.ts';
import type { Cent } from '../domain/types.ts';
import { CategoryIcon } from './icons.tsx';
import { SliceSheet } from './parts.tsx';

const SIZE = 220;
const C = SIZE / 2;
const OUTER = 104;
const INNER = 74;
/** Segmente unter 2 % werden im Kreis zusammengefasst, in der Legende nie. */
const SMALL = 20;

interface Segment {
  key: string;
  name: string;
  color: string;
  amount: Cent;
  share: number;
  slices: Slice[];
}

function toSegments(slices: Slice[]): Segment[] {
  const small = slices.filter((s) => s.share < SMALL);
  const fold = small.length > 1;
  const segments = slices
    .filter((s) => !fold || s.share >= SMALL)
    .map((s) => ({ key: s.id, name: s.name, color: s.color, amount: s.amount, share: s.share, slices: [s] }));
  if (fold) {
    segments.push({
      key: 'kleine', name: 'Kleine Beträge', color: 'neutral',
      amount: small.reduce((a, s) => a + s.amount, 0), share: small.reduce((a, s) => a + s.share, 0), slices: small,
    });
  }
  return segments;
}

const point = (r: number, angle: number) =>
  `${(C + r * Math.sin(angle)).toFixed(2)} ${(C - r * Math.cos(angle)).toFixed(2)}`;

function arc(from: number, to: number, outer = OUTER, inner = INNER): string {
  // Lücke von 2 px zwischen den Segmenten, innen wie außen gleich breit.
  const gapO = Math.min(1.25 / outer, (to - from) / 3);
  const gapI = Math.min(1.25 / inner, (to - from) / 3);
  const large = to - from > Math.PI ? 1 : 0;
  return [
    `M${point(outer, from + gapO)}`,
    `A${outer} ${outer} 0 ${large} 1 ${point(outer, to - gapO)}`,
    `L${point(inner, to - gapI)}`,
    `A${inner} ${inner} 0 ${large} 0 ${point(inner, from + gapI)}Z`,
  ].join('');
}

interface Props {
  slices: Slice[];
  label: string;
  emptyText: string;
  /** Öffnet die Kategorie selbst und meldet das mit `true`. */
  onCategory?: (id: string) => boolean;
}

/** Kreisdiagramm mit Legende. Ist immer da, auch ohne Daten. */
export function Donut({ slices, label, emptyText, onCategory }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const pick = (key: string) => {
    if (!onCategory?.(key)) setOpen(key);
  };
  const segments = toSegments(slices);
  const total = slices.reduce((s, x) => s + x.amount, 0);
  const shown = segments.find((s) => s.key === open);
  const listed = slices.find((s) => s.id === open);
  const active = shown ?? (listed && { name: listed.name, slices: [listed] });

  let angle = 0;
  return (
    <div className="donut-block">
      <div className="donut" data-testid="donut">
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="group" aria-label={`${label}, Kreisdiagramm`}>
          {segments.length === 0 && (
            <circle className="donut-leer" cx={C} cy={C} r={(OUTER + INNER) / 2} strokeWidth={OUTER - INNER} fill="none" />
          )}
          {segments.map((s) => {
            const from = angle;
            angle += (s.amount / total) * 2 * Math.PI;
            const props = {
              className: 'segment',
              'data-farbe': s.color,
              role: 'button',
              tabIndex: 0,
              'aria-label': `${s.name}: ${formatEuro(s.amount)}, ${formatPermille(s.share)}`,
              onClick: () => pick(s.key),
              onKeyDown: (e: KeyboardEvent) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                pick(s.key);
              },
            };
            return segments.length === 1 ? (
              <circle key={s.key} {...props} className="segment ganz" cx={C} cy={C} r={(OUTER + INNER) / 2} strokeWidth={OUTER - INNER} />
            ) : (
              <g key={s.key} {...props}>
                <path className="segment-flaeche" d={arc(from, angle)} />
                <path className="segment-ziel" d={arc(from, angle, C, INNER - 16)} />
              </g>
            );
          })}
        </svg>
        <div className="donut-mitte" aria-live="polite">
          <span className="donut-label">{label}</span>
          <span className={total >= 10_000_000 ? 'donut-summe eng' : 'donut-summe'} data-testid="donut-summe">{formatEuro(total)}</span>
          {total === 0 && <span className="donut-label">{emptyText}</span>}
        </div>
      </div>
      {slices.length > 0 && (
        <ul className="liste legende" aria-label="Legende">
          {[...slices].sort((a, b) => b.amount - a.amount).map((s) => (
            <li key={s.id}>
              <button type="button" className="zeile schmal" onClick={() => pick(s.id)}>
                <CategoryIcon icon={s.icon} color={s.color} small />
                <span className="zeile-text"><span className="zeile-titel">{s.name}</span></span>
                <span className="anteil">{formatPermille(s.share)}</span>
                <span className="betrag">{formatEuro(s.amount)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {segments.at(-1)?.key === 'kleine' && (
        <p className="feld-hinweis donut-hinweis"><span className="farbfeld" data-farbe="neutral" /> Im Kreis zusammengefasst: Beträge unter 2 %</p>
      )}
      {active && <SliceSheet name={active.name} slices={active.slices} onClose={() => setOpen(null)} />}
    </div>
  );
}
