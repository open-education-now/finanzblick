import { useEffect, useState } from 'react';
import { STORAGE_PREFIX } from '../config.ts';
import { isStandard, schemeColors, STANDARD_SCHEME } from '../domain/colors.ts';
import type { Scheme, Theme } from '../domain/types.ts';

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
  for (const name of ['design', 'farben', 'pin-art']) localStorage.removeItem(storageKey(name));
}

const dark = window.matchMedia('(prefers-color-scheme: dark)');

let theme: Theme = 'system';
let scheme: Scheme = STANDARD_SCHEME;

/** Setzt Hell/Dunkel und das Farbschema. Der Standard steht vollständig in styles.css. */
function applyLook(): void {
  const root = document.documentElement;
  const mode = theme === 'dunkel' || (theme === 'system' && dark.matches) ? 'dunkel' : 'hell';
  root.dataset.theme = mode;
  const colors = schemeColors(scheme, mode); // Beide Modi liefern dieselben Namen.
  for (const [name, value] of Object.entries(colors)) {
    if (isStandard(scheme)) root.style.removeProperty(`--${name}`);
    else root.style.setProperty(`--${name}`, value);
  }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', colors.tanne ?? '');
}

/** Merkt sich das Design außerhalb des Tresors, damit auch der Sperrbildschirm passt. */
export function setTheme(next: Theme): void {
  theme = next;
  writeLocal('design', next);
  applyLook();
}

/** Zeigt ein Farbschema sofort an, ohne es zu speichern. */
export function previewScheme(next: Scheme): void {
  scheme = next;
  applyLook();
}

export function setScheme(next: Scheme): void {
  writeLocal('farben', `${next.hue}-${next.pair}`);
  previewScheme(next);
}

export function startTheme(): void {
  // Reste des entfernten iPhone-Widgets aufräumen.
  try {
    for (const name of ['widget', 'widget-tag']) localStorage.removeItem(storageKey(name));
  } catch {
    // Ohne localStorage gibt es nichts aufzuräumen.
  }
  theme = (readLocal('design') as Theme | null) ?? 'system';
  const [, hue, pair] = /^(\d{1,3})-(ton|komplementaer)$/.exec(readLocal('farben') ?? '') ?? [];
  if (hue && pair) scheme = { hue: Number(hue) % 360, pair: pair as Scheme['pair'] };
  applyLook();
  dark.addEventListener('change', applyLook);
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
