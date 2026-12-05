#!/usr/bin/env python3
# Génère public/conditions.html et public/confidentialite.html à partir des textes ci-dessous.
# Les textes sont complets : aucun passage à compléter, aucune validation préalable n'est exigée par le serveur.
# Pour modifier un texte : éditer ce fichier, relancer le script. Les numéros de paiement ne sont pas écrits ici :
# ils sont indiqués sur la page de réservation (variables MANUEL_WAVE, MANUEL_MOOV, MANUEL_OM, MANUEL_WHATSAPP).
import html, pathlib
OUT = pathlib.Path(__file__).resolve().parent.parent / 'public'
DATE = '21 novembre 2026'

CGV = ("Conditions générales de vente", [
 ("Article 1 – Organisateur et objet", ["Le site E-Ticket est proposé par le Ministère de la Jeunesse et des Sports du Mali. Il permet de réserver des billets pour les événements que le ministère publie. Toute réservation implique l'acceptation des présentes conditions."]),
 ("Article 2 – Billets", ["Chaque place donne lieu à un billet électronique identifié par un code unique, affiché sous forme de QR code. Le billet donne accès à un seul événement, dans la tribune indiquée. Lorsque la tribune est numérotée, le billet indique aussi la rangée et la place."]),
 ("Article 3 – Prix", ["Les prix sont indiqués en francs CFA (FCFA), par place et par tribune. Le prix retenu est celui affiché au moment de la réservation. Le ministère peut modifier les prix pour les réservations futures."]),
 ("Article 4 – Réservation", ["L'acheteur choisit un événement, une tribune et de 1 à 6 places par commande. Les places sont réservées le temps indiqué sur la page de réservation (24 heures par défaut), pendant lequel le paiement doit être effectué et confirmé. Sans paiement dans ce délai, la réservation est annulée et les places sont remises en vente."]),
 ("Article 5 – Paiement", ["Le paiement se fait par Mobile Money ou Wave : l'acheteur envoie le montant exact au numéro indiqué sur la page de réservation, pour le moyen qu'il a choisi. Il confirme ensuite son paiement par WhatsApp au numéro indiqué sur la même page, en indiquant la référence de sa commande. Le site ne demande jamais le code secret de l'acheteur. La commande n'est validée qu'après vérification, par le ministère, du paiement reçu."]),
 ("Article 6 – Remise du billet", ["Le billet est affiché sur le site dès que le paiement est validé. Il reste accessible depuis le navigateur utilisé pour la réservation. Il peut aussi être retrouvé sur un autre appareil grâce à un code envoyé par SMS, lorsque ce service est activé. L'acheteur est responsable de la conservation de son billet."]),
 ("Article 7 – Accès au lieu de l'événement", ["L'accès se fait en présentant le QR code à la borne de contrôle. Un billet n'est accepté qu'une seule fois : le premier passage est validé, tout passage suivant avec le même billet est refusé. Le ministère ne peut être tenu responsable de l'entrée d'une personne qui aurait copié ou obtenu le QR code d'un billet."]),
 ("Article 8 – Annulation, report, modification", ["En cas d'annulation d'un événement, le ministère rembourse les billets au prix payé, sur le numéro utilisé pour le paiement. En cas de report, les billets restent valables pour la nouvelle date. Un changement d'horaire n'ouvre pas droit à remboursement. Les modalités sont annoncées sur le site."]),
 ("Article 9 – Paiement reçu après expiration", ["Si un paiement est reçu après la fin de la réservation et que les places ne sont plus disponibles, la commande est remboursée intégralement, sur le numéro utilisé pour le paiement. L'acheteur peut contacter le support en indiquant sa référence de commande."]),
 ("Article 10 – Revente et fraude", ["La revente de billets à un prix supérieur à leur prix d'achat, ou à des fins commerciales, est interdite. Le ministère peut refuser l'accès, ou annuler, un billet obtenu de manière frauduleuse, sans remboursement."]),
 ("Article 11 – Responsabilité", ["Le ministère met en œuvre les moyens raisonnables pour assurer la disponibilité du site. Il n'est pas responsable des interruptions des réseaux de téléphonie mobile, des services de messagerie, ni des retards de transfert d'argent entre l'acheteur et l'opérateur."]),
 ("Article 12 – Support", ["Toute réclamation se fait depuis la page Support du site, en indiquant la référence de commande, ou par WhatsApp au numéro indiqué sur la page de réservation."]),
 ("Article 13 – Droit applicable", ["Les présentes conditions sont régies par le droit malien."]),
])

CONF = ("Politique de confidentialité", [
 ("Article 1 – Responsable du traitement", ["Le Ministère de la Jeunesse et des Sports du Mali est responsable des données collectées par le site E-Ticket."]),
 ("Article 2 – Données collectées", ["Le site enregistre :", ("ul", [
   "le numéro de téléphone saisi pour la commande, l'opérateur de paiement choisi, le contenu et le montant de la commande ;",
   "les codes des billets et la date de leur utilisation à l'entrée ;",
   "le numéro de téléphone et le message éventuellement saisis dans le formulaire de support ;",
   "un code à usage unique envoyé par SMS pour retrouver ses billets, valable un temps limité."])]),
 ("Article 3 – Finalités", ["Ces données servent à traiter et suivre les commandes, vérifier les paiements, retrouver les billets, contrôler l'accès à l'événement, effectuer les remboursements, répondre au support, protéger le service contre la fraude et établir des statistiques de fréquentation. Elles ne sont ni vendues ni utilisées pour de la prospection commerciale."]),
 ("Article 4 – Durée de conservation", ["Les données sont conservées le temps nécessaire à l'organisation de l'événement, puis supprimées ou rendues anonymes, sauf obligation comptable ou légale de les conserver plus longtemps."]),
 ("Article 5 – Destinataires", ["Les données sont accessibles aux personnes habilitées du ministère. Elles ne sont transmises que si c'est nécessaire, notamment à l'opérateur de paiement pour un remboursement, et à un service d'envoi de SMS lorsqu'il est activé."]),
 ("Article 6 – Hébergement", ["Les données sont conservées sur des serveurs gérés par le ministère ou par son prestataire d'hébergement."]),
 ("Article 7 – Vos droits", ["Vous pouvez demander l'accès à vos données, leur correction ou leur suppression. Adressez-vous au support du site en indiquant le numéro de téléphone utilisé et une référence de commande. Une vérification par SMS peut vous être demandée. Vous pouvez aussi saisir l'autorité malienne chargée de la protection des données personnelles."]),
 ("Article 8 – Sécurité", ["Les échanges avec le site sont chiffrés (HTTPS). Les codes d'accès aux billets et les codes SMS sont protégés, le nombre de tentatives est limité, et les actions de l'administration sont journalisées. Aucun système n'est totalement à l'abri : gardez votre billet et votre code SMS pour vous."]),
 ("Article 9 – Stockage dans le navigateur", ["Le site mémorise dans votre navigateur, sans cookie publicitaire, l'identifiant de vos commandes et un jeton d'accès pour afficher vos billets. Effacer ces données supprime l'accès à vos billets depuis cet appareil ; ils restent récupérables par SMS lorsque ce service est activé."]),
 ("Article 10 – Modifications", ["Cette politique peut être mise à jour. La version publiée sur le site fait foi."]),
])

DESC = {
  'Conditions générales de vente': "Conditions générales de vente des billets E-Ticket Mali : réservation, paiement, remboursement, contrôle à l'entrée.",
  'Politique de confidentialité': "Politique de confidentialité d'E-Ticket Mali : données collectées, finalités, durée de conservation et vos droits.",
}
def page(doc):
    title, arts = doc
    body = []
    for h, items in arts:
        body.append(f'<h2>{html.escape(h, quote=False)}</h2>')
        for it in items:
            if isinstance(it, tuple): body.append('<ul>' + ''.join(f'<li>{html.escape(x, quote=False)}</li>' for x in it[1]) + '</ul>')
            else: body.append(f'<p>{html.escape(it, quote=False)}</p>')
    desc = html.escape(DESC[title], quote=True)
    # Même en-tête que les autres pages : chemins relatifs (ouverture directe possible), menu commun via js/common.js.
    return f"""<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="{desc}">
<meta name="theme-color" content="#087a33">
<meta property="og:type" content="website"><meta property="og:locale" content="fr_ML"><meta property="og:site_name" content="E-Ticket Mali">
<meta property="og:title" content="{html.escape(title, quote=True)} – E-Ticket Mali"><meta property="og:description" content="{desc}">
<link rel="icon" href="img/favicon.svg" type="image/svg+xml"><link rel="manifest" href="manifest.webmanifest">
<title>{html.escape(title, quote=False)} – E-Ticket Mali</title>
<link rel="stylesheet" href="css/site.css"><script src="js/common.js"></script>
<style>
main{{max-width:760px;margin:0 auto;padding:0 16px 48px}}a{{color:var(--vert)}}h1{{font-size:1.7rem;margin:28px 0 4px}}h2{{font-size:1.05rem;margin:26px 0 4px}}p,li{{margin:6px 0}}.sub{{color:var(--gris);margin:0 0 8px}}
</style></head><body class="fond"><main>
<h1>{html.escape(title, quote=False)}</h1><p class="sub">Ministère de la Jeunesse et des Sports du Mali · E-Ticket · Dernière mise à jour : {DATE}</p>
{chr(10).join(body)}
</main></body></html>
"""
(OUT/'conditions.html').write_text(page(CGV), encoding='utf-8')
(OUT/'confidentialite.html').write_text(page(CONF), encoding='utf-8')
print('Pages générées.')
