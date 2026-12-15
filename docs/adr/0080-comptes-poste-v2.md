# ADR-0080 — Comptes du poste version 2 : rôles personnalisés, attributions, journal de sécurité

- **Statut** : Proposée (2026-12-15). En attente de validation du mainteneur. Aucun code de ce lot avant acceptation (ADR-0001).
- **Date** : 2026-12-15
- **Tickets** : #2526 (RBAC granulaire, lot 4), #1982, épique #1978
- **Dépend de** : [ADR-0029](0029-multi-poste-roles-bail.md), [ADR-0054](0054-amendement-0029-rbac-granulaire.md), [ADR-0060](0060-mode-serveur-application-web.md)
- **Amende** : rien pour l'instant. La décision 4 proposera un amendement de l'ADR-0029 (voir la question Q2).

## Contexte

`<userData>/station-accounts.json` (`src/main/stationAccounts.ts`) est un **tableau** JSON de comptes : identifiant, rôle fixe, épreuves désignées, mot de passe haché. Il n'a ni version, ni rôle personnalisé, ni journal. Le lot 3 (ADR-0054) a donné au contrat une liste de permissions et une portée par rôle système ; il manque la possibilité de définir un rôle et la trace de ce qui a été changé.

## Décisions proposées

1. **Format v2, fichier unique versionné.** `station-accounts.json` devient `{ "version": 2, "accounts": [...], "roles": [...] }`. La lecture accepte la v1 (tableau) et la convertit en mémoire ; la première écriture en v2 garde l'ancien fichier sous `station-accounts.v1.json`.
2. **Rôles personnalisés.** Un rôle a un nom, une liste de permissions prise dans le catalogue `src/shared/domain/stations/permissions.ts`, et des portées que le catalogue accepte (`acceptsScope`). Interdits : une permission hors catalogue ; le rôle `admin` (réservé au poste serveur, ADR-0060) ; tout élargissement des droits d'un compte existant lors d'une migration (ADR-0054, § 3 Interdits).
3. **Attributions.** Un compte porte un rôle (système ou personnalisé) et sa portée (épreuves, pistes, arènes), comme aujourd'hui. Retirer une permission d'un rôle ne touche que ce rôle ; un retrait par permission (ADR-0054, § 4) reste la règle d'accès.
4. **Journal de sécurité, append-only.** Fichier séparé `station-audit.jsonl`, une ligne par événement, écrit en fin de fichier, jamais réécrit. Événements au passé, PascalCase, identifiants seulement (ADR-0007) : `AccountCreated`, `AccountUpdated`, `AccountRemoved`, `PasswordChanged`, `RoleCreated`, `RoleUpdated`, `RoleRemoved`. Chaque ligne porte l'auteur, la source et l'heure. Les noms de connexion ne sont pas écrits en clair dans le journal : identifiant de compte seulement.
5. **Lecture.** Requête `listStationAudit` (droit `station:admin`), lecture seule. Elle ne sert pas aux clients du réseau tant que Q4 n'est pas tranchée.
6. **Conservation.** Le journal garde les `N` dernières lignes ou `D` jours (valeurs à fixer, Q3). L'élagage réécrit le fichier entier, une fois par démarrage.

## Questions au mainteneur (à trancher avant le code)

- **Q1 — Format.** Accepter un fichier unique versionné (décision 1), ou un fichier de comptes et un fichier de rôles séparés ?
- **Q2 — Journal et ADR-0029.** L'ADR-0029 dit que les fonctions du poste ne sont **jamais journalisées**. Le journal de sécurité des comptes en est une. Faut-il un amendement de l'ADR-0029 qui exempte les événements de comptes, ou un autre emplacement (sans journal) ?
- **Q3 — Conservation.** Quelle taille ou quelle durée pour le journal ? (Proposition : 5 000 lignes ou 365 jours, le premier atteint.)
- **Q4 — Lecture.** Le journal se lit-il seulement sur le poste serveur (`admin`), ou aussi depuis un poste client avec `station:manage_accounts` ?
- **Q5 — Limite.** Nombre maximal de rôles personnalisés par poste (proposition : 20) ?

## Conséquences

- Le fichier change de forme. La v1 reste lisible ; la lecture de la v1 doit être testée avant toute écriture en v2.
- Le journal ajoute un fichier à sauvegarder avec le poste (sauvegarde `.bpm` : à trancher, hors de cette ADR).
- Pas de changement du contrat de commandes existantes : les opérations de compte gardent leur nom ; seules `listStationAudit` et les commandes de rôle sont ajoutées (ADR-0008).

## Tests attendus (après acceptation)

- Migration : v1 lue et convertie ; fichier v1 sauvegardé ; relecture v2 identique.
- Rôle personnalisé : permission hors catalogue refusée ; `admin` non créable ; portée non acceptée refusée.
- Journal : une ligne par changement, append-only, aucun nom de connexion en clair.
- Parité : aucun compte existant ne gagne un droit à la migration.
