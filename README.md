# Kalo

Webapp für Karteikarten, adaptive Lernrunden, Pauken und fällige Wiederholungen mit FSRS. Die persönliche Lernbibliothek wird pro ChatGPT Konto gespeichert.

[Live App öffnen](https://kartenloop.netteddrive.chatgpt.site/)

## Weiterarbeit

Zuerst [docs/HANDOVER.md](docs/HANDOVER.md) und [CLAUDE.md](CLAUDE.md) lesen: Architektur, Entscheidungen, offene Punkte. Quelle ist GitHub `main`. Die älteren Übergaben in `docs/` zeigen nur noch, wie Kalo entstanden ist.

## Entwickeln

Mit Node.js 24 im Projektordner ausführen:

```sh
npm ci
npm run build
npx --no-install wrangler d1 execute DB --file drizzle/0000_optimal_red_shift.sql --config dist/server/wrangler.json --local --persist-to .wrangler/state
npm run dev
```

Führe den Datenbankbefehl einmal pro neuer lokaler Datenbank aus. Die Vorschau meldet dich mit einem lokalen Testkonto an. Für eine Vorschau des gebauten Workers verwende nach der Migration `npm start`.

Vor jedem Commit: `npm run lint && npm run typecheck && npm test && npm run build`, dazu mit laufendem Dev-Server `npm run e2e`. Dieselben Prüfungen laufen auf GitHub bei jedem Pull Request. Die Live App veröffentlicht Tim von Hand über ChatGPT Sites, ein Merge allein ändert sie nicht.

React und TypeScript verwenden den Sites Starter. Die Website und das Plugin nutzen dieselbe durch Sites bestätigte Identität. D1 speichert den Arbeitsstand pro Konto. Aktionen sind Befehle und werden auf den neuesten Stand angewendet, so können zwei Geräte gleichzeitig lernen. Nur ein Editor, dessen Set inzwischen anderswo geändert wurde, wird abgelehnt. Für die Berechnung der Wiederholungen gilt der Kalendertag in Zürich.

## ChatGPT verbinden

Kalo im gewünschten Chat unter den persönlichen Plugins aktivieren. Für eine Lernauswahl in der App Karten auswählen, freigeben und den Auftrag in den Chat kopieren. Der Code verfällt nach einer Stunde und funktioniert mit dem eigenen Konto. Aus Lernstoff im Chat kann das Plugin einen Entwurf erstellen. Er erscheint auf Home unter «Entwurf prüfen» und wird dort als Set gespeichert.

Die Hilfe an einer Karte zeigt eigene Beispiele und für kurze Begriffe Bedeutungen aus Wiktionary. Das ist keine Antwort von ChatGPT. «In ChatGPT vertiefen» kopiert einen Auftrag und öffnet den hinterlegten Chat; der Auftrag muss dort eingefügt werden. Bei langen Texten oder fehlenden Einträgen wird keine Erklärung vorgetäuscht.

Bei fehlendem Plugin kannst du den Lernauftrag mit den Karten kopieren oder erstellte Karten als Text importieren. Eine Karte pro Zeile, getrennt durch einen Tabulator.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `lib/learning.ts` | Lernlogik: Sets, Runden, FSRS-Planung, Import. Reine Funktionen, gut testbar |
| `lib/service.ts` | API für die Website und das ChatGPT Plugin (MCP) |
| `lib/explanations.ts` | Begrenzte Wörterbuchabfragen und sichere Aufbereitung beider Begriffe |
| `lib/social.ts` | Mehrere Freunde, Freigaben und Duelle |
| `lib/learning-sync.ts` | Journal auf dem Gerät: Antworten gehen auch ohne Netz nicht verloren |
| `app/kalo/` | Oberfläche, eine Datei pro Ansicht (`home-view`, `deck-view`, `study-view` ...) |
| `tests/` | Unit-Tests, in `tests/e2e/` die Prüfungen im Browser |

## Lernerinnerungen

In den Einstellungen trägt Kalo eine tägliche Erinnerung in den Kalender des Handys ein (`/api/calendar?time=19:30`, `lib/reminder-calendar.ts`). Das klingelt auch bei geschlossener App und braucht keinen Server.

Der Code für Push-Mitteilungen ist vorhanden, läuft auf ChatGPT Sites aber nicht: Sites kennt laut Doku keine Zeitpläne (Stand 22.12.2026). Auf einem anderen Hoster braucht der Server:

1. Ein Schlüsselpaar: `node scripts/vapid-keys.mjs`. Die beiden Werte als Secrets `VAPID_PUBLIC_KEY` und `VAPID_PRIVATE_KEY` hinterlegen, optional `VAPID_SUBJECT` (zum Beispiel `mailto:du@example.com`).
2. Einen Cron-Trigger alle 15 Minuten (`*/15 * * * *`), der den `scheduled`-Handler in `worker/index.ts` aufruft.

Sobald ein Schlüssel da ist, ersetzt der Schalter «Mitteilungen» den Kalendereintrag. Auf dem iPhone kommen Push-Mitteilungen nur an, wenn Kalo über das Teilen-Menü zum Home-Bildschirm hinzugefügt wurde.
