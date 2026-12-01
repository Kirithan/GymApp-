// Test de bout en bout + captures d'écran (Chromium, format iPhone).
// Prérequis : npm run build && npx vite preview --port 4173
// Usage : node scripts/e2e.mjs [dossier-captures]
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');

const OUT = process.argv[2] || 'e2e-shots';
const URL = process.env.APP_URL || 'http://localhost:4173/';
mkdirSync(OUT, { recursive: true });

/* ---- Historique de démonstration : 10 semaines, 3 séances/semaine, charges progressives ---- */
const SESS = {
  a: [['pendulum', 'Pendulum Squat', 'plates', 4, 6, 8, 180, 60, 5], ['powerrow', 'Power Row Dual', 'plates', 4, 6, 8, 180, 50, 2.5], ['bench', 'Bench Press Dual', 'plates', 3, 6, 8, 180, 50, 2.5], ['legcurl', 'Lying Leg Curl', 'stack', 3, 8, 10, 120, 35, 2.5], ['curlpb', 'Curl poulie basse (barre droite ou EZ)', 'stack', 3, 8, 10, 120, 25, 2.5], ['tricorde', 'Triceps poulie corde', 'stack', 3, 8, 10, 120, 22.5, 2.5]],
  b: [['vleg', 'Vertical Leg Press', 'plates', 4, 6, 8, 180, 100, 5], ['chin', 'Tractions assistées en supination', 'assisted', 4, 5, 8, 180, 35, -2.5], ['shoulder', 'Shoulder Press Dual (Pure Kraft)', 'plates', 3, 6, 8, 180, 30, 2.5], ['booty', 'Bootymizer (extension de hanche)', 'plates', 3, 8, 10, 150, 40, 5], ['curlez', 'Curl barre EZ ou haltères', 'free', 3, 8, 10, 120, 20, 2], ['tricoh', 'Extension triceps au-dessus de la tête (poulie)', 'stack', 3, 10, 12, 90, 17.5, 2.5]],
  c: [['hack', 'Hack Squat', 'plates', 4, 6, 8, 180, 70, 5], ['lowrow', 'Low Row Dual, prise neutre', 'plates', 3, 6, 8, 150, 45, 2.5], ['dip', 'Triceps Dip Dual', 'plates', 3, 6, 8, 180, 40, 2.5], ['sleg', 'Seated Leg Curl', 'stack', 3, 8, 10, 120, 35, 2.5], ['curlinc', 'Curl incliné haltères (ou poulie)', 'free', 3, 8, 10, 120, 10, 2], ['lat2', 'Élévations latérales à la poulie', 'stack', 3, 12, 15, 90, 7.5, 1.25]]
};
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const docs = [];
const today = new Date();
today.setHours(12, 0, 0, 0);
const monday = new Date(today);
monday.setDate(today.getDate() - ((today.getDay() + 6) % 7) - 7 * 10);
let n = 0;
for (let wk = 0; wk < 10; wk++) {
  for (const [k, off] of [['a', 0], ['b', 2], ['c', 4]]) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + wk * 7 + off);
    if (d >= today) continue;
    const start = new Date(d);
    start.setHours(18, 5 + (n % 20), 0, 0);
    const exercises = SESS[k].map(([exId, name, kind, sets, repMin, repMax, rest, w0, inc]) => {
      const step = Math.floor(wk / 2);
      const w = Math.max(0, w0 + inc * step);
      const phase = wk % 2;
      return {
        exId, name, kind, target: { sets, repMin, repMax, rest },
        sets: Array.from({ length: sets }, (_, i) => ({ w, r: Math.max(repMin, (phase ? repMax : repMin + 1) - (i > 1 ? 1 : 0)), done: true }))
      };
    });
    const id = `demo-${k}-${wk}`;
    docs.push({ kind: 'workout', id, updatedAt: start.getTime() + 4e6, deleted: false, data: { id, sessionId: k, sessionName: 'Séance ' + k.toUpperCase(), date: iso(d), startedAt: start.getTime(), endedAt: start.getTime() + (62 + (n % 12)) * 60000, exercises } });
    n++;
  }
}
for (let i = 0; i < 8; i++) {
  const d = new Date(today);
  d.setDate(today.getDate() - 70 + i * 9);
  docs.push({ kind: 'body', id: iso(d), updatedAt: d.getTime(), deleted: false, data: { date: iso(d), kg: 74.2 + i * 0.35 + (i % 2 ? 0.2 : 0) } });
}
const backupPath = join(OUT, 'demo-backup.json');
writeFileSync(backupPath, JSON.stringify({ app: 'fonte', version: 1, exportedAt: new Date().toISOString(), docs }));

/* ---- Navigation ---- */
const errors = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR', colorScheme: 'light' });
// Le vrai projet Supabase n'est pas utilisé ici : on simule ses réponses.
const stubSupabase = (c) =>
  c.route(/supabase\.co\//, (route) =>
    route.request().url().includes('/auth/v1/settings')
      ? route.fulfill({ status: 200, contentType: 'application/json', body: '{"external":{"email":true,"google":false}}' })
      : route.fulfill({ status: 401, contentType: 'application/json', body: '{"msg":"no session"}' })
  );
await stubSupabase(ctx);
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
const shot = async (name, full = false) => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(OUT, name + '.png'), fullPage: full });
};
const go = async (hash) => {
  await page.evaluate((h) => (location.hash = h), hash);
  await page.waitForTimeout(250);
};
const check = (cond, msg) => {
  if (!cond) throw new Error('Échec : ' + msg);
  console.log('✓', msg);
};

await page.goto(URL);
await page.waitForSelector('.hero');
check((await page.textContent('.hero h2')) === 'Séance A', 'accueil : prochaine séance = Séance A');
await shot('01-accueil-vide');

// Séance complète sur 2 exercices
await page.click('.hero .btn');
await page.waitForSelector('.ex-card');
check(page.url().endsWith('#/seance'), 'la séance démarre');
await shot('02-seance-debut');
const fill = async (ei, si, w, r) => {
  const row = page.locator('.ex-card').nth(ei).locator('.set-row').nth(si);
  await row.locator('input').nth(0).fill(String(w));
  await row.locator('input').nth(1).fill(String(r));
  await row.locator('.check').click();
};
// Validation sans charge → refus
await page.locator('.ex-card').first().locator('.set-row').first().locator('.check').click();
check(await page.locator('.toast').isVisible(), 'validation refusée sans charge');
for (let si = 0; si < 4; si++) await fill(0, si, 80, si < 2 ? 8 : 7);
check(await page.locator('.timer').isVisible(), 'le repos démarre après une série');
check((await page.locator('.ex-card').first().getAttribute('class')).includes('done'), 'exercice 1 terminé');
await page.evaluate(() => window.scrollTo(0, 0));
await shot('03-seance-repos');
// Exercice 2 : saisie de la charge sur la 1re série, les autres prennent la valeur proposée
const row0 = page.locator('.ex-card').nth(1).locator('.set-row').first();
await row0.locator('input').nth(0).fill('55,5');
await row0.locator('input').nth(1).fill('8');
await row0.locator('.check').click();
for (let si = 1; si < 4; si++) {
  const r = page.locator('.ex-card').nth(1).locator('.set-row').nth(si);
  await r.locator('input').nth(1).fill('8');
  await r.locator('.check').click();
}
const sum2 = await page.locator('.ex-card').nth(1).locator('.summary').textContent();
check(sum2.includes('55,5×8 · 55,5×8 · 55,5×8 · 55,5×8'), 'charge reportée automatiquement sur les séries suivantes (55,5)');
// Minuteur : +15 s puis stop
await page.click('.timer button[aria-label="Ajouter 15 secondes"]');
await page.click('.timer button[aria-label="Arrêter le repos"]');
check(!(await page.locator('.timer').isVisible()), 'minuteur arrêté');
// Menu d'exercice + calculateur de disques
await page.locator('.ex-card').nth(2).locator('button[aria-label="Options de l’exercice"]').click();
await shot('04-menu-exercice');
await page.locator('.sheet .item', { hasText: 'Calculateur de disques' }).click();
await page.locator('.sheet input').fill('65');
await page.waitForTimeout(200);
check((await page.locator('.sheet').textContent()).includes('25 + 5 + 2,5'), 'calculateur : 65 kg = 25 + 5 + 2,5 par côté');
await shot('05-disques');
await page.click('.sheet button[aria-label="Fermer"]');
// Terminer
await page.click('.wk-head .btn');
await page.waitForSelector('.sheet');
await shot('06-terminer');
await page.locator('.sheet .btn', { hasText: 'Enregistrer la séance' }).click();
await page.waitForSelector('.celebrate');
check(/historique\/.+\/bravo$/.test(page.url()), 'écran de fin de séance');
await shot('07-bravo');

// Prochaine séance = B
await go('#/');
check((await page.textContent('.hero h2')) === 'Séance B', 'rotation : prochaine séance = Séance B');

// Import d'un historique de démo (10 semaines)
await go('#/reglages');
await page.setInputFiles('input[type=file][accept*="json"]', backupPath);
await page.waitForTimeout(500);
check((await page.locator('.toast').textContent()).includes('importé'), 'import de sauvegarde');
await shot('08-reglages', true);

await go('#/');
await page.evaluate(() => window.scrollTo(0, 0));
await shot('09-accueil', true);
await go('#/historique');
await shot('10-historique');
check((await page.locator('.list .item').count()) > 20, 'historique rempli');
await page.locator('.list .item').first().click();
await page.waitForTimeout(300);
await shot('11-detail-seance', true);
await go('#/progres');
await shot('12-progres', true);
await go('#/exercice/pendulum');
await shot('13-exercice', true);
await go('#/exercice/chin');
await shot('14-tractions');
await go('#/programme');
await shot('15-programme', true);
await go('#/programme/a');
await page.locator('.list .item').first().locator('button').first().click();
await shot('16-edition-exercice');
await page.click('.sheet button[aria-label="Fermer"]');
await go('#/exercices');
await shot('17-bibliotheque');

// Progression proposée sur une nouvelle séance
await go('#/');
await page.click('.hero .btn');
await page.waitForSelector('.ex-card');
await shot('18-seance-suggestions');
const hint = await page.locator('.ex-card .hint').first().textContent();
check(/kg/.test(hint), 'suggestion de charge affichée : ' + hint.trim());
await page.click('.wk-head .btn');
await page.locator('.sheet .btn', { hasText: 'Abandonner' }).click();
await page.locator('.dialog .btn', { hasText: 'Abandonner' }).click();
await page.waitForTimeout(300);
check(page.url().endsWith('#/'), 'abandon de séance');

// Export CSV
const [dl] = await Promise.all([page.waitForEvent('download'), (async () => { await go('#/reglages'); await page.locator('.item', { hasText: 'Exporter les séances' }).click(); })()]);
check(dl.suggestedFilename().endsWith('.csv'), 'export CSV : ' + dl.suggestedFilename());

// Impression
await go('#/imprimer');
await shot('19-impression', true);

// Mode sombre
await ctx.close();
const dark = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR', colorScheme: 'dark' });
await stubSupabase(dark);
const p2 = await dark.newPage();
p2.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await p2.goto(URL);
await p2.waitForSelector('.hero');
await p2.evaluate((h) => (location.hash = h), '#/reglages');
await p2.setInputFiles('input[type=file][accept*="json"]', backupPath);
await p2.evaluate((h) => (location.hash = h), '#/');
await p2.waitForTimeout(500);
await p2.screenshot({ path: join(OUT, '20-accueil-sombre.png') });
await p2.evaluate((h) => (location.hash = h), '#/progres');
await p2.waitForTimeout(400);
await p2.screenshot({ path: join(OUT, '21-progres-sombre.png'), fullPage: true });
await p2.evaluate((h) => (location.hash = h), '#/');
await p2.waitForTimeout(300);
await p2.click('.hero .btn');
await p2.waitForSelector('.ex-card');
const r = p2.locator('.ex-card').first().locator('.set-row').first();
await r.locator('.check').click();
await p2.waitForTimeout(400);
await p2.screenshot({ path: join(OUT, '22-seance-sombre.png') });

await browser.close();
if (errors.length) {
  console.log('\nErreurs navigateur :\n' + errors.join('\n'));
  process.exit(1);
}
console.log('\nTout est OK.');
