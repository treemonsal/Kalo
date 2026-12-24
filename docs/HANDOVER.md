# Kalo: Übergabe für einen neuen Agent

Stand: 23.12.2026, GitHub `main`. Dieses Dokument ersetzt als Einstieg die älteren Übergaben unter `docs/` (siehe Abschnitt 13). Bei Widersprüchen gilt dieses Dokument, danach der Code.

## 1. Produkt in einem Satz

Kalo ist eine Karteikarten-Web-App für KV-Lernende (Schweiz), die mit Wischen, Abfragen und FSRS-Wiederholung auf Prüfungen vorbereitet. Sie läuft als ChatGPT Site und ist zusätzlich ein ChatGPT-Plugin (MCP). Live: https://kartenloop.netteddrive.chatgpt.site/

Nutzer und Auftraggeber: Tim, KV-Lernender. Er schreibt Deutsch mit Schweizer Rechtschreibung (ss statt ß) und will kurze, direkte Antworten und harte, ehrliche Kritik. Er testet auf dem iPhone und veröffentlicht selbst über ChatGPT Sites.

## 2. Zwingend und frei: wie dieses Dokument zu lesen ist

- **Zwingend (Z):** technische Randbedingungen. Ein Bruch führt zu Datenverlust, Sicherheitslücken, kaputter Synchronisation oder einem nicht lauffähigen Deployment. Ändern nur mit Migration und Tests.
- **Nutzerwunsch (N):** ausdrücklich von Tim verlangt. Ändern nur nach Rückfrage bei ihm.
- **Frei (F):** frühere Design- oder Umsetzungsentscheidungen von Agents (Claude, ChatGPT/Codex). Darf hinterfragt und ersetzt werden, wenn der Ersatz besser begründet und getestet ist.

## 3. Architektur und Stack

| Schicht | Technik | Kat. |
|---|---|---|
| Hosting | ChatGPT Sites, darunter Cloudflare Workers | Z |
| Framework | Next.js App Router über `vinext` (Vite 8, `@vitejs/plugin-rsc`), React 19, TypeScript 5.9 | Z (durch Sites-Starter vorgegeben) |
| Datenbank | Cloudflare D1 (SQLite), Binding `DB`, Schema mit Drizzle (`db/schema.ts`, Migration `drizzle/0000_optimal_red_shift.sql`) | Z |
| Validierung | zod 3 an jeder Schnittstelle | Z |
| Lernplanung | `ts-fsrs` 6 (FSRS-7, Retention 0.9, Lernschritte 1m/10m) | Z: Bibliothek. F: Parameter |
| Styles | Eigenes CSS mit Tokens (nur dunkel), kein Tailwind | F |
| Identität | Header `oai-authenticated-user-id/-email/-full-name`, von Sites gesetzt (`app/chatgpt-auth.ts`, `lib/service.ts` `ownerOf`, `nameOf`) | Z |
| Push | Web Push mit VAPID (`lib/push.ts`), Cron-Handler `scheduled` in `worker/index.ts` | Z: Technik. Live nicht möglich, solange Sites keine Zeitpläne kennt (siehe Abschnitt 9). Ersatz: Kalendereintrag über `lib/reminder-calendar.ts` und `app/api/calendar` |
| Wörterbuch | Wiktionary REST (`lib/explanations.ts`), nur kurze Begriffe | Z: Datenschutzregel |

Architekturprinzipien:
- **Aktionen sind Befehle (Z).** Der Client schickt Aktionen (`{ action: { type, … } }`), und der Server wendet sie auf den neuesten Stand an (`lib/learning.ts` `apply`, rein und deterministisch). Mehrere Geräte können gleichzeitig lernen. Optimistisches Schreiben läuft über `revision` (Compare-and-swap, drei Versuche).
- **Lokal zuerst (Z).** Lernaktionen (`answer`, `rate`, `sortCard`, `undoSort`, `star`, `cardPass`, `resumeSession`, `start` mit fertig gemischter `round` sowie `continueLearn` mit expliziter `nextSessionId` und `base`-Fingerabdruck) landen zuerst in einem dauerhaften Journal im `localStorage` (`lib/learning-sync.ts` `DurableQueue`, Schlüssel `kalo-outbox-v3:<accountId>`). Noch offene Einträge aus den älteren Journalen (`kalo-outbox:` und `kalo-outbox-v2:`) werden mit unveränderten Anfrage-IDs übernommen; das alte Journal bleibt für alte Tabs erhalten, Übernahme-Wasserstände verhindern erneutes Importieren bestätigter Einträge. Sie werden mit `requestId`, `clientId` und `sequence` übertragen, der Server bestätigt sie über `syncClients`. `actionShuffle(requestId)` sorgt für dieselbe Rundenreihenfolge auf Gerät und Server. Kompatibilität mit offenen Tabs beachten.
- **Kopie auf dem Gerät.** `app/kalo/offline.ts` legt den bestätigten Stand im Cache ab, `kalo-library` im `localStorage` merkt sich Konto und Revision. Der Service Worker `public/kalo-notifications.js` hält Seite und Dateien für den Start ohne Netz bereit und zeigt Mitteilungen. Der Name bleibt, weil installierte Apps ihn registriert haben.
- **Zürcher Kalendertag (Z)** für Tagesziel, Serie, Fälligkeit und Prüfung (`dayOf` in `lib/learning.ts`).

## 4. Projektstruktur

```
app/
  layout.tsx, page.tsx      Einstieg, lädt Design/Theme aus Cookies
  globals.css               Tokens, Basis, Shell, Leiste, Controls, Formulare, Deck, Editor
  styles/learning.css       Kartenmodus, Lernrunden, Chat, Einstellungen, schmale Screens, Barrierefreiheit
  styles/mascot.css         Bewegungen von Kalo
  styles/screens.css        Tagesschleife, Profil, Statistik, Duell, Beispiele, spätere Ergänzungen
  api/workspace/route.ts    Haupt-API (GET/POST) → lib/service.ts api()
  api/calendar/route.ts     Tägliche Erinnerung als Kalendereintrag (.ics), ohne Anmeldung
  api/explain/route.ts      Wörterbuch für eine Karte → explainApi()
  mcp/route.ts              ChatGPT-Plugin (JSON-RPC MCP) → mcp()
  kalo/                     UI, eine Datei pro Ansicht
    app.tsx                 Wurzelkomponente: setzt Ansichten und Dock zusammen (~560 Zeilen)
    use-library.ts          Daten laden, Aktionen senden (mutate), Journal und Abgleich
    use-editor.ts           Editor und Import: Entwurf, Speichern, Rückfrage vor dem Verwerfen
    navigation.ts           Verlauf/Tabs (Home|Sets|Fokus|Profil), navigate, goBack
    motion.ts               Federn, Haptik, growFromPress, openDialog, trackInput, trackPress, pullToClose
    tab-bar.tsx, hold.ts, set-menu.tsx   Leiste, Halten und Gleiten, Schnellmenü
    focus-view.tsx, use-focus.ts, focus-sound.ts   Fokus-Timer und erzeugte Klänge
    exam-view.tsx, talk-view.tsx, sets-view.tsx, mascot.tsx   Probeprüfung, Plapperprobe, Sets-Tab, Kalo
    device.ts               Zahl am App-Icon, Bildschirm wach halten
    top-bar.tsx, sheet.tsx  Leiste oben mit Pillen, Fenster unten beim Daumen
    options-sheet, card-sheet, deck-menu   Lernoptionen, einzelne Karte, Menü «⋯»
    offline.ts, first-load.ts   Kopie auf dem Gerät, früher Abruf
    learn-screen.tsx, answers.tsx   Fester Rahmen aller Lernmodi, Antwortknöpfe
    focus-gate, streak-celebration, flame, storage-sheet   Hürde im Fokus, Streak, Speicher
    start-images.ts         Startbilder der installierten App
    theme.ts                Graphit-Farbe der Statusleiste inkl. Abdunkeln
    home-, deck-, card-viewer, flashcard, card-face, study-, editor-, import-, chat-,
    profile-, profile-editor, stats-, settings-, duel-view …
    examples-button.tsx     Eine Hilfe pro Karte: eigene Beispiele, Wörterbuch, ChatGPT, Lückentext
lib/
  learning.ts               Datenmodell (zod), apply(), FSRS, Fragen, Import, Digests
  learning-sync.ts          Lokales Journal, Projektion, dauerhafte Aktionen
  progress.ts               Tagesziel, Serie, Woche, Stufen, Prüfungspensum, nächster Schritt
  service.ts                API, AccountStore (D1), Profil, Bilder, MCP, explainApi
  account-pages.ts          Teilt grosse Konten auf mehrere Zeilen auf und setzt sie zusammen
  social.ts                 Freunde, Teilen, Duelle, Push-Einstellungen
  plural.ts                 Einzahl und Mehrzahl
  spelling.ts               Lockere und strenge Korrektur, abweichende Buchstaben
  exam.ts, badges.ts        Probeprüfung mit Note, Abzeichen
  talk.ts                   Plapperprobe: welche Karten in einem freien Text vorkamen
  reminder-calendar.ts      Text des Kalendereintrags für die Erinnerung
  focus.ts, sets.ts, mascot.ts   Timer, Suche und Reihenfolge, Szene und Wachstum
  examples.ts               Lösung in Beispielen ausblenden, Lückentext
  explanations.ts           Wiktionary-Abfrage und -Aufbereitung
  picture.ts                Profilbilder in eigenen Zeilen
  push.ts, legacy-preferences.ts, sample.ts, swipe.ts, viewport-lock.ts, connector*.{ts,mts}
db/schema.ts, drizzle/      D1-Schema und Migration
widgets/                    Zwei Widgets für die Claude-App, unabhängig von der Site
worker/index.ts             Worker-Einstieg: fetch (vinext) und scheduled (Push)
tests/*.test.ts             Unit- und API-Tests (node:test, In-Memory-SQLite)
tests/e2e/                  Browserprüfungen (Playwright) gegen den Dev-Server: run.mjs startet
                            karten, lernen, sets und app nacheinander, helpers.mjs gehört allen
scripts/                    Sites-Build/Dev-Wrapper, VAPID-Schlüssel, Installation, App-Symbole (icons.mjs), Startbilder,
                            design-check.ts mit design-rules.json (feste Designregeln)
docs/                       Übergaben, Pläne, Design-Doku
```

## 5. Bestehende Funktionen

- **Home:** Tagesziel und Serie, eine Hauptaktion (Weiterlernen, Jetzt wiederholen = gemischt über alle aktiven Sets, nächster Schritt), Prüfungshinweis, Prüfungspensum, Entwürfe von ChatGPT, «Zuletzt» (3 Sets), Hinweis zum Aufräumen alter Sets, wenn der Speicher voll oder das Gerät langsam wird. Erster Start: drei Wege und ein Beispielset.
- **Set:** Fortschrittslinie (grün = sitzt, orange = «Noch nicht»), Lernmodi (Lernen, Wiederholen, Karten, Pauken, Zuordnen, Probeprüfung, Plapperprobe), unterbrochene Runden, Lernoptionen (Richtung, Filter, Schreiben, Streng korrigieren), Menü ⋯ (Teilen, Duell, Mit ChatGPT lernen), Prüfungsdatum mit Pensum, Kartenliste mit Sternen.
- **Kartenmodus:** Vollbilddialog, Wischen mit Federphysik (Bewertungsknöpfe nur für Tastatur und Sprachausgabe), Rückgängig, Stern, Mischen mitten im Durchgang, Von vorne, gespeicherter Durchgang, Ergebnis-Donut, einmalige Wisch-Demo, Drehung beim Umdrehen.
- **Lernen, Pauken, Wiederholen:** Multiple Choice, danach Schreiben (eine Karte sitzt erst nach zwei geschriebenen richtigen Antworten), höchstens 4 Runden pro Einheit, Gold-Karten, Combo. Wiederholen mit 4 Stufen und angezeigtem nächstem Abstand. Wischen geht weiter. Nach einer falschen Antwort erscheint ein Beispiel.
- **Beispiele:** Feld `examples` pro Karte. Vor dem Antworten ist die Lösung durch `___` ersetzt. Wiktionary-Beispiele lassen sich übernehmen, aus Beispielen entstehen Lückentext-Karten, und «In ChatGPT vertiefen» ist eingebaut.
- **Editor und Import:** Karten, Varianten, Beispiele, Prüfung und Fach. Import aus Tab-, Semikolon- oder CSV-Text. ChatGPT-Auftrag.
- **Profil:** Bild (Ausschnitt wählbar), Name, Kennzahlen, Lernkalender, Abzeichen, Freunde (bis 50), Statistik (Woche, Fächer-Stufen, Sets), Einstellungen (Tagesziel, Töne, Erinnerungen, Speicher, Sicherung und Wiederherstellung als JSON, Chat-Link, Abmelden).
- **Steingrau-Runde (22.12.):** hellere Palette, freies Wischen, Zähler in der Fortschrittszeile, Set neu starten, Probeprüfung (`lib/exam.ts`), Abzeichen (`lib/badges.ts`, Feld `records` im Lernstand). Gerät und Server wenden Aktionen über `applyTracked` an, damit beide dieselben Bestwerte haben. Details in [site-design-choice.md](site-design-choice.md).
- **Zweite Runde (22.12.):** Sets-Tab mit Suche und Reihenfolge, Fokus-Timer mit Klang, Kalo als wachsender Taro-Keimling, Lernkalender, Schnellmenü beim Halten eines Sets, Zahl am App-Icon. Details in [site-design-choice.md](site-design-choice.md).
- **Dritte Runde (22.12.):** Start und Lernrunden ohne Netz, Leiste mit Pillen, Fenster unten, einzelne Karten direkt im Set ändern und suchen, trauriger Kalo, Gelb nur für Kalo und den Lern-Knopf. Details in [site-design-choice.md](site-design-choice.md).
- **Vierte Runde (22.12.):** feste Lernscreens ohne Verschieben, jede Prüfungsaufgabe nachträglich ansehen, Countdown beim Zuordnen, Streak-Einblendung, Hürde beim Fokus, Abzeichen mit Details, elfmal mehr Speicher, neues App-Symbol. Details in [site-design-choice.md](site-design-choice.md).
- **Fünfte Runde (22.12.):** lockere Korrektur getippter Antworten mit Schalter «Streng korrigieren» pro Set (`lib/spelling.ts`), Auffrischen vor der Prüfung, vergessene Karten sitzen nicht mehr. Details in [site-design-choice.md](site-design-choice.md).
- **Plapperprobe (23.12.):** zwei Minuten frei über ein Set reden oder schreiben, danach sieht man nur, was gefehlt hat oder verdreht klingt. Der Text bleibt auf dem Gerät und ändert den Lernplan nicht. Details in [site-design-choice.md](site-design-choice.md).
- **Quizlet-Runde (30.11.):** Vorschaukarte auf der Set-Seite, Liste nach Stand, Zuordnen-Spiel, Vorlesen, automatisches Weiter nach richtigen Antworten. Details und Begründungen in [PRODUCT-AUDIT.md](PRODUCT-AUDIT.md).
- **Sozial:** Set per Link teilen und importieren, Duell (gleiche Fragen, ein Versuch), Freunde mit gemeinsamer Serie.
- **ChatGPT-Plugin (MCP):** Werkzeuge `kalo_read_selection` (freigegebene Karten per Code, eine Stunde gültig) und `kalo_create_draft` (Entwurf, den man in der App prüft).

## 6. Datenbank und APIs

**D1, eine Tabelle (Z):** `accounts(owner TEXT PK, revision INTEGER, payload TEXT)`.
- `owner` = Konto-ID. Bis 1,45 MB (`ROW_LIMIT`) liegt der ganze Arbeitsstand als JSON in `payload` (Typ `Account` in `lib/service.ts`): `workspace` (Sets, Reviews, Fortschritt, Sitzungen, Statistik), `drafts`, `selections`, `friends` (Altfeld `partner`), `published`, `push`, `profile`, `syncClients`.
- **Grosse Konten (Z)** sind auf mehrere Zeilen verteilt (`lib/account-pages.ts`): pro Set mit Lernstand, pro Entwurf und für pausierte Runden je eine Seite `page:<owner>:<id>`, die Kontozeile listet sie auf. Eine Seite wird nie geändert, nur unter neuer ID ersetzt; so sieht ein Leser immer einen ganzen Stand. Kleine Konten bleiben eine Zeile wie bisher, eine Migration ist nicht nötig. Achtung: Ein älterer Codestand kann ein aufgeteiltes Konto nicht lesen, also vor einem Rollback der Site die Sicherung herunterladen.
- Geteilte Dinge liegen in derselben Tabelle unter Präfix-Schlüsseln: `share:<token>`, `partner:<token>` (Einladung), `duel:<token>`, `picture:<token>` (Profilbild als JPEG-Daten-URL). Echte Konto-IDs enthalten nie einen Doppelpunkt.
- Grenzen: neue Inhalte bis 16 MB (`ACCOUNT_LIMIT`), Lernaktionen bis 18 MB (`LEARNING_LIMIT`), Teilen bis 1,45 MB, 2000 Sets. D1 erlaubt [2 MB pro Zeile und höchstens 10 GB für alle Konten zusammen](https://developers.cloudflare.com/d1/platform/limits/), ein Worker [128 MB Arbeitsspeicher](https://developers.cloudflare.com/workers/platform/limits/).

**`/api/workspace`**
- `GET` ohne Parameter liefert den vollen Stand, Freunde, `pushKey` und `storage`.
- `?known=<revision>` liefert `unchanged`, wenn sich nichts geändert hat (plus Freunde).
- `?share=`, `?duel=`, `?notice=` sind Vorschauen.
- `?picture=<uuid>` liefert das Bild ohne Anmeldung (zufälliges Token, kann unbegrenzt zwischengespeichert werden).
- `POST {action}`: Lernaktionen aus `lib/learning.ts` (`save`, `delete`, `resetDeck` (Set neu starten), `star`, `addExample`, `addCard`, `start` mit optional `mixed`, `continueLearn`, `resumeSession`, `answer`, `rate`, `sortCard`, `undoSort`, `cardPass`, `setGoal`, `setDeckMeta`, `restore`), dazu `share`, `discard`, `revoke`, `profile` sowie die sozialen Aktionen aus `lib/social.ts`.
- Antworten auf Lernaktionen enthalten keine Freunde (Absicht, siehe Leistung). Schickt das Gerät `known` mit, kommt nur zurück, was sich geändert hat (`slimWorkspace`, `fullWorkspace`), mit `partial` nur die betroffenen Einträge.
- Schreibende Anfragen nur von der eigenen Seite (`Sec-Fetch-Site`, Z).

**`/api/explain` POST `{deckId, cardId}`:** Wörterbuch für eine eigene Karte.

**`/mcp`:** JSON-RPC, Protokoll `2026-07-28`. Die Werkzeugnamen sind ein Vertrag mit dem Plugin (Z).

Sicherungsformat `kalo` (früher `kartenloop`) muss lesbar bleiben (Z).

## 7. Abhängigkeiten

Exakte Versionen in `package.json`. Kritisch:
- `vinext` 1.0.0-beta.5 (Beta, an Sites gebunden)
- `@cloudflare/vite-plugin`, `wrangler` 4.92
- `ts-fsrs` 6, `zod` 3
- `playwright` 1.63.0 (exakt, passt zum vorinstallierten Chromium in Claude-Umgebungen)

Node ≥ 22.13, CI nutzt Node 24.

## 8. Wichtige Entscheidungen und Hintergründe

| Entscheidung | Grund | Kat. |
|---|---|---|
| GitHub `treemonsal/Kalo` ist die einzige Quelle, GitLab wird nicht mehr gepflegt | Wunsch von Tim (26.11.) | N |
| Sprache der UI Deutsch, Schweizer Rechtschreibung, wenige Wörter, keine Emojis | Wunsch von Tim | N |
| Orange (`--again-ink`, `--mark`) für «Noch nicht», Fälligkeit und Dringlichkeit, Grün für «Kann ich», Rot nur für falsche Antworten | Orange war von Tim bewusst gewählt («sense of urgency») | N |
| Navigation: Home und Profil links auf gemeinsamer Glasfläche, Plus separat rechts. Statistik, Einstellungen und Profil-Bearbeiten im Profil | Wunsch von Tim, angelehnt an seine App MyStyle (`hahntim518/kleiderschrank`) | N |
| Nur Graphit dunkel, keine Design- oder Farbschema-Wahl (seit 04.12.2026); vom 22.12.2026 kurz als helleres Steingrau `#242321`, seither wieder Graphit mit einem einzigen Flächenton und gelbem Hauptknopf; seit 23.12.2026 neutral (`#141414`, `#1f1f1f`, Text reinweiss) | Wunsch von Tim nach Bildvergleich | N |
| Feste Designregeln in [DESIGN.md](DESIGN.md), geprüft von `npm run design`: nichts, was nach KI aussieht (Creme, Serifen, Farbstriche, Verläufe, Glitzersterne) | Wunsch von Tim (23.12.2026). Cremeweiss und Serifenschrift hat er am selben Tag auch in Kalo abgewählt | N |
| Vier Tabs Home, Sets, Fokus, Profil mit Plus daneben | Wunsch von Tim (22.12.2026) | N |
| Kalo als gelber Taro-Keimling mit vielen Tätigkeiten, Farbe `--brand #ffc94d` | Von Tim aus vier Entwürfen gewählt; frühere Figuren (Karte, Lesezeichen) hat er verworfen, weil sie zu sehr an Claude erinnerten | N |
| Blätter wachsen mit dem Tagesziel, Szenenwahl, Orange `#ff8f2e` | Umsetzung durch Claude | F |
| Gelb nur für Kalo und den einen Lern-Knopf | Wunsch von Tim (22.12.2026), Vorbild Pinterest und Claude | N |
| Kalo ist auch traurig: Runde abbrechen, aufhören zu lernen | Wunsch von Tim (22.12.2026). Anlässe und Schwellen sind Umsetzung (F) | N |
| Aufbau nah an der Claude-App, trotzdem eigenes Aussehen. Pillen nur dort, wo man tippen kann | Wunsch von Tim (22.12.2026, vierte Runde) | N |
| Lernscreens stehen fest, nichts springt, «Weiter» überall am selben Ort | Wunsch von Tim (22.12.2026) | N |
| Kartenmodus ohne sichtbare Bewertungsknöpfe und ohne Überspringen, dafür Stern unten rechts | Wunsch von Tim (22.12.2026) | N |
| Fokus lässt sich nur mit Hürde anhalten | Wunsch von Tim (22.12.2026). Durchatmen, Halten, Karte lösen sind Umsetzung (F) | N |
| Leiste unten nur mit Symbolen, Plus wird auf Erstellseiten zum Minus | Wunsch von Tim (22.12.2026) | N |
| App-Symbol: Kalos Gesicht schwarzweiss, Nahaufnahme | Wunsch von Tim (22.12.2026), Vorbild Duolingo | N |
| Tippgefühl: Druck sofort sichtbar, Halten, Gleiten, Fenster wegziehen | Wunsch von Tim, Vorbild Claude-App | N |
| Zähler im Kartenmodus weiss, Farbe nur als kurzes Aufleuchten. Karte folgt dem Finger in jede Richtung | Wunsch von Tim (21.12.) | N |
| Vorlesesprache in den Lernoptionen statt auf der Karte, jedes Set auf Home nur einmal | Von Tim bestätigt (21.12.) | N |
| Animationen 20 % ruhiger, nichts soll gestresst wirken. Ansichten und Dialoge wachsen aus dem Druckpunkt | Wunsch von Tim | N (Werte F) |
| Fortschrittslinie ohne Leuchten, Zahl mittig im Ring, kein blauer Fokusring nach Tippen | Rückmeldung von Tim vom iPhone | N |
| Getippte Antworten werden locker korrigiert, streng nur auf Wunsch pro Set | Wunsch von Tim (22.12.2026). Welche Abweichung noch zählt, ist Umsetzung (F) | N |
| Karten kommen vor der Prüfung nochmals, verteilt auf bis zu vier Tage | Der Abstand allein kennt keinen Termin | F |
| Lernen: Multiple Choice zählt nicht als «sitzt», Schreiben schon. Max. 4 Runden | Lernwirksamkeit | F |
| «Kann ich» im Kartenmodus = FSRS-Stufe 2 («Schwer») | Selbsteinschätzung zählt weniger als eine Antwort | F |
| «Jetzt wiederholen» mischt alle aktiven Sets derselben Richtung | Abwechselndes Üben wie in der Prüfung | F |
| Die Karte darunter bleibt leer, bis die obere weggewischt wird. Lösung in Beispielen ausgeblendet | Kein Vorab-Verraten | F |
| Profilbild in eigener Zeile mit Token-URL | Antworten bleiben klein | F (Grenze Z) |
| Lernantworten ohne Freunde, Freunde parallel lesen | Bei 50 Freunden 50 Abfragen pro Wischen | F |
| Kein Schriftzug in der Lernzeile | Rückmeldung von Tim, die Leiste war «nicht gut gelöst» | N |
| Wiktionary statt bezahlter KI für Erklärungen | Keine Kosten, keine fremde Datenweitergabe ausser kurzen Begriffen | Z (Datenschutz), Anbieter F |

## 9. Bekannte Probleme und technische Schulden

1. **Ganzes Konto pro Aktion.** Jede Aktion liest das ganze Konto; geschrieben wird bei grossen Konten nur das betroffene Set. Mit 15,5 MB (rund 28'000 Karten) startet die App auf einem viermal gebremsten Prozessor in gut 3 Sekunden, ein Wisch bleibt schnell, ein Stern dauert rund 2 Sekunden. Wer mehr will, muss Sets einzeln laden und das Journal darauf ausrichten.
2. **Push-Erinnerungen** sind gebaut, laufen live aber nicht. Secrets lassen sich in Sites eintragen, Zeitpläne nicht: Die [Sites-Doku](https://learn.chatgpt.com/docs/sites) kennt keinen Cron und schliesst Hintergrunddienste aus (Stand 22.12.2026). Dafür bräuchte es einen Zeitgeber ausserhalb, der eine Route aufruft (zum Beispiel GitHub Actions, kostet Laufzeit). Bis dahin trägt «Einstellungen, Erinnerung» einen täglichen Termin im Kalender des Handys ein.
3. **Nie auf echtem iPhone systematisch geprüft:** Haptik (Trick mit verstecktem Switch), Abdunkeln der Statusleiste über `theme-color`, Gesten, Silbentrennung.
4. **Deploy ist manuell:** Merge auf GitHub ≠ Live. Das Quellrepo von Sites ist getrennt, Tim stösst Updates an.
5. **Mehrere Agents arbeiten parallel** (Claude und ChatGPT/Codex pushen auf `main`). Vor jeder Arbeit `git fetch origin main` und darauf aufbauen.
6. **Alte Übergaben** in `docs/` (13., 18. und 26.11.2026) sind Geschichte. Dieses Dokument gilt.
7. **Altlasten:**
   - Remote-Branch `sync/gitlab-main-20261126` und alte `codex/*`- und `claude/*`-Branches existieren noch (das Löschen wurde von der Umgebung blockiert).
   - Feld `partner` (Alt) neben `friends`.
   - `undefined/`-Ordner (Testartefakt, ignoriert).
8. **Wörterbuch:** nur englisches Wiktionary, Sprache per Heuristik, Bedeutungswahl heuristisch.
9. **Grosse Dateien:** `lib/learning.ts` mit rund 870 Zeilen. CSS auf vier Dateien verteilt, Reihenfolge wichtig.
10. **E2E** braucht den Dev-Server mit Mock-Anmeldung und setzt das Testkonto per `restore` zurück.
11. Eine vollständige ChatGPT-Plugin-Sitzung ist nie Ende-zu-Ende geprüft.

## 10. Lokale Entwicklung und Tests

```sh
npm ci
npm run build
npx --no-install wrangler d1 execute DB --file drizzle/0000_optimal_red_shift.sql --config dist/server/wrangler.json --local --persist-to .wrangler/state   # einmal pro neuer DB
npm run dev                 # http://127.0.0.1:5173, Mock-Anmeldung seedy@sites.test
npm run lint && npm run typecheck && npm test && npm run build
npm run e2e                 # braucht laufenden Dev-Server
```

- Testkonto leeren: `POST /api/workspace {action:{type:"restore",data:{decks:[],session:null,reviews:{},progress:{},mistakes:{}}}}` oder `wrangler d1 execute … --command "DELETE FROM accounts"`.
- Die Wisch-Demo im ersten Kartenmodus mit `localStorage.setItem("kalo-swipe-demo","done")` abschalten.
- Unit-Tests: 217 grün, Browserprüfungen: 57 grün (23.12.2026). `KALO_ONLY="Name"` startet einzelne Browserprüfungen.

## 11. Git, CI und Deploy

- Quelle: GitHub `treemonsal/Kalo`, Branch `main`.
- Arbeit auf eigenem Branch, Pull Request, Squash-Merge. Push und Merge nur, wenn Tim es verlangt.
- CI `.github/workflows/checks.yml`: `npm ci`, lint, test, typecheck, build, Playwright Chromium, Migration der lokalen D1, Dev-Server, `npm run e2e`. Ein Merge erst bei grüner CI.
- In Claude-Cloud-Sitzungen ist der GitHub-MCP abgeschaltet. Für PRs und CI `gh api` (REST) verwenden, Git-Push über die konfigurierte Remote. Commit-Nachrichten auf Deutsch, mit Co-Author-Zeile laut Sitzungsvorgabe.
- Deploy: ChatGPT Sites (manuell durch Tim). GitLab `hahntim518/kalo` und die `.gitlab-ci.yml` sind Altlasten.

## 12. Werkzeuge für Agents (Stand dieser Sitzung, kann variieren)

- **Skills:**
  - `anthropic-skills:harte-review`: harte Code-Review
  - `anthropic-skills:design`: Bauen, Unslop, Review, Motion, Mobile
  - `code-review`, `security-review`, `simplify`, `run`, `init`
  - `artifact-design` und `artifact-capabilities` für Artifacts
  - Lern-Skills (`studypath:*`, `study-desk:*`)
  - Der Skill `learning-framework:*` war nicht verfügbar.
- **MCP-Server:** `claude-code-remote` (Sessions, Umgebung, PR-Abos), Figma, Notion, Whimsical, Google Drive/Docs/Sheets/Slides/Calendar/Gmail, Todoist, Hugging Face, browser-use, Claude Docs. Mobbin muss angemeldet werden. GitHub-MCP abgeschaltet, stattdessen `gh api`.
- **Umgebung:** Playwright/Chromium vorinstalliert (`require('playwright')`, kein `playwright install`). Ausgehender Verkehr über einen Proxy. Wiktionary ist erreichbar.

## 13. Offene und nicht abgeschlossene Punkte

- **Quizlet-Ideen:** am 30.11. auf Tims Auftrag umgesetzt (blätterbare Karte, Zähler, Liste nach Stand, Aussprache, kurze Ermutigungen, Zuordnen). Ursprüngliche Liste:
  - blätterbare Karte direkt auf der Set-Seite
  - Zähler «Noch nicht» und «Kann ich» links und rechts im Kartenmodus
  - Kartenliste nach Stand gruppiert
  - Aussprache per Browser-Stimme
  - sparsame kurze Ermutigungen
  - Spielmodus «Zuordnen» auf Zeit

  Vor dem Bau bei Tim nachfragen.
- Kalendereintrag auf einem echten iPhone prüfen (auch aus der installierten App), Entscheid zu Push mit Zeitgeber ausserhalb von Sites, iPhone-Prüfung, ob die zuletzt gemergten Stände in Sites veröffentlicht sind (bei Tim erfragen).
- README auf diesen Stand bringen, alte Branches aufräumen (Rechte nötig).

Ältere Dokumente (Historie, teils überholt):
- [Designregeln](DESIGN.md): fest, gültig.
- [Design und Verhalten](site-design-choice.md): laufend ergänzte Liste der Verhaltensentscheidungen, gültig.
- [GitHub-Übergabe 26.11.](2026-11-26-github-handoff.md)
- [Release-Review 26.11.](2026-11-26-release-review.md)
- [Sites-Übergabe 18.11.](2026-11-18-sites-handoff.md)
- [Anforderungsprüfung 13.11.](2026-11-13-requirements-audit.md)
- [Pläne](plans/)
