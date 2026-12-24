# ADR-0021 — Les fonctions propres à Electron passent par `PlatformServices`

- **Statut** : Acceptée ; amendée le 2026-11-30 (retrait de `file:export` / `file:import`, sans appelant, et de `file:writeSpreadsheet`, passé au contrat, #2432 ; validé par le mainteneur) ; amendée le 2026-12-08 par l'[ADR-0060](0060-mode-serveur-application-web.md) (fichiers de données servis au rôle `admin` d'un poste en `--server`, en contenu ; principe validé par le mainteneur le 2026-12-08, accepté au merge de la PR de l'ADR-0060 ; prend effet avec le lot de l'ADR-0060 qui la livre) ; amendée le 2026-12-10 (`exportPdf` reçoit une demande `{ suggestedName, title? }` au lieu d'un nom seul : forme livrée au lot 4, 8b30978b8 ; nom assaini par `exportFileName`, #2635 ; chemin du PDF précisé ; validé par le mainteneur) ; amendée le 2026-12-16 par l'[ADR-0077](0077-mise-a-jour-au-demarrage-windows.md) (la mise à jour automatique au démarrage passe par le contrat ; validé par le mainteneur le 2026-12-16) ; amendée le 2026-12-17 par l'[ADR-0095](0095-image-raspberry-pi-paquet-deb-mises-a-jour.md) (mise à jour du poste serveur par le contrat en `--server`, rôle `admin` ; validé par le mainteneur le 2026-12-17 (amendement de ADR-0021 et ADR-0022 confirmé par sa réponse « Oui », #2776), formulation relue en revue de la PR ; prend effet avec le lot de code de l'ADR-0095) ; **Amendée le 2026-12-24** par l'[ADR-0109](0109-envoi-http-gros-fichiers-console-web.md) (route d'envoi des gros fichiers) : approche choisie par le mainteneur, texte validé par le mainteneur le 2026-12-24 (réponse « Valider et pousser en draft ») ; prend effet avec le lot de code d'ADR-0109.
- **Date** : 2026-11-22
- **Tickets** : #1981 (lot 4), épique #1978

## Contexte

Le contrat (ADR-0008, ADR-0020) couvre les données de l'épreuve. Une partie des appels
`window.electronAPI` de l'écran ne touche pas aux données : ils servent les fonctions du poste.
Relevé sur `dev` (build #2024) :

| Fonction               |                                                     Appels | Forme actuelle                                                            |
| ---------------------- | ---------------------------------------------------------: | ------------------------------------------------------------------------- |
| Enregistrer un fichier |               16 `dialog.saveFile` + 8 `file.writeContent` | Le dialogue rend un **chemin**, puis l'écran écrit le contenu à ce chemin |
| Ouvrir un fichier      |                                        9 `dialog.openFile` | Chemin et contenu texte                                                   |
| Imprimer, PDF          | 4 `file.printHtml`, 4 `file.printHtmlToPDF`, `printDialog` | HTML rendu par une fenêtre cachée du main                                 |
| Lien externe           |                                           2 `openExternal` | Navigateur du système                                                     |
| Mise à jour            |                                              6 `updater.*` | Propre à l'application installée                                          |

Ces 27 fichiers ne peuvent pas tourner dans un navigateur, et la forme « chemin puis écriture »
n'y a pas d'équivalent : une page ne connaît jamais le chemin d'un fichier.

## Décision

- On définit une interface `PlatformServices` (`src/renderer/platform/PlatformServices.ts`),
  fournie par un contexte React (`usePlatform()`), sur le modèle de `BpmClient`. Hors React, un
  `defaultPlatform` comme `defaultBpmClient`.
- Elle raisonne en **contenu**, jamais en chemin :

```ts
interface PlatformServices {
  readonly capabilities: { printToPdf: boolean; updater: boolean; nativeDialogs: boolean };
  /** Propose d'enregistrer ; false si l'utilisateur annule */
  saveFile(file: {
    suggestedName: string;
    filters: FileFilter[];
    content: string | Uint8Array;
  }): Promise<boolean>;
  /** Choix d'un fichier ; null si annulé */
  openFile(opts: {
    filters: FileFilter[];
    binary?: boolean;
  }): Promise<{ name: string; content: string | Uint8Array } | null>;
  print(html: string): Promise<void>;
  /** PDF du poste : la boîte d'enregistrement (dialog.saveFile du préload) rend un chemin,
   *  puis file.printHtmlToPDF écrit le PDF à ce chemin ; false si annulé ; absent si
   *  capabilities.printToPdf est faux. (Amendé le 2026-12-10 : remplace
   *  « PDF enregistré via saveFile »)
   *  suggestedName : nom proposé, sans dossier, assaini par exportFileName ;
   *  title : titre de la boîte d'enregistrement.
   *  (Amendé le 2026-12-10, #2635 : remplace
   *  « exportPdf?(html: string, suggestedName: string): Promise<boolean> ») */
  exportPdf?(html: string, request: { suggestedName: string; title?: string }): Promise<boolean>;
  openExternal(url: string): void;
}
```

- **Deux implémentations** :
  - `ElectronPlatform` : s'appuie sur le préload existant (`dialog.*`, `file.*`, `openExternal`).
    Le comportement de l'application installée ne change pas.
  - `BrowserPlatform` : téléchargement par un lien `Blob`, `<input type="file">`, impression par
    une `iframe` et `window.print()`, `window.open` pour les liens. Pas de PDF ni de mise à jour :
    l'écran masque le bouton quand la capacité manque, sauf la mise à jour du poste serveur en
    `--server`, exposée au rôle `admin` par la console d'administration (ADR-0095). _(Amendé le
    2026-12-17 par l'ADR-0095 : remplace « Pas de PDF ni de mise à jour : l'écran masque le bouton quand la
    capacité manque. ».)_
- `saveFile` remplace le couple `dialog.saveFile` + `file.writeContent`. Le préload garde ses
  canaux : seul l'appelant change, il n'y a pas de nouveau canal `ipcMain.handle`.
- Les opérations qui touchent les données (export `.bpm`, photos, archives de tireurs) ne vont
  pas dans `PlatformServices` : elles deviendront des requêtes du contrat qui rendent un contenu,
  enregistré ensuite par `saveFile`.
- Le menu natif, `safeStorage` et la mise à jour restent propres à Electron, sauf le réglage de
  mise à jour automatique au démarrage, qui passe par le contrat, et, en `--server`, la mise à jour du poste serveur, que le rôle système `admin` pilote par les commandes du contrat de l'ADR-0095. Ils ne sont pas appelés hors de
  `ElectronPlatform` et des écrans qui les testent par `capabilities`, hors ces commandes du contrat. _(Amendé le 2026-12-17 par l'[ADR-0095](0095-image-raspberry-pi-paquet-deb-mises-a-jour.md), validé par le mainteneur le 2026-12-17 (amendement de ADR-0021 et ADR-0022 confirmé par sa réponse « Oui », #2776), formulation relue en revue de la PR : remplace « sauf le réglage de mise à jour automatique au démarrage, qui passe par le contrat. Ils ne sont pas appelés hors de `ElectronPlatform` et des écrans qui les testent par `capabilities`. ».)_ _(Amendé le 2026-12-16 par
  l'[ADR-0077](0077-mise-a-jour-au-demarrage-windows.md), validé par le mainteneur le même jour : remplace « Le menu natif, `safeStorage` et
  la mise à jour restent propres à Electron. ».)_

## Conséquences

- Le cliquet `electronApiCalls` baisse d'environ 27 fichiers, au fil des PR par fonction :
  enregistrer, ouvrir, imprimer, liens.
- Tests : chaque implémentation a ses tests (préload simulé, DOM de jsdom). Les écrans se testent
  avec un faux `PlatformServices`, comme avec `fakeApiBridge`.
- La vue DT (ADR-0020) peut proposer « Imprimer » et « Exporter » sans code propre.
- Les exports et imports de données passent par le contrat (voir « Fichiers de données »
  ci-dessous).

## Fichiers de données (complément, #1981)

- Les fichiers de données (sauvegarde `.bpm` d'une épreuve, en clair ou chiffrée, archive de
  tireurs `.bpf`, photos ZIP, sauvegarde de club `.bpclub`) sont des opérations du contrat
  déclarées dans `src/shared/api/contractFiles.ts` : une requête rend `{ fileName, content }`,
  une commande reçoit `content`. Le **contenu binaire voyage en base64** (chaîne bornée par zod,
  100 Mio au plus) : même forme par IPC, JSON (MCP) et Socket.IO, sauf, depuis la console web en
  `--server`, pour les fichiers de plus de 512 Kio d'une liste fermée d'opérations, qui partent en
  octets bruts par une route HTTP authentifiée. _(Amendé le 2026-12-24, [ADR-0109](0109-envoi-http-gros-fichiers-console-web.md) : remplace « même forme par IPC, JSON (MCP) et Socket.IO ».)_
- `PlatformServices.saveFile` accepte `content: string | Uint8Array` : un texte est écrit en
  UTF-8, des octets tels quels (canal existant `file:writeContent`, navigateur : `Blob` en
  `application/octet-stream`). Le choix d'un fichier binaire est une méthode à part,
  `openBinaryFile(request) → { name, bytes } | null` (Electron : `dialog:openFile` avec
  `binary: true`, octets bornés ; navigateur : `File.arrayBuffer()`), plutôt qu'un drapeau
  `binary` de `openFile` : le type de retour reste exact. Conversion octets ↔ base64 :
  `src/shared/platform/binary.ts` ; enregistrement et choix : `saveDataFile` / `openDataFile`
  (`src/renderer/api/filesApi.ts`).
- Ce sont des fonctions du poste : droits `station:admin`, `club:read`, `club:write`, jamais
  servies sur le réseau, sauf au rôle `admin` d'un poste en `--server` (contenu base64 ou, au-delà de 512 Kio, octets bruts
  par la route d'envoi, jamais de chemin), sans journal, sans outil MCP. _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « jamais servies sur le réseau ». Amendé le 2026-12-24, [ADR-0109](0109-envoi-http-gros-fichiers-console-web.md) : remplace « (contenu base64, jamais de chemin) ».)_ Les copies en clair d'une base passent par
  un fichier temporaire du dossier de la base, supprimé aussitôt.
- Un import qui écrit dans une épreuve (`importFencersArchive`, `importFencerPhotos`) décode
  d'abord l'archive (asynchrone, hors transaction), puis écrit par `runCommand`
  ([ADR-0006](0006-expected-revision.md)) : l'écriture reste synchrone et atomique.
- Archive chiffrée : `getEncryptedCompetitionFile` reçoit le mot de passe et rend le contenu
  chiffré ; `openCompetitionFile` reçoit contenu et mot de passe (refus `password_required`,
  `wrong_password`). Le mot de passe n'est jamais journalisé ni logué. Fichier → Ouvrir (menu
  natif) envoie à l'écran le nom et le contenu d'une archive chiffrée ; l'écran demande le mot de
  passe et l'ouvre par le contrat. Plus aucun canal `privacy:*` ni `club:*` en `ipcMain`.
- Restent sur le préload : le menu natif (Fichier → Ouvrir d'un `.bpm` en clair, Enregistrer
  sous) et les fichiers lus en texte par le main (tableur `.xlsx`, fichiers fédéraux).
  _(Amendé le 2026-11-30, #2432 : remplace « Enregistrer sous, `file:export` / `file:import` de
  toute la base), les fichiers lus en texte par le main (tableur `.xlsx`, fichiers fédéraux) et
  l'écriture d'un tableur (`file:writeSpreadsheet`) » ; canaux sans appelant retirés, tableur
  écrit par le contrat.)_

## Alternatives écartées

- **Garder chemin puis écriture, simulé dans le navigateur** : il faudrait inventer des chemins,
  et l'écriture partielle d'un fichier n'existe pas dans une page.
- **File System Access API (`showSaveFilePicker`)** : absente de Firefox et Safari ; le lien
  `Blob` marche partout et suffit pour des exports ponctuels.
- **Passer l'impression par le serveur (PDF généré côté main)** : il faudrait un service en plus
  sur le serveur distant ; l'impression du navigateur suffit pour une page de consultation.
