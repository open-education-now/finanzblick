import '@fontsource-variable/figtree/wght.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { Store } from './data/store.ts';
import { startTheme } from './state/device.ts';
import { registerServiceWorker } from './state/update.ts';

startTheme();
const root = document.getElementById('root')!;

function fail(text: string): void {
  root.className = 'startfehler';
  root.textContent = text;
}

if (!globalThis.crypto?.subtle || !globalThis.indexedDB) {
  fail('Dieser Browser kann die Daten nicht sicher speichern. Bitte öffne die App über https in einem aktuellen Safari oder Chrome.');
} else {
  const store = new Store();
  createRoot(root).render(<StrictMode><App store={store} /></StrictMode>);
  store.start().catch(() => fail('Der Speicher lässt sich nicht öffnen. Ist der private Modus aktiv oder der Gerätespeicher voll?'));
}
void registerServiceWorker();
