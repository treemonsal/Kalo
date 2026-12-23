// Draws the app symbol: Kalo up close in black and white, cut off at the bottom, the whole sprout in the picture.
// Run `node scripts/icons.mjs` after a change. A changed picture needs a new VERSION: phones and the service worker keep an icon under its address for good.
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";

const VERSION = "gesicht-2";
const INK = "#191919", PAPER = "#ffffff", SHADE = "#d6d6d6", BLUSH = "#cbcbcb", VEIN = "#b4b4b4";
const HEAD = "M48 33C61 33 70 42 75 56 81 74 72 88 48 88S15 74 21 56C26 42 35 33 48 33Z";
const LEAF = "M0 0C-5-8 3-16 12-13 20-10 26-4 30 1 23 6 17 12 10 12 2 12-4 7 0 0Z";
const leafAt = "translate(50.5 28.5) rotate(-34) scale(.86)";
const eye = x => `<ellipse cx="${x}" cy="55.5" rx="4.6" ry="6.2" fill="${INK}"/><circle cx="${x + 1.6}" cy="52.7" r="1.9" fill="${PAPER}"/><circle cx="${x - 1.4}" cy="58" r=".9" fill="${PAPER}"/>`;
const stem = color => `<path d="M48 39q-.6-6.500 2.500-10.500" fill="none" stroke="${color}" stroke-width="4.200" stroke-linecap="round"/>`;

const figure = `${stem(SHADE)}<path d="${HEAD}" fill="${PAPER}"/><path d="M75.5 57.5C80.5 74.5 71.5 88 48 88 33 88 23.5 82.5 20 74.5 38 84 66 82 75.5 57.5Z" fill="${SHADE}" opacity=".6"/>
<ellipse cx="28.800" cy="65" rx="4.200" ry="2.700" fill="${BLUSH}"/><ellipse cx="67.200" cy="65" rx="4.200" ry="2.700" fill="${BLUSH}"/>${eye(38)}${eye(58)}
<path d="M41 61.100h14a7 7.600 0 0 1-14 0z" fill="${INK}" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round"/><path d="M44.200 67.200q3.800-3.400 7.600 0a7 7 0 0 1-7.600 0z" fill="#fff"/>
<g transform="${leafAt}"><path d="${LEAF}" fill="${PAPER}" stroke="${INK}" stroke-width="3.400" paint-order="stroke" stroke-linejoin="round"/><path d="M5 0 18-.5" fill="none" stroke="${VEIN}" stroke-width="2" stroke-linecap="round"/></g>`;
const place = (scale, top) => `translate(256 ${top}) scale(${scale}) rotate(-5 0 45) translate(-49 -12)`;
const symbol = (scale, top) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="${INK}" d="M0 0h512v512H0z"/><g transform="${place(scale, top)}">${figure}</g></svg>`;

const near = symbol(8.3, 44);
// Android cuts maskable icons to a circle: everything that matters stays in the middle.
const maskable = symbol(6, 118);
// The tiny mark in the status bar of Android only keeps the outline: white on nothing, the face punched out.
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><mask id="m"><path fill="#fff" d="M0 0h96v96H0z"/><g fill="#000"><ellipse cx="38" cy="57" rx="5" ry="7"/><ellipse cx="58" cy="57" rx="5" ry="7"/><path d="M40 68h16a8 8.500 0 0 1-16 0z"/></g></mask><g fill="#fff"><path mask="url(#m)" d="${HEAD}"/>${stem("#fff")}<path d="${LEAF}" transform="${leafAt}"/></g></svg>`;

writeFileSync("public/favicon.svg", near + "\n");
const browser = await chromium.launch();
await Promise.all([[near, 48], [near, 128], [near, 180], [near, 192], [near, 512], [maskable, 512, "-rund"], [badge, 96, "-marke"]].map(async ([svg, size, name = ""]) => {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0;background:transparent">${svg.replace("<svg ", `<svg style="display:block;width:${size}px;height:${size}px" `)}</body>`);
  await page.screenshot({ path: `public/kalo-${VERSION}${name}-${size}.png`, omitBackground: true });
  await page.close();
}));
await browser.close();
