import type { Data } from "./types";

/**
 * Kalo starts like an installed app: at once, and also without a connection. The last confirmed state of the account
 * stays on this device; ratings that are still open wait in their own journal (lib/learning-sync.ts) and are applied on
 * top. public/kalo-notifications.js keeps the page and its files and forgets everything when someone signs out.
 */
export const LIBRARY_CACHE = "kalo-library";
/** Owner and revision of the copy, readable before the app itself has loaded. */
export const LIBRARY_KEY = "kalo-library";
const FILES_CACHE = "kalo-files";
const WORKER = "/kalo-notifications.js";
const addressOf = (owner: string) => "/kalo-library/" + encodeURIComponent(owner);

export async function savedLibrary(owner: string): Promise<Data | null> {
  try {
    const copy = await (await caches.open(LIBRARY_CACHE)).match(addressOf(owner));
    return copy ? await copy.json() as Data : null;
  } catch { return null; }
}

/** Returns how many milliseconds this device needs to write the whole library out: an honest measure of how heavy it has become here. */
export async function keepLibrary(owner: string, data: Data) {
  const started = performance.now();
  const text = JSON.stringify(data);
  const took = performance.now() - started;
  try {
    const cache = await caches.open(LIBRARY_CACHE);
    // One device, one account: a copy of somebody else does not stay behind.
    for (const key of await cache.keys()) if (new URL(key.url).pathname !== addressOf(owner)) await cache.delete(key);
    await cache.put(addressOf(owner), new Response(text, { headers: { "content-type": "application/json" } }));
    localStorage.setItem(LIBRARY_KEY, JSON.stringify([owner, data.revision]));
  } catch { /* Without room or permission the app simply loads from the server, as before. */ }
  return took;
}

/** Registers the worker and hands it the files this visit already loaded, so the very next start works offline. */
export async function keepApp() {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator) || !("caches" in window)) return;
  try {
    await navigator.serviceWorker.register(WORKER);
    await navigator.serviceWorker.ready;
    const files = performance.getEntriesByType("resource").map(entry => entry.name)
      .filter(name => name.startsWith(location.origin + "/") && /\/(_next\/static|fonts)\/|\/kalo-gesicht/.test(name));
    const cache = await caches.open(FILES_CACHE);
    const known = new Set((await cache.keys()).map(key => key.url));
    await Promise.all([...new Set(files)].filter(name => !known.has(name)).map(name => cache.add(name).catch(() => undefined)));
    if (!known.has(location.origin + "/")) {
      const page = await fetch("/", { cache: "no-store" });
      if (page.ok && !page.redirected && (await page.clone().text()).includes("kaloFirstLoad")) await cache.put("/", page);
    }
    await navigator.storage?.persist?.();
  } catch { /* Offline start is an extra; nothing else depends on it. */ }
}
