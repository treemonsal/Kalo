// Kalo in the background: starts the app without a connection and shows reminders.
// The name stays, because installed apps have already registered this file.
const FILES = "kalo-files";
const LIBRARY = "kalo-library";
const PATIENCE = 2500;
const MOST_FILES = 160;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil((async () => {
  // The symbols from before the change to Kalo's face are not needed any more.
  const cache = await caches.open(FILES);
  await Promise.all((await cache.keys()).filter(key => new URL(key.url).pathname.startsWith("/kalo-brown")).map(key => cache.delete(key)));
  await self.clients.claim();
})()));

/** Files with a version in their name, fonts and icons never change under the same address. */
const lasting = path => path.startsWith("/_next/static/") || path.startsWith("/fonts/") || path.startsWith("/kalo-gesicht");

async function file(request) {
  const cache = await caches.open(FILES);
  const kept = await cache.match(request);
  if (kept) return kept;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    await cache.put(request, response.clone()).catch(() => undefined);
    // Files of old versions go first; the page itself is always written last.
    const files = (await cache.keys()).filter(key => new URL(key.url).pathname.startsWith("/_next/static/"));
    await Promise.all(files.slice(0, Math.max(0, files.length - MOST_FILES)).map(key => cache.delete(key)));
  }
  return response;
}

/** Keeps the page for the next start without a connection. Signed out, nothing of the account stays on the device. */
async function remember(response) {
  const text = await response.text();
  if (text.includes("kaloFirstLoad")) {
    const cache = await caches.open(FILES);
    await cache.delete("/");
    await cache.put("/", new Response(text, { headers: { "content-type": "text/html; charset=utf-8" } }));
  } else if (text.includes("signin-with-chatgpt")) {
    await caches.delete(LIBRARY);
    await (await caches.open(FILES)).delete("/");
  }
}

/** The newest version whenever the network answers in time, otherwise the page from the last visit. */
async function page(event) {
  const online = fetch(event.request);
  event.waitUntil(online.then(response => response.ok && response.type === "basic" ? remember(response.clone()) : undefined).catch(() => undefined));
  const kept = await (await caches.open(FILES)).match("/");
  if (!kept) return online;
  const late = new Promise(resolve => setTimeout(() => resolve(kept), PATIENCE));
  return Promise.race([online.then(response => response.status >= 500 ? kept : response, () => kept), late]);
}

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (event.request.mode === "navigate" && url.pathname === "/") event.respondWith(page(event));
  else if (lasting(url.pathname)) event.respondWith(file(event.request));
  else if (url.pathname.startsWith("/signout-with-chatgpt")) event.waitUntil(Promise.all([caches.delete(LIBRARY), caches.open(FILES).then(cache => cache.delete("/"))]));
});

// Push arrives without content. The text comes from the server, so it always reflects the current learning state.
self.addEventListener("push", event => {
  event.waitUntil((async () => {
    let text = { title: "Kalo", body: "Zeit für eine kurze Lerneinheit." };
    try {
      const response = await fetch("/api/workspace?notice=1", { credentials: "include", cache: "no-store" });
      if (response.ok) text = await response.json();
    } catch { /* Keep the general text. */ }
    await self.registration.showNotification(text.title, { body: text.body, icon: "/kalo-gesicht-2-192.png", badge: "/kalo-gesicht-2-marke-96.png", tag: "kalo-review" });
  })());
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const home = new URL("/", self.location.origin).href;
    const existing = windows.find(client => client.url.startsWith(home));
    if (existing) await existing.focus();
    else await self.clients.openWindow(home);
  })());
});
