'use strict';
// Tests de sécurité : chaque correction de l'audit a son contrôle. Base temporaire, serveur réel sur port libre.
const os = require('os'), path = require('path'), fs = require('fs'), { spawnSync } = require('child_process');
const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const tmp = path.join(os.tmpdir(), 'eticket-secu-' + Date.now() + '.sqlite');
process.env.PAIEMENT_EN_LIGNE = '0';            // paiement en ligne coupé (défaut)
process.env.DB_PATH = tmp; process.env.ADMIN_KEY = 'cle-secu-test-123'; process.env.CONTROL_KEY = 'cle-borne-secu';
process.env.PORT = '0'; process.env.TRUST_PROXY = '1'; process.env.RATE_ORDERS_PER_10MIN = '1000';
const assert = require('assert');
const { server } = require(path.join(ROOT, 'server.js'));
let base, pass = 0, fail = 0;
const K = { 'x-api-key': 'cle-secu-test-123', 'Content-Type': 'application/json' };
let ip = 0;
const req = async (method, p, { body, headers = {} } = {}) => {
  ip++; const r = await fetch(base + p, { method, redirect: 'manual', headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), 'X-Forwarded-For': '10.9.' + (ip >> 8 & 255) + '.' + (ip & 255), ...headers }, body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (_) {}
  return { status: r.status, headers: r.headers, text, json };
};
async function t(name, fn) {
  try { await fn(); pass++; console.log('  ✔ ' + name); }
  catch (e) { fail++; console.log('  ✘ ' + name + '\n      ' + e.message.split('\n')[0]); }
}
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  const future = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 16);
  const ev = await req('POST', '/api/admin/events', { headers: K, body: { type: 'Football', titre: 'Test sécurité', adv: 'x', date: future, lieu: 'Stade', tribunes: [{ nom: 'Pelouse', prix: 500, stock: 50 }] } });
  const tribuneId = (await req('GET', '/api/events')).json.find(e => e.titre === 'Test sécurité').tribunes[0].id;
  const eventId = ev.json.id || (await req('GET', '/api/events')).json.find(e => e.titre === 'Test sécurité').id;
  const order = await req('POST', '/api/orders', { body: { eventId, tribuneId, qty: 1, operator: 'wave', phone: '70112233' } });
  const ref = order.json && order.json.ref, token = order.json && order.json.token;

  console.log('Jeton de commande');
  await t('le jeton dans l\'URL (?token=) n\'ouvre plus la commande (404)', async () => assert.equal((await req('GET', `/api/orders/${ref}?token=${token}`)).status, 404));
  await t('le jeton dans l\'en-tête x-order-token ouvre la commande (200)', async () => assert.equal((await req('GET', `/api/orders/${ref}`, { headers: { 'x-order-token': token } })).status, 200));
  await t('un mauvais jeton d\'en-tête est refusé (404)', async () => assert.equal((await req('GET', `/api/orders/${ref}`, { headers: { 'x-order-token': 'mauvais' } })).status, 404));

  console.log('Paiement en ligne coupé');
  await t('statut CinetPay : 404 quand PAIEMENT_EN_LIGNE n\'est pas à 1', async () => assert.equal((await req('GET', '/api/cinetpay/status?ref=' + ref + '&token=' + token)).status, 404));
  await t('webhook CinetPay : 404', async () => assert.equal((await req('POST', '/api/webhooks/cinetpay', { body: { cpm_trans_id: ref } })).status, 404));
  await t('webhook Orange : 404', async () => assert.equal((await req('POST', '/api/webhooks/orange', { body: { notif_token: 'x' } })).status, 404));
  await t('webhook Moov : 404', async () => assert.equal((await req('POST', '/api/webhooks/moov', { body: 'x' })).status, 404));
  await t('page de simulation et validation simulée : 404', async () => {
    assert.equal((await req('GET', `/sandbox/pay/${ref}`)).status, 404);
    assert.equal((await req('POST', `/sandbox/pay/${ref}/ok`)).status, 404);
  });
  await t('la commande n\'est pas payée par une notification sans paiement en ligne', async () => {
    const o = await req('GET', `/api/orders/${ref}`, { headers: { 'x-order-token': token } });
    assert.equal(o.json.status, 'PENDING');
  });

  console.log('Entrées malformées');
  await t('corps JSON qui n\'est pas un objet : 400 (pas 500)', async () => assert.equal((await req('POST', '/api/cart/quote', { body: 'null' })).status, 400));
  await t('adresse statique mal encodée : 400 (pas 500)', async () => assert.equal((await req('GET', '/%E0%A4%A')).status, 400));
  await t('caractère NUL dans l\'adresse : 400', async () => assert.equal((await req('GET', '/index.html%00.js')).status, 400));
  await t('traversée de répertoire : jamais un fichier hors du dossier public', async () => {
    const r = await req('GET', '/..%2F..%2Fserver.js');
    assert.ok(r.status === 403 || r.status === 404 || r.status === 400, 'statut ' + r.status);
    assert.ok(!/const \{ server \}|require\('node:/.test(r.text));
  });

  console.log('En-têtes');
  await t('pages admin et contrôle : Cache-Control no-store', async () => {
    assert.equal((await req('GET', '/admin.html')).headers.get('cache-control'), 'no-store');
    assert.equal((await req('GET', '/controle.html')).headers.get('cache-control'), 'no-store');
  });
  await t('Cross-Origin-Resource-Policy same-origin sur les pages', async () => assert.equal((await req('GET', '/')).headers.get('cross-origin-resource-policy'), 'same-origin'));
  await t('CSP : script-src sans unsafe-inline', async () => {
    const csp = (await req('GET', '/')).headers.get('content-security-policy');
    const script = csp.split(';').map(s => s.trim()).find(s => s.startsWith('script-src'));
    assert.ok(script && !/unsafe-inline/.test(script), script);
  });
  await t('CSP : frame-ancestors none, object-src none, base-uri self', async () => {
    const csp = (await req('GET', '/')).headers.get('content-security-policy');
    assert.ok(/frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp) && /base-uri 'self'/.test(csp));
  });

  console.log('Code livré');
  await t('aucune clé du personnel dans le dossier livré', async () => {
    assert.ok(!fs.existsSync(path.join(ROOT, 'cles-acces.txt')) && !fs.existsSync(path.join(ROOT, 'cles-acces.json')));
  });
  await t('aucun script inline (sans src) dans les pages', async () => {
    for (const f of ['index.html', 'admin.html', 'controle.html', 'conditions.html', 'confidentialite.html', '404.html']) {
      const html = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
      const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].filter(m => m[1].trim());
      assert.equal(inline.length, 0, f + ' : ' + inline.length + ' bloc(s) inline');
    }
  });
  await t('aucun gestionnaire d\'événement HTML (onclick=…) dans les pages', async () => {
    for (const f of ['index.html', 'admin.html', 'controle.html']) {
      const html = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
      assert.ok(!/<[^>]+\son(click|change|input|load|error|submit)=/.test(html), f);
    }
  });
  await t('Netlify : fonctions de paiement en ligne répondent 404 quand le commutateur est coupé', async () => {
    delete process.env.PAIEMENT_EN_LIGNE;
    for (const fn of ['initier_paiement', 'webhook_cinetpay', 'statut_cinetpay']) {
      const mod = await import(pathToFileURL(path.join(ROOT, 'netlify/functions', fn + '.mjs')).href);
      const r = await mod.default(new Request('http://x/' + fn, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }));
      assert.equal(r.status, 404, fn + ' : ' + r.status);
    }
  });
  await t('démarrage refusé : clés de développement sur une adresse publique', async () => {
    const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'server.js')], {
      cwd: ROOT, encoding: 'utf8', timeout: 8000,
      env: { PATH: process.env.PATH, DB_PATH: path.join(os.tmpdir(), 'eticket-secu-x-' + Date.now() + '.sqlite'), BASE_URL: 'https://billetterie.exemple.ml', KEYS_FILE: 'none', PORT: '0' }
    });
    assert.equal(r.status, 1, 'code ' + r.status + ' ' + (r.stdout || '') + (r.stderr || ''));
    assert.ok(/clés de développement/.test(r.stdout + r.stderr));
  });

  console.log('Audit du 28 novembre');
  await t('limite par IP : une adresse réelle fixe reste bloquée même si le client change la première valeur de X-Forwarded-For', async () => {
    let bloque = 0;
    for (let i = 0; i < 30; i++) {
      const r = await fetch(base + '/api/staff/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.' + i + ', 203.0.113.9' }, body: JSON.stringify({ key: 'mauvaise' }) });
      if (r.status === 429) bloque++;
    }
    assert.ok(bloque > 0, 'aucun blocage après 30 essais avec des adresses usurpées');
  });
  await t('code de récupération SMS : un nouveau code ne remet pas les essais à zéro', async () => {
    const store = require(path.join(ROOT, 'db'));
    const phone = '70990011';
    const code1 = store.createOtp(phone);
    for (let i = 0; i < 5; i++) store.verifyOtp(phone, '000000' === code1 ? '111111' : '000000');
    const code2 = store.createOtp(phone);
    assert.equal(store.verifyOtp(phone, code2), null, 'le nouveau code a été accepté après 5 essais');
  });
  await t('temps réel : une même adresse est limitée à 8 connexions simultanées', async () => {
    const ctrls = []; const codes = [];
    for (let i = 0; i < 9; i++) {
      const ctrl = new AbortController(); ctrls.push(ctrl);
      try { const r = await fetch(base + '/api/stream', { headers: { 'X-Forwarded-For': '192.0.2.44' }, signal: ctrl.signal }); codes.push(r.status); } catch (e) { codes.push('x'); }
    }
    ctrls.forEach(c => c.abort());
    assert.equal(codes.filter(c => c === 429).length, 1, JSON.stringify(codes));
  });
  await t('démarrage refusé : clés de développement avec écoute sur le réseau (HOST=0.0.0.0)', async () => {
    const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'server.js')], {
      cwd: ROOT, encoding: 'utf8', timeout: 8000,
      env: { PATH: process.env.PATH, DB_PATH: path.join(os.tmpdir(), 'eticket-secu-h-' + Date.now() + '.sqlite'), KEYS_FILE: 'none', PORT: '0', HOST: '0.0.0.0' }
    });
    assert.equal(r.status, 1, 'code ' + r.status);
    assert.ok(/réseau|HOST/.test(r.stdout + r.stderr));
  });
  await t('Caddy : les en-têtes secrets (clé, jeton de commande, autorisation) ne sont pas journalisés', async () => {
    const c = fs.readFileSync(path.join(ROOT, 'deploy', 'Caddyfile'), 'utf8');
    for (const h of ['X-Api-Key', 'X-Order-Token', 'Authorization']) assert.ok(new RegExp('request>headers>' + h + ' delete').test(c), h);
  });
  await t('image Docker : les bases et journaux d\'exécution ne sont pas copiés', async () => {
    const d = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8');
    assert.ok(!/COPY data \.\/data/.test(d), 'COPY data ./data encore présent');
    const ign = fs.readFileSync(path.join(ROOT, '.dockerignore'), 'utf8');
    for (const x of ['data/controle', 'data/journal', '*.sqlite*']) assert.ok(ign.includes(x), x);
  });
  await t('présentation : CSP des scripts sans « unsafe-inline »', async () => {
    const py = fs.readFileSync(path.join(ROOT, 'live_server.py'), 'utf8');
    const m = py.match(/CSP = "([^"]*)"/);
    assert.ok(m && /script-src 'self';/.test(m[1]) && !/script-src[^;]*unsafe-inline/.test(m[1]), m && m[1]);
  });
  await t('présentation : fichiers de clés créés en 0600 (lecture réservée au propriétaire)', async () => {
    if (process.platform === 'win32') return;
    const tmpf = path.join(os.tmpdir(), 'eticket-cle-' + Date.now() + '.txt');
    spawnSync('python3', ['-c', `import sys; sys.path.insert(0, ${JSON.stringify(ROOT)}); import live_server as l; l.ecrire_prive(${JSON.stringify(tmpf)}, 'x')`], { cwd: ROOT, encoding: 'utf8' });
    const mode = fs.statSync(tmpf).mode & 0o777; fs.unlinkSync(tmpf);
    assert.equal(mode, 0o600, mode.toString(8));
  });

  server.closeAllConnections(); server.close();
  for (const f of [tmp]) try { fs.unlinkSync(f); } catch (_) {}
  console.log(`\n${pass} contrôle(s) réussi(s), ${fail} échec(s)`);
  process.exit(fail ? 1 : 0);
})();
