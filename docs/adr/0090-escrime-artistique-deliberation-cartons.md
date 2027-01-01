# ADR-0090 — Escrime artistique : délibération, cartons et réouverture (signalements, incidents, décision de l'autorité)

- **Statut** : Acceptée (2026-12-17, validation déléguée par le mainteneur : « j'autorise la validation d'ADR », message du 2026-12-17 qui lance l'épique #2302 ; lot demandé par le mainteneur : « Continue avec la délibération et les cartons ») ; amendée le 2026-12-18 par l'[ADR-0098](0098-escrime-artistique-saisie-distante-juges.md) (§ 10 : le président du jury connecté par code voit la délibération et tranche les incidents, validation finale et réouverture restant à la Direction ; validée par le mainteneur : « Valide, puis code + merge », réponse du 2026-12-18 au texte de l'amendement du président sur téléphone) ; amendée le 2026-12-17 par l'[ADR-0097](0097-escrime-artistique-comptes-juges.md) (§ 8, § 10 et Limite des Conséquences : vues restreintes d'un compte du réseau ; validée par le mainteneur : « ADR autorisé ») ; amendée le 2026-12-29 (§ 4 : catalogue du sabre laser artistique /20, [ADR-0124](0124-sl-artistique-elements-annonces.md) ; validée par le mainteneur : « Oui continue ») ; amendée le 2026-12-30 (§ 4 : les pénalités de durée ne restent au chronométrage que pour les profils chronométrés, le sabre laser artistique /20 les porte à son catalogue ; validée par le mainteneur : « Oui continue », en réponse à la phrase avant/après) ; amendée le 2026-12-31 (§ 4 : un `RulesProfile` porte son catalogue, [ADR-0125](0125-reglements-artistiques-generiques.md), #3081, amendement A9 ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR », message du 2026-12-31) ; amendée le 2026-12-31 (§ 4 : montant d'une pénalité à formule fixé par le moteur, [ADR-0125](0125-reglements-artistiques-generiques.md) § 6 ; demandée par l'utilisateur : « oui, code la notation Kata et Chorégraphie r2 » ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR ») ; amendée le 2026-12-31 (§ 2, § 3 et § 4 : cellule d'un Kata, seuil et échelle des points, [ADR-0125](0125-reglements-artistiques-generiques.md) § 6 ; demandée par l'utilisateur : « oui, code la notation Kata et Chorégraphie r2 » ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR ») ; amendée le 2027-01-01 (§ 8 : président qui ne note pas, [ADR-0127](0127-conduite-epreuve-artistique.md) § 8, amendement B7, lot C8 ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-01 (§ 8 : président qui ne note pas, tous les bulletins du juge clos et note finale masquée ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-01 (§§ 2, 3, 5, 6, 9 et Conséquences : vote collégial, [ADR-0127](0127-conduite-epreuve-artistique.md) § 11, amendement B8, lot C9 ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-01 (§ 6 et Conséquences : vote refusé sur une prestation close, voix portées par le poste local ; validée par l'utilisateur : « Valide les cinq ») ; amendée le 2027-01-01 (§ 8 et Conséquences : décompte d'un vote, nombre d'événements ; validée par l'utilisateur : « Valide »)
- **Date** : 2026-12-17
- **Tickets** : EA-11 #2314 (délibération et cartons) ; épique #2302 ; s'appuie sur [ADR-0087](0087-escrime-artistique-domaine-profils.md) (pénalités = décisions validées), [ADR-0088](0088-escrime-artistique-journal-contrat.md) (journal, contrat), [ADR-0007](0007-format-evenement.md), [ADR-0009](0009-codes-erreur.md), [ADR-0054](0054-amendement-0029-rbac-granulaire.md)

## Contexte

Les juges signalent des cartons pendant la prestation ; la pénalité n'existe qu'après décision. En
laser (Livret 4) une pénalité n'est retenue que si la majorité des juges l'a signalée ; en classique
(issue #2314) le seuil est de la moitié des juges, et deux couleurs différentes donnent la sanction
la plus basse. Le barème des motifs classiques n'est pas confirmé.

## Décision

1. **Signalement ≠ pénalité** : un signalement (`ArtisticPenaltyReported`) ne déduit aucun point.
   Seule une décision d'incident acceptée (`ArtisticIncidentDecided`) ajoute une pénalité validée
   (ADR-0087), d'identifiant `inc:…` égal à l'identifiant de l'incident : une nouvelle décision
   remplace, elle ne s'ajoute jamais.
2. **Incident** : signalements d'un même programme, d'une même phrase (ou hors phrase) et d'un même
   motif, identifiant `inc:{programme}:{phrase ou -}:{motif}` ; en Kata, la cellule tient lieu de phrase
   et le passage de programme _(Amendé le 2026-12-31 : ajout)_. Les juges sont comptés une fois ;
   couleurs différentes : la plus basse ; instant : le plus petit. Un signalement retiré ne compte plus ;
   une décision sans signalement actif ni voix pour ne déduit rien _(Amendé le 2027-01-01 : remplace « sans
   signalement actif »)_. Un vote ouvert crée l'incident sans signalement _(Amendé le 2027-01-01 : ajout ;
   [ADR-0127](0127-conduite-epreuve-artistique.md) § 11)_.
3. **Seuil** : classique, moitié des juges arrondie au supérieur ; laser, Kata compris _(Amendé le
   2026-12-31 : ajout)_, majorité stricte. Sont comptés les juges qui ont signalé ou voté pour, la voix
   primant sur le signalement _(Amendé le 2027-01-01 : ajout ; ADR-0127 § 11)_. Le
   moteur refuse d'accepter un incident sous le seuil (`artistic_incident_threshold_not_met`) ; le
   rejet reste permis. Le seuil est contrôlé au moment de la décision : un retrait partiel de
   signalements ultérieur, qui laisse un signalement actif, ne défait pas une décision acceptée,
   l'autorité la remplace par un rejet ; le retrait de tous les signalements annule la déduction s'il n'y a aucune voix pour (§ 2) _(Amendé le 2027-01-01 : remplace « annule la déduction (§ 2) »)_. Un incident rejeté ou non décidé ne déduit rien.
4. **Catalogue des motifs** : profils publiés : laser, table du Livret 4 (jaune 0,5 ; rouge 1 ; noir =
   élimination) plus `other` ; classique, seulement `other` (barème non confirmé). Un règlement
   générique `RulesProfile` (ADR-0125) porte son catalogue (pénalités fixes, cartons, formules de
   durée et d'opposition, `other` si le règlement l'ouvre) ; un officiel classique garde seulement
   `other`. _(Amendé le 2026-12-31 : remplace « laser, table du Livret 4 (jaune 0,5 ; rouge 1 ; noir =
   élimination) plus `other` ; classique, seulement `other` (barème non confirmé). »)_ _(Amendé le 2026-12-29 : ajout)_ Sabre laser artistique /20 : catalogue propre (ADR-0124), jaune 0,5, rouge 1 ou 2, noir = élimination, plus `other`. Un motif hors catalogue est refusé
   (`artistic_penalty_reason_invalid`). Les points et l'élimination viennent du catalogue : pour un motif du catalogue, des points ou
   une élimination fournis sont ignorés ; `other` exige des points
   (`artistic_incident_points_required`). Les points affichés, décidés et exportés sont sur l'échelle de
   la note finale : en Kata, 10 points sur 100 font 2 points sur 20 ; une pénalité au-delà de son nombre
   d'occurrences reste acceptée et figure au rapport à 0 point _(Amendé le 2026-12-31 : ajout)_. Les pénalités de durée et d'opposition restent celles du
   chronométrage (ADR-0088) pour les profils publiés chronométrés ; le sabre laser artistique /20, sans
   chronométrage, porte la durée à son catalogue (ADR-0124) ; un `RulesProfile` porte ses formules au
   sien, et le moteur en fixe le montant d'après l'écart du chronométreur retenu : des points reçus
   sont ignorés, sauf 0 qui annule ; sans écart relevé, la décision est refusée
   (`artistic_penalty_reason_invalid`) _(Amendé le 2026-12-31 : ajout, ADR-0125 § 6)_ _(Amendé le 2026-12-31 : remplace « pour les profils chronométrés ; le sabre laser artistique
   /20, sans chronométrage, porte la durée à son catalogue (ADR-0124) »)_ _(Amendé le 2026-12-30 : remplace « Les
   pénalités de durée et d'opposition restent celles du chronométrage (ADR-0088). »)_.
5. **Événements** (identifiants, codes fermés et nombres seulement, `schemaVersion` 1, aucun texte
   libre, ADR-0007) : `ArtisticPenaltyReported`, `ArtisticPenaltyReportRevised` (champs optionnels :
   absent = inchangé), `ArtisticIncidentDecided`, `ArtisticPerformanceReopened` (motif parmi
   `judge_error`, `entry_error`, `protest`, `other`) ; `ArtisticVoteOpened`, `ArtisticVoteCast` (voix
   `for`, `against`, `abstain`) _(Amendé le 2027-01-01 : ajout ; ADR-0127 § 11)_.
6. **Contrat** (ADR-0008, ADR-0054) : `reportArtisticPenalty` et `correctArtisticPenaltyReport`
   (`score:write`, seul l'auteur corrige : `artistic_report_forbidden`), `decideArtisticIncident` et
   `reopenArtisticPerformance` (`competition:write`), `getArtisticDeliberation` (`competition:read`) ;
   `openArtisticVote` (`competition:write`) et `castArtisticVote` (`score:write`) _(Amendé le 2027-01-01 : ajout ;
   ADR-0127 § 11)_. Signalement, décision, ouverture de vote et voix _(Amendé le 2027-01-01 : remplace « Signalement
   et décision »)_ refusés sur une prestation validée, publiée, retirée, exclue ou annulée ;
   juge hors jury refusé. `decideArtisticPenalty` refuse un identifiant `inc:`.
7. **Clôture** : la clôture de la délibération est la transition `deliberating → validated` existante
   (`changeArtisticPerformanceStatus`). `reopenArtisticPerformance` ramène `validated` à
   `deliberating` ; une prestation publiée ne se rouvre pas (`artistic_reopen_refused`).
8. **Indépendance des juges** : `getArtisticDeliberation` accepte `viewerJudgeId` ; tant que ce juge
   n'a pas clos ses bulletins, les notes de ses pairs sont masquées (`viewerRestricted`) ; la note finale, qui en laisserait déduire la note d'un pair, l'est aussi (`counters.final` nul). Un `viewerJudgeId` absent du jury est la vue du DT : tout est visible _(amendé le 2026-12-17, ADR-0097 : vrai pour le poste local et la Direction technique ; un compte du réseau n'en déclare pas, voir ci-dessous)_. La restriction vaut pour cette requête (vue du juge) ; l'écran du poste
   (`getArtisticState`, classement) est la vue du DT et n'est pas restreint pour le poste local et la
   Direction technique _(amendé le 2026-12-17, ADR-0097 : remplace « n'est pas restreint » ; un compte
   du réseau est restreint, voir ci-dessous)_. Limite assumée : sur le
   poste seul, l'identité est déclarée, non authentifiée.
   _(Amendé le 2026-12-17, ADR-0097 : remplace « la restriction réelle des vues des juges viendra
   avec les tablettes (#1982, #2315) » et restreint « l'écran du poste (`getArtisticState`,
   classement) … n'est pas restreint » pour un compte du réseau)_ Pour un compte du réseau,
   l'identité n'est plus déclarée : le regardant est le juge lié au compte, `viewerJudgeId` est
   ignoré, un compte sans lien n'a rien clos, et les notes des pairs ne sont montrées qu'au compte
   lié au président après clôture de ses bulletins. `getArtisticState` ne lui montre que la note du
   juge lié, et ni note finale, ni moyennes, ni classement avant la validation de la prestation (la
   règle de la note finale masquée vaut donc aussi pour cet écran). Poste local et Direction
   technique : règle ci-dessus inchangée. _(Amendé le 2027-01-01 : ajout ;
   [ADR-0127](0127-conduite-epreuve-artistique.md) § 8)_ Un président par code qui ne note pas n'a aucun
   bulletin à clore : il voit les notes des juges qui ont clos tous leurs bulletins _(amendé le
   2027-01-01 : remplace « qui ont clos les leurs »)_. La note finale reste masquée au président tant
   qu'un juge n'a pas clos les siens _(amendé le 2027-01-01 : ajout)_.
   Sauf le décompte d'un vote pour un compte de la Direction lié à un juge, qui attend sa voix ([ADR-0127](0127-conduite-epreuve-artistique.md) § 11) _(Amendé le 2027-01-01 : ajout)_.
9. **Interface** : panneau de délibération (signalement, incidents, accepter / rejeter, compteurs
   « cartons signalés », « pénalités validées », « note finale » côte à côte, réouverture avec son motif choisi par l'autorité ; ouverture d'un vote et décompte _(Amendé le 2027-01-01 : ajout ; ADR-0127 § 11)_). Aucune règle
   dans l'écran.
10. **Hors lot** : double validation DT et président _(amendé le 2026-12-18 : ajout ; ADR-0098 : le président connecté par code voit la délibération et tranche les incidents, la validation finale et la réouverture restent à la Direction ; validée par le mainteneur : « Valide, puis code + merge », réponse du 2026-12-18 au texte de l'amendement du président sur téléphone)_, écritures des tablettes liées aux comptes (_amendé le 2026-12-17 : remplace « rôles liés
    à l'authentification et écritures des tablettes » ; livrées par l'ADR-0097_), rôles dédiés au catalogue (#1982, #2315), commentaire libre (donnée personnelle), barème classique.

## Conséquences

- Aucune migration ; journaux existants rejoués à l'identique (aucun des 6 événements absent) _(Amendé le 2027-01-01 : remplace « aucun des 4 événements absent »)_.
- Coût : 6 événements, 7 opérations, 8 codes d'erreur _(Amendé le 2027-01-01 : remplace « 4 événements, 5 opérations,
  7 codes d'erreur »)_.
- Limite _(amendée le 2026-12-17 : remplace « sans authentification, un poste peut signaler au nom de n'importe quel juge du jury »)_ : un poste local peut signaler au nom de n'importe quel juge du jury ; un compte du réseau ne signale qu'au nom du juge qui lui est lié (ADR-0097). Il en va de même d'une voix _(Amendé le 2027-01-01 : ajout)_.

## Alternatives écartées

- Signalement = pénalité directe : contraire à la règle de majorité et à ADR-0087.
- Texte libre sur le signalement : donnée personnelle dans le journal.
