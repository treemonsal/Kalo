import assert from "node:assert/strict";
import test from "node:test";
import { REMINDER_TIMES, reminderCalendar } from "../lib/reminder-calendar.ts";

const home = "https://kalo.example/";
const field = (text: string, name: string) => text.split("\r\n").find(line => line.startsWith(name + ":"))?.slice(name.length + 1);

test("Kalender-Erinnerung: täglich, mit Alarm, erster Termin immer in der Zukunft", () => {
  const noon = Date.parse("2026-12-22T12:00:00+01:00");
  const evening = reminderCalendar("19:30", home, noon)!;
  assert.equal(field(evening, "DTSTART"), "20261222T193000", "heute, die Zeit kommt noch");
  assert.equal(field(evening, "RRULE"), "FREQ=DAILY");
  assert.equal(field(evening, "TRIGGER"), "PT0M", "klingelt zur vollen Zeit");
  assert.equal(field(evening, "TRANSP"), "TRANSPARENT", "blockiert keinen Termin");
  assert.equal(field(evening, "URL"), home);
  assert.equal(field(reminderCalendar("06:45", home, noon)!, "DTSTART"), "20261223T064500", "heute vorbei, also morgen");
  assert.equal(field(reminderCalendar("12:00", home, noon)!, "DTSTART"), "20261223T120000", "genau jetzt zählt als vorbei");
  // Shortly after midnight in Zurich it is still yesterday in UTC.
  assert.equal(field(reminderCalendar("06:15", home, Date.parse("2026-07-01T00:10:00+02:00"))!, "DTSTART"), "20260701T061500");
  assert.equal(field(reminderCalendar("06:15", home, Date.parse("2026-12-31T23:30:00+01:00"))!, "DTSTART"), "20270101T061500");
});

test("Kalender-Erinnerung: gültige Datei, spätere Einträge ersetzen frühere", () => {
  const now = Date.parse("2026-12-22T12:00:00Z");
  const text = reminderCalendar("19:30", home, now)!;
  assert.ok(text.startsWith("BEGIN:VCALENDAR\r\n") && text.endsWith("END:VCALENDAR\r\n"));
  assert.ok(text.split("\r\n").every(line => new TextEncoder().encode(line).length <= 75), "keine zu lange Zeile");
  assert.equal(text.replaceAll("\r\n", "").includes("\n"), false);
  const later = reminderCalendar("20:30", home, now + 60_000)!;
  assert.equal(field(later, "UID"), field(text, "UID"));
  assert.ok(Number(field(later, "SEQUENCE")) > Number(field(text, "SEQUENCE")) && Number(field(later, "SEQUENCE")) < 2 ** 31);
  for (const time of REMINDER_TIMES) assert.ok(reminderCalendar(time, home, now), time);
  for (const time of ["", "24:00", "7:15", "19:60", "19:30\r\nX:1"]) assert.equal(reminderCalendar(time, home, now), null, JSON.stringify(time));
});

test("Am Vorabend der Sommerzeit bleibt der nächste Kalendertag erhalten", () => {
  const late = Date.parse("2027-03-27T23:45:00+01:00");
  const next = reminderCalendar("06:45", home, late)!;
  assert.equal(field(next, "DTSTART"), "20270328T064500");
  const changed = reminderCalendar("07:15", home, late + 5000)!;
  assert.equal(field(next, "UID"), field(changed, "UID"));
  assert.ok(Number(field(changed, "SEQUENCE")) > Number(field(next, "SEQUENCE")));
});
