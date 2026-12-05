'use strict';
// CinetPay (guichet de paiement) : Orange Money, Moov, Wave, Sama Money… selon les canaux activés sur votre compte CinetPay.
// Flux sécurisé : la clé API ne quitte JAMAIS le serveur ; le montant est recalculé côté serveur ; le résultat est revérifié
// auprès de CinetPay (POST /v2/payment/check) avant de délivrer les billets — la notification seule n'est jamais crue.
//   POST https://api-checkout.cinetpay.com/v2/payment        -> { code:"201", data:{ payment_url, payment_token } }
//   POST https://api-checkout.cinetpay.com/v2/payment/check  -> { code:"00", data:{ status: ACCEPTED | REFUSED | WAITING_FOR_CUSTOMER, amount, currency } }
// Deux API sont gérées (choisies automatiquement) :
//   • v1 (README « cinetpay-seamless ») si CINETPAY_API_PASSWORD est renseigné : OAuth + jeton de paiement pour la fenêtre Seamless.
//       POST {base}/v1/oauth/login {api_key, api_password} -> access_token
//       POST {base}/v1/payment  (Bearer) -> { payment_token, payment_url }
//       GET  {base}/v1/payment/{merchant_transaction_id} (Bearer) -> { code:100, status:"SUCCESS" | "FAILED" | "PENDING" | "INITIATED" | "EXPIRED" … }
//       base : https://api.cinetpay.net (clé sk_test_…, bac à sable) ou https://api.cinetpay.co (clé sk_live_…, production).
//   • v2 (historique) sinon : apikey + site_id.
const env = k => (process.env[k] || '').trim();
const isV1 = () => !!env('CINETPAY_API_PASSWORD');
const v1Env = () => (env('CINETPAY_API_KEY').startsWith('sk_live_') ? 'production' : 'sandbox');
const cfg = () => ({
  base: env('CINETPAY_BASE_URL') || (isV1() ? (v1Env() === 'production' ? 'https://api.cinetpay.co' : 'https://api.cinetpay.net') : 'https://api-checkout.cinetpay.com/v2'),
  apikey: env('CINETPAY_API_KEY'),
  password: env('CINETPAY_API_PASSWORD'),
  siteId: env('CINETPAY_SITE_ID'),
  channels: env('CINETPAY_CHANNELS') || 'MOBILE_MONEY',      // ALL, MOBILE_MONEY, CREDIT_CARD, WALLET
  currency: env('CINETPAY_CURRENCY') || 'XOF'
});

async function post(path, body) {
  const r = await fetch(cfg().base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(20000)
  });
  return { http: r.status, body: await r.json().catch(() => ({})) };
}

// ---- API v1 : jeton OAuth mis en cache (il expire) ----
let tok = null;
async function login(force) {
  const c = cfg();
  if (!force && tok && tok.key === c.apikey && tok.exp > Date.now() + 60000) return tok.v;
  const r = await fetch(c.base + '/v1/oauth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ api_key: c.apikey, api_password: c.password }), signal: AbortSignal.timeout(20000)
  });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || !b.access_token) throw new Error('CinetPay : connexion refusée (' + r.status + ')');   // jamais de clé dans le message
  tok = { key: c.apikey, v: b.access_token, exp: Date.now() + (Number(b.expires_in) > 0 ? Number(b.expires_in) * 1000 : 3000000) };
  return tok.v;
}
async function v1(method, path, body) {
  for (let essai = 0; essai < 2; essai++) {
    const r = await fetch(cfg().base + path, {
      method, headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + await login(essai > 0) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000)
    });
    if (r.status === 401 && essai === 0) continue;               // jeton expiré : une seule nouvelle connexion
    return { http: r.status, body: await r.json().catch(() => ({})) };
  }
}
const normStatus = (b, order, c) => {
  const d = (b && b.data && typeof b.data === 'object') ? { ...b, ...b.data } : (b || {});
  const st = String(d.status || '').toUpperCase(), code = Number(d.code);
  if (st === 'SUCCESS' || st === 'ACCEPTED' || code === 100) {
    // Le README ne montre pas le montant dans la réponse de statut : s'il est absent, le montant reste celui fixé par le serveur à la création.
    // Si CinetPay renvoie le montant encaissé, il doit égaler la commande (jamais de billets pour un montant inférieur).
    if (d.amount !== undefined && d.amount !== null && Number(d.amount) !== order.total) return 'FAILED';
    return 'SUCCESS';
  }
  if (st === 'FAILED' || st === 'REFUSED' || st === 'INSUFFICIENT_BALANCE' || code === 2010 || code === 2005) return 'FAILED';
  return 'PENDING';                                               // INITIATED, PENDING, EXPIRED, transaction inconnue…
};

module.exports = {
  enabled: () => !!(cfg().apikey && (isV1() ? cfg().password : cfg().siteId)),
  mode: () => (isV1() ? 'v1' : 'v2'),
  async initiate(order, urls) {
    const c = cfg();
    if (!Number.isInteger(order.total) || order.total <= 0 || order.total % 5 !== 0)
      throw new Error('CinetPay exige un montant entier, multiple de 5 (reçu : ' + order.total + ').');
    if (isV1()) {
      const host = (() => { try { return new URL(urls.base || urls.ret).hostname; } catch (_) { return 'e-ticket.local'; } })();
      const { http, body } = await v1('POST', '/v1/payment', {
        currency: c.currency, merchant_transaction_id: order.ref, amount: order.total, lang: 'fr',
        designation: 'Billets E-Ticket Mali ' + order.ref,
        client_email: env('CINETPAY_CLIENT_EMAIL') || 'no-reply@' + (host === 'localhost' ? 'e-ticket.local' : host),
        client_first_name: 'Client', client_last_name: 'E-Ticket',
        ...(order.phone ? { client_phone_number: '+223' + order.phone } : {}),
        success_url: urls.ret, failed_url: urls.ret, notify_url: urls.notif,
        channel: env('CINETPAY_CHANNEL') || 'PUSH', direct_pay: false
      });
      const d = (body && body.data && typeof body.data === 'object') ? { ...body, ...body.data } : (body || {});
      const token = d.payment_token || d.paymentToken, url = d.payment_url || d.paymentUrl;
      if (!token || !url) throw new Error('CinetPay : création refusée (' + http + ' ' + (d.code || '') + ' ' + (d.message || '') + ')');
      return { providerRef: token, notifToken: null, payUrl: url, payToken: token, payEnv: v1Env() };
    }
    const { http, body } = await post('/payment', {
      apikey: c.apikey, site_id: c.siteId, transaction_id: order.ref, amount: order.total, currency: c.currency,
      description: 'Billets E-Ticket Mali ' + order.ref, notify_url: urls.notif, return_url: urls.ret,
      channels: c.channels, lang: 'fr', metadata: order.ref
    });
    if (String(body.code) !== '201' || !body.data || !body.data.payment_url)
      throw new Error('CinetPay : création refusée (' + http + ' ' + (body.code || '') + ' ' + (body.message || '') + ')');
    return { providerRef: body.data.payment_token || order.ref, notifToken: null, payUrl: body.data.payment_url };
  },
  async checkStatus(order) {
    const c = cfg();
    if (isV1()) { const { body } = await v1('GET', '/v1/payment/' + encodeURIComponent(order.ref)); return normStatus(body, order, c); }
    const { body } = await post('/payment/check', { apikey: c.apikey, site_id: c.siteId, transaction_id: order.ref });
    const st = String(body.data && body.data.status || '').toUpperCase();
    if (String(body.code) === '00' && st === 'ACCEPTED') {
      // On vérifie que la somme encaissée correspond bien à la commande (jamais de billets pour un montant inférieur).
      if (Number(body.data.amount) !== order.total || String(body.data.currency || c.currency) !== c.currency) return 'FAILED';
      return 'SUCCESS';
    }
    if (st === 'REFUSED' || String(body.code) === '627') return 'FAILED';
    return 'PENDING';                                  // WAITING_FOR_CUSTOMER, transaction inconnue, erreur réseau…
  }
};
