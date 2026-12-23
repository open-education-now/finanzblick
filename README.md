# Finanzblick

Persönliche Finanz-App fürs Handy. Sie zeigt, was vom Monat noch übrig ist, läuft offline und speichert alles verschlüsselt auf dem eigenen Gerät.

**App öffnen:** https://open-education-now.github.io/finanzblick/

## Zielsetzung

Finanzblick beantwortet im Alltag eine Frage: Wie viel Geld habe ich diesen Monat noch?

- **Schnell eintragen:** Betrag und Kategorie genügen.
- **Fixkosten nur einmal erfassen:** Miete, Strom und Verträge zählen danach automatisch mit, sooft sie fällig sind.
- **Verstehen, wohin das Geld geht:** Berichte für Tag, Monat, Jahr oder einen eigenen Zeitraum.
- **Privat bleiben:** kein Konto, kein Server, keine Werbung, kein Tracking. Die Daten verlassen das Gerät nur, wenn du selbst ein Backup oder eine CSV-Datei erstellst.

Die App ist für eine Person gedacht. Sie verbindet sich nicht mit deiner Bank und gleicht keine Daten zwischen Geräten ab.

## Installieren

**iPhone**

1. [Finanzblick](https://open-education-now.github.io/finanzblick/) in Safari öffnen.
2. Auf das Teilen-Symbol tippen. Je nach iOS-Version liegt es hinter den drei Punkten.
3. „Zum Home-Bildschirm“ und „Hinzufügen“ wählen.
4. Die App über das neue Symbol starten und erst dort einrichten. Safari und die installierte App haben getrennte Speicher.

**Android**

1. [Finanzblick](https://open-education-now.github.io/finanzblick/) in Chrome öffnen.
2. „Jetzt installieren“ antippen, oder im Menü mit den drei Punkten „Zum Startbildschirm hinzufügen“.
3. Die App über das neue Symbol starten und einrichten.

Bei der Einrichtung legst du eine PIN fest und bekommst einen Wiederherstellungscode. Danach führt dich ein kurzer Rundgang durch die App.

### Widget für das iPhone

Ein Widget erinnert dich jeden Tag daran, deine Ausgaben einzutragen, und wechselt nach dem ersten Eintrag auf erledigt. Es braucht die kostenlose App [Scriptable](https://apps.apple.com/de/app/scriptable/id1405459188), weil Web-Apps auf dem iPhone kein eigenes Widget anlegen dürfen. Die Anleitung steht in der App unter **Einstellungen → Widget für den Homebildschirm**. Für Android gibt es noch kein Widget.

### Damit nichts verloren geht

- **Wiederherstellungscode und Backup-Passwort aufschreiben.** Ohne PIN, Code und Backup kann niemand die Daten retten.
- **Regelmäßig ein Backup außerhalb des Handys ablegen,** zum Beispiel in iCloud Drive oder Google Drive.
- **Vor dem Löschen der App ein Backup machen.** Mit dem Symbol können auch die Daten verschwinden.
- **Die CSV-Datei ist unverschlüsselt.** Nach Gebrauch löschen.

## Wie die App aufgebaut ist

### Bereiche

| Bereich | Inhalt |
|---|---|
| Übersicht | Was noch übrig ist, Ausgaben nach Kategorie, fällige Fixkosten, letzte Buchungen |
| Ausgaben | Einzelne Ausgaben eines Monats |
| Einnahmen | Gehalt und sonstige Einnahmen |
| Fixkosten | Wiederkehrende Kosten mit Rhythmus und Fälligkeit |
| Berichte | Auswertungen für Tag, Monat, Jahr oder eigenen Zeitraum |
| Einstellungen | Farben, Backup, Kategorien, PIN und Sperre, Widget, CSV-Export |

### Technik

Finanzblick ist eine Web-App (PWA) aus React und TypeScript, gebaut mit Vite. Nach dem ersten Laden funktioniert sie ohne Internet.

| Ordner | Aufgabe |
|---|---|
| `src/domain/` | Rechenlogik: Geld, Datum, Regeln, Auswertung |
| `src/data/` | Verschlüsselung, Datenbank im Browser, Backup, CSV |
| `src/state/` | Navigation, Updates, Geräteeigenschaften |
| `src/ui/`, `src/views/` | Bausteine und Seiten |
| `src/widget/` | Script für das iPhone-Widget |
| `tests/`, `e2e/` | Unit-Tests und Bedientests |

Alle Einträge sind mit einem Schlüssel verschlüsselt, den nur deine PIN oder dein Wiederherstellungscode öffnet. Mehr dazu in [ENTSCHEIDUNGEN.md](ENTSCHEIDUNGEN.md), Regeln für die Entwicklung in [CLAUDE.md](CLAUDE.md).

## Entwickeln

Nötig ist Node.js 24 oder neuer.

```powershell
npm install
```

```powershell
npm run dev
```

Jeder Push auf `main` testet, baut und veröffentlicht die App über GitHub Pages. Installierte Apps melden dann „Neue Version verfügbar“, die Daten bleiben erhalten.

**Die Adresse nicht ändern.** Die Daten hängen am Benutzernamen in der Adresse. Vor einem Umzug ein Backup machen und es danach wiederherstellen.
