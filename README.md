# Finanzblick

Persönliche Finanz-App fürs Handy. Läuft offline, speichert verschlüsselt und nur auf dem Gerät.

- [CLAUDE.md](CLAUDE.md): Befehle, Aufbau, Rechenregeln
- [ENTSCHEIDUNGEN.md](ENTSCHEIDUNGEN.md): was warum so gebaut ist

## Lokal starten

Node.js 24 oder neuer.

```powershell
npm install
```

```powershell
npm run dev
```

## Auf GitHub Pages veröffentlichen

Der Programmcode ist danach öffentlich, deine Daten nicht: Sie liegen nur auf deinem Handy. Bei einem kostenlosen GitHub-Konto muss das Repository öffentlich sein.

1. Auf GitHub ein neues, leeres Repository anlegen, ohne README und ohne `.gitignore`.
2. Dort unter **Settings → Pages → Source** den Eintrag **GitHub Actions** wählen.
3. Im Projektordner das Repository verbinden. `NAME` und `REPO` ersetzen:

   ```powershell
   git remote add origin https://github.com/NAME/REPO.git
   ```

4. Hochladen. Das veröffentlicht die App:

   ```powershell
   git push -u origin main
   ```

5. Unter **Actions** warten, bis der Lauf grün ist. Die Adresse ist `https://NAME.github.io/REPO/`.

Jeder weitere Push auf `main` veröffentlicht eine neue Version. Die App meldet sie mit „Neue Version verfügbar“, deine Daten bleiben erhalten.

**Adresse nicht mehr ändern.** Die Daten hängen am Benutzernamen in der Adresse. Vor einem Umzug ein Backup machen und es danach wiederherstellen.

## Auf dem Handy installieren

**iPhone**

1. Die Adresse in Safari öffnen.
2. Auf das Teilen-Symbol tippen. Je nach iOS-Version liegt es hinter den drei Punkten.
3. „Zum Home-Bildschirm“ und „Hinzufügen“ wählen.
4. Die App über das neue Symbol starten und erst dort einrichten. Safari und die installierte App haben getrennte Speicher.

**Android**

1. Die Adresse in Chrome öffnen.
2. „Jetzt installieren“ antippen, oder im Menü mit den drei Punkten „Zum Startbildschirm hinzufügen“.
3. Die App über das neue Symbol starten und einrichten.

## Wichtig

- **Wiederherstellungscode und Backup-Passwort aufschreiben.** Ohne PIN, Code und Backup kann niemand die Daten retten.
- **Regelmäßig ein Backup außerhalb des Handys ablegen,** zum Beispiel in iCloud Drive oder Google Drive.
- **Vor dem Löschen der App ein Backup machen.** Mit dem Symbol können auch die Daten verschwinden.
- **Die CSV-Datei ist unverschlüsselt.** Nach Gebrauch löschen.
