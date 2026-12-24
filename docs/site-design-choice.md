# Designauswahl auf der Site

Die Site übernimmt den Stand von GitLab `main`, Commit `22a1459696d874df893ac620e846f25d7ad6a9ca`.

Eigene Ergänzungen, die beim nächsten Quellenabgleich erhalten bleiben sollen:

Diese zuvor nur im Sites-Quellrepo gespeicherten Ergänzungen werden mit der [Übergabe vom 18.11.2026](2026-11-18-sites-handoff.md) in das gemeinsame GitLab-Repo zurückgeführt.

- Seit 04.12.2026 hat Kalo genau ein Aussehen: Graphit dunkel. Die frühere Wahl «Neu»/«Bisherig» (Indigo, Version 23) und das Farbschema Hell/Dunkel/System sind entfernt, siehe Abschnitt «Nur Graphit dunkel» unten.
- Ein erneuter Aufruf der bereits geöffneten Seite scrollt sanft nach oben; reduzierte Bewegung wird berücksichtigt. (Die Kopfzeile bleibt seit der dritten Runde vom 22.12.2026 oben stehen, siehe unten.)
- Der Kartenmodus öffnet direkt als Vollbilddialog. Die Seite dahinter bleibt gegen Scrollen gesperrt; beim Verlassen werden Stil und Position wiederhergestellt. Lange Kartentexte und das Ergebnis behalten ihre eigenen Lesebereiche.
- Das App-Symbol zeigt seit der vierten Runde vom 22.12.2026 Kalos Gesicht als Nahaufnahme in Schwarzweiss (`public/favicon.svg`, `public/kalo-gesicht-*.png`, erzeugt mit `scripts/icons.mjs`), einschliesslich Favicon, Home-Bildschirm, Mitteilungen und Manifest. Die Adressen der beiden Manifeste bleiben, weil installierte Apps darauf verweisen.
- (Die sichtbaren Knöpfe «Noch nicht» und «Kann ich» gibt es seit der vierten Runde vom 22.12.2026 nicht mehr.) Wischgesten erkennen kurze diagonale Bewegungen, nutzen die tatsächliche Loslassposition und funktionieren auch bei reduzierter Bewegung. Abgebrochene Gesten setzen die Karte zurück; lange Kartentexte bleiben lesbar.
- Antworten, Bewertungen, Rücknahmen, Markierungen und Kartenpositionen werden zuerst im lokalen Journal gesichert. Die Oberfläche wartet beim Weiterlernen nicht auf die Serverantwort. Bestätigte Serverstände werden mit offenen lokalen Aktionen zusammengeführt; Anfrage-IDs und Sequenzen verhindern doppelte Bewertungen. Derselbe Zufallsstartwert hält die Rundenreihenfolge auf Gerät und Server gleich. Änderungen an Sets und neue Sitzungen warten weiterhin auf den Abgleich.
- Eingaben und aufgedeckte Antworten bleiben beim Unterbrechen einer Frage auf diesem Gerät erhalten. «Weiter» unterstützt zusätzlich Eingabe, Leertaste und Pfeil rechts.
- Seit 23.11.2026 zeigt Home nur Prüfungstermine nach dem heutigen Zürcher Kalendertag sowie Themen ohne Datum. Das gilt für Fälligkeiten, Erinnerungen, Fortsetzen, Empfehlungen, die nächste Wiederholung und «Zuletzt». Ab dem Prüfungstag bleibt ein Thema nur im Profil bzw. bei manueller Auswahl zugänglich. Ohne Datum bleibt es aktiv und erhält oben einen dauerhaften Hinweis mit direkter Datumseingabe. Der Hinweis enthält ausschliesslich Titel, orangefarbenes Kalendersymbol und Eingabeknopf; Fläche, Rahmen, Text und primäre Aktion nutzen die regulären App-Farben. Das Datum wird als Metadatum gespeichert; Karten und Lernfortschritt bleiben erhalten.
- Karten unterstützen das optionale Textfeld `examples` (bis 6000 Zeichen). Der Editor speichert Beispiele getrennt von Frage, Antwort und Antwortvarianten; im Kartenmodus sowie beim Lernen, Pauken und Wiederholen öffnet der Button oben rechts eine zusätzliche Beispielkarte. Das Schliessen erhält Seite, Richtung, Eingabe und Position. Beispiele sind keine Lernfragen und werden nicht bewertet. Sicherung, geteilte Sets und ChatGPT-Entwürfe übernehmen das Feld. Änderungen nur an Beispielen erhalten den Lernstand; der Editor-Fingerabdruck schützt Beispiele vor veralteten Änderungen, während der Fingerabdruck für lokale Wischbewertungen nur den eigentlichen Lerninhalt prüft. Alte Anfragen ohne das Feld erhalten bestehende Beispiele; ein explizit leerer Text entfernt sie.
- Im Kartenmodus gibt es nur eine echte Kartenfläche mit einem Beispiele-Knopf. Seit 26.11.2026 dreht sie sich beim Umdrehen mit Perspektive bis zur Kante, tauscht dort den Inhalt und dreht zurück; so ist nie gespiegelte Schrift sichtbar. Schnelle Richtungswechsel und Kartenwechsel brechen laufende Animationen ab; bei reduzierter Bewegung wechselt der Inhalt direkt. Die Karte darunter bleibt leer, bis die aktuelle weggewischt wird, damit die nächste Frage nicht vorher lesbar ist. Die Beispielkarte liegt genau auf den gemessenen Kanten der Lernkarte, dreht sich kurz auf und zu und folgt Grössen- und Viewport-Änderungen. Der Wischhinweis erscheint als Satz «Wischen: links noch nicht, rechts kann ich» auf der ersten Karte, «Rückgängig» bleibt rechts. Pfeile und Pfeiltasten lassen die Karte aus der Richtung hereingleiten. Dokumenthintergrund und Vollbild verwenden dieselbe Seitenfarbe; der native Vollbild-Backdrop ist transparent.
- Beispiele, Wörterbuch und ChatGPT sind seit 26.11.2026 eine Hilfe (`examples-button.tsx`). Vor dem Antworten ist die Lösung in Beispielen und Wörterbuch durch `___` ersetzt; nach einer falschen Antwort steht das passende Beispiel unter der Lösung. Wörterbuch-Beispiele lassen sich übernehmen, aus Beispielen entstehen Lückentext-Karten.
- Design-Schliff vom 26.11.2026: keine Labels über Überschriften; der Prüfungshinweis ist eine Zeile mit Symbol, «N Prüfungstermine fehlen» und «Datum eintragen»; Zahlen in Profil und Statistik tragen ein kurzes Wort; Set-Kacheln zeigen eine zweite Kartenkante als Stapel; Teilen, Duell und ChatGPT liegen im Menü «⋯» der Set-Seite; über den Wochenbalken stehen die Punkte; der Schriftzug ist bündig mit der Inhaltsspalte und beim Lernen gedämpft; Hover bleibt in der Palette. (Der Fokusring für die Tastatur war bis 22.12.2026 blau, seither warmweiss `--focus`.)

Der vorherige Quellstand ist im Git-Verlauf unter `7686246e7f552b92ee1ea4b6c3d7ceb3d6f8df14` erhalten. Für die Designwahl ist kein Rollback der Lernlogik oder der Daten nötig.
- Analyse-Runde vom 26.11.2026: Überschriften und Kartentexte trennen deutsche Wörter nach Silben statt beliebig. «Jetzt wiederholen» auf Home mischt die fälligen Karten aller aktiven Sets derselben Richtung (Feld `mixed` der Lernrunde). Sets mit Prüfungsdatum zeigen ein Tagespensum (`examPace`). «Kann ich» im Kartenmodus zählt in der Planung wie «Schwer». Neue Konten sehen drei Wege zum ersten Set und ein Beispielset (`lib/sample.ts`). Der erste Kartenmodus zeigt das Wischen einmal mit einer kurzen Bewegung, ohne die nächste Frage freizugeben. Unter 360 px stehen die Lernmodi als Zeilen. Einstellungen zeigen den belegten Speicher, Home warnt ab 85 %. Die Browserprüfungen liegen unter `tests/e2e` und laufen in der GitHub-Prüfung. Das CSS ist auf `globals.css`, `styles/learning.css` und `styles/screens.css` verteilt, die Navigation liegt in `app/kalo/navigation.ts`.
- Quizlet-Runde vom 30.11.2026 (Branch `claude/product-ux-20261130`, Audit in [PRODUCT-AUDIT.md](PRODUCT-AUDIT.md)): Eine richtige Antwort beim Lernen, Pauken und Wiederholen geht nach 1,1 s selbst weiter (bei «Gelernt» 1,6 s); der Knopf «Weiter» füllt sich in dieser Zeit, ein Tipp auf die Karte überspringt die Pause, ein offenes Beispiele-Fenster hält sie an. Nach einem Fehler wartet die Frage auf «Weiter». Die gewählte falsche Antwort ist rot umrandet, die richtige gestrichelt grün; dazu ein kurzes Wort («Genau», «Noch nicht ganz», «Merk dir diese»). Multiple Choice hat «Weiss ich nicht». Auf dem Handy sitzen Antworten und Aktionen unten am Daumen, auch bei Rundenpause und Abschluss. Die Rundenpause listet die Karten der Einheit mit ihrem Stand. Nach einer Einheit ist der nächste kleine Schritt («Nächste 8 Karten», «Letzte 2 Karten») die Hauptaktion, «Fertig für heute» steht gleichwertig daneben. Der Kartenmodus zählt links «Noch nicht» und rechts «Kann ich». Die Set-Seite beginnt mit einer blätterbaren Vorschaukarte (Tippen dreht, Wischen blättert, Vollbild öffnet den Kartenmodus), die Liste ist nach «Am Lernen», «Neu», «Sitzt» gruppiert, die Modi stehen als 2×2. Neuer Modus «Zuordnen»: 6 Paare, eine Sekunde Strafzeit pro Fehler, Bestzeit pro Set nur auf dem Gerät (`kalo-match-best:<deckId>`), ändert den Lernplan nicht. Vorlesen nutzt die Browser-Stimme, die Sprache wird pro Text erkannt (`lib/speech.ts`).

## 22.12.2026: Steingrau, freies Wischen, Probeprüfung

Auftrag von Tim. Stand davor: Branch `backup/2026-12-22-vor-steingrau` (Commit `d5dcc43`).

- **Farben:** Der Hintergrund ist ein wärmeres, etwas helleres Steingrau (`--page #242321`), Flächen und Karten steigen in zwei Stufen an (`#2d2c29`, `#383633`). Warmweiss und Akzentfarben bleiben. Die Claude-App war Vorbild für die Helligkeit, nicht für die Werte. Weiterhin nur dunkel; der Name «Graphit» im Code bleibt.
- **Zähler im Kartenmodus:** «Noch nicht» und «Kann ich» stehen rechts in der Fortschrittszeile, in der normalen Textfarbe. Nach einer Bewertung leuchtet nur die betroffene Zahl gut eine Sekunde orange oder grün auf. Die Position («4 von 10») steht neben dem Setnamen.
- **Freies Wischen:** Die Karte folgt dem Finger in jede Richtung und fliegt entlang dieser Richtung weg; «Rückgängig» holt sie auf demselben Weg zurück. Nur der seitliche Anteil bewertet, senkrechtes Schieben federt zurück. Lange, scrollbare Karten behalten das senkrechte Scrollen.
- **Set neu starten:** im Menü «⋯» der Set-Seite und am Ende eines Kartendurchgangs, immer mit Rückfrage. Löscht Lernstand, Fehlerliste, offene Runden und Durchgänge des Sets. Karten, Markierungen, Beispiele, Prüfungsdatum, Punkte, Serie und Bestzeiten bleiben.
- **Vorlesen:** Auf der Karte steht nur der Lautsprecher, und nur wenn das Gerät eine passende lokale Stimme hat. Die Sprache wird pro Set und Seite in den Lernoptionen gewählt (`kalo-speech:<Set>:<Seite>`). Die frühere geräteweite Wahl gilt nicht mehr.
- **Home:** Begrüssung nach Tageszeit und ein Satz zum Tag statt fester Frage. Jedes Set erscheint einmal: in der Hauptkarte (mit Prüfung und Tagespensum in der Fusszeile), in der Prüfungszeile oder unter «Weitere Sets». Neben Punkten und Serie zeigen sieben Punkte die Woche.
- **Probeprüfung:** neuer Modus ab 4 Karten. Multiple Choice, Schreiben und «Stimmt / Stimmt nicht» gemischt, keine Auflösung unterwegs, am Schluss Schweizer Note (`5 × Anteil + 1`, 60 Prozent = 4.0) und Fehlerliste. Jede Antwort zählt über die bestehende Aktion `sortCard` als Lernstand. Die letzte Note bleibt auf dem Gerät. Eine begonnene Prüfung ebenso (`kalo-exam:<Set>`): Verlassen, Zurück-Geste und Neuladen kosten keine Antworten, darum fragt der Zurück-Knopf nicht mehr nach. Nach dem Bearbeiten einer gefragten Karte beginnt sie neu.
- **Abzeichen** im Profil: 10, 50, 100, 250, 500 Karten, die sitzen, und 3, 7, 14, 30, 100 Tage Serie. Bestwerte liegen in `records`, ein Abzeichen geht nicht verloren.
- **Kleinigkeiten:** kurze Kartentexte stehen in der Mitte; Abschlüsse sind zentriert und der Ring zeichnet sich; das letzte Paar beim Zuordnen verschwindet wie die anderen; im Editor überdeckt kein Minus-Knopf mehr ein Feld (Zurück-Pfeil bleibt).
- **Behobene Fehler:** Nach einem Wisch auf der Vorschaukarte ging der nächste Tipp verloren. Eine andere Auswahl (zum Beispiel «Markierte») öffnete bei einem offenen Durchgang alle Karten. Vorlesen meldete beim ersten Tipp «Keine Stimme», weil der Browser Stimmen spät lädt. «Wacklige pauken» von Home nutzte das falsche oder kein Set.

## 22.12.2026: Vier Tabs, Fokus, Kalo der Keimling, Tippgefühl

Aufträge von Tim vom selben Tag.

- **Navigation:** vier Tabs Home, Sets, Fokus, Profil und daneben das Plus. Der Finger kann über die Leiste gleiten, die Marke folgt ihm. Halten auf «Sets» zeigt die zuletzt geöffneten Sets, Halten auf dem Plus die anderen Wege zu einem neuen Set. Ein Tipp auf den aktiven Tab führt zur ersten Seite des Tabs, dort nach oben.
- **Sets-Tab:** alle Sets mit Suche (Titel, Fach, Karten), Fachfilter und Reihenfolge (zuletzt gelernt, Name, Prüfung, am wenigsten sitzt; `kalo-sets-order` auf dem Gerät). Viele Fächer scrollen in ihrer Zeile, die Seite bleibt so breit wie das Handy.
- **Fokus:** Timer mit 15, 25 oder 45 Minuten und 5 Minuten Pause, dazu Stille, Regen oder Musik (im Gerät erzeugt, keine Dateien). Läuft in allen Ansichten weiter, der Tab zeigt die Restzeit. Auf der Fokus-Seite bleibt der Bildschirm an, solange der Timer läuft (Wake Lock, wo vorhanden). Alles nur auf dem Gerät (`kalo-focus`, `kalo-focus-sound`), kein Teil des Journals.
- **Maskottchen:** Kalo ist ein Taro-Keimling (kalo heisst Taro auf Hawaiisch), gezeichnet in `app/kalo/mascot.tsx`, bewegt in `app/styles/mascot.css`, Regeln in `lib/mascot.ts`. 13 Szenen passen zu Tageszeit, Tagesziel, Serie, Klang und Bildschirm. Die Blätter zeigen das Tagesziel: Knospe, Blatt ab dem ersten Punkt, zweites Blatt ab der Hälfte, Blüte am Ziel. Im Fokus wächst er mit der Zeit. Auf Home wechselt ein Tipp die Szene. Bei reduzierter Bewegung steht er still.
- **Markenfarbe:** Sonnengelb `--brand #ffc94d`, dieselbe Farbe für Kalo, Icon und den einen Startknopf pro Seite (Plus und aktiver Tab seit der dritten Runde nicht mehr). Gelb startet etwas, es bewertet nie. Damit «Noch nicht» klar daneben steht, ist dessen Orange röter: `#ff8f2e` statt `#ff9f0a`.
- **Schrift:** Hanken Grotesk für die Oberfläche, Source Serif für Kartentexte und die Begrüssung. Beide lokal eingebunden.
- **Tippgefühl:** Jeder Druck ist sofort sichtbar (`[data-pressed]`, zentral in `trackPress`), auch nach einem sehr kurzen Tipp; Scrollen löst ihn nicht aus. Auswahlfelder, Chips und Sterne ticken. Halten oder Rechtsklick auf einem Set öffnet Lernen, Karten, Probeprüfung und Bearbeiten; der Finger kann ohne Absetzen auf einen Eintrag gleiten. Fenster lassen sich nach unten wegziehen, kurz gezogen federn sie zurück.
- **App-Icon:** Die installierte App zeigt die offenen Wiederholungen als Zahl am Icon (Badging API). Das iPhone verlangt dafür erlaubte Mitteilungen.
- **Lernkalender** im Profil: fünf Wochen ab Montag, jeder Tag füllt sich mit dem Anteil am Tagesziel.
- **Widgets** für den Home-Bildschirm der Claude-App: Quellen unter `widgets/`, eigenständig mit eigenen Karten, kein Abgleich mit Kalo.

## 22.12.2026, dritte Runde: ruhiger, verständlicher, ohne Netz

Auftrag von Tim: Kalo soll auch traurig sein können, Gelb viel seltener, Symbole und Pillen wie in der Claude-App, minimalistisch trotz vieler Funktionen, jede Funktion geprüft, näher an einer nativen iOS-App.

- **Gelb** steht nur noch für Kalo selbst, das App-Icon und den einen Knopf, der das Lernen startet (Hauptkarte auf Home, «Weitermachen» und der erste Lernmodus auf der Set-Seite). Andere Hauptknöpfe sind warmweiss, erreichte Tage grün. Vorbild ist das Rot bei Pinterest.
- **Kalo ist traurig** (`MOODS` in `lib/mascot.ts`: `sad`, `plead`, `gloom`), aber nur mit Anlass und nie als Fenster im Weg: angefangene Runde verlassen (in der Weitermachen-Karte, bei höchstens 3 Restkarten bittend), Fokus angehalten oder aufgegeben, Note unter 4, Duell verloren, Set löschen, drei Tage ohne Lernen, keine Verbindung ohne Gerätekopie. Nur hineinschauen macht ihn nicht traurig, und ein Tipp auf Kalo zeigt nie eine traurige Szene.
- **Leiste oben** (`top-bar.tsx`): «Zurück» links, Aktionen rechts, jede in einer eigenen runden Pille, die beim Scrollen stehen bleibt. Der Titel erscheint in der Mitte, sobald die Überschrift weggescrollt ist. Lernscreens haben ihre eigene Zeile; «Zurück» sitzt überall an derselben Stelle.
- **Symbole:** Knöpfe sind Kapseln. Symbole neben reinem Text stehen seit der vierten Runde ohne Pille (`RowIcon`).
- **Fenster** (`sheet.tsx`) kommen unten beim Daumen: Lernoptionen, Prüfungsdatum, Profilbild, einzelne Karte, Wiederherstellen, Chat-Link. Sie lassen sich am Griff wegziehen; mit getipptem Text verwirft weder Ziehen noch ein Tipp daneben etwas.
- **Set-Seite:** Die Lernoptionen sind eine Pille, die die Auswahl als Satz zeigt. Lernmodi sind Kacheln mit Symbol und Zahl oben und dem Namen darunter, am Computer drei mal zwei. Die Kartenliste hat Suche (ab 9 Karten) und «+». Ein Tipp auf eine Zeile öffnet genau diese Karte.
- **Einzelne Karte speichern** baut immer auf dem neusten Stand des Sets auf. Hat ein anderes Gerät das Set geändert, versucht Kalo es selbst nochmals. Nur wenn genau diese Karte geändert wurde, sagt es das und überschreibt erst beim zweiten Tipp.
- **Editor:** Pro Karte zwei Felder, «Beispiele und Varianten» zugeklappt (offen, wo etwas drinsteht). «+ Karte» setzt den Cursor in die neue Karte. Fehlt eine Seite, nennt Kalo die Karte und springt dorthin. Leere Karten fallen weg.
- **Mit ChatGPT lernen:** freigeben, dann «Kopieren und ChatGPT öffnen». Zwei Tipps, weil ein Handy eine andere App nur direkt aus einem Tipp öffnet.
- **Einstellungen:** Gruppen Lernen, Erinnerungen, Daten; Schalter statt Häkchen, Zeilen mit Symbol.
- **Computer:** Im Kartenmodus dreht die Leertaste, 1 und 2 bewerten, Z nimmt schrittweise zurück, Pfeile bewerten wie ein Wisch und Umschalt + Pfeil blättert ohne Bewertung. Vorher sass der Fokus auf «Zurück», und die Leertaste schloss den Modus.
- **Duell:** Die eigene Zeile heisst «Du». Der Server gibt Platz und Namen heraus, aber keine Kontonummern der anderen.
- **Ohne Netz:** Kalo öffnet sofort mit der Kopie vom Gerät (`offline.ts`, Cache und `kalo-library`) und fragt den Server nur nach Neuerungen. Neue Lernrunden starten auf dem Gerät (`start` mit `round`) und gleichen sich später ab. Neue Sets, Teilen und Duelle brauchen weiterhin das Internet. Das geht erst nach einem Besuch mit Netz.
- **Tempo:** Der Server schickt nach einer Lernaktion nur, was sich geändert hat (Feld `known`), die Seite fragt den Lernstand schon beim Laden an (`first-load.ts`), weit entfernte Zeilen der Kartenliste werden erst beim Scrollen gezeichnet.
- **Startbilder** (`public/start/`, `start-images.ts`, erzeugt mit `scripts/start-images.mjs`): Die installierte App zeigt auf iPhone und iPad beim Öffnen sofort ein Bild statt einer leeren Fläche. Der Ladezustand hat die Umrisse von Home.
- **Vorlesen:** «Sprache erkennen» schaut auf die ganze Kartenseite und zur Not auf den Titel, nicht nur auf das eine Wort. «house» im Set «Englisch» klingt darum englisch (`cardLanguage` in `lib/speech.ts`).
- **Wörterbuch:** Füllwörter zählen bei der Wahl der passenden Bedeutung nicht mehr mit. Ohne klaren Treffer bleibt die häufigste Bedeutung vorne.
- **Widgets:** Kalo ist nach drei Tagen Pause traurig, im Quiz auch, wenn eine Serie ab drei Treffern reisst. Balken sind warmweiss, erreichte Tage grün, Gelb bleibt Kalo.
- **Grenze:** Lernaktionen haben mehr Platz als neue Inhalte (`LEARNING_LIMIT` über `ACCOUNT_LIMIT`). So blockiert ein volles Konto nie das Lernen. Aktuelle Werte stehen in der vierten Runde.

### Nachkontrolle am 22.12.2026

- **Zurücknehmen gilt sofort.** Aktionen werden der Reihe nach geprüft und auf dem Gerät gesichert (`localChain` in `use-library.ts`). «Rückgängig» direkt nach einer Bewertung kommt darum nie zu früh. Tasten werden zusammen mit dem Bild erneuert (`useLayoutEffect`), sonst nahm ein sehr schnelles Z die vorletzte Bewertung zurück. Änderungen am Set warten auf Bewertungen, die gerade gesichert werden.
- **Kein Rücksprung beim Abgleich.** Eine bestätigte Aktion verlässt das Journal erst, wenn der neue Stand übernommen ist.
- **Zurück mit offenen Beispielen** gibt die Seite wieder frei. Die Scrollsperre zählt die offenen Fenster, die Reihenfolge beim Schliessen spielt keine Rolle.
- **Beispiele** messen ihre Grösse erst im nächsten Bild neu (sonst «ResizeObserver loop»), und derselbe Satz steht nur einmal da.
- **Start:** Die früh geholte Bibliothek wird immer verwendet, wenn sie passt. Vorher fragte Kalo in seltenen Fällen doppelt und liess eine Antwort offen liegen.
- **Wischen auf dem Wort.** Der Kartentext ist ein eigener Scrollbereich und bekam die Regel `touch-action` der Karte nicht. Ein Wisch, der auf dem Wort begann, ging darum an den Browser statt an die Karte. Dasselbe galt für das Wegwischen eines falschen Ergebnisses im Lernen. Lange Karten scrollen weiterhin senkrecht.
- **Ein Tipp dreht beim Loslassen.** Karte und Vorschau warten auf dem Handy nicht mehr auf den Klick, den ein beschäftigter Browser manchmal nicht schickt. Wer mit dem Finger nur das Scrollen anhält, dreht nichts.
- **Fingerprüfungen** schicken echte Berührungen. Die Maus kann diese Fehler nicht zeigen, weil der Browser ihr keine Geste wegnimmt.
- **Browserprüfungen** scheitern auch an Fehlern, die nur in der Konsole oder am Fenster ankommen, und zeigen, was im Weg stand.

## 22.12.2026, vierte Runde: feste Lernscreens, Streak, Speicher

Auftrag von Tim nach dem Test auf dem iPhone (14 Screenshots).

- **Feste Lernscreens:** Karten, Lernen, Pauken, Wiederholen, Zuordnen, Probeprüfung und Duell teilen sich einen Rahmen (`learn-screen.tsx`), der genau so gross ist wie der Bildschirm und sich nicht verschieben lässt. Er ist deckend, damit iOS den oberen Rand nicht weichzeichnet. Zu lange Inhalte werden zuerst kleiner (`fitText`), erst dann scrollt nur die Karte selbst.
- **Nichts springt:** Knöpfe und Antworten behalten ihren Platz, bevor und nachdem man antwortet. «Weiter» liegt in jedem Modus an derselben Stelle. (Ersetzt das Rutschen der Antworten vom 01.12. und 30.11.)
- **Kartenmodus:** Unten steht links «Rückgängig» und rechts der Stern, dazwischen nichts. Bewertet wird durch Wischen; Tastatur und Sprachausgabe haben die beiden Knöpfe weiterhin. Oben rechts sind noch zwei Knöpfe. «Mischen» mischt nur, was noch kommt (`mixRest`), und behält alle Bewertungen.
- **Probeprüfung:** Nach der Abgabe steht jede Aufgabe mit richtig oder falsch, eigener Antwort und Lösung in einer Liste zum Scrollen. Das Ergebnis bleibt auf dem Gerät (`ExamResult`) und lässt sich später wieder öffnen.
- **Zuordnen** beginnt mit einem Countdown 3, 2, 1 zu je 0,38 Sekunden.
- **Streak:** Beim Erreichen des Tagesziels erscheint die Zahl der Tage mit einer gezeichneten, bewegten Flamme (`flame.tsx`, `streak-celebration.tsx`). Ein Tipp oder drei Sekunden schliessen sie, einmal pro Tag.
- **Fokus:** In den ersten zehn Sekunden lässt sich der Timer frei abbrechen, danach kommt eine Hürde (`focus-gate.tsx`): einmal durchatmen, dann fünf Sekunden halten oder eine Karte lösen. Vorbild sind One Sec und Focus Flight.
- **Leiste unten:** nur Symbole, die Pille liegt nur hinter dem aktiven Tab, das Plus hat dieselbe Fläche. Auf den Erstellseiten wird das Plus an Ort zum Minus und schliesst sie.
- **Weniger Pillen:** Eine Pille bedeutet, dass man tippen kann. Reiner Text und Symbole in Zeilen stehen frei.
- **Home** zeigt Kalo nur noch einmal. Die Bewegungen laufen weicher ineinander.
- **Set-Seite:** Die Zeile «Noch 4 offene Runden» ist weg. Die Vorschaukarte hat auf beiden Seiten dieselbe Farbe. Beim Wiederholen steht «5 neu», wenn neue Karten warten, statt «0 fällig».
- **Rückfragen** dunkeln auf dem Handy auch den Streifen hinter der Statusleiste ab (`dimEdge`).
- **Abzeichen** lassen sich antippen und zeigen, wofür es sie gibt, wann sie erreicht wurden oder was noch fehlt. Am Computer stehen sie neben dem Kalender.
- **Speicher:** Ein Konto fasst 16 MB (`ACCOUNT_LIMIT`), rund 28'000 Karten, vorher 1,45 MB. Die Grenze von 80 Sets ist weg. «Speicher» in den Einstellungen zeigt die Belegung und die Sets, die seit über 60 Tagen niemand gebraucht hat (`unusedDecks`). Home schlägt das Aufräumen vor, wenn der Platz zu 85 Prozent voll ist oder Kalo auf dem Gerät spürbar langsamer wird. «Später» gibt 30 Tage Ruhe.
- **Warum nicht mehrere Gigabyte:** Die Datenbank von Sites teilen sich alle Konten, und jedes Gerät hält die ganze Bibliothek bereit, damit Lernen ohne Netz geht. Ein Gigabyte Text wären knapp zwei Millionen Karten.

## 02.12.2026: Ein Gerüst für alle Lernscreens

- Jeder Lernscreen (Lernen, Pauken, Wiederholen, Rundenpause, Abschlüsse, Kartenmodus-Ergebnis, Zuordnen Start und Ergebnis) ist eine Karte mit dem Inhalt in der Mitte und einer Leiste unten.
- Die Leiste hat zwei feste Plätze: oben der breite Hauptknopf (Weiter, Prüfen, Runde starten, Antwort aufdecken, Bewertung), darunter ein Textknopf (Weiss ich nicht, Sinngemäss richtig, Fertig für heute, Zum Set). Beide Plätze behalten ihre Höhe, auch wenn sie leer sind. So steht der Hauptknopf überall auf derselben Höhe.
- Unterer Abstand wie im Kartenmodus.
- Kuchendiagramm ohne Lücke: Orange ist der ganze Ring, Grün liegt darüber.

## 01.12.2026: Korrekturen nach der Codeprüfung

- Schnelle Tipps an den Rand der Vorschau brechen einen laufenden Kartenwechsel nicht ab. Umdrehen verwirft auch das noch ausstehende Wechselziel.
- Zuordnen sucht eine andere Kombination, wenn das erste zufällige Paar zwei spielbare Paare blockiert. Fehlen wirklich zwei eindeutige Paare, erklärt die Ansicht das und bietet «Zum Set» an.
- Vorlesen nutzt ausschliesslich Stimmen, die der Browser ausdrücklich als lokal kennzeichnet. Ohne passende lokale Stimme gibt es eine Meldung statt einer Remote- oder Standardstimme. Häufige englische Einzelwörter werden erkannt; «Auto/DE/EN/FR» korrigiert die Sprache bei Bedarf. Die Wahl bleibt lokal pro Vorder-/Rückseite gespeichert und gilt auch bei umgekehrter Lernrichtung und im Vollbild.
- Antwortoptionen berechnen gültige Antworten inklusive Zwillingskarten und Varianten einmal pro Frage, statt für jeden Kandidaten das ganze Set zu durchsuchen.
- Auf Tims Auftrag startet die sichtbare Lernleiste wieder leer, auch beim Fortsetzen. Nur der Fortschritt innerhalb dieses Besuchs füllt sie; gespeicherte Antworten, Kartenposition und Wiederholungsplanung bleiben erhalten. Die schlichte einfarbige Linie bleibt bestehen.

## 01.12.2026: Abstände in Beispielen und Multiple Choice

- Beispiele zeigen Überschrift, Kontext, Inhalt und «In ChatGPT vertiefen» als zusammenhängende, vertikal zentrierte Gruppe. Lange Inhalte bleiben innerhalb derselben ausgerichteten Karte scrollbar.
- Bei unbeantworteten Multiple-Choice-Fragen steht «Weiss ich nicht» direkt unter den Optionen; der leere Platz für einen Hauptknopf entfällt. Die Ergebnisansicht und alle Lernaktionen bleiben unverändert.
- In der Modusauswahl tauschen «Karten» und «Pauken» ihre Plätze.

## 01.12.2026: Lernabschlüsse, Eingabebreite und schnelles Weiterlernen

- Rundenpausen und Abschlüsse wachsen nur mit dem Inhalt. Lange Kartentitel werden innerhalb der verfügbaren Breite gekürzt; sie verbreitern weder die Karte noch ihre Knöpfe.
- Die Beispielskarte übernimmt die Breite der Lernkarte, aber nicht mehr deren Höhe. Ihre natürliche Inhaltshöhe ist auf den sichtbaren Bildschirm begrenzt, lange Texte bleiben scrollbar. Nachgeladenes Wörterbuch und Änderungen der Bildschirmhöhe passen die Position an.
- Fragen nutzen die ganze Inhaltsbreite. Der Beispiele-Knopf hat nur oberhalb des Fragetexts Platz, keinen dauerhaften Streifen rechts daneben. Das Antwortfeld hat keine Mindestbreite aus der voreingestellten Spaltenzahl; weicher Umbruch und deutsche Silbentrennung nutzen seine tatsächliche Breite.
- «Offene Karten üben» wird wie eine Antwort zuerst lokal gespeichert und sofort angezeigt, inklusive weiterer Antworten und Neustart der App. Die nächste Session-ID steht bereits im Befehl und bleibt bei Wiederholung und Serverabgleich gleich. Ein Fingerabdruck der Karten und Lernstände blockiert veraltete Fortsetzungen, damit Folgeantworten bei Änderungen auf einem anderen Gerät keiner anderen Karte zugeordnet werden. Alte API-Aufrufe ohne diese ID bleiben unterstützt. Ein separates Journal schützt neue Befehle vor alten geöffneten Tabs und übernimmt deren ausstehende Bewertungen ohne Änderung ihrer IDs.
- Nur dunkel vom 03.12.2026 (Branch `claude/kalo-dark-only`, Wunsch von Tim): Hell- und Systemmodus sind entfernt. Keine Farbschema-Wahl mehr in den Einstellungen, keine Umschaltung nach der Systemeinstellung, `color-scheme: dark` fest und die Farbtokens enthalten nur noch die dunklen Werte.  Migration: Ein auf dem Gerät gespeicherter Cookie `kalo-appearance` (`light`, `system` oder `dark`) wird nicht mehr gelesen und beim Start gelöscht ; alle Geräte sehen damit dunkel.
- Nur Graphit dunkel vom 04.12.2026 (Branch `claude/kalo-dark-only`, Tim bestätigt): Auch das Design «Bisherig» (Indigo) ist entfernt, samt `app/classic-design.css`, `lib/design.ts`, Designattribut am `<html>`, Designwahl in den Einstellungen (der Abschnitt «Darstellung» entfällt) und den alten Symbolen `kalo-mark.svg`, `kalo-180.png`, `kalo-192.png`, `kalo-512.png`. Layout, Metadaten, Statusleiste, Anmeldeseite, Favicon, Home-Bildschirm-Icon, Manifest und Mitteilungs-Symbol sind fest Graphit (damals `#161513`, seit 22.12.2026 `#242321`; `public/kalo-brown-*`). `/kalo.webmanifest` bleibt als Graphit-Kopie von `/kalo-brown.webmanifest` bestehen, damit bereits installierte Apps mit dem alten Manifest-Link auch Graphit bekommen. Migration: Die Cookies `kalo-design` und `kalo-appearance` werden nicht mehr gelesen; der Client löscht beide beim Start (`lib/legacy-preferences.ts`). Lernmodi, Quizlet-Lernfunktionen und Daten sind unverändert.

## Abgleich mit Sites Version 49

- Der Stern in der Kopfzeile markiert die aktuelle Karte. Bei der Auswahl «Markierte» verschwindet eine abgewählte Karte gleich. (Der Stern sitzt seit der vierten Runde vom 22.12.2026 unten rechts, die Bewertungsknöpfe und das Überspringen sind weg.)
- Rückgängig funktioniert bis zur ersten Bewertung des Durchgangs, auch aus dem Ergebnis. Die Tageswerte ändern sich am ursprünglichen Lerntag. Neustart beginnt einen neuen Verlauf. Mischen tut das seit der vierten Runde nicht mehr.
- Die lokal gemischte Runde prüft beim Abgleich die Fragen, Lösungen und Lernstufen. Neue Beispiele bleiben erlaubt. Eine offene Seite mit einem anderen Konto darf die Bibliothek weder abrufen noch verändern.

## Nachprüfung des erweiterten Speichers

- Einstellungen und Server benutzen dieselbe Dateigrenze für Sicherungen. Beim Wiederherstellen bleibt Platz für Lernstände über der Inhaltsgrenze von 16 MB. Vorhandene und gesicherte Bestwerte bleiben erhalten, bei einem Abzeichen zählt das frühere bekannte Datum.
- Die Datenbank speichert auch Zeichen ausserhalb der Unicode-Basisebene vollständig in einer Zeile. Bei unklarer Bestätigung einer Transaktion bleiben die neuen Seiten erhalten. Der nächste erfolgreiche Schreibvorgang eines aufgeteilten Kontos räumt ungenutzte Seiten auf.
- Bei sehr vielen fälligen Sets nimmt die App zum Startset bis zu 80 weitere in Reihenfolge der Fälligkeit. So können auch ältere offene Tabs das lokale Journal lesen. Die übrigen Karten bleiben fällig.

## Fünfte Runde vom 22.12.2026: fair korrigieren, rechtzeitig zurückholen

Anlass: Tim fragte, was andere Lern-Apps besser machen. Drei Lücken liessen sich nachmessen, dazu kam sein Wunsch nach einer weniger strengen Korrektur.

- **Lockere Korrektur (Wunsch von Tim):** Beim Lernen, Pauken und in der Probeprüfung zählen Gross und klein, Akzente, Apostrophe, Bindestriche, Satzzeichen und kleine Tippfehler nicht («Huas» für «Haus», «lentrprise» für «l'entreprise»). Eine Anmerkung in Klammern und ein vergessener deutscher Artikel müssen nicht mitgeschrieben werden. Regeln in `lib/spelling.ts` (`misses`): je länger das Wort, desto mehr Abweichung, höchstens zwei Buchstaben. Falsch bleiben andere Wörter («Maus», «Export» statt «Import»), falsche Artikel, französische Artikel, Zahlen, Formeln und die Antwort einer anderen Karte im gleichen Set.
- **Der Fehler ist trotzdem sichtbar:** Eine verziehene Antwort steht richtig geschrieben da, die korrigierten Buchstaben sind unterstrichen, und Kalo wartet 2,4 statt 1,1 Sekunden. Bei einer falschen Antwort sind die abweichenden Buchstaben ebenfalls markiert.
- **«Streng korrigieren»** in den Lernoptionen gilt für das ganze Set und ist im Lernstand gespeichert (`strict` am Set, Aktion `setDeckMeta`). Dann zählt jeder Buchstabe und jeder Akzent. Gross und klein zählt nie, weil das Handy den Anfang selbst gross schreibt. Für Verbformen und Rechtschreibung gedacht: Locker gilt «parle» auch für «parles».
- **Auffrischen vor der Prüfung:** Der Abstand der Wiederholungen kennt keinen Termin. Gemessen mit 40 Karten, gelernt drei Wochen vorher: Am Prüfungstag war jede Karte 16 Tage nicht mehr gefragt worden. Jetzt wird jede gelernte Karte am Tag vor der Prüfung nochmals fällig, bei grossen Sets verteilt auf bis zu vier Tage (etwa 40 Karten pro Tag). Das wird jedes Mal aus dem Datum berechnet (`refreshes` in `lib/learning.ts`) und nie gespeichert. Home nennt es «Vor der Prüfung auffrischen».
- **Vergessen ist vergessen:** Eine Karte, die beim Lernen, Pauken oder Wiederholen falsch war, sitzt nicht mehr, kommt bald zurück und steht wieder unter «Lernen», bis sie einmal klappt. Eine richtige Antwort beim Pauken verschiebt weiterhin keinen Termin.
- **Zweimal geschrieben zählt mehr als weggewischt:** Eine Karte, die vorher mit «Noch nicht» weggewischt wurde, kommt nach dem Lernen nicht mehr nach zehn Minuten wieder.
- Auf der Set-Seite ist «Wiederholen» die Hauptaktion, sobald mehr Karten fällig als offen sind. Erinnerungen zählen wie Home nur Sets, deren Prüfung noch kommt.
- Das Beispiele-Fenster misst die Karte, bis sie wirklich angekommen ist. Vorher blieb es zu schmal, wenn das Gerät während des Hereinkommens kurz stockte.

## Sechste Runde vom 22.12.2026: zurück zu Graphit, drei verlorene Anzeigen

Anlass: Tim fragte, ob zwischen den Updates etwas Wichtiges verloren ging, und verglich Steingrau und Graphit auf zwei Bildern.

- **Graphit (Wunsch von Tim):** Der Hintergrund ist wieder `--page #161513`. Alle Flächen mit Text haben denselben dunkleren Ton (`--paper #211f1d`), auch die Weiterlern-Karte auf Home, die vorher heller war. Eine Stufe höher (`--raised #2b2926`) liegen nur die Lernkarte, runde Knöpfe und Menüs. Der Hauptknopf bleibt gelb. Statusleiste, Manifeste und Startbilder ziehen mit; eine schon installierte App zeigt das alte Startbild, bis man sie neu zum Home-Bildschirm hinzufügt.
- **Widgets auf Graphit (Wunsch von Tim):** Beide Widgets haben denselben Grund (`#161513`), Karte und Antwortfelder den Ton der Lernkarte (`#2b2926`), richtig, falsch und «Noch nicht» die Töne der App. Aufbau, Knöpfe und gespeicherter Lernstand bleiben gleich.
- **Prüfungstage auf der Set-Seite:** «Prüfung in 9 Tagen · 1 Karte pro Tag» steht unter dem Fortschritt, also ohne Scrollen sichtbar. Das Datum bleibt auch stehen, wenn alles sitzt. Seit dem 01.12.2026 stand nur noch das Tagespensum da, bei gelernten Sets gar nichts.
- **Lernzeit** der laufenden Woche steht wieder in der Statistik. Gezählt wurde sie immer.
- **Erinnerung ohne Server:** Einstellungen, Erinnerung: Uhrzeit wählen und einen täglichen Termin mit Alarm in den Kalender des Handys eintragen. Der Termin hat keine Zeitzone (halb acht bleibt halb acht, auch in den Ferien), blockiert keine Zeit und hat immer dieselbe Kennung, damit ein neuer Eintrag den alten ersetzen kann. Er ist bewusst schlicht: Er weiss nicht, ob Karten fällig sind. Ist Push eingerichtet, erscheint stattdessen der Schalter für Mitteilungen.
- **«Alles für heute geschafft»** nennt die nächste Wiederholung in Worten («morgen», «am Sonntag»). Vorher stand dort zum Beispiel «27.12.2026, 00:00».

## Nachprüfung von Korrektur, Probeprüfung und Kalender

- Kalo zeigt bei Tippfehlern die nächste gültige Schreibweise aus den hinterlegten Lösungen, auch bei Alternativen und identischen Fragen. In einfachen Formeln bleiben Minus und Divisionszeichen unterscheidbar.
- Die Probeprüfung berechnet Antwortvorschläge nur für Aufgaben, die sie brauchen. Für lange, identische Lösungen ohne falsche Alternative zeigt sie die richtige Aussage zur Beurteilung.
- Die Kalenderdatei verwendet für «morgen» den nächsten Zürcher Kalendertag. Das verhindert einen übersprungenen Tag beim Wechsel auf Sommerzeit. Auch Änderungen innerhalb einer Minute erhalten sekundengenaue Versionsnummern.

## Zweite Nachprüfung vom 22.12.2026

- Französische Umkehrfragen («Quel âge a-t-il ?») sind keine Formeln: Akzente und kleine Tippfehler zählen dort wie überall nicht. Bei Buchstabenpaaren wie «A/B» oder «x - y» bleibt nur das Zeichen dazwischen fest, die Wörter daneben werden locker korrigiert.
- Eine Notiz hinter einer Zahl muss niemand mitschreiben: Bei «1848 (Bundesverfassung)» genügt «1848». Eine Einheit gehört zur Antwort, ihre Klammern nicht: Bei «4 (kg)» zählt «4 kg», «4» allein nicht.
- Ohne Netz bleibt vom Kartendurchgang nur die neuste Stelle ganz im lokalen Journal. Vorher legte jeder Wisch die Reihenfolge aller Karten noch einmal ab: Bei einem Set mit 300 Karten war der Browserspeicher nach rund 290 Wischen voll, und Kalo nahm keine Bewertung mehr an. Die Bewertungen selbst und ihre Reihenfolge bleiben unverändert.
- Bewertungen eines Geräts behalten ihre zeitliche Reihenfolge, auch wenn es zwischen zwei Wischen seine Uhr zurückstellt. Vorher hielt der Server die spätere für die eines anderen Geräts und blockierte die ganze Warteschlange.
- Beispiele verdecken auch Lösungen mit «l'» («l'entreprise» in «Cette entreprise»), egal ob der Apostroph gerade oder geschwungen ist. Vorher stand die Lösung vor dem Umdrehen offen im Beispiel, und die Lückentext-Karte fehlte.
- Beim Import behält eine Liste ihre Umlaute auch dann, wenn Excel sie als einfaches CSV (Windows-1252) oder als «Unicode Text» (UTF-16) gespeichert hat. Vorher wurde aus «Prüfung» «Pr�fung». Dieselbe Datei lässt sich nach einer Korrektur nochmals öffnen.
- Ein Streak wächst auch nach 190 Tagen weiter. Vorher behielt das Konto nur 190 Lerntage, und die Zahl blieb dort stehen. Jetzt sind es 800, so weit zählt der Streak zurück.
- Eine getippte Antwort zählt auch dann als getippt, wenn ein anderes Gerät inzwischen die vierte Karte ergänzt hat und die Frage dort eine Auswahl wäre. Vorher blockierte sie die Warteschlange.
- «Erneut versuchen» nach einem Netzfehler im Editor schliesst das Speichern ganz ab, mit dem Text, der jetzt dasteht. Vorher blieb der Editor offen, und ein zweites «Speichern» legte das neue Set doppelt an.

## Audit vom 23.12.2026

- **Speichern ist wiederholbar.** Ein neues Set bekommt seine Kennung schon im Editor (`newId`). Geht nur die Antwort des Servers verloren, legt «Erneut versuchen» kein zweites Set an und meldet kein «anderes Gerät». Dasselbe gilt für Entwürfe von ChatGPT und für geteilte Sets.
- Prüfungsdatum und Fach schickt der Editor nur mit, wenn jemand sie dort geändert hat. Vorher setzte ein offener Editor ein auf dem anderen Gerät geändertes Datum stillschweigend zurück.
- Angefangenes geht nie ohne Frage verloren: Ein Import über ungespeicherten Text und das Kreuz bei «weiterbearbeiten» auf Home fragen nach. Ein leeres neues Set gilt nicht als angefangen.
- **Duell:** Kommt das Ergebnis nicht an, steht das da, mit «Erneut versuchen». Vorher sah das Duell fertig aus, und niemand erfuhr davon. Bei mehr als 30 Teilnehmenden sagt Kalo, dass das Ergebnis nicht mehr zählt.
- Der Import erkennt Tabulator, Semikolon oder Komma selber, auch bei eingefügtem Text. Die Auswahl bleibt und geht vor.
- Einzahl stimmt überall («1 fällige Karte», «1 Set»).
- `app.tsx` ist aufgeteilt (Daten in `use-library.ts`, Editor in `use-editor.ts`), die Browserprüfungen sind es nach Bereich auch. Welche Karten zu «Alle», «Markiert» und «Letzte Fehler» gehören, steht nur noch an einer Stelle (`selectedCards`).

## Designregeln vom 23.12.2026

- Feste Regeln in [DESIGN.md](DESIGN.md). `scripts/design-check.ts` sucht verbotene Farben, Schriften und Effekte in `app/` und in den Widgets, als Teil von `npm test`. Am Aussehen ändert sich nichts: Cremeweiss und Serifen stehen als Ausnahmen in `scripts/design-rules.json`, bis Tim entscheidet.
- Der Modus für mehr Kontrast hatte noch blaue Linien und blaugraue Schrift aus dem alten Indigo-Design. Jetzt sind beide neutral grau.

## Neutral statt creme vom 23.12.2026

Anlass: Tim wollte, dass auch Kalo nicht mehr nach Claude aussieht («ja, stell Kalo auch um»). Vorher hatte er beide Varianten als Bild verglichen.

- **Farben:** Text und Hauptknöpfe sind reinweiss, der Graphit ist ohne Farbstich (`--page #141414`, `--paper #1f1f1f`, `--raised #2a2a2a`). Gelb, Orange, Grün und Rot bleiben. Buch, Kopfhörer, Wolke und Lupe der Figur sind neutral grau und weiss.
- **Schrift:** Nur noch Hanken Grotesk. Gruss und kurze Kartentexte sind fett, lange Kartentexte bleiben normal, weil man sie liest und nicht nur erkennt. Source Serif ist aus der App entfernt.
- **Abzeichen:** Gewonnene sind dunkle Karten mit weisser Zahl. In Reinweiss sahen sie aus wie sieben Hauptknöpfe.
- **Widgets:** Karte und Quiz haben dieselben Farben und keine Serifen mehr.
- **App-Symbol und Startbilder** sind neu gezeichnet. Das Symbol heisst darum `kalo-gesicht-2-*`. Eine schon installierte App zeigt beides erst, wenn man sie neu zum Home-Bildschirm hinzufügt.

## Plapperprobe vom 23.12.2026

Anlass: Idee aus Tims Werkstatt («bau danach die Plapperprobe»). Alle anderen Modi fragen etwas. Hier fragt niemand: Man erzählt frei, was man noch weiss, und sieht danach nur die Lücken.

- **Ablauf:** Kachel auf der Set-Seite, «Loslegen», reden mit der Diktiertaste der Tastatur oder schreiben, «Fertig». Die Uhr läuft ab dem ersten Wort und schneidet nichts ab: Nach Ablauf darf man den Satz beenden. Zwei Minuten gelten bis 20 Karten, danach kommen pro 20 Karten zwei Minuten dazu, höchstens zehn.
- **Während des Redens** steht oben nur, wie viele Karten schon vorkamen, nie welche.
- **Ergebnis:** «Klingt verdreht» (beides gehört, aber verneint oder neben dem Begriff einer anderen Karte, mit dem eigenen Satz als Zitat), «Hat gefehlt» (nichts gehört) und «Nur halb» (nur Vorderseite oder nur Rückseite gehört). Was da war, steht nicht mehr da. «Hatte ich» nimmt eine Karte heraus. Der Hauptknopf startet eine Pauken-Runde mit genau den übrigen Karten.
- **Vergleich (`lib/talk.ts`):** Wort für Wort auf dem Gerät, ohne KI. Endungen, Zusammensetzungen, Vertipper, vom Diktat getrennte Wörter und Zahlen als Wort zählen. Vorder- und Rückseite müssen nahe beieinander fallen. Wörter, die viele Karten teilen, beweisen wenig. Alltagswörter wie «haben» zählen nur neben der Antwort.
- **Zahlen und Verneinungen:** Bei kurzen Mengenangaben wie «10 Jahre» muss die Zahl vorkommen. Fehlt bei einer Aussage die Verneinung, die in allen Antwortvarianten steht, zeigt Kalo den Satz unter «Klingt verdreht».
- **Abkürzungen (24.12.):** «Nationalbank» zählt für SNB und umgekehrt. Bekannt sind rund dreissig Abkürzungen aus dem KV, weitere lernt Kalo aus dem Set selbst («Gesamtarbeitsvertrag (GAV)»). Fragt eine Karte nur nach der Abkürzung, braucht es weiterhin beides.
- **Grenze:** Verglichen werden Wörter, nicht der Sinn. Wer etwas richtig, aber ganz anders sagt, bekommt es als Lücke. Vertauschte und verneinte Aussagen fallen auf, andere falsche Sätze mit den richtigen Wörtern zählen weiterhin. Das steht in einem Satz unter dem Ergebnis, dafür gibt es «Hatte ich».
- **Lernplan:** Er bleibt unverändert. Nicht erwähnt heisst nicht vergessen. Erst die Pauken-Runde danach zählt.
- **Datenschutz:** Der Text geht nie an den Server. Ein unterbrochener Text liegt als Entwurf auf dem Gerät und ist nach «Fertig» weg. Ein eigener Mikrofonknopf fehlt mit Absicht: Die Spracherkennung im Browser schickt den Ton an fremde Dienste.
- **Set-Seite:** Mit sieben Modi steht die Hauptaktion überall in einer eigenen Zeile, die sechs anderen darunter zu zweit (Handy) oder zu dritt.
- **Kalo** hat dafür eine neue Szene: Er redet.

## Lange Texte lesbar, 24.12.2026

Anlass: Durchgang mit echten Definitionen aus Wirtschaft und Recht. Beim Zuordnen standen sie in 11 bis 13 px und wurden abgeschnitten, obwohl die Kacheln halb leer waren.

- **Zuordnen:** Die Schrift füllt die Kachel (Seite der Kachel geteilt durch die Wurzel der Textlänge, 11 bis 18 px). Hat ein Set weniger als vier Paare mit kurzen Texten, spielen genau vier Paare in grossen Kacheln. Lange Texte ergänzen nur bis vier, nie bis sechs.
- **Riesenwörter** über 18 Buchstaben («Gewährleistungsansprüche») trennen in der Kachel einmal an der Silbe und bleiben gross. Alle kürzeren Wörter bleiben ganz.
- **Trennen überall sonst:** Ein Wort trennt erst ab 12 Buchstaben und nie nach einem Stummel. «Kaufvertrag» rutscht ganz auf die nächste Zeile statt als «Kauf-vertrag».
- **Kleine Handys** (bis 740 px hoch): Antworten sind etwas flacher, damit vier lange Antworten auf den Bildschirm passen.
