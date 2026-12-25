/* ═════════════════════════════════════════════════════════════════
   TEST V36 — PREUVES (Playwright, Chromium headless)
   T1  QR personnel : design SmartShop + images réelles + frigo retiré
   T2  Scanner : caméra OUVERTE (vidéo qui joue) + décodage EAN réel
       via --use-fake-device-for-media-stream + vidéo y4m (Nutella)
   T3  ANTI-BLOCAGE : getUserMedia suspendu pour toujours (le bug
       « bloqué sur ouverture de la caméra ») → message + Réessayer
   T4  Caméra refusée/absente → message précis + Réessayer
   ═════════════════════════════════════════════════════════════════ */
import { chromium } from 'playwright';
import fs from 'fs';

const BASE = 'http://localhost:3001';
const TOKEN = 'v36test-awa-token';
const SHOTS = '/tmp/qr-test/shots';
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
function record(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id} — ${detail}`);
}

async function openShop(browserOpts, ctxOpts) {
  /* channel 'chromium' = build complet (le headless-shell ne supporte
     pas la capture vidéo) — nécessaire pour le fake device caméra */
  const browser = await chromium.launch({ channel: 'chromium', ...browserOpts });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...ctxOpts });
  const page = await ctx.newPage();
  return { browser, ctx, page };
}

async function splashTap(page) {
  await page.waitForSelector('text=Appuyez pour entrer', { timeout: 60000 });
  await page.click('text=Appuyez pour entrer');
}

async function openScanner(page) {
  await page.waitForSelector('button[aria-label="Scanner"]', { timeout: 30000 });
  await page.click('button[aria-label="Scanner"]');
}

/* ── T1 : QR personnel ── */
async function t1() {
  const { browser, page } = await openShop({}, {});
  await page.goto(`${BASE}/m/${TOKEN}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForSelector('button[aria-label^="Je suis dans"]', { timeout: 60000 });
  await page.waitForTimeout(2500); /* laisse charger les images WebP */
  const zones = await page.$$eval('button[aria-label^="Je suis dans"]', (els) =>
    els.map((e) => {
      const im = e.querySelector('img');
      return {
        label: e.getAttribute('aria-label'),
        img: im?.getAttribute('src') ?? null,
        imgOk: !!im && im.complete && im.naturalWidth > 0,
        name: (e.querySelector('p')?.textContent ?? '').trim(),
      };
    })
  );
  await page.screenshot({ path: `${SHOTS}/t1-qr-personnel.png`, fullPage: true });

  const attendu = {
    Cuisine: '/zones/kitchen.webp',
    Chambre: '/zones/bedroom.webp',
    'Salle de bain': '/zones/bathroom.webp',
    Entrée: '/zones/entree.webp',
    Salon: '/zones/salon.webp',
    Bureau: '/zones/bureau.webp',
  };
  const mauvais = [];
  for (const z of zones) {
    const exp = attendu[z.name];
    if (exp && z.img !== exp) mauvais.push(`${z.name}→${z.img} (attendu ${exp})`);
    if (z.name in attendu && !z.imgOk) mauvais.push(`${z.name} image cassée`);
  }
  record('T1.1 zones avec images réelles', zones.length >= 5 && mauvais.length === 0,
    `${zones.length} zones, appariement ${mauvais.length === 0 ? 'correct' : 'INCORRECT : ' + mauvais.join('; ')}`);

  const bodyText = (await page.evaluate(() => document.body.innerText)).toLowerCase();
  record('T1.2 onglet frigo supprimé', !bodyText.includes('frigo'),
    bodyText.includes('frigo') ? 'mention « frigo » ENCORE PRÉSENTE' : 'aucune mention frigo sur la page');

  const header = await page.evaluate(() => {
    const h = document.querySelector('header');
    return h ? getComputedStyle(h).backgroundImage : '';
  });
  record('T1.3 header gradient violet SmartShop', /linear-gradient.*6b46c1|linear-gradient.*107, 70, 193/i.test(header),
    header.slice(0, 80));

  const fonts = await page.evaluate(() => {
    const main = document.querySelector('main') ?? document.body;
    return getComputedStyle(main).fontFamily;
  });
  record('T1.4 police Sora', /sora/i.test(fonts), fonts.slice(0, 60));

  const shopLink = await page.$('a[href*="/shop?token="]');
  const shopLabel = shopLink ? (await shopLink.innerText()).toLowerCase() : '';
  record('T1.5 carte SmartShop sans mention frigo', !!shopLink && !shopLabel.includes('frigo'),
    shopLink ? `libellé : « ${(await shopLink.innerText()).trim().split('\n')[0]} »` : 'lien absent');

  /* T1.6 — le scan d'une zone fonctionne toujours (identification) */
  await page.click('button[aria-label="Je suis dans : Cuisine"]');
  await page.waitForSelector('text=Bienvenue Awa', { timeout: 20000 });
  const doneText = (await page.evaluate(() => document.body.innerText)).toLowerCase();
  record('T1.6 identification zone OK', doneText.includes('bienvenue awa') && !doneText.includes('frigo'),
    'écran succès affiché, sans frigo');
  await page.screenshot({ path: `${SHOTS}/t1-identification.png` });
  await browser.close();
}

/* ── T2 : scanner avec caméra factice + décodage réel ── */
async function t2() {
  const { browser, page } = await openShop(
    { args: ['--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/qr-test/ean-barcode.y4m'] },
    { permissions: ['camera'] }
  );
  const t0 = Date.now();
  await page.goto(`${BASE}/shop?token=${TOKEN}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await splashTap(page);
  await openScanner(page);
  /* LE FIX : la vidéo doit réellement jouer (plus de blocage infini) */
  await page.waitForFunction(
    () => {
      const v = document.querySelector('#shop-scan-region video');
      return !!v && v.readyState >= 2 && !v.paused;
    },
    { timeout: 30000 }
  );
  const tCam = ((Date.now() - t0) / 1000).toFixed(1);
  const video = await page.evaluate(() => {
    const v = document.querySelector('#shop-scan-region video');
    return { w: v.videoWidth, h: v.videoHeight, paused: v.paused, ready: v.readyState };
  });
  record('T2.1 caméra ouverte (vidéo qui joue)', video.w > 0 && !video.paused,
    `${video.w}×${video.h} readyState=${video.ready} en ${tCam}s depuis l'ouverture de l'app — PAS de blocage`);
  await page.screenshot({ path: `${SHOTS}/t2-camera-active.png` });

  /* Décodage réel du code-barres EAN-13 par le flux caméra */
  const decoded = await page
    .waitForFunction(
      () => /Nutella|Enregistrer le produit|Ajouter à la liste/.test(document.body.innerText),
      { timeout: 30000 }
    )
    .then(() => true)
    .catch(() => false);
  const bodyText = await page.evaluate(() => document.body.innerText);
  const nutella = bodyText.includes('Nutella');
  record('T2.2 code-barres EAN décodé depuis le flux caméra', decoded && nutella,
    decoded ? (nutella ? 'fiche produit Nutella affichée (OpenFoodFacts)' : 'décodage OK, produit non résolu') : 'décodage NON détecté');
  await page.screenshot({ path: `${SHOTS}/t2-produit.png` });
  await browser.close();
}

/* ── T3 : ANTI-BLOCAGE — getUserMedia suspendu (reproduction du bug) ── */
const RETRY_SCOPED = '#shop-scan-region >> xpath=.. >> button:has-text("Réessayer")';
const OVERLAY_P = '#shop-scan-region >> xpath=.. >> p';
async function t3() {
  const { browser, page } = await openShop({}, { permissions: ['camera'] });
  /* simule EXACTEMENT le bug : getUserMedia ne répond jamais
     (propriété d'instance → shadowing garanti sur la prototype) */
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    if (!md) return;
    try {
      md.getUserMedia = () => new Promise(() => undefined);
    } catch { /* contexte figé */ }
  });
  const t0 = Date.now();
  await page.goto(`${BASE}/shop?token=${TOKEN}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await splashTap(page);
  await openScanner(page);
  /* attend que l'écran scanner soit ouvert (texte unique du scanner) */
  await page.waitForSelector('text=Placez le code-barres dans le cadre', { timeout: 30000 });
  /* AVANT le fix : spinner « Ouverture de la caméra… » à l'infini.
     APRÈS : plafond 8 s + 2e essai → message + bouton Réessayer ≤ ~23 s */
  await page.waitForSelector(RETRY_SCOPED, { timeout: 45000 });
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  const stuck = await page.evaluate(
    () => document.body.innerText.includes('Ouverture de la caméra…') && !document.body.innerText.includes('Réessayer')
  );
  record('T3.1 PLUS de blocage infini sur « ouverture caméra »', !stuck,
    `message + bouton Réessayer affichés en ${elapsed}s après l'ouverture de l'app`);
  const errText = await page.evaluate(() => {
    const region = document.getElementById('shop-scan-region');
    const overlay = region?.parentElement;
    if (!overlay) return '';
    const ps = [...overlay.querySelectorAll('p')];
    return ps.map((p) => p.textContent).find((t) => /caméra|scanner/i.test(t)) ?? '';
  });
  record('T3.2 cause précise affichée', /trop de temps|refusée|occupée|indisponible|aucune caméra|s'initialiser/i.test(errText),
    `« ${errText.slice(0, 90)} »`);
  await page.screenshot({ path: `${SHOTS}/t3-antiblocage.png` });
  /* le bouton Réessayer relance effectivement la caméra */
  await page.click(RETRY_SCOPED);
  const restarting = await page
    .waitForSelector('text=Ouverture de la caméra…', { timeout: 10000 })
    .then(() => true)
    .catch(() => false);
  record('T3.3 bouton Réessayer relance la caméra', restarting, restarting ? 'état « Ouverture… » restauré' : 'non restauré');
  await browser.close();
}

/* ── T4 : aucune caméra / permission refusée ── */
async function t4() {
  /* pas de fake device, pas de permission → getUserMedia rejette */
  const { browser, page } = await openShop({}, {});
  const t0 = Date.now();
  await page.goto(`${BASE}/shop?token=${TOKEN}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await splashTap(page);
  await openScanner(page);
  await page.waitForSelector('text=Placez le code-barres dans le cadre', { timeout: 30000 });
  await page.waitForSelector(RETRY_SCOPED, { timeout: 45000 });
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  const errText = await page.evaluate(() => {
    const region = document.getElementById('shop-scan-region');
    const overlay = region?.parentElement;
    if (!overlay) return '';
    const ps = [...overlay.querySelectorAll('p')];
    return ps.map((p) => p.textContent).find((t) => /caméra|scanner/i.test(t)) ?? '';
  });
  record('T4.1 caméra refusée → message précis + Réessayer', /refusée|indisponible|aucune caméra|s'initialiser/i.test(errText),
    `${elapsed}s — « ${errText.slice(0, 90)} »`);
  await page.screenshot({ path: `${SHOTS}/t4-camera-refusee.png` });
  await browser.close();
}

const tests = [
  ['T1', t1],
  ['T2', t2],
  ['T3', t3],
  ['T4', t4],
];
const only = process.argv[2];
for (const [name, fn] of tests) {
  if (only && !name.includes(only)) continue;
  try {
    await fn();
  } catch (e) {
    record(name, false, String(e).split('\n')[0].slice(0, 220));
  }
}
fs.writeFileSync('/tmp/qr-test/results.json', JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n=== ${results.length - failed.length}/${results.length} vérifications OK ===`);
process.exit(failed.length ? 1 : 0);
