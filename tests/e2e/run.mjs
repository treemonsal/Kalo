// Browser checks for the flows that unit tests cannot see: gestures, examples, navigation, small screens.
// Run against a running dev server: `npm run dev` in one terminal, `npm run e2e` in another (or set KALO_URL).
// KALO_ONLY="Probeprüfung|Home" runs only the matching scenarios.
import { results } from "./helpers.mjs";

// One after the other: all scenarios share the one account of the dev server.
for (const part of ["karten", "lernen", "sets", "app"]) await import("./" + part + ".e2e.mjs");

for (const [state, text] of results) console.log((state === "ok" ? "ok   " : "FAIL ") + text);
const failed = results.filter(([state]) => state !== "ok").length;
console.log(results.length - failed + " von " + results.length + " Browserprüfungen bestanden");
process.exit(failed ? 1 : 0);
