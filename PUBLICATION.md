# Mise en ligne d'E-Ticket – checklist de publication

**Statut : prêt techniquement pour la vente en paiement manuel, non publié.** Les points marqués 🔴 ne peuvent être réglés que par le ministère ou un tiers. Le détail est dans `DOSSIER-PUBLICATION.md`.

## 1. Déjà fait dans le code
- Accessibilité de base (WCAG 2.1 AA) : contraste, lien « Aller au contenu », libellés, annonces pour lecteurs d'écran, focus visible, un seul titre h1, langue `fr`. Détail : `ACCESSIBILITE.md`.
- Référencement et partage : description, Open Graph, icône, `robots.txt`, `sitemap.xml` (adresse = `BASE_URL`), pages d'administration et de contrôle en `noindex`.
- Sécurité : CSP stricte, `X-Frame-Options`, `nosniff`, `Permissions-Policy`, HSTS quand `BASE_URL` est en HTTPS. Le serveur refuse de démarrer en production avec une configuration dangereuse (clés de développement, adresse non HTTPS, fournisseur simulé, pages manquantes).
- Paiement manuel : réservation des places, confirmation par l'administrateur, billet avec rangée et place, contrôle à l'entrée à usage unique.
- Pages légales complètes : `conditions.html` et `confidentialite.html`, sans passage à compléter.
- Page 404 en français, `Dockerfile` et `.dockerignore`, sauvegardes (`deploy/backup.js`), test de charge (`deploy/loadtest.js`), diagnostic de configuration (`node deploy/check-config.js`).

## 2. Hébergement
Le site est un serveur Node avec des bases de fichiers : il lui faut une machine (VPS ou serveur du ministère) avec disque persistant. Un hébergement statique ou serverless seul ne suffit pas pour le paiement manuel, qui n'existe que sur le serveur Node.

1. Serveur Linux avec Docker, nom de domaine pointant dessus, ports 80 et 443 ouverts.
2. `cp .env.example .env`, puis renseigner `BASE_URL=https://<domaine>`, `NODE_ENV=production`, `ADMIN_KEY` (24 caractères minimum), `CONTROL_KEY` (16 caractères minimum, différente de `ADMIN_KEY`), et les numéros de réception `MANUEL_WAVE`, `MANUEL_MOOV`, `MANUEL_OM`, `MANUEL_WHATSAPP`.
3. `docker compose up -d --build` : Caddy obtient le certificat HTTPS automatiquement.
4. `node deploy/check-config.js` : chaque ligne « À FAIRE » doit disparaître. Puis `GET /healthz`.
5. Planifier `deploy/backup.js` chaque nuit et copier les sauvegardes hors du serveur.

## 3. À fournir par le ministère ou des tiers
- 🔴 **Numéros de réception** confirmés : Wave et Moov Money (63473436), Orange Money (91765870), contact WhatsApp (91765870). À confirmer par le ministère avant ouverture.
- 🔴 **Nom de domaine officiel** et hébergement choisi (DSI ou prestataire).
- 🔴 **Validation juridique** des conditions de vente et de la politique de confidentialité, et confirmation des engagements de remboursement (voir `DOSSIER-PUBLICATION.md`).
- 🔴 **Données réelles** : événements, lieux, horaires, tribunes, prix et places officiels, saisis dans `/admin.html`. Aucun prix officiel n'a été inventé.
- 🔴 **Essai sur place** des bornes de contrôle (réseau du stade, éclairage, lecteurs de QR) avant le premier match.
- 🔴 **Photos réelles** avec droits d'image, à déposer dans `public/img/sports/<sport>/`, si souhaité. Les images actuelles sont des illustrations.
- Passerelle SMS pour la récupération des billets (optionnelle, voir `DEPLOY.md` §5).
- Recommandé : audit de sécurité indépendant, test avec un lecteur d'écran (NVDA ou VoiceOver), supervision de `/healthz`.

## 4. Non vérifié
- Le paiement en ligne (opérateurs, CinetPay) est désactivé et n'a été testé qu'avec des simulations.
- La passerelle SMS n'a pas été testée avec un vrai fournisseur.
- Docker, Caddy et la caméra sur un vrai téléphone n'ont pas été testés.
- Le déploiement Netlify n'est pas prêt pour la vente en l'état (voir `DEPLOY-NETLIFY.md`).

## 5. Checklist avant ouverture
- [ ] `npm test` et les suites `npm run test:*` au vert
- [ ] `.env` de production rempli, `NODE_ENV=production`, clés fortes, aucune clé de développement
- [ ] `node deploy/check-config.js` sans « À FAIRE »
- [ ] HTTPS actif, `BASE_URL` correct, `sitemap.xml` à la bonne adresse
- [ ] Numéros de réception confirmés par le ministère
- [ ] Commande manuelle de test : réservation, paiement sur un numéro, émission depuis l'administration, billet affiché avec rangée et place
- [ ] Billet scanné à une borne, second passage refusé
- [ ] Sauvegarde automatique et restauration testées
- [ ] Conditions de vente et confidentialité publiées, engagements de remboursement confirmés
- [ ] Support et remboursements : responsable désigné
- [ ] Plan de retour arrière : version précédente et dernière sauvegarde conservées
