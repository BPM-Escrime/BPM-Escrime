# Guide des formules de compétition

Guide de l'organisateur. Il décrit ce que l'application fait aujourd'hui, rien de plus. Détail des contrôles de l'éditeur, mode expert et renvois vers le code : [FORMULES_TECHNIQUE.md](FORMULES_TECHNIQUE.md).

La formule dit comment se déroule une épreuve : combien de tours de poules, où placer le tableau, comment passer d'une phase à la suivante, si l'épreuve se scinde en plusieurs.

Le même éditeur sert à la création de l'épreuve et plus tard, dans **Organisation ▸ Formule**. Il fonctionne pour toutes les armes : une épreuve a une seule formule, quelle que soit l'arme. Si le réglage **Paramètres ▸ Système ▸ Nouvelle interface de formule (aperçu)** est décoché sur le poste, le même éditeur s'ouvre par **Actions ▾ ▸ Formule de compétition**.

## Sommaire

- [Les principes](#les-principes)
- [Exemples](#exemples)
- [Les modèles](#les-modèles)
  - [Catalogue fédéral](#catalogue-fédéral)
- [Les briques](#les-briques)
  - [Tour de poules](#tour-de-poules)
  - [Poule dédoublée](#poule-dédoublée)
  - [Poules de niveau](#poules-de-niveau)
  - [Tour Quest](#tour-quest)
  - [Tableau complet](#tableau-complet)
  - [Tableau arrêté à N](#tableau-arrêté-à-n)
  - [Entrées directes et effectif cible](#entrées-directes-et-effectif-cible)
  - [Abandon d'un tireur issu d'une phase antérieure](#abandon-dun-tireur-issu-dune-phase-antérieure)
  - [Scission en compétitions filles](#scission-en-compétitions-filles)
  - [Tour en vagues](#tour-en-vagues)
  - [Têtes de poule](#têtes-de-poule)
  - [Entrée en équipes (binômes)](#entrée-en-équipes-binômes)
  - [Classements filtrés](#classements-filtrés)
- [La qualification entre deux phases](#la-qualification-entre-deux-phases)
- [Les vérifications de l'éditeur](#les-vérifications-de-léditeur)
- [Le mode expert](#le-mode-expert)
- [Le relevé de cohérence et la simulation](#le-relevé-de-cohérence-et-la-simulation)
- [Rangs, classements et numéros de série (FFE, FIE)](#rangs-classements-et-numéros-de-série-ffe-fie)

## Les principes

- La formule est une **suite de phases** entre l'**Appel** et le **Classement final**. L'Appel et le Classement final sont toujours là : on ne les ajoute pas.
- L'éditeur affiche une **frise** : Appel, vos phases, Classement final. Entre deux cases, un bouton « + » propose seulement les briques permises à cet endroit. On ne peut donc pas construire une formule absurde.
- Chaque phase porte **ses propres réglages** : touches, durée, taille des poules. Le tour 2 peut avoir d'autres touches que le tour 1.
- Une phase **commencée** est protégée : on ne peut ni la retirer, ni changer sa nature, ni insérer une phase avant elle. La règle de qualification qui en sort ne change plus non plus.
- Une épreuve créée avant ces formules se déroule à l'identique. Rien n'est réécrit tant que vous ne modifiez pas sa formule.

## Exemples

Les exemples A à D se construisent sans mode expert. E à G demandent le mode expert. Chaque exemple montre l'enchaînement des phases dans la frise, puis comment l'obtenir.

### A : Standard

Un tour de poules, puis le tableau.

```
Appel → Poules (80 % de qualifiés) → Tableau → Classement final
```

Réglez la qualification du tour de poules sur **Top %**, 80.

### B : deux tours de poules

```
Appel → Poules tour 1 (tous qualifiés) → Poules tour 2 (24 qualifiés) → Tableau → Classement final
```

Ajoutez un tour de poules avec « + », puis réglez la qualification du tour 2 sur **Nombre fixe**, 24. L'éditeur vérifie que 24 qualifiés se répartissent dans la taille de poule du tour 2.

### C : poules seules

```
Appel → Poules → Classement final
```

Retirez le tableau. Le classement final est celui des poules.

### D : tableau direct

```
Appel → Tableau (placement au classement d'entrée) → Classement final
```

Retirez le tour de poules. À la sortie de l'Appel, le tableau est placé d'après le classement d'entrée, sans poules. Les tireurs à rang d'entrée égal sont départagés par tirage au sort, et les non classés sont tirés au sort à la suite des classés, avec la graine du tableau, quel que soit le placement (strict compris). Le PV de tirage porte la mention « non classé · tiré au sort » ou « départagé par tirage ».

### E : tableau intercalé, poule finale

```
Appel → Poules → Tableau arrêté à 8 → Poule finale de 8 → Classement final
```

Mode expert. Réglez le tableau sur **Quand il reste 8 tireurs** : un tour de poules est ajouté après. Réglez sa taille de poule sur 8. Les 8 restants se classent dans la poule finale, puis viennent les éliminés du tableau, puis ceux des poules.

### F : scission par rang, tableaux A et B

```
Appel → Poules (tous qualifiés) → Scission par rang
                                    ├─ Tableau A : rangs 1 à 16, tableau 15 touches
                                    └─ Tableau B : le reste, tableau 10 touches
```

Mode expert. Critère **rang**, branche A à 16 tireurs, branche B « le reste ». Chaque branche devient une compétition fille classée à part : classement A de 1 à 16, classement B numéroté depuis 1.

### G : scission par sexe

```
Appel → Poules mixtes → Scission par sexe
                          ├─ Hommes : tableau
                          └─ Dames : tableau
```

Mode expert. Deux façons de la jouer :

- **Compétition couplée** : cochez **Les deux branches restent dans l'épreuve (compétition couplée, tableaux séparés)**. Les deux tableaux se jouent dans la même épreuve, avec un classement par sexe.
- **Compétitions filles** : sans cette case, chaque sexe devient une compétition fille.

### H : le Tournoi des rapières

Modèle fourni avec l'arme « Autre ». Il se choisit à la création comme n'importe quel modèle.

```
Appel → Tour en vagues (binômes, par niveau) → Tableau → Classement final
```

Ce que contient le modèle :

- **règles modernes** ;
- **un tour en vagues**, poules de 2 à 10, répartition **par niveau**, 5 touches et 180 secondes par défaut ;
- **entrée en binômes**, niveaux Débutant, Intermédiaire, Expert ;
- tous les binômes sont qualifiés pour le **tableau** (15 touches, 180 secondes, match pour la 3ᵉ place) ;
- **filtres du classement** : catégorie, sexe, niveau, HANDI ;
- départage d'une égalité en fin de temps par la victoire.

Le **mode de tableau** est un réglage de la formule, modifiable tant que le tableau n'est pas tiré :

| Mode              | Réglage dans la formule                                |
| ----------------- | ------------------------------------------------------ |
| Normal            | Tous qualifiés                                         |
| 3ᵉ place          | Match pour la 3ᵉ place                                 |
| Toutes les places | Tous les classements                                   |
| Demi-finales      | Têtes de poule, 4 qualifiés, et match pour la 3ᵉ place |

Une épreuve de rapières enregistrée avant ces formules se rejoue et s'affiche à l'identique.

## Les modèles

À la création, un modèle est présélectionné d'après l'arme, la catégorie et le type (individuel ou équipes). Un résumé tient sur une ligne, par exemple « Poules 5 touches → Tableau 15 touches ». **Personnaliser la formule** ouvre l'éditeur.

Modèles fournis :

- Épée, fleuret, sabre, Sabre Laser : **Standard**, **2 tours de poules + tableau**, **Poules seules**, pour chaque catégorie, en individuel et en équipes.
- Arme « Autre » : **Standard** et **Tournoi des rapières** (voir [exemple H](#h--le-tournoi-des-rapières)).
- Modèles fédéraux FIE, FFE et ASL, par saison : voir [Catalogue fédéral](#catalogue-fédéral).

Un modèle fourni ne se modifie jamais. On le charge, on l'ajuste, puis **Enregistrer comme modèle** crée une copie personnelle. Les modèles personnels se renomment et se suppriment.

Un badge dit où vous en êtes :

| Badge                    | Sens                                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| **Standard**             | La formule est celle du modèle.                                                                 |
| **Adaptée · N écart(s)** | Vous êtes parti d'un modèle et avez changé N réglages. **Revenir au modèle** annule les écarts. |
| **Libre**                | Formule composée à la main, sans modèle.                                                        |

**Comprendre les formules** (bouton à côté du sélecteur, création et configuration de la formule) : une fenêtre liste les modèles proposés et explique celui que vous choisissez dans la liste, sans l'appliquer : à qui il s'adresse (armes, catégories, sexes, individuel ou équipes, championnat, effectif), son déroulé phase par phase (poules, qualification, tableau préliminaire, entrées directes, mode de tirage, places tirées, rencontres par équipes), sa saison et ses articles de règlement. Le texte est lu sur la formule du modèle : un modèle personnel s'explique de la même façon.

### Catalogue fédéral

Les modèles fédéraux reprennent les formules des règlements fournis, un fichier par source et saison (saison du document). Chacun cite ses articles. Tous portent le badge **À valider** : ils restent utilisables, mais attendent la relecture d'un arbitre ou d'un DT avant de passer « validés ».

**Modèle proposé à la création.** À l'import d'un XML de l'extranet dans **Nouvelle compétition**, le modèle le mieux adapté est choisi d'office, avec sa raison (par exemple « Championnat N2 · domaine national · dames · individuel · M17 · Fleuret »). Le classement retient, dans l'ordre : le championnat, le domaine (international, national, régional, ligue, entre clubs), le sexe, l'effectif importé, la catégorie et l'arme précises, un modèle validé, la saison la plus récente. Un modèle d'un autre sexe, ou hors de sa tranche d'effectif, n'est pas proposé. Un modèle d'un autre niveau (national pour une épreuve régionale ou départementale, FIE pour une épreuve nationale) reste dans la liste, mais après les autres : une épreuve régionale reçoit donc le **Standard**. Le niveau se lit dans le domaine de l'extranet, sinon dans le niveau d'un fichier BellePoule, sinon dans le titre (« Régional(e) », « ER3 »…). Sans XML, le **Standard** reste proposé. Vous pouvez choisir un autre modèle ou composer une formule libre. Si vous changez l'arme, la catégorie, le type ou le sexe, la formule revient au standard.

Points communs :

- touches et chronos : valeurs par défaut de BPM (les règles du jeu ne sont pas fournies) ;
- quand un article dit « jusqu'à N % d'éliminés » ou laisse le nombre d'éliminés au DT, le modèle prend N % (20 % pour la FIE) : **à régler par le DT** ;
- séparation dans les poules : par club puis par région (défaut du tirage) ; pour la FIE, activez le critère **Nation** au tirage (o.68.2) ;
- dans les fichiers de l'extranet, le champ « Championnat » vaut « FFE » : le championnat est donc aussi cherché dans le titre de l'épreuve (par exemple « Demi-finale des championnats de France par équipe »). Une « Epreuve National(e) 3 » est une épreuve du circuit national : elle ne propose pas le modèle du championnat N3.

**FIE, saison 2026-2027** (Règlement d'organisation, août 2026) :

| Modèle                                                                | Formule                                                                                                                                                                                                                                                                                                       | Articles                                | Statut    |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | --------- |
| Mixte A · Championnats du monde, Coupe du monde et Grand Prix seniors | 16 exemptés (rang d'entrée 1 à 16), poules de 7 et 6, 30 % d'éliminés (DT, 20 à 30 %), tableau préliminaire jusqu'à 32 sans les 16 premiers des poules, tableau de 64 en trois blocs (exemptés tirés par paires jusqu'au rang 16), sans 3e place ; barrage en 5 touches pour la 16e place des poules (o.86.2) | o.67, o.68, o.72, o.73, o.83-o.88       | À valider |
| Mixte B · Mondiaux et Coupe du monde M17 / M20                        | Poules de 7 et 6, 20 % d'éliminés (DT), tableau intégral sans 3e place                                                                                                                                                                                                                                        | o.67, o.68, o.72, o.73, o.76, o.89-o.94 | À valider |
| Mixte B · Championnats de zone (M17, M20, seniors)                    | Idem                                                                                                                                                                                                                                                                                                          | o.67, o.68, o.72, o.73, o.76, o.89-o.94 | À valider |
| Vétérans individuel                                                   | Poules de 7 et 6 sans éliminé (poule unique sous 10), tableau en 10 touches                                                                                                                                                                                                                                   | o.67, o.118                             | À valider |
| Équipes · Championnats du monde (M20, seniors)                        | Tableau seul, 3 + 1 remplaçant, relais FIE, tirage strict, non classées tirées au sort, places jusqu'à la 16e                                                                                                                                                                                                 | o.97-o.99, annexe B                     | À valider |
| Équipes · Coupe du monde (M20, seniors)                               | Idem, 4 têtes placées puis tirage par paires                                                                                                                                                                                                                                                                  | o.100-o.102.1                           | À valider |
| Équipes vétérans                                                      | Tableau seul, 3 + 2 remplaçants, relais à 45 touches, 3e place, places jusqu'à la 16e, rang saisi                                                                                                                                                                                                             | o.119.2, annexe B                       | À valider |

**FFE fleuret, saison 2025-2026** (règlement sportif fleuret, 01-09-2025). Quand la formule d'un même championnat diffère entre dames et hommes, il y a un modèle par sexe.

| Modèle                                                               | Formule                                                                                                                                                                                                                 | Articles                              | Statut    |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | --------- |
| Épreuve nationale sur 1 jour, Semaine du fleuret (M17, M20, seniors) | Poules de 7 ou 6, jusqu'à 30 % d'éliminés, tableau                                                                                                                                                                      | 18.3, 19.1.2, 19.2.2, 23.1 (province) | À valider |
| Épreuve nationale M17 dames sur 1,5 jour                             | Qualificative : poules de 7 ou 6, jusqu'à 30 % d'éliminées, 17 directes, tableau jusqu'à 32 ; nationale de 49 (effectif cible) en poules de 7, 42 qualifiées, tableau ; barrage non géré (départage à la coupe)         | 19.1.1                                | À valider |
| Épreuve nationale M17 / M20 hommes sur 1,5 jour                      | Qualificative : poules de 7 ou 6, jusqu'à 30 % d'éliminés, 34 directs, tableau jusqu'à 64 ; nationale de 98 placés selon la qualificative, poules de 7, 88 qualifiés, tableau ; barrage non géré (départage à la coupe) | 19.2.1                                | À valider |
| CdF M17 / M20 N1 ; N2 hommes                                         | Poules de 6 ou 5, sans éliminé, tableau                                                                                                                                                                                 | 21.1, 21.2                            | À valider |
| CdF M17 / M20 N2 dames ; N3 hommes                                   | Poules de 7 ou 6, jusqu'à 20 % d'éliminés, tableau                                                                                                                                                                      | 21.3, 21.4                            | À valider |
| CdF seniors N1 ; N2 hommes                                           | Tableau sans poule                                                                                                                                                                                                      | 24.1, 24.2                            | À valider |
| CdF seniors N2 dames                                                 | Poules de 7 ou 6, sans éliminée, tableau                                                                                                                                                                                | 24.3                                  | À valider |
| CdF seniors N3 hommes                                                | Poules de 7 ou 6, jusqu'à 20 % d'éliminés, tableau                                                                                                                                                                      | 24.4                                  | À valider |
| Challenge de France M13                                              | Poules de 7 ou 6, sans éliminé, tableau (4 et 8 touches)                                                                                                                                                                | 16.1, 16.2                            | À valider |
| Fête des Jeunes M15, ½ finale et finale                              | Poules de 7 ou 6, sans éliminé, tableau                                                                                                                                                                                 | 17.1.3, 17.1.4                        | À valider |
| Équipes seniors N1 ; N2 hommes                                       | Tableau seul, tirage par paires, toutes les places, rang saisi                                                                                                                                                          | 25.1, 9.2.2                           | À valider |
| Équipes seniors N2 dames ; N3 hommes                                 | Tableau seul, 3e place et places 5 à 8, numéros de série                                                                                                                                                                | 25.2, 25.3, 9.2.1                     | À valider |
| Équipes M17 / M20, ½ finale                                          | Tableau seul, toutes les places jusqu'à la 16e, numéros de série                                                                                                                                                        | 20, 9.2.1                             | À valider |
| Équipes M17 / M20, CdF N1 et N2                                      | Tableau de 8, 3e place et places 5 à 8, numéros de série                                                                                                                                                                | 21.5.1, 9.2.1                         | À valider |
| Équipes M17 / M20, CdF N3                                            | Tableau seul, 3e place, numéros de série                                                                                                                                                                                | 21.5.2, 21.5.3, 9.2.1                 | À valider |

**FFE épée, saison 2025-2026** (règlement sportif épée, version du 11-09-2025). Même méthode que le fleuret : un modèle n'existe que si le règlement donne la formule, avec ses propres articles (poules de 7 ou 6 en championnat de France M17 / M20 N1 et N2, 25 % d'éliminés en N3 M17 / M20 hommes…).

| Modèle                                                                | Formule                                                                                                                                                                                                                                                                                                                           | Articles         | Statut    |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | --------- |
| Épreuve nationale dames sur 1 jour (M17, M20, seniors)                | Poules de 7 ou 6, jusqu'à 30 % d'éliminées, tableau                                                                                                                                                                                                                                                                               | 18.3, 19.1, 23.1 | À valider |
| Semaine de l'épée hommes sur 1 jour (M17, M20, seniors)               | Idem (motif « Semaine de l'épée » cherché dans le titre)                                                                                                                                                                                                                                                                          | 18.1, 18.3       | À valider |
| Épreuve nationale M17 / M20 hommes sur 1,5 jour (plus de 96 inscrits) | Qualificative : poules de 7 ou 6, jusqu'à 20 % d'éliminés, 32 directs (ex aequo par le classement initial), tableau jusqu'à 64 ; nationale de 96 (effectif cible) placés selon la qualificative, poules de 6, 64 qualifiés avec barrage en 5 touches à la coupe, tableau sans repêchage                                           | 19, 19.2         | À valider |
| Épreuve nationale seniors hommes (qualificative et nationale)         | Qualificative open : poules de 7 ou 6, jusqu'à 30 % d'éliminés, X directs qui complètent les 96 (ex aequo par le classement initial), tableau jusqu'à 64 ; nationale de 96 : jusqu'à 16 du top 64 FIE (numéro de série ≤ 1000), 16 premiers FFE (numéro > 1000), les X et les 64, poules de 6, 64 qualifiés avec barrage, tableau | 9.2, 23.2        | À valider |
| CdF M17 / M20 N1 ; N2 hommes                                          | Poules de 7 ou 6, sans éliminé, tableau                                                                                                                                                                                                                                                                                           | 21.1, 21.2       | À valider |
| CdF M17 / M20 N2 dames                                                | Poules de 7 ou 6, jusqu'à 20 % d'éliminées, tableau                                                                                                                                                                                                                                                                               | 21.3             | À valider |
| CdF M17 / M20 N3 hommes                                               | Poules de 7 ou 6, jusqu'à 25 % d'éliminés, tableau                                                                                                                                                                                                                                                                                | 21.4             | À valider |
| CdF seniors N1 ; N2                                                   | Tableau sans poule                                                                                                                                                                                                                                                                                                                | 25.1, 25.2       | À valider |
| CdF seniors N3                                                        | Poules de 7 ou 6, jusqu'à 20 % d'éliminés, tableau                                                                                                                                                                                                                                                                                | 25.3, 25.4       | À valider |
| Challenge de France M13                                               | Poules de 7 ou 6, sans éliminé, tableau (4 et 8 touches)                                                                                                                                                                                                                                                                          | 16.1, 16.2       | À valider |
| Fête des Jeunes M15, ½ finale et finale                               | Poules de 7 ou 6, sans éliminé, tableau                                                                                                                                                                                                                                                                                           | 17.1.3, 17.1.4   | À valider |
| Équipes seniors, finale N1 et N2                                      | Tableau seul, 3 + 1 remplaçant, toutes les places, rang saisi                                                                                                                                                                                                                                                                     | 26.1, 9.2.2      | À valider |
| Équipes seniors N3                                                    | Tableau seul, 3e place et places 5 à 8, numéros de série                                                                                                                                                                                                                                                                          | 26.2, 9.2.1      | À valider |
| Équipes M17 / M20, CdF N1 et N2                                       | Tableau de 8, 3e place et places 5 à 8, rang saisi puis numéros de série                                                                                                                                                                                                                                                          | 21.5.1, 9.2.1    | À valider |
| Équipes M17 / M20, CdF N3                                             | Tableau seul, 3e place, numéros de série                                                                                                                                                                                                                                                                                          | 21.5.2, 9.2.1    | À valider |

**ASL (Sabre Laser), saison 2026-2027** (livret 2 « Combat sportif », septembre 2026), individuel seulement, pratique mixte :

| Modèle                              | Formule                                                                                                        | Articles                 | Statut    |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------ | --------- |
| Épreuve nationale senior            | ASL Compétition : poules de 8 au plus (5 à 8, DT), 15 points en 3 minutes, 64 qualifiés, tableau avec 3e place | X.2, IX.2.2-IX.2.4, IX.5 | À valider |
| Épreuve internationale senior       | Idem                                                                                                           | X.3, IX                  | À valider |
| Championnat de France senior (CFSL) | Version CFSL : 40 qualifiés                                                                                    | X.4, IX                  | À valider |
| Championnat de France M17 (CFSL)    | ASL Compétition                                                                                                | XI.2, IX                 | À valider |

Non livrés, faute de brique ou de source : FIE équipes de zone, Jeux olympiques ; FFE fleuret seniors sur 1,5 jour (23.1 Île-de-France, 23.2 : entrées par les classements FIE et FFE, non par une plage du rang d'entrée), M23 et vétérans (catégories absentes), Fête des Jeunes M15 par équipes, M13 mixte par équipes, vétérans par équipes ; FFE épée : nationale M17 / M20 hommes de 96 inscrits ou moins (19 : une journée sans qualificative, formule non donnée), M23 et vétérans (catégories livrées, modèles pas encore écrits), Fête des Jeunes M15 par équipes, M13 mixte par équipes, vétérans par équipes, équipes seniors dames N1 et N2 (24.1, poule unique de 16 équipes sur 3 épreuves), ½ finale seniors hommes N1 et N2 (24.2) et ½ finale par équipes M17 / M20 (20.1, taille des poules d'équipes non donnée) ; FFE sabre (règlement non fourni) ; ASL formule Quest, pré-tournoi, équipes.

## Les briques

### Tour de poules

Chaque tour de poules est une case de la frise. On peut en enchaîner jusqu'à **5**. Au-delà de 3, un avertissement vous invite à vérifier la durée de l'épreuve.

Zéro tour de poules est permis : le tableau se place alors directement d'après le classement d'entrée (voir [exemple D](#d--tableau-direct)).

Réglages courants :

- **taille des poules** : minimum et maximum de tireurs ;
- **touches** et **durée** d'un match ;
- **pistes par poule** : 1 par défaut ; avec 2 ou plus, chaque poule se tire sur plusieurs pistes à la fois (voir [poule dédoublée](#poule-dédoublée)) ;
- **qualification** vers la phase suivante : voir [la qualification](#la-qualification-entre-deux-phases).

Réglages avancés (mode expert, dans « Réglages avancés ») :

- **répartition de ce tour** (à partir du tour 2) : d'après le classement du tour précédent, ou d'après le cumul des tours joués ;
- **classement de ce tour** (à partir du tour 2) : le tour seul, ou le cumul des tours joués (victoires, matchs et touches additionnés). Ce classement fait la coupe, l'entrée au tableau et le classement final des éliminés des poules. Les éliminés d'un tour précédent restent derrière. Changer ce réglage recalcule aussitôt le classement. L'encadré **Origine du classement** des onglets Classement et Résultats, et les PDF du classement général et du classement final, rappellent ce choix pour chaque tour. Il ne change plus une fois le tour clos, ou une fois le tableau tiré pour le dernier tour ;
- **ordre des matchs** : ordre FIE, ordre libre (rondes), vagues, vagues classiques (voir [tour en vagues](#tour-en-vagues)). L'ordre libre n'est pas proposé pour l'arme « Autre » ;
- **répartition dans les poules** : serpentin sur le classement, par niveau (voir [entrée en équipes](#entrée-en-équipes-binômes)), ou **par rang** à partir du tour 2 (voir [poules de niveau](#poules-de-niveau)) ;
- **barème à zones** (arme « Autre ») ;
- **ex aequo à la barre** (voir [la qualification](#la-qualification-entre-deux-phases)).

### Poule dédoublée

Une poule dédoublée se tire sur **plusieurs pistes à la fois**, avec un arbitre par piste. Tous les tireurs se rencontrent, comme dans une poule ordinaire, mais la poule dure deux fois moins longtemps sur 2 pistes. Exemple : une poule de 8 (28 matchs) sur les pistes 4 et 5, environ 80 minutes au lieu de 160.

- **Dans la formule**, « Pistes par poule » règle toutes les poules du tour (1 à 4). Il faut au moins 2 tireurs par piste : 2 pistes demandent des poules de 4 tireurs au moins. Un tour en vagues reste sur une piste. Le réglage est figé une fois le tour tiré.
- **Dans la préparation** (mode expert), chaque poule a son nombre de pistes et sa première piste. Vous dédoublez ainsi une seule poule, ou ramenez une poule à une piste. Sans mode expert, la carte de la poule affiche ses pistes (« Pistes 1-2 »).
- **L'ordre des matchs** est fait de créneaux : sur 2 pistes, deux matchs sans tireur commun se tirent en même temps. Les matchs de rang impair vont sur la première piste, ceux de rang pair sur la seconde. Les matchs enchaînés d'un tireur sont limités. L'ordre FIE ne s'applique pas à une poule dédoublée.
- **Après le lancement**, le bouton de piste de la poule la déplace sur d'autres pistes, en gardant le même nombre. Pour changer le nombre de pistes, passez par **Repréparer**.
- **Les arbitres** : un arbitre principal par piste, dans l'ordre des pistes, chacun sur les matchs de sa piste. L'affectation automatique donne une piste à chaque arbitre.
- **La feuille de poule** porte les pistes en tête (un QR code par piste avec la saisie distante) et la piste de chaque match.
- **Le plan de la journée** place la poule sur ses pistes à la fois, avec un arbitre par piste.

- **Les tablettes et les écrans d'arène** : chaque piste de la poule a son arène, qui joue les matchs de sa piste dans l'ordre. Un match dont un tireur est encore sur l'autre piste attend : l'arène prend le suivant de sa piste. Si tous ses matchs restants attendent, l'arène reste en attente et repart dès que l'autre piste finit son match. La tablette propose les seuls matchs de sa piste, avec l'arbitre de la piste.
- **La feuille de poule distante** (`/poule`) montre la poule entière, avec « Pistes 4-5 » en tête et la piste de chaque match.
- **Le tableau des pistes de la journée** déplace la poule en entier : la piste choisie et la suivante si elle est libre, sinon des pistes libres voisines, consécutives quand c’est possible.

### Poules de niveau

À partir du 2ᵉ tour de poules, la répartition **par rang** réunit les tireurs de même niveau : les meilleurs du tour précédent ensemble en poule 1, les suivants en poule 2, et ainsi de suite. Usage : jeunes, animation, où chacun tire contre des tireurs de son niveau.

- **Dans la formule** (mode expert), « Répartition dans les poules » du tour 2 ou suivant : **Par rang (poules de niveau)**. L'option n'est pas proposée au premier tour, réparti sur l'ordre d'entrée.
- **Après une scission** : le premier tour de poules d'une branche peut être réparti par rang. L'épreuve fille née de la scission l'est sur le classement hérité de l'épreuve d'origine (rang de chaque tireur dans sa branche) ; dans sa propre formule, l'option est proposée dès le premier tour.
- **Chaque poule prend un bloc de rangs qui se suivent**, dans l'ordre du tour : entrants directs en tête, puis classement du tour précédent (ou cumul des tours, selon « répartition de ce tour »). Exemple : 20 tireurs en 3 poules donnent les rangs 1 à 7, 8 à 14 et 15 à 20. Si les poules sont inégales, les plus grandes sont en tête.
- **Pas de séparation par club, région ou nation** : le rang prime. À la préparation, ces critères sont grisés. Vous pouvez toujours déplacer un tireur à la main.
- **Le classement du tour ne change pas** : il se calcule sur tous les tireurs du tour, comme d'habitude. Un tireur qui gagne tous ses matchs dans une poule de rangs moins bons peut finir devant un tireur d'une poule de meilleurs rangs.
- Refusée pour une épreuve par équipes en relais ; admise avec l'entrée en binômes.

### Tour Quest

Réservé au **Sabre Laser**, en mode expert.

Le Tour Quest se place juste après l'Appel, ou après un seul tour de poules. Avec des poules préliminaires, vous réglez le **nombre de qualifiés des poules vers le Tour Quest**. Sans poules préliminaires, la formule est Tour Quest → Tableau.

Un combattant exclu (carton noir) sort du classement du Tour Quest, classé dernier. Ses adversaires gardent les points, victoires et touches acquis contre lui sur les combats disputés (livret 2 de l'ASL, VIII.7). Une épreuve créée avant cette règle garde l'ancien calcul : les combats de l'exclu y sont annulés. Les poules Sabre Laser ne changent pas : les combats d'un exclu y restent annulés.

Il ne se combine ni avec un tableau arrêté, ni avec une scission. Le déroulé complet du Sabre Laser est dans [PROCEDURE_SABRE_LASER.md](PROCEDURE_SABRE_LASER.md).

### Tableau complet

Le tableau va jusqu'à la finale. Rien ne peut le suivre : le classement final vient après lui.

Réglages courants : **touches** (0 = sans limite), **durée**, **Petite finale (3e place)**, **placement**.

**Placement** (mode de tirage), en mode normal :

| Placement           | Effet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Strict** (défaut) | Au rang : tête de série 1 contre la dernière.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Par paires**      | Le « tirage au sort par groupes de 2 » de la FIE (o.87.2, o.102.1) et de la FFE (25.1) : les rangs 1-2, 3-4, 5-6… sont tirés au sort sur les deux emplacements de leur paire. Deux champs facultatifs le bornent : **Rangs placés avant les paires** (0 par défaut ; 4 en Coupe du monde par équipes : les paires commencent au rang 5) et **Dernier rang tiré par paires** (16 pour un tableau de 64 ; au-delà, placement strict ; vide : jusqu'au dernier qualifié). Les non classés restent tirés au sort à la suite. |
| **Par groupes**     | Les rangs 1 et 2 sont placés ; les rangs 3-4, 5-8, 9-16… sont tirés au sort sur les emplacements de leur groupe. Convention du logiciel, sans source FIE ni FFE, pour les épreuves libres.                                                                                                                                                                                                                                                                                                                               |
| **Intégral**        | Tous les qualifiés sont tirés au sort sur les emplacements 1 à N.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

Le tirage n'attribue que des emplacements : le rang d'entrée (classement des éliminés d'un même tour) reste celui du classement ; taille, exemptions et barrages ne changent pas. Avant de valider le tableau, le DT choisit **Tirage par la machine** ou **Tirage manuel**.

- **Par la machine** : le champ facultatif **Graine** est passé au moteur. Vide, le moteur tire la graine et l'affiche sur l'écran du tableau avec le mode. La même graine redonne le même tableau. Le bouton **Rejouer avec cette graine** refait ce tirage (confirmation si des matchs sont joués).
- **Manuel** : le DT fait le tirage lui-même (pile ou face, chapeau) et le saisit. Chaque paire est listée avec ses deux emplacements, un clic désigne qui prend celui du haut. Pour un groupe, il choisit l'emplacement de chacun. Les ex aequo et les non classés se rangent de même. Le moteur refuse une saisie qui sort un qualifié de son bloc. Un tirage manuel n'a pas de graine.
- Le bouton **Imprimer le PV de tirage** édite le procès-verbal : épreuve, tableau, date et heure, mode, graine (ou « tirage manuel »), et pour chaque qualifié son rang d'entrée, son club, son emplacement.

Le placement vaut aussi pour une branche de scission et pour un tableau d'équipes. Une fois le tableau tiré, il ne change plus, ses bornes non plus. Les bornes ne se règlent qu'avec le tirage par paires. Sans formule enregistrée : strict. Détail technique : [FORMULES_TECHNIQUE.md](FORMULES_TECHNIQUE.md#tirage-du-tableau).

Réglage avancé : **tous les classements** (les perdants de chaque tour forment un tableau de classement). Cette case reste visible hors mode expert, en individuel comme en équipes. Dessous, la liste **Places tirées jusqu'à** (« toutes » par défaut, sinon 4, 8, 16, 32, 64, 128 ou 256) borne les places tirées : un tableau de classement n'est créé que si sa première place ne dépasse pas la borne ; les places au-delà se classent par tour atteint, puis par rang d'entrée, avec des rangs distincts, en individuel comme en équipes (FIE o.98.3). La taille du tableau, les barrages (individuel) et les exempts (équipes) ne changent pas. Une fois le tableau tiré, la borne ne change plus. Voir [FORMULES_TECHNIQUE.md](FORMULES_TECHNIQUE.md#toutes-les-places-et-export-xml).

Pour poursuivre l'épreuve après un tableau, il faut l'[arrêter à N](#tableau-arrêté-à-n). Un tableau complet termine la formule.

#### Consolante

Réglage avancé de la phase tableau, liste **Consolante** : un second tableau pour les éliminés, avec son propre podium. Pratique d'animation (jeunes, club) : aucun règlement FIE ni FFE ne la prévoit.

| Entrants                                            | Qui joue                                                   | Création                 |
| --------------------------------------------------- | ---------------------------------------------------------- | ------------------------ |
| **Éliminés des poules**                             | les tireurs non qualifiés au tour de poules juste avant    | au tirage du tableau     |
| **Perdants du premier tour du tableau**             | les perdants du premier tour joué (exempts exclus)         | à la fin du premier tour |
| **Éliminés des poules et perdants du premier tour** | les deux : perdants du premier tour d'abord, puis éliminés | à la fin du premier tour |

- Placement strict au classement officiel, exempts aux premiers rangs, sans tirage. Case **Petite finale de la consolante** pour la 3e place.
- Ses matchs suivent les touches et la durée du tableau. Ils vont aux pistes, aux arbitres et aux tablettes comme ceux du tableau.
- L'écran du tableau l'affiche sous le tableau principal ; l'arbre imprimé la reprend. La phase Résultats attend la fin de la consolante.
- Corriger le premier tour du tableau : possible tant qu'aucun match de la consolante n'est joué (elle se reconstruit). Ensuite, effacer d'abord les scores de la consolante.
- **Le classement officiel ne change pas** : classement final, PDF du classement, `.fff`, XML et publication l'ignorent. Son classement s'affiche sous le classement officiel, avec son PDF.
- Refusée : en équipes, sur un tableau arrêté ou celui qui le suit, perdants du premier tour avec **tous les classements**, éliminés des poules sans tour de poules juste avant. Une fois le tableau tiré, le réglage ne change plus.

Détail technique : [FORMULES_TECHNIQUE.md](FORMULES_TECHNIQUE.md#consolante).

### Tableau arrêté à N

Mode expert. Le tableau s'arrête quand il reste **N tireurs** (2, 4, 8, 16, 32, 64 ou 128). Les tireurs restants passent à la phase suivante : un **tour de poules**, une [scission](#scission-en-compétitions-filles), ou un **tableau** (tableau préliminaire). Il faut au moins un tour de poules avant ce tableau. Dans la frise, le tableau qui suit s'appelle « Tableau 2 ».

Pendant l'épreuve :

- les matchs se jouent jusqu'à ce qu'il reste N tireurs ;
- un bandeau au-dessus du tableau propose **Passer à la phase suivante** une fois les tours joués. Une confirmation indique combien de tireurs passent et combien sont éliminés ;
- le tableau clos reste consultable en lecture seule ;
- les tours après l'arrêt ne se jouent pas : leur score est refusé.

Classement des éliminés du tableau : par tour atteint (le plus loin devant), puis, à tour égal, par rang d'entrée dans le tableau. Au classement final : les N restants selon la phase suivante, puis les éliminés du tableau, puis les éliminés des poules.

Tableau qui suit le tableau arrêté : après **Passer à la phase suivante**, le bouton **Générer le tableau** tire le tableau suivant, avec ses propres réglages (placement, petite finale, toutes les places). Les restants y entrent à leur rang d'entrée dans le tableau arrêté.

### Entrées directes et effectif cible

Mode expert, sur la carte d'un tour de poules ou d'un tableau (pas sur la première phase, pas en équipes). Détail technique : [FORMULES_TECHNIQUE.md](FORMULES_TECHNIQUE.md#entrées-directes-et-effectif-cible).

- **Entrées directes** : des tireurs commencent l'épreuve à cette phase, sans jouer les phases d'avant. Chaque entrée désigne une **source** et une **plage** :
  - **ordre d'entrée de l'épreuve** : une plage de places, par exemple les places 1 à 16 (les 16 premiers de l'ordre d'entrée : rang d'entrée, puis tirage des ex aequo et non classés ; pas les numéros de série, qui commencent à 1001). L'ordre d'entrée est figé au tirage du premier tour ;
  - **numéros de série** (source « ordre d'entrée de l'épreuve », choix « numéros de série ») : les tireurs dont le numéro de série est dans l'intervalle, par exemple « jusqu'à 1000 » pour le top 64 FIE (numéros 936 à 999), « à partir de 1001 » pour le classement FFE. « Au plus » limite le nombre : les premiers de l'ordre d'entrée parmi eux (« au plus 16 »). Les non classés n'entrent jamais par cette voie ;
  - **une phase antérieure** : par exemple les 16 premiers des poules, ou les 32 premiers du tour 1. Case **complète l'effectif** : la plage n'a pas de fin, elle prend autant de tireurs qu'il en manque pour atteindre l'effectif cible, après les entrées par l'ordre d'entrée présentes et les qualifiés du tableau arrêté qui précède la phase (le « X » de l'épreuve nationale épée hommes senior). Une seule par phase ; elle exige un effectif cible et un tableau arrêté juste avant la phase.

  « Au rang » vide : jusqu'au dernier. Deux entrées ne prennent pas les mêmes tireurs d'une même source (deux intervalles de numéros disjoints ne se chevauchent pas ; une plage de places et des numéros de série, toujours). Une phase intermédiaire ne compte pas ces tireurs : ils ne sont ni répartis, ni qualifiés par elle.

- **Ordre d'entrée de la phase** : les entrées directes dans l'ordre de la liste, puis les qualifiés de la phase précédente. Chaque bloc garde son classement : le rang d'entrée, le classement de la phase désignée, ou pour les qualifiés l'ordre habituel (restants d'un tableau arrêté à leur rang d'entrée dans ce tableau). Un tour de poules répartit cet ordre en serpentin. Un tableau le place sur la grille et son placement s'y applique (par paires jusqu'au rang 16, par exemple). Le rang d'entrée des matchs et le classement des éliminés d'un même tour suivent cet ordre.
- **Effectif cible** : l'effectif que la phase réunit (« tableau de 64 », « nationale de 96 »). Le nombre de qualifiés pris dans la phase précédente vaut l'effectif cible moins les entrées directes présentes : un forfait parmi les entrées laisse passer un qualifié de plus. La qualification de la phase précédente doit être « tous ». Avec une entrée qui complète l'effectif, c'est l'inverse : la phase précédente (tableau arrêté) donne son nombre fixe, et l'entrée « complète l'effectif » absorbe le forfait.
- **Frise** : une flèche par entrée directe sous la phase ; le survol donne la source et la plage.
- **Classement final** : par phase atteinte. Un tireur entré directement et éliminé à cette phase est classé avec les éliminés de cette phase, à son rang d'entrée dans la phase, devant les éliminés des phases d'avant. Exception : l'abandon d'un tireur issu d'une phase antérieure, sur un tour qui le prévoit ([ci-dessous](#abandon-dun-tireur-issu-dune-phase-antérieure)).
- Une fois la phase commencée, ses entrées directes et son effectif cible ne changent plus.

### Abandon d'un tireur issu d'une phase antérieure

Règlement FFE des épreuves nationales précédées d'une qualificative (fleuret 19.2.1, épée 19.2 et 23.2) : « un tireur issu de l'épreuve qualificative qui abandonnerait pendant le tour de poules sera classé à la dernière place du classement de l'épreuve nationale ». Les modèles FFE concernés cochent la case. Détail technique : [FORMULES_TECHNIQUE.md](FORMULES_TECHNIQUE.md#abandon-dun-tireur-issu-dune-phase-antérieure).

- **Dans la formule** (mode expert), sur la carte d'un tour de poules précédé d'une autre phase : **Abandon d'un tireur issu d'une phase antérieure : classé dernier de la phase**. Pas sur le premier tour, pas en équipes.
- **Qui est concerné** : un tireur qui a joué une phase d'avant (la qualificative, le tableau qui la suit) et qui abandonne pendant ce tour, après le début d'un de ses matchs. Un tireur entré par l'ordre d'entrée (numéros de série FIE ou FFE) n'est pas concerné. Le forfait, le médical à l'appel et l'exclusion non plus. Une réintégration annule l'effet.
- **Où il est classé** : à la dernière place des tireurs de la phase (la nationale), derrière ses éliminés, ses forfaits et les abandons des entrées directes, et devant les éliminés des phases d'avant. S'ils sont plusieurs, dans l'ordre d'entrée du tour. Le classement du tour de poules et la qualification ne changent pas.
- **Exports** : le classement final de l'écran des résultats, ses PDF, CSV et `.fff`, les exports du moteur (`.fff`, XML, outil MCP `export_results`), l'export XML de l'écran, les résultats CSV, JSON et HTML du Centre d'export et la publication suivent la même règle. Le statut d'abandon ne change pas, seul le rang change. Pas encore suivie : la page publique et le kiosque.

### Scission en compétitions filles

Mode expert. La scission est toujours la **dernière phase**. Elle suit un tour de poules ou un tableau arrêté, jamais un tableau complet. Il faut au moins deux branches.

Critères de répartition :

- **sexe** : une branche par sexe (Hommes, Dames) ;
- **catégorie** : une ou plusieurs catégories par branche ;
- **rang** : chaque branche prend un nombre ou un pourcentage de tireurs, dans l'ordre du classement. La dernière branche prend le reste. Les ex aequo à la borne se départagent comme à la [qualification](#la-qualification-entre-deux-phases) ;
- **manuelle** : vous affectez les tireurs un par un au lancement de la scission, d'après le classement d'entrée.

Ce qui se passe :

- quand la phase précédente est terminée, **Scinder l'épreuve** (depuis le classement) crée **une compétition fille par branche**, en une seule fois. Elle porte le titre de l'épreuve suivi du libellé de la branche. Les tireurs y sont copiés avec leur rang comme classement initial ;
- chaque branche se joue avec sa propre formule : poules, ou poules puis tableau, ou tableau. Pas de scission ni de Tour Quest dans une branche. Les réglages fins se font ensuite dans la compétition fille ;
- chaque fille a **son classement final**, numéroté depuis 1, publié à part. L'épreuve d'origine classe seulement les tireurs qui ne sont pas passés dans une branche ;
- un tireur sans sexe ou sans catégorie renseigné bloque la scission : l'écran liste les tireurs à compléter. La catégorie se saisit à l'Appel, ou se calcule avec **Calculer les catégories**.

**Compétition couplée.** Dans une scission par sexe, deux branches (Hommes, Dames) réduites chacune à un tableau, avec les mêmes réglages, peuvent rester dans l'épreuve (case **Les deux branches restent dans l'épreuve**). Elles se jouent en tableaux séparés, avec un classement par branche. Dans ce cas, rien n'est créé. Soit toutes les branches restent, soit aucune.

### Tour en vagues

Mode expert, ordre des matchs d'un tour de poules : **Vagues** ou **Vagues classiques**.

- Les matchs sont répartis en **vagues** : toutes les poules jouent leur première vague, puis la suivante. Les tablettes suivent la vague en cours.
- Poules de 2 à 10 tireurs en vagues. De 2 à 15 en vagues classiques : les poules de 10 à 15 suivent des tables fixes, les plus petites se jouent en vagues ordinaires.
- À l'écran : **Lancer la vague N**, imprimer les feuilles de la vague, **Terminer les vagues**. Une vague ne se lance que lorsque la précédente est saisie. Si vous terminez les vagues avant la fin, le classement se fait sur les matchs joués.
- Le tour est terminé quand toutes les vagues sont jouées ou arrêtées.

### Têtes de poule

Mode expert, mode de qualification **Têtes de poule, puis suivants**, vers le tableau qui suit le tour. Vous donnez un nombre de qualifiés : les premiers de chaque poule, puis les deuxièmes, et ainsi de suite jusqu'à ce nombre.

Exemple avec 4 qualifiés :

- une poule : les 4 premiers ;
- deux poules : A1, B1, A2, B2, donc au tableau A1 contre B2 et B1 contre A2 ;
- trois poules : les trois premiers et le meilleur deuxième ;
- quatre poules : les quatre premiers.

Si le tour compte plus de poules que de qualifiés, la formule est refusée. L'ex aequo au dernier rang de poule pris se règle avec **ex aequo à la barre**.

### Entrée en équipes (binômes)

Mode expert, réglage général de la formule : **Entrée des participants**.

- **Individuelle** (défaut) ou **équipes de 2 (binômes)**. Le binôme s'inscrit comme un tireur, sous un nom d'équipe, avec ses deux membres.
- Les **niveaux** vont du plus faible au plus fort, jusqu'à 10 libellés. Par défaut : Débutant, Intermédiaire, Expert. Vous pouvez saisir vos propres libellés.
- La **catégorie de l'équipe** est la moyenne des années de naissance des membres, arrondie au-dessus, la saison commençant au 1ᵉʳ septembre. Vous pouvez la corriger. Le sexe de l'équipe est celui des membres s'il est commun, sinon mixte.
- Le marqueur **HANDI** (équipe handisport) est distinct de la catégorie.
- Avec la répartition **par niveau**, les équipes de même niveau sont regroupées dans les poules, du plus faible au plus fort.
- L'import CSV / XLSX à colonnes fixes lit les membres et, dans la colonne Z « niveau » (facultative), le niveau : un libellé des niveaux de la formule (majuscules et accents ignorés) ou son rang (1 = le plus faible). Sans cette colonne, ou avec un niveau inconnu, l'équipe prend le premier niveau. Le modèle à télécharger porte cette colonne.
- Les exports de liste aux formats fédéraux (XML FIE, FFE) et CSV ne portent pas les membres.

### Classements filtrés

Mode expert, réglage général : **Filtres du classement final**. Critères au choix : catégorie, sexe, niveau, HANDI.

- Épreuve mixte : le critère **sexe** est proposé même sans le mode expert, seul (classement Hommes / Dames).
- L'écran, le PDF du classement, l'impression et l'export CSV proposent ces filtres. Un classement filtré est **renuméroté depuis 1**, égalités gardées.
- C'est un affichage. Il ne crée pas de compétition fille et ne change pas le classement publié : le livre PDF signé, le XML et « Résultats FFF (.fff) » restent complets.
- Filtre actif, **Exporter ▾** propose aussi « Résultats FFF (.fff) — critères » : le `.fff` du classement filtré (en-tête au sexe et à la catégorie retenus), le même que l'outil MCP `export_results` avec `rankingFilter`.
- Le classement final compte les non-qualifiés après le tableau. Les éliminés des poules se classent d'après le classement de ce tour (FIE o.82.5).
- Un tireur exclu (y compris après son entrée au tableau) ou sanctionné d'un carton noir est inscrit au bas, sans rang. Ses résultats sont annulés, comme s'il n'avait pas participé (FIE o.74.3 et o.79.2). Les autres sont renumérotés.
- Des ex aequo derrière un exclu sont départagés par le classement de composition du tableau, c'est-à-dire leur rang de sortie des poules (FIE o.82.4).

## La qualification entre deux phases

Chaque tour de poules dit combien de tireurs passent à la phase suivante (tour de poules, tableau ou scission). Le dernier tour sans suite n'en a pas.

| Mode                              | Effet                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------- |
| **Tous avancent**                 | Personne n'est éliminé à cette phase (FIE o.73.3).                                    |
| **Top %**                         | Un pourcentage des tireurs, par exemple 80 %.                                         |
| **Nombre fixe**                   | Un nombre, par exemple les 32 premiers.                                               |
| **Tableau suivant**               | La plus grande taille de tableau (puissance de 2) qui ne dépasse pas le nombre donné. |
| **Vainqueur de poule**            | Seuls les premiers de poule.                                                          |
| **Têtes de poule, puis suivants** | Mode expert, voir [têtes de poule](#têtes-de-poule).                                  |

Un aperçu affiche le nombre de qualifiés pour l'effectif simulé.

### Ex aequo à la barre

Quand plusieurs tireurs sont à égalité à la dernière place qualificative, le quota peut être dépassé. Le réglage **Ex aequo à la barre** (mode expert) dit quoi faire. Il s'applique au tour de poules, au tableau et à la scission par rang, dès qu'un nombre est fixé (pourcentage, nombre, tableau suivant, têtes de poule).

| Réglage                               | Effet                                                                                                                                                                                                                      |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tous qualifiés** (défaut)           | Tous les ex aequo passent, quitte à dépasser le quota.                                                                                                                                                                     |
| **Départagés au classement d'entrée** | Le quota est tenu. Les ex aequo sont départagés par leur rang d'entrée dans le tour : classement initial au premier tour, place au tour précédent ensuite.                                                                 |
| **Tirage au sort**                    | Le quota est tenu. Le tirage départage les ex aequo (par analogie avec FIE o.73.2.f, qui tire au sort le rang ; la règle FIE de la barre est o.73.3). Il est fait une fois, au moment de la coupe, et n'est jamais refait. |
| **Barrage en 5 touches**              | Le quota est tenu. Les ex aequo jouent une poule de barrage (voir plus bas).                                                                                                                                               |

Au moment de couper, l'écran liste les ex aequo avant de confirmer. Vous gardez le réglage de la formule, ou vous en choisissez un autre pour cette coupe seulement. La coupe retenue est ensuite figée.

La règle FIE par défaut est « tous qualifiés » (o.73.3).

**Barrage.** Avec le réglage **Barrage en 5 touches**, les ex aequo qui dépassent les places restantes jouent une poule de barrage avant la coupe : deux ex aequo, un match ; trois ou plus, tous contre tous. Au moment de couper, l'écran liste les ex aequo et propose **Lancer le barrage**. La poule de barrage s'affiche au-dessus de la phase ; ses matchs se saisissent à l'écran, sur les tablettes d'arène ou par l'appareil de piste. Le classement du barrage suit les victoires, puis la différence de touches, puis les touches données ; une égalité absolue est tirée au sort. Une fois le barrage clos, relancez la coupe (tour suivant, tableau ou scission). Les matchs du barrage ne comptent pas dans les poules ni dans le classement général.

Une entrée directe prise dans le classement d'une phase (par exemple les 16 premiers des poules) peut aussi se départager à sa dernière place, par le classement d'entrée ou par un barrage. Le modèle FIE mixte A règle ainsi la 16e place des poules (barrage en 5 touches, o.86.2). Référence : [FORMULES_TECHNIQUE.md](FORMULES_TECHNIQUE.md#barrage-des-ex-aequo).

## Les vérifications de l'éditeur

L'éditeur vérifie la formule à chaque changement et signale ce qui ne va pas sur la carte de la phase concernée. Tant qu'une erreur reste, **Enregistrer** est grisé. Le message dit ce qu'il faut corriger, par exemple « au moins une phase de combat (tour de poules, Tour Quest ou tableau) ». La liste détaillée des contrôles est dans [FORMULES_TECHNIQUE.md](FORMULES_TECHNIQUE.md#les-contrôles-de-structure).

Des **avertissements** ne bloquent pas l'enregistrement. Ils apparaissent dans l'aperçu à droite de l'éditeur :

- plus de la moitié d'exempts au premier tour du tableau ;
- poules de moins de 4 tireurs ;
- moins de 4 qualifiés vers une phase de combat ;
- plus de 3 tours de poules.

## Le mode expert

La case **Mode expert**, en haut de l'éditeur, affiche des briques et des réglages avancés. C'est une préférence du poste, éteinte par défaut. Elle ne change que ce que l'éditeur propose : une formule reste valide quel que soit le mode.

Sans mode expert : tours de poules, tableau complet et réglages courants (taille des poules, touches, durées, qualification, petite finale, tous les classements, filtre du classement par sexe d'une épreuve mixte ; en équipes : règle de rencontre et **rang calculé des équipes**, voir [TEAM_COMPETITIONS.md](TEAM_COMPETITIONS.md)). Avec le mode expert : Scission, Tour Quest, tableau arrêté à N et tableau qui le suit, entrées directes et effectif cible, têtes de poule, ex aequo à la barre, ordre des matchs en vagues, répartition par niveau ou par rang, compétition couplée, entrée en équipes et filtres du classement final.

Une formule qui contient déjà une brique ou un réglage expert rallume le mode expert le temps de l'édition. La case est alors grisée.

Ne confondez pas avec le réglage « mode expert » de l'épreuve, qui règle les pistes et les arbitres. Liste complète : [FORMULES_TECHNIQUE.md](FORMULES_TECHNIQUE.md#le-mode-expert).

## Le relevé de cohérence et la simulation

**Relevé de cohérence.** Pour toutes les armes sauf « Autre », l'éditeur compare les touches de chaque phase à un référentiel par arme et catégorie. Un écart est signalé avec la valeur attendue, et **Appliquer** la met en place. Le relevé ne bloque jamais l'enregistrement.

**Simulation.** À droite de l'éditeur, saisissez un nombre de **tireurs simulés**. L'aperçu montre, phase par phase, les poules, les matchs, les qualifiés, la durée estimée et les avertissements.

- À la création d'une épreuve depuis un fichier de l'extranet (XML, XML d'un zip ou `.fff`), le nombre de tireurs simulés est celui du fichier.
- Les entrées directes comptent seulement les tireurs présents : avec 32 tireurs, « les 34 premiers de la qualificative » en donnent 32. Ces tireurs ne sont jamais éliminés par la coupe du tour qu'ils quittent.
- Une phase où il ne reste aucun tireur, parce que tous entrent directement plus loin, s'affiche « non jouée ».
- Un tour de poules après le premier qui ne se répartit pas en poules de la taille prévue (par exemple 32 tireurs en poules de 7) est signalé « tour impossible à tirer ». L'aperçu montre alors des poules approchées, sans dépasser la taille maximale.

## Rangs, classements et numéros de série (FFE, FIE)

Cette section garde la règle et ses sources : d'où vient le champ de rang d'un tireur, ce qu'en font les règlements, ce qu'en fait BPM.

### Le numéro de série FFE

Règlement sportif FFE 2025-2026, fleuret §9.1.2 et §9.2.1 (p. 12-14) ; le texte est identique dans le règlement de l'épée ([RS 2025-2026 épée](https://www.ffescrime.fr/wp-content/uploads/2025/09/RS2025-2026-EPEE-MAJ-08-09-2025.pdf)).

- Tireur **classé national** : numéro de série = 1000 + son rang national.
- Tireur du **top 64 FIE ou CEE** : numéro de 936 à 999. Le règlement se contredit sur le numéro du n°2 : 937 au §9.2.1, 935 au §9.2.3.
- **Non classé**, en individuel : dernier du classement national + 1. En équipe : dernier engagé + 1.
- Le numéro de série est publié avec la liste des engagés (§5.7). Il sert au placement : poules en serpentin, tableau.

### Les fichiers de l'extranet FFE

- L'attribut `Classement` d'un tireur est son numéro de série. Constaté sur les exports fournis : 1001 à 1504, décroissant avec `Points` ; vide : non classé.
- Le guide FIE du format XML (p. 14, 18) définit `Classement` comme « official FIE or national ranking before the competition », omis si non classé. Sa signification dépend donc de la fédération qui produit le fichier : numéro de série FFE pour l'extranet, rang FIE ou national ailleurs.

### Le classement FIE

Règlement d'organisation FIE (août 2026), o.108 et o.109. Il sert au placement des épreuves FIE : serpentin des poules (o.68), exemptés, tableaux. Les non classés sont tirés au sort.

### Ce que fait BPM

- Le `ranking` du tireur est le numéro de série ou le rang importé, **tel quel**. Plus petit = meilleur. Non classé = vide.
- Pas de champ de rang FIE. Un tireur du top 64 FIE dans une épreuve FFE se saisit à la main, entre 936 et 999, comme le permet BellePoule.
- Équipes : le rang d'entrée est le rang saisi ou importé ; à défaut, la règle **rang calculé des équipes** de la formule ([TEAM_COMPETITIONS.md](TEAM_COMPETITIONS.md#rang-dentrée-des-équipes)) :
  - `bpm` (défaut) : somme des classements des titulaires, tous classés ;
  - `ffe` : numéro de série de chaque tireur pris tel quel ; non classé = plus grand numéro des engagés + 1 ; l'équipe totalise ses 3 meilleurs numéros, remplaçants compris, un tireur manquant comptant comme non classé ; plus petit total devant ; à égalité, l'équipe au meilleur numéro, puis tirage au sort ;
  - `entered` (FIE) : pas de rang calculé ; sans rang saisi, l'équipe est non classée et tirée au sort.

### Comparaison avec d'autres logiciels

- **BellePoule** ([source](https://github.com/Oryon/bellepoule), [manuel](http://betton.escrime.free.fr/documents/BellePoule/user_manual.pdf)) : un seul champ `ranking` ; non classé = 0, trié en dernier ; équipe = somme des 3 meilleurs, non classé = 9999. Le manuel (p. 4) dit « éditer les numéros de série, afin d'intercaler des tireurs étrangers ».
- **Engarde** ([source](https://fencing.ca/?p=721)) : placement sur le « fencer number ».
- **Ophardt** ([source](https://docs.ophardt.online/index.php/Touch_Fencing:Manual/Seeding)) : priorité au classement FIE, puis au classement national.
