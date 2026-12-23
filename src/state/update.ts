import { useSyncExternalStore } from 'react';

let waiting: ServiceWorker | null = null;
let requested = false;
const listeners = new Set<() => void>();

function announce(worker: ServiceWorker | null): void {
  waiting = worker;
  for (const fn of listeners) fn();
}

/** Meldet den Service Worker nur für den eigenen Pfad an. */
export async function registerServiceWorker(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Nur neu laden, wenn genau dieses Fenster das Update angefordert hat.
    if (requested) window.location.reload();
  });
  try {
    const registration = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    const check = () => {
      if (registration.waiting && navigator.serviceWorker.controller) announce(registration.waiting);
    };
    check();
    registration.addEventListener('updatefound', () => {
      registration.installing?.addEventListener('statechange', check);
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && navigator.onLine) registration.update().catch(() => undefined);
    });
  } catch (error) {
    console.error('Offline-Funktion nicht verfügbar', error);
  }
}

/** `true`, sobald eine neue Version bereitliegt. Geladen wird sie erst auf Knopfdruck. */
export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => waiting !== null,
  );
}

export function applyUpdate(): void {
  requested = true;
  waiting?.postMessage({ type: 'SKIP_WAITING' });
}
