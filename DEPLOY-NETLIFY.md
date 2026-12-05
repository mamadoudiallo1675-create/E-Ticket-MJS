# Déploiement sur Netlify – E-Ticket Mali

> **Statut : non prêt pour la vente en l'état.** Pour la vente actuelle, déployer le serveur Node (`DEPLOY.md`). Deux points bloquent la version Netlify :
> 1. **Pas de paiement manuel** : la version Netlify n'a pas de point d'entrée pour les commandes Wave, Moov Money et Orange Money, ni pour leur confirmation par l'administrateur.
> 2. **Paiement en ligne toujours présent** : les fonctions `initier_paiement` et `webhook_cinetpay` créent des paiements CinetPay sans tenir compte de `PAIEMENT_EN_LIGNE`. Elles doivent être retirées ou désactivées avant toute mise en ligne.
>
> Le paiement en ligne n'a pas été vérifié de bout en bout (pas de compte CinetPay ni de clé réels). Les étapes ci-dessous ne servent que si ces deux points sont traités.

## 1. Architecture

| Élément | Rôle | Où |
|---|---|---|
| Pages du site (`public/`) | Affiches, réservation, billets | Netlify (statique) |
| `initier_paiement` | Vérifie le stock, réserve les places, crée la commande, ouvre le guichet CinetPay | `/api/cinetpay/initier` |
| `webhook_cinetpay` | Reçoit la notification CinetPay, revérifie le statut et le montant auprès de CinetPay, émet les billets, envoie le SMS | `/api/cinetpay/notification` |
| `billet` | Page du billet (QR) et page de retour de paiement | `/b/<code>`, `/commande/<réf>` |
| `valider_billet` | Contrôle à l'entrée, un billet n'est accepté qu'une fois (clé `CONTROL_KEY`) | `/api/cinetpay/valider` |
| `liberer_reservations` | Toutes les 10 minutes, libère les réservations jamais payées | tâche planifiée |
| Base SQL | Places (`tribunes`) et commandes, avec une contrainte qui interdit la survente | Netlify Database (PostgreSQL), migrations dans `netlify/database/migrations/` |
| MongoDB Atlas | Transactions, billets, liens courts, état des SMS | Atlas |

## 2. Limites à connaître
- **IP fixe** : les fonctions Netlify n'ont pas d'adresse sortante fixe. Atlas devrait donc accepter toutes les adresses (`0.0.0.0/0`) avec un mot de passe long et unique.
- **Deux bases de places** : le serveur Node (SQLite) et Netlify (PostgreSQL) comptent les places séparément. Ne vendre que sur un seul des deux, sinon le stock serait compté deux fois.
- L'écran de contrôle n'est pas encore relié à `/api/cinetpay/valider` : les billets Netlify ne peuvent pas être contrôlés à l'entrée avec `controle.html` en l'état.

## 3. Ce que le ministère ou un tiers doit fournir
1. **Compte CinetPay** : inscription et validation (pièces de l'entité) sur cinetpay.com. Récupérer la clé API et l'identifiant du site. Ne jamais partager la clé dans un message ou un fichier du dépôt.
2. **MongoDB Atlas** : cluster, utilisateur de base dédié, adresse `mongodb+srv://…`.
3. **Netlify** : site créé depuis le dépôt, variables du §4 (portée Functions).
4. **Nom de domaine** officiel, avec les enregistrements DNS demandés par Netlify (HTTPS automatique).
5. **Passerelle SMS** avec identifiants et expéditeur autorisé au Mali.
6. **Catalogue** : exporter les tribunes et les événements vers la base Netlify, à partir de l'administration (aucun prix n'est inventé).
7. **Notification CinetPay** : enregistrer `https://VOTRE-DOMAINE/api/cinetpay/notification` dans le back-office CinetPay.

## 4. Variables d'environnement (Netlify, portée Functions)
`CINETPAY_API_KEY`, `CINETPAY_SITE_ID`, `MONGODB_URI`, `MONGODB_DB`, `SITE_URL`, `CONTROL_KEY`, `RESERVATION_TTL_MIN` (facultatif), et les variables SMS (voir `.env.example`). Le total ne doit pas dépasser environ 4 Ko.

## 5. Vérifications
- `npm run test:netlify` : parcours avec bases et guichet simulés.
- `npm run verifier:netlify` (ou `verifier-netlify.bat` sous Windows) : teste la connexion réelle à Atlas et à Netlify Database, sans afficher de secret. À lancer avec vos variables.
- Non vérifié : appel réel à CinetPay, passerelle SMS, déploiement réel sur Netlify.
