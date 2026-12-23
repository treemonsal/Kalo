# Kalo: Designregeln

Feste Regeln von Tim. Vor jeder sichtbaren Änderung lesen. Wer davon abweichen will, fragt zuerst.

Prüffrage: Name zudecken. Erkennt man Kalo trotzdem sofort?

## Was nur diese App hat

Eine gelbe Figur und ein gelber Knopf. Sonst ist nichts gelb.

Immer:

- Gelb heisst: hier geht das Lernen weiter
- Orange heisst fällig, Grün heisst gewusst
- Die Karte klebt am Finger

Nie:

- Gelb als Schmuck
- Mehr als eine Figur pro Ansicht

## Farben

| Farbe | Wofür |
|---|---|
| `#161513` | Hintergrund |
| `#211f1d` | Flächen |
| `#2b2926` | Lernkarte, runde Knöpfe, Menüs |
| `#efe9de` | Text |
| `#ffc94d` | weiterlernen und die Figur |
| `#ff8f2e` | fällig, noch nicht |
| `#74dcae` | gewusst |
| `#ff8fa0` | falsch |

## Kommt in keiner App vor

- Kein Creme, kein Papier, kein Ziegelrot. Neutrales Grau, die Farbe bringt der Inhalt.
- Keine Serifen im Titel. Eine klare, fette Schrift.
- Kein kleines Etikett über dem Titel. Der Titel sagt es selber.
- Kein Farbstrich am Rand einer Box. Die ganze Fläche oder gar nichts.
- Kein Glitzerstern für Claude. Der Knopf sagt, was passiert.
- Keine 3D-Kante, kein Stempel, kein Wachssiegel. Flach.
- Keine drei gleichen Kärtchen mit Symbol. Eine Liste, die man lesen kann.
- Kein Verlauf, kein Leuchten, kein Glas als Schmuck. Eine Farbe, ganz.

## Gilt in jeder App

- Pro Ansicht ein voll gefüllter Hauptknopf.
- Eine Akzentfarbe. Farben mit fester Bedeutung zählen als Inhalt.
- Eine Schriftfamilie. Der Titel ist gross, fett und linksbündig.
- Grautöne sind neutral: Rot, Grün und Blau liegen höchstens 6 von 255 auseinander.
- Tippflächen mindestens 44 px. Abstände 4, 8, 12, 16, 24, 32.
- Bewegung höchstens 300 ms und nur als Antwort auf den Finger. Ausgenommen sind Figuren und Bewegung, die etwas zeigt. Bei reduzierter Bewegung steht alles still.

## Ausnahmen heute

- Text und Hauptknöpfe sind cremeweiss, der Graphit ist leicht warm. Der Gruss und die Karten stehen in einer Serifenschrift. Beides bleibt, bis Tim es ändern will.
- Bewegung ist absichtlich ruhiger als anderswo: Ansichten brauchen knapp 400 ms, Rückmeldungen beim Lernen bis 500 ms.
- Einzelne erlaubte Stellen stehen mit Grund in `scripts/design-rules.json`. Eine neue kommt nur dazu, wenn Tim zugestimmt hat.

## Prüfen

`npm run design` findet verbotene Farben, Schriften, Kanten, Verläufe, Sterne und Emojis. Es läuft mit den Tests in der CI, und bei Rot wird nicht gemergt. Aufbau, Titel und Hauptknopf prüft man am Bild, auf dem Handy und breit.
