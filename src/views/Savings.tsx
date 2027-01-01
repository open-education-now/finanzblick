import { ChevronRight, PiggyBank, Plus } from 'lucide-react';
import { useState } from 'react';
import { addDays, dayOf, formatDate, formatDay, isDate, monthOf, periodOf, yearOf, addMonths, dateInMonth } from '../domain/dates.ts';
import { COLORS } from '../domain/defaults.ts';
import { formatEuro, formatPlain, parseAmount, sum } from '../domain/money.ts';
import { figures, type Posten, postenOfMonth } from '../domain/posten.ts';
import { dueMonth, hasEnded, INTERVAL_LABEL, nextDue, versionFor } from '../domain/rules.ts';
import { balanceOn, closePot, monthlyNeeded, movements, potState, type PotState, ratesOf } from '../domain/savings.ts';
import type { Cent, Pot, Rec, Rule } from '../domain/types.ts';
import { useApp } from '../state/app.ts';
import { navigate } from '../state/router.ts';
import { CATEGORY_ICONS, CategoryIcon } from '../ui/icons.tsx';
import { Amount, Empty, Field, Head, HeadValue, PostenList, Section } from '../ui/parts.tsx';
import { Confirm, Sheet } from '../ui/Sheet.tsx';

/** Zeile in der Übersicht, zugleich der Weg zur Seite „Sparen“. */
export function SavingsLink() {
  const { data, today } = useApp();
  const open = data.pots.filter((p) => !p.closed);
  return (
    <a className="block zeile sparen-link" href="#/sparen">
      <CategoryIcon icon="piggy" color="gruen" />
      <span className="zeile-text">
        <span className="zeile-titel">Sparen</span>
        <span className="zeile-sub">{open.length === 0 ? 'Spartopf anlegen, zum Beispiel für den Urlaub' : open.length === 1 ? '1 Spartopf' : `${open.length} Spartöpfe`}</span>
      </span>
      {open.length > 0 && <Amount cents={sum(open.map((p) => balanceOn(data, p, today)))} />}
      <ChevronRight size={20} aria-hidden="true" className="blass" />
    </a>
  );
}

/** Was die Vorschau in einem Satz sagt. Leer, wenn es nichts zu sagen gibt. */
function outlook(s: PotState, today: string): string {
  const { pot, missing, reached, active, reachedOn, gap, needed } = s;
  if (pot.closed || pot.goal === null) return '';
  if (reached) return active.length > 0 ? 'Ziel erreicht. Die Rate läuft weiter, bis du sie beendest.' : 'Ziel erreicht.';
  if (pot.until !== null && pot.until < today) return `Der Termin ${formatDate(pot.until)} ist vorbei, es fehlen ${formatEuro(missing)}.`;
  if (pot.until !== null && gap > 0) {
    const date = formatDate(pot.until);
    const short = `Bis ${date} fehlen noch ${formatEuro(gap)}.`;
    if (active.length === 0) {
      const monthly = monthlyNeeded(gap, today, pot.until, dayOf(today));
      return monthly === null ? short : `${short} Das sind ${formatEuro(monthly)} im Monat.`;
    }
    if (needed === null && active.length === 1) return `${short} Bis dahin wird keine Rate mehr fällig.`;
    return needed === null ? short : `${short} Mit ${formatEuro(needed)} je Rate klappt es.`;
  }
  return reachedOn ? `Ziel voraussichtlich am ${formatDate(reachedOn)} erreicht.` : '';
}

/** Abgerundet, damit 100 % erst beim erreichten Ziel stehen. */
const percent = (s: PotState) => (s.pot.goal === null ? 0 : Math.min(100, Math.max(0, Math.floor((s.balance / s.pot.goal) * 100))));

function Progress({ state }: { state: PotState }) {
  return state.pot.goal === null ? null : (
    <span className="budget-balken" aria-hidden="true"><i style={{ width: `${percent(state)}%` }} /></span>
  );
}

export function Savings({ potId }: { potId?: string }) {
  const { data, today, thisMonth } = useApp();
  const [creating, setCreating] = useState(() => potDraft?.potId === null);
  const pot = data.pots.find((p) => p.id === potId);
  if (pot) return <PotPage key={pot.id} pot={pot} />;

  const open = data.pots.filter((p) => !p.closed).map((p) => potState(data, p, today));
  const closed = data.pots.filter((p) => p.closed);
  const { saved } = figures(postenOfMonth(data, thisMonth, today));
  return (
    <>
      <Head title="Sparen" back="#/uebersicht">
        <HeadValue label="Gespart" cents={sum(open.map((s) => s.balance))}
          sub={saved < 0 ? `Diesen Monat ${formatEuro(-saved)} entnommen` : `Diesen Monat ${formatEuro(saved)} fürs Sparen eingeplant`} />
      </Head>
      <main className="inhalt">
        {open.length === 0 && (
          <Empty text="Ein Spartopf sammelt Geld für einen Zweck, zum Beispiel Urlaub oder Notgroschen. Was du hineinlegst, fehlt bei „Noch übrig“, gehört dir aber weiter." />
        )}
        {open.length > 0 && (
          <section className="block">
            <ul className="liste" aria-label="Spartöpfe">
              {open.map((s) => (
                <li key={s.pot.id}>
                  <a className="budget-zeile" href={`#/sparen/${s.pot.id}`}>
                    <CategoryIcon icon={s.pot.icon} color={s.pot.color} />
                    <span className="budget-text">
                      <span className="zeile-titel">{s.pot.name}</span>
                      <span className="budget-rest">
                        <Amount cents={s.balance} />{s.pot.goal !== null && ` von ${formatEuro(s.pot.goal)} (${percent(s)}\u00a0%)`}
                      </span>
                      <Progress state={s} />
                      {outlook(s, today) && <span className="budget-fix">{outlook(s, today)}</span>}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        <button type="button" className="knopf breit" onClick={() => setCreating(true)}><Plus size={19} aria-hidden="true" /> Neuer Spartopf</button>
        {closed.length > 0 && (
          <details className="block beendet">
            <summary>Aufgelöst ({closed.length})</summary>
            <ul className="liste">
              {closed.map((p) => (
                <li key={p.id}>
                  <a className="zeile" href={`#/sparen/${p.id}`}>
                    <CategoryIcon icon={p.icon} color={p.color} />
                    <span className="zeile-text"><span className="zeile-titel">{p.name}</span></span>
                    <ChevronRight size={20} aria-hidden="true" className="blass" />
                  </a>
                </li>
              ))}
            </ul>
          </details>
        )}
      </main>
      {creating && <PotEditor pot={null} onClose={() => setCreating(false)} />}
    </>
  );
}

const SHOWN = 20;

/** Jahreszahlen nur, wo sie nötig sind. */
function ByYear({ posten }: { posten: Posten[] }) {
  const { today } = useApp();
  const years = [...new Set(posten.map((p) => yearOf(p.date)))];
  return years.map((y) => (
    <div key={y}>
      {(years.length > 1 || y !== yearOf(today)) && <h3 className="zwischentitel">{y}</h3>}
      <PostenList posten={posten.filter((p) => yearOf(p.date) === y)} showDate />
    </div>
  ));
}

function PotPage({ pot }: { pot: Pot }) {
  const { data, today, monthStart, thisMonth, edit, save } = useApp();
  const [dialog, setDialog] = useState<'bearbeiten' | 'aufloesen' | 'loeschen' | null>(() => (potDraft?.potId === pot.id ? 'bearbeiten' : null));
  const [all, setAll] = useState(false);
  const state = potState(data, pot, today);
  const rates = ratesOf(data, pot);
  const list = movements(data, pot, today, today);
  const coming = data.entries.some((e) => e.potId === pot.id && e.date > today)
    ? movements(data, pot, '9999-12-31', today).filter((p) => !p.fix && p.date > today) : [];
  const shown = all ? list : list.slice(0, SHOWN);
  const text = outlook(state, today);

  const rateRow = (rule: Rule) => {
    const next = nextDue(rule, addDays(today, 1)); // Die heutige steckt schon im Stand.
    const month = dueMonth(rule, periodOf(next ?? rule.end ?? today, monthStart), monthStart);
    const v = versionFor(rule, month);
    return (
      <li key={rule.id}>
        <button type="button" className="zeile" onClick={() => edit({ mode: 'rule', rule, month })}>
          <span className="zeile-text">
            <span className="zeile-titel">{rule.name === pot.name ? INTERVAL_LABEL[v.interval] : `${rule.name}, ${INTERVAL_LABEL[v.interval]}`}</span>
            <span className="zeile-sub">{next ? `Nächstes Mal am ${formatDate(next)}` : hasEnded(rule, thisMonth, monthStart) || rule.end !== null ? 'Beendet' : 'Keine weitere Fälligkeit'}</span>
          </span>
          <Amount cents={v.amount} className={next ? '' : 'blass'} />
        </button>
      </li>
    );
  };
  const addRate = () => edit({ mode: 'neu', kind: 'ausgabe', fix: true, potId: pot.id });

  return (
    <>
      <Head title={pot.name} back="#/sparen">
        <HeadValue label="Stand heute" cents={state.balance}
          sub={pot.closed ? 'Aufgelöst' : pot.goal === null ? undefined : `von ${formatEuro(pot.goal)}${pot.until ? ` bis ${formatDate(pot.until)}` : ''}`} />
      </Head>
      <main className="inhalt">
        {pot.goal !== null && !pot.closed && (
          <section className="block" aria-label="Fortschritt">
            <p className="zeile-titel">{percent(state)}{'\u00a0%'} gespart</p>
            <Progress state={state} />
            {text && <p className="block-text topf-ausblick">{text}</p>}
          </section>
        )}
        {state.balance < 0 && (
          <p className="hinweis warnung"><PiggyBank size={20} aria-hidden="true" /><span>Der Stand ist negativ. Trage unter „Topf bearbeiten“ ein, wie viel wirklich da ist.</span></p>
        )}
        {!pot.closed && (
          <div className="knopf-reihe">
            <button type="button" className="knopf" onClick={() => edit({ mode: 'neu', kind: 'ausgabe', potId: pot.id })}>Einzahlen</button>
            <button type="button" className="knopf leise" disabled={state.balance <= 0} onClick={() => edit({ mode: 'neu', kind: 'einnahme', potId: pot.id })}>Entnehmen</button>
          </div>
        )}
        {(rates.length > 0 || !pot.closed) && (
          <Section title="Sparrate" action={!pot.closed && rates.length > 0 && state.active.length === 0 && <button type="button" className="text-knopf" onClick={addRate}>Neue Rate</button>}>
            {rates.length > 0 ? <ul className="liste">{rates.map(rateRow)}</ul> : (
              <>
                <p className="block-text">Mit einer festen Rate füllt sich der Topf von selbst.</p>
                <button type="button" className="knopf leise breit" onClick={addRate}>Rate festlegen</button>
              </>
            )}
          </Section>
        )}
        {coming.length > 0 && <Section title="Geplant"><ByYear posten={coming} /></Section>}
        <Section title="Bewegungen">
          {list.length === 0 && <p className="block-text">Noch keine Einzahlungen oder Entnahmen.</p>}
          <ByYear posten={shown} />
          {shown.length < list.length && <button type="button" className="text-knopf" onClick={() => setAll(true)}>Alle {list.length} anzeigen</button>}
          {pot.opening !== 0 && (
            <p className="fussnote">{pot.opening > 0 ? 'Dazu' : 'Abzüglich'} {formatEuro(Math.abs(pot.opening))} aus dem eingetragenen Stand.</p>
          )}
        </Section>
        <div className="stapel">
          <button type="button" className="knopf leise breit" onClick={() => setDialog('bearbeiten')}>Topf bearbeiten</button>
          {pot.closed
            ? <button type="button" className="knopf leise breit" onClick={() => void save({ put: [{ ...pot, closed: false }] }, 'Topf wieder aktiv')}>Wieder verwenden</button>
            : <button type="button" className="knopf leise breit" onClick={() => setDialog('aufloesen')}>Topf auflösen</button>}
          <button type="button" className="knopf leise gefahr-text breit" onClick={() => setDialog('loeschen')}>Topf löschen</button>
        </div>
      </main>
      {dialog === 'bearbeiten' && <PotEditor pot={pot} onClose={() => setDialog(null)} />}
      {dialog === 'aufloesen' && (
        <Confirm title="Topf auflösen?" action="Auflösen" onClose={() => setDialog(null)}
          text={`${state.balance > 0 ? `${formatEuro(state.balance)} gehen heute zurück und erhöhen „Noch übrig“. ` : state.balance < 0 ? 'Der negative Stand wird auf 0 gesetzt. ' : ''}Künftige Raten und Einzahlungen entfallen. Frühere Monate bleiben unverändert.`}
          onConfirm={() => {
            const { put, del } = closePot(data, pot, today, { id: crypto.randomUUID(), createdAt: Date.now() });
            void save({ put, del }, 'Topf aufgelöst').then((ok) => { if (ok) setDialog(null); });
          }} />
      )}
      {dialog === 'loeschen' && (
        <Confirm title="Topf löschen?" action="Löschen" danger onClose={() => setDialog(null)}
          text={list.length + coming.length + rates.length === 0 ? `„${pot.name}“ wird gelöscht.`
            : `„${pot.name}“ verschwindet mit allen Raten, Einzahlungen und Entnahmen. Dadurch ändert sich „Noch übrig“ auch in vergangenen Monaten. Soll die Vergangenheit bleiben, wähle stattdessen „Topf auflösen“.`}
          onConfirm={() => {
            const del = [pot.id, ...rates.map((r) => r.id), ...data.entries.filter((e) => e.potId === pot.id).map((e) => e.id)];
            void save({ del }, 'Topf gelöscht').then((ok) => { if (ok) navigate('sparen'); });
          }} />
      )}
    </>
  );
}

interface PotDraft {
  potId: string | null;
  name: string;
  goal: string;
  until: string;
  rate: string;
  dueDay: number;
  stand: string;
  standTouched: boolean;
  icon: string;
  color: string;
}

/** Angefangene Eingabe. Bleibt im Arbeitsspeicher, falls die App zwischendurch sperrt. */
let potDraft: PotDraft | null = null;

function PotEditor({ pot, onClose: close }: { pot: Pot | null; onClose: () => void }) {
  const { data, today, save } = useApp();
  const balance = pot ? balanceOn(data, pot, today) : 0;
  const unusedColor = COLORS.find(([key]) => !data.pots.some((p) => p.color === key && !p.closed))?.[0] ?? 'gruen';
  const [draft, setDraft] = useState<PotDraft>(() => (potDraft?.potId === (pot?.id ?? null) ? potDraft : {
    potId: pot?.id ?? null, name: pot?.name ?? '', goal: pot?.goal ? formatPlain(pot.goal) : '', until: pot?.until ?? '',
    rate: '', dueDay: dayOf(today), stand: pot ? formatPlain(balance) : '', standTouched: false,
    icon: pot?.icon ?? 'piggy', color: pot?.color ?? unusedColor,
  }));
  const { name, goal, until, rate, dueDay, stand, standTouched, icon, color } = draft;
  const [errors, setErrors] = useState<Partial<Record<'name' | 'goal' | 'until' | 'rate' | 'stand' | 'save', string>>>({});
  const [busy, setBusy] = useState(false);

  const update = (patch: Partial<PotDraft>) => {
    potDraft = { ...draft, ...patch };
    setDraft(potDraft);
    setErrors({});
  };
  const onClose = () => {
    potDraft = null;
    close();
  };
  const goalCents = parseAmount(goal);
  const standCents = pot && !standTouched ? balance : stand.trim() || pot ? parseAmount(stand) : 0;
  const needed = !pot && goalCents && standCents !== null && isDate(until) ? monthlyNeeded(goalCents - standCents, today, until, dueDay) : null;

  const submit = async () => {
    const problems: typeof errors = {};
    const clean = name.trim();
    const wrong = 'Diesen Betrag verstehe ich nicht. Beispiel: 1.500,00';
    const same = (s: string) => s.trim().toLocaleLowerCase('de') === clean.toLocaleLowerCase('de');
    const rateCents: Cent | null = rate.trim() ? parseAmount(rate) : 0;
    if (!clean) problems.name = 'Bitte gib einen Namen ein.';
    else if (data.pots.some((p) => p.id !== pot?.id && same(p.name))) problems.name = 'Diesen Namen gibt es schon.';
    if (goal.trim() && !goalCents) problems.goal = wrong;
    if (until && !isDate(until)) problems.until = 'Bitte wähle ein Datum.';
    else if (until && !goal.trim()) problems.goal = 'Zu einem Termin gehört ein Zielbetrag.';
    else if (until && until !== pot?.until && until <= today) problems.until = 'Der Termin muss in der Zukunft liegen.';
    if (rateCents === null || (rate.trim() && rateCents === 0)) problems.rate = wrong;
    if (standCents === null) problems.stand = stand.trim() ? wrong : 'Bitte gib den Stand ein. Ist der Topf leer, trage 0 ein.';
    setErrors(problems);
    if (Object.keys(problems).length > 0 || standCents === null || rateCents === null || busy) return;

    const now = Date.now();
    const next: Pot = {
      type: 'pot', id: pot?.id ?? crypto.randomUUID(), name: clean, color, icon, goal: goalCents || null, until: until || null,
      // Der Unterschied zum errechneten Stand wird gemerkt, nicht gebucht. „Noch übrig“ bleibt gleich.
      opening: (pot?.opening ?? 0) + standCents - balance,
      closed: pot?.closed ?? false, createdAt: pot?.createdAt ?? now, updatedAt: now,
    };
    const put: Rec[] = [next];
    if (rateCents > 0) {
      const month = monthOf(today);
      const from = dateInMonth(month, dueDay) < today ? addMonths(month, 1) : month;
      put.push({
        type: 'rule', kind: 'fix', id: crypto.randomUUID(), name: clean, start: today, end: null, overrides: {}, potId: next.id,
        createdAt: now, updatedAt: now, versions: [{ from, amount: rateCents, interval: 1, dueDay, anchor: from, categoryId: null }],
      });
    }
    // Raten ohne eigenen Namen heißen wie der Topf.
    if (pot && clean !== pot.name) put.push(...ratesOf(data, pot).filter((r) => r.name === pot.name).map((r) => ({ ...r, name: clean })));
    setBusy(true);
    if (await save({ put }, pot ? 'Topf geändert' : 'Spartopf angelegt')) return onClose();
    setBusy(false);
    setErrors({ save: 'Speichern hat nicht geklappt. Bitte versuche es erneut.' });
  };

  return (
    <Sheet full title={pot ? 'Topf bearbeiten' : 'Neuer Spartopf'} onClose={onClose}
      footer={<>{errors.save && <p className="fehler" role="alert">{errors.save}</p>}<button type="submit" form="topf" className="knopf breit" disabled={busy}>Speichern</button></>}>
      <form id="topf" noValidate autoComplete="off" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label="Name" error={errors.name}>
          {(id, by) => <input id={id} aria-describedby={by} data-autofocus maxLength={40} placeholder="z. B. Urlaub" value={name} onChange={(e) => update({ name: e.target.value })} />}
        </Field>
        <div className="feld-paar">
          <Field label="Ziel in Euro (optional)" error={errors.goal}>
            {(id, by) => <input id={id} aria-describedby={by} inputMode="decimal" maxLength={15} value={goal} onChange={(e) => update({ goal: e.target.value })} />}
          </Field>
          <Field label="Bis wann (optional)" error={errors.until}>
            {(id, by) => <input id={id} aria-describedby={by} type="date" value={until} onChange={(e) => update({ until: e.target.value })} />}
          </Field>
        </div>
        <Field label={pot ? 'Stand heute in Euro' : 'Schon gespart in Euro (optional)'} error={errors.stand}
          hint={pot ? 'Hier berichtigst du den Stand, zum Beispiel nach Zinsen. „Noch übrig“ ändert sich dadurch nicht.' : '„Noch übrig“ ändert sich dadurch nicht.'}>
          {(id, by) => <input id={id} aria-describedby={by} inputMode="decimal" maxLength={15} value={stand} onChange={(e) => update({ stand: e.target.value, standTouched: true })} />}
        </Field>
        {!pot && (
          <>
            <div className="feld-paar">
              <Field label="Rate im Monat (optional)" error={errors.rate}>
                {(id, by) => <input id={id} aria-describedby={by} inputMode="decimal" maxLength={15} value={rate} onChange={(e) => update({ rate: e.target.value })} />}
              </Field>
              <Field label="Fälligkeitstag">
                {(id) => (
                  <select id={id} value={dueDay} onChange={(e) => update({ dueDay: Number(e.target.value) })}>
                    {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}. des Monats</option>)}
                  </select>
                )}
              </Field>
            </div>
            {needed !== null && (
              <p className="feld-hinweis topf-vorschlag">
                <span>Bis {formatDay(until)} {yearOf(until)} brauchst du {formatEuro(needed)} im Monat.</span>
                <button type="button" className="text-knopf" onClick={() => update({ rate: formatPlain(needed) })}>Übernehmen</button>
              </p>
            )}
          </>
        )}
        <h3 className="zwischentitel">Farbe</h3>
        <div className="farben" role="group" aria-label="Farbe">
          {COLORS.map(([key, label]) => (
            <button key={key} type="button" aria-label={label} aria-pressed={key === color} onClick={() => update({ color: key })}><span className="farbfeld" data-farbe={key} /></button>
          ))}
        </div>
        <h3 className="zwischentitel">Symbol</h3>
        <div className="symbole" role="group" aria-label="Symbol">
          {Object.entries(CATEGORY_ICONS).map(([key, [, label]]) => (
            <button key={key} type="button" aria-label={label} aria-pressed={key === icon} onClick={() => update({ icon: key })}><CategoryIcon icon={key} color={key === icon ? color : 'grau'} /></button>
          ))}
        </div>
      </form>
    </Sheet>
  );
}
