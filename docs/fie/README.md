# Format XML FIE : spécification et schéma

Références pour l'export des résultats au format FIE, grammaire 3.3 (#1957).

| Fichier                            | Contenu                                                                                                                                                                             |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `XML_Specifications_FIE_2019.docx` | Spécification « FIE XML data exchange format for fencing competitions », version 3.3 : structure, codes, cas particuliers (`DNS`, `DNF`, `MED`, `EXC`, §7.2.10), exemples. Fait foi |
| `competitionSchema-v20.xsd`        | Schéma XSD de la grammaire 3.3 : ordre des éléments, attributs autorisés et obligatoires, valeurs permises                                                                          |

Source : dépôt [pietwauters/AtlasCompetitionManager](https://github.com/pietwauters/AtlasCompetitionManager/tree/main/docs/FIE_XML), commit `a48047a`. Copie à l'identique. Le schéma est libre de redistribution.

## Valider un fichier

```bash
xmllint --noout --schema docs/fie/competitionSchema-v20.xsd resultats.xml
```

Points du schéma qui diffèrent du XML BellePoule / FFE :

- Racine : `Domaine` (`I`, `N`, `R`, `L`, `C`, `Z`) et `Version` obligatoires ; pas d'attributs propres à BellePoule (`Couleur`, `Appel`, `Scratch`, `Niveau`…).
- `Phases` : seulement des `TourDePoules` et des `PhaseDeTableaux`, sans `Pointage` ni `ClassementGeneral`.
- `TourDePoules` : `NbQualifiesParPoule` et `NbQualifiesParIndice` obligatoires, pas de `ScoreMax`.
- `PhaseDeTableaux` : `ID` obligatoire, pas de `ScoreMax`.
- `Match` : les `Arbitre` avant les `Tireur`. `Heure` au format `HH:MM`.
- `Tableau` porte `DestinationDesElimines`, `SuiteDeTableaux` porte `DestinationDesQualifies`.
- Statuts d'un tireur : `V`, `D`, `N`, `Q`, `X`, `DNF`, `DNS`, `MED`, `EXC`.
