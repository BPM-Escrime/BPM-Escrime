# BPM - Escrime

Logiciel libre de gestion de compétitions d'escrime pour les organisateurs et les clubs : appel, poules, tableaux, résultats et saisie des scores sur tablette. Il fonctionne sur Windows, macOS et Linux.

**Documentation : [bpm-escrime.github.io](https://bpm-escrime.github.io/)**

## Télécharger

- **[Version stable](https://github.com/BPM-Escrime/BPM-Escrime/releases/latest)** : pour vos compétitions.
- **[Version de développement](https://github.com/BPM-Escrime/BPM-Escrime/releases?q=-dev.&expanded=true)** : les dernières nouveautés, peut être instable.

Systèmes pris en charge : Windows (x64), macOS (Intel et Apple Silicon), Linux (x64 et arm64). Installation pas à pas : [INSTALLATION.md](INSTALLATION.md).

Mise à jour depuis la version 1.x : la base locale est chiffrée et migrée au premier lancement, puis elle ne s'ouvre plus avec une version 1.x. Exportez vos compétitions (`.bpm`) avant de mettre à jour.

## Aperçu

| Poules | Tableau |
|---|---|
| [![Poules](docs/screenshots/06-poules.png)](docs/SCREENSHOTS.md#poules) | [![Tableau](docs/screenshots/08-tableau.png)](docs/SCREENSHOTS.md#tableau) |
| **Journée multi-épreuves** | **Mode Club** |
| [![Journée multi-épreuves](docs/screenshots/21-journee-multi-epreuves.png)](docs/SCREENSHOTS.md#journée-multi-épreuves) | [![Mode Club](docs/screenshots/22-mode-club.png)](docs/SCREENSHOTS.md#mode-club--membres) |

Tous les écrans : [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md).

## Ce que fait le logiciel

- **Épreuves individuelles** : appel, poules, tableaux d'élimination directe, classement final et exports. Les formules sont décrites dans [docs/FORMULES.md](docs/FORMULES.md).
- **Épreuves par équipes** : relais, poules et tableaux d'équipes. Voir [docs/TEAM_COMPETITIONS.md](docs/TEAM_COMPETITIONS.md) et [docs/PROCEDURE_SABRE_LASER.md](docs/PROCEDURE_SABRE_LASER.md) pour le Sabre Laser.
- **Saisie des scores sur tablette** : chrono, touches et cartons depuis un navigateur, avec affichage sur les pistes. Voir [REMOTE_SCORE_GUIDE.md](docs/REMOTE_SCORE_GUIDE.md).
- **Arbitrage** : interface de l'arbitre, scénarios de match, affectation des arbitres. Voir [docs/ARBITRAGE.md](docs/ARBITRAGE.md).
- **Appareils de piste** : appareils Cyrano et OPP2 raccordés aux pistes. Voir [docs/APPAREILS_DE_PISTE.md](docs/APPAREILS_DE_PISTE.md).
- **Plusieurs écrans** : une compétition se détache dans sa propre fenêtre, posée sur un autre écran, puis se rattache. Voir [docs/PREMIERE_COMPETITION.md](docs/PREMIERE_COMPETITION.md#une-compétition-dans-sa-propre-fenêtre-plusieurs-écrans).
- **Journée multi-épreuves** : salles, pistes et arbitres partagés entre plusieurs épreuves. Voir [docs/JOURNEE_MULTI_EPREUVES.md](docs/JOURNEE_MULTI_EPREUVES.md).
- **Mode Club** : membres, séances, statistiques et inventaire. Voir [docs/MODE_CLUB.md](docs/MODE_CLUB.md).
- **Données personnelles** : base chiffrée, export, anonymisation et effacement. Voir [docs/RGPD.md](docs/RGPD.md).
- **Agent IA** : serveur local optionnel pour piloter le logiciel avec un assistant. Voir [docs/AGENT_IA.md](docs/AGENT_IA.md).

## Par où commencer

1. [Installer le logiciel](INSTALLATION.md).
2. [Préparer et lancer sa première compétition](docs/PREMIERE_COMPETITION.md).
3. [Parcourir les écrans](docs/SCREENSHOTS.md).

Une question ? Voir le [dépannage](TROUBLESHOOTING.md) ou le guide [Ma première compétition](docs/PREMIERE_COMPETITION.md).

## Langues de l'interface

Français, anglais, allemand, espagnol, italien, portugais, russe, catalan, breton et chinois traditionnel (Hong Kong).

## Ils testent BPM

[![NEC Escrime](docs/partenaires/nec-escrime.png)](https://nec-escrime.fr) &emsp;
[![Comité départemental d'escrime de Loire-Atlantique](docs/partenaires/cd44.png)](https://www.cd44-escrime.fr) &emsp;
[![ACSC Escrime](docs/partenaires/acsc-cormeilles.png)](https://escrime-cormeilles.wixsite.com/monsite) &emsp;
[![Escrime Club Franconville](docs/partenaires/ecf-franconville.png)](https://www.escrime-club-franconville.fr)

Clubs et comités partenaires, et comment le devenir : [structures partenaires](docs/PARTENAIRES.md).

## Contribuer et signaler un problème

- Un bug : [issues GitHub](https://github.com/BPM-Escrime/BPM-Escrime/issues).
- Une idée : [discussions GitHub](https://github.com/BPM-Escrime/BPM-Escrime/discussions). Les projets en cours sont dans [ROADMAP.md](ROADMAP.md).
- Participer au code : [CONTRIBUTING.md](CONTRIBUTING.md).
- Contact : yann.deboeuf@gmail.com

## Licence et crédits

Logiciel distribué sous licence [GPL-3.0](LICENSE).

- Développement principal : Yann Deboeuf et contributeurs.
- Inspiration : le logiciel original de Cyprien Piriou.

---

Ce projet est gratuit et open source. Pour soutenir son développement : [Buy Me a Coffee](https://buymeacoffee.com/klinnex).
