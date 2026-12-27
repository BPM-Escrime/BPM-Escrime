# ADR-0056 — Les salves des combats du Mode Club sont enregistrées sur le combat

- **Statut** : Acceptée (accord de klinnex, mainteneur, sur #2522 le 2026-12-08 ; amendée le 2026-12-27 : salves et contre-attaque en compétition, accord du mainteneur en session)
- **Date** : 2026-12-02
- **Tickets** : #2522 (bouton Salve, Sabre Laser) ; complète [ADR-0031](0031-zones-de-touche-combats-club.md) et [ADR-0055](0055-zones-du-corps-par-touche.md), soumise à [ADR-0011](0011-migrations-schema-3-0.md)

## Contexte

En Sabre Laser, la tablette arbitre du serveur d'entraînement (Mode Club compris) compte les
salves de chaque tireur : action `arena_control` `salve`, compteurs `salvesA` / `salvesB` sur le
combat de l'arène, score inchangé. Le compte est gardé avec l'arène et reporté dans l'historique
de la séance d'entraînement.

Faits dans le code :

- `onClubRemoteFinish` (`src/main/clubPort.ts`) recopie score, zones de cible (ADR-0031) et zones
  du corps (ADR-0055) dans `club_bouts`, mais pas les salves : elles sont perdues à la fin d'un
  combat du Mode Club.
- La règle « une salve se compte en Sabre Laser d'entraînement, combat commencé et non terminé »
  est écrite deux fois : dans la tablette (`src/remote/js/refereeScoring.js`) et dans
  `arenaControl.ts`. Aucune n'est dans `src/shared/domain`.
- La simulation de club (#2512, `clubSimulation.ts`) tire déjà des salves pour les combats Sabre
  Laser (`salvesFor`), gardées en mémoire faute de colonne.
- La dernière migration est la 56 (ADR-0055) ; la prochaine est la 57.

## Décision

- **Migration 57** : deux colonnes nullables sur `club_bouts`, `salves_a INTEGER` et
  `salves_b INTEGER` : nombre de salves du membre A (resp. B) sur le combat. `NULL` : non
  comptées (saisie manuelle, combat antérieur, arme autre que le Sabre Laser).
- Un compte est un entier de 0 à 999 ; toute autre valeur est écartée.
- Les salves **ne modifient ni le score, ni le vainqueur, ni l'indice** : ce sont des compteurs.
- On place la règle dans `src/shared/domain/arena/salves.ts`, pure : salve permise
  (`salveAllowed`), compte suivant (`nextSalveCount`), compte normalisé (`salveCount`), salves
  d'un combat terminé (`finishedSalves`). Le serveur
  (`arenaControl.ts`) et le dépôt l'appellent ; la tablette, en JavaScript servi tel quel, garde
  sa copie, tenue égale par un test.
- Les salves de la tablette sont passées à `finishBout` par `onClubRemoteFinish` dans un champ
  optionnel `salvesA` / `salvesB`. Une saisie sans ce champ conserve les salves déjà enregistrées.
  Même chemin que les zones (ADR-0031, ADR-0055) : pas de nouvelle opération du contrat,
  `finishClubBout` (saisie manuelle) ne les écrit pas.
- **Simulation** : les combats simulés Sabre Laser écrivent leurs salves dans `salves_a` /
  `salves_b` (`clubSimulationRepo`), normalisées par `salveCount` ; autres armes : `NULL`.
- `ClubBout` expose `salvesA` / `salvesB` ; `computeMemberStats` (fonction pure) calcule
  `salves` (salves du membre) et `salveBouts` (combats où elles sont connues), pour la période
  choisie, séance comprise.
- **Entraînement** : pas de dépôt en base. Les salves restent dans l'historique de la séance
  (`TrainingMatchRecord.salvesA` / `salvesB`), par combat, avec le total de la séance
  (`sessionSalvesTotal`, même fichier du domaine).
- Sauvegardes `.bpclub` et synchronisation : copie générique des colonnes, rien à changer.
  Purge RGPD : la ligne part avec le membre, comme aujourd'hui.

## Conséquences

- La fiche d'un membre affiche ses salves sur la période (nombre et moyenne par combat compté),
  dès qu'un combat en a.
- Les combats antérieurs restent sans salves : pas de rétro-remplissage.
- Coupure réseau : la salve part sur le socket, comme les touches ; Socket.IO la garde et la
  renvoie à la reconnexion. Un rechargement de la tablette pendant la coupure la perd, comme une
  touche. La file hors-ligne (`score_save`) n'est pas étendue.

## Alternatives écartées

- **Salves dans `zones_a` / `corps_a`** (une lettre par salve) : mélange un compteur et des
  zones ; casse les statistiques par zone.
- **Événement du journal `SalveCounted`** : le journal sert les épreuves ; les combats du club
  n'y passent pas (ADR-0022).
- **Table `club_bout_salves`** (une ligne par salve, horodatée) : plus lourde (purges,
  sauvegardes, synchro) pour un besoin de comptage. Même raison que dans ADR-0031.

## Amendement 2026-12-27 — salves et contre-attaque en compétition

Accord du mainteneur en session le 2026-12-27 (« séparer en deux », « avec stockage »).

- **Réglages du poste**, Sabre Laser. La contre-attaque et la salve ont chacune deux réglages :
  entraînement (`laserCounterAttack`, `laserSalve`, Mode Club compris) et compétition
  (`laserCounterAttackCompetition`, `laserSalveCompetition`). Les réglages de compétition sont
  **éteints par défaut**. `laserCounterAttack` ne vaut plus en compétition.
- `/api/session` sert à la tablette la valeur du contexte en cours (entraînement ou compétition).
- `salveAllowed` permet la salve en entraînement, ou en compétition si
  `laserSalveCompetition` est allumé et que l'arme n'est pas connue comme autre que le Sabre Laser.
- **Migration 71** : `matches.salves_a INTEGER` et `matches.salves_b INTEGER`, nullables.
  `NULL` : non comptées.
- Écriture par `recordMatchEvents`, champ optionnel `salves`, avec les autres détails du combat :
  remplacés d'un bloc, absent = `NULL`. Rien au journal (ADR-0007). Le score n'en dépend pas.
- L'import d'un `.bpm` de compétition dans le Mode Club (ADR-0100) reprend les salves des membres.
- Format équipes (`teamReferee.html`) : pas de salve.
