# E-Ticket Mali — Documentation complète

Site de billetterie du **Ministère de la Jeunesse et des Sports du Mali** : consulter les affiches, réserver des places dans une tribune, payer par **Wave, Moov Money ou Orange Money** en envoyant le montant au numéro indiqué puis en confirmant sur WhatsApp, recevoir un billet QR (avec rangée et place), entrer au stade en le faisant scanner.

> Version de cette documentation : 22 novembre 2026. Le paiement en ligne est **retiré de l'offre** (code conservé, désactivé : voir §25). Les passages **« À fournir »** ne peuvent pas être réglés par le code : ils dépendent du ministère ou de tiers (opérateurs, hébergeur).

---

## 1. Vue d'ensemble

| Pour qui | Page | Ce qu'on y fait |
|---|---|---|
| Public | `/` (index.html) | Voir les affiches, réserver, payer manuellement, suivre sa commande, retrouver ses billets, support |
| Public | `/conditions.html`, `/confidentialite.html` | Conditions de vente et politique de confidentialité, complètes |
| Agents aux entrées | `/controle.html` | Scanner les QR des billets (caméra ou saisie), affiche la rangée et la place |
| Administration | `/admin.html` | Publier les événements, fixer prix et rangées, **valider les paiements manuels et émettre les billets**, remboursements, statistiques, support, journal |

Toutes les pages partagent **le même menu, le même design et les mêmes scripts** (voir §3).

**Technique en une phrase** : un serveur Node.js unique (sans dépendance npm, base SQLite intégrée) qui sert le site et l'API.

## 2. Démarrage rapide (local)

```bash
npm start            # http://localhost:3000   (Node.js ≥ 22.13)
npm test             # 24 tests automatiques de l'API et des règles métier
```
En local, aucune somme n'est débitée : les commandes sont enregistrées et vous validez les paiements vous-même dans l'administration. Des événements de démonstration peuvent être créés en local (jamais en production).

Clés de démonstration : définissez `ADMIN_KEY` et `CONTROL_KEY` avant `npm start` (ex. `ADMIN_KEY=demo-admin CONTROL_KEY=demo-borne npm start`) pour utiliser `/admin.html` et `/controle.html`.

## 3. Organisation des fichiers

```
eticket/
├─ server.js              API HTTP, webhooks, sécurité, fichiers statiques
├─ db.js                  Base SQLite + règles métier (réservation, paiement, billets, journal)
├─ providers/             Paiement en ligne (désactivé, §25) : cinetpay.js, orange.js, moov.js, mock.js, index.js
├─ sms/                   Envoi des SMS (code de récupération des billets)
├─ public/                Tout ce que le navigateur télécharge
│  ├─ index.html          Site public
│  ├─ admin.html          Administration
│  ├─ controle.html       Contrôle aux entrées
│  ├─ conditions.html     Conditions de vente  (générée par deploy/build-legal.py)
│  ├─ confidentialite.html
│  ├─ css/site.css        Design commun : couleurs, menu, boutons, cartes, formulaires
│  ├─ js/common.js        Menu de navigation commun, outils (esc, fmt, api, config)
│  ├─ js/cart.js          Panier → serveur (devis du montant, création de la commande)
│  ├─ js/cinetpay-checkout.js   Pop-up de paiement en ligne (désactivé, §25)
│  └─ vendor/qr.js        Générateur de QR code hébergé ici (aucun service externe)
├─ data/evenements.json   Événements réels (sans tarifs tant que non communiqués)
├─ deploy/                Outils d'exploitation (voir §10)
├─ docs/etat/             Page d'état du projet (fait / reste à faire) avec captures
├─ Dockerfile, docker-compose.yml, .env.example
├─ README.md, DEPLOY.md, DOCUMENTATION.md
└─ test.js                Tests automatiques
```

**Design et interactivité centralisés** : une page ne contient plus que son contenu propre. Pour changer les couleurs, modifier les variables en tête de `public/css/site.css`. Pour ajouter une page au menu, ajouter une ligne dans `PAGES` de `public/js/common.js` : le menu (avec bouton « Menu » sur mobile), le bandeau démo et le pied de page apparaissent partout.

## 4. Parcours d'achat (paiement manuel)

1. **Choix** : l'acheteur choisit un événement, une tribune, de 1 à 6 places, son moyen de paiement (Wave, Moov Money ou Orange Money) et son numéro de téléphone.
2. **Montant calculé par le serveur** : le navigateur n'envoie jamais de prix, seulement `{eventId, tribuneId, qty, operator, phone}`. `POST /api/cart/quote` renvoie le montant (XOF) et si la commande peut être réservée. Si le prix a changé entre-temps, l'achat est bloqué et l'acheteur est prévenu.
3. **Réservation** : `POST /api/orders` réserve les places (contrôle de stock atomique, aucune survente) pendant le **délai de paiement** : `MANUEL_DELAI_H` heures (24 par défaut). La page affiche la référence `CMD-…`, le **numéro à payer** selon le moyen choisi, le **montant exact** et un bouton WhatsApp prérempli.
4. **Paiement** : l'acheteur envoie le montant exact au numéro indiqué, depuis son compte Mobile Money ou Wave. Il envoie ensuite le message WhatsApp prérempli (référence incluse) au contact WhatsApp.
5. **Validation** : dans `/admin.html` → « Paiements manuels », l'administrateur constate le paiement reçu (téléphone, compte Wave/Mobile Money) puis clique **« Émettre les billets »**. La référence de transaction de l'opérateur est facultative mais recommandée. La commande passe à `PAID` et les billets sont émis immédiatement. Si le paiement n'a pas été reçu, « Refuser » annule la commande et libère les places.
6. **Billets** : l'acheteur voit ses billets (QR, rangée et place) sur la page de sa commande dès la validation. Ils restent accessibles depuis le navigateur utilisé et, si le SMS est activé, peuvent être retrouvés par code SMS sur un autre appareil.
7. **Expiration** : sans validation avant la fin du délai, la commande passe à `EXPIRED` et les places sont remises en vente automatiquement.
8. **Paiement reçu trop tard** : si le paiement arrive après l'expiration et que les places sont épuisées, la commande passe à `REFUND_DUE` ; l'administrateur rembourse sur le numéro payeur, puis marque la commande « remboursée » (`POST /api/admin/orders/{ref}/refunded`).

Statuts d'une commande : `PENDING` (en attente de validation), `PAID` (billets émis), `FAILED` (refusée), `EXPIRED` (délai dépassé), `REFUND_DUE` (à rembourser), `REFUNDED` (remboursée).

## 5. Paiement

### 5.1 Moyens de paiement manuels (en vigueur)

| Moyen | Numéro où l'acheteur envoie l'argent | Variable |
|---|---|---|
| Wave | 63473436 | `MANUEL_WAVE` |
| Moov Money | 63473436 | `MANUEL_MOOV` |
| Orange Money | 91765870 | `MANUEL_OM` |
| **Contact WhatsApp (tous les moyens)** | **91765870** | `MANUEL_WHATSAPP` |

- Les numéros sont lus dans la configuration et affichés automatiquement sur la page de réservation : ils ne sont écrits nulle part en dur dans les pages. Pour les changer, modifiez `.env` puis redémarrez le serveur.
- Le site ne demande jamais le code secret de l'acheteur et ne débite aucun compte.
- Vérifiez régulièrement les paiements reçus sur les comptes Wave, Mobile Money et Orange Money avec les commandes en attente de `/admin.html`.

### 5.2 Paiement en ligne : retiré

Les options de paiement en ligne (CinetPay, Orange Money direct, Moov Money direct) **ne sont plus proposées** et le serveur refuse les commandes en ligne (`Le paiement en ligne n'est pas disponible…`). Le code est conservé et réactivable : voir §25.

### 5.3 Mode démonstration

En local ou dans la version de présentation, les paiements sont simulés (aucun argent réel). Ce mode est refusé en production.

## 6. API

Public
| Route | Rôle |
|---|---|
| `GET /api/config` | Moyens de paiement manuels (numéros, contact WhatsApp), délai de paiement, mode démonstration |
| `GET /api/events` | Événements et tribunes (prix, places restantes, rangées) |
| `POST /api/cart/quote` | Devis du panier : montant calculé par le serveur |
| `POST /api/orders` | Réserve les places et crée la commande manuelle → `{ref, token, manuel:true, expiresAt, paiement}` |
| `GET /api/orders/{ref}?token=…` | Suivi d'une commande, billets (QR, rangée, place) |
| `POST /api/support` | Message au support |
| `POST /api/recover/request` / `verify` | Retrouver ses billets par SMS (code à 6 chiffres), si le SMS est activé |
| `GET /healthz` | État du serveur |

Administration (en-tête `x-api-key`)
| Route | Clé | Rôle |
|---|---|---|
| `GET /api/admin/commandes-manuelles` | `ADMIN_KEY` | Commandes en attente de validation |
| `POST /api/admin/commandes-manuelles/{ref}/valider` | `ADMIN_KEY` | Émet les billets (`{transaction}` facultatif) → `{status:"PAID", billets}` |
| `POST /api/admin/commandes-manuelles/{ref}/refuser` | `ADMIN_KEY` | Refuse la commande et libère les places |
| `POST /api/admin/validate` | `CONTROL_KEY` ou `ADMIN_KEY` | Contrôle à l'entrée : `valid` puis `already_used` ; `consume:false` = vérifier seulement |
| `GET/POST /api/admin/events…`, `/tribunes…` | `ADMIN_KEY` | Publier, modifier, fixer prix, rangées et places par rangée |
| `GET /api/admin/stats`, `/refunds`, `/support`, `/audit` | `ADMIN_KEY` | Statistiques, remboursements dus, messages, journal |
| `POST /api/admin/orders/{ref}/refunded` | `ADMIN_KEY` | Marquer un remboursement effectué |

## 7. Données (SQLite)
Tables principales : `events`, `tribunes` (prix, stock, `rangees` et `par_rangee` ; 0 = placement libre), `seats` (places numérotées par tribune, attribuées à une commande), `orders` (statut, montant, moyen de paiement, `provider_status = MANUEL` pour les commandes manuelles), `tickets` (code unique `ML-XXXX-XXXX-XXXX`, `seat_no`, utilisé le…), `otp` et `sessions` (récupération SMS), `support`, `admin_log` (journal inaltérable : modification et suppression interdites par la base).

Attribution des places : à la réservation, le serveur prend les places libres les plus basses de la tribune (rangée puis place), dans une transaction exclusive ; les billets reprennent ces numéros.

## 8. Sécurité

**Corrections de sécurité de cette version**
- Les fichiers de clés du personnel (`cles-acces.txt`, `cles-acces.json`) ne sont plus livrés dans l'archive : ils contenaient de vraies clés. `python3 live_server.py` en génère de nouvelles au premier lancement (ou `--nouvelles-cles`). Les clés diffusées dans les archives précédentes doivent être considérées comme compromises et remplacées.
- Les routes de paiement en ligne (webhooks, statut, page de simulation) répondent 404 tant que `PAIEMENT_EN_LIGNE` n'est pas à 1. Les fonctions Netlify de paiement font de même.
- Le démarrage est refusé si les clés de développement sont utilisées sur une adresse non locale, même sans `NODE_ENV=production`.
- Le jeton de commande est envoyé dans l'en-tête `x-order-token` par l'interface. Le proxy Caddy masque le paramètre `token` dans ses journaux d'accès.
- Les pages d'administration et de contrôle ne sont jamais mises en cache ; en-tête `Cross-Origin-Resource-Policy` ajouté.
- Un corps JSON qui n'est pas un objet, une adresse statique mal encodée et un message mal formé donnent une erreur 400 (plus d'erreur interne).
- Valeurs insérées dans le HTML échappées (formulaire de tribune côté administration, couleur d'affiche côté public).

**Audit de sécurité du 28 novembre 2026 (corrections)**
- **Limite par adresse contournable** (high) : derrière Caddy, la première valeur de `X-Forwarded-For` était prise, or elle vient du client. Démontré : 0 blocage sur 30 essais avec des adresses inventées. Désormais la dernière valeur (ajoutée par le proxy) est retenue : 30 blocages sur 30.
- **Journaux du proxy** (high) : Caddy journalisait les en-têtes `X-Api-Key` (clés du personnel) et `X-Order-Token`. Ils sont retirés des journaux, ainsi que `Authorization` et `Cookie`.
- **Image Docker** (high) : la commande `COPY data ./data` embarquait les bases et les journaux (données personnelles, clés hachées). Seul `data/evenements.json` est copié ; `.dockerignore` exclut bases et journaux.
- **Clés de développement joignables** (high) : hors production, le serveur écoutait sur toutes les interfaces. Il écoute désormais sur la boucle locale ; le démarrage est refusé si `HOST` désigne le réseau alors que les clés de développement sont utilisées.
- **Récupération par SMS** (medium) : demander un nouveau code remettait les 5 essais à zéro (25 tentatives par heure et par numéro). Les essais ne sont plus remis à zéro tant que le code précédent est valide.
- **Connexions temps réel** (medium) : une adresse ne peut plus ouvrir plus de 8 connexions simultanées (au lieu de pouvoir épuiser les 1000 places).
- **Connexions lentes** (low) : délais d'en-tête et de requête appliqués au moteur ; la présentation coupe les connexions muettes après 60 s.
- **Serveur de présentation (Python)** : fichiers de clés créés en lecture réservée au propriétaire (0600) ; politique de contenu sans script inline ; corps de requête limité à 1 Mo ; requêtes « chunked » refusées (411).

**Risques résiduels connus**
- La politique de contenu (CSP) autorise les styles inline (`style-src 'unsafe-inline'`) : des attributs `style=` sont utilisés dans l'interface. Les scripts, eux, ne sont plus autorisés en ligne. Retirer les styles inline est une tâche de refonte du front à planifier.
- Les clés du personnel sont conservées dans le navigateur (`sessionStorage`) pendant la session : une faille de script de la page les exposerait. Les scripts en ligne étant interdits et le rendu étant échappé, le risque est réduit mais non nul.
- Le paramètre `?token=` reste accepté par l'API pour compatibilité avec les tests et les anciens liens ; il pourra être supprimé.
- Le paiement en ligne n'a pas été vérifié et reste désactivé.
- Pas de test d'intrusion externe : un audit indépendant est recommandé avant l'ouverture au public.
- Clés `ADMIN_KEY` (≥ 24 car.) et `CONTROL_KEY` (≥ 16 car.) distinctes ; plusieurs clés de borne possibles.
- Prix et montants toujours calculés par le serveur ; le navigateur n'envoie jamais de prix.
- Réservation et stock atomiques (aucune survente) ; billet acceptable **une seule fois**, même scanné en parallèle.
- Codes d'accès aux commandes et codes SMS stockés hachés ; limites de tentatives ; mêmes réponses qu'un numéro ait ou non des commandes.
- En-têtes de sécurité (CSP : aucun script tiers hors du site, sauf si le paiement en ligne est activé), redirection vers le domaine officiel, HTTPS obligatoire en production.
- Journal des actions d'administration (validation, refus, émission, remboursement, contrôle).
- **En production, le serveur refuse de démarrer** si : l'adresse publique (`BASE_URL`) n'est pas en HTTPS ou est locale, une clé est trop faible ou par défaut, le mode démonstration est actif, ou une page légale est absente. Le message de démarrage liste précisément ce qui manque.

## 9. Configuration (`.env`, modèle : `.env.example`)
| Variable | Rôle | Obligatoire en production |
|---|---|---|
| `NODE_ENV=production` | Active les garde-fous | oui |
| `BASE_URL` | Adresse publique HTTPS (ex. `https://billets.exemple.ml`) | oui |
| `ADMIN_KEY` / `CONTROL_KEY` | Clés du personnel (≥ 24 et ≥ 16 caractères) | oui |
| `MANUEL_WAVE`, `MANUEL_MOOV`, `MANUEL_OM` | Numéros où les acheteurs envoient l'argent | défauts en place, à confirmer |
| `MANUEL_WHATSAPP` | Contact WhatsApp de confirmation | défaut 91765870 |
| `MANUEL_DELAI_H` | Délai avant libération des places (heures) | défaut 24 |
| `PAIEMENT_EN_LIGNE` | `1` pour réactiver le paiement en ligne (§25) | non (défaut : absent) |
| `SMS_PROVIDER` et `SMS_*` | Envoi des codes SMS de récupération | facultatif |
| `RATE_ORDERS_PER_10MIN` | Limite de commandes par 10 minutes | défaut 100 |
| `TRUST_PROXY` | `1` derrière un proxy HTTPS (Caddy, Netlify, Render) | oui si proxy |
| `DB_PATH`, `BACKUP_KEEP` | Emplacement de la base, nombre de sauvegardes conservées | défauts |

Vérification avant ouverture : `node deploy/check-config.js` (chaque ligne « À FAIRE » doit disparaître ; les « NOTE » sont informatives).

## 10. Outils d'exploitation (`deploy/`)
| Fichier | Usage |
|---|---|
| `check-config.js` | Contrôle de la configuration de production |
| `import-events.js` | Charge `data/evenements.json` (idempotent). Les événements sans tribune restent annoncés sans billetterie |
| `backup.js` | Sauvegarde cohérente de la base (`npm run backup`) |
| `loadtest.js` + `rapport-charge.txt` | Test de charge : aucune survente, un billet par place payée |
| `build-legal.py` | Génère `conditions.html` et `confidentialite.html` à partir de leurs textes |
| `doctor.js` | Diagnostic (`npm run doctor`) : Node, port, fichiers |
| `cinetpay-test.js`, `orange-sandbox-test.js`, `e2e-cinetpay.js` | Paiement en ligne : non utilisés tant qu'il est désactivé (§25) |
| `Caddyfile`, `eticket.service`, `Dockerfile`, `docker-compose.yml` | Déploiement HTTPS (voir `DEPLOY.md`) |

Déploiement détaillé : `DEPLOY.md`.

## 11. Tests réalisés
Commandes (serveur local lancé avec `npm start` pour les tests de pages) :
- `npm test` : **24 tests** de l'API et des règles métier : parcours manuel, validation et refus, émission sans référence, places et rangées, expiration, remboursement dû, anti-survente, récupération SMS, contrôle des billets, journal, **démarrage en production avec le paiement manuel seul**, pages légales complètes.
- `node tests/test-manuel-places.js "$(pwd)"` : **20 contrôles** du paiement manuel (serveur) : réservation, numéros de réception, validation, refus, expiration, rangées et places.
- `node tests/e2e-index.js` : **16 contrôles** du parcours public dans un navigateur.
- `node tests/e2e-admin.js` : **8 contrôles** de l'administration (Paiements manuels, émission des billets).
- `node tests/test-pages-interactives.js` : parcours complet des pages (menu, affiches, réservation, billets, support, administration, contrôle, pages légales).
- `node tests/test-connexion-reseau.js` (31 contrôles), `node tests/test-fichiers-ouverts-directement.js` (pages ouvertes depuis le disque), `node tests/test-publication.js` (30 contrôles de publication), `node tests/test-appareils-profils.js`, `node tests/test-images-carrousels.js`, `node tests/test-affiches-liens.js`.
- Les tests qui vérifient le paiement en ligne (`test-flux-orange-moov.js`, `test-bases-de-donnees.js`, `e2e-online.js`) demandent `PAIEMENT_EN_LIGNE=1` ; ils servent à vérifier le code conservé.
- **Test de production** : serveur lancé en `NODE_ENV=production` avec une configuration complète, commande manuelle, émission des billets, billet lu par l'acheteur, contrôle à l'entrée (valide puis « déjà utilisé »), moyens en ligne refusés.
- **Non testé** : envoi de vrais SMS, Docker/Caddy, la caméra sur un vrai téléphone dans le stade, et tout paiement réel (aucun paiement réel n'a été effectué).

## 12. Mise en ligne : ce qui reste à fournir
1. **Hébergeur et nom de domaine** en HTTPS (serveur Node ou conteneur Docker). Hébergement Netlify : le paiement manuel n'est pas encore disponible dans les fonctions Netlify.
2. **Numéros de réception** à confirmer : Wave et Moov 63473436, Orange Money 91765870 ; contact WhatsApp 91765870. Vérifier que ces comptes sont bien ceux du ministère.
3. **Événements, tarifs, rangées et places officiels** : à saisir dans `/admin.html` (les événements du fichier `data/evenements.json` n'ont pas de tarif).
4. **Clés secrètes** `ADMIN_KEY` et `CONTROL_KEY` (définies dans `.env`, jamais partagées par messagerie).
5. **Relecture des textes légaux** par le ministère avant publication. Les textes sont complets et ne nécessitent pas de validation technique, mais un juriste peut les adapter.
6. **Engagements de remboursement** (annulation d'événement, paiement reçu trop tard) : les textes prévoient le remboursement sur le numéro payeur ; le ministère doit confirmer cette politique.
7. **SMS** (facultatif) : passerelle à configurer pour la récupération des billets sur un autre appareil.
8. **Essai dans le stade** (réseau mobile, caméra) avec la page « Tester ce poste ».
9. **Sauvegardes** : `npm run backup` planifié, copie hors serveur.

## 13. Dépannage
| Symptôme | Cause probable |
|---|---|
| Le serveur ne démarre pas en production | Lire le message : il liste précisément ce qui manque (HTTPS, clés, pages légales) |
| L'acheteur dit avoir payé, pas de billet | La commande est en attente : la valider dans « Paiements manuels » après vérification du compte |
| La commande a expiré alors que l'argent est parti | Vérifier si les places sont encore libres ; sinon rembourser (statut `REFUND_DUE`) |
| « Plus assez de places » | Stock de la tribune épuisé pendant la saisie |
| « Le paiement en ligne n'est pas disponible » | Comportement voulu : choisir Wave, Moov Money ou Orange Money |
| Caméra refusée à l'entrée | Utiliser HTTPS, autoriser la caméra, ou saisie manuelle du code |
| Billet « déjà utilisé » | Le billet a déjà été scanné : vérifier la rangée et la place affichées |

## 14. Copie fonctionnelle : ouvrir les pages directement
Les pages utilisent des liens **relatifs** (`css/site.css`, `js/common.js`, `vendor/qr.js`) : le design (fond, menu, boutons) s'applique que la page soit servie par le serveur ou ouverte par double-clic (`public/index.html`).
Ouvertes directement (adresse `file://`), les pages restent sur les fichiers pour naviguer et envoient leurs appels au serveur local (à lancer avec `npm start`) ; le serveur l'autorise uniquement en développement. **Limite** : le retour d'un paiement revient sur le site servi par le serveur (`http://localhost:3000`) ; pour acheter de bout en bout, utilisez cette adresse plutôt que le double-clic. En production, tout passe par le domaine officiel et rien de cela n'est actif. Test : `npm run test:fichiers`.

## 15. Connexion unique du personnel et clés par défaut
- **Menu → « Connexion personnel »** (sur toutes les pages) : une seule saisie de clé ouvre ensuite **Admin** et **Contrôle** sans nouvelle connexion, et la connexion est reprise dans les autres onglets du même navigateur pendant 8 h. « Déconnexion » dans le menu (ou « Quitter » dans l'administration) la supprime partout.
- La clé **administrateur** ouvre l'administration et le contrôle ; la clé **de contrôle** ouvre seulement le contrôle (l'administration reste protégée).
- **Clés par défaut (développement uniquement)**, utilisées si `ADMIN_KEY` / `CONTROL_KEY` ne sont pas définies : administrateur `admin-eticket-2026`, contrôle `controle-eticket-2026`.
- **Production** : ces clés par défaut ne s'appliquent jamais, et le serveur **refuse de démarrer** si elles sont utilisées. Définir des clés secrètes (`ADMIN_KEY` ≥ 24 caractères, `CONTROL_KEY` ≥ 16) dans `.env`.
- API : `POST /api/staff/login {key}` → `{role:"admin"|"control"}` ou 401 (limitée à 20 essais / 10 min).

## 16. Liaison avec le serveur : recherche, vérification, voyant
Chaque page affiche dans le menu un voyant : **● Serveur connecté (xx ms)**, **● Recherche du serveur…** ou **● Serveur introuvable**.
- **Chercher** : la page essaie, en parallèle, sa propre adresse (si servie par le serveur), la dernière adresse mémorisée, `http://localhost:3000`, `http://127.0.0.1:3000`, les ports 3001, 3002 et 8080.
- **Vérifier** : un serveur n'est accepté que s'il répond à `GET /healthz` avec `{"ok":true,"app":"E-Ticket Mali"}` (un autre programme sur le même port est refusé).
- **Établir** : l'adresse trouvée est mémorisée et utilisée pour tous les appels ; si le serveur n'était pas là au chargement, les affiches se chargent toutes seules dès qu'il apparaît.
- **Surveiller** : contrôle toutes les 15 s, au retour du réseau et après chaque échec ; un clic sur le voyant ouvre la fenêtre « Chercher et tester » (avec saisie d'une adresse).
- **Connexion personnel** : si aucun serveur n'est trouvé, le message l'explique (« Lancez-le avec npm start ») au lieu d'une erreur vague ; une mauvaise clé donne « Clé incorrecte ».
- Pages servies par un autre serveur local (ex. Live Server, port 5500) : l'API est trouvée ailleurs et le serveur l'autorise en développement (origines `localhost` / `127.0.0.1` uniquement).
- Lancement : `npm start`, ou double-clic sur `demarrer.bat` (Windows) / `demarrer.sh` (Mac, Linux) qui vérifient Node.js ≥ 22 et ouvrent le site. Test : `npm run test:reseau` (21 contrôles).

## 17. « Aucun serveur E-Ticket trouvé » : causes et solutions

**Cause** : la page est affichée, mais aucun serveur E-Ticket ne répond sur l'ordinateur (non lancé, Node.js absent ou trop ancien, port occupé, pare-feu).

Solutions, dans l'ordre :
1. `npm run doctor` : vérifie Node ≥ 22.13, node:sqlite, les fichiers, les ports 3000–3010, démarre un serveur d'essai et indique « OK » ou « À CORRIGER » avec le remède.
2. Installer/mettre à jour Node.js 22.13 ou plus récent (https://nodejs.org), puis relancer.
3. Lancer `npm start` ou double-cliquer `demarrer.bat` (Windows) / `demarrer.sh` (Mac/Linux) : ils exécutent le diagnostic avant le démarrage.
4. Si le port 3000 est occupé, le serveur prend automatiquement 3001 à 3010 ; les pages cherchent ces ports toutes seules. On peut aussi saisir l'adresse à la main dans la fenêtre « Connexion au serveur ».
5. Ouvrir directement http://localhost:3000 (et non le fichier) : seul ce mode permet le retour de paiement.
6. Dernier recours, **mode démonstration hors serveur** (bouton dans la fenêtre d'erreur) : l'API est simulée dans le navigateur (données locales, paiements simulés). Aucun vrai billet, aucun SMS, aucun vrai paiement ; sert uniquement à tester l'interface.

Clés par défaut en développement : administrateur `admin-eticket-2026`, contrôle `controle-eticket-2026` (refusées en production).
Tests : `npm run test:reseau` (31 contrôles, scénarios A à G).

## 18. Sports, version téléphone, journal des actions et synchronisation en temps réel

**Sports** (source : document « liste des sports au Mali », fichier `sports.js`) : football, basketball, athlétisme, arts martiaux, cyclisme, natation, courses de chevaux, lutte traditionnelle (Balla/Laamb), Sokone, jeux traditionnels, tir à l'arc, sports nautiques, culture & jeunesse. Chaque événement porte un champ `sport` (colonne `events.sport`, rempli automatiquement pour les événements existants). L'accueil propose un filtre par sport (avec le nombre d'affiches) ; l'administration choisit le sport à la publication et peut le modifier. `GET /api/sports` donne la liste ; un sport inconnu est refusé (400).

**Appareils et profils (§18 bis)** — règles d'affichage, détectées d'après le navigateur (`common.js`, `ET.platform`) :
- **Téléphones et tablettes Android / iOS (iPadOS compris)** : uniquement les options des utilisateurs (Accueil, Mes billets, Historique, Support, Conditions, Confidentialité). Aucune option « Admin » ni « Connexion personnel » ; la page admin affiche « Espace réservé aux ordinateurs ».
- **Ordinateurs Windows et Mac** : version ordinateur complète (options utilisateurs + Contrôle + Admin + « Connexion personnel »).
- **Autres appareils (Linux, ChromeOS, inconnu)** : options des utilisateurs seulement.
- **Agent de contrôle connecté (clé de contrôle)** : il ne voit QUE les options de contrôle (« Contrôle des billets » + « Déconnexion »), sur téléphone comme sur ordinateur. Toute autre page (accueil, admin…) le renvoie vers le contrôle. Il y arrive par le lien direct `…/controle.html` (qui reste utilisable sur téléphone) et saisit sa clé. La page admin n'est jamais accessible avec la clé de contrôle.
- **Administrateur** : uniquement sur ordinateur Windows/Mac ; la clé admin ouvre aussi le contrôle.
- Le paramètre `?personnel=1` a été supprimé. **Limite honnête** : ce filtrage est un confort d'affichage fondé sur le User-Agent (modifiable par un utilisateur averti) ; la vraie protection reste la clé vérifiée par le serveur à chaque requête. Test : `npm run test:appareils` (47 contrôles).

**Journal des actions (base de données)** : table `activity_log`, en lecture seule (déclencheurs SQL interdisant modification et suppression). Y sont enregistrées : pages et événements consultés, filtres, ouverture/annulation du paiement, consultation des billets, messages au support, récupération de billets, connexions du personnel (réussies ou refusées), création/paiement/échec/expiration des commandes, scans et vérifications de billets. Les numéros de téléphone sont masqués. Le journal des modifications de l'administration reste dans `admin_log`. Consultation : administration → « Activité en direct » (`GET /api/admin/activity`, clé administrateur).

**Synchronisation en temps réel** : une seule base sur le serveur ; chaque changement est poussé par flux SSE.
- `GET /api/stream` (public) : l'accueil se met à jour sans recharger quand l'administration change un événement, un prix ou un stock, ou quand des places sont vendues/remises en vente.
- `GET /api/admin/stream` (clé du personnel) : l'administration voit en direct les actions des visiteurs, les commandes, les statistiques, les remboursements, les messages du support ; l'écran de contrôle suit la liste des événements.
- Le voyant du menu indique « ⇄ temps réel » ; en cas de coupure, la reconnexion est automatique et l'écran se remet à jour.
- Mode démonstration hors serveur : les onglets du même navigateur se synchronisent entre eux (BroadcastChannel) ; il n'y a pas de synchronisation entre appareils sans serveur.
- Pour que les téléphones et les postes du personnel partagent les mêmes données, tous doivent utiliser le MÊME serveur (adresse du serveur sur le réseau, ex. http://192.168.x.x:3000 ou le domaine en production).

Tests : `npm run test:sports` (34 contrôles : sports, journal, flux temps réel, téléphone, synchronisation d'écrans, mode démo).

## 19. Version de présentation (live server Python, HTTPS, clés réelles)
`python live_server.py` démarre le moteur Node en interne (écoute locale 127.0.0.1:3100, paiement simulé, clés fortes), sert les fichiers du site, relaie l'API, le paiement simulé et le temps réel (SSE) et expose le tout en HTTPS sur `https://eticket-mjs.local:8443` (TLS 1.2/1.3, HSTS, CSP, redirection http→https sur 8080). Certificat signé par une autorité locale limitée au domaine (`certificats/`). Clés : `cles-acces.txt` (1 administration + 3 contrôle ; régénération : `--nouvelles-cles`). Guide : PRESENTATION.md ; test : `node tests/test-presentation-https.js` (25 contrôles).

## 20. Classement des bases de données par domaine
Voir **BASES-DE-DONNEES.md** : utilisateurs, admin et personnel en bases relationnelles (SQLite, une base chacune, transactions atomiques entre elles) ; contrôle (entrées validées + passages) et journal d'activité en bases non relationnelles (documents / clé-valeur, ajout seul). Comptes du personnel en base (clés hachées, révocation immédiate, noms de postes dans les journaux), écrans Administration → Personnel et Bases de données, sauvegarde unifiée (`deploy/backup.js`), migration automatique de l'ancienne base unique. Tests : `npm run test:bases` (41 contrôles).

## 21. Clés d'accès et mode de lancement
Ordre de priorité des clés (hors production) : variables d'environnement / `.env` → `cles-acces.json` (non livré : généré par `live_server.py`) (lu par `server.js`, donc par demarrer.bat, npm start et live_server.py ; `KEYS_FILE=none` pour l'ignorer) → clés de développement par défaut. Corrige le cas où les clés de `cles-acces.txt` étaient refusées lorsque le site était lancé par demarrer.bat.

## 22. Images des sports, carrousels et fond du site
- **Images locales** : `public/img/sports/<id>/1.svg 2.svg 3.svg` pour chacun des 13 sports du document « liste des sports au Mali » (illustrations originales aux couleurs du Mali : savane, fleuve Niger et mosquée de style soudanais, motifs bogolan). Ce sont des **illustrations, pas des photos**.
- **Photos réelles** : déposez simplement des fichiers `.jpg/.png/.webp/.svg` dans le dossier du sport (ex. `public/img/sports/football/`) — le serveur les liste (`/api/config` → `sports[].images`) et elles défilent sans toucher au code. Supprimez les `.svg` d'origine si vous ne voulez que vos photos. Prévoir les droits d'image.
- **Carrousels automatiques** (`ET.carousel` dans `public/js/common.js`) : changement toutes les 4 s, départs décalés, pause au survol / au focus / onglet masqué, points indicateurs, désactivé si l'utilisateur préfère « réduire les animations ». Présents dans **chaque affiche** (selon le sport de l'événement) et dans la section **« Autres affiches »** de l’accueil : uniquement les sports qui n’ont pas encore d’affiche à l’honneur, avec la mention « Bientôt » et un bouton « Bientôt disponible » (il devient une vraie affiche dès qu’un événement est publié pour ce sport).
- **Fond du site** : `public/img/fond-jeunesse.svg` (jeunes sportifs, mosquée, baobabs, soleil — très atténué sous un voile clair pour rester sobre) et `fond-hero.svg` (bandeau d'accueil). Appliqué aux pages publiques seulement (pas à admin/contrôle). Classe CSS `body.fond`.
- **Mode démo / fichier ouvert directement** : liste de secours `public/js/sport-images.js`.
- **Régénérer les illustrations** : `python3 outils/generer_images.py` (écrase les `1/2/3.svg` et `sport-images.js`).
- Test : `npm run test:images` (20 contrôles : images chargées, défilement, pause, clic filtre, fond, téléphone, démo, dépôt d'une photo).

**Lien « Autres affiches » ↔ « Affiches à l'honneur »** : une affiche est « à l'honneur » dès que sa billetterie est ouverte (au moins une tribune). Un événement annoncé sans tribune reste dans « Autres affiches » (avec son titre, sa date et le bouton grisé « Bientôt disponible ») ; quand l'administrateur ajoute une tribune (Admin → Événements → ajouter une tribune), l'affiche passe seule, en direct et sans recharger la page, dans « Affiches à l'honneur » avec son bouton « Réserver », et son sport reçoit sa puce de filtre. Test : `npm run test:affiches` (12 contrôles).

## 23. Préparation à la mise en ligne
Voir §12 ci-dessus et **PUBLICATION.md** (ce qui est prêt, checklist de déploiement). Ajouts déjà en place : contraste AA, lien d'évitement, libellés, SEO/partage, icône, manifest, robots.txt/sitemap.xml, page 404, en-têtes de sécurité, Dockerfile.

## 24. Accessibilité
Voir **ACCESSIBILITE.md** : résultats WebAbility/axe-core, limites, corrections (pause du défilement, images décoratives, cibles ≥ 24 px) et recommandations de test et d'audit (clavier, lecteurs d'écran, zoom, mobile, audit externe, déclaration d'accessibilité).

## 25. Annexe : paiement en ligne (désactivé, réactivable)
- Le paiement en ligne est **désactivé par défaut** (`PAIEMENT_EN_LIGNE` absent). Dans cet état, il n'est ni affiché, ni accepté, ni autorisé par la politique de sécurité.
- Le code des adaptateurs reste dans `providers/` (CinetPay, Orange Money direct, Moov Money direct, simulation). Il n'a **jamais été vérifié avec de vrais comptes marchands** : aucun identifiant n'a été fourni.
- Pour le réactiver, il faut : des comptes marchands ouverts auprès de l'opérateur, les identifiants renseignés dans `.env`, `PAIEMENT_EN_LIGNE=1`, puis les tests `npm run test:flux` et `deploy/check-config.js`. Les détails des API (CinetPay v1/v2, Orange webpayment, Moov SOAP) sont dans l'historique du projet.
- Netlify : les fonctions de paiement en ligne existent (`netlify/`), mais le paiement manuel n'y est pas encore implémenté.

