# Kalo Produkt-Audit (Quizlet-Vergleich)

Single Source of Truth für die UX-Runde ab 30.11.2026, Branch `claude/product-ux-20261130`. Nach Kontextverlust hier weiterlesen. Einstieg in Architektur bleibt [HANDOVER.md](HANDOVER.md).

## Status

| Bereich | Stand |
|---|---|
| Quizlet im Browser untersucht (Tims Konto, mobil 375 px) | erledigt 30.11. |
| Kalo selbst benutzt (lokal, Testkonto) | erledigt 30.11. |
| Umsetzung | Commits `8a1179f`, `3cb73d3` und folgende |
| Unabhängige Review | erledigt 30.11., Ergebnisse unten |
| Screenshots für Tim | 41 Bilder und 1 Video von `46d36d0`, Revisionsseite als Artifact, lokal unter `07 Claude/03_Codex/Kalo_Revision_2026-12-01b` |
| Tims Rückmeldungen | drei Runden umgesetzt (`e25eae7`, `46d36d0`, Runde 3 am 02.12.), siehe unten |
| GitHub | nichts gepusht, wartet auf Tims ausdrückliche Freigabe |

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
| 1 | Richtige Antwort geht nach kurzer Pause automatisch weiter, Tippen überspringt die Pause | Fluss wie Quizlet, Kernproblem | umgesetzt, im Browser geprüft |
| 2 | Deutliches Feedback: Rahmen und Fläche in Farbe, kurzer Satz, richtige Lösung nach Fehler gestrichelt | Lesbar mit einem Blick | umgesetzt, im Browser geprüft |
| 3 | «Weiter» nach Fehler als grosser Knopf am unteren Rand | Daumen | umgesetzt, im Browser geprüft |
| 4 | Kartenmodus: Zähler «Noch nicht» links, «Kann ich» rechts mit +1 | Geste ohne Text verstehen | umgesetzt, im Browser geprüft |
| 5 | Set-Seite: blätterbare Vorschaukarte oben | Sofort anfangen | umgesetzt, im Browser geprüft |
| 6 | Kartenliste nach Stand gruppiert | Fortschritt sichtbar | umgesetzt, im Browser geprüft |
| 7 | Neuer Modus «Zuordnen» mit Bestzeit | Kurzes Erfolgserlebnis, freiwilliges Weiterlernen | umgesetzt, im Browser geprüft |
| 8 | Aussprache per Browser-Stimme | Hilfreich für DE/EN-Sets | umgesetzt, im Browser geprüft |

| 9 | «Weiss ich nicht» bei Multiple Choice | Raten lehrt nichts | umgesetzt, im Browser geprüft |
| 10 | Rundenpause listet die Karten der Einheit, Aktion unten | Fortschritt sehen statt Zahl | umgesetzt, im Browser geprüft |
| 11 | Nach einer Einheit: «Nächste 8 Karten» als Hauptaktion, «Fertig für heute» daneben | Kleiner, konkreter nächster Schritt fördert freiwilliges Weiterlernen ohne Druck | umgesetzt, im Browser geprüft |
| 12 | Home: Set als Titel, Aktion darunter | Lesbarkeit | umgesetzt |

Gefundene und behobene Fehler beim Selbsttest: Zuordnen mischte das Feld bei jedem Neurendern neu (jetzt einmal pro Spiel gegeben); Tipps während der Drehanimation der Vorschaukarte gingen verloren (Animationen jetzt unterbrechbar); Layoutsprung beim Erscheinen von «Weiter» (Platz reserviert); 320 px Modusraster.

Bewusst nicht übernommen: Test-Modus als eigener Bereich (Pauken deckt Abfrage ab, Prüfungssimulation später), Live-Spiele, öffentliche Sets, KI-Erstellung im Editor (läuft über ChatGPT-Plugin), Werbung.

Nutzerwünsche aus HANDOVER (N) bleiben: Orange für «Noch nicht», Navigation Home/Profil links und Plus rechts, Dunkel als Standard, ruhige Animationen, kein Leuchten.

## Tims Rückmeldungen (ersetzen ältere Entscheide)

| Runde | Änderung | Ersetzt |
|---|---|---|
| 1 | Fortschritt als schlichte, weiss gefüllte Linie, gleich in Lernen und Karteikarten | segmentierte Leiste |
| 1 | Kartenmodus: Bedienung als eine Reihe unter der Karte | verstreute Knöpfe |
| 1 | «Offene Runden» | «Unterbrochene Runden» |
| 2 | Nach jeder Antwort nur ein breiter «Weiter», ohne Farbfläche und ohne Lobwort | Entscheid 2 (Satz, Fläche) und 3 |
| 2 | Schreiben: Ergebnis als Zeile mit Häkchen oder Kreuz, ohne Box | farbige Boxen |
| 2 | Prüfungszeile nur «N Karten pro Tag bis zur Prüfung» | längerer Text |
| 2 | Kartenliste ungruppiert, nur «N Karten» | Entscheid 6 |
| 2 | Kartenmodus: «Noch nicht» und «Kann ich» ohne Pillen, Donut ohne Lücke und ohne Punkte | |
| 2 | Rundenpause und Abschlüsse ohne grosses Häkchen und ohne Erklärtext | Teil von Entscheid 10 |
| 2 | Lernen und Pauken: Inhalt mittig auf dem Handy | Inhalt unten |
| 3 | Ein Gerüst für alle Lernscreens: Inhalt mittig in der Karte, unten eine Leiste mit festem Platz für Hauptknopf und Textknopf. Gilt für Fragen, Ergebnisse, Rundenpause, Abschlüsse, Kartenmodus-Ergebnis und Zuordnen | verstreute Knopfpositionen |
| 3 | Kuchendiagramm: Orange als ganzer Ring darunter, Grün darüber, keine Zeichenanimation | Lücke während der Animation |
| 3 | Wiederholung erledigt ohne Untertext, Abschlüsse ohne «Zum Set» (Pfeil oben), keine Pfeile in Knöpfen, keine Funkeln-Icons | |

## Unabhängige Review (Subagent, Playwright gegen laufende App)

| Befund | Entscheid |
|---|---|
| Kritisch: «Weiss ich nicht» bei Multiple Choice vom Server abgelehnt | behoben (`""` erlaubt, zählt falsch), Unit-Test |
| Kritisch: gleiche Frage auf zwei Karten, richtige Antwort als falsch gewertet | behoben (`accepts`: Antwort der Zwillingskarte gilt, erscheint nie als falsche Wahl), Unit-Test |
| «0 von 8» trotz voller Leiste | Text sagt jetzt immer «sitzen» |
| Rundentext nach zweiter Schreibrunde falsch | behoben, erklärt «zweimal richtig» |
| Vollbild aus der Vorschau startet bei Karte 1 | behoben, öffnet bei der gezeigten Karte |
| Schnelle Tipps im Kartenmodus gehen verloren | nicht reproduziert (4 von 4, Touch und Maus), Warteschlange existiert |
| Zuordnen mit langen Texten sprengt das Raster | kurze Karten bevorzugt, Zeilen begrenzt, Text gekürzt |
| Zuordnen deaktiviert ohne Grund | «ab 2 Karten» |
| Dock verdeckt Inhalt am Seitenende | Abstand unten erhöht |
| Unterbrochene Runden nur als Symbol und Zahl | beschriftet |
| «42/20 Punkte» | «Tagesziel erreicht» |
| «Lernen 8 neu» unklar | «8 von 12 offen» |
| Tastenhinweise auf Touch | auch bei grobem Zeiger ausgeblendet |
| «Noch nicht ganz» bei klar falscher Wahl | «Nicht richtig», «Leider falsch» |
| Fehlerfarbe Zuordnen orange, Lernen rot | vereinheitlicht auf Rot (Fehler), Orange bleibt «Noch nicht» |
| Kartenmodus-Ende führt zu Home | «Zum Set» |
| Kontrast Hinweis «Tippen zum Umdrehen» | auf `--muted` |
| «Weiss ich nicht» bricht bei 320 px um | kein Umbruch |
| Prüfungsdatum-Hinweis auf Home wirkt nörgelnd | bleibt: ausdrücklicher Wunsch von Tim (N) |
| Blauer Fokusring | bleibt: Blau ist dem Tastaturfokus vorbehalten (N) |
| Bestzeit nur auf diesem Gerät | offen, bräuchte Datenfeld im Konto; als Einschränkung dokumentiert |
| Beispiele-Blatt wiederholt das Wort, Punkte zählen auch falsche Antworten | vorbestehend, nicht Teil dieser Runde |

## Testing

| Prüfung | Stand |
|---|---|
| lint, typecheck, 103 Unit-Tests, build (Ausgangslage) | grün |
| Browser mobil (375 px, dunkel) und Desktop (hell) | geprüft |
| e2e | 12 von 12 (2 neue Szenarien) |
| Unit-Tests | 109 grün (6 neue) |

## Bekannte Einschränkungen

- Haptik und Aussprache hängen vom Browser ab, auf dem echten iPhone nicht geprüft.
- Deploy auf ChatGPT Sites macht Tim selbst.
- Zuordnen-Bestzeit liegt im lokalen Speicher des Geräts, nicht im Konto.
