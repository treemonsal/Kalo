import { reminderCalendar } from "../../../lib/reminder-calendar";

export const dynamic = "force-dynamic";
/** Holds nothing personal, so it needs no sign-in. Phones open the entry with a button to add it. */
export function GET(request: Request) {
  const url = new URL(request.url);
  const entry = reminderCalendar(url.searchParams.get("time") ?? "", url.origin + "/", Date.now());
  if (!entry) return Response.json({ error: "Diese Uhrzeit ist ungültig." }, { status: 400 });
  return new Response(entry, { headers: {
    "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="kalo-erinnerung.ics"', "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
  } });
}
