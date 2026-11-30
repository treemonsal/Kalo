# Kalo Produkt-Audit (Quizlet-Vergleich)

Single Source of Truth für die UX-Runde ab 30.11.2026, Branch `claude/product-ux-20261130`. Nach Kontextverlust hier weiterlesen. Einstieg in Architektur bleibt [HANDOVER.md](HANDOVER.md).

## Status

| Bereich | Stand |
|---|---|
| Quizlet im Browser untersucht (Tims Konto, mobil 375 px) | erledigt 30.11. |
| Kalo selbst benutzt (lokal, Testkonto) | erledigt 30.11. |
| Umsetzung | siehe Tabelle Entscheide |
| Unabhängige Review | offen |
| Screenshots für Tim | offen |
| GitHub | nichts gepusht, wartet auf Freigabe |

## Beobachtet bei Quizlet (nicht angenommen)

- **Set-Seite:** Titel, darunter sofort eine blätterbare Karte («Tippe auf die Karte, um sie umzudrehen»), darunter ✕ 1/87 ✓. Danach Modi als Kacheln, eine eingebettete Lernfrage, die Begriffsliste nach Stand gruppiert («Wird gerade gelernt (1)», «Noch nicht gelernt (86)») mit «Diese auswählen». Jede Zeile hat Stern, Lautsprecher, Stift. Fixe Leiste unten «Mit einer Aktivität wiederholen».
- **Karteikarten:** Oben links orange Zähler «Wird gerade gelernt», rechts grün «Weiss ich». Beim Bewerten färbt sich die Karte mit grossem Wort und Rahmen in der Farbe und fliegt weg, der Zähler zeigt kurz «+1» gefüllt. Rückseite nennt im Fuss die Bedeutung der Seiten (✕ / ✓). Rückgängig unten links, Mischen unten rechts. 3D-Drehung beim Umdrehen.
- **Lernen:** Segmentierter Fortschritt mit Zahl am Anfang und Ziel am Ende. Kleines Label «Begriff»/«Definition», Frage, «Wähle die richtige Antwort aus», 4 Antworten untereinander, volle Breite, Rahmen. Richtig: grüner Rahmen, Häkchen, «Gut gemacht!», die anderen verblassen, **automatisch weiter nach etwa 1,5 s**. Falsch: oranger Rahmen mit ✕ bei der gewählten, **gestrichelter grüner Rahmen** bei der richtigen, «Nicht ganz, du lernst das schon!», grosser Knopf «Weiter» am unteren Bildschirmrand. Mischt beide Richtungen. Optionen als Blatt (Mischen, nur Sterne, Ton, Fragetypen).
- **Zuordnen:** Startseite mit Regel und «Spiel beginnen». 12 Kacheln (6 Paare) im Raster, Zeit mit Zehnteln oben. Richtiges Paar: beide grün, verschwinden. Falsches Paar: orange, wackeln, Zeitstrafe. Trennt Wörter schlecht («Buchun g»).
- **Testen:** Einstellungen (Anzahl, Antworten mit, Richtig/Falsch, Multiple Choice, Schreiben), Fragen untereinander auf einer Seite. Für Gratis-Konten gesperrt.
- **Erstellen:** Titel, Beschreibung, Karten Begriff/Definition, «Smart Assist» KI. Viel Werbung für Plus.

## Warum es funktioniert (Analyse)

1. Auf der Set-Seite kann man ohne Entscheidung sofort anfangen (Karte tippen). Null Einstiegshürde.
2. Richtig = kein Tipp nötig. Das hält den Fluss. Nur Fehler bremsen, weil man dort lernen soll.
3. Feedback ist mehrkanalig: Farbe, Rahmen, Icon, Text. Ein Blick reicht.
4. Bei Fehlern wird die richtige Antwort anders markiert (gestrichelt) als eine eigene richtige Wahl. Man sieht, dass man sie nicht selbst gewählt hat.
5. Zähler links/rechts spiegeln die Wischrichtung. Die Geste wird ohne Text verständlich.
6. Gruppierte Liste macht den eigenen Stand sichtbar und gibt das Gefühl von Fortschritt.
7. Zuordnen ist kurz (unter 1 Minute), hat ein klares Ziel (Bestzeit) und ist reine Freude ohne Notendruck.

Schwächen von Quizlet, die Kalo nicht übernimmt: Werbung und Upsells, App-Banner, Weltrekord-Banner, schlechte Silbentrennung, Live-Spiele und Freunde-Features als Vordergrund.

## Kalo vorher (beobachtet)

- Set-Seite: Titel, Fortschrittslinie, Lernmodi, Lernoptionen, Kartenliste ungruppiert. Kein direkter Einstieg ohne Moduswahl.
- Lernen: Feedback sehr leise (kleines graues Häkchen, kaum sichtbarer Rahmen). Nach jeder richtigen Antwort muss man auf einen kleinen Pfeil tippen. Pfeil sitzt in der Karte, nicht am Daumen.
- Kartenmodus: gut (Federphysik, Stempel beim Wischen, Rückgängig). Keine Zähler.
- Kein Spielmodus. Keine Aussprache.

## Entscheide und Umsetzung

| # | Entscheid | Grund | Status |
|---|---|---|---|
| 1 | Richtige Antwort geht nach kurzer Pause automatisch weiter, Tippen überspringt die Pause | Fluss wie Quizlet, Kernproblem | offen |
| 2 | Deutliches Feedback: Rahmen und Fläche in Farbe, kurzer Satz, richtige Lösung nach Fehler gestrichelt | Lesbar mit einem Blick | offen |
| 3 | «Weiter» nach Fehler als grosser Knopf am unteren Rand | Daumen | offen |
| 4 | Kartenmodus: Zähler «Noch nicht» links, «Kann ich» rechts mit +1 | Geste ohne Text verstehen | offen |
| 5 | Set-Seite: blätterbare Vorschaukarte oben | Sofort anfangen | offen |
| 6 | Kartenliste nach Stand gruppiert | Fortschritt sichtbar | offen |
| 7 | Neuer Modus «Zuordnen» mit Bestzeit | Kurzes Erfolgserlebnis, freiwilliges Weiterlernen | offen |
| 8 | Aussprache per Browser-Stimme | Hilfreich für DE/EN-Sets | offen |

Bewusst nicht übernommen: Test-Modus als eigener Bereich (Pauken deckt Abfrage ab, Prüfungssimulation später), Live-Spiele, öffentliche Sets, KI-Erstellung im Editor (läuft über ChatGPT-Plugin), Werbung.

Nutzerwünsche aus HANDOVER (N) bleiben: Orange für «Noch nicht», Navigation Home/Profil links und Plus rechts, Dunkel als Standard, ruhige Animationen, kein Leuchten.

## Testing

| Prüfung | Stand |
|---|---|
| lint, typecheck, 103 Unit-Tests, build (Ausgangslage) | grün |
| Browser mobil | offen |
| e2e | offen |

## Bekannte Einschränkungen

- Haptik und Aussprache hängen vom Browser ab, auf dem echten iPhone nicht geprüft.
- Deploy auf ChatGPT Sites macht Tim selbst.
