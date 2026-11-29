# Formules de compétition : référence technique

Pour l'usage de l'éditeur (briques, qualification, exemples), voir le guide : [FORMULES.md](FORMULES.md).

Cette page réunit les contrôles de structure, le mode expert, les notes d'implémentation et les renvois vers le code, les contrats et les décisions (ADR).

## Sommaire

- [Les contrôles de structure](#les-contrôles-de-structure)
- [Le mode expert](#le-mode-expert)
- [Notes d'implémentation](#notes-dimplémentation)
- [Référence technique](#référence-technique)

## Les contrôles de structure

Ces contrôles tournent à chaque changement dans l'éditeur. Un contrôle **bloquant** s'affiche sur la carte de la phase fautive et grise **Enregistrer**. Le moteur refuse aussi la formule si elle est enregistrée autrement (agent MCP, par exemple), avec le même message.

| Contrôle | Règle en clair | Exemple de message |
|---|---|---|
| **S1** | Il faut au moins une phase de combat (tour de poules, Tour Quest ou tableau), dans la formule et dans chaque branche d'une scission. | « au moins une phase de combat (tour de poules, Tour Quest ou tableau) » |
| **S2** | Une phase ne suit un tableau que si ce tableau s'arrête avant la finale. Un tableau arrêté doit être suivi d'un tour de poules ou d'une scission, précédé d'un tour de poules, et sans Tour Quest. La scission reste en dernier. | « tours de poules après le tableau : arrêter le tableau à N tireurs » |
| **S3** | Quand la qualification fixe un nombre, il suffit à la phase suivante : au moins la taille minimale d'une poule, au moins 2 pour un tableau, plus de N pour un tableau arrêté à N. | « tour 1 : 3 qualifié(s) pour des poules de 4 tireurs au moins » |
| **S4** | Ce nombre est compatible avec la phase suivante : il se répartit en poules de la taille voulue. Dans une scission par rang, la somme des parts reste sous l'effectif. Avec « têtes de poule », il y a au plus autant de poules que de qualifiés. | « tour 1 : 8 qualifiés ne se répartissent pas en poules de 6 à 7 tireurs » |
| **S5** | Chaque branche d'une scission se termine par une phase qui classe : un tour de poules ou un tableau complet, jamais un tableau arrêté. | « se termine par un tableau arrêté à 8 : finir par un tour de poules ou un tableau complet » |
| **S6** | Une phase commencée ne se retire pas, ne change pas de nature, et rien ne s'insère avant elle. La règle de qualification qui sort d'un tour de poules clos, ou qui mène à une phase commencée, ne change plus : les éliminés d'un tour clos sont fixés dès la clôture, et le classement final relit la formule, la coupe doit rester celle du tirage. Un tableau arrêté clos n'est pas concerné. | « phase déjà commencée (tableau) : elle ne se retire pas » |

Le contrôle S3 d'un pourcentage dépend de l'effectif : il ne bloque pas, il alimente les avertissements de la simulation.

**Avertissements** (non bloquants, dans l'aperçu à droite de l'éditeur) :

- plus de la moitié d'exempts au premier tour du tableau ;
- poules de moins de 4 tireurs ;
- moins de 4 qualifiés vers une phase de combat ;
- plus de 3 tours de poules.

## Le mode expert

Le mode expert se règle par la case **Mode expert**, en haut de l'éditeur. C'est une **préférence du poste**, éteinte par défaut. Elle ne change que ce que l'éditeur propose : une formule reste valide quel que soit le mode.

**Niveau simple** : tours de poules, tableau complet, réglages courants (taille des poules, touches, durées, qualification, petite finale, tous les classements).

**Le mode expert montre en plus :**

- les briques **Scission** et **Tour Quest** au bouton « + » ;
- le **tableau arrêté à N** ;
- la qualification **têtes de poule** ;
- **ex aequo à la barre** ;
- dans un tour de poules : répartition par cumul des tours, ordre des matchs libre ou en vagues, répartition par niveau, barème à zones ;
- dans le tableau : barème à zones (arme « Autre ») ;
- dans les réglages généraux : **compétition couplée**, **entrée en équipes**, **filtres du classement final**.

Une formule qui contient déjà une brique ou un réglage expert rallume le mode expert pour la durée de l'édition, même si votre préférence est éteinte. La case est alors grisée. Votre préférence ne change pas.

Ne confondez pas avec le réglage « mode expert » de l'épreuve, qui règle les pistes et les arbitres.

## Notes d'implémentation

- **Origine des exemples.** Les exemples A à G du guide viennent de la conception de la formule (#2013). A à D se construisent sans mode expert, E à G demandent le mode expert.
- **Contrôles et moteur.** Les contrôles S1 à S6 tournent dans l'éditeur à chaque changement. Le moteur applique les mêmes règles : une formule enregistrée par un autre chemin (agent MCP, par exemple) est refusée avec le même message.
- **S3 et pourcentage.** Le contrôle S3 d'un pourcentage dépend de l'effectif : il ne bloque pas, il alimente les avertissements de la simulation.
- **Modèle du Tournoi des rapières.** Modèle fourni `bpm/C/rapieres`, arme « Autre ». Le modèle porte les règles modernes, un tour en vagues (poules de 2 à 10, répartition par niveau, 5 touches et 180 secondes par défaut), l'entrée en binômes (niveaux Débutant, Intermédiaire, Expert), la qualification de tous les binômes vers un tableau (15 touches, 180 secondes, match pour la 3ᵉ place), les filtres du classement (catégorie, sexe, niveau, HANDI) et le départage d'une égalité en fin de temps par la victoire.
- **Mode de tableau des rapières.** C'est un réglage de la formule, modifiable tant que le tableau n'est pas tiré : Normal = tous qualifiés ; 3ᵉ place = match pour la 3ᵉ place ; Toutes les places = tous les classements ; Demi-finales = têtes de poule, 4 qualifiés, et match pour la 3ᵉ place. `specialMode` n'est plus écrit, il est lu en compatibilité (`src/shared/domain/formula/rapieresFormula.ts`).
- **Ex aequo à la barre.** Valeurs du réglage : `all` (défaut), `initial_ranking`, `draw` (tirage fait une fois à la coupe, jamais retiré, FIE o.73.2.f). Le barrage est reporté : la règle FIE par défaut est « tous qualifiés » (o.73.3) ; le barrage en 5 touches (o.86.2) concerne la 16ᵉ place exemptée du tableau préliminaire, et le livret 2 du Sabre Laser n'en fixe ni le format ni le score.
- **Épreuves existantes.** Une épreuve créée avant les formules se déroule à l'identique, rien n'est réécrit tant que sa formule n'est pas modifiée. Une épreuve de rapières enregistrée avant ces formules se rejoue et s'affiche à l'identique.

## Référence technique

Pour le code, les contrats et les décisions :

- [ADR-0036](adr/0036-formule-v2-arbre-par-phase.md) : le modèle de formule (arbre de phases, lecture par phase, stockage).
- [ADR-0037](adr/0037-deroule-genere-par-la-formule.md) : déroulé généré par la formule, zéro tour de poules, tableau arrêté à N.
- [ADR-0039](adr/0039-scission-competitions-filles.md) : scission, compétitions filles, compétition couplée, catégorie du tireur.
- [ADR-0040](adr/0040-ex-aequo-a-la-barre.md) : ex aequo à la barre (`all`, `initial_ranking`, `draw` ; barrage reporté).
- [ADR-0041](adr/0041-controles-structure-mode-expert.md) : contrôles S1 à S6 et mode expert.
- [ADR-0042](adr/0042-moteur-formules-multi-tours.md) : le moteur pilote les formules à plusieurs tours.
- [ADR-0043](adr/0043-rapieres-briques-generiques.md) : tour en vagues, têtes de poule, binômes, classements filtrés, fin du mode spécial.
- [API_CONTRACT.md](API_CONTRACT.md) et [MCP.md](MCP.md) : commandes et outils de l'agent (`updateCompetitionFormula`, `splitCompetition`, `closeTableauStage`, `launchPoolWave`…).

Le code de référence est dans `src/shared/domain/formula/` (règles) et `src/renderer/components/formula/` (éditeur).
