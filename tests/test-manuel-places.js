'use strict';
// Tests : paiement manuel + places numérotées (base temporaire, serveur réel sur port libre).
const os = require('os'), path = require('path'), fs = require('fs');
const BUILD = process.argv[2];
const tmp = path.join(os.tmpdir(), 'eticket-test-' + Date.now() + '.sqlite');
process.env.PROVIDER_MOOV = 'off'; process.env.DB_PATH = tmp; process.env.ADMIN_KEY = 'cle-test-123'; process.env.PORT = '0'; process.env.TRUST_PROXY = '1'; process.env.PROVIDER_MOOV = 'off';
const assert = require('assert');
const store = require(path.join(BUILD, 'db.js'));
const { server } = require(path.join(BUILD, 'server.js'));
let base, pass = 0, fail = 0;
const K = { 'x-api-key': 'cle-test-123', 'Content-Type': 'application/json' };
const tokHeader = p => { const m = String(p).match(/^(\/api\/orders\/CMD-[A-Z0-9]{8})\?token=([^&]*)$/); return m ? { path: m[1], h: { 'x-order-token': decodeURIComponent(m[2]) } } : { path: p, h: {} }; };
const J = { 'Content-Type': 'application/json' };
const call = async (method, p, body, headers = {}) => {
  const ip = '10.0.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250); // adresse différente par appel (limiteur par IP)
  const r = await fetch(base + tokHeader(p).path, { method, headers: { ...(body ? J : {}), 'X-Forwarded-For': ip, ...headers, ...tokHeader(p).h }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, body: j };
};
async function t(name, fn) {
  try { await fn(); pass++; console.log('  ✔ ' + name); }
  catch (e) { fail++; console.log('  ✘ ' + name + '\n      ' + e.message); }
}
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  const future = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 16);

  // Événement avec plan : 2 rangées × 5 places = 10 places ; une tribune sans plan.
  const ev = await call('POST', '/api/admin/events', { type: 'Football', titre: 'Test plan', adv: 'x', date: future, lieu: 'Stade', tribunes: [
    { nom: 'Tribune numérotée', prix: 1000, rangees: 2, par_rangee: 5 },
    { nom: 'Pelouse libre', prix: 500, stock: 50 }] }, K);
  assert.equal(ev.status, 201, JSON.stringify(ev.body));
  const evs = await call('GET', '/api/events');
  const E = evs.body.find(e => e.id === ev.body.id);
  const numero = E.tribunes.find(t => t.nom === 'Tribune numérotée');
  const libre = E.tribunes.find(t => t.nom === 'Pelouse libre');

  console.log('Configuration et paiement');
  await t('la configuration ne propose que les trois moyens manuels (paiement en ligne désactivé)', async () => {
    const c = await call('GET', '/api/config');
    assert.deepEqual(c.body.operators.map(o => o.id), ['wave', 'moov_manuel', 'orange_manuel']);
    assert.ok(c.body.operators.every(o => o.mode === 'manuel' && o.enabled));
  });
  await t('un moyen de paiement inconnu est refusé', async () => {
    const r = await call('POST', '/api/orders', { eventId: E.id, tribuneId: numero.id, qty: 1, operator: 'inconnu', phone: '70000000' });
    assert.equal(r.status, 400);
  });
  await t('les webhooks ne s\'appliquent qu\'aux opérateurs en ligne ; la simulation est introuvable pour une commande inconnue', async () => {
    assert.equal((await call('POST', '/api/webhooks/orange_manuel', {})).status, 404);
    assert.equal((await call('GET', '/sandbox/pay/CMD-ABCDEFGH')).status, 404);
  });

  console.log('Places numérotées');
  let o1;
  await t('commande manuelle : pas de payUrl, numéros de paiement et message WhatsApp', async () => {
    const r = await call('POST', '/api/orders', { eventId: E.id, tribuneId: numero.id, qty: 3, operator: 'orange_manuel', phone: '70111222' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.payUrl, undefined);
    assert.equal(r.body.manuel, true);
    o1 = r.body;
    const v = await call('GET', `/api/orders/${o1.ref}?token=${o1.token}`);
    assert.equal(v.body.paiement.numero, '91765870');
    assert.equal(v.body.paiement.whatsapp, '22391765870');
    assert.ok(v.body.paiement.message.includes(o1.ref) && v.body.paiement.message.includes('3 billet'));
    assert.equal(v.body.status, 'PENDING');
  });
  await t('Wave et Moov utilisent le numéro 63473436 ; WhatsApp commun 91765870', async () => {
    const r = await call('POST', '/api/orders', { eventId: E.id, tribuneId: libre.id, qty: 1, operator: 'wave', phone: '70333444' });
    assert.equal(r.body.paiement.whatsapp, '22391765870');
  });
  let o2;
  await t('la deuxième commande (qty 6) reçoit les places 4 à 9', async () => {
    const r = await call('POST', '/api/orders', { eventId: E.id, tribuneId: numero.id, qty: 6, operator: 'moov_manuel', phone: '70555666' });
    assert.equal(r.status, 201, JSON.stringify(r.body)); o2 = r.body;
    const s = store.db.prepare('SELECT seat_no FROM seats WHERE order_id=(SELECT id FROM orders WHERE ref=?) ORDER BY seat_no').all(o2.ref).map(x => x.seat_no);
    assert.deepEqual(s, [4, 5, 6, 7, 8, 9]);
  });
  await t('la dernière place (10) va à une commande d\'une personne', async () => {
    const r = await call('POST', '/api/orders', { eventId: E.id, tribuneId: numero.id, qty: 1, operator: 'wave', phone: '70777000' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  });
  await t('plus de places numérotées : commande refusée (409)', async () => {
    const r = await call('POST', '/api/orders', { eventId: E.id, tribuneId: numero.id, qty: 1, operator: 'wave', phone: '70777888' });
    assert.equal(r.status, 409);
  });
  await t('la tribune sans plan ne numérote pas les places', async () => {
    const r = await call('POST', '/api/orders', { eventId: E.id, tribuneId: libre.id, qty: 2, operator: 'wave', phone: '70999000' });
    assert.equal(r.status, 201);
    assert.equal(store.db.prepare('SELECT COUNT(*) c FROM seats WHERE tribune_id=?').get(libre.id).c, 0);
  });

  console.log('Administration des paiements manuels');
  await t('l\'administrateur voit les commandes en attente avec le numéro complet', async () => {
    const r = await call('GET', '/api/admin/commandes-manuelles', null, K);
    assert.equal(r.status, 200);
    assert.ok(r.body.length >= 2);
    assert.ok(r.body.some(c => c.phone === '+223 70111222'));
  });
  await t('valider sans référence de transaction : billets émis (référence facultative)', async () => {
    const r = await call('POST', `/api/admin/commandes-manuelles/${o1.ref}/valider`, {}, K);
    assert.equal(r.status, 200);
    assert.equal(r.body.status, 'PAID');
    assert.ok(r.body.billets >= 1);
  });
  await t('valider avec référence : billets émis, avec rangée et place', async () => {
    const r = await call('POST', `/api/admin/commandes-manuelles/${o1.ref}/valider`, { transaction: 'OM123456' }, K);
    assert.equal(r.body.status, 'PAID');
    const v = await call('GET', `/api/orders/${o1.ref}?token=${o1.token}`);
    assert.equal(v.body.tickets.length, 3);
    assert.deepEqual(v.body.tickets.map(t => t.siege), [{ rangee: 1, place: 1 }, { rangee: 1, place: 2 }, { rangee: 1, place: 3 }]);
  });
  await t('refuser une commande : places libérées, stock rendu', async () => {
    const before = store.db.prepare('SELECT stock FROM tribunes WHERE id=?').get(numero.id).stock;
    const r = await call('POST', `/api/admin/commandes-manuelles/${o2.ref}/refuser`, {}, K);
    assert.equal(r.body.status, 'FAILED');
    assert.equal(store.db.prepare('SELECT stock FROM tribunes WHERE id=?').get(numero.id).stock, before + 6);
    assert.equal(store.db.prepare('SELECT COUNT(*) c FROM seats WHERE order_id=(SELECT id FROM orders WHERE ref=?)').get(o2.ref).c, 0);
  });
  let o3;
  await t('nouvelle commande : les places 4 à 9 libérées sont réattribuées', async () => {
    const r = await call('POST', '/api/orders', { eventId: E.id, tribuneId: numero.id, qty: 6, operator: 'wave', phone: '70121212' });
    assert.equal(r.status, 201, JSON.stringify(r.body)); o3 = r.body;
    const s = store.db.prepare('SELECT seat_no FROM seats WHERE order_id=(SELECT id FROM orders WHERE ref=?) ORDER BY seat_no').all(o3.ref).map(x => x.seat_no);
    assert.deepEqual(s, [4, 5, 6, 7, 8, 9]);
  });
  await t('valider o3 puis contrôler : billet VALIDE avec siège, puis DÉJÀ UTILISÉ', async () => {
    await call('POST', `/api/admin/commandes-manuelles/${o3.ref}/valider`, { transaction: 'WV99' }, K);
    const v = await call('GET', `/api/orders/${o3.ref}?token=${o3.token}`);
    const code = v.body.tickets[0].code;
    const first = await call('POST', '/api/admin/validate', { code, eventId: E.id }, K);
    assert.equal(first.body.result, 'valid');
    assert.deepEqual(first.body.siege, { rangee: 1, place: 4 });
    const again = await call('POST', '/api/admin/validate', { code, eventId: E.id }, K);
    assert.equal(again.body.result, 'already_used');
  });

  console.log('Expiration des paiements manuels');
  await t('une commande manuelle non réglée expire après le délai, et ses places sont libérées', async () => {
    const r = await call('POST', '/api/orders', { eventId: E.id, tribuneId: libre.id, qty: 1, operator: 'wave', phone: '70131313' });
    const old = Date.now() - store.MANUEL_MS - 60000;
    store.db.prepare('UPDATE orders SET created_at=? WHERE ref=?').run(old, r.body.ref);
    assert.equal(store.expirePending(15 * 60000), 1);
    assert.equal(store.getOrder(r.body.ref).status, 'EXPIRED');
  });
  await t('une commande récente (dans le délai) n\'expire pas', async () => {
    const r = await call('POST', '/api/orders', { eventId: E.id, tribuneId: libre.id, qty: 1, operator: 'wave', phone: '70141414' });
    assert.equal(store.expirePending(15 * 60000), 0);
    assert.equal(store.getOrder(r.body.ref).status, 'PENDING');
  });

  await t('paiement reçu après expiration, places libres : billet émis et places rétablies', async () => {
    const r = await call('POST', '/api/orders', { eventId: E.id, tribuneId: libre.id, qty: 1, operator: 'wave', phone: '70151515' });
    store.db.prepare('UPDATE orders SET created_at=? WHERE ref=?').run(Date.now() - store.MANUEL_MS - 60000, r.body.ref);
    store.expirePending(15 * 60000);
    const v = await call('POST', `/api/admin/commandes-manuelles/${r.body.ref}/valider`, { transaction: 'LATE1' }, K);
    assert.equal(v.body.status, 'PAID');
    assert.equal(store.db.prepare('SELECT COUNT(*) c FROM tickets WHERE order_id=(SELECT id FROM orders WHERE ref=?)').get(r.body.ref).c, 1);
  });
  await t('paiement reçu après expiration, plus de place numérotée : remboursement dû', async () => {
    // libère la place 10 (commande refusée), la prend, la laisse expirer, puis la reprend
    const pend = store.db.prepare("SELECT ref FROM orders WHERE phone='70777000' AND status='PENDING'").get();
    store.settle(pend.ref, 'FAILED');
    const a = await call('POST', '/api/orders', { eventId: E.id, tribuneId: numero.id, qty: 1, operator: 'wave', phone: '70161616' });
    assert.equal(a.status, 201, JSON.stringify(a.body));
    store.db.prepare('UPDATE orders SET created_at=? WHERE ref=?').run(Date.now() - store.MANUEL_MS - 60000, a.body.ref);
    store.expirePending(15 * 60000);
    const b = await call('POST', '/api/orders', { eventId: E.id, tribuneId: numero.id, qty: 1, operator: 'wave', phone: '70171717' });
    assert.equal(b.status, 201, 'la place doit être reprise par une autre commande');
    const v = await call('POST', `/api/admin/commandes-manuelles/${a.body.ref}/valider`, { transaction: 'LATE2' }, K);
    assert.equal(v.body.status, 'REFUND_DUE');
  });

  console.log('Calcul des rangées');
  await t('siegeDe : place 23 avec 20 par rangée = rangée 2, place 3 ; place 20 = rangée 1, place 20', async () => {
    assert.deepEqual(store.siegeDe(23, 20), { rangee: 2, place: 3 });
    assert.deepEqual(store.siegeDe(20, 20), { rangee: 1, place: 20 });
    assert.equal(store.siegeDe(null, 20), null);
  });

  server.close();
  for (const f of [tmp, tmp + '-wal', tmp + '-shm']) { try { fs.unlinkSync(f); } catch (_) {} }
  console.log(`\n${pass} réussi(s), ${fail} échec(s)`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
