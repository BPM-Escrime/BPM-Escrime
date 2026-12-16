# ADR-0077 — Mise à jour automatique au démarrage (Windows) : réglage du poste par le contrat

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-16 ; questions ouvertes tranchées le même jour)
- **Date** : 2026-12-14
- **Tickets** : demande de l'utilisateur (mise à jour Windows trop bruyante) ; complète [ADR-0022](0022-fonctions-du-poste-contrat.md) et [ADR-0030](0030-services-de-bureau.md) ; amende, en place, ADR-0030 (§ Mise à jour, trois phrases), ADR-0021 (§ Décision, mise à jour propre à Electron), ADR-0022 (Conséquences ; énumération des refus), ADR-0029 (énumération des refus) et ADR-0060 (liste des refus sur le réseau), le 2026-12-16

## Contexte

- La PR #2773 (fusionnée dans `dev`) supprime les fenêtres de la mise à jour Windows : plus de « Mise à jour prête » quand l'utilisateur clique « Installer » dans la bannière, installation en attente lancée au démarrage sans dialogue, plus d'information au téléchargement depuis le menu. L'installeur NSIS est déjà silencieux pour une mise à jour (`build/installer.nsh`).
- Un réglage manquait : « Mettre à jour automatiquement au démarrage » (Système → Mises à jour). Quand il est actif, une mise à jour trouvée au lancement se télécharge et s'installe sans fenêtre. Il est désactivé par défaut.
- Ce réglage a été codé puis retiré de #2773 : il exige deux canaux IPC neufs (`updater:getAutoUpdateOnStart`, `updater:setAutoUpdateOnStart`). Le garde-fou `scripts/quality-baseline.json` (liste `ipcChannelAllowlist`) les refuse sans décision. CLAUDE.md interdit de relever une référence de garde-fou pour passer.
- La règle d'écriture (CLAUDE.md, ADR-0022) impose les commandes du contrat, et interdit tout nouveau canal `ipcMain.handle` dans l'interface. Le réglage est stocké dans `<userData>/updater-settings.json`, comme le réglage « Vérifier automatiquement » (`setAutoCheck`) : pas de base, donc pas de migration (ADR-0011).

## Décision

1. Deux opérations du contrat, nommées selon [ADR-0008](0008-nommage-contrat.md) :
   - `getUpdateAutoOnStart` (lecture) → `{ enabled: boolean, supported: boolean }`, `supported` vrai seulement sous Windows ;
   - `setUpdateAutoOnStart` (écriture) → `{ enabled: boolean }`, persiste le champ `autoUpdateOnStart` de `updater-settings.json`, puis applique au prochain contrôle.
     Elles vivent avec les fonctions du poste (`contractStation.ts`, [ADR-0022](0022-fonctions-du-poste-contrat.md)). Droit : `station:admin` (confirmé le 2026-12-16).
2. Effet, Windows seul : si le réglage est actif, le contrôle de démarrage (5 s après le lancement) télécharge une mise à jour trouvée puis l'installe sans fenêtre (`autoDownloadUpdate` avec installation immédiate, sans bannière ni boîte d'erreur : un échec reste dans le journal). Les contrôles périodiques ne lancent jamais l'installation, pour ne pas fermer l'application en cours d'épreuve.
   - Le réglage est relu dans `updater-settings.json` à chaque contrôle : pas d'état en mémoire, effet au prochain contrôle.
   - Il suppose « Vérifier automatiquement » : sans lui, aucun contrôle de démarrage n'a lieu et la case est inactive.
   - Un retour de canal (dev → stable, `isDowngrade`) n'est jamais installé sans question.
   - Réactiver « Vérifier automatiquement » en cours de session ne compte pas comme un démarrage.
   - Aucun second installeur n'est lancé quand un installeur l'est déjà (mise à jour en attente installée à l'affichage de la fenêtre).
3. Le réglage s'affiche dans Système → Mises à jour, sous « Vérifier automatiquement », uniquement quand `supported` est vrai. Libellés dans les dix langues (`check:i18n`, `docs/I18N.md`).
4. Hors Windows : aucun effet, la case n'apparaît pas.

## Conséquences

- Aucun nouveau canal `ipcMain.handle`, aucun changement de `scripts/quality-baseline.json`.
- Aucune migration de schéma.
- Une mise à jour peut fermer l'application au démarrage : c'est l'effet voulu du réglage, documenté dans son aide.
- Coût : une commande de lecture, une d'écriture, une case, dix libellés.

## Questions tranchées par le mainteneur (2026-12-16)

- Droit de la commande d'écriture : `station:admin`.
- Réglage désactivé : une mise à jour déjà téléchargée s'installe quand même silencieusement au démarrage sous Windows (comportement de #2773 inchangé).

## Amendements des ADR acceptées (2026-12-16)

ADR-0030 posait les préférences de mise à jour « hors du contrat, dans `desktop.updater` » et ADR-0022 laissait la mise à jour automatique « propre à Electron ». Ce réglage, venu après, ne peut pas rester là : un nouveau canal `updater:*` est refusé par `ipcChannelAllowlist`. Les deux ADR sont amendées en place (phrase réécrite, phrase d'origine citée dans la note), et la liste des refus réseau d'ADR-0060 reçoit les deux opérations : seul ce réglage entre dans le contrat ; vérification automatique, canal, dossier de téléchargement, téléchargement et installation restent dans `desktop.updater`.

## Alternatives écartées

- Ajouter les deux canaux à `scripts/quality-baseline.json` : contourne un garde-fou CI, refusé.
- Réglage écrit directement depuis l'interface Electron, sans contrat : contraire à [ADR-0022](0022-fonctions-du-poste-contrat.md) et [ADR-0030](0030-services-de-bureau.md).
- Installation silencieuse systématique, sans réglage : risque de fermer l'application en pleine épreuve sans que l'utilisateur l'ait choisi.
