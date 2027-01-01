# Finanzblick

Persönliche Finanz-App als Offline-PWA. Ein Nutzer, alle Daten verschlüsselt auf dem Gerät, kein Server. Oberfläche, Kommentare und Doku auf Deutsch, Bezeichner im Code auf Englisch.

## Befehle

| Befehl | Zweck |
|---|---|
| `npm run dev` | Entwicklungsserver (ohne Service Worker und ohne CSP) |
| `npm run typecheck` | TypeScript prüfen |
| `npm test` | Unit-Tests (Vitest, wenige Sekunden) |
| `npm run e2e` | Bauen und Bedientests in Chromium und WebKit (Playwright) |
| `npm run build` | Produktionsstand nach `dist/` |
| `node scripts/serve.mjs` | `dist/` wie auf GitHub Pages: http://localhost:4173/mein-repo/ |
| `npm run screenshots` | Bilder aller Ansichten nach `screenshots/`, braucht den laufenden `serve.mjs` |
| `npm run icons` | App-Icons neu erzeugen |

Einmalig für die Bedientests: `npx playwright install chromium webkit`.

## Struktur

- `src/config.ts`: App-Name (einzige Stelle) und Speicherpräfix
- `src/domain/`: reine Rechenlogik ohne React und ohne Datenbank (Geld, Datum, Regeln, Auswertung, Zusammenführen)
- `src/data/`: Verschlüsselung, Datenbank, Tresor, Backup, CSV, Umwandlungen, `store.ts` als einziger Schreibweg
- `src/state/`: Routing, Updates, Geräteeigenschaften, App-Kontext
- `src/ui/`: Bausteine (Formular, Diagramme, Dialoge), `src/views/`: Seiten
- `tests/`: Unit-Tests, `e2e/`: Bedientests (`@nur-chromium` läuft nicht in WebKit)

## Rechenregeln

- Beträge sind ganze Cent, niemals Kommazahlen.
- Datumswerte sind lokale Texte `JJJJ-MM-TT`. Nie über UTC umrechnen (`toISOString` ist tabu).
- Fixkosten und Gehalt werden aus ihrer Regel berechnet, nie als Buchungen kopiert. Abweichungen einzelner Monate stehen in `overrides`.
- Betragsänderungen gelten ab einem Monat (`versions`). Vergangene Monate ändern sich dadurch nie.
- Fixkosten zählen im Monat ihrer Fälligkeit mit vollem Betrag, im laufenden Monat ab dem Ersten; bis zur Fälligkeit „noch offen“.
- Ein Monat beginnt am eingestellten Tag (`settings.monthStart`, 1 bis 28). Für Auswertungen und Budgets immer `periodOf`, `periodStart`, `periodEnd` und `thisMonth` nutzen, nie `monthOf(today)`. Fassungen und Abweichungen einer Regel stehen an ihrem Monat, `shift` sagt, wie weit das Datum davon entfernt liegt. Vom Zeitraum zum Monat der Regel führt `dueMonth`. `Rule.monthStart` ist der Beginn, unter dem die Regel zuletzt geändert wurde. Ein Wechsel schreibt keine Regel um (außer dem mitgenommenen Zahltag), `App.tsx` rechnet alle beim Laden mit `fitRule` um. Budgets tragen den Tag, an dem sie festgelegt wurden (`budgetFor` rechnet ihn in den Zeitraum um).
- Künftige Monate sind „geplant“ und zählen nicht zu den bisherigen Ausgaben.
- Fehlt der Fälligkeitstag im Monat, gilt der letzte Tag.
- Übrig = Einnahmen − Fixkosten des Monats − variable Ausgaben − Gespartes. Darf negativ sein.
- Sparen ist weder Ausgabe noch Einnahme (`PostenKind` `sparen`). Ein Topf (`Pot`) speichert keinen Stand: Stand = `opening` + Raten und Einzahlungen bis heute − Entnahmen (`src/domain/savings.ts`). Raten sind Regeln, Einzahlungen und Entnahmen Einträge, beide mit `potId` und ohne Kategorie. `opening` ändert „Übrig“ nie.
- Budgetrest = Budget des Monats − alle Ausgaben der Kategorie (auch offene Fixkosten), ohne Fixkosten mit ausgeschaltetem `inBudget` (`countsInBudget`). Kein Übertrag, kein Einfluss auf „Übrig“.
- `tests/rechenbeispiel.test.ts` ist die verbindliche Referenz, für Budgets `tests/budget.test.ts`, fürs Sparen `tests/sparen.test.ts`.

## Nicht brechen

- `STORAGE_PREFIX` nie ändern, sonst findet die App vorhandene Daten nicht mehr.
- Alte Backups müssen lesbar bleiben. `tests/fixtures/sicherung-v1.json` ist eingefroren. Neue Datenform (außer Feldern, die fehlen dürfen): `DATA_VERSION` erhöhen und eine Stufe in `migrations.ts` ergänzen, alte Stufen nicht ändern.
- Erst verschlüsselt auf die Platte schreiben, dann den Speicher im Programm ändern. Nichts im Klartext ablegen oder protokollieren.
- Beschädigte Datensätze melden, nie löschen.
- Nummern der Startkategorien in `src/domain/defaults.ts` nie ändern oder neu vergeben. Daran erkennt die App Kategorien aus Backups wieder.
- Farben der Oberfläche stehen in `styles.css` und gespiegelt in `BASE` (`src/domain/colors.ts`), ein Test vergleicht beide. Neue Farben als Variable anlegen, nicht fest eintragen, sonst folgen sie dem Farbschema nicht.
- Keine externen Aufrufe, kein CDN. Die CSP in `vite.config.ts` nicht lockern.
- Nur eigene Caches löschen. Alle Pfade relativ halten (`base: './'`).
- Keine echten Finanzdaten oder Backups ins Repository.
- **Nichts pushen oder veröffentlichen ohne ausdrückliches Okay.** Ein Push auf `main` veröffentlicht die Seite.
