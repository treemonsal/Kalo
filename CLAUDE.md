# Kalo: Hinweise für Claude

Zuerst [docs/HANDOVER.md](docs/HANDOVER.md) lesen: Architektur, Daten, APIs, Entscheidungen, offene Punkte.

## Regeln

- **Quelle:** GitHub `treemonsal/Kalo`, Branch `main`. Vor jeder Arbeit `git fetch origin main` und darauf aufbauen: Andere Agents (ChatGPT/Codex) pushen parallel. GitLab nicht mehr verwenden.
- **Push und Merge** nur, wenn der Nutzer es verlangt. Arbeit auf eigenem Branch, Pull Request, Squash-Merge erst bei grüner CI.
- **Sprache:** Antworten und UI-Texte auf Deutsch mit Schweizer Rechtschreibung (ss statt ß). Kurz, direkt, ehrliche Kritik. Keine Emojis.
- **Zwingend vs. frei:** Entscheidungen in HANDOVER.md sind markiert:
  - Z = technisch zwingend
  - N = Nutzerwunsch, nur nach Rückfrage ändern
  - F = frei hinterfragbar
- **Nicht brechen:** Aktionen als Befehle mit `revision`, lokales Journal (`lib/learning-sync.ts`), Tabelle `accounts`, MCP-Werkzeugnamen, Sicherungsformat `kalo`, Zürcher Kalendertag, nur kurze Begriffe an Wiktionary.
- **Designregeln:** [docs/DESIGN.md](docs/DESIGN.md) vor jeder sichtbaren Änderung lesen. `npm run design` prüft sie, auch als Teil von `npm test`. Ausnahmen nur mit Zustimmung von Tim. `scripts/design-check.ts` ist in Kalo, Inkloop und MyStyle dieselbe Datei.
- **Verhaltensänderungen** in [docs/site-design-choice.md](docs/site-design-choice.md) nachführen.

## Prüfen vor jedem Commit

```sh
npm run lint && npm run typecheck && npm test && npm run build
npm run dev   # in zweitem Terminal, dann:
npm run e2e
```

Neue lokale Datenbank einmal migrieren: siehe HANDOVER.md, Abschnitt 10. Neue Abläufe bekommen einen Unit-Test (`tests/*.test.ts`) und bei Gesten oder UI eine Browserprüfung (`tests/e2e/`, nach Bereich aufgeteilt).

## Deploy

Ein Merge auf GitHub veröffentlicht nichts. Der Nutzer veröffentlicht manuell über ChatGPT Sites.
