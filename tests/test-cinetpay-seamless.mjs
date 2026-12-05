// Contrat CinetPay API v1 (OAuth, /v1/payment, statut) + kit Seamless. Faux serveur CinetPay local, faux kit côté navigateur (le vrai kit n'est pas joignable ici).
import http from 'node:http'; import { createRequire } from 'node:module'; import fs from 'node:fs';
const require = createRequire(import.meta.url), R = []; let fail = 0;
const ok = (n, c, d) => { if (!c) fail++; R.push((c ? 'OK     ' : 'ÉCHEC  ') + n + (c || !d ? '' : ' → ' + d)); };
const KEY = 'sk_test_FAUXFAUXFAUX', PWD = 'mdp-factice'; let statut = 'INITIATED', logins = 0, last = null, amount = 5000;
const fake = http.createServer((q, s) => {
  let b = ''; q.on('data', c => b += c); q.on('end', () => {
    const j = (c, o) => { s.writeHead(c, { 'content-type': 'application/json' }); s.end(JSON.stringify(o)); };
    if (q.url === '/v1/oauth/login') { logins++; const x = JSON.parse(b); return x.api_key === KEY && x.api_password === PWD ? j(200, { access_token: 'tok' + logins, expires_in: 3600 }) : j(401, { message: 'bad' }); }
    if (q.headers.authorization !== 'Bearer tok' + logins) return j(401, { message: 'token' });
    if (q.url === '/v1/payment' && q.method === 'POST') { last = JSON.parse(b); return j(200, { code: 200, payment_token: 'PT123', payment_url: 'https://secure.cinetpay.net/checkout/PT123' }); }
    if (q.url.startsWith('/v1/payment/')) return j(200, { code: statut === 'SUCCESS' ? 100 : 0, status: statut, amount });
    j(404, {});
  });
});
await new Promise(r => fake.listen(0, '127.0.0.1', r));
Object.assign(process.env, { CINETPAY_API_KEY: KEY, CINETPAY_API_PASSWORD: PWD, CINETPAY_BASE_URL: `http://127.0.0.1:${fake.address().port}` });
const cp = require('../providers/cinetpay.js');
ok('mode v1 détecté', cp.mode() === 'v1' && cp.enabled());
const o = { ref: 'ETABC12345678', total: 5000, phone: '70123456' };
const out = await cp.initiate(o, { ret: 'https://billets.test/retour', notif: 'https://billets.test/notif', base: 'https://billets.test' });
ok('jeton de paiement + URL renvoyés', out.payToken === 'PT123' && out.payUrl.includes('secure.cinetpay.net') && out.payEnv === 'sandbox');
ok('corps /v1/payment conforme', last.merchant_transaction_id === o.ref && last.amount === 5000 && last.currency && last.notify_url === 'https://billets.test/notif' && last.client_phone_number === '+22370123456');
ok('statut INITIATED → PENDING', await cp.checkStatus(o) === 'PENDING');
statut = 'SUCCESS'; ok('statut SUCCESS (montant égal) → SUCCESS', await cp.checkStatus(o) === 'SUCCESS');
amount = 1000; ok('montant payé inférieur → FAILED (jamais de billet)', await cp.checkStatus(o) === 'FAILED'); amount = 5000;
statut = 'FAILED'; ok('statut FAILED → FAILED', await cp.checkStatus(o) === 'FAILED');
statut = 'EXPIRED'; ok('statut EXPIRED → PENDING', await cp.checkStatus(o) === 'PENDING');
ok('connexion OAuth mise en cache', logins === 1, 'logins=' + logins);
process.env.CINETPAY_API_PASSWORD = PWD;
// Côté navigateur : fichier client + faux kit (contrat d'appel du README)
const src = fs.readFileSync(new URL('../public/js/cinetpay-checkout.js', import.meta.url), 'utf8');
const calls = []; const win = { ET: {}, document: { createElement: () => ({}), head: { appendChild() {} } }, location: { origin: 'https://billets.test' }, addEventListener() {}, CinetPaySeamless: { open: c => { calls.push(c); setTimeout(() => c.onPaymentSuccess({ transactionId: 'ETABC' }), 0); } } };
new Function('window', 'document', 'location', 'screen', src)(win, win.document, win.location, { width: 1000, height: 800 });
let fin = null;
const done = await win.ET.cinetpay.seamless({ ref: 'ETABC12345678', token: 'T0K', payToken: 'PT123', payUrl: 'https://secure.cinetpay.net/checkout/PT123', payEnv: 'sandbox' }, { onSuccess: r => fin = r });
await new Promise(r => setTimeout(r, 10));
ok('Seamless ouvert avec paymentToken, paymentUrl, environment', done === true && calls[0].paymentToken === 'PT123' && calls[0].paymentUrl.startsWith('https://secure.cinetpay.net/') && calls[0].environment === 'sandbox');
ok('statusUrl pointe sur NOTRE serveur', /^\/api\/cinetpay\/status\?ref=ETABC12345678&token=T0K$/.test(calls[0].statusUrl));
ok('succès Seamless → on interroge le serveur (callback avec la réf)', fin === 'ETABC12345678');
ok('sans jeton → repli pop-up (false)', await win.ET.cinetpay.seamless({ ref: 'X' }, {}) === false);
fake.close(); console.log(R.join('\n') + `\n\n${R.length - fail}/${R.length} OK`); process.exit(fail ? 1 : 0);
