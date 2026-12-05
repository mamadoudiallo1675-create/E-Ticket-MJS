const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:3456';
const KEY = { 'x-api-key': 'cle-test-123', 'Content-Type': 'application/json' };
let pass = 0, fail = 0;
const ok = (n, c, x = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✘ ') + n + (c ? '' : ' ' + x)); };
(async () => {
  // Une commande manuelle à valider (placement libre)
  const ev = (await (await fetch(BASE + '/api/events')).json()).find(e => e.titre === 'Mali – Test');
  const pel = ev.tribunes.find(t => t.nom === 'Pelouse');
  const r = await (await fetch(BASE + '/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId: ev.id, tribuneId: pel.id, qty: 2, operator: 'orange_manuel', phone: '70123123' }) })).json();
  console.log('commande de test', r.ref);
  const b = await chromium.launch({ args: ['--no-sandbox', '--proxy-server=direct://', '--proxy-bypass-list=*'] });
  // L'administration n'existe que sur ordinateur Windows / Mac : on simule un ordinateur Windows.
  const p = await b.newPage({ viewport: { width: 1280, height: 860 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' });
  const dialogs = [];
  p.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  await p.goto(BASE + '/admin.html', { waitUntil: 'networkidle' });
  await p.fill('#key', 'cle-test-123');
  await p.click('#b-login');
  await p.waitForSelector('#nav:not(.hidden)', { timeout: 8000 });
  ok('connexion administrateur', true);
  ok('onglet « Paiements manuels » présent', (await p.textContent('#nav')).includes('Paiements manuels'));
  await p.click('#nav button[data-p="manuel"]');
  await p.waitForSelector('#manuel table', { timeout: 8000 }).catch(() => {});
  const t1 = await p.textContent('#manuel');
  ok('la commande en attente apparaît avec le montant et le numéro client', t1.includes(r.ref) && t1.includes('+223 70123123'), t1.slice(0, 200));
  // La référence est facultative : le bouton émet directement les billets
  ok('le bouton émet les billets (référence facultative)', t1.includes('Émettre les billets') && !t1.includes('Saisissez la référence'), t1.slice(0, 200));
  await p.fill(`tr[data-m="${r.ref}"] .m-txn`, 'OM-TEST-42');
  await p.click(`tr[data-m="${r.ref}"] button[data-ok]`);
  await p.waitForTimeout(1200);
  const o = await (await fetch(BASE + '/api/admin/commandes-manuelles', { headers: KEY })).json();
  ok('après validation, la commande n\'est plus en attente', !o.some(c => c.ref === r.ref));
  const det = await (await fetch(BASE + `/api/orders/${r.ref}`, { headers: { 'x-order-token': r.token } })).json();
  ok('la commande est payée avec 2 billets', det.status === 'PAID' && det.tickets.length === 2, JSON.stringify(det.status));
  ok('places 1 et 2 de la pelouse libre : pas de numéro de place', det.tickets.every(t => t.siege === null), JSON.stringify(det.tickets));
  // Onglet publication : champs de plan
  await p.click('#nav button[data-p="new"]');
  await p.waitForSelector('#f-trs .tr-plan', { timeout: 5000 }).catch(() => {});
  ok('publication : champs rangées et places par rangée', (await p.locator('#f-trs .x-rang').count()) === 1 && (await p.locator('#f-trs .x-parr').count()) === 1);
  await p.screenshot({ path: '/tmp/claude-0/-home-claude/a7d3e012-964c-5e4a-86be-c6d8010d4ffd/scratchpad/tests/e2e-3-admin-manuel.png' });
  await b.close();
  console.log(`\n${pass} vérification(s) réussie(s), ${fail} échec(s)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERREUR', e); process.exit(1); });
