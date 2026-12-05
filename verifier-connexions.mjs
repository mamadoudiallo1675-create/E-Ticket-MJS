// Vérifie, avec les VRAIS pilotes (mongodb et @netlify/database installés), que les deux bases répondent.
// À lancer sur votre machine, après « npm install », avec vos variables d'environnement :
//   MONGODB_URI=... MONGODB_DB=eticket NETLIFY_DB_URL=...   node netlify/scripts/verifier-connexions.mjs
// (sous « netlify dev », NETLIFY_DB_URL est fourni automatiquement). Aucun secret n'est affiché ; les essais sont supprimés aussitôt.
import { sql, mongo } from '../lib/drivers.mjs';
let ko = 0; const say = (ok, m, d = '') => { if (!ok) ko++; console.log((ok ? 'OK    ' : 'ÉCHEC ') + m + (ok ? '' : ' — ' + d)); };
const msg = e => String((e && e.message) || e).replace(/mongodb(\+srv)?:\/\/[^\s]+/g, 'mongodb://***').slice(0, 200);

try {
  const m = await mongo();
  await m.command({ ping: 1 });                                   say(true, 'MongoDB Atlas : connexion et ping');
  const c = m.collection('_verification'), id = 'essai-' + Date.now();
  await c.insertOne({ _id: id, le: new Date().toISOString() });
  const d = await c.findOne({ _id: id });                         say(!!d, 'MongoDB : écriture et lecture', 'document introuvable');
  const u = await c.updateOne({ _id: id }, { $set: { ok: true } }); say(u.modifiedCount === 1, 'MongoDB : mise à jour atomique');
  await c.deleteOne({ _id: id });                                  say(true, 'MongoDB : nettoyage de l\'essai');
} catch (e) { say(false, 'MongoDB Atlas', msg(e) + ' (adresse MONGODB_URI, utilisateur, liste d\'accès IP d\'Atlas : 0.0.0.0/0 sur Netlify)'); }

if (!process.env.NETLIFY_DB_URL && !process.env.NETLIFY_DEV) console.log('INFO  NETLIFY_DB_URL absent : le test SQL tentera la détection automatique (fonctionne sous « netlify dev » ou sur Netlify).');
try {
  const s = await sql();
  const r = await s.query('SELECT 1 AS un');                      say(r[0] && Number(r[0].un) === 1, 'Netlify Database (PostgreSQL) : connexion');
  const t = await s.query('SELECT COUNT(*) AS n FROM tribunes');   say(true, `SQL : table « tribunes » présente (${t[0].n} tribune(s))`);
  await s.query('SELECT COUNT(*) AS n FROM commandes');             say(true, 'SQL : table « commandes » présente');
  const x = await s.tx(async q => (await q.query('SELECT 2 AS deux'))[0].deux); say(Number(x) === 2, 'SQL : transaction (BEGIN/COMMIT) fonctionnelle');
} catch (e) { say(false, 'Netlify Database', msg(e) + ' (migration appliquée ? « netlify database migrations apply » en local, ou déploiement)'); }

console.log(ko ? `\n${ko} problème(s).` : '\nTout répond.'); process.exit(ko ? 1 : 0);
