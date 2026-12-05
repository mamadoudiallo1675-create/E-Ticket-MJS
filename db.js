'use strict';
/* ======================================================================================
   DONNÉES — PostgreSQL (une seule base, plusieurs schémas logiques par domaine ; détails : BASES-DE-DONNEES.md)

   Domaine        Tables                                   Contenu
   UTILISATEURS   orders, tickets, seats, otp, sessions,   commandes, paiements, billets, places, codes SMS, sessions, support
                  support
   ADMIN          events, tribunes, admin_log              événements, tribunes, tarifs, stocks ; journal des modifications (ajout seul)
   PERSONNEL      staff, staff_log, staff_meta             comptes, rôles, clés hachées, révocation, journal des connexions (ajout seul)
   CONTRÔLE       ctl_entrees, ctl_scans                   1 billet = 1 entrée (clé = code), journal des passages (ajout seul)
   JOURNAL        journal                                  activité de tous les visiteurs et du personnel (ajout seul)

   Garanties : une transaction par opération métier ; les lignes concernées sont verrouillées (FOR UPDATE) pour éviter
   la survente de places et le double envoi de billets. Les journaux (admin_log, staff_log, ctl_*, journal) refusent
   UPDATE et DELETE au niveau de la base (déclencheurs).
   ====================================================================================== */
const { Pool, types } = require('pg');
const crypto = require('crypto');
const { EventEmitter } = require('events');

// bigint (horodatages en ms, compteurs) -> nombre JS : sûr tant que les valeurs restent sous 2^53.
types.setTypeParser(20, v => parseInt(v, 10));
// numeric (agrégats) -> nombre
types.setTypeParser(1700, v => parseFloat(v));

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL manquant : adresse PostgreSQL (Render : « Internal Database URL »).');
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: +process.env.DB_POOL_MAX || 10,
  ssl: process.env.DATABASE_SSL === '1' ? { rejectUnauthorized: true } : undefined,
  idleTimeoutMillis: 30000
});
pool.on('error', e => console.error('[base] connexion inactive :', e.message));

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const all = (sql, p = [], c = pool) => c.query(sql, p).then(r => r.rows);
const one = (sql, p = [], c = pool) => c.query(sql, p).then(r => r.rows[0]);
const exec = (sql, p = [], c = pool) => c.query(sql, p);

/** Exécute fn dans une transaction. Toutes les écritures passent par le même client. */
async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

// ---- Schéma ---------------------------------------------------------------------------------------
const SCHEMA = `
CREATE TABLE IF NOT EXISTS events(
  id BIGSERIAL PRIMARY KEY,
  type TEXT NOT NULL, sport TEXT NOT NULL DEFAULT '', titre TEXT NOT NULL, adv TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL, lieu TEXT NOT NULL, grad TEXT NOT NULL DEFAULT '',
  heure_confirmee INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS tribunes(
  id BIGSERIAL PRIMARY KEY,
  event_id BIGINT NOT NULL REFERENCES events(id),
  nom TEXT NOT NULL, prix INTEGER NOT NULL CHECK(prix>0), stock INTEGER NOT NULL CHECK(stock>=0),
  rangees INTEGER NOT NULL DEFAULT 0, par_rangee INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_tribunes_event ON tribunes(event_id);
CREATE TABLE IF NOT EXISTS admin_log(
  id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS staff_meta(k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS staff(
  id BIGSERIAL PRIMARY KEY,
  nom TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','control')), poste TEXT NOT NULL DEFAULT '',
  key_hash TEXT NOT NULL UNIQUE,                       -- empreinte de la clé : la clé elle-même n'est JAMAIS stockée
  source TEXT NOT NULL DEFAULT 'admin',                -- 'env' (configuration au démarrage) ou 'admin' (créé depuis l'écran Personnel)
  actif INTEGER NOT NULL DEFAULT 1, cree_le BIGINT NOT NULL, revoque_le BIGINT,
  derniere_connexion BIGINT, nb_connexions INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS staff_log(
  id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, staff_id BIGINT, nom TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', ip TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS orders(
  id BIGSERIAL PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL,
  event_id BIGINT NOT NULL REFERENCES events(id),
  tribune_id BIGINT NOT NULL REFERENCES tribunes(id),
  qty INTEGER NOT NULL, total INTEGER NOT NULL,
  operator TEXT NOT NULL, phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',      -- PENDING PAID FAILED EXPIRED REFUND_DUE REFUNDED
  provider_ref TEXT, notif_token TEXT, provider_status TEXT,
  provider_txn TEXT, last_check BIGINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_notif ON orders(notif_token);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_phone ON orders(phone);
CREATE TABLE IF NOT EXISTS tickets(                -- le billet acheté ; son usage (entrée au stade) est dans ctl_entrees
  code TEXT PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id),
  event_id BIGINT NOT NULL,
  seat_no INTEGER
);
CREATE INDEX IF NOT EXISTS idx_tickets_order ON tickets(order_id);
CREATE TABLE IF NOT EXISTS seats(
  tribune_id BIGINT NOT NULL REFERENCES tribunes(id),
  seat_no INTEGER NOT NULL,
  order_id BIGINT NOT NULL REFERENCES orders(id),
  PRIMARY KEY(tribune_id, seat_no)
);
CREATE INDEX IF NOT EXISTS idx_seats_order ON seats(order_id);
CREATE TABLE IF NOT EXISTS otp(
  phone TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at BIGINT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions(
  token_hash TEXT PRIMARY KEY, phone TEXT NOT NULL, expires_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS support(
  id BIGSERIAL PRIMARY KEY, phone TEXT, message TEXT NOT NULL, created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS ctl_entrees(             -- un billet = une seule entrée (clé primaire)
  code TEXT PRIMARY KEY, event BIGINT NOT NULL, at BIGINT NOT NULL, staff BIGINT, poste TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS ctl_scans(               -- un document par passage devant une borne (accepté ou refusé)
  id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, doc JSONB NOT NULL
);
CREATE TABLE IF NOT EXISTS journal(                 -- activité de tous les visiteurs et du personnel
  id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, actor TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL DEFAULT '', target TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '',
  session TEXT NOT NULL DEFAULT '', device TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_journal_at ON journal(at);

CREATE OR REPLACE FUNCTION refuser_modification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'journal en lecture seule'; END $$;
DROP TRIGGER IF EXISTS admin_log_ro ON admin_log;
CREATE TRIGGER admin_log_ro BEFORE UPDATE OR DELETE ON admin_log FOR EACH ROW EXECUTE FUNCTION refuser_modification();
DROP TRIGGER IF EXISTS staff_log_ro ON staff_log;
CREATE TRIGGER staff_log_ro BEFORE UPDATE OR DELETE ON staff_log FOR EACH ROW EXECUTE FUNCTION refuser_modification();
DROP TRIGGER IF EXISTS ctl_entrees_ro ON ctl_entrees;
CREATE TRIGGER ctl_entrees_ro BEFORE UPDATE OR DELETE ON ctl_entrees FOR EACH ROW EXECUTE FUNCTION refuser_modification();
DROP TRIGGER IF EXISTS ctl_scans_ro ON ctl_scans;
CREATE TRIGGER ctl_scans_ro BEFORE UPDATE OR DELETE ON ctl_scans FOR EACH ROW EXECUTE FUNCTION refuser_modification();
DROP TRIGGER IF EXISTS journal_ro ON journal;
CREATE TRIGGER journal_ro BEFORE UPDATE OR DELETE ON journal FOR EACH ROW EXECUTE FUNCTION refuser_modification();
`;

const MANUEL_MS = (+process.env.MANUEL_DELAI_H || 24) * 3600000;
let SALT = '';

async function init() {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(884422)');     // une seule initialisation à la fois (plusieurs instances)
    await c.query(SCHEMA);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { c.release(); }
  const { resolve } = require('./sports');
  for (const e of await all("SELECT id,type FROM events WHERE sport=''")) {
    const sp = resolve(e.type); if (sp) await exec('UPDATE events SET sport=$1 WHERE id=$2', [sp, e.id]);
  }
  const r = await one("SELECT v FROM staff_meta WHERE k='salt'");
  if (r) SALT = r.v;
  else { SALT = crypto.randomBytes(24).toString('hex'); await exec("INSERT INTO staff_meta(k,v) VALUES('salt',$1) ON CONFLICT (k) DO NOTHING", [SALT]); SALT = (await one("SELECT v FROM staff_meta WHERE k='salt'")).v; }
  if (process.env.SEED !== '0') await seed();
}
const ready = init();

// Dates de démonstration relatives à aujourd'hui : elles restent à venir quel que soit le jour de l'installation.
const inJours = (n, hhmm) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10) + 'T' + hhmm;

async function seed() {
  if (process.env.NODE_ENV === 'production') return;   // jamais de données de démonstration en production
  if ((await one('SELECT COUNT(*) c FROM events')).c) return;
  const data = [
    ['Football', 'Match de démonstration', 'Exemple fictif – non officiel', inJours(5, '17:00'), 'Stade du 26 Mars, Bamako', 'linear-gradient(160deg,#0a8f3c,#064d20 70%,#fcd116 160%)',
      [['Pelouse populaire', 1000, 1800], ['Tribune latérale', 3000, 600], ["Tribune d'honneur", 10000, 120]]],
    ['Football', 'Finale de démonstration', 'Exemple fictif – non officiel', inJours(13, '16:00'), 'Stade Modibo Keïta, Bamako', 'linear-gradient(160deg,#ce1126,#6b0a16 75%)',
      [['Pelouse populaire', 1000, 2400], ['Tribune latérale', 2500, 900], ["Tribune d'honneur", 8000, 0]]],
    ['Basketball', 'Basketball – démonstration', 'Exemple fictif – non officiel', inJours(2, '18:00'), 'Palais des Sports, Bamako', 'linear-gradient(160deg,#e08600,#7a3b00 80%)',
      [['Gradins', 1000, 700], ['Tribune centrale', 3000, 150]]],
    ['Athlétisme', 'Athlétisme – démonstration', 'Exemple fictif – non officiel', inJours(40, '09:00'), 'Stade du 26 Mars, Bamako', 'linear-gradient(160deg,#1769aa,#0b2f52 80%)',
      [['Entrée générale', 500, 3000], ['Tribune couverte', 2000, 400]]],
    ['Culture', 'Culture – démonstration', 'Exemple fictif – non officiel', inJours(60, '20:00'), 'Palais de la Culture, Bamako', 'linear-gradient(160deg,#7b2cbf,#3a0f66 80%)',
      [['Entrée simple', 2000, 1500], ['Carré VIP', 10000, 100]]]
  ];
  const { resolve } = require('./sports');
  await tx(async c => {
    for (const d of data) {
      const id = (await one('INSERT INTO events(type,titre,adv,date,lieu,grad,sport) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id', [d[0], d[1], d[2], d[3], d[4], d[5], resolve(d[0])], c)).id;
      for (const t of d[6]) await exec('INSERT INTO tribunes(event_id,nom,prix,stock) VALUES($1,$2,$3,$4)', [id, t[0], t[1], t[2]], c);
    }
  });
}

// ---- Places numérotées -----------------------------------------------------
// Numéro de place -> rangée et place dans la rangée (ex. place 23 avec 20 par rangée = rangée 2, place 3).
const siegeDe = (seatNo, parRangee) => (seatNo && parRangee > 0)
  ? { rangee: Math.ceil(seatNo / parRangee), place: ((seatNo - 1) % parRangee) + 1 }
  : null;

// Attribue les places libres les plus basses à une commande. Retourne false sans rien écrire
// si le plan n'a pas assez de places libres. Une tribune sans plan (rangées = 0) n'attribue rien.
// Appelée dans la transaction de la commande, la tribune étant verrouillée : pas de course entre deux commandes.
async function reserverPlaces(tribune, orderId, qty, c = pool) {
  if (!(tribune.rangees > 0 && tribune.par_rangee > 0)) return true;
  const cap = tribune.rangees * tribune.par_rangee;
  const prises = new Set((await all('SELECT seat_no FROM seats WHERE tribune_id=$1', [tribune.id], c)).map(r => r.seat_no));
  const libres = [];
  for (let n = 1; n <= cap && libres.length < qty; n++) if (!prises.has(n)) libres.push(n);
  if (libres.length < qty) return false;
  for (const n of libres) await exec('INSERT INTO seats(tribune_id,seat_no,order_id) VALUES($1,$2,$3)', [tribune.id, n, orderId], c);
  return true;
}

// ---- Logique métier --------------------------------------------------------
async function listEvents() {
  const evs = (await all('SELECT * FROM events ORDER BY date')).filter(e => new Date(e.date).getTime() > now() - 3 * 3600000);
  const trs = await all('SELECT id,event_id,nom,prix,stock,rangees,par_rangee FROM tribunes ORDER BY prix');
  return evs.map(e => ({ ...e, tribunes: trs.filter(t => t.event_id === e.id) }));
}

async function createOrder({ eventId, tribuneId, qty, operator, phone, manuel = false }) {
  const token = crypto.randomBytes(24).toString('hex');
  const ref = newRef();
  const order = await tx(async c => {
    // Verrou sur la tribune : deux achats simultanés ne peuvent pas vendre la même place.
    const t = await one('SELECT t.id,t.prix,t.rangees,t.par_rangee,e.date FROM tribunes t JOIN events e ON e.id=t.event_id WHERE t.id=$1 AND t.event_id=$2 FOR UPDATE OF t', [tribuneId, eventId], c);
    if (!t) throw new HttpError(404, 'Tribune ou événement introuvable.');
    if (new Date(t.date).getTime() < now()) throw new HttpError(400, 'Cet événement est déjà passé.');
    const r = await exec('UPDATE tribunes SET stock=stock-$1 WHERE id=$2 AND stock>=$3', [qty, tribuneId, qty], c);
    if (r.rowCount === 0) throw new HttpError(409, "Il ne reste plus assez de places dans cette tribune.");
    const total = t.prix * qty, ts = now();
    await exec('INSERT INTO orders(ref,token_hash,event_id,tribune_id,qty,total,operator,phone,provider_status,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [ref, sha(token), eventId, tribuneId, qty, total, operator, phone, manuel ? 'MANUEL' : null, ts, ts], c);
    const o = await getOrder(ref, c);
    if (!(await reserverPlaces(t, o.id, qty, c))) throw new HttpError(409, 'Il ne reste plus assez de places numérotées dans cette tribune.');
    return o;
  });
  return { order, token };
}

const getOrder = (ref, c = pool) => one('SELECT * FROM orders WHERE ref=$1', [ref], c);
const getOrderByNotif = nt => one('SELECT * FROM orders WHERE notif_token=$1', [nt]);

function checkToken(order, token) {
  if (!order || typeof token !== 'string') return false;
  const a = Buffer.from(sha(token)), b = Buffer.from(order.token_hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function setProviderInfo(ref, { providerRef, notifToken }) {
  await exec('UPDATE orders SET provider_ref=$1, notif_token=$2, updated_at=$3 WHERE ref=$4', [providerRef || null, notifToken || null, now(), ref]);
}
async function touchOrder(id, t) { await exec('UPDATE orders SET last_check=$1 WHERE id=$2', [t, id]); }
async function setProviderStatus(id, status) { await exec('UPDATE orders SET provider_status=$1 WHERE id=$2', [status, id]); }

// Ré-réserve places et stock pour une commande expirée dont le paiement arrive finalement.
async function reprendrePlaces(o, c) {
  const t = await one('SELECT id,rangees,par_rangee FROM tribunes WHERE id=$1 FOR UPDATE', [o.tribune_id], c);
  if (!(await reserverPlaces(t, o.id, o.qty, c))) return false;
  const r = await exec('UPDATE tribunes SET stock=stock-$1 WHERE id=$2 AND stock>=$3', [o.qty, o.tribune_id, o.qty], c);
  if (r.rowCount === 0) { await exec('DELETE FROM seats WHERE order_id=$1', [o.id], c); return false; }
  return true;
}

// Applique un état final du fournisseur (ou de l'administrateur). Idempotent : un paiement n'est traité qu'une fois.
// La commande est verrouillée : webhook et relance du navigateur simultanés ne peuvent pas émettre deux fois les billets.
function settle(ref, providerStatus, txn) {
  return tx(async c => {
    const o = await one('SELECT * FROM orders WHERE ref=$1 FOR UPDATE', [ref], c);
    if (!o) return null;
    const ts = now();
    if (providerStatus === 'SUCCESS') {
      if (o.status === 'PAID' || o.status === 'REFUND_DUE') return o;
      if (o.status !== 'PENDING' && !(await reprendrePlaces(o, c))) {
        // Paiement reçu après expiration, places plus disponibles : remboursement dû.
        await exec("UPDATE orders SET status='REFUND_DUE', provider_txn=$1, updated_at=$2 WHERE id=$3", [txn || null, ts, o.id], c);
        return getOrder(ref, c);
      }
      const seatNos = (await all('SELECT seat_no FROM seats WHERE order_id=$1 ORDER BY seat_no', [o.id], c)).map(r => r.seat_no);
      for (let i = 0; i < o.qty; i++) await exec('INSERT INTO tickets(code,order_id,event_id,seat_no) VALUES($1,$2,$3,$4)', [newTicketCode(), o.id, o.event_id, seatNos[i] ?? null], c);
      await exec("UPDATE orders SET status='PAID', provider_txn=$1, updated_at=$2 WHERE id=$3", [txn || null, ts, o.id], c);
    } else if (providerStatus === 'FAILED' || providerStatus === 'EXPIRED') {
      if (o.status !== 'PENDING') return o;
      await exec('UPDATE tribunes SET stock=stock+$1 WHERE id=$2', [o.qty, o.tribune_id], c);
      await exec('DELETE FROM seats WHERE order_id=$1', [o.id], c);
      await exec('UPDATE orders SET status=$1, updated_at=$2 WHERE id=$3', [providerStatus === 'FAILED' ? 'FAILED' : 'EXPIRED', ts, o.id], c);
    }
    return getOrder(ref, c);
  });
}

// Libère les commandes non réglées : délai MANUEL_MS pour les paiements manuels, ttlMs pour les paiements en ligne.
async function expirePending(ttlMs) {
  const t = now();
  const old = await all(`SELECT ref FROM orders WHERE status='PENDING' AND (
      (provider_status='MANUEL' AND created_at<$1) OR (COALESCE(provider_status,'')<>'MANUEL' AND created_at<$2))`, [t - MANUEL_MS, t - ttlMs]);
  for (const r of old) await settle(r.ref, 'EXPIRED');
  return old.length;
}

// Commandes en paiement manuel en attente de vérification par un administrateur.
const commandesManuelles = () => all(`SELECT o.ref,o.qty,o.total,o.operator,o.phone,o.created_at,e.titre,t.nom tribune
    FROM orders o JOIN events e ON e.id=o.event_id JOIN tribunes t ON t.id=o.tribune_id
    WHERE o.status='PENDING' AND o.provider_status='MANUEL' ORDER BY o.created_at`);

async function ticketsOf(orderId) {
  const ks = await all(`SELECT k.code,k.seat_no,t.par_rangee FROM tickets k
    JOIN orders o ON o.id=k.order_id JOIN tribunes t ON t.id=o.tribune_id WHERE k.order_id=$1 ORDER BY k.seat_no NULLS LAST, k.code`, [orderId]);
  const used = new Map((await all('SELECT code,at FROM ctl_entrees WHERE code = ANY($1::text[])', [ks.map(k => k.code)])).map(r => [r.code, r.at]));
  return ks.map(k => { const at = used.get(k.code); return { code: k.code, status: at !== undefined ? 'USED' : 'VALID', used_at: at ?? null, siege: siegeDe(k.seat_no, k.par_rangee) }; });
}

const eventAndTribune = o => one('SELECT e.id event_id,e.titre,e.adv,e.date,e.lieu,e.heure_confirmee,t.nom tribune FROM events e, tribunes t WHERE e.id=$1 AND t.id=$2', [o.event_id, o.tribune_id]);

// Contrôle aux entrées : le billet est vérifié, puis l'entrée est inscrite dans ctl_entrees (clé primaire = code du billet).
// L'insertion avec ON CONFLICT est atomique : deux bornes ne peuvent jamais faire entrer deux fois le même billet.
async function validateTicket(code, eventId, consume = true, staff = null) {
  const t = await one(`SELECT k.code,k.event_id,k.seat_no,tr.par_rangee FROM tickets k
    JOIN orders o ON o.id=k.order_id JOIN tribunes tr ON tr.id=o.tribune_id WHERE k.code=$1`, [code]);
  const siege = t ? siegeDe(t.seat_no, t.par_rangee) : null;
  const log = (result, extra) => scans.append({ at: now(), code, event: t ? t.event_id : null, result, mode: consume === false ? 'verif' : 'entree', staff: staff ? staff.id : null, poste: staff ? staff.nom : '', ...extra });
  if (!t) { await log('invalid'); return { result: 'invalid', siege }; }
  if (eventId && t.event_id !== eventId) { await log('wrong_event'); return { result: 'wrong_event', siege }; }
  const used = await entrees.get(code);
  if (used) { await log('already_used', { premiere_entree: used.at }); return { result: 'already_used', usedAt: used.at, siege }; }
  if (!consume) { await log('valid'); return { result: 'valid', consumed: false, siege }; }
  const r = await entrees.putIfAbsent(code, { event: t.event_id, at: now(), staff: staff ? staff.id : null, poste: staff ? staff.nom : '' });
  if (!r.created) { await log('already_used', { premiere_entree: r.doc.at }); return { result: 'already_used', usedAt: r.doc.at, siege }; }
  await log('valid');
  return { result: 'valid', consumed: true, siege };
}

async function createEvent({ type, sport = '', titre, adv, date, lieu, grad, tribunes = [], heureConfirmee = true }) {
  return tx(async c => {
    const id = (await one('INSERT INTO events(type,titre,adv,date,lieu,grad,heure_confirmee,sport) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
      [type, titre, adv || '', date, lieu, grad || '', heureConfirmee ? 1 : 0, sport], c)).id;
    for (const t of tribunes) {
      const rg = t.rangees || 0, pr = t.par_rangee || 0;
      await exec('INSERT INTO tribunes(event_id,nom,prix,stock,rangees,par_rangee) VALUES($1,$2,$3,$4,$5,$6)', [id, t.nom, t.prix, rg > 0 && pr > 0 ? rg * pr : t.stock, rg, pr], c);
    }
    return Number(id);
  });
}
const findEvent = (titre, date) => one('SELECT id FROM events WHERE titre=$1 AND date=$2', [titre, date]);
async function updateEvent(id, f) {
  const cols = { titre: 'titre', adv: 'adv', date: 'date', lieu: 'lieu', type: 'type', sport: 'sport', heureConfirmee: 'heure_confirmee' };
  const sets = [], vals = [];
  for (const [k, c] of Object.entries(cols)) if (f[k] !== undefined) { vals.push(k === 'heureConfirmee' ? (f[k] ? 1 : 0) : f[k]); sets.push(`${c}=$${vals.length}`); }
  if (!sets.length) throw new HttpError(400, 'Aucun champ à modifier.');
  vals.push(id);
  const r = await exec(`UPDATE events SET ${sets.join(',')} WHERE id=$${vals.length}`, vals);
  if (!r.rowCount) throw new HttpError(404, 'Événement introuvable.');
}
function addTribunes(eventId, tribunes) {
  return tx(async c => {
    if (!(await one('SELECT 1 FROM events WHERE id=$1', [eventId], c))) throw new HttpError(404, 'Événement introuvable.');
    for (const t of tribunes) {
      const rg = t.rangees || 0, pr = t.par_rangee || 0;
      await exec('INSERT INTO tribunes(event_id,nom,prix,stock,rangees,par_rangee) VALUES($1,$2,$3,$4,$5,$6)', [eventId, t.nom, t.prix, rg > 0 && pr > 0 ? rg * pr : t.stock, rg, pr], c);
    }
  });
}
async function updateTribune(id, { prix, stock }) {
  const r = await exec('UPDATE tribunes SET prix=COALESCE($1,prix), stock=COALESCE($2,stock) WHERE id=$3', [prix ?? null, stock ?? null, id]);
  if (!r.rowCount) throw new HttpError(404, 'Tribune introuvable.');
}
const tribuneBrief = id => one('SELECT nom,prix,stock FROM tribunes WHERE id=$1', [id]);
const quoteRow = (tribuneId, eventId) => one('SELECT t.id tid,t.nom,t.prix,t.stock,e.id eid,e.titre,e.date FROM tribunes t JOIN events e ON e.id=t.event_id WHERE t.id=$1 AND e.id=$2', [tribuneId, eventId]);
const ping = () => one('SELECT 1 AS ok');
const pendingOperatorOrders = before => all("SELECT * FROM orders WHERE status='PENDING' AND operator IN ('orange','moov') AND created_at < $1", [before]);

const stats = () => all(`SELECT status, COUNT(*) commandes, COALESCE(SUM(qty),0) billets, COALESCE(SUM(total),0) montant FROM orders GROUP BY status`);

// ---- Récupération des billets par SMS (code à usage unique) ------------------
const OTP_TTL = 10 * 60000, OTP_MAX_ATTEMPTS = 5, SESSION_TTL = 24 * 3600000;
const hasOrders = async phone => !!(await one("SELECT 1 FROM orders WHERE phone=$1 AND status IN ('PAID','PENDING','REFUND_DUE') LIMIT 1", [phone]));
async function createOtp(phone) {
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  // Un nouveau code ne remet PAS les essais à zéro tant que le précédent est valide : sinon on obtiendrait 5 essais par code demandé.
  await exec(`INSERT INTO otp(phone,code_hash,expires_at,attempts) VALUES($1,$2,$3,0) ON CONFLICT(phone) DO UPDATE SET
      code_hash=EXCLUDED.code_hash, expires_at=EXCLUDED.expires_at,
      attempts=CASE WHEN otp.expires_at > $4 THEN otp.attempts ELSE 0 END`,
    [phone, sha(phone + ':' + code), now() + OTP_TTL, now()]);
  return code;
}
function verifyOtp(phone, code) {
  return tx(async c => {
    const r = await one('SELECT * FROM otp WHERE phone=$1 FOR UPDATE', [phone], c);
    if (!r || Number(r.expires_at) < now() || r.attempts >= OTP_MAX_ATTEMPTS) { if (r) await exec('DELETE FROM otp WHERE phone=$1', [phone], c); return null; }
    const a = Buffer.from(sha(phone + ':' + String(code))), b = Buffer.from(r.code_hash);
    if (!(a.length === b.length && crypto.timingSafeEqual(a, b))) { await exec('UPDATE otp SET attempts=attempts+1 WHERE phone=$1', [phone], c); return null; }
    await exec('DELETE FROM otp WHERE phone=$1', [phone], c);
    const session = crypto.randomBytes(32).toString('hex');
    await exec('INSERT INTO sessions(token_hash,phone,expires_at) VALUES($1,$2,$3)', [sha(session), phone, now() + SESSION_TTL], c);
    return { session, expiresAt: now() + SESSION_TTL };
  });
}
async function sessionPhone(token) {
  if (typeof token !== 'string' || token.length < 32) return null;
  const r = await one('SELECT phone,expires_at FROM sessions WHERE token_hash=$1', [sha(token)]);
  return r && r.expires_at > now() ? r.phone : null;
}
const ordersByPhone = phone => all("SELECT * FROM orders WHERE phone=$1 AND status<>'FAILED' ORDER BY created_at DESC LIMIT 50", [phone]);
async function purgeExpired() {
  await exec('DELETE FROM otp WHERE expires_at<$1', [now()]);
  await exec('DELETE FROM sessions WHERE expires_at<$1', [now()]);
}
async function addSupport(phone, message) {
  await exec('INSERT INTO support(phone,message,created_at) VALUES($1,$2,$3)', [phone, message, now()]);
}

// ---- Espace administrateur -------------------------------------------------
async function adminEvents() {
  const evs = await all('SELECT * FROM events ORDER BY date DESC');
  const trs = await all(`SELECT t.id,t.event_id,t.nom,t.prix,t.stock,
    COALESCE((SELECT SUM(o.qty) FROM orders o WHERE o.tribune_id=t.id AND o.status='PAID'),0) vendus,
    COALESCE((SELECT SUM(o.total) FROM orders o WHERE o.tribune_id=t.id AND o.status='PAID'),0) recette,
    COALESCE((SELECT SUM(o.qty) FROM orders o WHERE o.tribune_id=t.id AND o.status='PENDING'),0) en_attente
    FROM tribunes t ORDER BY t.prix`);
  const used = {};
  for (const r of await all('SELECT event, COUNT(*) n FROM ctl_entrees GROUP BY event')) used[r.event] = r.n;
  return evs.map(e => {
    const tribunes = trs.filter(t => t.event_id === e.id);
    return { ...e, tribunes, vendus: tribunes.reduce((a, t) => a + t.vendus, 0), recette: tribunes.reduce((a, t) => a + t.recette, 0), entres: used[e.id] || 0 };
  });
}
const refundsDue = () => all(`SELECT o.ref,o.phone,o.operator,o.total,o.qty,o.provider_txn,o.updated_at,e.titre FROM orders o JOIN events e ON e.id=o.event_id WHERE o.status='REFUND_DUE' ORDER BY o.updated_at`);
async function markRefunded(ref) {
  const r = await exec("UPDATE orders SET status='REFUNDED', updated_at=$1 WHERE ref=$2 AND status='REFUND_DUE'", [now(), ref]);
  if (!r.rowCount) throw new HttpError(404, 'Aucune commande à rembourser avec cette référence.');
}
const supportList = () => all('SELECT id,phone,message,created_at FROM support ORDER BY id DESC LIMIT 100');

// ---- Journal des actions d'administration (ajout seul : refusé par la base) -----
async function audit(actor, action, target, detail) {
  await exec('INSERT INTO admin_log(at,actor,action,target,detail) VALUES($1,$2,$3,$4,$5)', [now(), String(actor).slice(0, 40), String(action).slice(0, 40), String(target || '').slice(0, 60), String(detail || '').slice(0, 500)]);
}
const auditList = (limit = 300) => all('SELECT id,at,actor,action,target,detail FROM admin_log ORDER BY id DESC LIMIT $1', [limit]);

// ---- Personnel : comptes, rôles, clés hachées, révocation, journal des connexions ----
const keyHash = k => sha(SALT + ':' + String(k));
const staffLog = (staffId, nom, action, detail = '', ip = '', c = pool) => exec('INSERT INTO staff_log(at,staff_id,nom,action,detail,ip) VALUES($1,$2,$3,$4,$5,$6)',
  [now(), staffId || null, String(nom || '').slice(0, 60), action, String(detail).slice(0, 300), String(ip).slice(0, 45)], c);
/** Compte actif correspondant à la clé présentée (ou null). */
async function staffByKey(key) {
  if (!key || typeof key !== 'string') return null;
  key = key.trim();                      // espaces ou retour à la ligne ajoutés par un copier-coller
  if (!key || key.length > 200) return null;
  return (await one('SELECT id,nom,role,poste FROM staff WHERE key_hash=$1 AND actif=1', [keyHash(key)])) || null;
}
const staffCount = async () => (await one('SELECT COUNT(*) c FROM staff WHERE actif=1')).c;
/** Aligne les comptes « env » sur ADMIN_KEY / CONTROL_KEY (syntaxe : « clé » ou « Nom=clé », séparées par des virgules). */
async function syncStaffFromEnv(adminEnv, controlEnv) {
  const parse = (v, role, dflt) => String(v || '').split(',').map(x => x.trim()).filter(Boolean).map((x, i, a) => {
    const eq = x.indexOf('='); return eq > 0 ? { nom: x.slice(0, eq).trim().slice(0, 60), key: x.slice(eq + 1).trim(), role } : { nom: a.length > 1 ? `${dflt} ${i + 1}` : dflt, key: x, role };
  });
  const want = [...parse(adminEnv, 'admin', 'Administration'), ...parse(controlEnv, 'control', 'Contrôle')];
  await tx(async c => {
    const keep = [];
    for (const w of want) {
      const h = keyHash(w.key), r = await one('SELECT id,actif,nom,role FROM staff WHERE key_hash=$1', [h], c);
      if (!r) {
        const id = (await one("INSERT INTO staff(nom,role,poste,key_hash,source,actif,cree_le) VALUES($1,$2,'',$3,'env',1,$4) RETURNING id", [w.nom, w.role, h, now()], c)).id;
        await staffLog(id, w.nom, 'compte.cree', 'clé fournie au démarrage', '', c); keep.push(id);
      } else {
        keep.push(r.id);
        if (!r.actif || r.nom !== w.nom || r.role !== w.role) {
          await exec("UPDATE staff SET actif=1, revoque_le=NULL, nom=$1, role=$2, source='env' WHERE id=$3", [w.nom, w.role, r.id], c);
          await staffLog(r.id, w.nom, 'compte.maj', 'aligné sur le démarrage', '', c);
        }
      }
    }
    for (const r of await all("SELECT id,nom FROM staff WHERE source='env' AND actif=1", [], c)) {
      if (!keep.includes(r.id)) { await exec('UPDATE staff SET actif=0, revoque_le=$1 WHERE id=$2', [now(), r.id], c); await staffLog(r.id, r.nom, 'compte.revoque', 'clé retirée de la configuration', '', c); }
    }
  });
}
async function staffLogin(staff, ip) {
  await exec('UPDATE staff SET derniere_connexion=$1, nb_connexions=nb_connexions+1 WHERE id=$2', [now(), staff.id]);
  await staffLog(staff.id, staff.nom, 'connexion', staff.role, ip);
}
const staffFailed = ip => staffLog(null, '', 'connexion.refusee', 'clé incorrecte', ip);
const listStaff = () => all('SELECT id,nom,role,poste,source,actif,cree_le,revoque_le,derniere_connexion,nb_connexions FROM staff ORDER BY actif DESC, role, id');
const staffLogList = (limit = 100) => all('SELECT id,at,staff_id,nom,action,detail,ip FROM staff_log ORDER BY id DESC LIMIT $1', [Math.min(Math.max(+limit || 100, 1), 500)]);
async function createStaff({ nom, role, poste = '', by = '' }) {
  const prefix = role === 'admin' ? 'MJS-ADM' : 'MJS-CTL', g = () => Array.from({ length: 5 }, () => ALPHA[crypto.randomInt(ALPHA.length)]).join('');
  const key = `${prefix}-${g()}-${g()}-${g()}-${g()}`;
  const id = (await one("INSERT INTO staff(nom,role,poste,key_hash,source,actif,cree_le) VALUES($1,$2,$3,$4,'admin',1,$5) RETURNING id", [nom, role, poste, keyHash(key), now()])).id;
  await staffLog(id, nom, 'compte.cree', `rôle ${role}${by ? ' · par ' + by : ''}`);
  return { id, key };      // la clé n'est montrée qu'à cet instant
}
async function revokeStaff(id, byStaffId) {
  await tx(async c => {
    const r = await one('SELECT id,nom,role,actif FROM staff WHERE id=$1 FOR UPDATE', [id], c);
    if (!r) throw new HttpError(404, 'Compte introuvable.');
    if (!r.actif) throw new HttpError(409, 'Ce compte est déjà révoqué.');
    if (r.id === byStaffId) throw new HttpError(409, 'Vous ne pouvez pas révoquer votre propre compte.');
    if (r.role === 'admin' && (await one("SELECT COUNT(*) c FROM staff WHERE role='admin' AND actif=1", [], c)).c <= 1) throw new HttpError(409, 'Il doit rester au moins un administrateur actif.');
    await exec('UPDATE staff SET actif=0, revoque_le=$1 WHERE id=$2', [now(), id], c);
    await staffLog(id, r.nom, 'compte.revoque', 'révoqué depuis l\'administration', '', c);
  });
}
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// ---- Inventaire des données (écran « Bases de données » de l'administration) ----
async function databases() {
  const inv = async (tables) => {
    const contenu = [];
    for (const t of tables) contenu.push({ nom: t, lignes: (await one(`SELECT COUNT(*) c FROM ${t}`)).c });
    let octets = 0;
    for (const t of tables) octets += Number((await one('SELECT COALESCE(pg_total_relation_size(to_regclass($1)),0) s', [t])).s);
    return { contenu, octets };
  };
  const dom = [
    { domaine: 'Utilisateurs', tables: ['orders', 'tickets', 'seats', 'otp', 'sessions', 'support'],
      pourquoi: "Argent, stock et billets : transactions ACID, verrous sur les places, contraintes d'unicité, jointures commande ↔ billets ↔ téléphone." },
    { domaine: 'Admin', tables: ['events', 'tribunes', 'admin_log'],
      pourquoi: 'Référentiel structuré (événement → tribunes → tarifs/stocks) avec intégrité référentielle ; journal des modifications refusé en modification par la base.' },
    { domaine: 'Journal d\'activité', tables: ['journal'],
      pourquoi: 'Très gros volume d\'événements jamais modifiés : écriture au fil de l\'eau, lecture des plus récents, refus de modification par la base.' },
    { domaine: 'Personnel', tables: ['staff', 'staff_log', 'staff_meta'],
      pourquoi: "Comptes, rôles et droits : unicité des clés (hachées), révocation traçable, journal des connexions refusé en modification." },
    { domaine: 'Contrôle', tables: ['ctl_entrees', 'ctl_scans'],
      pourquoi: "Une entrée par billet (clé primaire : un billet ne peut entrer qu'une fois), journal des passages refusé en modification." }
  ];
  const out = [];
  for (const d of dom) {
    const { contenu, octets } = await inv(d.tables);
    out.push({ domaine: d.domaine, type: 'Relationnelle', moteur: 'PostgreSQL', fichier: d.tables.join(', '), octets, contenu, pourquoi: d.pourquoi });
  }
  return out;
}

// ---- Contrôle aux entrées : entrées (clé primaire) et passages (journal) ------
const entrees = {
  async get(code) { const r = await one('SELECT event,at,staff,poste FROM ctl_entrees WHERE code=$1', [String(code)]); return r; },
  /** Écrit seulement si le billet n'a pas encore été utilisé. Atomique (clé primaire). */
  async putIfAbsent(code, doc) {
    const r = await exec('INSERT INTO ctl_entrees(code,event,at,staff,poste) VALUES($1,$2,$3,$4,$5) ON CONFLICT (code) DO NOTHING',
      [String(code), doc.event, doc.at, doc.staff, doc.poste || ''], pool);
    if (r.rowCount === 1) return { created: true, doc };
    return { created: false, doc: await this.get(code) };
  }
};
const scans = {
  async append(doc) { await exec('INSERT INTO ctl_scans(at,doc) VALUES($1,$2)', [doc.at, JSON.stringify(doc)]); }
};

// ---- Journal d'activité + synchronisation temps réel ------------------------------------------------
const bus = new EventEmitter(); bus.setMaxListeners(0);
async function logActivity({ actor = 'visiteur', role = 'public', action, target = '', detail = '', session = '', device = '' }) {
  const row = { at: now(), actor: String(actor).slice(0, 40), role: String(role).slice(0, 12), action: String(action).slice(0, 40), target: String(target).slice(0, 80), detail: String(detail).slice(0, 500), session: String(session).slice(0, 24), device: String(device).slice(0, 10) };
  const id = (await one('INSERT INTO journal(at,actor,role,action,target,detail,session,device) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
    [row.at, row.actor, row.role, row.action, row.target, row.detail, row.session, row.device])).id;
  const full = { id, ...row };
  bus.emit('change', { scope: 'staff', type: 'activity', row: full });
  return full;
}
async function activityList({ limit = 200, role = '', q = '' } = {}) {
  const needle = String(q || '').toLowerCase().replace(/[\\%_]/g, '\\$&');
  return all(`SELECT id,at,actor,role,action,target,detail,session,device FROM journal
    WHERE ($1::text = '' OR role = $1) AND ($2::text = '' OR lower(action||' '||target||' '||detail||' '||actor) LIKE '%' || $2 || '%')
    ORDER BY id DESC LIMIT $3`, [String(role || ''), needle, Math.min(Math.max(+limit || 200, 1), 1000)]);
}
async function activityStats() {
  const since = now() - 24 * 3600000;
  const rows = await all(`SELECT role, COUNT(*) n, COUNT(DISTINCT NULLIF(session,'')) sessions FROM journal WHERE at > $1 GROUP BY role`, [since]);
  return rows.map(r => ({ role: r.role, n: r.n, sessions: r.sessions }));
}

// Signal de changement : `public` = les affiches/stocks ont changé (visiteurs) ; le personnel reçoit tout.
const emit = (what, pub) => { bus.emit('change', { scope: 'staff', type: 'sync', what }); if (pub) bus.emit('change', { scope: 'public', type: 'events' }); };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const now = () => Date.now();
const ALPHA_REF = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function rand(n) {
  const b = crypto.randomBytes(n); let s = '';
  for (let i = 0; i < n; i++) s += ALPHA_REF[b[i] % ALPHA_REF.length];
  return s;
}
const newRef = () => 'CMD-' + rand(8);
const newTicketCode = () => 'ML-' + rand(4) + '-' + rand(4) + '-' + rand(4);

// Enveloppes : chaque écriture métier prévient les écrans connectés et laisse une trace en base.
function around(name, fn) {
  const f = module.exports[name];
  module.exports[name] = async (...a) => {
    const r = await f(...a);
    try { await fn(r, a); } catch (e) { console.error('[sync]', e.message); }
    return r;
  };
}

module.exports = {
  pool, ready, close: () => pool.end(), HttpError, tx, MANUEL_MS, siegeDe,
  listEvents, createOrder, getOrder, getOrderByNotif, checkToken, setProviderInfo, touchOrder, setProviderStatus,
  settle, expirePending, ticketsOf, eventAndTribune, validateTicket, createEvent, findEvent, updateEvent, addTribunes, updateTribune,
  tribuneBrief, quoteRow, ping, pendingOperatorOrders, stats, now, hasOrders, createOtp, verifyOtp, sessionPhone, ordersByPhone, purgeExpired, addSupport,
  adminEvents, refundsDue, markRefunded, supportList, audit, auditList, commandesManuelles,
  bus, logActivity, activityList, activityStats, staffByKey, staffCount, syncStaffFromEnv, staffLogin, staffFailed, listStaff, staffLogList,
  createStaff, revokeStaff, databases, ctl: { entrees, scans }
};

// Enveloppes (écritures métier -> notifications temps réel + journal d'activité)
{ const f = module.exports.settle; module.exports.settle = async (ref, st, txn) => {
    const before = await getOrder(ref), r = await f(ref, st, txn);
    try { if (r && before && before.status !== r.status) { emit('orders', true); await logActivity({ actor: 'système', role: 'public', action: 'order.' + r.status.toLowerCase(), target: r.ref, detail: `${r.qty} billet(s) · ${r.total} FCFA · ${r.operator}` }); } }
    catch (e) { console.error('[sync]', e.message); }
    return r;
  }; }
around('createOrder', async (r, [x]) => { emit('orders', true); await logActivity({ actor: 'visiteur', role: 'public', action: 'order.create', target: r.order.ref, detail: `événement #${x.eventId} · tribune #${x.tribuneId} · ${x.qty} billet(s) · ${r.order.total} FCFA · ${x.operator} · +223 ${String(x.phone).slice(0, 2)}****${String(x.phone).slice(-2)}` }); });
around('expirePending', async n => { if (n) { emit('orders', true); await logActivity({ actor: 'système', role: 'public', action: 'order.expired', detail: n + ' commande(s) expirée(s), places remises en vente' }); } });
around('validateTicket', async (r, [code, ev, consume, staff]) => { emit('tickets'); await logActivity({ actor: staff ? staff.nom : 'contrôle', role: 'control', action: consume === false ? 'ticket.check' : 'ticket.scan', target: String(code).slice(0, 20), detail: (r && r.result) || '' }); });
around('createEvent', async () => emit('events', true));
around('updateEvent', async () => emit('events', true));
around('addTribunes', async () => emit('events', true));
around('updateTribune', async () => emit('events', true));
around('markRefunded', async () => emit('refunds'));
around('audit', async () => emit('audit'));
