// Génère les icônes PNG de la PWA à partir d'un SVG (Chromium via Playwright).
// Usage : node scripts/make-icons.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // Playwright installé globalement
import { writeFileSync, mkdirSync } from 'node:fs';

const glyph = (scale = 1) => {
  const t = (v) => 256 + (v - 256) * scale;
  const r = (x, y, w, h, rx) => `<rect x="${t(x)}" y="${t(y)}" width="${w * scale}" height="${h * scale}" rx="${rx * scale}"/>`;
  return `<g fill="#fff">${r(92, 198, 40, 116, 14)}${r(140, 150, 56, 212, 20)}${r(192, 238, 128, 36, 12)}${r(316, 150, 56, 212, 20)}${r(380, 198, 40, 116, 14)}</g>`;
};
const svg = ({ rx = 112, scale = 1 } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a8263a"/><stop offset="1" stop-color="#5a0e19"/></linearGradient></defs>
<rect width="512" height="512" rx="${rx}" fill="url(#g)"/>${glyph(scale)}</svg>`;

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon.svg', svg());

const browser = await chromium.launch();
const page = await browser.newPage();
const shots = [
  ['icon-192.png', 192, svg()],
  ['icon-512.png', 512, svg()],
  ['maskable-512.png', 512, svg({ rx: 0, scale: 0.78 })],
  ['apple-touch-icon.png', 180, svg({ rx: 0, scale: 0.9 })]
];
for (const [name, size, s] of shots) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${s.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: `public/icons/${name}`, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}
await browser.close();
console.log('icônes générées');
