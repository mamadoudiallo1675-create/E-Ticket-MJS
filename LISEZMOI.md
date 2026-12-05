# E-Ticket Mali – point d'entrée

Site de billetterie du Ministère de la Jeunesse et des Sports du Mali : affiches des rencontres, choix de la tribune et de la place, réservation, paiement manuel (Wave, Moov Money, Orange Money) confirmé par l'administrateur, billet avec QR code, contrôle à l'entrée.

**Manuel complet : `DOCUMENTATION.md`.** Résumé des changements de cette version : `LISEZMOI-FUSION.md`.

## Démarrer en local

Prérequis : Node.js 22.13 ou plus. Aucune dépendance à installer.

```bash
npm start                      # http://localhost:3000
```
Windows : double-clic sur `demarrer.bat` ; Mac/Linux : `./demarrer.sh`.

Hors production, le serveur utilise des clés de développement. En production, il faut fournir ses propres clés dans `.env` (voir `.env.example`) ; le serveur refuse de démarrer sinon.

Le voyant « ● Serveur connecté » du menu indique que la page est liée au serveur.

## Tests

| Commande | Ce qu'elle vérifie |
|---|---|
| `npm test` | Serveur, API, paiement manuel, pages légales, démarrage en production (`test.js`) |
| `npm run test:reseau` | Liaison du site au serveur (31 contrôles) |
| `npm run test:publication` | Accessibilité, référencement, sécurité, pages (30 contrôles) |
| `npm run test:pages` | Pages dans un navigateur (Playwright requis) |
| `npm run test:fichiers` | Pages ouvertes directement, sans serveur |
| `npm run test:sports`, `test:images`, `test:appareils`, `test:affiches`, `test:bases` | Sports et temps réel, images, appareils, affiches, bases de données |
| `npm run test:flux` | Ancien flux Orange/Moov (paiement en ligne, désactivé par défaut) |
| `npm run test:securite` | Corrections de sécurité (30 contrôles) |
| `npm run test:netlify` | Déploiement Netlify simulé (voir `DEPLOY-NETLIFY.md`) |

Les scripts de parcours (`tests/e2e-index.js`, `tests/e2e-admin.js`) attendent un serveur lancé sur le port 3456 : `node tests/run-server.js "$(pwd)" 3456`, puis `node tests/e2e-index.js` ou `node tests/e2e-admin.js`.

## Où trouver quoi

| Je veux… | Fichier |
|---|---|
| Comprendre tout le fonctionnement (parcours, paiement manuel, API, sécurité) | `DOCUMENTATION.md` |
| Ce qui change dans cette version | `LISEZMOI-FUSION.md` |
| Mettre en ligne sur un serveur (Docker, HTTPS) | `DEPLOY.md` |
| Vérifier la configuration avant ouverture | `node deploy/check-config.js` |
| Savoir ce qui manque pour la publication officielle | `DOSSIER-PUBLICATION.md` |
| Checklist de publication | `PUBLICATION.md` |
| Présenter le site au ministère (démonstration locale HTTPS) | `PRESENTATION.md` |
| Mise en ligne sur Netlify (non recommandée pour la vente actuelle) | `DEPLOY-NETLIFY.md` |
| Bases de données, accessibilité | `BASES-DE-DONNEES.md`, `ACCESSIBILITE.md` |
| Toutes les variables de configuration | `.env.example` |

## Points d'attention
- **Paiement en ligne désactivé** (`PAIEMENT_EN_LIGNE` absent ou différent de `1`). Il n'a pas été vérifié de bout en bout : pas de compte marchand ni de clé réels.
- **Textes juridiques** (`public/conditions.html`, `public/confidentialite.html`) complets ; le ministère doit confirmer les engagements qu'ils contiennent.
- **Netlify** : la version Netlify contient encore le paiement CinetPay et n'a pas de point d'entrée pour les paiements manuels. Ne pas la mettre en ligne pour la vente en l'état.
- Les clés du personnel ne sont pas livrées dans l'archive. `python3 live_server.py` les génère au premier lancement (`cles-acces.txt`) : ne pas les diffuser. Les clés des archives précédentes sont compromises.
