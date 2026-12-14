# Sécurité de la saisie distante

> Guide organisateur. Détails techniques (CSP, protections réseau, fichiers, performance) :
> [SAISIE_DISTANTE_TECHNIQUE.md](SAISIE_DISTANTE_TECHNIQUE.md#10-sécurité--partie-développeur).
> Mise en place générale : [REMOTE_SCORE_GUIDE.md](REMOTE_SCORE_GUIDE.md).

Le serveur de saisie distante (tablettes arbitres, écrans d'arène, appel) est joignable
depuis le réseau local de la salle, par défaut sur le port 8066. Rien n'est exposé sur
Internet.

## HTTPS : connexion chiffrée

- La case **Activer HTTPS (connexion chiffrée)** se trouve dans l'écran de démarrage du
  serveur. Elle est cochée par défaut : gardez-la.
- Le premier démarrage en HTTPS crée un certificat propre au poste, valable 10 ans, conservé
  dans le dossier de l'application.
- Sans HTTPS, l'application affiche un avertissement : les mots de passe et les sessions
  circulent en clair sur le Wi-Fi, lisibles par tout appareil connecté au même réseau.

### Première connexion d'une tablette

1. Ouvrir l'adresse `https://<ip>:<port>/…` (ou scanner le QR code).
2. Le navigateur signale un certificat non reconnu : c'est normal, il a été créé par votre
   poste et non par un organisme extérieur.
3. Vérifier l'empreinte : dans les détails du certificat du navigateur, relever l'empreinte
   **SHA-256**. Elle doit être identique à celle affichée sur le poste organisateur sous
   l'adresse du serveur (**Empreinte cert. SHA-256**).
4. Si elle correspond, accepter l'exception. Sinon, ne pas continuer : un autre appareil
   intercepte peut-être la connexion.

L'empreinte reste la même tant que le certificat n'est pas supprimé : la vérification n'est à
faire qu'une fois par tablette.

## Interface réseau

Dans la section **Réseau** de l'écran de démarrage, le sélecteur d'interface limite le
serveur à une seule carte réseau (le Wi-Fi du gymnase, par exemple) au lieu de toutes les
cartes du poste. C'est utile si le poste est aussi branché sur un autre réseau, comme celui
d'un bureau.

## Mots de passe

- Mot de passe par arène (facultatif), mot de passe d'appel et mot de passe de la vue DT
  (obligatoires pour ouvrir ces accès) : **8 caractères minimum**.
- Les mots de passe ne sont pas conservés après l'arrêt de l'application.
- L'accès d'un arbitre reste valable 8 heures. Changer un mot de passe déconnecte les
  appareils qui l'utilisaient.
- Un **MDP Pistes** commun peut s'appliquer à toutes les pistes d'un coup.

## Protections automatiques

| Risque                                              | Protection                                                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Quelqu'un essaie des mots de passe                  | Les essais sont limités, puis le blocage s'allonge (de 30 secondes jusqu'à 15 minutes) ; une alerte apparaît dans le diagnostic |
| Saisie d'un score sans mot de passe                 | Toutes les actions de score vérifient l'accès de l'arène                                                                        |
| Page web extérieure qui tente d'agir sur le serveur | Les connexions venant d'un autre site sont refusées                                                                             |
| Appareil qui sature le serveur                      | Le nombre de connexions et d'envois par appareil est plafonné                                                                   |

## Vue DT

La vue DT permet au directoire technique de consulter l'épreuve dans un navigateur du
réseau de la salle, en lecture seule : aucune modification n'est possible depuis cette vue.

- Elle est fermée par défaut. On l'ouvre depuis le panneau Saisie distante, carte **Vue DT**,
  avec un mot de passe obligatoire.
- La fermer, ou changer son mot de passe, déconnecte les vues ouvertes.

## Postes clients (comptes assistant)

Un poste client se connecte au poste serveur avec un **compte** : identifiant et mot de passe,
créés une seule fois sur le poste serveur, dans **Paramètres → Mode Client-Serveur**.

- Le **mode serveur** est désactivé par défaut. Activé, il ouvre un seul port pour toutes les
  épreuves : 8065, ou le port libre suivant s'il est pris. HTTPS par défaut. Ce port ne sert que
  la connexion des comptes et leurs échanges ; les tablettes et écrans gardent la saisie distante
  de chaque épreuve. Désactiver le mode serveur ferme toutes les connexions des postes clients.
- Le compte **assistant** saisit les scores et pointe sur toutes les épreuves du poste. Il lit
  toutes les épreuves. Il ne peut ni tirer les poules, ni clore un tour, ni
  générer le tableau, ni toucher aux réglages du poste : le serveur refuse, quel que soit l'écran.
- Le mot de passe est haché (scrypt), jamais enregistré en clair, jamais renvoyé. 8 caractères
  minimum. Les tentatives de connexion sont limitées, comme pour les arènes.
- La connexion ouvre une session de 8 h. Supprimer le compte, ou changer son mot de passe,
  ferme ses sessions et déconnecte le poste client.
- Chaque saisie d'un poste client est inscrite au journal de l'épreuve au nom du compte.
- Un compte connecté voit l'épreuve **en entier**, comme le poste serveur (noms, licence, date
  de naissance) : il en a besoin pour saisir et pointer. Préférer HTTPS.

Sur le poste client (bouton **Serveur** de l'en-tête) :

- **Rechercher sur le réseau** liste les postes serveurs annoncés dans la salle (mDNS : nom de
  la machine et port seulement). Choisir un poste remplit son adresse ; une annonce ne vaut pas
  confiance : l'empreinte du certificat reste à comparer.
- Sinon, on saisit l'adresse du poste serveur, puis on vérifie le serveur. En HTTPS, la première
  connexion montre l'**empreinte du certificat** : la comparer avec celle du poste serveur
  (infobulle de l'adresse, **Paramètres → Mode Client-Serveur**) avant de confirmer. Elle est ensuite retenue pour cette
  adresse ; si le certificat change, la connexion est refusée.
- En HTTP hors de la machine elle-même, un avertissement demande d'accepter une connexion non
  chiffrée ; le bandeau le rappelle tant que la connexion dure.
- Le mot de passe n'est jamais retenu par le poste client. Le jeton de session reste dans le
  processus principal de l'application, jamais dans les pages.
- Connecté, le bandeau de l'application change de couleur et affiche « Client · compte @
  serveur ». Si le poste serveur ferme la session (compte supprimé, mot de passe changé), le
  poste client revient au poste seul.

## Données personnelles

Rien de sensible ne circule sur le réseau de la salle vers les écrans, tablettes et vues sans
compte : ni date de naissance, ni numéro de licence, ni adresse des tablettes. Seule
exception : un poste client connecté avec un compte (ci-dessus). Les photos des tireurs ne sont envoyées aux écrans que si
l'affichage des photos est activé.

Les noms peuvent être abrégés (`DUPONT L.` ou `D. L.`) : **Paramètres → Confidentialité →
Noms sur le réseau**. Le changement s'applique tout de suite à toutes les pages. Voir
[RGPD.md](RGPD.md).

## Fichiers importés

L'application n'ouvre et n'enregistre que les fichiers choisis par l'utilisateur dans une
boîte de dialogue, et vérifie les archives importées (taille et contenu) avant de s'en
servir.
