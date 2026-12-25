# Événements Socket.IO

> ⚠️ Fichier **généré** par `npm run docs:socket` (`scripts/generate-socket-doc.js`).
> Ne pas éditer à la main. La CI échoue (`npm run check:socket-doc`) s'il n'est
> pas régénéré après ajout / suppression d'un événement.

Serveur : `src/main/remoteScoreServer.ts` + `src/main/remote/*.ts` (Express 5 + Socket.IO, port 8066).
Clients : pages `src/remote/*.html`. `{…}` = segment dynamique (n° d'arène, de poule…).
Guide fonctionnel : [ARBITRAGE.md](ARBITRAGE.md), [REMOTE_SCORE_GUIDE.md](REMOTE_SCORE_GUIDE.md) ; référence technique : [SAISIE_DISTANTE_TECHNIQUE.md](SAISIE_DISTANTE_TECHNIQUE.md).

## Client → serveur

| Événement | Écouté par le serveur | Émis par |
|---|:---:|---|
| `arena_control` | ✓ | `arena.html`, `public.html`, `referee.html` |
| `client:battery` | ✓ | `referee.html` |
| `client:pong` | ✓ | `arena.html`, `kiosk.html`, `lobby.html`, `public.html`, `referee.html` |
| `client:register` | ✓ | `arena.html`, `kiosk.html`, `lobby.html`, `public.html`, `referee.html` |
| `dashboard:subscribe` | ✓ | `dashboard.html` |
| `join_arena` | ✓ | `arena.html`, `overlay.html`, `public.html`, `referee.html`, `teamReferee.html` |
| `join_pool` | ✓ | `pool.html` |
| `join_team_arena` | ✓ | `teamArena.html`, `teamReferee.html` |
| `team_advance_bout` | ✓ | `teamReferee.html` |
| `team_card` | ✓ | `teamReferee.html` |
| `team_card_cancel` | ✓ | `teamReferee.html` |
| `team_fencer_card` | ✓ | `teamReferee.html` |
| `team_passivity_card` | ✓ | `teamReferee.html` |
| `team_reset_bout` | ✓ | `teamReferee.html` |
| `team_timer_pause` | ✓ | `teamReferee.html` |
| `team_timer_start` | ✓ | `teamReferee.html` |
| `team_touch` | ✓ | `teamReferee.html` |

### Actions `arena_control`

Champ `action` de l'événement `arena_control` (`handleArenaControl`) :
`add_card`, `arena_exit`, `card_announcement`, `card_cancel`, `card_given`, `card_history`, `change_referee`, `coin_flip`, `dt_call`, `dt_cancel`, `exit_announcement`, `finish`, `next`, `pause`, `pause_timer`, `prev`, `release_match`, `reset_scores`, `reset_timer`, `resume_incident`, `salve`, `select_match`, `start`, `toggle_swap`, `update_score`, `update_timer`, `waiting_overtime`.

## Serveur → client

| Événement | Émis par le serveur | Écouté par |
|---|:---:|---|
| `arena:{…}:card_announcement` | ✓ | `arena.html`, `public.html` |
| `arena:{…}:card_cancelled` | ✓ | — |
| `arena:{…}:card_history` | ✓ | — |
| `arena:{…}:coin_flip` | ✓ | `arena.html`, `public.html` |
| `arena:{…}:dt_call_ack` | ✓ | `referee.html` |
| `arena:{…}:exit_announcement` | ✓ | `arena.html` |
| `arena:{…}:interruption` | ✓ | `referee.html` |
| `arena:{…}:prev_result` | ✓ | `referee.html` |
| `arena:{…}:replay` | ✓ | `overlay.html` |
| `arena:{…}:sabre_break` | ✓ | `referee.html` |
| `arena:{…}:score_limit_reached` | ✓ | `referee.html` |
| `arena:{…}:sign_request` | ✓ | `referee.html` |
| `arena:{…}:update` | ✓ | `arena.html`, `overlay.html`, `public.html`, `referee.html` |
| `arena_busy` | ✗ | `referee.html`, `teamReferee.html` |
| `arenas:updated` | ✓ | — |
| `auth_error` | ✓ | `referee.html`, `teamReferee.html` |
| `bracket:update` | ✓ | `kiosk.html` |
| `kiosk:data` | ✓ | `demo.html`, `kiosk.html` |
| `kiosk:note` | ✓ | `kiosk.html` |
| `logo:update` | ✓ | `kiosk.html` |
| `match:finished` | ✓ | — |
| `match:reset` | ✓ | — |
| `matches:update` | ✓ | `dashboard.html` |
| `pool:{…}:update` | ✓ | `pool.html` |
| `pools:update` | ✓ | `dashboard.html` |
| `rankings:update` | ✓ | `dashboard.html` |
| `server:command` | ✓ | `arena.html`, `kiosk.html`, `lobby.html`, `pool.html`, `public.html`, `referee.html` |
| `strips:plan` | ✓ | — |
| `team_arena_error` | ✓ | `teamReferee.html` |
| `team_arena_state` | ✓ | `teamArena.html`, `teamReferee.html` |
| `team_passivity_black` | ✓ | `teamReferee.html` |
| `tts:update` | ✓ | `referee.html` |
| `wallpaper:update` | ✓ | `arena.html` |

✗ dans « Émis par le serveur » : écouté par une page mais jamais émis tel quel
(nom construit autrement, ou événement mort côté page).

## Espace de noms `/api` : contrat d'API (ADR-0020)

Vue DT dans un navigateur (`/dt/`, client `WsClient`) et poste client Electron, servis par
`src/main/engine/api/wsAdapter.ts`. Poignée de main refusée sans le cookie `bp_dt_token` de
l'espace « Vue DT » (`POST /api/dt/login`) ou le jeton de session d'un compte du multi-poste
([ADR-0029](adr/0029-multi-poste-roles-bail.md)). Vue DT : lecture seule, requêtes et
abonnements `competition:read` / `cards:read` de l'épreuve du serveur. Compte `assistant` :
lecture de toutes les épreuves du poste serveur, `score:write` et `checkin:write` sur sa
portée. Le reste répond `permission_denied` ou `lease_required`. Même enveloppe et mêmes codes d'erreur que l'IPC
([API_CONTRACT.md](API_CONTRACT.md)).

| Événement | Sens | Données |
|---|---|---|
| `api:invoke` | client → serveur | `(name, input, ack)` → `ApiEnvelope` |
| `api:subscribe` | client → serveur | `(id, name, input, ack)` → `ApiEnvelope` |
| `api:unsubscribe` | client → serveur | `(id)` |
| `api:event` | serveur → client | `(id, signal)` : relire par une requête |
