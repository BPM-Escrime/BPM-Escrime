# ADR-0104 — Les cartons des matchs individuels passent par le moteur

- **Statut** : Acceptée (2026-12-22) ; amendée le 2026-12-22 (noir de fin de match avec `score` ; type envoyé par la tablette sans motif ; validé par le mainteneur) ; amendée le 2026-12-23 (§ 6 : plus de clé étrangère vers `matches` ; § 4 : noir en barrage sans score ; validé par le mainteneur) ; amendée le 2026-12-25 (§§ 1, 8 : l'arbitre corrige un carton mis par erreur ; validé par le mainteneur) ; amendée le 2026-12-26 (§§ 1, 8 : réglage du poste, Sabre Laser seulement ; validé par le mainteneur) ; amendée le 2026-12-26 (§ 8 : correction activée par défaut ; demandée par le mainteneur) ; amendée le 2026-12-26 (§§ 1, 8 : réglage global dans Paramètres → Arbitrage, toutes armes, carton P de nouveau annulable à la tablette comme validé le 2026-12-25 ; validé par le mainteneur) ; amendée le 2026-12-27 (§ 7 : `recordMatchEvents` porte aussi les salves ; validé par le mainteneur)
- **Date** : 2026-12-22
- **Tickets** : #2187 ; suite annoncée par l'[ADR-0028](0028-cartons-equipe-moteur.md) (question 7)

## Contexte

Les cartons d'équipe et de relais sont des faits du journal (ADR-0028). Ceux des matchs
individuels ne le sont pas : à la fin d'un match, `matchFinish.ts` les envoie à
`recordMatchEvents` avec le motif `unknown`, le groupe 1 et 0 point. L'escalade est perdue et la
feuille ne porte pas le groupe, obligatoire d'après le t.163.

## Décision

1. **Commandes** ([ADR-0008](0008-nommage-contrat.md)), droit `score:write_pool` ou
   `score:write_tableau` ou `score:write_sabre_laser` selon le match ([ADR-0029](0029-multi-poste-roles-bail.md)), outils MCP
   `give_match_card` et `cancel_match_card` :
   - `giveMatchCard { competitionId, matchId, side: 'A' | 'B', reason?, type?, score?, dryRun?,
expectedRevision?, commandId? }` : exactement un de `reason` (type calculé par
     `determineCardType` sur les cartons du tireur dans le match) ou `type` _(amendé le
     2026-12-22, remplace « appareil de piste, sans motif, ou carton P »)_ (sans motif connu :
     appareil, tablette, noir de fin de match ; ou carton P) ;
   - `cancelMatchCard`, à l'écran et par MCP ; à la tablette pour le dernier carton, si le
     réglage l'autorise (§ 8) _(Amendé le 2026-12-25, remplace « écran et MCP seulement » ;
     le 2026-12-26, ajout puis retrait de « Sabre Laser »)_ ; un noir s'annule par `reinstateFencer`
     (ADR-0028 § 4).
     _(Amendé le 2026-12-22, ajout)_ `score { scoreA, scoreB }` : carton noir de fin de match (§ 4).
2. **Journal** : `MatchCardGiven { matchId, fencerId, cardId, type, reason | null }` et
   `MatchCardCancelled { matchId, cardId }`. Groupe, points et exclusion se recalculent.
3. **Score** : aucun effet automatique (ADR-0028 § 3).
4. **Carton noir** : dans la même transaction, retrait du tireur
   ([ADR-0016](0016-retrait-reintegration-tireur.md), `reason: 'exclusion'`, `blackCard: true`).
   Le sort de ses résultats suit les règles de classement existantes, inchangées ; les points des
   adversaires ne sont conservés que dans un Tour Quest avec `questExcludedKeepsPoints`
   ([ADR-0052](0052-quest-exclu-points-adversaires.md)).
   _(Amendé le 2026-12-22, ajout)_ En fin de match, la tablette et l'appareil donnent le noir avec
   le score du moment (`score`). Le moteur écrit ce score avec la mention exclusion (`recordScore`,
   statut `exclusion`, `blackCard`) et le carton dans la même transaction. Un tireur déjà retiré
   garde alors son retrait ; le carton et le score sont enregistrés.
   _(Amendé le 2026-12-23, ajout)_ Match de barrage : il n'accepte pas d'exclusion
   ([ADR-0049](0049-barrage-ex-aequo.md)). `giveMatchCard` y enregistre le carton noir et
   retire le tireur **sans écrire de score**, même si `score` est fourni. Le DT relance le barrage
   comme le prévoit l'ADR-0049, inchangée.
5. **Cartons P** : règles de l'[ADR-0028](0028-cartons-equipe-moteur.md) § 5 bis (élimination
   directe, escrime olympique). Ils passent par `giveMatchCard` avec `type`, refusé sur un match
   de poule ou hors escrime olympique.
6. **Stockage** : table `match_cards`. Migration : `reason` et `card_group` deviennent
   facultatifs (carton d'appareil sans motif, affiché « groupe à compléter »). Les lignes
   existantes restent telles quelles, sans événement fabriqué.
   _(Amendé le 2026-12-23, ajout)_ La migration retire aussi la clé étrangère de `match_cards`
   vers `matches` : les matchs des tableaux de classement, de la consolante et de barrage ne
   vivent que dans l'état de session. Leurs cartons sont enregistrés sous l'identifiant
   `<competitionId>-<matchId>`, et la commande trouve leurs tireurs dans l'état de session. La
   suppression en cascade devient une purge explicite dans le code (matchs, poules, phases,
   tireurs, copie d'une seule épreuve).
7. **Chemins** : écran, tablette (`source: 'tablet'`), appareils (`cyrano`, `opp2`, par
   différence des compteurs) et MCP appellent les mêmes commandes, au moment du carton.
   _(Amendé le 2026-12-22, remplace « au moment du carton » pour le noir de fin de match de la
   tablette et de l'appareil)_ Celui-ci part avec le score (§ 4).
   `recordMatchEvents` ne porte plus que touches, sorties, salves et chrono.
   _(Amendé le 2026-12-27, remplace « touches, sorties et chrono » : salves du Sabre Laser,
   ADR-0056)_
   `replaceSimulatedMatchEvents` et l'entraînement ne changent pas.

8. **Correction par l'arbitre** _(amendé le 2026-12-25, ajout ; remplace « `cancelMatchCard`,
   écran et MCP seulement » du § 1)_ : réglage du poste « L'arbitre peut corriger un carton »
   (`cardCorrection`, Paramètres → Arbitrage), **activé par défaut** _(amendé le 2026-12-26, remplace « désactivé par défaut »)_, pour **toutes les armes** et
   toutes les saisies distantes _(amendé le 2026-12-26, remplace « `laserCardCorrection`,
   Paramètres → Sabre Laser […] Sabre Laser seulement » et « En épée, fleuret et sabre, la tablette
   n'annule pas. Il n'y a pas de carton P en Sabre Laser »)_. Activé, un appui long sur un bouton de
   carton de la tablette, confirmé, annule le **dernier** carton du tireur par `cancelMatchCard`
   (`source: 'tablet'`), match non terminé seulement. Carton P : les deux cartons P de la paire
   sont annulés _(amendé le 2026-12-26, remplace « Un carton P ne s'annule pas à la
   tablette »)_. La tablette retire les points que le carton avait donnés, après l'accord du
   serveur. Restent au Directoire technique : match terminé, carton plus ancien _(amendé le
   2026-12-26, retrait de « carton P, autres armes »)_. Le carton noir
   n'est pas concerné par ce geste : son annulation est inchangée (`reinstateFencer`,
   [ADR-0016](0016-retrait-reintegration-tireur.md), y compris depuis la liste des cartons noirs
   de la tablette en poule, sans le réglage). Appareil de piste maître : annulation refusée sur la tablette, comme le
   carton. Les appareils de piste n'annulent jamais. Le journal garde `MatchCardCancelled`. Le
   réglage est vérifié par le serveur distant ; « dernier carton » et carton noir, par le moteur.

## Questions tranchées (le 2026-12-22, choix recommandés retenus)

1. **Tablette** : _(amendé le 2026-12-22, remplace « elle envoie le motif avec chaque carton »)_
   elle envoie le motif quand elle en a un (évolution de `arena_control`). Sans motif (annonce
   désactivée, sélecteur fermé, Sabre Laser dont les motifs de tablette n'ont pas de code), elle
   envoie le type : carton « groupe à compléter ».
2. **Groupe à compléter** : pas de commande dédiée ; annuler le carton puis le redonner avec son
   motif.
3. **Escalade** : limitée au match (t.159).

## Amendements

ADR-0028 § 5 bis (carton P individuel) et ADR-0016 (chemins du carton noir), amendées dans la
même PR, validés par le mainteneur le 2026-12-22.

## Conséquences

- Le journal grossit d'un événement par carton ; les cartons survivent à un rejeu.
- Une migration et un changement du protocole de la tablette.
- Lots : domaine ; commandes, journal et migration ; écran ; tablette et appareils.

## Alternatives écartées

- **Garder `recordMatchEvents` et y ajouter motif et groupe** : le carton resterait hors journal,
  écrit à la fin du match seulement, avec une escalade calculée par le client.
- **Une seule commande avec les cartons d'équipe** : entrées et règles différentes (ADR-0028 § 1).
