# Escrime artistique — règles de calcul (domaine `src/shared/domain/artistic`)

Décision : [ADR-0087](../adr/0087-escrime-artistique-domaine-profils.md). Épique #2302.
Annexe laser : [ANNEXE-NOTATION-SANS-N3.md](ANNEXE-NOTATION-SANS-N3.md).

## Profils (immuables, versionnés)

| Profil                    | Formule                  | N3     | Statut                                            |
| ------------------------- | ------------------------ | ------ | ------------------------------------------------- |
| `laser-asl-ffe-2026-2027` | `laser_nfj_2n1_n2`       | absent | officiel ; extrêmes retirés (option) = provisoire |
| `classical-ffe-2024-v4.1` | `classical_two_programs` | absent | **provisoire** (règles non confirmées)            |

Une configuration N3 sur ces profils est refusée (`checkArtisticConfig`).

## Laser 2026-2027 (Livret 4, § 3 et 7)

```text
N1  = moyenne(note de phrase /10 × coefficient 0,8 | 0,9 | 1)      zéro explicite compté, pas de limite de phrases
N2  = moyenne(histoire, scénographie, espace, harmonie, interprétation)   chacun /10
NFJ = 2 × N1 + N2                                                  sur 30, sans N3, sans renormalisation
NFP = moyenne des NFJ − P                                          P = décisions validées ; B désactivée
```

Départage : sans pénalité, meilleur N1, meilleur N2, jury. Jury de 5 à 8 juges.

## Classique v4.1 (provisoire)

```text
Technique : note du juge = moyenne des niveaux présents de (moyenne des notes du niveau × coefficient)
Libre     : note du juge = (note technique + moyenne des six critères) / 2
Final     = (moyenne Technique + moyenne Libre) / 2 − pénalités validées
```

Départage : sans pénalité, meilleure note technique, jury. À confirmer par un référent, par cas de
référence : agrégation par niveau, retrait des extrêmes, échelle des six critères, arrondis.
Aucune variante `2×N1+N2` en classique.

## Invariants

- Note absente (`null`) ≠ zéro : bulletin incomplet, pas de note finale.
- Les signalements (cartons) ne modifient aucune note ; seules les décisions validées s'appliquent.
- Aucun arrondi intermédiaire.

## Cas de référence (EA-01 #2304)

Tests d'acceptation : `src/shared/domain/artistic/referenceCases.test.ts` (événements du journal →
état → rapport → exports) et `artistic.test.ts` (calcul).

| Cas                                                       | Preuve                                    |
| --------------------------------------------------------- | ----------------------------------------- |
| Laser : N1 = 8,0667, N2 = 8, NFJ = 24,1333 (annexe)       | fixture de l'annexe, valeurs fictives     |
| N2 = moyenne de cinq critères sur 10, jamais la somme 5×2 | même fixture                              |
| Départage laser : jury, N1, sans pénalité                 | trois cas de bout en bout                 |
| Classique : deux programmes, aucune formule `2×N1+N2`     | rapport et CSV                            |
| N3 refusé sur les profils officiels                       | `allowsN3 = false`, configuration refusée |

**Non validé** : ces valeurs sont des tests de calcul, pas des résultats de championnat. Le lien de
chaque constante à un article, une page et une version du règlement, et la validation d'au moins un
cas chiffré par départage par un référent identifié, restent à fournir par la fédération.

## Sabre laser artistique /20 (proposition 2026, provisoire, ADR-0124)

```
technique  = min(5, Σ valeur de base × niveau)      niveau : 0, 40, 70, 90, 100 %
artistique = Σ 5 composantes, 0 à 3 par pas de 0,5  /15
note juge  = technique + artistique                 /20
finale     = max(0, moyenne du jury − pénalités)
```

Valeurs de base : mouvement isolé 0,5 ; bloc partiel 1 à 1,5 ; cellule complète 2 ; enrichie 2,5 ;
enchaînement 2 à 3. Départage : sans pénalité, artistique, technique, jury.
