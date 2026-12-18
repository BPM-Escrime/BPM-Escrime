# ADR-0096 — Serveur Raspberry Pi : rôles par défaut inchangés, rôle par défaut des nouveaux comptes, dernier administrateur protégé

- **Statut** : Acceptée (merge de la PR #2867, 2026-12-18, par le mainteneur) ; avant : Proposée ; décidée le 2026-12-17 par Claude sur délégation du mainteneur (« Rédige et décide pour moi », #2776). Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge).
- **Amendement** : 2026-12-18, § 2 (choix à l'assistant et présélection de l'écran : lots suivants ; opérations dédiées du contrat des comptes), § 3 (dernier administrateur protégé en `--server` seulement ; plus de chemin « désactivation ») et § 6 (3 chemins), validés par le mainteneur avant le push du lot 2 (choix « Amender : lots suivants », #2776).
- **Date** : 2026-12-17
- **Tickets** : #2776 (épique Raspberry Pi, décision 4), #2526 (RBAC granulaire), #2578 (mode serveur)
- **Complète** : [ADR-0054](0054-amendement-0029-rbac-granulaire.md), [ADR-0060](0060-mode-serveur-application-web.md). N'amende aucune phrase existante.

## Contexte

L'issue #2776 demande des rôles par défaut `admin`, `dayDirector`, `competitionDirector`, `assistant`, `checkIn`, `referee`, `public`, un « rôle par défaut pour les autres postes » à l'assistant, et « au moins un administrateur actif ». Dans le code (`src/shared/domain/stations/roles.ts`) ces 7 rôles existent déjà, plus `clubManager` (ADR-0054 § 2). Ils sont non modifiables ; les rôles personnalisés existent (ADR-0054). Il manque : le réglage du rôle par défaut et la garantie d'un administrateur actif.

## Décision

1. **Aucun nouveau rôle système.** Les 8 rôles système de ADR-0054 sont les rôles par défaut du serveur Raspberry Pi. Leurs permissions ne changent pas. `decideAccess` reste le seul décideur.
2. **Rôle par défaut des nouveaux comptes** : un réglage du poste serveur, `defaultAccountRole`, réglé par le contrat (`getDefaultAccountRole`, `setDefaultAccountRole`) ; son choix à l'assistant de premier démarrage vient avec cet assistant, lot suivant. _(Amendé le 2026-12-18 : remplace « choisi à l'assistant de premier démarrage » ; validé par le mainteneur.)_
   - Valeurs permises : tout rôle système sauf `admin`, ou un rôle personnalisé sans `station:*` ni `remote:*`. Valeur initiale : `assistant`.
   - Il ne fait que présélectionner un rôle (la présélection dans l'écran de création de compte vient avec l'assistant de premier démarrage, lot suivant) _(Amendé le 2026-12-18 : remplace « présélectionner le rôle dans l'écran de création de compte » ; validé par le mainteneur.)_ : il n'attribue aucun droit tout seul, et ne s'applique jamais à un compte existant.
   - Il est réglé par les opérations dédiées du contrat des comptes (`getDefaultAccountRole`, `setDefaultAccountRole`), droit `station:manage_accounts` _(Amendé le 2026-12-18 : remplace « réglé par la commande du contrat des réglages du poste » ; `updateStationSettings` exige `station:admin` ; validé par le mainteneur avant le push du lot 2, choix « Amender la phrase », #2776)_ ; un changement est écrit au journal ordinaire (logger), pas au journal de sécurité (ADR-0054 § 8 inchangé).
3. **Dernier administrateur protégé** : en `--server`, le moteur refuse toute commande qui laisserait zéro compte actif portant le rôle système `admin` (suppression, retrait du rôle, retrait explicite de `station:admin`). _(Amendé le 2026-12-18 : remplace « (suppression, désactivation, retrait du rôle, retrait explicite de `station:admin`) » ; aucun compte n'a d'état actif ou inactif, le chemin « désactivation » n'existe pas ; « compte actif » s'entend d'un compte portant le rôle `admin` sans retrait de `station:admin` ; validé par le mainteneur.)_ _(Amendé le 2026-12-18 : remplace « le moteur refuse toute commande qui laisserait zéro compte actif portant le rôle système `admin` » ; le poste de bureau garde son comportement (ADR-0060) ; validé par le mainteneur avant le code (choix « Seulement en --server », #2776).)_ Code d'erreur `last_admin_required`, message en français, catégorie des conflits d'état (ADR-0009) ; ajouté à `src/shared/api/errors.ts` puis `npm run docs:mcp`. Le contrôle est dans le moteur, jamais dans l'écran.
4. **Le rôle `admin` ne peut pas être supprimé** : c'est un rôle système (déjà vrai), pas de règle nouvelle ; le test du lot le prouve.
5. **Journal** : les changements de compte, de rôle et d'attribution sont déjà écrits dans `station-audit.log` (ADR-0054 § 8). Il n'est pas étendu (ADR-0054 inchangée, comme ADR-0080 point 6) : « sauvegarde restaurée » et « mise à jour installée ou annulée » (ADR-0095) sont écrits dans le journal ordinaire (logger), avec le compte auteur, identifiants seulement.
6. **Preuves exigées** (critères #2776, tests du lot, avant push) : un `referee` ne peut ni gérer les comptes ni modifier les droits ; un `checkIn` ne peut pas saisir de score ; dernier administrateur refusé sur les 3 chemins du point 3 _(Amendé le 2026-12-18 : remplace « sur les 4 chemins du point 3 » ; validé par le mainteneur)_ ; `defaultAccountRole` refuse `admin`.

## Conséquences

- Pas de migration du fichier de comptes : le réglage s'ajoute aux réglages du poste avec une valeur par défaut.
- Un seul administrateur reste possible ; en créer un second est un choix de l'organisateur, pas une obligation.
- Interdit : un rôle par défaut qui accorde `admin` ; contourner `last_admin_required` par une commande de réglage ou d'import ; décider un droit dans l'écran.

## Alternatives écartées

- **Créer les rôles de l'issue sous d'autres noms** : ils existent déjà sous ces noms. Écarté.
- **Rôle par défaut appliqué automatiquement à tout compte créé** : un droit accordé sans choix explicite. Écarté.
- **Refuser seulement la suppression du dernier `admin`** : lui retirer le rôle donne le même verrouillage. Écarté. _(Amendé le 2026-12-18 : remplace « le désactiver ou lui retirer le rôle » ; aucun compte n'a d'état actif ou inactif ; validé par le mainteneur.)_
