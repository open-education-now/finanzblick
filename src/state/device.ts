import { useEffect, useState } from 'react';
import { STORAGE_PREFIX } from '../config.ts';
import type { Theme } from '../domain/types.ts';

// Nur Bedien-Einstellungen, niemals Finanzdaten.
const storageKey = (name: string) => `${STORAGE_PREFIX}-${name}`;

export function readLocal(name: string): string | null {
  try {
    return localStorage.getItem(storageKey(name));
  } catch {
    return null;
  }
}

export function writeLocal(name: string, value: string): void {
  try {
    localStorage.setItem(storageKey(name), value);
  } catch {
    // Ohne localStorage fehlt nur der Komfort.
  }
}

export function clearLocal(): void {
  for (const name of ['design', 'pin-art']) localStorage.removeItem(storageKey(name));
}

const dark = window.matchMedia('(prefers-color-scheme: dark)');

export function applyTheme(theme: Theme): void {
  const isDark = theme === 'dunkel' || (theme === 'system' && dark.matches);
  document.documentElement.dataset.theme = isDark ? 'dunkel' : 'hell';
}

/** Merkt sich das Design außerhalb des Tresors, damit auch der Sperrbildschirm passt. */
export function setTheme(theme: Theme): void {
  writeLocal('design', theme);
  applyTheme(theme);
}

export function startTheme(): void {
  const saved = () => (readLocal('design') as Theme | null) ?? 'system';
  applyTheme(saved());
  dark.addEventListener('change', () => applyTheme(saved()));
}

export const isIos =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
export const isAndroid = /Android/.test(navigator.userAgent);
export const isStandalone =
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true;
export const isTouch = window.matchMedia('(pointer: coarse)').matches;

export type StorageStatus = 'dauerhaft' | 'begrenzt' | 'unbekannt';

/** Bittet den Browser, die Daten nie von selbst zu löschen. */
export async function requestPersistence(): Promise<StorageStatus> {
  if (!navigator.storage?.persist) return 'unbekannt';
  try {
    return (await navigator.storage.persisted()) || (await navigator.storage.persist()) ? 'dauerhaft' : 'begrenzt';
  } catch {
    return 'unbekannt';
  }
}

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}
let installPrompt: InstallPrompt | null = null;
const promptListeners = new Set<() => void>();
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as InstallPrompt;
  for (const fn of promptListeners) fn();
});

/** Installationsdialog von Chrome, falls der Browser ihn anbietet. */
export function useInstallPrompt(): (() => void) | null {
  const [event, setEvent] = useState(installPrompt);
  useEffect(() => {
    const update = () => setEvent(installPrompt);
    promptListeners.add(update);
    return () => void promptListeners.delete(update);
  }, []);
  return event ? () => void event.prompt() : null;
}
