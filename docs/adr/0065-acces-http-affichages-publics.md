# ADR-0065 — On ouvre un port d'affichage HTTP (9066) réservé à l'overlay

- **Statut** : Acceptée (2026-12-10)
- **Date** : 2026-12-09
- **Tickets** : #2642 (proposition de l'auteur, Dr-Trix). Liens : [ADR-0029](0029-multi-poste-roles-bail.md) (filtrage du serveur distant, données de l'épreuve), [ADR-0060](0060-mode-serveur-application-web.md) (serveur du poste, port 8065, distinct du serveur distant 8066)

## Contexte

- En HTTPS (réglage par défaut), la source « navigateur » d'OBS ne charge pas `https://<IP>:<port>/arene{N}/overlay` : OBS utilise Chromium, qui refuse le certificat auto-signé du poste sans proposer d'exception. La source reste vide, sans message.
- Les contournements actuels (import du certificat dans le PC OBS, `localhost`, désactivation de HTTPS) sont hors de portée de la plupart des organisateurs, ou font passer tout le serveur en clair (mots de passe des arbitres, sessions). Ils sont documentés dans `TROUBLESHOOTING.md` (section « La source OBS (overlay) reste vide en HTTPS »).
- L'overlay ne fait que lire des données d'affichage : `GET /api/arenas/:arenaId`, `GET /api/arenas/:arenaId/obs-json`, et une connexion Socket.IO en rôle `overlay`. Il ne saisit rien et n'a besoin d'aucun compte.

## Décision

On ouvre, sur le serveur distant d'une épreuve, un second port en HTTP, **9066** pour l'affichage public du serveur distant 8066 (préfixe 9 pour l'affichage, 8 pour la saisie). Le port HTTPS existant (8066) ne change pas. Si le port 9066 est déjà pris, le serveur ne l'ouvre pas et l'affiche dans le configurateur, sans en choisir un autre.

On désactive ce port par défaut. Une restriction par adresse IP source est envisageable (liste blanche, à préciser dans la PR de code). Une case à cocher du configurateur d'overlay l'active et affiche l'URL HTTP à donner à OBS, avec la mention que la version HTTP est en clair et réservée à l'affichage.

Sur ce port, on ne monte que les routes d'affichage public, en lecture seule : `/arene{N}/overlay` et ses ressources statiques, `GET /api/arenas/:arenaId`, `GET /api/arenas/:arenaId/obs-json`, et la connexion Socket.IO du rôle `overlay`. Toute autre route répond 404.

On ne transporte sur ce port ni mot de passe, ni cookie `bp_token_arena{N}`, ni donnée de saisie, et on n'y pose aucun cookie de session.

## Conséquences

- Pour plusieurs épreuves en parallèle, le port d'affichage suit le port de saisie (8067 → 9067). La réservation des ports (`portProbe`) doit en tenir compte.
- Le filtrage du serveur distant (ADR-0029, `publicDto`) reste la référence. Le port d'affichage restreint les routes servies ; il n'ajoute aucune donnée.
- ADR-0029 interdit de servir des données complètes à un socket sans compte. Le rôle `overlay` ne reçoit que les champs d'affichage (nom, score, statut du match, chrono). Cela reste à prouver par test dans la PR de code.
- La réponse de `GET /api/arenas/:arenaId` doit être bornée à l'affichage. Si elle contient plus (tireurs hors match, données de saisie), le port d'affichage ne la sert pas, ou une vue réduite est créée.
- Un éventuel amendement d'ADR-0029 (préciser « HTTPS par défaut » pour ce port) fera l'objet d'une proposition séparée, validée par le mainteneur avant le code (ADR-0001).
- Reste à faire, dans une PR de code distincte après acceptation : routes et port, case du configurateur, tests (port désactivé par défaut ; routes absentes = 404 ; pas de cookie ni de jeton ; socket limité à `overlay` ; réponse bornée), mise à jour de `TROUBLESHOOTING.md`.

## Alternatives écartées

- **Basculer tout le serveur en HTTP** : fait passer les mots de passe des arbitres et les sessions en clair. Écarté.
- **Certificat installé sur le PC OBS seulement** : dépend de chaque poste, et casse quand l'IP change. Gardé comme solution de repli dans `TROUBLESHOOTING.md`, pas comme décision.
- **Nom d'hôte dans le SAN du certificat** : utile, mais ne règle pas le refus de Chromium pour un certificat non reconnu. Traité à part.

## Questions tranchées par le mainteneur (2026-12-10)

1. Seul l'overlay est exposé en HTTP. Le kiosque et les tableaux publics (`/public`, `/matchs`) restent en HTTPS.
2. Le rôle Socket.IO `kiosk` est refusé sur le port d'affichage ; seul `overlay` est accepté.
3. Restriction par adresse IP source possible : à préciser dans une PR de code (liste blanche de réseaux locaux ou IP de la machine OBS), non fixée ici.

## Code proposé (esquisse, non intégrée)

Esquisse pour la PR de code, à valider avec la décision. Elle réutilise `createHttpListener` (`src/main/remote/serverSetup.ts:37`) pour le principe, mais avec un serveur HTTP sans TLS et une application Express qui ne monte que l'affichage.

Nouveau fichier proposé : `src/main/remote/publicDisplayServer.ts`

```ts
import express from 'express';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';

/** 8066 (saisie distante) -> 9066 (affichage public). */
export const PUBLIC_DISPLAY_PORT_OFFSET = 1000;

export function publicDisplayPort(remotePort: number): number {
  return remotePort + PUBLIC_DISPLAY_PORT_OFFSET;
}

/**
 * Port d'affichage public, HTTP en clair, lecture seule.
 * Pas de session, pas de cookie, pas de requireArenaAuth : tout le reste répond 404.
 */
export function createPublicDisplayStack(
  overlayView: (arenaId: string) => Record<string, unknown> | null // champs d'affichage seulement
) {
  const app = express();
  app.disable('x-powered-by');

  // La page overlay est chargée par le même loader HTML que le port principal (htmlLoader)
  app.get('/arene:arenaId/overlay', (req, res) => {
    // ... envoi de la page overlay (ressources statiques incluses)
    res.status(200).end();
  });

  app.get('/api/arenas/:arenaId', (req, res) => {
    const view = overlayView(req.params.arenaId);
    if (!view) return res.status(404).end();
    res.json(view);
  });

  app.use((_req, res) => res.status(404).end());

  const server = createServer(app); // volontairement sans TLS
  const io = new SocketIOServer(server, {
    maxHttpBufferSize: 1e5,
    cors: { origin: false },
  });
  io.on('connection', socket => {
    socket.on('join_arena', (payload: { arenaId: string; role: string }) => {
      if (payload?.role !== 'overlay') {
        socket.disconnect(true); // kiosk et autres rôles refusés sur ce port (cf. questions ouvertes)
        return;
      }
      socket.join(`overlay:${payload.arenaId}`);
    });
  });

  return { app, server, io };
}
```

Points à prouver dans la PR de code (tests) : port 404 pour toute route absente ; aucun cookie posé ; `join_arena` avec un rôle autre que `overlay` refusé ; `overlayView` ne renvoie que les champs d'affichage ; port désactivé par défaut (aucune écoute tant que la case n'est pas cochée) ; repli si 9066 est pris (affiché dans le configurateur, pas de port de remplacement).
