import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const PAGE = "<script>window.kaloFirstLoad=1</script>";
const SIGNED_OUT = '<a href="/signin-with-chatgpt?return_to=%2F">Anmelden</a>';

/** The worker with a small stand-in for the browser: a cache, a network that can fail and one navigation at a time. */
function worker() {
  const stores = new Map<string, Map<string, Response>>();
  const address = (key: string | Request) => new URL(typeof key === "string" ? key : key.url, "https://app.test").href;
  const open = async (name: string) => {
    const store = stores.get(name) ?? stores.set(name, new Map()).get(name)!;
    return {
      match: async (key: string | Request) => store.get(address(key))?.clone(),
      put: async (key: string | Request, value: Response) => { store.set(address(key), value); },
      delete: async (key: string | Request) => store.delete(address(key)),
      keys: async () => [...store.keys()].map(url => ({ url })),
    };
  };
  const handlers: Record<string, (event: unknown) => void> = {};
  const net: { reply: (url: string) => Promise<Response> } = { reply: async () => { throw new TypeError("offline"); } };
  const basic = (response: Response) => Object.defineProperty(response, "type", { value: "basic" });
  const self = { location: new URL("https://app.test/"), addEventListener: (type: string, handler: (event: unknown) => void) => { handlers[type] = handler; }, skipWaiting() {}, clients: { claim: async () => undefined } };
  vm.runInNewContext(readFileSync(new URL("../public/kalo-notifications.js", import.meta.url), "utf8"), {
    self, URL, Response, Promise, setTimeout: (run: () => void) => setTimeout(run, 20).unref?.() ?? undefined,
    caches: { open, delete: async (name: string) => stores.delete(name) },
    fetch: async (request: { url: string }) => basic(await net.reply(request.url)),
  });
  const visit = async (path: string, mode = "navigate", method = "GET") => {
    let answer: Promise<Response> | undefined;
    const work: Promise<unknown>[] = [];
    handlers.fetch({ request: { url: "https://app.test" + path, mode, method }, respondWith: (value: Promise<Response>) => { answer = value; }, waitUntil: (value: Promise<unknown>) => { work.push(value); } });
    const result = answer && await answer.then(response => response.text(), () => "Fehler");
    await Promise.all(work);
    return result;
  };
  return { stores, net, visit };
}
const html = (text: string, status = 200) => async () => new Response(text, { status });

test("Nach einem Besuch startet Kalo ohne Netz, bei langsamem Netz und bei Serverfehlern", async () => {
  const { net, visit } = worker();
  assert.equal(await visit("/"), "Fehler", "ohne früheren Besuch gibt es nichts zu zeigen");
  net.reply = html(PAGE);
  assert.equal(await visit("/"), PAGE);
  net.reply = async () => { throw new TypeError("offline"); };
  assert.equal(await visit("/?duel=abc"), PAGE);
  net.reply = html("Fehler 503", 503);
  assert.equal(await visit("/"), PAGE);
  net.reply = () => new Promise(resolve => setTimeout(() => resolve(new Response(PAGE + "neu")), 120));
  assert.equal(await visit("/"), PAGE, "langsames Netz wartet nicht");
  net.reply = html(PAGE + "ganz neu");
  assert.equal(await visit("/"), PAGE + "ganz neu", "mit Netz immer die neuste Fassung");
});

test("Dateien mit Version kommen vom Gerät, Kontodaten und Änderungen nie", async () => {
  const { net, visit } = worker();
  let calls = 0;
  net.reply = async () => { calls += 1; return new Response("Datei"); };
  assert.equal(await visit("/_next/static/chunks/a-1.js", "no-cors"), "Datei");
  assert.equal(await visit("/_next/static/chunks/a-1.js", "no-cors"), "Datei");
  assert.equal(calls, 1);
  assert.equal(await visit("/api/workspace", "cors"), undefined);
  assert.equal(await visit("/api/workspace", "cors", "POST"), undefined);
  assert.equal(await visit("/signin-with-chatgpt"), undefined, "die Anmeldung läuft unverändert");
});

test("Abmelden oder eine abgemeldete Seite entfernt Seite und Sets vom Gerät", async () => {
  for (const leave of ["/signout-with-chatgpt?return_to=%2F", "/"]) {
    const { stores, net, visit } = worker();
    net.reply = html(PAGE);
    await visit("/");
    stores.set("kalo-library", new Map([["https://app.test/kalo-library/a", new Response("{}")]]));
    net.reply = html(SIGNED_OUT);
    await visit(leave);
    assert.equal(stores.has("kalo-library"), false, leave);
    assert.equal(stores.get("kalo-files")!.has("https://app.test/"), false, leave);
  }
});
