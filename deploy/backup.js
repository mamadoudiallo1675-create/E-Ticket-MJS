'use strict';
// Sauvegarde complète de la base PostgreSQL (toutes les tables : commandes, billets, personnel, contrôle, journaux).
//   node deploy/backup.js   ->  <BACKUP_DIR>/eticket-AAAAMMJJ-HHMM.dump  (format « custom » de pg_dump, restaurable avec pg_restore)
// Prérequis : DATABASE_URL, et l'outil pg_dump installé (paquet postgresql-client).
// BACKUP_KEEP : nombre de sauvegardes conservées (défaut 14). BACKUP_DIR : dossier (défaut ./backups).
// Restauration : pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" <fichier.dump>   (arrêter le site avant).
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

if (!process.env.DATABASE_URL) { console.error('DATABASE_URL manquant.'); process.exit(1); }
const dir = process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups');
fs.mkdirSync(dir, { recursive: true });
const d = new Date(), p = n => String(n).padStart(2, '0');
const stamp = `eticket-${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
const file = path.join(dir, stamp + '.dump');
const r = spawnSync('pg_dump', ['--format=custom', '--no-owner', '--file', file, process.env.DATABASE_URL], { encoding: 'utf8' });
if (r.error || r.status !== 0) { console.error('Sauvegarde échouée :', (r.error && r.error.message) || r.stderr); process.exit(1); }
try { fs.chmodSync(file, 0o600); } catch (_) {}
const keep = +process.env.BACKUP_KEEP || 14;
const dumps = fs.readdirSync(dir).filter(f => /^eticket-\d{8}-\d{4}\.dump$/.test(f)).sort();
for (const f of dumps.slice(0, Math.max(0, dumps.length - keep))) fs.rmSync(path.join(dir, f), { force: true });
console.log(`Sauvegarde : ${path.basename(file)} (${fs.statSync(file).size} octets) — ${Math.min(dumps.length, keep)} sauvegarde(s) conservée(s)`);
