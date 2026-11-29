# RGPD : référence technique

> Guide pour les responsables de club et organisateurs : [RGPD.md](RGPD.md) (finalités, droits
> des personnes, conservation, modèle de mention). Cette page garde les tables SQL, les
> chemins de code, les formats et les opérations du contrat. Ce n'est pas un avis juridique.

Issue #1882. Tout est stocké **en local**, dans `<userData>/bellepoule.db` (SQLite). Aucune
télémétrie.

## 1. Données traitées et tables

| Où | Tables |
|---|---|
| Compétitions | `fencers`, `pool_stats` (colonne) |
| Résultats | `matches`, `match_touches`, `match_cards`, `match_arena_exits`, `fencer_abandons`, `season_results`, `bracket_nodes`, `team_*` |
| Signatures | `pool_signatures`, `de_match_signatures` |
| Instantanés | `session_state`, `arena_state` |
| Arbitres | `referees`, `event_day_referees`, `referee_comments`, `score_audit_log` |
| Mode Club | `club_members`, `club_attendance`, `club_bouts` |
| Mode Club – maîtres d'armes | `club_coaches`, `club_session_coaches` (hors recherche RGPD : rectification / effacement depuis l'onglet Maîtres d'armes) |

## 2. Droits des personnes

- Export JSON : lignes brutes de toutes les tables qui référencent la personne
  (`format: bellepoule-modern/personal-data`).
- Anonymisation : instantanés JSON réécrits.
- Équipes (entrée en binômes, ADR-0043) : le tireur-équipe porte les noms, sexes et dates de
  naissance de ses membres (`fencers.members`). L'export de la personne les contient,
  l'anonymisation les efface (avec la composition de l'ancien mode rapières de l'état de
  session), l'effacement supprime la fiche avec ses membres, et la recherche trouve l'équipe par
  le nom d'un membre.
- Après chaque anonymisation, effacement ou purge, la base est compactée (WAL vidé, `VACUUM`)
  et `secure_delete` est actif : aucune donnée effacée ne reste lisible dans `bellepoule.db`
  ni dans une sauvegarde (**Enregistrer sous**, archive `.bpm`).
- Écrasement d'un fichier de zéros avant suppression (`shredFile`, `src/database/encryption.ts`),
  au mieux : sur support SSD, la couche flash peut conserver des copies hors de portée de
  l'application.
- Refus `competition_open` tant qu'une compétition de la personne est ouverte ou servie aux
  tablettes : son état en mémoire réécrirait les noms. La purge par durée de conservation
  ignore de même une compétition ouverte.

## 3. Durée de conservation

- Une compétition anonymisée est marquée (`competitions.anonymized_at`) et sort de la liste.
- Réglages stockés dans `<userData>/privacy-settings.json`.

## 4. Exposition réseau

**Noms sur le réseau** : toutes les réponses REST et tous les paquets Socket.IO du serveur
distant (écrans, `public.html`, overlay, résultats, kiosque, tablettes) passent par
`src/main/remote/publicDto.ts`.

Noms concernés : prénom / nom des tireurs, noms composés (`fencerAName`, `refereeName`,
`fencerName`, `opponentName`, `opponent`…) et clé `name` des objets personne (`referee`,
`fencer`, `fencerA` / `fencerB`, listes `referees` / `fencers`), dont le programme public
`/api/public/fencers/:id/schedule`. Le serveur ne reprend jamais un nom abrégé renvoyé par une
tablette : à la sélection d'un match, tireurs et arbitre viennent de la session.

Toujours retirés, quel que soit le réglage : date de naissance, licence, IP des tablettes,
photo (sauf affichage des photos activé pour la session). Appliqué à chaud.

**Recherche de lieu** : le texte tapé dans un champ « Lieu » (création de compétition, feuille
de route) part du poste vers `photon.komoot.io`, puis `data.geopf.fr` (IGN) en secours
([ADR-0026](adr/0026-recherche-de-lieu.md)). Ni nom de personne, ni donnée de l'épreuve.

## 5. Suppression d'une compétition

Supprimer une compétition efface toutes ses lignes : tireurs, poules, matchs de poule et de
tableau, touches, cartons, signatures, équipes, instantanés de session et d'arène, journal
des tablettes. Seuls les résultats déjà versés au **classement saisonnier** (`season_results`)
sont conservés ; la purge par durée de conservation (mode suppression) les efface aussi.

## 6. Archives `.bpm` chiffrées

- AES-256-GCM, clé dérivée par scrypt (N = 2^15, r = 8, p = 1), sel et IV aléatoires,
  en-tête authentifié (`src/main/bpmCrypto.ts`) ; mot de passe de 8 caractères minimum ;
- ouverture : **Fichier → Ouvrir** (ou « Ouvrir » de l'accueil) détecte une archive chiffrée ;
  l'ouverture passe par le contrat (`openCompetitionFile`, contenu + mot de passe, refus
  `password_required` / `wrong_password`) ;
- export par le contrat (`getEncryptedCompetitionFile`) : le main chiffre en mémoire et rend le
  contenu chiffré, enregistré par l'écran ; le mot de passe n'est ni journalisé ni logué ;
- la copie en clair intermédiaire est créée sous `userData` puis supprimée : le dossier choisi
  (éventuellement synchronisé) ne reçoit que le fichier chiffré.

## 7. Information et consentement

- `register.html` (inscription distante) : mention d'information sous le formulaire ; case
  de **consentement photo** obligatoire pour envoyer un selfie (refus côté serveur sinon).

## 8. Chiffrement au repos (SQLCipher)

`bellepoule.db` est chiffrée (SQLCipher 4, AES-256) dès le premier lancement ; une base en clair
existante est migrée en place au démarrage. La clé (256 bits aléatoires) est stockée dans
`<userData>/db-key.bin`, chiffrée par le trousseau du système (Keychain, DPAPI, libsecret) ;
elle n'est jamais écrite en clair. Limites :

- si le trousseau n'est pas disponible (Linux sans gestionnaire de secrets), la base reste
  **en clair** et un avertissement est journalisé ;
- la clé est liée au compte système : une copie du dossier `userData` sur un autre poste ou
  après réinitialisation du trousseau rend la base **illisible** (l'application refuse de
  l'ouvrir et n'écrase rien). Transporter les données via les archives `.bpm` chiffrées ;
- les fichiers **exportés** restent en clair : **Enregistrer sous**, exports PDF/CSV/XML,
  `.bpm` non chiffré, et **sauvegardes automatiques** (dossier de sauvegarde, cf. réglages) ;
- **Fichier → Ouvrir** d'un fichier externe l'ouvre dans son format (en clair s'il l'est) ;
- l'effacement des anciennes versions de la base repose sur `secure_delete` et un écrasement
  du fichier (`shredFile`, `src/database/encryption.ts`) : sur support SSD, la couche flash peut
  conserver des copies hors de portée de l'application. Mesure compensatoire : chiffrement du
  disque.

## 9. Code

| Fichier | Rôle |
|---|---|
| `src/database/encryption.ts` | Chiffrement SQLCipher : ouverture, migration d'une base en clair, écrasement |
| `src/main/dbKey.ts` | Clé de la base, stockée chiffrée par safeStorage (`db-key.bin`) |
| `src/database/repos/privacyRepo.ts` | Recherche, export, anonymisation, effacement, conservation, purge d'une compétition |
| `src/main/engine/commands/privacy.ts` | Opérations du contrat (ADR-0022) : `listPrivacyPersons`, `getPersonData`, `anonymizePerson`, `erasePerson`, `getPrivacySettings`, `updatePrivacySettings`, `listRetentionCandidates`, `applyRetention` ; refus `competition_open` |
| `src/main/ipc/privacyHandlers.ts` | Purge automatique au démarrage ; archive chiffrée choisie par Fichier → Ouvrir envoyée à l'écran (plus aucun canal `privacy:*`) |
| `src/main/engine/commands/dataFiles.ts` | Archives `.bpm` chiffrées par le contrat (`getEncryptedCompetitionFile`, `openCompetitionFile`, ADR-0021) |
| `src/main/privacySettings.ts` | Réglages `<userData>/privacy-settings.json` |
| `src/main/remote/publicDto.ts` | Filtrage et abréviation des noms sur le réseau |
| `src/main/bpmCrypto.ts` | Archives `.bpm` chiffrées |
| `src/renderer/components/PrivacySettingsSection.tsx` | Paramètres → Confidentialité |
| `src/renderer/components/PrivacyPrompts.tsx` | Rappel de conservation |
| `src/renderer/components/EncryptedBpmPrompt.tsx` | Mot de passe d'une archive chiffrée (`useCompetitionFileOpen`) |
| `src/shared/utils/personalDataPdf.ts` | Export PDF par personne |
