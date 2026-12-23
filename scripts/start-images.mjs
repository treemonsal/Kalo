// Draws the start pictures of the installed app (app/kalo/start-images.ts) from the whole figure in scripts/start-figure.svg. Run again when it changes.
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { SCREENS, startImage } from "../app/kalo/start-images.ts";

const icon = readFileSync(new URL("./start-figure.svg", import.meta.url), "utf8");
const browser = await chromium.launch();
await Promise.all(SCREENS.map(async screen => {
  const [width, height, deviceScaleFactor] = screen;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
  await page.setContent(`<body style="margin:0;height:100vh;display:grid;place-items:center;background:#141414"><div style="width:168px;height:168px">${icon}</div></body>`);
  await page.screenshot({ path: "public" + startImage(screen).url });
  await page.close();
}));
await browser.close();
