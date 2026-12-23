# ADR-0095 — Image Raspberry Pi : le paquet `.deb` est la source, l'image l'enveloppe ; mises à jour avec retour arrière

- **Statut** : Acceptée (merge de la PR #2867, 2026-12-18, par le mainteneur) ; avant : Proposée ; décidée le 2026-12-17 par Claude sur délégation du mainteneur (« Rédige et décide pour moi », #2776). Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge). Amendée le 2026-12-23 (§ 5 : installation par un assistant root ; § 6 : le retour arrière est fait par cet assistant, relancé au démarrage par l'unité `path` s'il est interrompu ; validée par le mainteneur le 2026-12-23, par réponse à deux questions : option « Assistant root par unité path systemd » (§ 5) puis « Oui, valider » (§ 6) ; validation donnée après la rédaction du code et avant son push. Précisions de mise en œuvre du § 5 (copie dans un espace réservé à root avant vérification, marqueur de sauvegarde exigé) : validées par le mainteneur le 2026-12-23, avec l'ordre code puis validation du § 6, par réponse « Oui, tout valider »).
- **Date** : 2026-12-17
- **Tickets** : #2776 (épique Raspberry Pi, décision 3), #2457 (paquet Pi / Docker), #2578 (mode serveur), #1982 (mDNS)
- **Complète** : [ADR-0075](0075-image-raspberry-pi-mot-de-passe-admin.md) (mot de passe de l'image), [ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md) (réseau). **Amende** : ADR-0021, ADR-0022, ADR-0030 (§ « Mise à jour », vue DT, questions tranchées) et ADR-0060 (mise à jour en `--server`, voir Conséquences). Pas d'outil MCP pour ces commandes.

## Contexte

L'épique #2776 demande une image Raspberry Pi (arm64) à flasher, avec mise à jour depuis la console web et retour à la version précédente si le démarrage échoue. Aujourd'hui :

- `electron-builder` produit déjà un `.deb` Linux (`package:linux`) ; la doc `docs/SANS_ECRAN_DEBIAN.md` décrit un service systemd à la main, « à valider ».
- `src/main/updateIntegrity.ts` vérifie SHA-256 et URL de confiance des mises à jour.
- Le mode serveur (`--server`, ADR-0060) lance toujours le moteur dans Electron ; la suppression d'Electron et de X11 dépend de #2578, pas d'ici.

## Décision

1. **Une seule source de vérité : le `.deb` arm64.** L'image Raspberry Pi n'embarque aucun code propre : elle installe le `.deb` de la même version publiée sur GitHub Releases. Pas de second chemin de build du logiciel.
2. **Construction de l'image** : un étage `pi-gen` (dépôt `packaging/pi/`, lot de code) part de Raspberry Pi OS Lite arm64, installe le `.deb`, active le service systemd `bpm-escrime-server`, et n'ajoute ni bureau, ni compte utilisateur avec mot de passe figé, ni clé SSH. SSH est désactivé par défaut (critère « sans SSH ni écran ») ; la console locale (clavier et écran) reste l'accès root de ADR-0075. L'image est produite par la CI de release, jamais à la main.
3. **Service** : `bpm-escrime-server` lance `--server`, `Restart=on-failure`, utilisateur dédié `bpm`, données dans `/var/lib/bpm-escrime`, journal dans `journalctl`. Le mot de passe `admin` suit ADR-0075 ; le service ne l'écrit pas dans le journal.
4. **Dépendances d'affichage** : l'image n'ajoute aucune dépendance X11 ou Wayland en plus de celles que déclare le `.deb`. Tant que #2578 n'a pas supprimé le besoin d'Electron, le service suit ADR-0060 (sans écran sous Linux : `--ozone-platform=headless`, sans `xvfb-run`). L'image ne promet pas plus que #2578.
5. **Mise à jour de BPM depuis la console** (commande du contrat `station:admin`, ADR-0008 ; amendements de ADR-0021, ADR-0022, ADR-0030 et ADR-0060 écrits dans cette PR) : le moteur (utilisateur `bpm`, sans droit root) télécharge le `.deb` du canal choisi, vérifie SHA-256 et URL de confiance (`updateIntegrity.ts`), **sauvegarde automatique avant**, puis dépose le `.deb` vérifié dans `/var/lib/bpm-escrime/update/`. Un assistant root (unité systemd `bpm-escrime-update.path` et son service) copie le fichier dans un espace réservé à root, revérifie le SHA-256 de la copie, exige le marqueur de sauvegarde écrit par le moteur, conserve le `.deb` précédent dans `/var/lib/bpm-escrime/rollback/`, installe, redémarre le service. Le moteur n'installe rien lui-même. _(Amendé le 2026-12-23 : remplace « le moteur télécharge le `.deb` du canal choisi, vérifie SHA-256 et URL de confiance (`updateIntegrity.ts`), **sauvegarde automatique avant**, conserve le `.deb` précédent dans `/var/lib/bpm-escrime/rollback/`, installe, redémarre le service. »)_
6. **Retour arrière** : après la mise à jour, le service doit annoncer « prêt » (même marque que `[Headless] Prêt`) dans un délai de 120 s. Sinon l'assistant root du paquet (§ 5) réinstalle le `.deb` conservé et redémarre et écrit la cause dans le journal ordinaire (logger), pas dans le journal de sécurité de ADR-0054 § 8. _(Amendé le 2026-12-23 : remplace « Sinon un script du paquet (`ExecStartPre` / unité de secours) réinstalle le `.deb` conservé et redémarre » : l'assistant du § 5 fait déjà l'attente et le retour arrière ; interrompu, le dépôt restant, l'unité `path` le relance au démarrage.)_ Le retour arrière ne restaure pas les données ; la sauvegarde d'avant mise à jour reste restaurable depuis la console.
7. **Canal** : `stable` par défaut ; `dev` n'est jamais proposé sur l'image. La vérification de mise à jour peut être désactivée dans la console ; une mise à jour n'est jamais installée sans action d'un compte `admin`.
8. **Mises à jour de l'OS** : laissées à `unattended-upgrades` (correctifs de sécurité Debian seulement), activé dans l'image. BPM ne gère pas les paquets de l'OS.
9. **Pas de bouton ni de LED de réinitialisation** : la perte du mot de passe se traite par shell root (ADR-0075 point 4). Un accès physique à la carte SD vaut déjà accès root.
10. **Taille de base** : pas de plafond imposé. La console affiche l'espace disque (critère #2776) et avertit à 80 % ; la rotation des sauvegardes automatiques garde 7 sauvegardes quotidiennes par défaut.

## Conséquences

- Une seule chaîne de release (CI) produit `.deb` et image ; une version = un `.deb`.
- Le retour arrière protège contre un démarrage cassé, pas contre une migration de base déjà appliquée : la restauration de la sauvegarde d'avant mise à jour reste le recours pour les données.
- Lots de code à ouvrir (après acceptation) : `packaging/pi/` (pi-gen, unité systemd, scripts de retour arrière), commande de mise à jour et de sauvegarde de la console, avertissement d'espace disque, doc « Installer un serveur Raspberry Pi » (`docs/`), tests (intégrité refusée, retour arrière simulé, canal `dev` refusé).
- Interdit : une image qui embarque un secret, un compte ou une clé SSH ; une mise à jour sans vérification SHA-256 ; une mise à jour du canal `dev` sur l'image ; une installation sans sauvegarde préalable.

- **Amendements écrits dans cette PR** (principe choisi par le mainteneur le 2026-12-17, formulation validée en revue de la PR) : ADR-0021, ADR-0022, ADR-0030 et ADR-0060 (phrases réécrites sur place, avec « remplace « … » ») permettent au seul rôle `admin`, en `--server`, de piloter la mise à jour par le contrat. Ils prennent effet avec le lot de code de cette ADR.

## Alternatives écartées

- **Image construite sans `.deb` (copie de l'application dans pi-gen)** : deux chemins d'installation à tester. Écarté.
- **Mise à jour par `apt` d'un dépôt BPM** : demande d'héberger et de signer un dépôt. Écarté ; hors périmètre.
- **BPM gère aussi les mises à jour de l'OS** : réinvente `unattended-upgrades`. Écarté.
- **Bouton physique de réinitialisation** : contourne ADR-0075 et ajoute du matériel. Écarté.
