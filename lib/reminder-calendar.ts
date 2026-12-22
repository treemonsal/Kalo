import { dayOf } from "./learning.ts";

/**
 * A daily learning reminder as a calendar entry. The phone's own calendar rings, so it works with Kalo closed and
 * without any scheduled job on the server, which ChatGPT Sites does not offer.
 */
export const REMINDER_TIMES = ["06:15", "06:45", "07:15", "12:00", "16:30", "18:00", "19:30", "20:30", "21:30"];

const clock = new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Null for anything that is not a time like 19:30. The first entry is always still ahead. */
export function reminderCalendar(time: string, home: string, now: number) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  // Advance the Zurich calendar date, not the instant: a spring Sunday is only 23 hours long.
  const today = dayOf(now);
  const first = (clock.format(now) < time ? today
    : new Date(Date.parse(today + "T00:00:00Z") + 86_400_000).toISOString().slice(0, 10)).replaceAll("-", "");
  const stamp = new Date(now).toISOString().replace(/[-:]|\.\d+/g, "");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Kalo//Erinnerung//DE", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    // The same UID with a higher sequence: added again with another time, it replaces the old entry where the calendar allows it.
    "BEGIN:VEVENT", "UID:kalo-taeglich-lernen", "SEQUENCE:" + Math.max(0, Math.floor((now - Date.UTC(2025, 0, 1)) / 1000)), "DTSTAMP:" + stamp,
    // Without a time zone the entry follows the phone, so half past seven stays half past seven on holiday.
    "DTSTART:" + first + "T" + time.replace(":", "") + "00", "DURATION:PT10M", "RRULE:FREQ=DAILY", "TRANSP:TRANSPARENT",
    "SUMMARY:Karten lernen mit Kalo", "DESCRIPTION:" + home, "URL:" + home,
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Karten lernen mit Kalo", "TRIGGER:PT0M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}
