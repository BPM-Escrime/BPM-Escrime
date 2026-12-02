# RGPD : données personnelles dans BPM - Escrime

> Référence technique (tables, chiffrement, code) : [RGPD_TECHNIQUE.md](RGPD_TECHNIQUE.md).

Le logiciel **n'est pas responsable de traitement** : l'organisateur (club, comité, ligue) l'est.
BPM - Escrime fournit les outils pour qu'il puisse être conforme. Ce document n'est pas un avis
juridique.

Tous les outils décrits ici se trouvent dans **Paramètres → Confidentialité (RGPD)**, sauf
mention contraire. Cette rubrique propose quatre réglages : **Droits des personnes**,
**Noms sur le réseau**, **Durée de conservation** et **Archive .bpm chiffrée**.

## 1. Données traitées

Tout est stocké **en local**, sur l'ordinateur qui fait tourner l'application. Aucune
télémétrie : rien n'est envoyé à l'éditeur.

| Où | Données |
|---|---|
| Compétitions | nom, prénom, date de naissance, sexe, nationalité, région, département, club, licence, classement, latéralité, photo, statut, statistiques de poule |
| Résultats | matchs, scores, touches, cartons, sorties d'arène, abandons, classement saisonnier |
| Signatures | signatures manuscrites des feuilles de poule et des matchs de tableau |
| Instantanés | état de la session (poules, tableau, classements) |
| Arbitres | nom, club, licence, commentaires, nom et adresse IP de la tablette dans le journal des scores |
| Mode Club | nom, prénom, licence, date ou année de naissance, sexe, latéralité, photo, notes, code de carte, présences, combats, bilans de séance |
| Mode Club : maîtres d'armes | nom, prénom, fonction, téléphone, e-mail, armes enseignées, notes, séances encadrées (hors recherche RGPD : rectification et effacement se font depuis l'onglet Maîtres d'armes) |

Sorties possibles : exports PDF / CSV / XML / `.bpm`, sauvegarde cloud (chiffrement
optionnel), webhooks Discord / Slack (HTTPS imposé), pages servies en Wi-Fi par le serveur
distant.

## 2. Finalités et base légale (à adapter par l'organisateur)

| Finalité | Base légale usuelle |
|---|---|
| Inscription, poules, tableaux, classement, résultats | exécution du contrat d'inscription / intérêt légitime de l'organisateur |
| Affichage des résultats (écrans, PDF, publication) | intérêt légitime (sport en compétition publique) : information préalable |
| Photo des tireurs et des membres | **consentement** (des parents pour un mineur) |
| Suivi des membres du club (présences, combats, bilans) | exécution du contrat d'adhésion / intérêt légitime du club |

## 3. Droits des personnes : où les exercer

Dans **Paramètres → Confidentialité (RGPD) → Droits des personnes**, recherchez une personne par
nom, prénom ou licence dans **toutes les compétitions** et le **Mode Club**. Les fiches sont
regroupées par licence, sinon par nom, prénom et date de naissance. Un membre du club sans
licence n'est rattaché à un homonyme que si les dates de naissance sont compatibles (même
date, ou date inconnue et candidat unique).

| Droit | Action | Détail |
|---|---|---|
| Accès / portabilité | **Exporter (JSON)** | Toutes les données brutes qui concernent la personne, dans un fichier réutilisable |
| Accès | **Exporter (PDF)** | Synthèse lisible : identité, compétitions, matchs, présences et combats du club |
| Effacement (alternative) | **Anonymiser** | Nom remplacé par un pseudonyme `Anonyme XXXXXX` commun à toutes les fiches ; prénom, date de naissance, licence, photo effacés ; signatures supprimées. Résultats et statistiques conservés |
| Effacement | **Effacer** | Supprime les fiches tireur (matchs, touches, cartons, signatures, équipes, classement saisonnier) et membre (présences, combats). Les instantanés de session gardent une place neutre `—` |
| Rectification | fiche tireur / membre | Modification classique depuis la liste des tireurs ou le Mode Club |

Effacer un tireur supprime aussi ses matchs : les résultats de ses adversaires changent. Pour
une compétition terminée, préférer **Anonymiser**.

Pour une équipe (entrée en binômes), l'équipe porte les noms, sexes et dates de naissance de
ses membres : l'export de la personne les contient, l'anonymisation les efface, l'effacement
supprime la fiche avec ses membres, et la recherche trouve l'équipe par le nom d'un membre.

**Anonymiser** et **Effacer** sont refusés tant qu'une compétition de la personne est ouverte
dans l'application ou servie aux tablettes : fermez la compétition (et arrêtez son serveur
distant) avant l'action. La purge par durée de conservation ignore de même une compétition
ouverte.

Une donnée effacée ou anonymisée ne reste pas lisible dans la base ni dans une sauvegarde
(**Enregistrer sous**, archive `.bpm`) faite ensuite. Les exports déjà produits (PDF, CSV, XML,
`.bpm`) ne sont pas suivis par l'application : leur effacement relève de l'organisateur.

## 4. Durée de conservation

Dans **Paramètres → Confidentialité (RGPD) → Durée de conservation** :

- Deux durées (en mois, 0 = illimitée) : **compétitions** (date de la compétition) et
  **membres inactifs du club** (dernière présence, dernier combat ou dernière modification).
- Action au choix : **Anonymiser (résultats conservés)** (tireurs `Anonyme <n°>`, arbitres
  `Arbitre <n°>`, nom et IP des tablettes retirés du journal, commentaires d'arbitre sans auteur
  ni libellé de match et noms des tireurs remplacés par leur pseudonyme) ou **Supprimer
  définitivement**.
- **Vérifier maintenant** liste les éléments échus ; **Appliquer** demande confirmation.
- **Appliquer automatiquement au démarrage** : purge sans intervention. Sinon, un rappel
  s'affiche au démarrage tant que des données sont échues.
- Une compétition anonymisée est marquée comme telle et sort de la liste.

**Suppression d'une compétition** : supprimer une compétition efface toutes ses données :
tireurs, poules, matchs de poule et de tableau, touches, cartons, signatures, équipes,
instantanés de session et d'arène, journal des tablettes. Seuls les résultats déjà versés au
**classement saisonnier** sont conservés ; la purge par durée de conservation (mode
suppression) les efface aussi.

## 5. Noms sur le réseau

Dans **Paramètres → Confidentialité (RGPD) → Noms sur le réseau**. Le réglage s'applique à
toutes les pages servies en Wi-Fi par le serveur distant : écrans, résultats publics, overlay,
kiosque, tablettes.

| Réglage | Affichage |
|---|---|
| Noms complets | `DUPONT Léa` |
| Prénom abrégé | `DUPONT L.` |
| Initiales | `D. L.` |

Le réglage concerne les noms des tireurs et des arbitres, y compris dans le programme public
d'un tireur. À la sélection d'un match sur une tablette, tireurs et arbitre viennent de la
session : une tablette ne peut pas imposer un nom différent.

Toujours retirés, quel que soit le réglage : date de naissance, licence, adresse IP des
tablettes et photo (sauf affichage des photos activé pour la session). Le changement est appliqué
immédiatement.

Exception : un **poste client** connecté avec un compte du poste serveur (identifiant et mot de
passe, [SECURITE_SAISIE_DISTANTE.md](SECURITE_SAISIE_DISTANTE.md)) reçoit l'épreuve en entier,
comme le poste serveur, pour saisir et pointer. Créer ces comptes pour les seules personnes de
l'organisation ; préférer HTTPS.

**Recherche de lieu** : le texte tapé dans un champ « Lieu » (création de compétition, feuille
de route) part du poste vers un service de recherche de lieux (Photon, puis la Géoplateforme de
l'IGN en secours) pour proposer des adresses. Rien d'autre n'est envoyé : ni nom de personne, ni
donnée de l'épreuve. Si votre réseau est filtré par un pare-feu restrictif, ces deux services
doivent être autorisés pour que la recherche fonctionne.

## 6. Information et consentement

- La page d'inscription distante affiche une mention d'information sous le formulaire ; une
  case de **consentement photo** est obligatoire pour envoyer un selfie.
- Les fiches tireur (ajout, modification) et l'import de photos (tireurs, club) rappellent le
  consentement (celui des parents pour un mineur).
- Le centre d'export et les webhooks avertissent que le contenu comporte des données
  personnelles.

### Modèle de mention d'information

> **Protection des données personnelles.** Les informations recueillies (nom, prénom, sexe,
> date de naissance, nationalité, club, n° de licence, photo le cas échéant) sont traitées par
> **[nom de l'organisateur, adresse]**, responsable de traitement, pour l'organisation de la
> compétition **[nom]** : inscription, constitution des poules et tableaux, arbitrage,
> classement et publication des résultats. Base légale : exécution de votre inscription et
> intérêt légitime de l'organisateur ; la photo repose sur votre consentement (celui de vos
> parents si vous êtes mineur), retirable à tout moment.
> Les nom, prénom, club et résultats peuvent être affichés sur les écrans de la salle et
> publiés (feuilles de résultats, site, réseaux de la fédération). Les données sont
> conservées **[durée, ex. 3 ans]** après la compétition, puis anonymisées.
> Vous disposez d'un droit d'accès, de rectification, d'effacement, de limitation,
> d'opposition et de portabilité : **[adresse e-mail de contact]**. Vous pouvez introduire une
> réclamation auprès de la CNIL (www.cnil.fr).

## 7. Procédures

**Demande d'accès / de portabilité** : Paramètres → Confidentialité (RGPD) → Droits des
personnes → rechercher la personne → Exporter (JSON et/ou PDF) → transmettre de façon
sécurisée (sous un mois).

**Demande d'effacement** : vérifier l'identité ; si des résultats doivent rester publiés
(compétition officielle), proposer l'anonymisation ; sinon Effacer. Effacer aussi les exports
déjà diffusés et les sauvegardes, à leur prochaine rotation.

**Rectification** : modifier la fiche (liste des tireurs, Mode Club).

**Fin de saison** : fixer les durées de conservation, Vérifier maintenant, Appliquer.

## 8. Sécurité des données

### Mesures recommandées à l'organisateur

- **Chiffrer le disque** de l'ordinateur (BitLocker, FileVault, LUKS) : recommandé en
  complément du chiffrement de la base par l'application (voir ci-dessous) ; il couvre aussi les
  exports et sauvegardes.
- Session utilisateur protégée par mot de passe ; verrouillage automatique.
- Activer le chiffrement de la sauvegarde cloud ; chiffrer les `.bpm` transmis.
- Wi-Fi de la salle protégé (WPA2/3) ; mots de passe d'arène ; HTTPS du serveur distant.
- Webhooks : ne publier que les résultats, sur des canaux à accès restreint.

### Archives .bpm chiffrées

Un fichier `.bpm` contient les données personnelles de la compétition. Dans **Paramètres →
Confidentialité (RGPD) → Archive .bpm chiffrée**, **Exporter chiffré** enregistre une
compétition (ou toute la base) chiffrée par mot de passe (8 caractères minimum).

- **Fichier → Ouvrir** (ou « Ouvrir » de l'accueil) reconnaît une archive chiffrée et demande
  son mot de passe.
- Mot de passe perdu = archive illisible : aucune récupération n'est possible.
- Le dossier choisi pour l'export (éventuellement synchronisé) ne reçoit que le fichier chiffré.

### Chiffrement de la base et limites connues

- La base de données de l'application est chiffrée sur le disque dès le premier lancement ; une
  base ancienne en clair est convertie au démarrage. La clé est conservée dans le trousseau du
  système (Keychain, DPAPI, libsecret) et n'est jamais écrite en clair.
- Si le trousseau n'est pas disponible (Linux sans gestionnaire de secrets), la base reste **en
  clair** et un avertissement est journalisé.
- La clé est liée au compte système : copier le dossier de données sur un autre ordinateur, ou
  réinitialiser le trousseau, rend la base **illisible** (l'application refuse de l'ouvrir et
  n'écrase rien). Pour changer d'ordinateur, passez par les archives `.bpm` chiffrées.
- Les fichiers **exportés** restent en clair : **Enregistrer sous**, exports PDF / CSV / XML,
  `.bpm` non chiffré et **sauvegardes automatiques**. Les chiffrer relève de l'organisateur
  (archive `.bpm` chiffrée, chiffrement du disque).
- **Fichier → Ouvrir** d'un fichier externe l'ouvre dans son format, en clair s'il l'est.
- Sur un disque SSD, l'effacement de l'ancienne version de la base n'est pas garanti à 100 % :
  mesure compensatoire, le chiffrement du disque.
- Les référentiels importés (classements FFE, fichiers FFF) restent sous la responsabilité de
  leur source.
