# Audit de sécurité : E-Ticket MJS Mali (28 novembre 2026)

## Périmètre et méthode
- Code relu : `server.js`, `db.js`, `docstore.js`, `providers/*`, `sms/*`, `live_server.py`, `deploy/Caddyfile`, `Dockerfile`, `.dockerignore`, fonctions Netlify, rendu front-end (`public/js/*`, `public/*.html`).
- Vérification automatique : `npm test` (24/24), `npm run test:securite` (30/30), parcours Playwright (pages, présentation HTTPS, en ligne), publication, connexion réseau, Netlify.
- Preuve de faille : script `probe-xff` (limite par adresse), reproduit avant et après correction.
- Pas de test d'intrusion externe : cet audit est interne.

## Failles trouvées et corrigées
| Gravité | Faille | Correction | Contrôle |
|---|---|---|---|
| Élevée | Limite par adresse contournable : la première valeur de `X-Forwarded-For` (fournie par le client) était utilisée. 0 blocage sur 30 essais usurpés. | Dernière valeur (ajoutée par Caddy) retenue. 30 blocages sur 30. | test-securite, « limite par IP » |
| Élevée | Caddy journalisait `X-Api-Key` (clés du personnel) et `X-Order-Token`. | Suppression de ces en-têtes et de `Authorization` / `Cookie` dans les journaux. | test-securite, « Caddy » |
| Élevée | Image Docker : `COPY data ./data` embarquait bases et journaux (données personnelles, empreintes de clés). | Seul `data/evenements.json` est copié ; `.dockerignore` renforcé. | test-securite, « image Docker » |
| Élevée | Hors production, les clés de développement (publiées dans la documentation) étaient joignables sur toutes les interfaces. | Écoute locale par défaut ; démarrage refusé si `HOST` désigne le réseau avec des clés de développement. | test-securite, « HOST=0.0.0.0 » |
| Moyenne | Récupération SMS : une nouvelle demande remettait les 5 essais à zéro (25 essais par heure et par numéro). | Essais conservés tant que le code précédent est valide. | test-securite, « nouveau code » |
| Moyenne | Connexions temps réel illimitées par adresse (1000 au total). | 8 connexions simultanées par adresse. | test-securite, « temps réel » |
| Moyenne | Serveur de présentation : clés écrites en 0644 ; script inline autorisé ; corps de requête lu sans limite ; requêtes « chunked » acceptées. | Fichiers de clés en 0600 ; CSP sans script inline ; corps limité à 1 Mo ; « chunked » refusé (411) ; délai d'inactivité de 60 s. | test-securite, « 0600 », « CSP » |
| Basse | Connexions lentes (attaque « slowloris ») non coupées côté moteur. | Délais d'en-tête (15 s) et de requête (30 s). | revue du code |

## Vérifié et sans faille trouvée
- Montants : calculés par le serveur, jamais par le navigateur.
- Stock et places : décrémentation atomique dans une transaction ; pas de survente (test-manuel-places, e2e).
- Billets : codes aléatoires (~60 bits de hasard par code) ; usage unique (une seule entrée possible).
- Jetons de commande et de session : empreinte SHA-256, comparaison à temps constant.
- Clés du personnel : empreinte salée, révocation immédiate, rôle « contrôle » sans accès à l'administration.
- Injection SQL : requêtes paramétrées ; colonnes modifiables sur liste blanche.
- Rendu HTML : valeurs échappées (titres, lieux, messages, journal) ; aucun gestionnaire `onclick=` ; aucun script inline.
- Traversée de répertoire et octets nuls : refusés (400 / 403).
- En-têtes : CSP stricte pour les scripts, HSTS, `X-Frame-Options: DENY`, `frame-ancestors none`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, CORP.
- Webhooks : la notification n'est jamais crue ; le statut est revérifié auprès du fournisseur, montant compris.
- Netlify : fonctions de paiement en ligne coupées tant que `PAIEMENT_EN_LIGNE` n'est pas à 1 ; contrôle des billets protégé par clé.
- Dépendances : aucune dépendance npm ni pip (rien à mettre à jour).
- TLS : 1.2 minimum (serveur de présentation), 1.3 négocié.

## Risques résiduels (à connaître)
1. **Styles inline** : `style-src 'unsafe-inline'` reste nécessaire (attributs `style=` dans l'interface). Les scripts en ligne sont interdits. Retirer les styles inline est une refonte du front.
2. **Clés du personnel dans `sessionStorage`** pendant la session : une faille de script les exposerait. Risque réduit par la CSP et l'échappement, mais non nul.
3. **`?token=`** accepté par `/api/cinetpay/status` (nécessaire au paiement en ligne, désactivé par défaut).
4. **Pas de test d'intrusion externe**. Un audit indépendant reste recommandé avant l'ouverture au public.
5. **Clés à régénérer** : les clés diffusées dans les archives précédentes sont compromises (`python3 live_server.py --nouvelles-cles`).
6. **Données personnelles** : numéros de téléphone et commandes conservés sans durée de conservation automatique (à fixer avec le ministère).
