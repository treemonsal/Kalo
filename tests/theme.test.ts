import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GRAPHITE, dimThemeColor, syncThemeColor } from "../app/kalo/theme.ts";
import { clearLegacyPreferences, legacyPreferenceCookies } from "../lib/legacy-preferences.ts";

function fakeGlobals(t: test.TestContext, values: Record<string, unknown>) {
  for (const [name, value] of Object.entries(values)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
}

// Old devices may still carry a saved Indigo design, a Hell/System choice and a light system setting: Kalo stays Graphit dark.
for (const [appearance, design] of [["dark", "current"], ["light", "classic"], ["system", "classic"]]) {
  test("Statusleiste bleibt Graphit bei alter Wahl " + appearance + "/" + design + " und hellem System", t => {
    const meta = { content: "", media: "" };
    fakeGlobals(t, {
      document: { documentElement: { dataset: { appearance, design } }, cookie: "kalo-appearance=" + appearance + "; kalo-design=" + design,
        querySelectorAll: () => [meta] },
      matchMedia: () => ({ matches: false }),
    });
    syncThemeColor();
    assert.equal(meta.content, "#242321");
    dimThemeColor(true);
    assert.equal(meta.content, "#121211");
    dimThemeColor(false);
    assert.equal(meta.content, GRAPHITE);
  });
}

test("Alte Design- und Farbschema-Wahl wird auf dem Gerät gelöscht", t => {
  const written: string[] = [];
  fakeGlobals(t, { document: { set cookie(value: string) { written.push(value); } }, location: { protocol: "https:" } });
  clearLegacyPreferences();
  assert.deepEqual(legacyPreferenceCookies, ["kalo-appearance", "kalo-design"]);
  assert.deepEqual(written, [
    "kalo-appearance=; Path=/; Max-Age=0; SameSite=Lax; Secure",
    "kalo-design=; Path=/; Max-Age=0; SameSite=Lax; Secure",
  ]);
});

test("Installierte App und Startbildschirm sind Graphit, auch über das alte Manifest", () => {
  for (const file of ["public/kalo-brown.webmanifest", "public/kalo.webmanifest"]) {
    const manifest = JSON.parse(readFileSync(new URL("../" + file, import.meta.url), "utf8"));
    assert.equal(manifest.background_color, GRAPHITE, file);
    assert.equal(manifest.theme_color, GRAPHITE, file);
    for (const icon of manifest.icons as { src: string; sizes: string }[]) {
      const png = readFileSync(new URL("../public" + icon.src, import.meta.url));
      assert.equal(png.readUInt32BE(16) + "x" + png.readUInt32BE(20), icon.sizes, icon.src);
    }
    assert.ok(manifest.icons.some((icon: { purpose: string }) => icon.purpose === "maskable"), file);
  }
  assert.match(readFileSync(new URL("../app/globals.css", import.meta.url), "utf8"), /--page: #242321;/);
});
