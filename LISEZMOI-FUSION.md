# E-Ticket MJS : version fusionnée (paiement manuel + places sur le billet)

Le manuel complet est dans `DOCUMENTATION.md`. Ce fichier résume les changements de cette version.

## Ce qui change
- **Paiement manuel par WhatsApp** (Wave, Moov Money, Orange Money) :
  - Wave : numéro qui reçoit l'argent 63473436
  - Moov Money : numéro qui reçoit l'argent 63473436
  - Orange Money : numéro qui reçoit l'argent 91765870
  - Contact WhatsApp pour tous les opérateurs : 91765870
  - Les places sont réservées ; l'acheteur paie au numéro indiqué puis envoie le message WhatsApp prérempli.
  - Délai de validation : `MANUEL_DELAI_H` (24 h par défaut), puis libération des places.
- **Places sur le billet** : rangée et place (tribunes à rangées : `rangees` × `par_rangee` ; 0 = placement libre). Affichées sur le billet et au contrôle d'accès.
- **Émission des billets** : dans l'espace admin (« Paiements manuels »), dès que le paiement est constaté, l'administrateur clique « Émettre les billets ». La référence de transaction est facultative. La commande passe à « payée » et les billets (avec rangée et place) sont émis immédiatement.
- **Paiements en ligne retirés de l'offre** : ils ne sont plus proposés et le serveur les refuse. Le code est conservé mais désactivé ; il ne revient que si `PAIEMENT_EN_LIGNE=1` est défini, avec des identifiants valides (non vérifiés à ce jour).
- **Pages légales complètes** : `public/conditions.html` (conditions générales de vente) et `public/confidentialite.html` (politique de confidentialité) sont générées par `deploy/build-legal.py`. Elles ne contiennent plus de passage à compléter ni de bandeau de projet, et ne bloquent plus le démarrage. Régénération : `python3 deploy/build-legal.py`.
- **Démarrage en production** : le serveur refuse de démarrer seulement si la configuration est dangereuse (adresse non HTTPS, clés trop courtes, pages manquantes, fournisseur simulé en production). Le mode manuel seul est accepté.

## Variables d'environnement
- `PAIEMENT_EN_LIGNE` : absent ou différent de `1` = paiement manuel seul (défaut).
- `MANUEL_WAVE`, `MANUEL_MOOV`, `MANUEL_OM` : numéros qui reçoivent l'argent.
- `MANUEL_WHATSAPP` : contact WhatsApp (91765870 par défaut).
- `MANUEL_DELAI_H` : délai avant libération des places (24 par défaut).
- `BASE_URL` (https en production), `ADMIN_KEY` (24 caractères minimum), `CONTROL_KEY` (16 caractères minimum) : à fournir pour la production.

Vérification de la configuration : `node deploy/check-config.js` (affiche OK, À FAIRE ou NOTE ; code de sortie 1 si une étape reste à faire).

## Fichiers modifiés
- `server.js`, `db.js` : places, paiement manuel, validation admin, garde-fous de production.
- `public/index.html`, `public/js/cart.js`, `public/js/offline-demo.js` : parcours d'achat, affichage du billet, moyens de paiement manuels.
- `public/admin.html` : page « Paiements manuels », rangées et places sur les tribunes.
- `public/controle.html` : rangée et place au scan.
- `public/conditions.html`, `public/confidentialite.html` : générées par `deploy/build-legal.py`.
- `deploy/build-legal.py`, `deploy/check-config.js` : réécrits.
- `.env.example`, `DOCUMENTATION.md`.
- `tests/` et `test.js` : mis à jour pour le nouveau comportement.

## Tests passés
- Projet (`node --test test.js`) : 24/24, avec `PAIEMENT_EN_LIGNE=1` pour couvrir le code en ligne. Inclut le démarrage en production avec configuration manuelle seule et le contrôle des pages légales.
- Paiement manuel (serveur, mode défaut) : 20/20.
- Parcours public (e2e-index, mode défaut) : 16/16.
- Admin (e2e-admin, mode défaut, émission sans référence) : 8/8.
- Pages et publication (test-publication) : 30/30.
- Connexion réseau (test-connexion-reseau) : 31/31.
- Parcours en ligne (e2e-online, avec `PAIEMENT_EN_LIGNE=1`) : 6/6.
- Pages interactives (test-pages-interactives, avec `PAIEMENT_EN_LIGNE=1`) : 55/55. Ce test couvre surtout le parcours en ligne ; en mode par défaut, il échoue sur ces étapes en ligne (attendu).
- Sécurité (test-securite, `npm run test:securite`) : 30/30.
- Présentation HTTPS (test-presentation-https) : 26/26, parcours de paiement manuel complet, avec nettoyage des clés générées.
- Préparation de démonstration (`npm run demo`) : vérifiée sur serveur local en paiement manuel.

## Sécurité (corrections de cette version)
- Clés du personnel retirées de l'archive (elles étaient réelles) : à régénérer avec `python3 live_server.py --nouvelles-cles`. Les clés des archives précédentes sont compromises.
- Routes de paiement en ligne (webhooks, statut, simulation) et fonctions Netlify de paiement : 404 tant que `PAIEMENT_EN_LIGNE` n'est pas à 1.
- Démarrage refusé si les clés de développement servent sur une adresse non locale, même hors production.
- Jeton de commande envoyé dans un en-tête (`x-order-token`) ; Caddy masque le paramètre `token` dans ses journaux.
- Pages d'administration et de contrôle non mises en cache ; `Cross-Origin-Resource-Policy` ajouté.
- Entrées malformées : 400 au lieu de 500 (corps JSON, adresse statique).
- Valeurs insérées dans le HTML échappées (formulaire de tribune, couleur d'affiche).
- Audit du 28 novembre : limite par adresse contournable (X-Forwarded-For), journaux du proxy contenant les clés, image Docker embarquant les bases, clés de développement joignables hors production, essais SMS remis à zéro, connexions temps réel non limitées par adresse : tous corrigés et couverts par `npm run test:securite` (30/30).
- Risques résiduels : styles inline (`style-src 'unsafe-inline'`) ; clés du personnel conservées dans sessionStorage pendant la session ; paramètre `?token=` gardé pour compatibilité ; pas de test d'intrusion externe. Détail dans DOCUMENTATION.md §8.

## Limites connues
- **Aucun paiement en ligne n'a été vérifié de bout en bout** : pas de compte marchand ni de clé réelle. Le paiement en ligne est retiré de l'offre.
- **Textes juridiques** : ils ne nécessitent pas de validation technique, mais le ministère doit confirmer les engagements qu'ils contiennent (remboursement sur le numéro du payeur en cas d'annulation, traitement des paiements reçus après expiration) et les numéros de paiement.
- **Netlify** : le mode Netlify n'a pas de point d'entrée pour les commandes manuelles.
- `controle.html` : la ligne rangée/place est ajoutée mais n'a pas encore été testée dans un navigateur.
- Le test des pages interactives n'a pas encore d'étape de paiement manuel : il couvre le parcours en ligne.
- La version Netlify contient encore le paiement CinetPay et n'a pas de point d'entrée pour les paiements manuels : ne pas la mettre en ligne pour la vente en l'état (voir `DEPLOY-NETLIFY.md`).
- Tous les documents du dépôt sont à jour, sauf l'état de `DOSSIER-PUBLICATION.md` §9 (calendrier des rencontres) qui est à re-vérifier auprès des sources officielles.
