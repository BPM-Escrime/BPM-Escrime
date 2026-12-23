# Le jour J : réagir en cas de problème

Guide pour l'organisateur ou le responsable de salle pendant la compétition. Chaque situation donne ce qu'il faut faire tout de suite, puis comment l'éviter la prochaine fois. Pour tout ce qui précède l'ouverture de la salle, voir [Préparer la salle](PREPARER_LA_SALLE.md).

## Trois réflexes

1. **Gardez votre calme : les scores validés sont enregistrés sur le poste organisateur.** Une tablette en panne, un Wi-Fi coupé ou un écran figé ne les effacent pas.
2. **La saisie depuis l'application reste toujours possible.** En dernier recours, saisissez le score à la main dans la feuille de poule ou le tableau.
3. **Copiez une sauvegarde sur la clé USB** à la pause de midi et en fin de journée (menu **Fichier**, **Enregistrer sous…**).

## Sommaire

| Situation                                          | Section                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Une tablette se déconnecte ou n'a plus de batterie | [Tablette déconnectée ou déchargée](#tablette-déconnectée-ou-déchargée)               |
| Le Wi-Fi tombe                                     | [Le Wi-Fi tombe](#le-wi-fi-tombe)                                                     |
| Le poste organisateur plante ou redémarre          | [Le poste organisateur plante](#le-poste-organisateur-plante-ou-redémarre)            |
| L'imprimante ne marche pas                         | [L'imprimante ne marche pas](#limprimante-ne-marche-pas)                              |
| Un appareil de piste tombe                         | [Un appareil de piste tombe](#un-appareil-de-piste-tombe)                             |
| Un arbitre s'est trompé de score                   | [Un score est faux](#un-score-est-faux)                                               |
| Un tireur abandonne ou est exclu                   | [Abandon ou exclusion en cours de poule](#abandon-ou-exclusion-en-cours-de-poule)     |
| Changer de piste ou permuter deux arènes           | [Changer de piste ou permuter deux arènes](#changer-de-piste-ou-permuter-deux-arènes) |

## Tablette déconnectée ou déchargée

### Tout de suite

**La tablette est encore allumée mais se déconnecte.** L'indicateur de connexion passe à **Déconnecté**. La tablette continue de fonctionner (touches, chrono) et se reconnecte toute seule. Si elle demande de nouveau le mot de passe de la piste, saisissez-le : l'accès d'un arbitre est valable 8 heures, ou il a été coupé par un redémarrage du serveur. Si la page reste figée, rechargez-la.

**La tablette n'a plus de batterie ou ne répond plus.**

1. Prenez la tablette de rechange (ou le téléphone d'un arbitre).
2. Ouvrez l'adresse de la piste (scannez le QR code « Arbitre » de la piste) et saisissez le mot de passe.
3. Éteignez l'ancienne tablette, ou fermez sa page. En poule, tant qu'une autre tablette est connectée à la piste, la nouvelle est traitée comme une tablette supplémentaire, avec son propre match, au lieu de reprendre celui de la piste.
4. La tablette reprend le match en cours de la piste avec son score. Vérifiez le score et le chrono avant de repartir. Le chrono est à l'arrêt : **Démarrer** le reprend.

Sur la tablette éteinte, les actions qui n'avaient pas pu être envoyées restent en mémoire. Elles sont envoyées dès qu'on rouvre la page de la piste sur cette même tablette avec le réseau.

### Pour l'éviter

- Branchez les tablettes sur chargeur entre les matchs, ou prévoyez une batterie externe.
- Surveillez le niveau de batterie dans le cadre **Écrans connectés** de l'onglet **Saisie distante** (affiché quand le navigateur de la tablette le permet). Sous 20 % (hors charge), la tablette affiche un badge rouge et le message « Batterie faible (N%) ».
- Réglez la veille de chaque tablette sur la durée la plus longue.
- Gardez une tablette chargée et déjà connectée (certificat accepté, mot de passe saisi) en rechange.

## Le Wi-Fi tombe

### Tout de suite

La tablette de l'arbitre continue de fonctionner sans réseau.

1. Le point de connexion de la tablette passe à **Déconnecté** et un badge **Hors ligne** apparaît.
2. L'arbitre continue d'arbitrer normalement : touches, cartons et chrono sont gérés sur la tablette.
3. Chaque enregistrement de score qui ne part pas est mis en attente. Le badge affiche **Hors ligne – N en attente**.
4. L'écran d'arène et le kiosque ne reçoivent plus rien : ils restent figés tant que le réseau est coupé.
5. Quand le réseau revient, la tablette se reconnecte et envoie toute seule les actions en attente. Le badge disparaît et le message « N action(s) synchronisée(s) » s'affiche. Si le badge affiche **Échec – Réessayer**, touchez-le.

Ce qui est renvoyé : le score de chaque match en cours (seul le dernier score de chaque match est conservé). Ce qui n'est **pas** mis en attente : la fin de match. Dites donc aux arbitres :

- de ne pas valider la fin du match tant que le réseau est coupé ;
- si **Terminer** puis **Confirmer** a été touché sans réseau, la tablette affiche « Erreur lors de l'enregistrement » : le résultat n'est pas enregistré. Une fois le réseau revenu, vérifiez dans l'application que le match est bien terminé. S'il ne l'est pas, essayez de nouveau depuis la tablette (en rechargeant la page si besoin), ou saisissez le score à la main dans l'application.

Pendant la coupure, ne fermez pas la page de la tablette et n'effacez pas les données de son navigateur : c'est là que les actions en attente sont conservées.

Si les tablettes ne se reconnectent pas quand le Wi-Fi est revenu : [Une tablette ou un écran n'arrive pas à se connecter](../TROUBLESHOOTING.md#une-tablette-ou-un-écran-narrive-pas-à-se-connecter). Le fonctionnement hors ligne est décrit dans [Interface d'arbitrage](ARBITRAGE.md#5-mode-hors-ligne), et un cas pas à pas dans [Cas pratiques](SCENARIOS_MATCH.md#12-coupure-wi-fi-pendant-le-match).

### Pour l'éviter

- Placez le routeur près des pistes, hors des couloirs et des zones où il peut être débranché.
- Évitez de brancher beaucoup d'autres appareils (téléphones du public) sur le Wi-Fi des arbitres : utilisez un réseau séparé pour le public.
- Faites l'essai de coupure de la [préparation de la salle](PREPARER_LA_SALLE.md#9-faire-un-essai-complet-avant-larrivée-des-tireurs).

## Le poste organisateur plante ou redémarre

### Tout de suite

1. **Relancez l'application.** Les compétitions sont enregistrées dans la base du poste au fur et à mesure : les scores validés y sont. En plus, une copie de sauvegarde complète est écrite toutes les 2 minutes. Après une coupure de courant brutale, vérifiez les derniers scores saisis dans l'onglet **Historique**.
2. Rouvrez la compétition depuis la liste des compétitions.
3. **Relancez la saisie distante.** Elle ne redémarre pas toute seule avec l'application. Dans l'onglet **Saisie distante**, vérifiez le nombre de pistes, la carte réseau, le port et HTTPS, puis cliquez sur **Démarrer la saisie distante**.
4. **Redéfinissez les mots de passe des pistes** : ils ne sont pas conservés quand l'application se ferme.
5. Sur les tablettes, si la page de connexion apparaît, saisissez de nouveau le mot de passe. Les actions mises en attente sont ensuite envoyées.
6. Les pistes qui avaient un match en cours le reprennent avec leur score. Vérifiez le score et le chrono sur la tablette avant de repartir.
7. Si l'adresse du serveur a changé (autre adresse du poste, port déjà pris), rescannez les QR codes des pistes. Le certificat est conservé : l'avertissement du navigateur ne revient pas si l'adresse est la même.

Si l'application ne s'ouvre pas ou si une compétition semble absente : [Une compétition semble perdue](../TROUBLESHOOTING.md#une-compétition-semble-perdue). Copiez tout de suite le fichier de sauvegarde automatique avant de rien faire d'autre, car il est remplacé toutes les 2 minutes.

Si la notification **Échec de la sauvegarde automatique** apparaît pendant la journée, la copie `.bpm` n'est plus écrite (dossier introuvable, disque plein). Choisissez un autre dossier dans **Paramètres**, **Système**, **Dossier des sauvegardes**.

### Pour l'éviter

- Branchez le poste sur le secteur et désactivez sa mise en veille.
- Ne lancez pas de mise à jour de l'application ni d'autres gros programmes pendant la compétition.
- Quittez toujours par **Fichier**, **Quitter**, sans couper le courant.
- Dans les **Propriétés** de la compétition, un **Dossier de sauvegarde dédié (facultatif)**, par exemple sur la clé USB, ajoute une copie de l'épreuve hors du disque du poste.

## L'imprimante ne marche pas

### Tout de suite

L'application ouvre sa propre fenêtre d'impression, avec aperçu.

1. Cliquez sur **Enregistrer en PDF** : le document est enregistré sans imprimante.
2. Copiez le PDF sur la clé USB et imprimez-le depuis un autre ordinateur, ou affichez-le sur un écran.
3. Si le message est « Échec de l'impression », réessayez une fois, puis passez au PDF.
4. Si l'aperçu est impossible, cliquez sur **Boîte de dialogue système…** pour imprimer par le système.
5. Si le PDF ne s'enregistre pas, choisissez un autre dossier, et fermez le fichier s'il est ouvert dans un autre programme.

D'autres cas (feuille de poule qui déborde, trop d'encre) sont dans [L'impression ou le PDF ne fonctionne pas](../TROUBLESHOOTING.md#limpression-ou-le-pdf-ne-fonctionne-pas).

### Pour l'éviter

- Testez l'impression lors de la [préparation de la salle](PREPARER_LA_SALLE.md).
- Imprimez à l'avance les feuilles de poule (bouton **Imprimer** des poules, puis **Imprimer**, ou **Enregistrer en PDF** pour les garder sur la clé USB). La pastille du bouton dit ce qui est déjà imprimé, ou modifié depuis.
- Prévoyez du papier de rechange et vérifiez l'encre ou le toner la veille. Le réglage **Économie d'encre** (**Paramètres**, **Documents & PDF**) en consomme moins.

## Un appareil de piste tombe

### Tout de suite

Un appareil de piste est le boîtier posé au bord de la piste. S'il devient muet, la piste bascule d'elle-même en saisie manuelle : l'arbitre saisit sur la tablette. Quand l'appareil revient, le match en cours lui est renvoyé.

Pour passer la piste en manuel soi-même, ou si l'appareil reste en panne :

1. Dans l'onglet **Saisie distante**, ouvrez le cadre **Pistes**, carte **Appareils de piste**.
2. Cochez **Manuel** sur la ligne de la piste concernée. L'appareil est alors ignoré pour cette épreuve.
3. L'arbitre saisit tout sur la tablette. Décochez la case pour rendre la piste à l'appareil quand il est réparé.

Pour remettre un appareil en route :

- Regardez la colonne **État** de la carte : verte (répond), orange (rien depuis 20 à 40 secondes), rouge (rien depuis plus de 40 secondes), grise (jamais vu).
- Vérifiez que le pilote est démarré (**Paramètres**, **Salles et pistes**, bouton **Appareils**, cadre **Pilotes des appareils**), que l'appareil est sur le même réseau, et que son adresse est celle déclarée.
- Si l'appareil reste bloqué après une fin de match, utilisez le bouton **ACK** de la colonne **Secours**. S'il affiche un autre match que celui de la piste, utilisez **Resynchroniser**.

Si un match était en cours quand l'appareil est tombé, vérifiez le score sur la tablette avant de reprendre : en mode manuel, c'est la tablette qui fait foi.

La procédure complète est dans [Brancher un appareil de piste](APPAREILS_DE_PISTE.md), et le dépannage de la liaison dans [Un appareil de piste ne répond pas](../TROUBLESHOOTING.md#un-appareil-de-piste-ne-répond-pas).

### Pour l'éviter

- Faites l'essai avec appareil lors de la [préparation de la salle](PREPARER_LA_SALLE.md#8-brancher-les-appareils-de-piste).
- Vérifiez les câbles et les alimentations des appareils avant l'ouverture.
- Repérez à l'avance où cocher **Manuel**, pour ne pas le chercher le jour où un appareil tombe en panne.

## Un score est faux

Choisissez la ligne qui correspond au moment où l'erreur est vue.

| Moment                                      | Que faire                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pendant le match, sur la tablette           | **Annuler** restaure l'état avant la dernière action (jusqu'à 10 actions). Un appui long sur le bouton **+1**, **+3** ou **+5** retire des points, un carton donné ne se retire plus sur la tablette : le Directoire technique l'annule au poste (saisie du score du match).                                                                                                          |
| Juste après **Terminer** puis **Confirmer** | Bouton **Match précédent** dans la liste des matchs de la piste (visible seulement si le **Mode développeur** est coché dans Paramètres → Système ; décoché par défaut). Il rappelle le dernier match terminé pour le corriger, pendant 3 minutes après sa fin et seulement si aucun combat n'est en cours. Au-delà, le message « Fenêtre de correction dépassée (3 min) » s'affiche. |
| Plus tard, dans la poule                    | Dans l'onglet **Poules**, cliquez sur la case du match : la fenêtre **Saisie rapide du score** s'ouvre. Retapez les deux scores puis **Valider**. **Annuler match**, dans la même fenêtre, efface le résultat.                                                                                                                                                                        |
| Plus tard, dans le tableau                  | Cliquez sur la carte du match, retapez les scores, **Valider**.                                                                                                                                                                                                                                                                                                                       |
| Après le tirage du tableau                  | La poule est figée. Cliquez sur **Corriger un résultat** : chaque score modifié affiche son effet sur le classement et le tableau avant d'être appliqué. Voir [Corriger une poule après le tirage du tableau](SCENARIOS_MATCH.md#17-corriger-une-poule-après-le-tirage-du-tableau). Cliquez ensuite sur **Terminer la correction**.                                                   |

Si la feuille de poule affiche « Feuille signée par tous les combattants — scores verrouillés », les scores de cette poule ne se modifient plus à l'écran. Pour l'éviter, demandez aux tireurs de relire leurs scores avant de signer.

**L'historique des scores** garde la trace de chaque score enregistré, avec l'ancien et le nouveau score, l'heure et l'arbitre. Il se consulte dans l'onglet **Historique** de la compétition, tri par heure, par poule ou par arbitre, avec un export CSV. Il est actif par défaut. S'il n'apparaît pas, activez-le dans **Paramètres**, section **Saisie des scores** (**Journal des scores**). Utilisez-le pour retrouver qui a saisi quoi et pour vérifier une correction.

Un score refusé par l'application s'affiche avec son motif sur la tablette : rien n'est enregistré et le match reste en cours. Corrigez alors depuis le poste organisateur.

### Pour l'éviter

- Demandez à l'arbitre de lire le score à voix haute aux deux tireurs avant de confirmer.
- Faites relire la feuille de poule avant les signatures.
- Gardez l'historique des scores activé.

Autres erreurs de saisie (mauvais tireur, chrono faux) : [Cas pratiques, erreur de saisie](SCENARIOS_MATCH.md#7-erreur-de-saisie--corriger).

## Abandon ou exclusion en cours de poule

### Tout de suite

Deux chemins selon la situation.

**Le tireur ne peut plus continuer la compétition.**

1. Ouvrez l'onglet **Appel**.
2. Sur la ligne du tireur, cliquez sur **Sortie médicale** ou **Forfait** (colonne **Actions**) et confirmez. Tous ses matchs restants sont marqués comme non disputés, et un message indique combien.
3. Si c'était une erreur, le bouton **Réactiver** annule la décision. Les matchs déjà terminés restent inchangés.

**Le tireur abandonne ou est exclu pendant un match précis.**

1. Dans l'onglet **Poules**, cliquez sur la case du match : la fenêtre **Saisie rapide du score** s'ouvre.
2. Cliquez sur **Médical**, **Forfait** ou **Exclusion**, puis désignez le tireur concerné.
3. Il perd ce match, son adversaire est déclaré vainqueur, et le tireur est retiré de la poule pour la suite. Le bouton **Annuler match** de la même fenêtre efface le résultat saisi pour ce match.

Un tireur sorti de la poule est classé à la fin du classement. Un carton noir donné sur la tablette (bouton **N**, à activer dans les **Propriétés** de la compétition) exclut le tireur et appelle le directoire technique : voir [Cas pratiques, carton noir](SCENARIOS_MATCH.md#8-carton-noir--exclusion).

Dans un tableau, les boutons **Médical**, **Forfait** et **Exclusion** sont dans la fenêtre de saisie du match. Une fois le tableau tiré, les poules sont figées : voir [Un score est faux](#un-score-est-faux).

Pas à pas de l'appel et des statuts : [Ma première compétition](PREMIERE_COMPETITION.md).

### Pour l'éviter

- Faites le pointage avec soin : un tireur non pointé n'est pas réparti dans les poules.
- Demandez aux tireurs de prévenir le directoire technique avant de quitter la salle.
- Pour un arbitre ou un tireur qui arrive en retard, passez par l'onglet **Appel** avant de lancer les poules.

## Changer de piste ou permuter deux arènes

### Tout de suite

**Permuter les écrans de deux arènes** (la TV de la piste 1 doit montrer la piste 2, et inversement) :

1. Cliquez sur **Outils**, puis **Télécommande TV**. La saisie distante doit être démarrée.
2. Cliquez sur **⇄** sur le premier écran, puis sur **⇄** sur le second.
3. Un bandeau annonce la permutation. Cliquez sur **Confirmer** : les deux TV passent à la vue de l'autre. **Annuler** vide la sélection.

**Envoyer une tablette ou un écran sur une autre piste.** Dans la même liste d'écrans, choisissez un autre rôle (**Arbitre**, **Affichage** ou **Kiosque**) et une autre arène dans les menus de la ligne. La tablette ou l'écran ouvre alors la page de la nouvelle piste. Pour un arbitre, il peut devoir saisir le mot de passe de cette piste.

**Rendre une piste inutilisable** (revêtement, appareil en panne) : dans le cadre **Pistes** de l'onglet **Saisie distante**, le **Plan des pistes** permet de déclarer une piste indisponible. Elle est alors exclue de la répartition automatique. Pour affecter une poule à une autre piste, utilisez le bouton piste de la poule (**Assigner une piste**).

**Poule en retard : finir sur plusieurs pistes.** La saisie distante doit être démarrée. Dans la poule, cliquez sur le repère de piste d’un match restant, cochez les matchs à déplacer, puis choisissez la piste. Ils passent en tête de sa file, dans le même ordre. Un match en cours ne se déplace pas.

Vérifiez ensuite sur la tablette concernée que les bons matchs sont proposés. La permutation de la télécommande TV déplace l'affichage des écrans, elle ne déplace pas les matchs eux-mêmes. Dans [Télécommande TV](TELECOMMANDE_TV.md), la permutation et les autres commandes sont décrites en détail.

### Pour l'éviter

- Collez le numéro de piste sur chaque tablette et chaque TV.
- Utilisez **Identifier** (cadre **Écrans connectés**) pour faire clignoter un écran et le reconnaître.
- Pour des TV dont l'affectation n'est pas décidée, ouvrez-les sur la page d'attente (`/lobby`) et affectez-les depuis le poste.

## Pour aller plus loin

- [Dépannage](../TROUBLESHOOTING.md) : tous les symptômes, classés par catégorie.
- [Saisie distante : guide organisateur](REMOTE_SCORE_GUIDE.md) : réglages et pages disponibles.
- [Sécurité de la saisie distante](SECURITE_SAISIE_DISTANTE.md) : certificat, mots de passe, vue DT.
- [Interface d'arbitrage](ARBITRAGE.md) : ce que voit et fait l'arbitre sur la tablette.
- [Journée multi-épreuves](JOURNEE_MULTI_EPREUVES.md) : salle partagée entre plusieurs épreuves.
