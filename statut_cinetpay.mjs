import { env as envPaiement } from '../lib/env.mjs';
// Point de contrôle du statut pour la fenêtre Seamless (option statusUrl du kit). Le navigateur n'est jamais cru :
// on revérifie auprès de CinetPay (confirmer), puis on répond au format attendu : { code, status, merchant_transaction_id }.
import { json, TRANSAC_RE } from '../lib/util.mjs';
import { confirmer } from '../lib/paiement.mjs';
import { sql } from '../lib/drivers.mjs';

export default async (req) => {
  if (envPaiement('PAIEMENT_EN_LIGNE') !== '1') return new Response(JSON.stringify({ error: 'Paiement en ligne désactivé.' }), { status: 404, headers: { 'content-type': 'application/json' } });
  const id = String(new URL(req.url).searchParams.get('transactionId') || new URL(req.url).searchParams.get('ref') || '');
  if (!TRANSAC_RE.test(id)) return json({ error: 'Transaction invalide.' }, 400);
  try {
    const r = await confirmer(id);
    if (r.raison === 'inconnue') return json({ error: 'Transaction introuvable.' }, 404);
    let st = r.ok ? 'SUCCESS' : r.raison === 'refuse' ? 'FAILED' : 'PENDING';
    if (!r.ok && st === 'PENDING') {                                    // commande déjà expirée/échouée côté base
      const [c] = await (await sql()).query('SELECT statut FROM commandes WHERE transac_id = $1', [id]);
      if (c && (c.statut === 'echoue' || c.statut === 'remboursement_du')) st = 'FAILED';
    }
    return json({ code: st === 'SUCCESS' ? 100 : st === 'FAILED' ? 2010 : 0, status: st, merchant_transaction_id: id });
  } catch (e) { console.error('[statut_cinetpay]', id, e.message); return json({ code: 0, status: 'PENDING', merchant_transaction_id: id }); }
};
export const config = { path: '/api/cinetpay/status', method: 'GET', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
