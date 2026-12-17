# ADR-0094 — Les cartons des combats du Mode Club sont enregistrés sur le combat

- **Statut** : Acceptée (accord de l'utilisateur en session, 2026-12-17)
- **Date** : 2026-12-17
- **Tickets** : signalement « on ne voit pas les cartons dans les statistiques du Mode Club » ; complète [ADR-0031](0031-zones-de-touche-combats-club.md), [ADR-0055](0055-zones-du-corps-par-touche.md) et [ADR-0056](0056-salves-combats-club.md), soumise à [ADR-0011](0011-migrations-schema-3-0.md)

## Contexte

La tablette arbitre du serveur d'entraînement (Mode Club compris) donne des cartons : action
`arena_control` `add_card`, listes `cardsA` / `cardsB` gardées avec l'arène (`arenaCards`), valeurs
`white`, `yellow`, `red`, `black` et cartons de passivité `p-yellow`, `p-red`, `p-black`.

Faits dans le code :

- `finishArenaMatch` (`src/main/remote/matchFinish.ts`) pose dans l'historique d'entraînement
  score, zones et salves, mais pas les cartons : ils sont perdus à la fin du combat.
- `onClubRemoteFinish` (`src/main/clubPort.ts`) ne peut donc pas les transmettre à `club_bouts`,
  qui n'a aucune colonne carton. Les statistiques (`computeMemberStats`) n'en ont pas la donnée.
- La dernière migration est la 63 (ADR-0086) ; la prochaine est la 64.

## Décision

- **Migration 64** : deux colonnes nullables sur `club_bouts`, `cards_a TEXT` et `cards_b TEXT` :
  cartons reçus par le membre A (resp. B), dans l'ordre, une lettre par carton. `NULL` : inconnus
  (saisie manuelle, combat antérieur, arme ou mode sans tablette) ; chaîne vide : aucun carton.
- **Alphabet fermé**, cinq codes : `B` blanc, `J` jaune, `R` rouge, `N` noir, `P` carton de
  passivité (toute couleur). Toute autre lettre est écartée. Au plus 50 lettres par côté.
- Les cartons sont des **compteurs** : ils ne modifient ni le score, ni le vainqueur, ni l'indice.
  Le retrait d'un tireur par carton noir ne concerne pas les combats libres du club.
- On place la règle dans `src/shared/domain/club/boutCards.ts`, pure : code d'un type de carton
  (`cardCode`), chaîne d'une liste (`boutCardsString`), chaîne normalisée (`normalizeCards`),
  cumul par code (`addCards`).
- Les cartons de la tablette sont ajoutés à l'historique d'entraînement par `finishArenaMatch`
  (`cards: { cardsA, cardsB }`), puis passés à `finishBout` par `onClubRemoteFinish` dans un champ
  optionnel `cardsA` / `cardsB`. Une saisie sans ce champ conserve les cartons déjà enregistrés.
  Même chemin que les zones et les salves : pas de nouvelle opération du contrat, `finishClubBout`
  (saisie manuelle) ne les écrit pas. Toutes les armes.
- **Simulation** : les combats simulés écrivent `NULL` (pas de carton tiré).
- `ClubBout` expose `cardsA` / `cardsB` ; `computeMemberStats` (fonction pure) calcule `cards`
  (nombre de cartons du membre par code) et `cardBouts` (combats où ils sont connus), pour la
  période choisie.
- **Interface** : la fiche d'un membre affiche ses cartons sur la période, par couleur, dès qu'un
  combat les a comptés.
- **Entraînement** : pas de dépôt en base ; les cartons restent dans l'historique de la séance.
- Sauvegardes `.bpclub` et synchronisation : copie générique des colonnes, rien à changer.
  Purge RGPD : la ligne part avec le membre, comme aujourd'hui.

## Conséquences

- Les combats antérieurs restent sans cartons : pas de rétro-remplissage.
- Un carton donné puis annulé sur la tablette n'est pas compté : la liste de l'arène fait foi à la
  fin du combat.
- Coupure réseau : même limite que les touches et les salves (ADR-0056).

## Alternatives écartées

- **Événement du journal `CardGiven`** : le journal sert les épreuves ; les combats du club n'y
  passent pas (ADR-0022).
- **Table `club_bout_cards`** (une ligne par carton, horodatée) : plus lourde (purges,
  sauvegardes, synchro) pour un besoin de comptage. Même raison que dans ADR-0031.
- **Cartons dans `zones_a` / `corps_a`** : mélange des alphabets, casse les statistiques par zone.
