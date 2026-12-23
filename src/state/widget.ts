import { useSyncExternalStore } from 'react';
import type { DateStr } from '../domain/types.ts';
import { widgetUrl, type WidgetStatus } from '../domain/widget.ts';
import { readLocal, writeLocal } from './device.ts';

// Gilt nur für dieses Gerät, deshalb nicht in den Einstellungen und nicht im Backup.
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
function write(name: 'widget' | 'widget-tag', value: string): void {
  writeLocal(name, value);
  for (const fn of listeners) fn();
}

const isConnected = () => readLocal('widget') === 'an';
const reportedDay = () => readLocal('widget-tag');

export const useWidgetConnected = (): boolean => useSyncExternalStore(subscribe, isConnected);
/** Letzter Tag, der dem Widget als erledigt gemeldet wurde. */
export const useReportedDay = (): DateStr | null => useSyncExternalStore(subscribe, reportedDay);

export const setWidgetConnected = (on: boolean): void => {
  if (!on) write('widget-tag', '');
  write('widget', on ? 'an' : '');
};

/**
 * Öffnet Scriptable mit dem Status. Ob das klappt, verrät iOS nicht. Als gemeldet gilt
 * der Tag deshalb erst, wenn die App dabei wirklich in den Hintergrund geht.
 */
export function sendToWidget(day: DateStr, status: WidgetStatus): void {
  const onHide = () => {
    if (!document.hidden) return;
    stop();
    write('widget-tag', status === 'erledigt' ? day : '');
  };
  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onHide);
  };
  const timer = setTimeout(stop, 10_000);
  document.addEventListener('visibilitychange', onHide);
  const link = document.createElement('a');
  link.href = widgetUrl(day, status);
  link.click();
}

/** Nach der ersten Ausgabe des Tages. Weitere Ausgaben wechseln die App nicht noch einmal. */
export function reportExpense(day: DateStr): void {
  if (isConnected() && reportedDay() !== day) sendToWidget(day, 'erledigt');
}
