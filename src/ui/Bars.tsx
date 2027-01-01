import { type RefObject, useEffect, useRef, useState } from 'react';
import { formatAxis, formatEuro } from '../domain/money.ts';
import type { Cent } from '../domain/types.ts';

export interface Column {
  key: string;
  /** Beschriftung der Achse, leer = keine. */
  tick: string;
  /** Voller Name für Vorlesen und Tabelle, z. B. „5. März“. */
  name: string;
  href: string;
  planned: boolean;
  /** Von unten nach oben gestapelt. */
  parts: Array<{ key: string; name: string; color: string; amount: Cent }>;
  /** Punkt der Linie, falls es eine gibt. */
  line?: Cent;
}

const HEIGHT = 200;
const TOP = 10;
const BOTTOM = 24;

/** Runde Achsenschritte: 1, 2 oder 5 mal Zehnerpotenz in Euro. */
function axisSteps(max: Cent): Cent[] {
  const target = Math.max(max, 100) / 4;
  let step = 100;
  for (let i = 0; step < target; i++) step = [1, 2, 5][i % 3]! * 10 ** (Math.floor(i / 3) + 2);
  return Array.from({ length: Math.ceil(Math.max(max, 100) / step) + 1 }, (_, i) => i * step);
}

function useWidth(): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Oben abgerundeter Balken, unten gerade. */
function bar(x: number, y: number, w: number, h: number, round: boolean): string {
  const r = round ? Math.min(3, w / 2, h) : 0;
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;
}

interface Props {
  label: string;
  /** Hinweis, solange kein Balken gewählt ist. */
  hint: string;
  columns: Column[];
  lineName?: string;
  legend: Array<{ name: string; color: string }>;
}

/** Gestapelte Balken, optional mit Linie. Jede Spalte ist ein Link in den Tag oder Monat. */
export function Bars({ label, hint, columns, lineName, legend }: Props) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<string | null>(null);
  const total = (c: Column) => c.parts.reduce((s, p) => s + p.amount, 0);
  const steps = axisSteps(Math.max(...columns.map((c) => Math.max(total(c), c.line ?? 0))));
  const max = steps.at(-1) ?? 100;
  const left = formatAxis(max).length * 7 + 10;
  const plot = HEIGHT - TOP - BOTTOM;
  const y = (v: Cent) => TOP + plot - (v / max) * plot;
  const slot = Math.max(0, width - left) / columns.length;
  const barWidth = Math.min(24, Math.max(3, slot - (slot > 16 ? 8 : 2.5)));
  const center = (i: number) => left + slot * (i + 0.5);
  const shown = columns.find((c) => c.key === active);
  const describe = (c: Column) =>
    `${c.name}: Ausgaben ${formatEuro(total(c))}${c.line === undefined ? '' : `, ${lineName} ${formatEuro(c.line)}`}${c.planned ? ', geplant' : ''}`;

  return (
    <div ref={ref} className="balken">
      <p className="balken-info" aria-hidden="true">
        {shown ? describe(shown) : hint}
      </p>
      <svg width={width} height={HEIGHT} role="group" aria-label={label} onPointerLeave={() => setActive(null)}>
        {steps.map((s) => (
          <g key={s}>
            <line className="gitter" x1={left} x2={width} y1={y(s)} y2={y(s)} />
            <text className="achse" x={left - 6} y={y(s) + 4} textAnchor="end">{formatAxis(s)}</text>
          </g>
        ))}
        {columns.map((c, i) => {
          let sum = 0;
          const visible = c.parts.filter((p) => p.amount > 0);
          return (
            <a
              key={c.key}
              href={c.href}
              className={c.planned ? 'spalte geplant' : 'spalte'}
              aria-label={describe(c)}
              onPointerEnter={() => setActive(c.key)}
              onFocus={() => setActive(c.key)}
              onBlur={() => setActive(null)}
            >
              <rect className="spalte-ziel" x={left + slot * i} y={0} width={slot} height={HEIGHT} />
              {visible.map((p, k) => {
                const bottom = y(sum);
                sum += p.amount;
                const gap = k < visible.length - 1 ? 1.5 : 0;
                const h = Math.max(1, bottom - y(sum) - gap);
                return (
                  <path
                    key={p.key}
                    data-farbe={p.color}
                    className="balken-teil"
                    d={bar(center(i) - barWidth / 2, bottom - h, barWidth, h, k === visible.length - 1)}
                  />
                );
              })}
              {c.tick && <text className="achse" x={center(i)} y={HEIGHT - 6} textAnchor="middle">{c.tick}</text>}
            </a>
          );
        })}
        {lineName && (
          <g className="linie" aria-hidden="true">
            <polyline points={columns.map((c, i) => `${center(i)},${y(c.line ?? 0)}`).join(' ')} />
            {columns.map((c, i) => <circle key={c.key} cx={center(i)} cy={y(c.line ?? 0)} r={3.5} />)}
          </g>
        )}
      </svg>
      <ul className="balken-legende">
        {legend.map((l) => <li key={l.name}><span className="farbfeld" data-farbe={l.color} />{l.name}</li>)}
        {lineName && <li><span className="linienfeld" />{lineName}</li>}
        {columns.some((c) => c.planned) && <li><span className="farbfeld blass" data-farbe="neutral" />geplant (blasser)</li>}
      </ul>
      <details className="tabelle">
        <summary>Als Tabelle anzeigen</summary>
        <table>
          <thead><tr><th scope="col">Zeitraum</th><th scope="col">Ausgaben</th>{lineName && <th scope="col">{lineName}</th>}</tr></thead>
          <tbody>
            {columns.filter((c) => total(c) > 0 || (c.line ?? 0) > 0).map((c) => (
              <tr key={c.key}>
                <th scope="row"><a href={c.href}>{c.name}</a>{c.planned && ' (geplant)'}</th>
                <td>{formatEuro(total(c))}</td>
                {lineName && <td>{formatEuro(c.line ?? 0)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
