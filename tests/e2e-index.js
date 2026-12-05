const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:3456';
const SHOTS = '/tmp/claude-0/-home-claude/a7d3e012-964c-5e4a-86be-c6d8010d4ffd/scratchpad/tests/';
const KEY = { 'x-api-key': 'cle-test-123', 'Content-Type': 'application/json' };
let pass = 0, fail = 0;
const ok = (n, c, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : ' ' + extra)); };
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--proxy-server=direct://', '--proxy-bypass-list=*'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.waitForSelector('#grille .card');
  const card = page.locator('#grille .card', { hasText: 'Mali – Test' });
  ok('l\'événement de test apparaît', await card.count() === 1);
  await card.locator('button.btn').click();
  await page.waitForSelector('#dialog #op');
  const opts = await page.$$eval('#op option', os => os.map(o => o.value));
  ok('moyens de paiement : uniquement Wave, Moov et Orange manuels', JSON.stringify(opts) === '["wave","moov_manuel","orange_manuel"]', JSON.stringify(opts));
  const dlg = await page.textContent('#dialog');
  ok('aucun moyen en ligne proposé', !/en ligne|bientôt disponible/i.test(dlg.replace(/Paiement en ligne[^.]*\./g, '')));
  ok('tribune numérotée indiquée', dlg.includes('placement numéroté'));
  ok('tribune non numérotée indiquée', dlg.includes('placement libre'));
  await page.click('.trib[data-i="1"]');   // Tribune d'honneur (plan 2×5)
  await page.selectOption('#op', 'moov_manuel');
  ok('numéro affiché pour Moov', (await page.textContent('#numero-op')).includes('63473436'));
  await page.fill('#tel', '70111222');
  await page.click('#pay');
  await page.waitForSelector('text=Réservation enregistrée', { timeout: 8000 }).catch(() => {});
  const d2 = await page.textContent('#dialog');
  ok('instructions de paiement manuel affichées', d2.includes('Réservation enregistrée') && d2.includes('63473436'), d2.slice(0, 200));
  const wa = await page.getAttribute('#dialog a[href^="https://wa.me/"]', 'href').catch(() => '');
  ok('lien WhatsApp commun vers 91765870 avec référence', wa.startsWith('https://wa.me/22391765870?text=') && decodeURIComponent(wa).includes('CMD-'), wa);
  const ref = (d2.match(/CMD-[A-Z0-9]{8}/) || [])[0];
  ok('référence de commande affichée', !!ref);
  await page.screenshot({ path: SHOTS + 'e2e-1-instructions.png' });
  // L'administrateur valide le paiement
  const list = await (await fetch(BASE + '/api/admin/commandes-manuelles', { headers: KEY })).json();
  ok('commande visible côté administration', list.some(c => c.ref === ref));
  const v = await fetch(BASE + `/api/admin/commandes-manuelles/${ref}/valider`, { method: 'POST', headers: KEY, body: JSON.stringify({ transaction: 'MV123' }) });
  ok('validation par l\'administrateur', v.status === 200);
  // Le client retrouve ses billets
  await page.click('#dialog #x').catch(() => {});
  await page.evaluate(() => { document.querySelector('#modal').classList.remove('open'); });
  await page.click('#site-menu a[href="/#billets"]');
  await page.waitForSelector('.billet', { timeout: 8000 }).catch(() => {});
  const billet = await page.textContent('.billet .info').catch(() => '');
  ok('billet affiche la rangée et la place', /Rangée 1 · Place 1/.test(billet), billet);
  await page.screenshot({ path: SHOTS + 'e2e-2-billet.png', fullPage: false });
  // Deuxième achat : placement libre
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.waitForSelector('#grille .card');
  await page.locator('#grille .card', { hasText: 'Mali – Test' }).locator('button.btn').click();
  await page.waitForSelector('#dialog #op');
  await page.click('.trib[data-i="0"]');   // Pelouse : placement libre
  await page.fill('#tel', '70333444');
  await page.selectOption('#op', 'orange_manuel');
  ok('numéro Orange affiché', (await page.textContent('#numero-op')).includes('91765870'));
  await page.click('#pay');
  await page.waitForSelector('text=Réservation enregistrée', { timeout: 8000 }).catch(() => {});
  ok('achat Orange en placement libre enregistré', (await page.textContent('#dialog')).includes('91765870'));
  const hrefO = await page.getAttribute('#dialog a[href^="https://wa.me/"]', 'href').catch(() => '');
  ok('lien WhatsApp Orange vers 22391765870', hrefO.startsWith('https://wa.me/22391765870?text='), hrefO);
  ok('aucune erreur JavaScript sur la page', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(`\n${pass} vérification(s) réussie(s), ${fail} échec(s)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERREUR', e); process.exit(1); });
