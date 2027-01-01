import { type FocusEvent, useMemo, useRef, useState } from 'react';
import type { Change } from '../data/store.ts';
import { budgetFor, budgetState } from '../domain/budget.ts';
import { CATEGORY_HINTS } from '../domain/defaults.ts';
import {
  addMonths, dateInMonth, dayOf, firstDay, formatDate, formatMonth, isDate, monthIndex, monthOf, periodOf, periodStart,
 } from '../domain/dates.ts';
import { formatEuro, formatPlain, parseAmount } from '../domain/money.ts';
import { postenOfMonth } from '../domain/posten.ts';
import {
  anchorOptions, countsInBudget, changeOnly, clearOverride, dayInPeriod, dueDate, editFrom, endBefore, INTERVAL_LABEL, INTERVALS, nextDue, firstMonth, occurrence, periodOfDue,
  removeVersion, skipMonth, versionFor, withStart,
} from '../domain/rules.ts';
import type { AppData, Category, Entry, Interval, Kind, MonthStr, Rule, RuleTerms } from '../domain/types.ts';
import { type EditorTarget, useApp } from '../state/app.ts';
import { isTouch } from '../state/device.ts';
import { BudgetHint } from './Budget.tsx';
import { CategoryIcon } from './icons.tsx';
import { Keypad, useReplace } from './Keypad.tsx';
import { withdrawable } from '../domain/savings.ts';
import { Amount, Field, Segmented } from './parts.tsx';
import { Confirm, Sheet } from './Sheet.tsx';

type Target = Exclude<EditorTarget, { mode: 'gehalt' }>;

interface Draft {
  kind: Kind;
  fix: boolean;
  /** Hat die Person selbst zwischen einmalig und fix gewählt? */
  fixTouched: boolean;
  intervalTouched: boolean;
  amount: string;
  categoryId: string | null;
  date: string;
  note: string;
  interval: Interval;
  start: string;
  end: string;
  dueDay: number;
  anchor: MonthStr;
  /** Gehört zu einem Spartopf: Einzahlung, Entnahme oder Rate. */
  potId?: string;
  /** `null`: nicht selbst gewählt, dann entscheidet der Rhythmus. */
  inBudget: boolean | null;
}

/** Angefangener neuer Eintrag. Bleibt im Arbeitsspeicher, falls die App zwischendurch sperrt. */
let pendingDraft: Draft | null = null;
export const hasPendingDraft = () => pendingDraft !== null;

const newId = () => crypto.randomUUID();
const amountText = (cents: number) => formatPlain(cents);

/** Zuletzt genutzte Kategorien zuerst, danach die eigene Reihenfolge. */
function sortedCategories(data: AppData, keep: string | null): Category[] {
  const last = new Map<string, number>();
  for (const e of data.entries) {
    if (e.categoryId) last.set(e.categoryId, Math.max(last.get(e.categoryId) ?? 0, e.createdAt));
  }
  return data.categories
    .filter((c) => !c.archived || c.id === keep)
    .sort((a, b) => (last.get(b.id) ?? 0) - (last.get(a.id) ?? 0) || a.order - b.order);
}

function initialDraft(target: Target, month: MonthStr, monthStart: number, today: string): Draft {
  const base: Draft = {
    kind: 'ausgabe', fix: false, fixTouched: false, intervalTouched: false, amount: '', categoryId: null, date: today, note: '',
    interval: 1, start: target.mode === 'neu' ? periodStart(month, monthStart) : firstDay(month), end: '', dueDay: 1, anchor: month, inBudget: null,
  };
  if (target.mode === 'neu') {
    return pendingDraft ?? {
      ...base, kind: target.kind, potId: target.potId, fix: target.fix ?? false, fixTouched: target.fix ?? false, date: target.date ?? today,
      // Eine Sparrate beginnt heute. Rückwirkend stünde Geld im Topf, das niemand zurückgelegt hat.
      ...(target.potId !== undefined && { start: today, dueDay: dayOf(today) }),
    };
  }
  if (target.mode === 'entry') {
    const e = target.entry;
    return {
      ...base, kind: e.kind, potId: e.potId, fixTouched: true, amount: amountText(e.amount), categoryId: e.categoryId, date: e.date,
      note: e.note, start: firstDay(monthOf(e.date)), anchor: monthOf(e.date), dueDay: Number(e.date.slice(8)),
    };
  }
  const v = versionFor(target.rule, month);
  return {
    ...base, potId: target.rule.potId, fix: true, fixTouched: true, intervalTouched: true, amount: amountText(occurrence(target.rule, month)?.amount ?? v.amount),
    categoryId: v.categoryId, date: occurrence(target.rule, month)?.date ?? today, note: target.rule.name,
    interval: v.interval, start: target.rule.start, end: target.rule.end ?? '', dueDay: v.dueDay,
    anchor: anchorOptions(month, v.interval).find((m) => (monthIndex(m) - monthIndex(v.anchor)) % v.interval === 0) ?? v.anchor,
    inBudget: v.inBudget ?? null,
  };
}

/** Monat, auf den sich eine Änderung bezieht: der angezeigte, aber innerhalb der Laufzeit. */
function scopeMonth(rule: Rule, month: MonthStr): MonthStr {
  const last = rule.end === null ? month : addMonths(monthOf(rule.end), -(versionFor(rule, month).shift ?? 0));
  if (month > last) return last;
  return month < firstMonth(rule) ? firstMonth(rule) : month;
}

export function Editor({ target, onClose }: { target: Target; onClose: () => void }) {
  const { data, today, monthStart, thisMonth, month: viewMonth, save } = useApp();
  const rule = target.mode === 'rule' ? target.rule : null;
  const entry = target.mode === 'entry' ? target.entry : null;
  const month = target.mode === 'rule' ? scopeMonth(target.rule, target.month) : viewMonth;

  /** Fälligkeiten heißen nach dem Monat, für den sie zählen. */
  const nameOf = (m: MonthStr) => formatMonth(rule ? periodOfDue(rule, m, monthStart) : m);

  const [draft, setDraft] = useState(() => initialDraft(target, month, monthStart, today));
  const [errors, setErrors] = useState<Partial<Record<'amount' | 'category' | 'date' | 'end' | 'save', string>>>({});
  const [keypad, setKeypad] = useState(isTouch);
  const [askScope, setAskScope] = useState<Partial<RuleTerms> | null>(null);
  const [confirm, setConfirm] = useState<'beenden' | 'loeschen' | null>(null);
  const [busy, setBusy] = useState(false);
  const { replace, typed, field } = useReplace(entry !== null || rule !== null);
  const amountRef = useRef<HTMLInputElement>(null);
  const categories = useMemo(() => sortedCategories(data, draft.categoryId), [data]); // Reihenfolge bleibt während der Eingabe stabil

  const update = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    setErrors({});
    if (target.mode === 'neu') pendingDraft = next;
  };
  const changeAmount = (amount: string) => {
    typed();
    update({ amount });
  };
  const close = () => {
    pendingDraft = null;
    onClose();
  };
  const store = async (change: Change, message: string) => {
    if (busy) return;
    setBusy(true);
    if (await save(change, message)) close();
    else {
      setBusy(false);
      setErrors({ save: 'Speichern hat nicht geklappt. Deine Eingabe ist noch da, bitte versuche es erneut.' });
    }
  };

  const income = draft.kind === 'einnahme';
  const isFix = draft.fix && !income;
  const category = data.categories.find((c) => c.id === draft.categoryId);
  const { potId } = draft;
  const pot = potId === undefined ? undefined : data.pots.find((p) => p.id === potId);
  const saving = potId !== undefined;
  const fixName = saving ? 'Sparrate' : 'Fixkosten';
  const entryName = saving ? (income ? 'Entnahme' : 'Einzahlung') : income ? 'Einnahme' : 'Ausgabe';
  const name = draft.note.trim() || pot?.name || category?.name || fixName;

  // Bei seltenerem Rhythmus: Monate, in denen die Regel fällig sein kann.
  const firstDue = (start: string) => (dateInMonth(monthOf(start), draft.dueDay) < start ? addMonths(monthOf(start), 1) : monthOf(start));
  const anchors = anchorOptions(rule ? month : isDate(draft.start) ? firstDue(draft.start) : month, draft.interval);
  // Angezeigt wird der Kalendermonat, in dem die Zahlung mit dem gewählten Tag wirklich liegt.
  const anchorShift = rule ? monthIndex(monthOf(dayInPeriod(periodOfDue(rule, month, monthStart), draft.dueDay, monthStart))) - monthIndex(month) : 0;
  const anchor = anchors.includes(draft.anchor) ? draft.anchor : (anchors[0] ?? month);

  /** Regel aus dem Formular, für neue Fixkosten und die Vorschau. */
  const buildRule = (amount: number): Rule => {
    const from = firstDue(draft.start);
    return {
      type: 'rule', kind: 'fix', id: newId(), name, start: draft.start, end: draft.end || null, overrides: {},
      createdAt: Date.now(), updatedAt: Date.now(), ...(saving && { potId }),
      versions: [{ from, amount, interval: draft.interval, dueDay: draft.dueDay, anchor, categoryId: draft.categoryId, ...(draft.inBudget !== null && { inBudget: draft.inBudget }) }],
    };
  };

  const pickCategory = (c: Category) => {
    const patch: Partial<Draft> = { categoryId: c.id };
    if (!draft.fixTouched) patch.fix = c.preset === 'fix';
    if (!draft.intervalTouched) patch.interval = c.presetInterval;
    update(patch);
  };

  const submit = () => {
    const amount = parseAmount(draft.amount);
    const problems: typeof errors = {};
    if (amount === null) problems.amount = draft.amount.trim() ? 'Diesen Betrag verstehe ich nicht. Beispiel: 12,50' : 'Bitte gib einen Betrag ein.';
    else if (amount === 0) problems.amount = 'Der Betrag muss größer als 0 sein.';
    if (!income && !saving && !draft.categoryId) problems.category = 'Bitte wähle eine Kategorie.';
    if (!isDate(isFix ? draft.start : draft.date)) problems.date = 'Bitte wähle ein Datum.';
    if (isFix && draft.end && (!isDate(draft.end) || draft.end < draft.start)) problems.end = 'Das Ende liegt vor dem Beginn.';
    if (pot && income && amount && !problems.date) {
      const most = withdrawable(data, pot, draft.date, today, entry?.id);
      if (draft.date > today) problems.date = 'Eine Entnahme geht höchstens bis heute.';
      else if (amount > most) {
        problems.amount = draft.date < today ? `Seit diesem Tag waren höchstens ${formatEuro(most)} frei.` : `Im Topf sind nur ${formatEuro(most)}.`;
      }
    }
    setErrors(problems);
    if (Object.keys(problems).length > 0 || amount === null) {
      if (problems.amount) amountRef.current?.focus();
      return;
    }

    if (isFix && rule) return submitRuleChange(rule, amount);
    if (isFix) {
      return void store(
        { put: [buildRule(amount)], del: entry ? [entry.id] : [] },
        entry ? 'In Fixkosten umgewandelt' : `${fixName} gespeichert`,
      );
    }
    const saved: Entry = {
      type: 'entry', id: entry?.id ?? newId(), kind: draft.kind, amount, date: draft.date,
      categoryId: income || saving ? null : draft.categoryId, note: draft.note.trim(), ...(saving && { potId }),
      createdAt: entry?.createdAt ?? Date.now(), updatedAt: Date.now(),
    };
    if (rule) {
      // Fixkosten werden zur einmaligen Ausgabe; frühere Monate bleiben stehen.
      const ended = endBefore(rule, month);
      const note = saved.note === category?.name ? '' : saved.note;
      return void store({ put: [{ ...saved, note }, ...(ended ? [ended] : [])], del: ended ? [] : [rule.id] }, 'In einmalige Ausgabe umgewandelt');
    }
    void store({ put: [saved] }, entry ? `${entryName} geändert` : `${entryName} gespeichert: ${formatEuro(amount)}`);
  };

  /** Name und Laufzeit, die für die ganze Regel gelten. */
  const withFrame = (r: Rule): Rule => ({ ...withStart(r, draft.start), name, end: draft.end || null });

  const submitRuleChange = (r: Rule, amount: number) => {
    const old = versionFor(r, month);
    const patch: Partial<RuleTerms> = {};
    if (amount !== (occurrence(r, month)?.amount ?? old.amount)) patch.amount = amount;
    if (draft.categoryId !== old.categoryId) patch.categoryId = draft.categoryId;
    if (draft.dueDay !== old.dueDay) patch.dueDay = draft.dueDay;
    const samePhase = (monthIndex(anchor) - monthIndex(old.anchor)) % draft.interval === 0;
    if (draft.interval !== old.interval || !samePhase) {
      patch.interval = draft.interval;
      patch.anchor = anchor;
    }
    if (draft.inBudget !== null && draft.inBudget !== old.inBudget) patch.inBudget = draft.inBudget;
    if (Object.keys(patch).length === 0) void store({ put: [withFrame(r)] }, `${fixName} geändert`);
    else setAskScope(patch);
  };

  const onFocus = (e: FocusEvent) => {
    if (!isTouch) return;
    if (e.target === amountRef.current) setKeypad(true);
    // Der Schalter braucht keine Tastatur. Klappte hier etwas ein, rutschte er unter dem Finger weg.
    else if (e.target instanceof HTMLInputElement && e.target.type === 'checkbox') return;
    else if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) setKeypad(false);
  };

  if (rule && askScope) {
    const onlyAmount = Object.keys(askScope).length === 1 && askScope.amount !== undefined;
    const due = dueDate(rule, month) !== null;
    const past = periodOfDue(rule, month, monthStart) < thisMonth;
    return (
      <Sheet title="Ab wann gilt die Änderung?" onClose={() => setAskScope(null)}>
        <div className="stapel">
          <button type="button" className="auswahl" disabled={busy || !onlyAmount || !due}
            onClick={() => void store({ put: [changeOnly(withFrame(rule), month, askScope.amount ?? 0)] }, `Nur ${nameOf(month)} geändert`)}>
            <strong>Nur dieser Monat</strong>
            <span>
              {!onlyAmount ? 'Geht nur, wenn sich allein der Betrag ändert.'
                : !due ? `Im ${nameOf(month)} ist nichts fällig.`
                  : `Gilt nur im ${nameOf(month)}, danach wieder wie bisher.`}
            </span>
          </button>
          <button type="button" className="auswahl" disabled={busy}
            onClick={() => void store({ put: [{ ...editFrom(rule, month, monthStart, askScope, { start: draft.start, end: draft.end || null }), name }] }, `Ab ${nameOf(month)} geändert`)}>
            <strong>Ab diesem Monat</strong>
            <span>
              Gilt ab {nameOf(month)}. Frühere Monate bleiben unverändert.
              {past && ' Achtung: Das ändert auch die Monate von dort bis heute.'}
            </span>
          </button>
          {errors.save && <p className="fehler" role="alert">{errors.save}</p>}
        </div>
      </Sheet>
    );
  }

  const title = target.mode === 'neu'
    ? (saving ? (isFix ? 'Neue Sparrate' : entryName) : 'Neuer Eintrag')
    : `${isFix ? fixName : entryName} bearbeiten`;
  const parsed = parseAmount(draft.amount);
  // Nur bei einmaligen Ausgaben. Die bearbeitete Buchung selbst zählt nicht doppelt.
  const budgetMonth = !income && !isFix && !rule && isDate(draft.date) ? periodOf(draft.date, monthStart) : null;
  const budget = category && budgetMonth ? budgetFor(category, budgetMonth, monthStart) : null;
  const budgetHint = category && budgetMonth && budget !== null && (
    <BudgetHint id="budget-hinweis" amount={parsed ?? 0} month={budgetMonth}
      state={budgetState(category, budget, postenOfMonth(data, budgetMonth, today).filter((p) => !entry || p.entryId !== entry.id))} />
  );
  const inBudget = countsInBudget({ interval: draft.interval, inBudget: draft.inBudget ?? undefined });
  const preview = isFix && isDate(draft.start) ? nextDue(buildRule(parsed ?? 0), today) : null;

  return (
    <Sheet
      full
      title={title}
      onClose={close}
      footer={
        <>
          {errors.save && <p className="fehler" role="alert">{errors.save}</p>}
          {budgetHint}
          {keypad && <Keypad value={replace ? '' : draft.amount} onChange={changeAmount} />}
          <button type="submit" form="eintrag" className="knopf breit" disabled={busy}>Speichern</button>
        </>
      }
    >
      <form
        id="eintrag"
        noValidate
        autoComplete="off"
        onFocus={onFocus}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {saving && <p className="feld-hinweis mittig">Spartopf „{pot?.name ?? 'Gelöscht'}“</p>}
        {target.mode === 'neu' && !saving && (
          <Segmented label="Art" value={draft.kind} onChange={(kind) => update({ kind })}
            options={[['ausgabe', 'Ausgabe'], ['einnahme', 'Einnahme']]} />
        )}

        <div className="betrag-feld">
          <label htmlFor="betrag" className="nur-vorlesen">Betrag in Euro</label>
          <input
            ref={amountRef} id="betrag" data-autofocus inputMode={isTouch ? 'none' : 'decimal'} placeholder="0,00"
            value={draft.amount} onChange={(e) => changeAmount(e.target.value)} {...field}
            aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount ? 'betrag-fehler' : budgetHint ? 'budget-hinweis' : undefined}
          />
          <span aria-hidden="true">€</span>
        </div>
        {errors.amount && <p id="betrag-fehler" className="fehler mittig" role="alert">{errors.amount}</p>}

        {!income && !saving && (
          <fieldset className="kategorien">
            <legend className="nur-vorlesen">Kategorie</legend>
            {errors.category && <p className="fehler" role="alert">{errors.category}</p>}
            <div className="kategorie-raster">
              {categories.map((c) => (
                <button key={c.id} type="button" className="kategorie" aria-pressed={c.id === draft.categoryId} onClick={() => pickCategory(c)}>
                  <CategoryIcon icon={c.icon} color={c.color} />
                  <span>{c.name}</span>
                </button>
              ))}
            </div>
            {draft.categoryId && CATEGORY_HINTS[draft.categoryId] && <p className="feld-hinweis">{CATEGORY_HINTS[draft.categoryId]}</p>}
          </fieldset>
        )}

        {!income && !saving && (
          <Segmented label="Einmalig oder Fixkosten" value={isFix ? 'fix' : 'einmalig'}
            onChange={(v) => update({ fix: v === 'fix', fixTouched: true })}
            options={[['einmalig', 'Einmalig'], ['fix', 'Fixkosten']]} />
        )}
        {rule && !isFix && (
          <p className="feld-hinweis">Beim Speichern enden die Fixkosten vor {nameOf(month)}. Für diesen Monat entsteht eine einmalige Ausgabe.</p>
        )}

        {!isFix && (
          <div className="feld-paar">
            <Field label="Datum" error={errors.date}>
              {(id) => <input id={id} type="date" value={draft.date} onChange={(e) => update({ date: e.target.value })} />}
            </Field>
            <Field label={income && !saving ? 'Bezeichnung (optional)' : 'Notiz (optional)'}>
              {(id) => <input id={id} type="text" maxLength={120} value={draft.note} onChange={(e) => update({ note: e.target.value })} />}
            </Field>
          </div>
        )}
        {saving && !isFix && (
          <p className="feld-hinweis">
            {income
              ? 'Erhöht „Noch übrig“. Hast du damit etwas bezahlt, trage die Ausgabe zusätzlich ein.'
              : 'Erhöht den Stand des Topfs und verringert „Noch übrig“.'}
          </p>
        )}

        {isFix && (
          <>
            <Field label="Bezeichnung">
              {(id) => <input id={id} type="text" maxLength={120} placeholder={pot?.name ?? category?.name ?? 'z. B. Handyvertrag'} value={draft.note} onChange={(e) => update({ note: e.target.value })} />}
            </Field>
            <div className="feld-paar">
              <Field label="Rhythmus">
                {(id) => (
                  <select id={id} value={draft.interval} onChange={(e) => update({ interval: Number(e.target.value) as Interval, intervalTouched: true })}>
                    {INTERVALS.map((i) => <option key={i} value={i}>{INTERVAL_LABEL[i]}</option>)}
                  </select>
                )}
              </Field>
              <Field label="Fälligkeitstag">
                {(id) => (
                  <select id={id} value={draft.dueDay} onChange={(e) => update({ dueDay: Number(e.target.value) })}>
                    {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}. des Monats</option>)}
                  </select>
                )}
              </Field>
            </div>
            {draft.interval > 1 && (
              <Field label={rule ? 'Fällig im' : 'Erstmals fällig im'} hint={`Danach ${INTERVAL_LABEL[draft.interval]}.`}>
                {(id) => {
                  return (
                    <select id={id} value={anchor} onChange={(e) => update({ anchor: e.target.value })}>
                      {anchors.map((m) => <option key={m} value={m}>{formatMonth(addMonths(m, anchorShift))}</option>)}
                    </select>
                  );
                }}
              </Field>
            )}
            <div className="feld-paar">
              <Field label="Beginn" error={errors.date} hint={rule && draft.start !== rule.start ? 'Ein neuer Beginn gilt auch rückwirkend.' : undefined}>
                {(id) => <input id={id} type="date" value={draft.start} onChange={(e) => update({ start: e.target.value })} />}
              </Field>
              <Field label="Ende (optional)" error={errors.end}>
                {(id) => <input id={id} type="date" value={draft.end} onChange={(e) => update({ end: e.target.value })} />}
              </Field>
            </div>
            {!saving && <label className="haken">
              <input type="checkbox" checked={inBudget} aria-describedby="im-budget" onChange={(e) => update({ inBudget: e.target.checked })} /> Ins Monatsbudget einrechnen
            </label>}
            {!saving && <p id="im-budget" className="feld-hinweis">
              {inBudget ? 'Zählt mit, falls die Kategorie ein Budget hat.' : 'Belastet das Budget der Kategorie nicht. „Noch übrig“ sinkt trotzdem.'}
            </p>}
            {!rule && preview && <p className="feld-hinweis">Nächste Fälligkeit: {formatDate(preview)}</p>}
          </>
        )}
      </form>

      {rule && isFix && (
        <RuleActions rule={rule} month={month} nameOf={nameOf} isPlanned={(m) => periodOfDue(rule, m, monthStart) > thisMonth} onStore={store} onConfirm={setConfirm} />
      )}
      {entry && (
        <button type="button" className="knopf leise gefahr-text breit" disabled={busy}
          onClick={() => void store({ del: [entry.id] }, `${entryName} gelöscht`)}>
          {entryName} löschen
        </button>
      )}
      {rule && confirm === 'beenden' && (
        <Confirm title={`${fixName} beenden?`} action="Beenden" onClose={() => setConfirm(null)}
          text={`„${rule.name}“ zählt ab ${nameOf(month)} nicht mehr. Frühere Monate bleiben unverändert.`}
          onConfirm={() => {
            const ended = endBefore(rule, month);
            void store(ended ? { put: [ended] } : { del: [rule.id] }, `${fixName} beendet`);
          }} />
      )}
      {rule && confirm === 'loeschen' && (
        <Confirm title="Komplett löschen?" action="Löschen" danger onClose={() => setConfirm(null)}
          text={`„${rule.name}“ verschwindet auch aus allen vergangenen Monaten.${saving ? ' Der Stand des Topfs sinkt entsprechend.' : ''} Soll die Vergangenheit bleiben, wähle stattdessen „Beenden“.`}
          onConfirm={() => void store({ del: [rule.id] }, `${fixName} gelöscht`)} />
      )}
    </Sheet>
  );
}

function RuleActions({ rule, month, nameOf, isPlanned, onStore, onConfirm }: {
  rule: Rule; month: MonthStr; nameOf: (m: MonthStr) => string; isPlanned: (m: MonthStr) => boolean;
  onStore: (c: Change, message: string) => Promise<void>;
  onConfirm: (what: 'beenden' | 'loeschen') => void;
}) {
  const override = rule.overrides[month];
  return (
    <div className="regel-extras">
      <h3 className="zwischentitel">Betragsverlauf</h3>
      <ul className="verlauf">
        {rule.versions.map((v) => (
          <li key={v.from}>
            <span>ab {nameOf(v.from)}</span>
            <Amount cents={v.amount} />
            {isPlanned(v.from) && rule.versions.length > 1 && v !== rule.versions[0] && (
              <button type="button" className="text-knopf" onClick={() => void onStore({ put: [removeVersion(rule, v.from)] }, 'Geplante Änderung entfernt')}>
                Entfernen
              </button>
            )}
          </li>
        ))}
        {Object.entries(rule.overrides).sort(([a], [b]) => (a < b ? -1 : 1)).map(([m, o]) => (
          <li key={m}>
            <span>nur {nameOf(m)}</span>
            {o.skipped ? <span>ausgesetzt</span> : <Amount cents={o.amount ?? 0} />}
            {m !== month && (
              <button type="button" className="text-knopf" aria-label={`Abweichung im ${nameOf(m)} entfernen`} onClick={() => void onStore({ put: [clearOverride(rule, m)] }, 'Abweichung entfernt')}>
                Entfernen
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="stapel">
        {override ? (
          <button type="button" className="knopf leise" onClick={() => void onStore({ put: [clearOverride(rule, month)] }, 'Abweichung entfernt')}>
            Abweichung im {nameOf(month)} entfernen
          </button>
        ) : dueDate(rule, month) && (
          <button type="button" className="knopf leise" onClick={() => void onStore({ put: [skipMonth(rule, month)] }, `Im ${nameOf(month)} ausgesetzt`)}>
            Im {nameOf(month)} aussetzen
          </button>
        )}
        <button type="button" className="knopf leise" onClick={() => onConfirm('beenden')}>Ab {nameOf(month)} beenden</button>
        <button type="button" className="knopf leise gefahr-text" onClick={() => onConfirm('loeschen')}>Komplett löschen</button>
      </div>
    </div>
  );
}
