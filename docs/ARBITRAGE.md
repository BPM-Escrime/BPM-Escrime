# Interface d'arbitrage (tablette)

> Voir aussi : [SCENARIOS_MATCH.md](SCENARIOS_MATCH.md) (cas concrets pas à pas),
> [REMOTE_SCORE_GUIDE.md](REMOTE_SCORE_GUIDE.md) (mise en place côté organisateur).
> Protocole et détails d'implémentation :
> [SAISIE_DISTANTE_TECHNIQUE.md](SAISIE_DISTANTE_TECHNIQUE.md#6-protocole-de-linterface-darbitrage-arena_control).

L'interface d'arbitrage est une page web servie par l'application organisateur. Elle tourne
dans le navigateur de n'importe quelle tablette ou smartphone du réseau local, sans
installation. Un arbitre = une arène (ou piste) = une adresse.

---

## 1. Accès

| Élément               | Valeur                                                                                   |
| --------------------- | ---------------------------------------------------------------------------------------- |
| Adresse arbitre       | `https://<IP-organisateur>:8066/arene{N}/arbitre`                                        |
| Écran d'arène associé | `/arene{N}` (même N)                                                                     |
| Protocole             | HTTPS par défaut (certificat propre au poste), HTTP si désactivé dans la saisie distante |
| Port                  | 8066 par défaut ; port libre suivant si occupé                                           |

1. L'organisateur démarre la **Saisie distante** et affiche le **QR code** de l'arène.
2. L'arbitre scanne le QR code (ou tape l'adresse).
3. En HTTPS : accepter l'avertissement de certificat. L'empreinte SHA-256 est visible dans
   l'application pour vérification.
4. Si l'arène a un **mot de passe** (8 caractères minimum), la page de connexion s'affiche.
   Après saisie, l'accès reste valable 8 heures.
   - Les tentatives sont limitées, avec un blocage progressif en cas d'échecs.
   - Sans mot de passe : accès libre.

---

### Un appareil par piste

Une piste n'accepte qu'une tablette arbitre. Un second appareil voit « Cette piste est déjà tenue
par un autre appareil ». Pour en autoriser plusieurs : bouton **Accès multi-points**, à droite de
« MDP Pistes » dans la saisie distante (coupé par défaut). Après 5 minutes sans action, chrono
arrêté, la tablette se déconnecte ; « Se reconnecter » reprend la piste. En entraînement, le lobby
gère les pistes.

## 2. Écran « Liste des matchs »

Premier écran affiché à l'ouverture.

![Liste des matchs de la tablette d'arbitre](screenshots/28-tablette-matchs.png)

- Matchs de la poule (ou du tableau) assignés à l'arène, dans l'ordre de tirage.
- Badges : **À jouer**, **En cours**.
- Recherche par nom de tireur.
- **Cartons noirs** : liste des tireurs exclus sur cette arène, avec bouton
  d'annulation (erreur d'arbitrage).
- Tous matchs finis : message « ✅ Tous les matchs de cette arène sont terminés » et
  boutons **SIGNATURE** (feuille de poule) et **JOURNAL**.
- Toucher une carte sélectionne le match et ouvre l'écran de match.
- **Tour en vagues** (ordre des matchs « vagues » de la formule, tournoi des rapières
  compris), pendant les vagues : seuls les matchs de la vague active sont proposés, et
  plusieurs tablettes peuvent arbitrer en même temps des matchs différents de la même piste.
  Chaque tablette reçoit un numéro de sous-piste (10 au plus), affiché « Arène N · 2 ». Une
  sous-piste a son propre score, chrono et cartons, partage le mot de passe et la poule de la
  piste, et ne propose pas les matchs ouverts sur les autres sous-pistes. La tablette garde
  sa sous-piste quand on recharge la page ; elle en change automatiquement à l'affichage de
  la liste si une vague est lancée ou terminée. À la fin des vagues, les sous-pistes sans
  match en cours disparaissent. L'écran d'arène `/arene{N}` n'affiche que la piste
  elle-même.
- **Plusieurs tablettes sur une piste de poule, tous modes** : une tablette qui ouvre la
  page arbitre alors qu'une autre tablette connectée tient déjà la piste reçoit une
  sous-piste, comme pendant les vagues : elle arbitre un autre match de la poule sans couper
  celui de la piste. Un match ouvert ou lancé sur une arène n'est proposé ni rechargé sur les
  autres ; un match seulement préchargé sur la piste et ouvert sur une sous-piste fait passer
  la piste au match suivant. Une tablette absente (fermée, éteinte) ne bloque rien : la
  suivante reprend la piste et son match en cours. Une tablette sans match ouvert revient sur
  la piste dès qu'elle est libre, et sa sous-piste vide disparaît. Pas de sous-piste en
  tableau, en entraînement ni en Mode Club (une tablette de plus rejoint la piste). L'écran
  d'arène `/arene{N}` et l'appareil de piste suivent la piste seule.

---

## 3. Écran de match

![Écran de match de la tablette d'arbitre, en épée : score 3 à 2, chrono en pause, cartons P, J et R](screenshots/27-tablette-arbitre.png)

Capture en épée, chrono en pause. Les boutons de touche sont décrits au § 3.3 : **+1** à l'épée, au fleuret et au sabre ; **+1**, **+3** et **+5** en Sabre Laser.

### 3.1 En-tête

| Icône     | Fonction                                                                                                                                                                                                                         |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ⇄         | Inverse rouge/vert à l'écran (tireurs changés de côté). Mémorisé pour le match.                                                                                                                                                  |
| 👁         | Mode daltonien : vert → bleu, rouge → orange. Mémorisé sur la tablette (ou `?cb=1` ajouté à l'adresse, `?cb=0` le retire).                                                                                                       |
| ● / texte | État de la connexion (Connecté / Déconnecté).                                                                                                                                                                                    |
| 📴 N      | Hors-ligne : N actions en attente de synchronisation.                                                                                                                                                                            |
| ⟳ Sync... | Synchronisation des actions en attente en cours.                                                                                                                                                                                 |
| 🔋 N%     | Batterie faible (badge rouge) ; niveau remonté à l'organisateur.                                                                                                                                                                 |
| 📣        | **Appel DT** (Directoire Technique). Tap court = appel, appui long = annulation. Notification dans l'application organisateur, sur le poste serveur et sur les postes clients connectés ; acquittée depuis n'importe quel poste. |
| 📋        | Journal du match (`/arene{N}/journal`) : chronologie touches / cartons / sorties.                                                                                                                                                |

### 3.2 Côtés et couleurs

- Par défaut : **gauche = rouge**, **droite = vert**.
- Le bouton ⇄ échange les côtés ; les boutons s'appliquent toujours au tireur affiché
  au-dessus d'eux.
- L'écran d'arène (`/arene{N}`) peut aussi inverser son affichage.

### 3.3 Boutons de touche

| Bouton | Sabre Laser    | Escrime olympique (épée, fleuret, sabre) |
| ------ | -------------- | ---------------------------------------- |
| **+1** | Zone A = 1 pt  | 1 touche                                 |
| **+3** | Zone B = 3 pts | masqué                                   |
| **+5** | Zone C = 5 pts | masqué                                   |

- **Appui court** : ajoute les points.
- **Appui long (0,8 s)** : retire les points (correction).
- Vibration proportionnelle (40/80/120 ms).
- Saisie bloquée tant que le match n'est pas **démarré** (« ⏱ Démarrez le match pour
  saisir des touches ») et après la fin.
- Aucune limite de score automatique : l'arbitre termine lui-même le match (score
  accepté entre 0 et 50).

### 3.4 Boutons de carton

| Bouton            | Sabre Laser                                          | Escrime olympique                                                                                                                           |
| ----------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **B** (blanc)     | Avertissement. 2ᵉ blanc → jaune automatique.         | Remplacé par **P** (passivité).                                                                                                             |
| **J** (jaune)     | +3 pts à l'adversaire. 2ᵉ faute de groupe 2 → rouge. | Fautes du 1ᵉʳ groupe FIE. Avertissement, 0 pt (t.162.1). Jaune après jaune/rouge → rouge (t.165).                                           |
| **R** (rouge)     | +5 pts à l'adversaire.                               | Fautes des 2ᵉ et 3ᵉ groupes FIE. +1 touche à l'adversaire (t.162.2).                                                                        |
| **N** (noir)      | Exclusion (si option activée).                       | Exclusion (si option activée).                                                                                                              |
| **P** (passivité) | —                                                    | Élimination directe seulement (t.124.1, masqué en poule). 1ᵉʳ : P-rouge aux deux, +1 chacun. 2ᵉ : P-noir, fin du combat (t.124, août 2026). |

- **Barème du Sabre Laser** (+3 / +5) : provisoire, en attendant la décision de la
  fédération (les livrets ASL-FFE 2026-2027 ne le donnent pas). Il peut changer.
- **Score saisi au Sabre Laser** : le combat s'arrête à 15, mais touche finale en cible C,
  sortie et cartons peuvent porter le score au-delà. Score maximum de poule et de tableau :
  25 par défaut, réglable dans la formule (15 à 50).
- **Carton avant le départ du chrono** (B/J/R, toutes armes) : le match s'ouvre chrono
  arrêté et les touches de pénalité comptent ; **Démarrer** lance ensuite le chrono.
- **Carton enregistré** dès qu'il est donné (journal de l'épreuve) : la tablette ne le retire
  plus (appui long, **Annuler**). Le Directoire technique l'annule au poste (saisie du score du
  match) ; le carton noir s'annule en réintégrant le tireur. Au serveur d'entraînement, l'appui
  long retire encore le dernier carton et restitue les points.
- **Correction par l'arbitre** : option « L'arbitre peut corriger un carton » (Paramètres →
  Arbitrage, activée par défaut), toutes armes. Carton P : la paire est annulée. Appui long sur le bouton de carton, puis confirmation : le
  dernier carton est annulé et ses points retirés. Match terminé, carton plus ancien :
  Directoire technique. Carton noir : annulation inchangée (liste **Cartons noirs**). Arène équipe : même geste.
- **Vainqueur du P-noir** : meilleur score ; à égalité, le mieux classé au départ ; sinon
  tirage au sort. Au tableau, dès M15 (FFE, règlement de l'arbitrage 4.3.2), « au départ »
  désigne le rang du tirage du tableau en cours ; en poule, en M13 et moins, ou sans rang du
  tirage, c'est le classement initial de l'épreuve.
- **Pas de carton P à 14:14** (t.124.3) : à une touche du score limite des deux côtés, **P**
  est refusé avec un message. Relais par équipes : même règle à 44:44 (cible finale − 1).
- **Carton noir** : visible seulement si l'option **Activer le carton noir** est cochée dans
  les Propriétés de la compétition (désactivée par défaut). **Sabre Laser** : tout noir de la
  tablette (bouton **N**, récidive du 3ᵉ groupe, refus d'un défi) appelle d'abord le DT et suspend
  le match ; **Confirmer** reste grisé tant que le DT n'a pas acquitté l'appel (hors
  entraînement). Fenêtre de confirmation : match
  perdu, tireur **exclu** de la compétition (motif enregistré), **DT appelé
  automatiquement**. Annulable depuis la liste des matchs.

#### Sélecteur de motif (annonce des cartons)

Si l'option **Carton avancé** du panneau Saisie distante est active, un appui sur B/J/R
ouvre la liste des motifs. Le carton réellement donné dépend du groupe de faute et de
l'historique du tireur :

| Groupe (Sabre Laser) | Progression           | Exemples                                                                                 |
| -------------------- | --------------------- | ---------------------------------------------------------------------------------------- |
| 1                    | Blanc → Jaune → Jaune | Contre-attaque, touche lourde, sortie sans autorisation, commencer avant « Combattez ! » |
| 2                    | Jaune → Rouge → Rouge | Acte violent, touche d'estoc, sortie volontaire pour éviter une touche, bras non armé    |
| 3                    | Rouge → Noir          | Combat non loyal, comportement antisportif, trouble de l'ordre                           |
| 4                    | Noir                  | Refus d'un défi (ouvert par **R**)                                                       |

Récidive du 3ᵉ groupe : la tablette ouvre la confirmation du carton noir (exclusion, fin du
combat), comme le bouton **N**.

En escrime olympique (épée, fleuret, sabre) : groupes et motifs du tableau t.170 du règlement
technique FIE, numérotation FIE portée sur la feuille (t.163). Pas de blanc. **J** ouvre les
fautes du 1ᵉʳ groupe, **R** celles des 2ᵉ et 3ᵉ groupes ; le 4ᵉ groupe passe par **N**.

| Groupe (FIE) | Progression                                                                                               | Exemples                                                                                |
| ------------ | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1 (t.165)    | Jaune (0 pt) → Rouge à chaque nouvelle faute du groupe ; rouge d'emblée après un rouge du 2ᵉ ou 3ᵉ groupe | Abandon de la piste, corps à corps, tourner le dos, sortie latérale, refus d'obéissance |
| 2 (t.166)    | Rouge dès la 1ʳᵉ faute                                                                                    | Bras non armé, touche hors de l'adversaire, acte violent, lâcher l'arme                 |
| 3 (t.167)    | Rouge → Noir à la récidive                                                                                | Trouble de l'ordre sur la piste, combat non loyal, comportement antisportif             |
| 4 (t.169)    | Noir                                                                                                      | Refus du salut, collusion, fraude, matériel aménagé                                     |

La tablette donne le rouge au 3ᵉ groupe ; à la récidive, elle ouvre la confirmation du carton
noir.
Le logiciel applique les articles t.165 à t.169 en entier, y compris pour les cartons des
relais par équipes. Le motif est annoncé sur l'écran d'arène, avec mention « revalorisation »
quand un blanc devient jaune (Sabre Laser). **Annuler** = carton donné sans annonce.

### 3.5 Chronomètre

| Geste                                  | Effet                                                                                                                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Tap sur l'affichage ou **▶️ Démarrer** | Démarre le match (1ʳᵉ fois) puis pause/reprise.                                                                                            |
| Appui long (0,8 s) sur l'affichage     | Remise à zéro du chrono (sort de la mort subite).                                                                                          |
| 🔇 Voix                                | Minuteur vocal : « Une minute », « Trente secondes », « Dix secondes », 5-4-3-2-1, « Temps ! ». Paliers et voix réglés dans l'application. |

- Durée : **Chrono poules (secondes)** en poule, **Chrono tableau (secondes)** en tableau,
  réglés dans les Propriétés de la compétition (180 s par défaut). Mode entraînement : durée
  personnalisée.
- **← Retour** désactivé pendant que le chrono tourne.
- Le temps est diffusé chaque seconde à l'écran d'arène.
- Rafraîchissement de la page pendant un match (veille, fausse manipulation, **← Retour**) :
  le temps restant est mémorisé sur la tablette (6 heures au plus). En rouvrant le même
  match, le chrono reprend au temps restant, à l'arrêt : **▶️** le relance.
- Redémarrage de l'application pendant un match : le dernier chrono sauvegardé de l'arène est
  rétabli, à l'arrêt, jamais relancé. L'écran d'arène l'affiche ; une tablette sans chrono
  mémorisé (autre tablette, page rechargée ailleurs) le reprend en rouvrant le match.

### 3.6 Fin de temps, temps supplémentaire, mort subite

| Situation                            | Sabre Laser                                             | Escrime olympique                                                                               |
| ------------------------------------ | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Temps écoulé, scores différents      | « ⏰ Temps écoulé ! » → arbitre appuie **Terminer**     | idem                                                                                            |
| Temps écoulé, **égalité**            | Bouton **Lancer 30s**                                   | **Tirage au sort** de la priorité (cadre doré sur le tireur prioritaire), puis **Lancer 1 min** |
| Fin du temps supplémentaire, égalité | **Tirage au sort** 🪙                                   | Le tireur prioritaire gagne (« Minute prioritaire : le tireur tiré gagne si aucune touche »)    |
| Les deux tireurs ≥ 10 pts            | **Mort subite Challenger** : zone C (+5) ou « CA » (+1) | —                                                                                               |

- Mort subite Challenger et temps supplémentaire peuvent se cumuler : 30 s, zone C ou
  « CA ».
- Retirer des points sous 10 annule la mort subite Challenger.
- « CA » et **Salve** se règlent dans Paramètres → Sabre Laser, séparément pour l'entraînement et
  la compétition ; en compétition, éteints par défaut.
- Mode entraînement : on peut supprimer ces mécanismes et restreindre les zones autorisées.

**Tirage au sort** : animation plein écran sur l'écran d'arène (≈ 4,5 s), puis
confirmation sur la tablette (« Vainqueur : NOM (VERT/ROUGE) ») : fin du match avec ce
vainqueur.

### 3.7 Sortie d'arène / de piste

**Sortie rouge** / **Sortie verte** : pénalise le tireur sorti.

| Arme              | Points à l'adversaire |
| ----------------- | --------------------- |
| Sabre Laser       | +3                    |
| Escrime olympique | +1                    |

La sortie est enregistrée dans le match et annoncée à l'arène si l'annonce est active.

### 3.8 Annuler

**Annuler** restaure l'état avant la dernière action (touche, sortie) : scores, historique des
fautes, état mort subite. Une action qui a donné un carton enregistré ne s'annule pas (Directoire
technique ; au serveur d'entraînement, elle s'annule). Jusqu'à **10** actions.

### 3.9 Terminer

**Terminer** → pause du chrono → fenêtre « Confirmez-vous la fin de ce match ? » avec
le score (rouge – vert).

- **Annuler** : reprise du chrono s'il tournait.
- **Confirmer** : le vainqueur est déterminé (même règle que pour les appareils de piste) :
  adversaire du tireur au carton noir, sinon meilleur score, sinon tirage au sort ou P-noir,
  sinon priorité. Le résultat est enregistré dans l'épreuve et la poule ou le tableau se met
  à jour dans l'application. Les scores hors 0 à 50 sont refusés.
- **Score refusé par l'application** (règle du score, tableau déjà tiré, tour suivant déjà
  joué, match absent de la session) : la tablette affiche le motif du refus, rien n'est
  enregistré et le match reste en cours. Le DT corrige alors au poste organisateur.
- **Match validé par erreur** : bouton **Match précédent** de la liste des matchs (dans les
  3 minutes suivant la fin, aucun combat en cours). L'application répond par un succès ou par
  le motif du refus. Ce bouton n'apparaît que si le **Mode développeur** du poste est coché
  (Paramètres → Système, décoché par défaut).
- **Sabre, tableau à 15** : à 8 touches, la tablette arrête le chrono et lance la minute de
  repos (t.39.1), puis rétablit le chrono d'avant.
- Retour automatique à la liste après 2 s.
- **Tableau** avec l'option **Signature des combattants sur tablette (tableau)** : écran
  **Signature des combattants** (deux zones de signature) avant le match suivant.

### 3.10 Barre arbitre

Visible si **Activer la gestion des arbitres** est coché dans les Propriétés de la
compétition. Affiche l'arbitre du match (par défaut l'arbitre de la poule). **Changer** →
liste des arbitres pointés ; le changement est répercuté dans l'application organisateur.

---

### 3.11 Plusieurs arbitres et leurs rôles (application organisateur)

Une poule ou un match peut avoir plusieurs arbitres, chacun avec son rôle (codes du schéma FIE) :
**P** principal, **A** assistant (deuxième arbitre), **V** vidéo (tableau seulement). Les tablettes
et l'écran d'arène affichent tous les arbitres du match, joints par « / » : le principal d'abord,
puis les assistants dans l'ordre, puis la vidéo ; aucun rôle n'est affiché.

- **Poule** (préparation des poules, onglet Poules) : bouton arbitre de la poule → cliquer les
  arbitres dans l'ordre ; le premier est **P**, les suivants **A1**, **A2**… Aucun plafond. Poule
  dédoublée : choisir la piste, puis ses arbitres (son **P**, puis ses **A**) ; un arbitre n'est que
  sur une piste.
- **Match du tableau** : bouton arbitre du match → un choix de rôle (P, A ou V) par arbitre ; un seul
  P et un seul V.
- **Tableau, en-tête de chaque tour** : bouton **Affecter les arbitres** (principal, puis assistant et vidéo selon le réglage ci-dessous) ; la case **Remplacer** (menu **Options** du tableau) réaffecte aussi les matchs qui ont déjà un arbitre ; inactif quand le tour est entièrement joué ; les postes sans arbitre disponible sont signalés.
- **Onglet Arbitres** : le principal du match se choisit dans la liste ; les autres arbitres
  s'ajoutent avec leur rôle (V pour un match de tableau seulement) et se retirent.
- **Onglet Arbitres → Assignation Automatique** : poules ayant un match à jouer, puis chaque tour
  de tableau (consolations et consolante comprises), par la même commande que ci-dessus. Un match
  choisi à la main est verrouillé et garde ses arbitres ; en poule, son principal devient celui de
  la poule.
- Un arbitre déjà posé sur la rencontre, ou un rôle déjà pris, est refusé : « Arbitre déjà posé sur
  cette rencontre, ou rôle déjà pris ».
- **Propriétés de l'épreuve → Arbitrage → Rôles des arbitres** : ce que l'affectation automatique
  pose en plus du principal. _Assistant en poules_ (un par poule, et par piste d'une poule
  dédoublée), _assistant au tableau_ et _arbitre vidéo au tableau_ « à partir du tour » (jamais,
  tout le tableau, ou 64, 32, 16, quarts, demi-finales, finale). Réglage `refereeing.roles`, écrit
  par `setRefereeingSettings` ; les anciens réglages « Arbitres max par poule / par match » ont
  disparu de l'écran.

## 4. Fin de poule et signatures

Dernier match de la poule terminé → overlay plein écran **POULE TERMINÉE** :

- **SIGNATURE** → feuille de poule (onglets _Tableau_ / _Matchs_), chaque tireur signe au
  doigt. Quand toutes les signatures sont enregistrées, la poule est verrouillée : plus de
  nouvelle signature (boutons désactivés).
- Côté application, la pastille ✍️ `x/x` de la feuille de poule ouvre la **consultation**
  des signatures (lecture seule) ; aucun accès direct à la saisie depuis l'application.
- **JOURNAL** → chronologie détaillée de l'arène.

---

## 5. Mode hors-ligne

- La page reste utilisable sans réseau.
- Chaque sauvegarde de score qui échoue est mise en attente sur la tablette. Badge 📴 et
  compteur.
- Retour du réseau : synchronisation automatique (⟳ Sync...).
- La connexion se rétablit toute seule.

---

## 6. Interfaces voisines

| Adresse              | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/arene{N}`          | Écran d'arène (TV) : score, chrono, cartons, photos, annonces, tirage au sort.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `/arene{N}/public`   | Vue spectateurs sur smartphone.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/arene{N}/overlay`  | Overlay streaming OBS/vMix (configurateur : `/overlay-config`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/arene{N}/matchs`   | Ordre des matchs de l'arène.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/arene{N}/poule`    | Feuille de poule + signatures (mot de passe de l'arène).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `/arene{N}/journal`  | Journal du match courant.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/equipe{N}/arbitre` | Tablette **équipe**. Arène Sabre Laser : compteur d'assaut plafonné (5 touches / 3 min), « Relais suivant → », cartons d'équipe « E ». Relais FIE : score cumulé, cartons de relais avec motif, **Carton P** aux deux équipes (t.124 d'août 2026, rouge P → noir P, poules comprises, jamais en Sabre Laser) ; le noir P décide la rencontre et se confirme d'abord (enregistrer le relais en cours : score = cumul des relais terminés) ; annulation d'un rouge P à l'écran seulement (Directoire technique). Saisie verrouillée quand l'appareil de piste maître fait foi. |
| `/equipe{N}`         | Écran d'arène équipe.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/poule-ocr`         | Saisie d'une feuille de poule par photo (reconnaissance de texte).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `/formateur`         | Formateurs : commentaires sur les arbitres (mot de passe dédié).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `/appel`             | Pointage tireurs/arbitres sur tablette (mot de passe obligatoire).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `/inscription`       | Pré-inscription tireur.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/kiosk`             | Affichage public (TV) : tableau, poules, classement.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `/lobby`             | Salle d'attente (page d'accueil `/`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

Appareils de piste (Favero, SG…) via le protocole Cyrano : voir [CYRANO.md](CYRANO.md).
Appareil **maître et en ligne** : l'appareil fait foi. La tablette ne peut plus ajouter ni
points ni cartons (jaune, rouge, noir, P) ; une notification l'explique. Retirer un point reste
permis pour corriger ; les cartons, eux, ne se retirent plus à la tablette. L'application refuse
aussi tout point ajouté, et tout carton ajouté ou retiré, depuis la tablette ; un carton noir refusé (appareil passé en ligne
entre-temps) est retiré et le combat continue.

Mode Club en séance : en arrivant sur la piste, la tablette demande la carte de club du
tireur A puis du tireur B (caméra ou code en clair, chaque carte peut être passée) ; bouton
**Cartes** pour recommencer. Voir [MODE_CLUB.md](MODE_CLUB.md).

---

## 7. Pour les développeurs

Protocole de l'interface, alias d'adresses, sous-pistes et détails d'implémentation :
[SAISIE_DISTANTE_TECHNIQUE.md](SAISIE_DISTANTE_TECHNIQUE.md#6-protocole-de-linterface-darbitrage-arena_control).
