# ADR-0098 — Escrime artistique : saisie distante des juges par code d'accès, sans compte

- **Statut** : Acceptée (2026-12-18 ; demande du mainteneur : « les jurés doivent se connecter sur téléphone ou tablette en saisie distante pour la saisie et pas forcément un compte distant BPM » ; validée par le mainteneur : « Valide ADR-0098, go », réponse du 2026-12-18 au texte de l'ADR ; amendée le 2026-12-18, § 8 : validée par le mainteneur : « Valide, puis merge », réponse du 2026-12-18 au texte des amendements ; amendée le 2026-12-18, §§ 4, 5 et 8 (président sur téléphone) : validée par le mainteneur : « Valide, puis code + merge », réponse du 2026-12-18 au texte de l'amendement du président sur téléphone) ; amendée le 2027-01-01 (§§ 2 et 5 : président qui ne note pas, [ADR-0127](0127-conduite-epreuve-artistique.md) § 8, amendement B7, lot C8 ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-01 (§ 5 : tous les bulletins du juge clos ; § 6 : délibération seule pour un président qui ne note pas ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-01 (§ 4 : voix de tout juré, ouverture du vote par le président, 13 opérations, [ADR-0127](0127-conduite-epreuve-artistique.md) § 11, amendement B9, lot C9 ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-01 (Conséquences : opérations ouvertes au président ; validée par l'utilisateur : « Valide »)
- **Date** : 2026-12-18
- **Tickets** : EA-12b #2315 ; épique #2302 ; s'appuie sur [ADR-0020](0020-transport-websocket-contrat.md), [ADR-0029](0029-multi-poste-roles-bail.md), [ADR-0088](0088-escrime-artistique-journal-contrat.md), [ADR-0097](0097-escrime-artistique-comptes-juges.md)

## Contexte

L'ADR-0097 lie un juge à un **compte du multi-poste** (ADR-0029). Le jury d'une rencontre réelle,
lui, vient avec son téléphone ou sa tablette : on ne crée pas un compte par juré, et le serveur
du poste n'est pas toujours en `--server`. Le serveur distant de l'épreuve (« saisie distante »,
port 8066) sert déjà des espaces à mot de passe sans compte : arènes, appel, formateurs, **Vue
DT** (`dtView.ts`) — cette dernière branche le contrat sur `/api` avec un appelant `dtView`,
sans compte, en lecture seule (ADR-0020).

## Décision

1. **Espace « Jury » du serveur distant.** Sur le modèle de la Vue DT : fermé par défaut, ouvert
   par la Direction technique pour l'épreuve en cours de la saisie distante, par la commande
   `configureArtisticJuryAccess` (`competition:write`, outil MCP `configure_artistic_jury_access`,
   requête `getArtisticJuryAccessStatus`). Page servie sous `/jury/` (bundle Webpack `jury`, même
   coquille HTML et même CSP que `/dt/`) ; aucun accès Internet, aucun broker.
2. **Un code par juge.** À l'ouverture (et à la demande : « régénérer »), le serveur tire un code
   par juge du jury, et un pour le président s'il ne note pas _(amendé le 2027-01-01 : remplace
   « par juge du jury » ; [ADR-0127](0127-conduite-epreuve-artistique.md) § 8)_ (10 caractères d'un alphabet sans ambiguïté, aléa du serveur) et rend la liste
   `[{ judgeId, code }]` **une seule fois** à la Direction, qui l'imprime ou le montre au juré.
   Le serveur ne garde que les empreintes scrypt, **en mémoire** : jamais au journal, jamais en
   base, jamais dans un log. Recomposer le jury, fermer l'espace, arrêter le serveur ou régénérer
   invalide les codes, les jetons et ferme les sockets ouverts.
3. **Connexion.** `POST /api/jury/login { code }` : même `LoginGuard` que les autres espaces
   (blocage progressif par IP) et même limite de débit ; un code juste pose le cookie
   `bp_jury_token` (HttpOnly, SameSite=Strict, 8 h), jeton lié à `{ competitionId, judgeId }`. Le
   code n'est jamais dans une URL.
4. **Appelant `jury` sur `/api`.** `WsPrincipal` gagne `{ kind: 'jury', competitionId, judgeId,
sessionId }`, reconnu par son cookie. Il n'ouvre que les opérations de la liste blanche
   `getArtisticSeat`, `getArtisticState`, `listArtisticProfiles`, `getArtisticBallot`,
   `submitArtisticBallot`, `closeArtisticBallot`, `reportArtisticPenalty`,
   `correctArtisticPenaltyReport`, `castArtisticVote` _(Amendé le 2027-01-01 : ajout ; [ADR-0127](0127-conduite-epreuve-artistique.md) § 11)_ et l'abonnement `onCompetitionEvents`, **sur l'épreuve servie
   seulement** ; le juré **président du jury** (`presidentId`) y ajoute `getArtisticDeliberation`,
   `decideArtisticIncident` et `openArtisticVote` (13 opérations) _(Amendé le 2027-01-01 : remplace « `getArtisticDeliberation`
   et `decideArtisticIncident` (11 opérations) »)_ _(amendé le 2026-12-18 : ajout ; validée par le mainteneur : « Valide, puis code + merge », réponse du 2026-12-18 au texte de l'amendement du président sur téléphone ; « voir et trancher » : le président voit la délibération et accepte ou rejette les incidents de cartons)_ ; l'adaptateur les laisse passer à tout juré, **c'est le moteur qui refuse** `artistic_judge_forbidden` à un juré qui n'est pas président ; toute autre opération ou épreuve : `permission_denied`. Aucune autre voie : pas
   de nouvelle route d'écriture, pas de nouveau canal (ADR-0001, ADR-0020).
5. **Identité dans le moteur.** Les écritures du juré portent l'acteur
   `{ source: 'tablet', author: 'jury:<judgeId>' }`. Pour l'ADR-0097, cet acteur est un
   compte-sans-compte lié à son seul juge : mêmes garde-fous (§ 2 bulletin personnel, § 3
   confidentialité des notes des pairs, président après clôture), sans consulter le registre des
   comptes. Un acteur `tablet` sans cette marque garde son comportement actuel. _(Amendé le 2026-12-18 : ajout)_ La décision d'un incident par le président est journalisée avec `authorityId = jury:<judgeId>`, **imposé par le moteur** : la valeur envoyée par le client est ignorée. La lecture de la délibération suit la règle de l'ADR-0097 § 3 : les notes des pairs ne se voient qu'une fois les bulletins du président clos. _(Amendé le 2027-01-01 : ajout ; [ADR-0127](0127-conduite-epreuve-artistique.md) § 8)_ Un président par code qui ne note pas n'a aucun bulletin à clore : il voit les notes des juges qui ont clos tous leurs bulletins _(amendé le 2027-01-01 : remplace « qui ont clos les leurs »)_.
6. **Page.** Le bundle `jury` réutilise la vue du juge de l'ADR-0097 § 7 (`ArtisticJudgeView`,
   feuille, état d'envoi, `commandId`, 3 essais, aucun brouillon persistant) avec le `WsClient`
   existant ; saisie du code, puis la feuille, ou la délibération seule pour un président qui ne note
   pas _(amendé le 2027-01-01 : remplace « puis la feuille. » ; [ADR-0127](0127-conduite-epreuve-artistique.md) § 8)_. Les dix langues viennent des fichiers de
   `src/renderer/locales`. La langue suit le navigateur.
7. **Les deux accès coexistent.** Un juge peut avoir un compte lié (ADR-0097 § 1) ou un code
   (cette ADR) ; une même identité de juge ne se connecte pas deux fois en parallèle avec deux
   codes : un nouveau code remplace l'ancien.
8. **Hors lot** : validation finale (`changeArtisticPerformanceStatus`) et réouverture (`reopenArtisticPerformance`) par le président, qui restent à la Direction sur le poste (ADR-0090 § 10 : double validation hors lot) _(amendé le 2026-12-18 : remplace « délibération du président » ; validée par le mainteneur : « Valide, puis code + merge », réponse du 2026-12-18 au texte de l'amendement du président sur téléphone)_, relevés des chronométreurs et des assesseurs sur
   téléphone, brouillon local, QR code contenant le code, essais en conditions réelles (#1982) _(amendé le 2026-12-18 : remplace « QR code » ; le QR de l'adresse `/jury/` seule, sans code, est fourni ; validée par le mainteneur : « Valide, puis merge », réponse du 2026-12-18 au texte des amendements)_.

## Conséquences

- Aucune migration ; aucun événement nouveau ; aucun secret au journal. Le journal garde
  `author: jury:<judgeId>` (identifiant de juge seulement, ADR-0007).
- Coût : 2 opérations _(amendé le 2026-12-18 : ajout, le président n'ajoute aucune opération nouvelle : 2 opérations existantes lui sont ouvertes ; validée par le mainteneur : « Valide, puis code + merge », réponse du 2026-12-18 au texte de l'amendement du président sur téléphone)_ (la commande `configureArtisticJuryAccess` et la requête `getArtisticJuryAccessStatus`), 1 appelant `jury`, un
  module `juryAccess.ts`, un bundle `jury`, 10 langues.
  _(Amendé le 2027-01-01 : le § 4 ouvre au président 3 opérations, dont `openArtisticVote`, nouvelle ;
  remplace « le président n'ajoute aucune opération nouvelle : 2 opérations existantes lui sont
  ouvertes »)_
- Limite : les codes ne survivent pas à un redémarrage du serveur distant : la Direction les
  régénère et les redistribue.

## Alternatives écartées

- **Un mot de passe unique pour tout le jury** : impossible de lier une saisie à un juge ni de
  protéger les notes des pairs (ADR-0097 § 3).
- **Créer un compte du multi-poste par juré** : lourd en salle, et exige le mode serveur.
- **Écrire le code dans l'URL (QR)** : le code resterait dans l'historique et les journaux
  d'accès ; reporté, le jeton de session suffira à un QR de rejoin plus tard.
- **Page vanille dédiée (`jury.html`)** : dupliquerait la feuille de juge, ses règles de saisie
  et ses états d'envoi déjà prouvés.
