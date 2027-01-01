import { CalendarClock, ChartColumn, ChartPie, Plus, ReceiptText, TriangleAlert, Wallet } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Change, Store } from './data/store.ts';
import { STANDARD_SCHEME } from './domain/colors.ts';
import { periodOf } from './domain/dates.ts';
import { monthStartOf } from './domain/posten.ts';
import { fitRule } from './domain/rules.ts';
import type { AppData } from './domain/types.ts';
import { AppContext, type AppContextValue, type EditorTarget, targetFor, useToday } from './state/app.ts';
import { requestPersistence, setScheme, setTheme } from './state/device.ts';
import { useRoute } from './state/router.ts';
import { Editor, hasPendingDraft } from './ui/Editor.tsx';
import { SalaryEditor } from './ui/SalaryEditor.tsx';
import { Expenses } from './views/Expenses.tsx';
import { FixedCosts } from './views/FixedCosts.tsx';
import { Income } from './views/Income.tsx';
import { Lock } from './views/Lock.tsx';
import { Overview } from './views/Overview.tsx';
import { Reports } from './views/Reports.tsx';
import { Savings } from './views/Savings.tsx';
import { Settings } from './views/Settings.tsx';
import { SetupData, SetupVault } from './views/Setup.tsx';
import { Tour } from './views/Tour.tsx';
import { UpdateBanner } from './views/UpdateBanner.tsx';

export function App({ store }: { store: Store }) {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  switch (state.phase) {
    case 'laden': return null;
    case 'neu': return <SetupVault store={store} />;
    case 'gesperrt': return <Lock store={store} />;
    case 'offen': return state.data ? <Unlocked store={store} data={state.data} damaged={state.damaged} /> : null;
  }
}

/** Sperrt nach der eingestellten Zeit im Hintergrund. */
function useAutoLock(lock: () => void, seconds: number): void {
  useEffect(() => {
    let hiddenAt: number | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onChange = () => {
      clearTimeout(timer);
      if (document.hidden) {
        hiddenAt = Date.now();
        timer = setTimeout(lock, seconds * 1000);
      } else if (hiddenAt !== null) {
        // Der Timer kann im Hintergrund stehen bleiben, die Uhrzeit nicht.
        if (Date.now() - hiddenAt >= seconds * 1000) lock();
        hiddenAt = null;
      }
    };
    document.addEventListener('visibilitychange', onChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onChange);
    };
  }, [lock, seconds]);
}

interface Toast {
  id: number;
  message: string;
  undo?: Change;
}

const TABS = [
  ['uebersicht', 'Übersicht', ChartPie],
  ['ausgaben', 'Ausgaben', ReceiptText],
  ['einnahmen', 'Einnahmen', Wallet],
  ['fixkosten', 'Fixkosten', CalendarClock],
  ['berichte', 'Berichte', ChartColumn],
] as const;

function Unlocked({ store, data: stored, damaged }: { store: Store; data: AppData; damaged: number }) {
  const route = useRoute();
  const today = useToday();
  const monthStart = monthStartOf(stored);
  const data = useMemo(() => ({ ...stored, rules: stored.rules.map((r) => fitRule(r, monthStart)) }), [stored, monthStart]);
  const thisMonth = periodOf(today, monthStart);
  const [month, setMonth] = useState(thisMonth);
  // Ein anderer Beginn teilt die Monate neu ein, deshalb zurück zum laufenden.
  const [usedStart, setUsedStart] = useState(monthStart);
  if (usedStart !== monthStart) {
    setUsedStart(monthStart);
    setMonth(thisMonth);
  }
  // Eine beim Sperren unterbrochene Eingabe geht danach weiter.
  const [target, setTarget] = useState<EditorTarget | null>(() => (hasPendingDraft() ? { mode: 'neu', kind: 'ausgabe' } : null));
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const lock = useCallback(() => store.lock(), [store]);
  useAutoLock(lock, data.settings.lockAfter);
  useEffect(() => void requestPersistence(), []);
  useEffect(() => setTheme(data.settings.theme), [data.settings.theme]);
  useEffect(() => setScheme(data.settings.scheme ?? STANDARD_SCHEME), [data.settings.scheme]);

  const show = useCallback((message: string, undo?: Change) => {
    clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, undo });
    toastTimer.current = setTimeout(() => setToast(null), undo ? 8000 : 4000);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const context = useMemo<AppContextValue>(() => ({
    store, data, today, monthStart, thisMonth, month, setMonth, lock,
    save: async (change, message) => {
      try {
        show(message, await store.commit(change));
        return true;
      } catch (error) {
        console.error(error);
        return false;
      }
    },
    notify: show,
    edit: setTarget,
    editPosten: (p) => setTarget(targetFor(p, data)),
  }), [store, data, today, monthStart, thisMonth, month, lock, show]);

  const [page = 'uebersicht', ...rest] = route;
  const section = `${page}/${rest[0] ?? ''}`;
  useEffect(() => void window.scrollTo(0, 0), [section, data.settings.onboarded]);
  if (!data.settings.onboarded) {
    return <AppContext.Provider value={context}><SetupData /></AppContext.Provider>;
  }

  const tab = TABS.some(([key]) => key === page) || page === 'einstellungen' || page === 'sparen' ? page : 'uebersicht';

  return (
    <AppContext.Provider value={context}>
      <div className="app">
        <div className="seite" key={tab}>
          {tab === 'uebersicht' && <Overview />}
          {tab === 'ausgaben' && <Expenses />}
          {tab === 'einnahmen' && <Income tab={rest[0] === 'sonstiges' ? 'sonstiges' : 'gehalt'} />}
          {tab === 'fixkosten' && <FixedCosts />}
          {tab === 'berichte' && <Reports route={rest} />}
          {tab === 'sparen' && <Savings potId={rest[0]} />}
          {tab === 'einstellungen' && <Settings page={rest[0]} />}
          <div className="inhalt meldungen">
            <UpdateBanner />
            {damaged > 0 && (
              <p className="hinweis warnung" role="alert">
                <TriangleAlert size={20} aria-hidden="true" />
                <span><strong>{damaged === 1 ? 'Ein Eintrag ist' : `${damaged} Einträge sind`} nicht lesbar.</strong> Die Summen können deshalb falsch sein. Stelle am besten dein letztes Backup wieder her.</span>
              </p>
            )}
          </div>
        </div>
        {tab !== 'einstellungen' && tab !== 'sparen' && (
          <button type="button" className="plus" aria-label="Neuer Eintrag"
            onClick={() => setTarget({ mode: 'neu', kind: tab === 'einnahmen' ? 'einnahme' : 'ausgabe', fix: tab === 'fixkosten' })}>
            <Plus size={28} aria-hidden="true" />
          </button>
        )}
        <nav className="leiste" aria-label="Hauptbereiche">
          {TABS.map(([key, label, Icon]) => (
            <a key={key} href={`#/${key}`} aria-current={tab === key || (tab === 'sparen' && key === 'uebersicht') ? 'page' : undefined}
              aria-label={key === 'berichte' ? 'Berichte, Zusammenfassungen' : undefined}>
              <Icon size={23} aria-hidden="true" /><span>{label}</span>
            </a>
          ))}
        </nav>
        <div className="toast-platz" role="status">
          {toast && (
            <div className="toast" key={toast.id}>
              <span>{toast.message}</span>
              {toast.undo && (
                <button type="button" onClick={() => {
                  const undo = toast.undo;
                  if (undo) store.commit(undo).then(() => show('Rückgängig gemacht'), () => show('Rückgängig hat nicht geklappt'));
                }}>Rückgängig</button>
              )}
            </div>
          )}
        </div>
      </div>
      {target?.mode === 'gehalt' && <SalaryEditor month={target.month} onClose={() => setTarget(null)} />}
      {target && target.mode !== 'gehalt' && <Editor target={target} onClose={() => setTarget(null)} />}
      {data.settings.tour && !target && <Tour />}
    </AppContext.Provider>
  );
}
