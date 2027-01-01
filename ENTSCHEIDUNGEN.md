# Entscheidungen

## Technik

- **Speicherpräfix getrennt vom App-Namen.** Datenbank, Caches und Schlüssel beginnen mit `hhb-7q2x`. So lässt sich der Name ändern, ohne dass Daten verloren gehen.
- **Relative Pfade.** Die App läuft unter jedem Repository-Namen, ohne dass etwas angepasst werden muss.
- **Updates nur auf Knopfdruck.** Eine neue Version wartet, bis du „Aktualisieren“ antippst.
- **Mehrere offene Fenster** gleichen sich untereinander ab.
- **Bekannte Meldungen von `npm audit`.** Vier mittlere Funde stecken in Bauwerkzeugen (`glob`/`minimatch` unter `workbox-build`). Sie sind nicht Teil der ausgelieferten App.

## Rechnen

- **Gehalt zählt im laufenden Monat ab dem Ersten mit,** auch vor dem Zahltag. Bis dahin ist es als „noch offen“ markiert, genau wie Fixkosten.
- **„Ab diesem Monat“** lässt später schon geplante Beträge stehen. Kategorie, Rhythmus und Fälligkeitstag gelten auch für diese späteren Beträge.
- **Vergangenes korrigieren** geht nur bewusst: Wer in einem früheren Monat „Ab diesem Monat“ wählt, sieht vorher eine Warnung. Auch ein geändertes Startdatum wirkt zurück, mit Hinweis.
- **Beenden statt löschen.** Beendete Fixkosten bleiben in alten Monaten. Vollständiges Löschen ist eine eigene, bestätigte Aktion.
- **Kategoriefilter blendet Einnahmen aus,** denn Einnahmen haben keine Kategorie.

## Sicherheit

- **Kein Face ID oder Fingerabdruck.** Sauber ginge es nur, wenn das Gerät dabei einen Schlüssel liefert (WebAuthn PRF). Das ist in installierten iPhone-Apps uneinheitlich, alle GitHub-Pages-Projekte eines Kontos würden sich dieselbe Kennung teilen, und ich konnte es nicht auf einem Gerät testen. Eine reine Abfrage ohne Schlüssel wäre nur Fassade.
- **PIN ab 6 Ziffern, Passwort ab 8, Backup-Passwort ab 10 Zeichen.** Einfache PINs wie 123456 werden abgelehnt.
- **Grenze der PIN.** Sechs Ziffern halten Neugierige ab. Wer die Datenbank technisch kopiert, kann eine kurze PIN durchprobieren. Dagegen hilft nur ein langes Passwort. Das steht auch in der App.
- **Wartezeit ab dem 5. Fehlversuch:** 30 Sekunden, danach jeweils doppelt so lang, höchstens 15 Minuten.
- **Wiederherstellungscode** muss mit den letzten 4 Zeichen bestätigt werden. Vorher wird nichts gespeichert.
- **Angefangene Einträge** überstehen die automatische Sperre, aber nur im Arbeitsspeicher.

## Backup

- **Backup-Passwort merken** ist möglich, verschlüsselt auf dem Gerät. Es steht nie im Backup.
- **Jedes neue Backup wird probeweise gelesen,** bevor die App es anbietet.
- **Zusammenführen:** Die neuere Fassung gewinnt. Gleichnamige Kategorien werden vereint, außer das Backup führt sie selbst als zwei. Hat eine Seite eine Startkategorie umbenannt und den Startnamen neu vergeben, gilt die Umbenennung auch gegen eine neuere Fassung mit Startnamen. Identische Fixkosten werden übersprungen, ähnliche gemeldet, Gehaltsverläufe zusammengelegt. Einträge, die du nach dem Backup gelöscht hast, können dabei zurückkommen.
- **Beschädigte Datensätze** werden gemeldet und nie gelöscht.
- **CSV:** Ausgaben sind negativ. Texte, die Excel als Formel ausführen könnte, werden entschärft.

## Gestaltung

- **„Berichte“ in der Navigation,** weil „Zusammenfassungen“ bei 360 px nicht passt. Der Seitentitel bleibt.
- **Kategorie heißt „GEZ“,** der Hinweis im Formular nennt den Rundfunkbeitrag.
- **Kreisdiagramm in fester Reihenfolge.** Segmente springen nicht, und benachbarte Farben bleiben auch bei Farbfehlsichtigkeit unterscheidbar (rechnerisch geprüft). Die Legende ist nach Betrag sortiert. Anteile unter 2 % sind im Kreis zusammengefasst, in der Legende stehen sie einzeln.
- **Eigene Zahlentastatur auf Touch-Geräten.** Das Komma ist immer da, und keine Systemtastatur verdeckt das Formular.
- **Schrift Figtree,** im Projekt enthalten, mit gleich breiten Ziffern.

## Farbschema

- **Du wählst nur die Hauptfarbe,** als Vorlage oder mit dem Regler. Den Akzent rechnet die App aus: Ton in Ton oder die Komplementärfarbe. So entstehen keine unruhigen Mischungen.
- **Komplementär heißt: genau gegenüber im Farbkreis OKLCH.** Er bildet die Wahrnehmung besser ab als der übliche Farbkreis am Bildschirm. Zu Blau gehört dort Gold, zu Petrol Orange.
- **Sparsam eingesetzt.** Die Komplementärfarbe erscheint beim Plus-Knopf, bei Statushinweisen, im Logo der App und bei den variablen Ausgaben im Tagesdiagramm. Normale Knöpfe behalten die Hauptfarbe.
- **Lesbar in jedem Ton.** Jeder Farbton übernimmt exakt die Helligkeit der geprüften Standardfarbe. Ein Test rechnet alle 360 Töne in Hell und Dunkel nach.
- **Kategoriefarben ändern sich nicht.** Sie sind aufeinander abgestimmt und bleiben überall gleich.
- **Das Symbol auf dem Homebildschirm bleibt grün.** Eine Web-App kann es nach der Installation nicht selbst umfärben.
- **Keine Umwandlung der Daten nötig.** Das Farbschema ist ein zusätzliches Feld. Fehlt es, gilt der Standard.

## Einrichtung für alle

- **Kategorien werden ausgewählt statt vorgegeben.** Der Vorrat reicht von Miete und Baufinanzierung bis Kinder und Haustier. Vorausgewählt ist nur, was in den meisten Haushalten vorkommt.
- **Yoga und Wimpern sind nicht mehr im Vorrat.** Dafür gibt es „Sport“ und „Kosmetik“. Wer sie schon nutzt, behält sie.
- **Eigene Kategorien** lassen sich direkt bei der Einrichtung anlegen. Symbol und Farbe ändert man später in den Einstellungen.
- **„Sonstiges“ ist immer dabei,** damit jede Ausgabe einen Platz findet.
- **Farben vergibt die App nach der Auswahl,** so sind bis zu zwölf Kategorien plus „Sonstiges“ eindeutig. Danach wiederholen sie sich.
- **„Einkommen“ statt „Gehalt“ in der Einrichtung,** weil auch Rente oder BAföG gemeint sein kann. Der Reiter heißt weiter „Gehalt“.

## Einweisung

- **Rundgang in der echten App** statt eigener Erklärseiten: Er hebt neun Stellen hervor, fünf in der App und vier in den Einstellungen.
- **Er läuft nicht von selbst weiter,** jeder liest in seinem Tempo. „Überspringen“ beendet ihn.
- **Bei einer Unterbrechung** beginnt er nach dem Entsperren noch einmal, bis er beendet oder übersprungen ist.
- **Nach einer Wiederherstellung und nach einem Update** startet er nicht, dann kennt man die App schon. Er lässt sich jederzeit unter Einstellungen, „Einweisung“ öffnen.

## Budgets (freigegeben am 30.12.2026)

- **Ein Schalter je Fixkosten entscheidet, ob sie zum Budget zählen.** Ohne eigene Wahl zählt Monatliches mit, noch offenes ab dem Monatsersten. Vierteljährliches bis Jährliches zählt nicht, sonst sprengt etwa die Kfz-Steuer das Budget in ihrem Monat. Was nicht zählt, steht als eigene Zeile dabei, weil das Kreisdiagramm weiter alles zeigt. Der Schalter gilt ab einem Monat, wie jede Änderung an Fixkosten.
- **Kein Übertrag.** Jeder Monat beginnt neu, sonst würde eine nachgetragene Ausgabe still den Folgemonat ändern.
- **Änderungen gelten ab dem laufenden Monat.** Frühere Monate behalten ihr Budget.
- **„Noch übrig“ bleibt unberührt.** Ein Budget ist ein Vorsatz, kein vorhandenes Geld.
- **Keine Warnung vor dem Überschreiten.** Fixkosten zählen ab dem Ersten und würden sonst bei manchen Kategorien jeden Monat warnen.
- **Budgets stehen über dem Kreisdiagramm,** weil sie zeigen, was noch geht. Ohne Budgets bleibt die Übersicht wie vorher, bis auf eine Zeile zum Festlegen.
- **Archivieren beendet das Budget** ab dem laufenden Monat.
- **Gespeichert wird das Budget an der Kategorie,** als Feld, das fehlen darf. Ältere App-Fassungen können neue Backups deshalb weiter lesen, zeigen aber keine Budgets.
- **Zusammenführen** vereinigt die Verläufe. Im selben Monat gilt das später festgelegte Budget, am selben Tag das der zuletzt geänderten Kategorie.
- **Spätere Budgets werden beim Speichern ersetzt.** Sie entstehen nur durch eine falsche Geräteuhr. Ob sie jetzt oder früher falsch ging, ist den Daten nicht anzusehen, deshalb fragt die App nach dem Datum.

## Monatsbeginn

- **Einstellbar vom 1. bis 28., Standard ist der 1.** Spätere Tage gibt es nicht in jedem Monat. Bis zum 28. liegt jeder Fälligkeitstag in jedem Zeitraum genau einmal.
- **Name nach dem größeren Teil.** Beginnt der Monat nach dem 15., heißt er wie der Folgemonat: Der 26. März bis 25. April ist „April“. Unter dem Namen steht der genaue Zeitraum.
- **Gilt für alle Monate, auch vergangene.** Ein Wechsel mitten im Verlauf ergäbe einen zu kurzen oder zu langen Monat. Buchungen ändern sich nicht, die Einteilung lässt sich jederzeit zurückstellen.
- **Der Zahltag kann mitwandern.** Liegt er auf dem bisherigen Monatsbeginn, bietet die App an, ihn beim Umstellen mitzunehmen, auch zurück. Jeder Monat behält sein Gehalt.
- **Jede Zahlung gehört fest zu einem Monat.** Die Regel merkt sich, ob das Datum im Kalendermonat davor oder danach liegt (`shift`). So fällt beim Ändern des Fälligkeitstags keine Zahlung aus und keine zählt doppelt.
- **Wochenenden spielen keine Rolle.** Das Gehalt zählt immer zum eingetragenen Zahltag, auch wenn es früher ankommt.
- **Beim Zusammenführen bleibt der eigene Monatsbeginn,** wie alle Einstellungen. Ein Gehalt, das im Backup am dortigen Monatsbeginn kommt, wechselt auf den eigenen. „Ersetzen“ übernimmt den Beginn aus dem Backup.
- **Beginn und Ende einer Regel wandern beim neuen Fälligkeitstag mit.** So geht weder die erste noch die letzte Zahlung verloren.
- **Umstellen nach einem geänderten Fälligkeitstag oder Zahltag:** Jeder Monat behält genau die Zahlung, die er vorher hatte. Dafür kann ein Datum um einen Monat rücken, auch rückwirkend. Sonst fehlte an der Nahtstelle eine Zahlung oder sie zählte doppelt. Regeln ohne solche Änderung bleiben unberührt. Umgerechnet wird nur beim Anzeigen, gespeichert bleibt die Regel, wie sie eingegeben wurde. So hängt nichts davon ab, wie oft umgestellt wurde, und beim Zusammenführen gewinnt nicht das Gerät, das nur den Beginn geändert hat.
- **Ein Budget merkt sich den Tag, an dem es festgelegt wurde.** Daraus ergibt sich bei jedem Monatsbeginn der Zeitraum, ab dem es gilt. Beim Umstellen muss nichts umgerechnet werden, und das laufende Budget bleibt.
- **Ältere App-Fassungen** (vor dem Monatsbeginn) können ein Backup mit umgestelltem Beginn unter Umständen nicht lesen. Dann zuerst dort die App aktualisieren.
- **Gehälter werden nach Zeiträumen zusammengeführt.** Jeder Zeitraum hat danach genau ein Gehalt.
- **Die App prüft jeden Eintrag vor dem Speichern.** Was sie beim nächsten Start nicht lesen könnte, wird nicht geschrieben, die Eingabe bleibt offen.

## Spartöpfe (01.01.2027)

- **Töpfe ersetzen die Kategorie „Sparen“,** so gewünscht. Jeder Topf hat auf Wunsch ein Ziel, einen Termin und eine feste Rate. Einzahlen und Entnehmen geht jederzeit.
- **Gespartes ist keine Ausgabe.** Es verringert „Noch übrig“, steht aber als eigene Zahl da und nicht in Fixkosten, Ausgaben, Kreisdiagramm oder Budgets. Eine Entnahme erhöht „Noch übrig“ wieder. Wer damit etwas bezahlt, trägt die Ausgabe wie gewohnt ein.
- **Raten verhalten sich wie Fixkosten:** ab Monatsbeginn eingeplant, im Topf erst ab dem Fälligkeitstag. Ändern, Aussetzen und Beenden laufen über dasselbe Formular.
- **Man trägt den Stand von heute ein, kein Startguthaben.** Die App merkt sich den Unterschied zu ihren eigenen Buchungen. So zählt nichts doppelt, und auch Zinsen lassen sich nachtragen, ohne „Noch übrig“ zu ändern.
- **Entnahmen gehen höchstens bis zum niedrigsten Stand** zwischen dem gewählten Tag und heute, und nicht in der Zukunft. Ein negativer Stand nach dem Löschen einer Einzahlung wird gezeigt, nicht versteckt.
- **Auflösen statt löschen:** Der Rest geht heute zurück, künftige Raten entfallen, die Vergangenheit bleibt. Löschen gibt es auch, mit Warnung.
- **Umwandlung vorhandener Daten (Datenversion 2):** Raten mit eigenem Namen bekommen einen eigenen Topf, alles andere kommt in den Topf „Sparen“. Das gilt auch für eine selbst angelegte Kategorie mit genau diesem Namen. „Noch übrig“ bleibt in jedem Monat gleich, Fixkosten und Ausgaben sinken rückwirkend um das Gesparte. Ein Budget auf „Sparen“ entfällt. Vorher legt die App einen Sicherungspunkt an.
- **Kennungen der Töpfe werden abgeleitet, nicht gewürfelt.** So entsteht beim Zusammenführen mit einem alten Backup kein zweiter Topf.
- **Ein unlesbarer Datensatz bricht die Umwandlung nicht mehr ab.** Sonst käme man nach dem Update nicht mehr in die App. Er bleibt liegen und wird gemeldet.
- **Kein sechster Reiter,** dafür ist auf kleinen Handys kein Platz. Der Weg führt über die Übersicht und die Fixkosten.
