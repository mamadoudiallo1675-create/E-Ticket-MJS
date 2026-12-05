# E-Ticket MJS – Guide de présentation

Ce dossier contient le site du Ministère de la Jeunesse et des Sports du Mali, à présenter à un agent du ministère sur un nom de domaine local sécurisé : **https://eticket-mjs.local:8443**.

## 1. Démarrage (ordinateur de présentation)
1. **Prérequis** : Python 3.8 ou plus, Node.js 22.13 ou plus. Aucune dépendance npm à installer.
2. **Nom de domaine** (une seule fois) : ouvrir un terminal en administrateur dans ce dossier et lancer `python3 live_server.py --installer-domaine`, ou ajouter à la main la ligne `127.0.0.1 eticket-mjs.local` au fichier hosts.
3. **Certificat HTTPS sans alerte** (une seule fois) : installer `certificats/ca-eticket-mjs.crt` comme autorité de confiance.
   - Windows : double-clic, « Installer le certificat », « Ordinateur local », puis « Autorités de certification racines de confiance ».
   - macOS : double-clic dans le Trousseau d'accès, puis « Se fier » et « Toujours approuver ».
   - Chrome ou Edge sous Linux : Paramètres, Confidentialité et sécurité, Gérer les certificats, Autorités, Importer. Firefox : Paramètres, Certificats, Autorités, Importer.
   Ce certificat ne couvre que `eticket-mjs.local`, `localhost` et `127.0.0.1`.
4. **Lancer** : `python3 live_server.py` (ou `npm run presentation`, ou double-clic sur `lancer_presentation.bat` / `./lancer_presentation.sh`), puis ouvrir **https://eticket-mjs.local:8443**.

## 2. Accès du personnel
Les clés d'accès sont générées au premier lancement de `live_server.py` dans `cles-acces.txt` (liste lisible) et `cles-acces.json`. Elles ne sont pas livrées dans l'archive : ne pas les diffuser ni les joindre à un message.
- Administration : « Connexion personnel » ou `/admin.html`, avec la clé administrateur.
- Contrôle aux entrées : « Connexion personnel » ou `/controle.html`, avec une clé de poste.
- Une connexion suffit pour tous les onglets. Une clé de contrôle ne donne pas accès à l'administration.
- Avant toute mise en service réelle : `python3 live_server.py --nouvelles-cles`.

## 3. Scénario de démonstration (environ 10 minutes)
1. **Visiteur** (téléphone ou ordinateur) : affiches, filtre par sport, choix d'une tribune et d'une place, montant calculé par le serveur.
2. **Réservation et paiement manuel** : le visiteur choisit Wave, Moov Money ou Orange Money. Le site affiche le numéro à utiliser et le message WhatsApp à envoyer. Aucune transaction n'est effectuée par le site.
3. **Administration** (ordinateur) : « Connexion personnel » avec la clé administrateur, puis « Paiements manuels » : l'administrateur constate le paiement et clique « Émettre les billets ». Le billet apparaît chez le visiteur avec sa rangée et sa place.
4. **Contrôle aux entrées** : clé de poste, choisir l'événement, scanner le QR (caméra) ou saisir le code. Premier passage : « VALIDE ». Second passage : « DÉJÀ UTILISÉ ».
5. **Temps réel** : modifier un stock ou un prix dans l'administration ; l'accueil du visiteur se met à jour sans rechargement.
6. **Téléphone ou tablette** : seules les options utilisateurs apparaissent. L'administration et la connexion personnel sont réservées aux ordinateurs Windows et Mac.

## 4. Présenter depuis des téléphones du même réseau
`python3 live_server.py --lan`, puis sur chaque téléphone : faire résoudre `eticket-mjs.local` vers l'IP de l'ordinateur (fichier hosts ou DNS du routeur) et installer `ca-eticket-mjs.crt`. Un accès par adresse IP seule déclenche une alerte de certificat (normal). Pare-feu : autoriser les ports 8443 et 8080.

## 5. Ce qui est réel et ce qui est simulé (à dire clairement au ministère)
- **Réel** : le site, la base de données, les clés d'accès, le HTTPS, les billets QR à usage unique, le contrôle anti-double passage, le journal d'activité, le temps réel, le calcul des montants côté serveur.
- **Non réel** : aucun argent ne circule. Le paiement Mobile Money est manuel : l'administrateur confirme ce qu'il a reçu. L'envoi de SMS est affiché dans la console. Les événements de démonstration, leurs prix et leurs lieux sont fictifs ; les vrais tarifs et horaires viennent du ministère.
- **Hors de ce dossier** : compte marchand Orange Money, Moov Money et Wave (le paiement en ligne est désactivé), passerelle SMS, hébergement, vrai nom de domaine, validation juridique des conditions de vente, essai au stade.

## 6. Passer à un vrai nom de domaine
`eticket-mjs.local` est un nom local : aucun certificat public ne peut lui être délivré. Pour un domaine réel : obtenir le domaine auprès de l'autorité compétente, le faire pointer vers le serveur, renseigner `.env` (voir `.env.example` et `DEPLOY.md`), puis utiliser `deploy/Caddyfile` (HTTPS automatique). Le serveur refuse de démarrer en production si la configuration est dangereuse.
`python3 live_server.py --domaine billetterie.exemple.ml` fonctionne aussi avec un certificat placé dans `certificats/` (`billetterie.exemple.ml.crt` et `.key`).

## 7. Préparer une démonstration avec des billets prêts à scanner
`npm run demo` (`deploy/demo-prep.js`) prépare sur un serveur local des commandes en paiement manuel, émet les billets comme le ferait l'administrateur, puis en consomme un au contrôle. Il refuse de tourner en production. Ne pas l'utiliser sur le site réel : les données qu'il crée sont fictives.

Remise à zéro entre deux présentations : arrêter le serveur, supprimer le dossier `donnees/` (sauf `evenements.json`), relancer.

## 8. Dépannage
- « Connexion non sécurisée » : le certificat `ca-eticket-mjs.crt` n'est pas installé, ou le navigateur n'a pas été redémarré.
- « Site introuvable » : la ligne du fichier hosts manque (étape 2).
- Port occupé : `python3 live_server.py --port-https 9443 --port-http 9080`. Le moteur interne utilise le port 3100 ; `ETICKET_BACKEND_PORT` permet de le changer.
- Diagnostic du moteur : `npm run doctor`. Test de cette présentation : `node tests/test-presentation-https.js`.
- Arrêt : Ctrl+C. Les données sont dans `donnees/`.

## 9. Bases de données (à montrer au ministère)
Administration → **Bases de données** : chaque domaine a sa base adaptée (utilisateurs, administration et personnel en relationnel ; contrôle en documents). Administration → **Personnel** : créer ou révoquer des clés d'agents en direct. Détail : `BASES-DE-DONNEES.md`.
