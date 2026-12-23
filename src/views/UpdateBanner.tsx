import { RefreshCw } from 'lucide-react';
import { applyUpdate, useUpdateReady } from '../state/update.ts';

/** Lädt nie von selbst neu. Offene Formulare liegen darüber und bleiben ungestört. */
export function UpdateBanner() {
  if (!useUpdateReady()) return null;
  return (
    <div className="hinweis" role="status">
      <RefreshCw size={20} aria-hidden="true" />
      <span><strong>Neue Version verfügbar</strong> Deine Daten bleiben erhalten. Danach entsperrst du die App neu.</span>
      <button type="button" className="knopf klein" onClick={applyUpdate}>Aktualisieren</button>
    </div>
  );
}
