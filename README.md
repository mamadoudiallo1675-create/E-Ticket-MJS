# E-Ticket – Ministère de la Jeunesse et des Sports du Mali

**Documentation complète : `DOCUMENTATION.md`.** Ce README est un résumé technique.

Serveur + site de billetterie. **Aucune dépendance npm** : Node.js ≥ 22.13 suffit (SQLite intégré).

## Mode actuel : paiement manuel

Le site propose Wave, Moov Money et Orange Money en **paiement manuel** : l'acheteur paie sur le numéro indiqué, puis envoie son message WhatsApp prérempli. L'administrateur confirme le paiement dans `/admin.html` (« Paiements manuels ») et émet les billets. Le paiement en ligne (opérateurs) est désactivé par défaut (`PAIEMENT_EN_LIGNE=1` pour le réactiver, non vérifié).

## Démarrer

```bash
node --disable-warning=ExperimentalWarning server.js    # ou : npm start
# puis ouvrir http://localhost:3000
npm test                                                # tests du projet (test.js)
node deploy/check-config.js                             # vérification de la configuration
```

## Architecture

| Fichier | Rôle |
|---|---|
| `server.js` | API HTTP, contrôle d'accès, garde-fous de production, fichiers statiques |
| `db.js` | Base SQLite (événements, tribunes, places, commandes, billets), règles métier |
| `providers/` | Paiement en ligne (désactivé par défaut) : Orange, Moov, CinetPay, simulation |
| `sms/index.js` | Envoi des SMS (code de récupération) |
| `public/index.html` | Site : affiches, réservation, choix des places, mes billets, support |
| `public/admin.html` | Espace administrateur : événements, tarifs, places, paiements manuels, remboursements, support |
| `public/controle.html` | Page de scan des billets pour les bornes d'entrée |
| `public/conditions.html`, `public/confidentialite.html` | Conditions générales de vente et politique de confidentialité (générées par `deploy/build-legal.py`) |
| `data/evenements.json` + `deploy/import-events.js` | Événements réels (sans tarifs tant que non communiqués) |
| `deploy/`, `Dockerfile`, `docker-compose.yml` | Déploiement (HTTPS automatique via Caddy), sauvegardes |

## Parcours d'achat (paiement manuel)

1. `POST /api/orders` : le serveur recalcule le prix, **réserve les places** et crée une commande `MANUEL`.
2. L'acheteur paie sur le numéro du moyen choisi, puis envoie le message WhatsApp prérempli.
3. L'administrateur constate le paiement et clique « Émettre les billets » (référence de transaction facultative).
4. Billets émis (code unique, QR, rangée et place). Sans confirmation dans le délai `MANUEL_DELAI_H` (24 h par défaut), les places sont libérées.

## Contrôle à l'entrée

```bash
curl -X POST https://votre-site/api/admin/validate -H "x-api-key: $CONTROL_KEY" \
     -H "Content-Type: application/json" -d '{"code":"ML-XXXX-XXXX-XXXX","eventId":1}'
# -> {"result":"valid" | "already_used" | "invalid" | "wrong_event", "siege": "..."}
```
Un billet ne peut être validé qu'une seule fois (opération atomique). La page de scan pour les bornes est fournie : `/controle.html` (caméra + saisie manuelle, clé `CONTROL_KEY`).

## Administration

- **Interface** : `/admin.html` (clé `ADMIN_KEY`) : publier un match, modifier date/lieu/horaire, prix et places, valider les paiements manuels, suivre ventes et recettes, remboursements, messages du support.
- API : `POST /api/admin/events` (en-tête `x-api-key`) : publier un match/événement avec ses tribunes.
- `POST /api/admin/commandes-manuelles/CMD-XXXXXXXX/valider` (ou `/refuser`) : émettre les billets d'une commande manuelle, ou la refuser.
- `GET /api/admin/stats` : commandes, billets et montants par statut.

**Déploiement, événements réels, bornes et SMS : voir `DEPLOY.md`.**

## Passage en production – ce qui reste à faire

1. **Adresse publique en HTTPS** (`BASE_URL`), `NODE_ENV=production`, `ADMIN_KEY` (24 caractères minimum), `CONTROL_KEY` (16 caractères minimum). Le serveur refuse de démarrer sinon.
2. **Numéros de réception** à confirmer par le ministère : `MANUEL_WAVE`, `MANUEL_MOOV`, `MANUEL_OM`, `MANUEL_WHATSAPP`.
3. **Sauvegarde** régulière de toutes les bases : `node deploy/backup.js` (voir BASES-DE-DONNEES.md).
4. **Rapprochement** quotidien des paiements reçus sur les numéros avec les commandes manuelles, et remboursement des commandes annulées ou `REFUND_DUE`.
5. **Textes juridiques** : complets, sans validation technique. Le ministère doit confirmer les engagements qu'ils contiennent (remboursement, délais, numéros).
6. Les billets sont liés au navigateur du client (jeton stocké localement). Pour retrouver ses billets sur un autre appareil, prévoir une récupération par SMS/OTP.
7. **Paiement en ligne** (optionnel, non vérifié) : sans compte marchand ni clé réels, il reste désactivé. Ne pas l'activer sans essai de bout en bout.

## Ajouts récents
- Paiement manuel par WhatsApp (Wave, Moov Money, Orange Money) et émission des billets par l'administrateur.
- Places sur le billet : rangée et place pour les tribunes à rangées (`rangees` × `par_rangee`).
- Pages légales complètes (`conditions.html`, `confidentialite.html`), sans passage à compléter.
- `deploy/check-config.js` : diagnostic de la configuration (OK / À FAIRE / NOTE).
- QR codes générés par le serveur lui-même (`public/vendor/qr.js`), sans service externe.
- Journal des actions d'administration, test de charge (`deploy/loadtest.js`), diagnostic des bornes (`/controle.html`).
- Limite par adresse IP : 100 commandes / 10 min (réseaux mobiles partagés), réglable par `RATE_ORDERS_PER_10MIN`.
- Menu, design et scripts communs : `public/css/site.css`, `public/js/common.js`.
