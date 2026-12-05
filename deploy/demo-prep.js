#!/usr/bin/env node
// Prépare une démonstration vivante sur un serveur DÉJÀ lancé en essai (jamais en production) :
//   node deploy/demo-prep.js [adresse]        (défaut : http://localhost:3000 ; HTTPS local : https://eticket-mjs.local:8443)
// Crée des commandes d'exemple en paiement manuel, les confirme comme le ferait l'administrateur (une refusée),
// valide un billet et laisse les autres PRÊTS À SCANNER. Les commandes sont fictives : aucun argent n'est encaissé.
const fs = require('fs'), path = require('path');
const base = (process.argv[2] || process.env.DEMO_URL || 'http://localhost:3000').replace(/\/$/, '');
if (/eticket-mjs\.local/.test(base) || process.env.CA_FILE) process.env.NODE_EXTRA_CA_CERTS = process.env.CA_FILE || path.join(__dirname, '..', 'certificats', 'ca-eticket-mjs.crt');
let adminKey = process.env.ADMIN_KEY || '', controlKey = process.env.CONTROL_KEY || '';
if (!adminKey) { try { const k = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'cles-acces.json'), 'utf8')); adminKey = [].concat(k.admin || [])[0] || ''; } catch (e) {} }
if (!adminKey) adminKey = 'admin-eticket-2026';                       // clé de développement (refusée hors local)
const J = { 'Content-Type': 'application/json' };
async function api(p, o = {}) { const r = await fetch(base + p, { ...o, redirect: 'manual' }); const t = await r.text(); let b = {}; try { b = JSON.parse(t); } catch (e) {} return { s: r.status, b, t }; }
(async () => {
  const cfg = (await api('/api/config')).b;
  if (cfg.environnement === 'production') { console.error('✖ Ce serveur est en PRODUCTION : la préparation de démonstration est refusée.'); process.exit(2); }
  if (!cfg.environnement) { console.error('✖ Serveur trop ancien pour cette préparation (mettez-le à jour).'); process.exit(2); }
  const op = (cfg.operators || []).find(o => o.mode === 'manuel');
  if (!op) { console.error('✖ Aucun moyen de paiement manuel configuré.'); process.exit(2); }
  const evs = (await api('/api/events')).b; const list = Array.isArray(evs) ? evs : evs.events || [];
  const cibles = list.filter(e => (e.tribunes || []).some(t => t.stock > 0)).slice(0, 4);
  if (!cibles.length) { console.error('✖ Aucun événement avec des places disponibles.'); process.exit(2); }
  const tel = i => '7' + String(1000000 + i * 1111).padStart(7, '0');
  const admin = { ...J, 'x-api-key': adminKey };
  const codes = []; let i = 0, refusee = false;
  for (const e of cibles) {
    const t = e.tribunes.find(x => x.stock > 0);
    for (const verdict of (i === 0 ? ['valider', 'valider', 'refuser'] : ['valider'])) {
      const c = await api('/api/orders', { method: 'POST', headers: J, body: JSON.stringify({ eventId: e.id, tribuneId: t.id, qty: 1 + (i % 2), operator: op.id, phone: tel(++i) }) });
      if (c.s !== 201) { console.error('✖ commande refusée', c.s, c.b.error || ''); continue; }
      const dec = await api(`/api/admin/commandes-manuelles/${c.b.ref}/${verdict}`, { method: 'POST', headers: admin });
      if (dec.s !== 200) { console.error('✖ décision refusée', dec.s, dec.b.error || ''); continue; }
      if (verdict === 'refuser') { refusee = true; continue; }
      const o = (await api('/api/orders/' + c.b.ref, { headers: { 'x-order-token': c.b.token } })).b;
      for (const tk of (o.tickets || [])) codes.push({ code: tk.code, event: e.id, titre: e.titre });
    }
  }
  if (!codes.length) { console.error('✖ Aucun billet émis.'); process.exit(1); }
  const used = await api('/api/admin/validate', { method: 'POST', headers: { ...J, 'x-api-key': controlKey || adminKey }, body: JSON.stringify({ code: codes[0].code, eventId: codes[0].event }) });
  console.log('✔ Démonstration préparée sur ' + base + (refusee ? ' (une commande refusée, pour montrer le cas)' : ''));
  console.log('  • 1 billet déjà utilisé (à rescanner pour montrer « DÉJÀ UTILISÉ ») : ' + codes[0].code + (used.b.result ? ' → ' + used.b.result : ''));
  console.log('  • Billets valides prêts à scanner :'); codes.slice(1, 6).forEach(c => console.log('      ' + c.code + '  – ' + c.titre));
  console.log('  Remise à zéro entre deux présentations : arrêter le serveur, supprimer le dossier donnees/ (ou data/), relancer.');
})().catch(e => { console.error('✖', e.message); process.exit(1); });
