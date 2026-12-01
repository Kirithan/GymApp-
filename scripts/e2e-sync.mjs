// Test de la synchro entre deux « appareils » avec un faux serveur Supabase
// (auth par mot de passe + table docs via l'API REST), sans projet réel.
// Prérequis : npm run build && npx vite preview --port 4173
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const APP = process.env.APP_URL || 'http://localhost:4173/';
const PORT = 54329;
const users = new Map(); // email -> { id, password }
const rows = new Map(); // user|kind|id -> row
let rev = 0;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (u) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
const userFromAuth = (req) => {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  try {
    const p = JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString());
    return p.sub ? p : null;
  } catch {
    return null;
  }
};
const body = (req) => new Promise((r) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => r(s ? JSON.parse(s) : null)); });
const userJson = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() });
let pushes = 0;

const server = createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') return res.end();
  const url = new URL(req.url, 'http://x');
  const json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };

  if (url.pathname === '/auth/v1/signup') {
    const { email, password } = await body(req);
    const u = { id: crypto.randomUUID(), email, password };
    users.set(email, u);
    const token = jwt(u);
    return json(200, { access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + u.id, user: userJson(u) });
  }
  if (url.pathname === '/auth/v1/token') {
    const { email, password } = await body(req);
    const u = users.get(email);
    if (!u || u.password !== password) return json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials', code: 'invalid_credentials' });
    return json(200, { access_token: jwt(u), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + u.id, user: userJson(u) });
  }
  if (url.pathname === '/auth/v1/user') {
    const p = userFromAuth(req);
    const u = p && [...users.values()].find((x) => x.id === p.sub);
    return u ? json(200, userJson(u)) : json(401, { msg: 'no user' });
  }
  if (url.pathname === '/auth/v1/logout') return json(204, {});
  if (url.pathname === '/auth/v1/settings') return json(200, { external: { email: true, google: true } });
  if (url.pathname === '/auth/v1/authorize') {
    // Fausse page Google : renvoie directement vers l'appli avec la session dans l'adresse (flux implicite).
    if (url.searchParams.get('provider') !== 'google') return json(400, { msg: 'Unsupported provider' });
    const email = 'google@example.com';
    const u = users.get(email) ?? { id: crypto.randomUUID(), email, password: null };
    users.set(email, u);
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const back = `${url.searchParams.get('redirect_to')}#access_token=${jwt(u)}&expires_in=3600&expires_at=${exp}&refresh_token=r-${u.id}&token_type=bearer&provider_token=g`;
    res.writeHead(302, { Location: back });
    return res.end();
  }
  if (url.pathname === '/rest/v1/docs') {
    const p = userFromAuth(req);
    if (!p) return json(401, { message: 'JWT required' });
    if (req.method === 'GET') {
      const gt = Number((url.searchParams.get('rev') || 'gt.0').slice(3));
      const limit = Number(url.searchParams.get('limit') || 1000);
      const out = [...rows.values()].filter((r) => r.user_id === p.sub && r.rev > gt).sort((a, b) => a.rev - b.rev).slice(0, limit);
      return json(200, out.map(({ kind, id, data, updated_at, deleted, rev }) => ({ kind, id, data, updated_at, deleted, rev })));
    }
    if (req.method === 'POST') {
      if (url.searchParams.get('on_conflict') !== 'user_id,kind,id') return json(400, { message: 'on_conflict attendu' });
      const list = await body(req);
      pushes++;
      for (const r of Array.isArray(list) ? list : [list]) {
        if (r.user_id !== p.sub) return json(403, { message: 'new row violates row-level security policy' });
        const k = `${r.user_id}|${r.kind}|${r.id}`;
        const prev = rows.get(k);
        if (prev && prev.updated_at > r.updated_at) continue;
        rows.set(k, { ...r, rev: ++rev });
      }
      res.writeHead(201);
      return res.end();
    }
  }
  json(404, { message: 'not found ' + url.pathname });
});
await new Promise((r) => server.listen(PORT, r));

const check = (c, m) => { if (!c) throw new Error('Échec : ' + m); console.log('✓', m); };
const errors = [];
const browser = await chromium.launch();
async function device(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' });
  await ctx.addInitScript((port) => localStorage.setItem('fonte:supabase', JSON.stringify({ url: `http://localhost:${port}`, key: 'cle-publique-de-test-0123456789' })), PORT);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(name + ' pageerror: ' + e.message));
  await page.goto(APP);
  await page.waitForSelector('.hero');
  return page;
}
const go = (page, h) => page.evaluate((x) => (location.hash = x), h);

// Téléphone : crée le compte, fait une séance, modifie le programme
const phone = await device('phone');
await go(phone, '#/reglages');
await phone.locator('.seg button', { hasText: 'Créer un compte' }).click();
await phone.fill('input[type=email]', 'test@example.com');
await phone.fill('input[type=password]', 'motdepasse');
await phone.locator('form .btn[type=submit]').click();
await phone.waitForSelector('text=Synchroniser');
check(true, 'compte créé et connecté');
await go(phone, '#/');
await phone.click('.hero .btn');
await phone.waitForSelector('.ex-card');
const row = phone.locator('.ex-card').first().locator('.set-row').first();
await row.locator('input').nth(0).fill('92,5');
await row.locator('input').nth(1).fill('8');
await row.locator('.check').click();
await phone.click('.wk-head .btn');
await phone.locator('.sheet .btn', { hasText: 'Enregistrer la séance' }).click();
await phone.waitForSelector('.celebrate');
await go(phone, '#/reglages');
await phone.locator('.btn', { hasText: 'Synchroniser' }).click();
await phone.waitForTimeout(800);
check([...rows.values()].some((r) => r.kind === 'workout' && JSON.stringify(r.data).includes('92.5')), 'séance envoyée au serveur');

// Ordinateur : se connecte et récupère tout
const laptop = await device('laptop');
check((await laptop.textContent('.hero h2')) === 'Séance A', 'ordinateur vierge : Séance A proposée');
await go(laptop, '#/reglages');
await laptop.fill('input[type=email]', 'test@example.com');
await laptop.fill('input[type=password]', 'motdepasse');
await laptop.locator('form .btn[type=submit]').click();
await laptop.waitForSelector('text=Synchroniser');
await laptop.waitForTimeout(1200);
await go(laptop, '#/historique');
await laptop.waitForTimeout(300);
check((await laptop.locator('.list .item').count()) === 1, 'séance récupérée sur l’ordinateur');
await go(laptop, '#/');
await laptop.waitForTimeout(200);
check((await laptop.textContent('.hero h2')) === 'Séance B', 'rotation synchronisée : Séance B proposée');

// Ordinateur : renomme la séance C ; le téléphone la récupère
await go(laptop, '#/programme/c');
await laptop.waitForSelector('.card input');
await laptop.locator('.card input').first().fill('Séance C – dos');
await laptop.waitForTimeout(3800); // synchro auto après modification
await go(phone, '#/reglages');
await phone.locator('.btn', { hasText: 'Synchroniser' }).click();
await phone.waitForTimeout(800);
await go(phone, '#/programme');
await phone.waitForTimeout(300);
check((await phone.locator('.card h2').nth(2).textContent()) === 'Séance C – dos', 'programme modifié sur l’ordinateur visible sur le téléphone');

// Suppression propagée
await go(phone, '#/historique');
await phone.locator('.list .item').first().click();
await phone.locator('.btn', { hasText: 'Supprimer la séance' }).click();
await phone.locator('.dialog .btn', { hasText: 'Supprimer' }).click();
await go(phone, '#/reglages');
await phone.locator('.btn', { hasText: 'Synchroniser' }).click();
await phone.waitForTimeout(800);
await go(laptop, '#/reglages');
await laptop.locator('.btn', { hasText: 'Synchroniser' }).click();
await laptop.waitForTimeout(800);
await go(laptop, '#/historique');
await laptop.waitForTimeout(300);
check((await laptop.locator('.list .item').count()) === 0, 'suppression propagée');

// Connexion Google (aller-retour complet)
const g = await device('google');
await go(g, '#/reglages');
await g.waitForSelector('.btn.google');
await g.click('.btn.google');
await g.waitForSelector('text=google@example.com', { timeout: 10000 });
check(true, 'connexion Google : retour dans l’appli, connecté');
check(!(await g.evaluate(() => location.hash.includes('access_token'))), 'jetons retirés de l’adresse');

// Lien expiré → message clair et retour aux réglages
const exCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' });
await exCtx.addInitScript((port) => localStorage.setItem('fonte:supabase', JSON.stringify({ url: `http://localhost:${port}`, key: 'cle-publique-de-test-0123456789' })), PORT);
const ex = await exCtx.newPage();
await ex.goto(APP + '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
const seen = await ex.waitForSelector('.toast:has-text("Lien expiré")', { timeout: 8000 }).then(() => true, () => false);
check(seen, 'lien expiré : message en français');
await ex.waitForTimeout(300);
check(ex.url().endsWith('#/reglages'), 'lien expiré : retour aux réglages');

// Google pas encore activé dans le projet → message clair au lieu d'une page d'erreur
const ng = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' });
await ng.addInitScript((port) => localStorage.setItem('fonte:supabase', JSON.stringify({ url: `http://localhost:${port}`, key: 'cle-publique-de-test-0123456789' })), PORT);
await ng.route(/\/auth\/v1\/settings/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"external":{"google":false}}' }));
const ngp = await ng.newPage();
await ngp.goto(APP + '#/reglages');
await ngp.waitForSelector('.btn.google');
await ngp.waitForTimeout(500);
await ngp.click('.btn.google');
await ngp.waitForSelector('form .danger');
check((await ngp.textContent('form .danger')).includes('pas encore activée'), 'Google non activé : message clair');

// Mauvais mot de passe → message en français
const third = await device('third');
await go(third, '#/reglages');
await third.fill('input[type=email]', 'test@example.com');
await third.fill('input[type=password]', 'mauvais');
await third.locator('form .btn[type=submit]').click();
await third.waitForSelector('form .danger');
check((await third.textContent('form .danger')).includes('incorrect'), 'erreur de connexion traduite');

await browser.close();
server.close();
console.log(`(${pushes} envois, ${rows.size} documents côté serveur)`);
if (errors.length) {
  console.log(errors.join('\n'));
  process.exit(1);
}
console.log('\nSynchro OK.');
