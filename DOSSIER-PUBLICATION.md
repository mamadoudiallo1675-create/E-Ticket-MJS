# E-Ticket Mali – Dossier de publication officielle

Site de billetterie du **Ministère de la Jeunesse et des Sports du Mali**. Mise à jour : 22 novembre 2026.

**Statut : le site est prêt techniquement pour la vente en paiement manuel. Il n'est pas publié. Le paiement en ligne est désactivé et n'a pas été vérifié de bout en bout ; les numéros de réception, le domaine, la validation juridique et les données réelles restent à fournir (§4).**

---

## 1. Ce que le site fait aujourd'hui

| Fonction | État |
|---|---|
| Affiches, filtre par sport, images, carrousels | Fait |
| Choix de tribune et de place (rangée, place sur le billet), montant calculé par le serveur, réservation sans survente | Fait, testé |
| Paiement manuel : Wave, Moov Money, Orange Money, confirmation WhatsApp | Fait ; l'administrateur émet les billets après constat du paiement |
| Billet QR avec rangée et place | Fait |
| Contrôle aux entrées (valide, déjà utilisé) | Fait ; caméra non testée sur un vrai téléphone dans un stade |
| Administration (événements, prix, places, paiements manuels, remboursements, support, journal) | Fait |
| Pages légales (conditions de vente, confidentialité) | Complètes ; le ministère doit confirmer les engagements (§4) |
| Paiement en ligne (opérateurs, CinetPay) | **Désactivé** ; non vérifié (pas de compte marchand ni de clé) |
| Récupération des billets par SMS | Fait ; passerelle SMS réelle à fournir |
| Hébergement Netlify | **Non prêt** pour la vente actuelle (§2) |

## 2. Deux façons de publier

| | A. Serveur Node (recommandée) | B. Netlify |
|---|---|---|
| Principe | Un serveur (VPS ou ministère) avec Docker, SQLite, HTTPS automatique (Caddy) | Fonctions Netlify, PostgreSQL et MongoDB Atlas |
| Paiement manuel | Oui | **Non** : pas de point d'entrée pour les commandes manuelles |
| Paiement en ligne | Désactivé | **Toujours présent** : les fonctions CinetPay ne tiennent pas compte de `PAIEMENT_EN_LIGNE` |
| IP fixe | Oui | Non |
| Guide | `DEPLOY.md` | `DEPLOY-NETLIFY.md` |

**Recommandation : publier sur le serveur Node.** Ne pas déployer la version Netlify pour la vente tant que ces deux points ne sont pas corrigés.

## 3. Paiement

- **Paiement manuel (actif)** : l'acheteur réserve ses places, paie sur le numéro du moyen choisi (Wave, Moov Money ou Orange Money), puis envoie le message WhatsApp prérempli. L'administrateur constate le paiement dans l'espace « Paiements manuels » et clique « Émettre les billets ». Sans confirmation dans le délai (`MANUEL_DELAI_H`, 24 h par défaut), les places sont libérées.
- **Paiement en ligne (désactivé)** : le code des opérateurs et de CinetPay est conservé mais n'est proposé ni accepté que si `PAIEMENT_EN_LIGNE=1`. Il faudrait un compte marchand réel, des clés, et un essai de bout en bout avant toute réactivation.

Règles communes : le navigateur n'envoie jamais de prix ; le serveur recalcule le montant ; une commande ne donne des billets qu'une fois confirmée.

## 4. Ce qui manque pour la publication officielle

### 4.1 Bloquant (à fournir par le ministère ou un tiers)
| # | Élément | Qui | Détail |
|---|---|---|---|
| 1 | **Numéros de réception** | Ministère | Wave et Moov Money : 63473436 ; Orange Money : 91765870 ; contact WhatsApp : 91765870. À confirmer par le ministère |
| 2 | **Nom de domaine officiel** et hébergement | Ministère / DSI | Domaine (idéalement sous un domaine gouvernemental), ports 80/443 |
| 3 | **Validation juridique** des conditions de vente et de la confidentialité | Service juridique | Textes complets, mais à valider. Engagements à confirmer : remboursement sur le numéro du payeur en cas d'annulation, traitement des paiements reçus après expiration, durée de conservation des données. Formalités auprès de l'autorité malienne de protection des données à vérifier |
| 4 | **Données réelles** | Administration du site | Événements, lieux, horaires, tribunes, prix et places officiels, saisis dans `/admin.html`. Aucun prix officiel n'a été inventé ; les événements actuels sont des exemples |
| 5 | **Responsable et mentions** | Ministère | Responsable de la billetterie, contact support, adresse, mentions légales |
| 6 | **Essai sur place** | Ministère + équipe technique | Bornes de contrôle (réseau du stade, éclairage, lecteurs QR) avant le premier match |

### 4.2 Fortement recommandé
- **Remboursements** : le site les suit ; l'argent se rend par le moyen de paiement d'origine. Désigner la personne et la procédure.
- **Photos réelles** avec droits d'image (sinon, les illustrations actuelles).
- **Audit de sécurité indépendant** et **test d'accessibilité** avec lecteur d'écran (NVDA ou VoiceOver).
- **Supervision** : alerte si `/healthz` tombe ; sauvegarde automatique (`deploy/backup.js`) copiée hors serveur, **restauration testée**.
- **Plan de retour arrière** : garder la version précédente et la dernière sauvegarde.
- **Équipe d'astreinte** les jours de match : l'ouverture de la billetterie provoquera un pic de trafic et de confirmations manuelles.
- **Clés** : générer de nouvelles clés (`python3 live_server.py --nouvelles-cles`) avant la mise en service réelle. Les clés diffusées dans les archives précédentes sont à considérer comme compromises.

### 4.3 Non vérifié
- Aucun vrai service externe n'a été appelé : opérateurs, CinetPay, passerelle SMS, MongoDB Atlas, Netlify.
- Docker, Caddy et la caméra sur un vrai téléphone : non testés.
- La ligne rangée/place de `controle.html` : non testée dans un navigateur.

## 5. Procédure de mise en ligne (serveur Node)
1. Serveur Linux avec Docker ; domaine pointant dessus.
2. `cp .env.example .env`, puis renseigner : `BASE_URL=https://<domaine>`, `NODE_ENV=production`, `ADMIN_KEY` (≥ 24 caractères), `CONTROL_KEY` (≥ 16 caractères, différente), `MANUEL_WAVE`, `MANUEL_MOOV`, `MANUEL_OM`, `MANUEL_WHATSAPP`.
3. `node deploy/check-config.js` : chaque ligne « À FAIRE » doit disparaître. En production, le serveur refuse de démarrer si la configuration est dangereuse.
4. `docker compose up -d --build` ; `GET /healthz`.
5. Importer ou saisir les événements réels dans l'administration.
6. Commande de test complète : réservation, paiement sur un numéro, émission depuis l'administration, billet, contrôle à l'entrée, second passage refusé.
7. Planifier `deploy/backup.js`.

## 6. Checklist de décision (à cocher avant ouverture au public)
- [ ] Numéros de réception confirmés par le ministère
- [ ] Domaine officiel, HTTPS actif, `BASE_URL` correct
- [ ] Conditions de vente et confidentialité validées, engagements confirmés
- [ ] Événements, prix, places réels saisis et relus par le ministère
- [ ] Clés de production fortes et distinctes
- [ ] Toutes les suites de tests au vert, `check-config.js` sans « À FAIRE »
- [ ] Sauvegarde automatique et restauration testées
- [ ] Commande de test de bout en bout réalisée
- [ ] Essai des bornes de contrôle sur place
- [ ] Support et remboursements : responsable désigné
- [ ] Plan de retour arrière écrit ; supervision active

## 7. Qualité vérifiée
- `npm test` : 24/24, y compris le démarrage en production et les pages légales.
- Paiement manuel : 20/20 ; parcours public : 16/16 ; administration : 8/8.
- Publication (accessibilité, référencement, sécurité, pages) : 30/30 ; connexion réseau : 31/31.
- Parcours en ligne, avec paiement en ligne activé, en simulation : 6/6 ; pages interactives en ligne : 55/55.
- Sécurité : 30/30 (audit du 28 novembre 2026 : corrections et tests de régression). Présentation HTTPS avec paiement manuel complet : 26/26.
- Tout cela en local, sans vrais services.

## 8. Où trouver quoi
`DOCUMENTATION.md` (fonctionnement complet), `DEPLOY.md` (déploiement), `DEPLOY-NETLIFY.md` (non recommandé pour la vente actuelle), `PRESENTATION.md` (démonstration), `PUBLICATION.md` (checklist), `BASES-DE-DONNEES.md`, `ACCESSIBILITE.md`, `.env.example` (variables).

## 9. Calendrier des rencontres (à re-vérifier)
**Sources consultées le 10 novembre 2026** : calendrier de la FEMAFOOT (`femafoot.online/calendrier`, site qui se déclare officiel : à faire confirmer par la fédération) et fiche de la Fédération Malienne de Basketball (annuaire govserv.org).

| Rencontre | Date | Lieu | Heure | État au 22 novembre 2026 |
|---|---|---|---|---|
| Mali – Rwanda (CAN 2027, J3) | 13 nov. 2026 | Stade du 26 Mars | à confirmer | **Date passée** : à retirer de la billetterie ou à confirmer |
| Rwanda – Mali (J4) | 17 nov. 2026 | Kigali | à confirmer | **Date passée**, match à l'extérieur |
| Cap-Vert – Mali (J5) | 23 mars 2027 | Praia | à confirmer | À l'extérieur, non affiché |
| Mali – Libéria (CAN 2027, J6) | 27 mars 2027 | Stade du 26 Mars | à confirmer | À venir : affiche publiée, billetterie « bientôt ouverte » |
| Basketball | — | — | — | Aucune rencontre à venir publiée |

**Procédure à chaque nouvelle rencontre** : (1) relever date, heure et stade sur la source officielle ; (2) ajouter l'événement dans `data/evenements.json` ou dans l'administration ; (3) tant que l'heure n'est pas publiée, laisser `heureConfirmee=false` ; (4) ouvrir la billetterie seulement quand le ministère ou la fédération fournit prix et places par tribune ; (5) `node deploy/import-events.js`.

**À confirmer par le ministère** : qui vend les billets des rencontres de l'équipe nationale (ministère ou fédération) ?
