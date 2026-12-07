# Audit de sécurité — version PostgreSQL (branche migration-postgres)

Périmètre : code réellement déployé sur Render (`server.js`, `db.js`, `providers/`, `sms/`, `public/js/*`, dépendances npm).
Le rapport `AUDIT-SECURITE.md` de l'archive décrit une autre architecture (Caddy, `live_server.py`, Netlify, Docker Compose) qui n'est pas déployée ; il n'a pas été appliqué ici.

## Corrigé
| Gravité | Problème | Correction |
|---|---|---|
| Élevée | `TRUST_PROXY` non défini sur Render : l'adresse vue était celle du proxy, donc toutes les limites anti-abus (commandes, SMS, connexion du personnel, débit) étaient partagées par tous les visiteurs. | `TRUST_PROXY=1` défini sur le service. Au démarrage, le serveur refuse désormais de tourner en production sans cette variable. |
| Moyenne | Dépendances inutiles (`mongodb`, `@netlify/database` en version `*`) embarquées dans l'image. | Retirées de `package.json` et du lockfile. |

## Vérifié, sans faille trouvée dans le code déployé
- Routes de simulation de paiement (`/sandbox/pay/…`) et webhooks : 404 tant que `PAIEMENT_EN_LIGNE` n'est pas à 1.
- Traversée de répertoire et octet nul : refusés (403 / 400).
- Corps de requête limité à 20 Ko ; JSON invalide refusé.
- Codes SMS : comparaison à temps constant, 5 essais par code, un nouveau code ne remet pas les essais à zéro.
- Clés du personnel et jetons de session : stockés sous forme d'empreinte salée (SHA-256), jamais en clair.
- Rôle « contrôle » sans accès à l'administration.
- Montants et stock calculés côté serveur, décrémentation atomique.
- Réponses API en `Cache-Control: no-store`.
- En-têtes : CSP sans script en ligne, HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- Front-end : toutes les valeurs insérées via `innerHTML` passent par `esc()`.

## Risques résiduels
1. `style-src 'unsafe-inline'` reste nécessaire (attributs `style=` dans l'interface).
2. `ADMIN_KEY` / `CONTROL_KEY` doivent être changées avant l'ouverture au public, si ce n'est pas déjà fait.
3. Aucun test d'intrusion externe n'a été réalisé. Un audit indépendant est recommandé avant l'ouverture au public.
4. Numéros de téléphone et commandes conservés sans durée de conservation automatique (à fixer avec le ministère).
