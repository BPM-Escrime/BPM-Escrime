# ADR-0097 — Escrime artistique : comptes du réseau liés aux juges, bulletin personnel et notes confidentielles

- **Statut** : Acceptée (2026-12-17, validation déléguée par le mainteneur : « ADR autorisé », message du 2026-12-17 qui demande de reprendre les issues de l'escrime artistique ; lot demandé : reprise de l'épique #2302) ; amendée le 2026-12-18 (§ 5 : requête `listArtisticJudgeAccounts` et écran de liaison du jury ; validée par le mainteneur : « Amendement. Validé et go, puis merge », message du 2026-12-18) ; amendée une seconde fois le 2026-12-18 (§ 6 : reprise, retransmission, conflits et accès révoqué, EA-12b ; validée par le mainteneur : « Valide § 6, puis merge », réponse du 2026-12-18 ; § 2 et § 4 réécrits à leur place) ; amendée une troisième fois le 2026-12-18 (§ 7 : vue du juge sur tablette, requête `getArtisticSeat`, EA-12b ; validée par le mainteneur : « Valide § 7, puis merge », réponse du 2026-12-18 au texte du § 7 ; § 6 « Hors lot » réécrit à sa place) ; amendée le 2026-12-18 (§ 2 : un juge sans lien se saisit aussi par son code d'accès, et le droit de saisie du contrat n'est pas exigé du juré par code ; Conséquences : recomposition avec les comptes ou un code, ADR-0098 ; validée par le mainteneur : « Valide, puis merge », réponse du 2026-12-18 au texte des amendements) ; amendée le 2026-12-18 par l'[ADR-0098](0098-escrime-artistique-saisie-distante-juges.md) § 4 (§§ 2 et 3 : le président du jury connecté par code lit la délibération et tranche les incidents, sans droit du contrat ; un autre juré par code est refusé, ce que ne fait pas un compte lié ; validée par le mainteneur : « Valide, puis merge », réponse du 2026-12-18 au texte de l'amendement ADR-0097 §§ 2 et 3 (président sur téléphone)) ; complétée le 2026-12-18 par l'[ADR-0098](0098-escrime-artistique-saisie-distante-juges.md) § 5 (juré connecté par code, sans compte : acteur `tablet` marqué `jury:<juge>`, mêmes garde-fous que §§ 2 et 3 ; validée par le mainteneur : « Valide ADR-0098, go ») ; amendée le 2026-12-31 (§ 3 : le journal brut retire aussi les cellules du Kata des juges non visibles ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR ») ; amendée le 2027-01-01 (§ 3 : président qui ne note pas, [ADR-0127](0127-conduite-epreuve-artistique.md) § 8, amendement B7, lot C8 ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-01 (§ 3 : le journal brut retire aussi `refereeIds` de `ArtisticJuryComposed` ; validée par l'utilisateur : « Fermer ») ; amendée le 2027-01-01 (§ 3 : tous les bulletins du juge clos ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-01 (§ 3 : la Vue DT ne lit pas `refereeIds` ; validée par l'utilisateur : « Valide ») ; amendée le 2027-01-01 (§§ 2 et 3 : voix personnelle, `choice` retiré du journal brut, décompte, [ADR-0127](0127-conduite-epreuve-artistique.md) § 11, amendements B9 et B10, lot C9 ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-01 (§ 3 : vote lu par un autre compte, voix jamais lues par la Direction ni la Vue DT ; validée par l'utilisateur : « Valide les cinq ») ; amendée le 2027-01-01 (§ 3 : décompte après sa propre voix ; validée par l'utilisateur : « Après sa voix ») ; amendée le 2027-01-01 (§ 3 : décompte d'un vote ; validée par l'utilisateur : « Valide ») ; amendée le 2027-01-01 (§ 6 : journal refusé aussi dès qu'une voix y figure ; validée par l'utilisateur : « Valide ») ; amendée le 2027-01-01 (§ 7 : passage à noter d'un règlement à deux programmes, [ADR-0127](0127-conduite-epreuve-artistique.md) § 6, amendement B4, lot C10 ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-01 (§ 7 : passage fini dont le juge n'a pas clos le bulletin, [ADR-0127](0127-conduite-epreuve-artistique.md) § 6 ; validée par l'utilisateur : « Valide les neuf ») ; amendée le 2027-01-01 (§ 3 : bulletins du rapport, même filtre, [ADR-0127](0127-conduite-epreuve-artistique.md) § 14, amendement B11, lot C11 ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-02 (§ 7 : prestation interrompue, et en délibération pour le président ou un juge attendu à un vote ; validée par l'utilisateur : « Valide ») ; amendée le 2027-01-02 (§ 7 : même ordre pour les passages à deux programmes ; validée par l'utilisateur : « Valide ») ; amendée le 2027-01-02 (§ 3 : la sauvegarde `.bpm` reste complète pour un compte `station:admin` ; validée par l'utilisateur : « Accepter ») ; amendée le 2027-01-02 (§ 3 : la sauvegarde d'un événement aussi ; validée par l'utilisateur : « Oui, ajoute les sauvegardes d'événement à l'ADR, accepter »)
- **Date** : 2026-12-17
- **Tickets** : EA-12a #2315 (droits et transport des tablettes) ; EA-09 #2312 ; EA-11 #2314 ; épique #2302 ; s'appuie sur [ADR-0088](0088-escrime-artistique-journal-contrat.md) (journal, contrat), [ADR-0090](0090-escrime-artistique-deliberation-cartons.md) (délibération), [ADR-0029](0029-multi-poste-roles-bail.md) et [ADR-0054](0054-amendement-0029-rbac-granulaire.md) (comptes, droits, portées), [ADR-0007](0007-format-evenement.md), [ADR-0009](0009-codes-erreur.md)

## Contexte

Les opérations de saisie artistique (`submitArtisticBallot`, `closeArtisticBallot`,
`reportArtisticPenalty`, `correctArtisticPenaltyReport`) demandent le droit de saisie du contrat
(`score:write_*`, ADR-0054). Ce droit dit qu'un compte peut saisir ; il ne dit pas **pour quel
juge**. Le juge est un champ libre de l'entrée : depuis le réseau (ADR-0029, transport `/api`
ouvert aux commandes), un compte de tablette pourrait donc écrire ou clore le bulletin d'un autre
juge, et lire les notes de tout le jury par `getArtisticState`, `getArtisticReport` ou
`getArtisticDeliberation` (`viewerJudgeId` est déclaré par l'appelant). L'issue #2315 exige
l'inverse : « les notes des autres juges restent confidentielles pour tout compte non autorisé »,
« une tablette à l'accès révoqué ne peut plus modifier le résultat ».

## Décision

1. **Lien juge → compte.** `composeArtisticJury` accepte `accounts` : une liste de
   `{ judgeId, accountId }`. Un juge a au plus un compte, un compte au plus un juge ; un juge
   étranger au jury est refusé (`artistic_judge_not_in_jury`), un doublon aussi
   (`artistic_jury_link_invalid`). Les liens entrent dans la charge de `ArtisticJuryComposed` par un
   champ facultatif `accountIds` (juge → compte), rétrocompatible en `schemaVersion` 1
   ([ADR-0007](0007-format-evenement.md), précédents de l'amendement du 2026-12-10) : un jury
   composé avant cette décision se rejoue sans lien. Identifiants seulement : ni nom, ni identifiant
   de connexion. `getArtisticState` renvoie les liens du jury.
2. **Bulletin personnel.** Le poste local (fenêtre, MCP, moteur ; acteur sans compte) saisit pour
   n'importe quel juge, comme avant. Pour un acteur `station` (compte du réseau, ADR-0029), le moteur
   refuse `artistic_judge_forbidden` (catégorie `permission`) toute écriture ou lecture de bulletin
   (`submitArtisticBallot`, `closeArtisticBallot`, `getArtisticBallot`, `reportArtisticPenalty`,
   `correctArtisticPenaltyReport`, `castArtisticVote` _(Amendé le 2027-01-01 : ajout ; [ADR-0127](0127-conduite-epreuve-artistique.md) § 11)_) au nom d'un juge auquel le compte n'est pas lié _(amendé le 2026-12-18 : ajout, ADR-0098 § 5 : un juré connecté par code, acteur `tablet` marqué `jury:<juge>`, est traité de même, lié à son seul juge, sans registre des comptes)_. Un juge sans
   lien n'est donc saisissable que depuis le poste local ou par son code d'accès _(amendé le 2026-12-18 : remplace « Un juge sans lien n'est donc saisissable que depuis le poste local. » ; ADR-0098, validée par le mainteneur : « Valide, puis merge », réponse du 2026-12-18 au texte des amendements)_. La Direction technique n'y échappe pas : un
   compte de la Direction lié à un juge (président-juge) saisit pour ce juge, jamais pour un autre. Le droit de saisie du contrat reste
   exigé en plus par le transport (ADR-0029, `wsAccountRefusal`) : la liaison restreint, elle
   n'accorde rien, sauf pour un juré connecté par code : sa liste blanche (ADR-0098 § 4) et son code accordent la saisie de sa feuille, sans droit du contrat ; le président du jury y ajoute la lecture de la délibération, l'ouverture d'un vote et la décision des incidents, sans droit du contrat non plus _(Amendé le 2027-01-01 : remplace « la lecture de la délibération et la décision des incidents »)_ _(amendé le 2026-12-18 : remplace « …accordent la saisie de sa feuille, sans droit du contrat. » ; ADR-0098 § 4, validée par le mainteneur : « Valide, puis merge », réponse du 2026-12-18 au texte de l'amendement ADR-0097 §§ 2 et 3 (président sur téléphone))_ _(amendé le 2026-12-18 : ajout ; ADR-0098, validée par le mainteneur : « Valide, puis merge », réponse du 2026-12-18 au texte des amendements ADR-0097 § 2 et Conséquences)_. La révocation d'un compte ferme sa session au prochain appel (ADR-0029) et, pour la
   saisie artistique, le moteur refuse aussi un compte supprimé, même lié à un juge (§ 6)
   _(amendé le 2026-12-18 : remplace « La révocation d'un compte reste celle de l'ADR-0029 (session fermée au prochain appel) ; le lien n'y change rien. »)_.
3. **Confidentialité des notes individuelles** _(amendé le 2026-12-18 : ajout, ADR-0098 § 5 : le juré connecté par code, jamais de la Direction, est traité comme un compte lié à son seul juge)_ _(amendé le 2026-12-18 : ajout ; ADR-0098 § 4 : sauf la délibération, `getArtisticDeliberation` étant réservée au président du jury : tout autre juré par code reçoit `artistic_judge_forbidden`, là où un compte lié non président lit la vue masquée ; validée par le mainteneur : « Valide, puis merge », réponse du 2026-12-18 au texte de l'amendement ADR-0097 §§ 2 et 3 (président sur téléphone))_. Pour un acteur `station` qui n'est pas de la
   Direction technique de l'épreuve (aucune permission du groupe « composer l'épreuve » dont la
   portée couvre cette épreuve et qu'aucun retrait couvrant cette épreuve n'annule) :
   - `getArtisticState`, `getArtisticReport` et `getArtisticResultsFile` ne renvoient que les notes
     par juge (`judges`, `dropped`) du juge lié au compte, bulletin du rapport compris _(Amendé le
     2027-01-01 : ajout ; [ADR-0127](0127-conduite-epreuve-artistique.md) § 14)_, aucune sans lien : feuille et fichier
     partagent le même filtre ;
   - `getArtisticState` ne donne à ce compte ni note finale, ni moyennes, ni classement d'une
     prestation tant qu'elle n'est pas `validated` ou `published` : avec deux juges, la note
     finale laisserait déduire celle du pair (ADR-0090 § 8) ;
   - `getArtisticResultsFile` est refusé (`permission_denied`) hors portée « published » ;
   - `getArtisticDeliberation` ignore `viewerJudgeId` : le regardant est le juge lié, sans lien un
     juge qui n'a rien clos. Les notes individuelles des pairs ne sont montrées qu'au compte lié
     au **président** du jury, après la clôture de ses propres bulletins (issue #2315) ; la note
     finale suit la règle de l'ADR-0090 (visible une fois ses bulletins clos). _(Amendé le
     2027-01-01 : ajout ; [ADR-0127](0127-conduite-epreuve-artistique.md) § 8)_ Un président par code qui ne
     note pas n'a aucun bulletin à clore : il voit les notes des juges qui ont clos tous leurs
     bulletins _(amendé le 2027-01-01 : remplace « qui ont clos les leurs »)_.
     Le décompte d'un vote n'est rendu qu'au président et à la Direction, et seulement après leur propre
     voix s'ils sont juges _(Amendé le 2027-01-01 : ajout ; ADR-0127 § 11)_ ; un autre compte, ou l'un d'eux avant sa voix, n'en lit que
     l'existence et un seuil calculé sur les seuls signalements _(Amendé le 2027-01-01 : ajout ; ADR-0127 § 11)_.
     - le journal brut lu par un compte (`getCompetitionEvents` et événements joints à
       `revision_conflict`) retire les phrases, les critères et les cellules du Kata des bulletins des juges
       non visibles ; il retire aussi `refereeIds` de `ArtisticJuryComposed`, pour tout compte, Direction
       technique comprise, et pour la Vue DT (ADR-0020) (ADR-0127 § 8 : `referees` au poste local seul) ; le journal brut
       retire aussi `choice` des voix des autres juges, pour les mêmes lecteurs, Direction et Vue DT
       comprises (ADR-0127 § 11) _(Amendé le 2027-01-01 : ajout)_ ; les autres champs et
       événements sont inchangés. _(Amendé le 2027-01-01 : ajout de `refereeIds` ; remplace « non visibles ;
       les autres champs et événements sont inchangés. »)_ _(Amendé le 2026-12-31 : remplace
       « retire les phrases et critères des bulletins des juges non visibles »)_
       Le poste local et la Direction technique gardent la règle de l'ADR-0090 : le DT voit tout, un
       juge du poste local voit les notes de ses pairs après la clôture de ses propres bulletins. Sauf le décompte d'un vote pour un compte de la Direction lié à un juge, qui attend sa voix ([ADR-0127](0127-conduite-epreuve-artistique.md) § 11) _(Amendé le 2027-01-01 : ajout)_.
       Exception : la sauvegarde `.bpm` (`getCompetitionFile`, `getEncryptedCompetitionFile`) est une copie
       complète de l'épreuve, voix et `refereeIds` compris, pour tout compte qui a le droit `station:admin`,
       poste en `--server` compris _(Amendé le 2027-01-02 : ajout)_.
       Il en va de même de la sauvegarde d'un événement (`getEventFile`, `getEncryptedEventFile`), journal des
       épreuves compris _(Amendé le 2027-01-02 : ajout)_.
4. **Hors périmètre de cette décision.** Les chronométreurs (`markArtisticTime`) ne sont pas liés :
   leur relevé reste au droit de saisie seul. Aucune permission nouvelle au catalogue : un compte de
   juge porte un rôle personnalisé de saisie (`score:write_sabre_laser` sur l'épreuve, ADR-0054) ;
   un catalogue de droits artistiques dédié reste à décider avec l'écran des comptes. La reprise
   après coupure réseau et les conflits de saisie (EA-12b) restent portés par `expectedRevision` et
   `commandId` (ADR-0006) ; aucun mécanisme nouveau de reprise, seulement les preuves et la garde de
   compte supprimé du § 6 _(amendé le 2026-12-18 : remplace « aucun mécanisme nouveau. »)_. L'écran des tablettes (page distante) n'est pas
   livré ici : la feuille de juge du poste, servie en application web (ADR-0060), s'appuie sur ces
   garde-fous.

5. **Écran de liaison** _(amendé le 2026-12-18)_. La section Jury de l'écran artistique permet de
   choisir, pour chaque juge, le compte du poste qui lui est lié (ou aucun) ; « Composer le jury »
   envoie les liens par `accounts` (§ 1). Les comptes proposés viennent de la requête
   `listArtisticJudgeAccounts` (`competition:write`, outil MCP `list_artistic_judge_accounts`) :
   identifiant et nom de connexion des comptes qui voient l'épreuve, ni rôle ni mot de passe, liste
   vide sur un poste sans comptes. `listStationAccounts` (`station:manage_accounts`, fonction du poste, servie sur le réseau au seul
   rôle `admin` d'un poste en `--server`, ADR-0060) reste inchangée et n'est pas appelée par cet
   écran. Le nom de connexion n'est servi qu'au poste : comme `composeArtisticJury`, la requête est
   une orchestration (groupe `competition:write`) et aucun bail ne se prend encore (ADR-0054) ; un
   compte du réseau n'y accède pas (`permission_denied` pour la saisie, `lease_required` pour la
   Direction technique et pour l'`admin` d'un poste en `--server`), donc la composition du jury et
   ses liens restent au poste tant que les baux ne sont pas livrés. Ce nom ne va ni au journal ni à l'écran public.

6. **Reprise et plusieurs tablettes** _(amendé le 2026-12-18)_ (EA-12b, #2315). Les écritures
   artistiques portent déjà `commandId` et `expectedRevision` (ADR-0006, ADR-0007) ; une seule garde
   nouvelle (compte supprimé), le reste est une règle existante désormais prouvée :
   - **Retransmission** : une commande rejouée (même `commandId`) est sans effet : elle
     n'écrit rien (idempotence du moteur, ADR-0007) : jamais de double bulletin ni de double carton.
   - **Conflit** : deux tablettes qui écrivent à la même révision attendue ne sont jamais fusionnées :
     la première est confirmée, la seconde reçoit `revision_conflict` ; les événements manquants
     joints au refus sont expurgés comme le journal (les notes des pairs n'y figurent pas) et le
     client renvoie après relecture. Sans révision attendue, les bulletins de juges différents sont
     indépendants et se conservent tous ; deux envois du même juge sont deux versions successives
     (`ballotVersion`), toutes au journal.
   - **Accès révoqué** : un compte supprimé n'est plus reconnu, même si le jury le lie encore à un
     juge : `artistic_judge_forbidden` en écriture, et en lecture du bulletin, de l'état, du rapport et du
     journal (celui-ci dès qu'un bulletin ou une voix y figure : avant, il ne porte ni note ni voix _(amendé le
     2027-01-01 : remplace « dès qu'un bulletin y figure : avant, il ne porte aucune note »)_), sans rien écrire. Un compte dont
     le rôle perd le droit de saisie est refusé par le transport (`permission_denied`, § 2).
   - **Reprise** : l'état est rejoué depuis le journal seul (`projectArtistic`) ; le journal exporté
     (`getCompetitionEvents`) suffit à reconstituer notes et classement sans la base.
     Hors lot : essais en conditions réelles (#1982) _(amendé le 2026-12-18 : remplace « Hors lot : brouillons locaux et états `synchronisé / en attente / erreur / hors-ligne` des tablettes (écran de la tablette, qui reste à livrer) et essais en conditions réelles (#1982). » : la vue du juge et ses états d'envoi sont livrés, § 7)_.

7. **Vue du juge sur tablette** _(amendé le 2026-12-18)_ (EA-12b, #2315). L'application web du poste
   (ADR-0060) ouvre, pour un compte du réseau lié à un juge, la seule feuille de ce juge au lieu
   de l'écran complet :
   - **Place dans le jury** : requête `getArtisticSeat` (`competition:read`, outil MCP
     `get_artistic_seat`) : `station` (poste local), `directorate` (Direction technique, avec son
     juge s'il en a un), `judge` (compte lié) ou `none` (compte sans lien), le juge lié et s'il
     préside. Aucune note, aucun identifiant de compte. Une lecture refusée laisse l'écran
     complet, comme avant.
   - **Aiguillage** : `judge` ouvre la vue du juge ; `none` n'ouvre rien d'autre qu'un message ;
     `station` et `directorate` gardent l'écran complet. Le président-juge garde sa feuille ; sa
     délibération reste à l'écran du poste, hors lot.
   - **Prestation à noter** : celle en cours, sinon la première interrompue, puis la première en
     délibération (pour le président, ou pour un juge qui n'a pas donné sa voix à un vote ouvert sur
     elle, dans le programme de ce vote), puis terminée, prête, appelée _(Amendé le 2027-01-02 :
     remplace « celle en cours, sinon la première terminée, prête puis appelée »)_ ;
     à deux programmes, le même ordre vaut pour les passages ([ADR-0127](0127-conduite-epreuve-artistique.md)
     § 6) ; parmi les finis, le premier dont ce juge n'a pas clos le bulletin _(Amendé le 2027-01-02 :
     remplace « à deux programmes, celle dont le passage est en cours, et ce programme, sinon le premier
     passage fini dont ce juge n'a pas clos le bulletin »)_
     (règle pure du domaine `performanceToJudge`, ordre de passage à égalité) ; le juge peut en
     choisir une autre, que la suite ne remplace plus.
   - **Envoi** : une action du juge est une commande avec son `commandId`. Serveur injoignable :
     trois essais au plus avec le même `commandId`, puis la note est rendue au juge, jamais gardée.
     « Déjà appliquée » vaut confirmation. Hors ligne (navigateur) : rien n'est envoyé. L'état
     `synchronisé / en attente / hors ligne / erreur` est annoncé en permanence.
   - **Aucun brouillon persistant** : ni stockage local ni file d'attente ; une note non confirmée
     n'existe pas hors de la page. Une politique de brouillon local de sécurité reste à décider.

## Conséquences

- Un compte du réseau ne peut ni écrire le bulletin d'un autre juge ni lire ses notes : testé par
  les tests de `artisticAccounts.test.ts` (matrice : poste local, compte lié, compte non lié,
  Direction).
- Le jury d'une épreuve existante n'a aucun lien : aucune régression pour le poste local ; les
  tablettes demandent une recomposition du jury avec les comptes, ou un code d'accès _(amendé le 2026-12-18 : remplace « …avec les comptes. » ; ADR-0098, validée par le mainteneur : « Valide, puis merge », réponse du 2026-12-18 au texte des amendements ADR-0097 § 2 et Conséquences)_.
- Nouveau code d'erreur au catalogue (`artistic_judge_forbidden`, `artistic_jury_link_invalid`) ;
  `docs/MCP.md` et `docs/API_CONTRACT.md` régénérés.

## Alternatives écartées

- **Dériver le juge du compte sans lien explicite** (identifiant de connexion = identifiant du
  juge) : couple le nom de connexion, personnel, au journal et rend le jury dépendant des comptes.
- **Nouvelle permission `artistic:judge`** : touche le catalogue, les rôles système et l'écran des
  comptes ; décidé plus tard, la liaison suffit à fermer la faille.
- **Filtrer côté écran** : la confidentialité serait décorative, le contrat étant ouvert au réseau
  (ADR-0001, ADR-0020).
