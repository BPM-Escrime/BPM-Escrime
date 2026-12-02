# Mode Club : référence technique

> Guide d'usage : [MODE_CLUB.md](MODE_CLUB.md) (mode d'emploi). Exemples d'exercices : [EXERCICES_CLUB.md](EXERCICES_CLUB.md).
> Cette page garde les chemins de code, tables SQL, migrations, noms d'opérations du contrat
> et formats de fichiers. Les numéros de section suivent ceux du guide.

> Issue #1872. Vie du club hors compétition : membres pré-enregistrés, séances libres,
> combats enchaînés sur les pistes, statistiques par tireur sur séance / mois / trimestre /
> saison. Plusieurs clubs possibles. Données dans `bellepoule.db` (migrations 25 à 34),
> conservées d'une saison à l'autre.

## 1. Club de démonstration (#2512)

- Commande du contrat `simulateClubSeason` (`club:write`, entrée `contractClubSimulation.ts`,
  sortie `ClubSimulationResult`) : crée un club à part, aucune migration ; supprimer le club
  (`deleteClub`) efface la démo.
- Tirage pur : `src/shared/domain/clubSimulation/clubSimulation.ts` (`planClubSimulation`,
  hasard injecté, `createSeededRandom(seed)` ; graine renvoyée, rejouable).
- Écriture en une transaction : `src/main/engine/commands/clubSimulation.ts` ; club, membres et
  matériel par les dépôts ordinaires, séances closes (bilan `club_sessions.feedback`), présences
  (remarques `club_attendance.feedback`), combats et prêts datés du passé
  par `src/database/repos/clubSimulationRepo.ts`.
- Écran : `ClubSimulationModal.tsx`, bouton du choix des clubs (`ClubPicker.tsx`).

## 2. Membres

- **Catégorie d'âge** calculée pour la saison en cours : `src/shared/utils/clubAge.ts`.
- Import / export de la liste des membres : `src/shared/utils/clubMembersIO.ts`.
- Carte de membre : QR `BPC1:M:<code>` et code en clair (10 hexadécimaux), code régénérable
  (l'ancien devient invalide). QR des pistes : `BPC1:A:<n>` (2 par A4).

## 3. Séances

Statuts d'une séance (`club_sessions`) :

| Statut    | Sens                                                           |
| --------- | -------------------------------------------------------------- |
| `planned` | Préparée à l'avance, démarrée plus tard (**Démarrer**).        |
| `open`    | En cours ; plusieurs possibles, fermée sur décision explicite. |
| `closed`  | Terminée ; combats non terminés annulés. Réouverture possible. |

- Génération sur jours d'ouverture et fermeture : API `generateClubSessions`,
  `cancelPlannedClubSessions` (contrat d'API, ADR-0022). Code : `ClubRepo.generateSessions` /
  `deletePlannedInPeriods`, `weekdayDates` (`clubAge.ts`), `ClubScheduleModal.tsx`.
- Séances ouvertes en parallèle : la saisie distante suit la séance affichée
  (`clubSessionSwitch.ts`).
- Menu des séances : `ClubSessionMenu.tsx`.

## 4. Pistes et combats

- Combat enregistré (`club_bouts`) : séance, piste, tireurs, scores, vainqueur, durée,
  mode de saisie (`master`, `referee`, `self`), horodatage.

### Saisie distante en séance

- **Lobby des pistes** : `/entrainement-lobby` (même lobby que le mode entraînement).
- **Cartes sur la tablette** : `src/remote/js/refereeClubCards.js`. Combat déjà sur la piste
  (scanné ou lancé depuis le poste, `arenaHasMatch`) → vue arbitre directe. Identification par
  caméra arrière si contexte sécurisé (`BarcodeDetector`, sinon `jsQR` servi en `/js/jsQR.js`)
  ou code en clair saisi. Un combat prévu non commencé sur la piste est annulé quand deux cartes
  sont reconnues.
- API : `GET /api/club/identify?arena=N` (scan proposé ? nom du club, `hasMatch`), `POST /api/club/identify`
  `{ arena, codeA, codeB }` (codes `null` = passés ; limite de débit de la saisie des scores).
  Erreurs : `no_session`, `no_arena`, `busy`, `unknown_card` (+ `side`), `same_member`.
  La séance est reliée par `club.linkRemote(sessionId)` ; fermer la séance la délie.
- Transport : serveur du mode entraînement en HTTPS, interface réseau mémorisée et partagée
  avec le mode entraînement.

## 5. Statistiques

- Sabre Laser : zones relevées par la tablette arbitre seulement (`club_bouts.zones_a` /
  `zones_b`, [ADR-0031](adr/0031-zones-de-touche-combats-club.md)) ; saisie manuelle et combats
  antérieurs : pas de zones.
- Zones du corps, toute arme : `club_bouts.corps_a` / `corps_b` (migration 56,
  [ADR-0055](adr/0055-zones-du-corps-par-touche.md)), une lettre par touche portée par A / B,
  alphabet fermé `B` bras, `A` avant-bras, `M` main, `J` jambe, `C` cuisse, `P` pied, `T` tête,
  `R` tronc ; au plus 200 par côté, autre lettre écartée (`src/shared/domain/club/bodyZones.ts`).
  `NULL` : zones inconnues. Ne pas confondre avec `zones_a` (cible du Sabre Laser, A / B / C).
  Saisie : mode « zones du corps » de la tablette arbitre (entraînement et Mode Club), passé à
  `finishClubBout` en `corpsA` / `corpsB` ; sans ce champ, les zones enregistrées restent.
  Compteurs seulement : ni score, ni vainqueur, ni indice. `computeMemberStats`
  (`src/shared/domain/club/clubStats.ts`) calcule `corpsScored` / `corpsReceived` ; la fiche du
  membre les affiche par période.

## 6. Bibliothèque d'exercices

### Format du fichier d'import

Le fichier d'import est un tableau de fiches. Seul le champ `title` est obligatoire ; les
autres sont facultatifs. `minutes` est un nombre entier, `ageCategories` et `weapons` sont des
listes de codes (`U9` … `V4`, `SENIOR` ; `F`, `E`, `S`, `L`, `A`).

```json
[
  {
    "title": "Attaque simple et retour en garde",
    "category": "technique",
    "minutes": 15,
    "details": "Démonstration, attaque à vide, plastron fixe, attaque sur signal.",
    "images": [],
    "ageCategories": ["U13", "U15", "U17"],
    "weapons": ["F"]
  },
  {
    "title": "Déplacements et rythme",
    "category": "warmup",
    "minutes": 10,
    "details": "Pas avant / arrière, fente, retour en garde, jeu du signal.",
    "images": [],
    "ageCategories": [],
    "weapons": []
  }
]
```

Familles acceptées pour `category` : `warmup`, `technique`, `tactics`, `bouts`, `physical`,
`cooldown`, `other`. Un titre et une famille déjà présents sont ignorés à l'import.

## 7. Inventaire

Quantité d'une fiche : champ `quantity`.

Dépôt : `src/database/repos/clubInventoryRepo.ts` (tables `club_items`, `club_loans`, migration 34).
Catégories : table `club_item_categories` (migration 35), clé d'affectation `custom:<id>`.
Marques : table `club_item_brands` ; verrou : colonne `clubs.inventory_locked` (migration 36).
Règles pures (validation, retards, garanties, synthèse, CSV) : `src/shared/utils/clubInventory.ts`.
Interface : `src/renderer/components/club/ClubInventoryPanel.tsx`, `ClubItemEditor.tsx`,
`ClubLoanModal.tsx`. API IPC : `club.listItems`, `createItem`, `updateItem`, `deleteItem`,
`listLoans`, `lendItem`, `returnLoan`, `deleteLoan`.

## 8. Sauvegarde et changement d'ordinateur

- Synchronisation vers un dossier : fichier `<dossier>/<club>-<id>.bpclub` ; réglages par poste :
  `<userData>/club-sync.json`.

## 9. Code

| Élément                 | Fichier                                                                                                                                                                                                                                                   |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Types, contrat d'API    | `src/shared/types/club.ts`, `src/shared/api/contractClub.ts` (ADR-0022), `src/renderer/api/clubApi.ts`                                                                                                                                                    |
| Dépôt SQLite            | `src/database/repos/clubRepo.ts` (tables `clubs`, `club_members`, `club_coaches`, `club_sessions`, `club_session_coaches`, `club_attendance`, `club_bouts`, `club_exercises`)                                                                             |
| Commandes et requêtes   | `src/main/engine/commands/club.ts`, `clubStation.ts` (port `ctx.club` : `src/main/clubPort.ts`) ; photos ZIP et .bpclub en contenu par le contrat : `src/main/engine/commands/dataFiles.ts` (`importClubPhotos`, `getClubBackupFile`, `importClubBackup`) |
| Saisie distante         | `src/main/remote/clubArena.ts`, `src/main/remote/routes/clubRoutes.ts`, `src/remote/js/refereeClubCards.js`                                                                                                                                               |
| Utilitaires             | `src/shared/utils/club*.ts` (âge, QR, import, plan, partage, stats, scan)                                                                                                                                                                                 |
| PDF                     | `src/shared/utils/pdfExport/clubCardsPdf.ts`, `clubPlanPdf.ts`                                                                                                                                                                                            |
| Inventaire              | `src/database/repos/clubInventoryRepo.ts`, `src/shared/utils/clubInventory.ts`, `src/renderer/components/club/ClubInventoryPanel.tsx` (tables `club_items`, `club_loans`)                                                                                 |
| Synchronisation dossier | `src/main/clubSync.ts` (décision pure `decideSync`, service), `src/main/clubPort.ts` (opérations `enableClubSync`, `syncClubNow`…), `src/renderer/components/club/ClubSyncModal.tsx`                                                                      |
| Sauvegarde              | `src/database/repos/clubBackupRepo.ts`, `src/main/clubBackupFile.ts`, `src/renderer/components/club/clubBackup.ts` (contrat `getClubBackupFile`, `importClubBackup`)                                                                                      |
| Interface               | `src/renderer/components/club/`                                                                                                                                                                                                                           |

## Compléments (#1872, retours de séance)

- **Armes des exercices** : `club_exercises.weapons` (migration 40). Liste de codes `E` épée, `F` fleuret, `S` sabre, `L` sabre laser, `A` escrime artistique ; vide = toutes armes. Filtre dans la bibliothèque et le sélecteur d'exercices.
- **Nouveau membre** : fenêtre de création (nom, prénom, licence, date de naissance, latéralité, catégorie d'âge saisie seulement sans date de naissance).
- **Séances passées** : suppression possible (efface aussi les combats de la séance, après confirmation).
- **Contrat de prêt** : bouton « Imprimer le contrat de prêt » sur chaque prêt (`src/shared/utils/clubLoanContract.ts`), zones de signature prêteur / emprunteur.
- **Facture PDF** : import sur la fiche matériel, stocké en data URL dans `club_items.invoice_pdf` (migration 41), 5 Mo maximum.
- **Cartes activables** : les cases à cocher du Mode Club et de la journée multi-épreuves sont des boutons à bascule (`src/renderer/components/common/ToggleChip.tsx`, `aria-pressed`), bleus quand sélectionnés.
- **Mise en page** : « + Nouveau membre » et « Ajouter » (maîtres d'armes) à droite du titre de carte ; libellé « Nombre de pistes » au-dessus du champ ; préparation de séance : répétition sous l'arme et l'intitulé.
