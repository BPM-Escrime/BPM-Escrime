# ADR-0113 — Le compagnon mobile de l'arbitre est une application Capacitor, en lecture seule, reliée au serveur du poste

- **Statut** : Proposée (texte validé par le mainteneur le 2026-12-24, réponse « Je valide, continue », PR #3001 ; passe « Acceptée » avec le lot (a))
- **Date** : 2026-12-24
- **Tickets** : #2885 ; s'appuie sur #2702, #2497

## Contexte

- L'arbitre ne sait pas toujours quelle poule ou quel match il arbitre, sur quelle piste, à
  quelle heure. La saisie reste dans le navigateur (hors de cette ADR).
- La salle peut être sur un LAN sans Internet : aucun service push externe (FCM, APNs).
- Le poste sert un certificat auto-signé. Un navigateur refuse alors le service worker : une
  PWA ne s'installe pas de façon fiable et ne notifie pas application fermée.
- Le serveur distant est lancé par épreuve (ADR-0020). Un arbitre travaille sur la journée :
  seul le serveur du mode Client-Serveur (port 8065, ADR-0029) couvre tout le poste.
- L'heure annoncée est lisible sur le réseau (`getAnnouncedSchedule`, ADR-0079), sans arbitre.
  L'heure prévue par match reste sur le poste (ADR-0070).

## Décision

1. **Technologie** : application Capacitor, TypeScript et React, dans `mobile/` de ce dépôt.
   Elle reprend le contrat (`BpmClient`) et `src/shared/domain`.
2. **Plateformes** : Android d'abord, APK joint aux releases GitHub. iOS plus tard.
3. **Transport** : `/api` Socket.IO du serveur 8065 (ADR-0020), sans nouveau port ni
   API REST.
4. **Appariement** : le DT affiche un QR code par arbitre (adresse, empreinte du certificat,
   code à usage unique). L'application épingle l'empreinte et échange le code contre un jeton
   (`POST /compagnon/appariement` sur 8065, avec ou sans `--server`), limité à cet arbitre et à
   la journée, révocable. Ni compte ni mot de passe, aucun rôle `referee` d'ADR-0029 (il donne
   l'écriture des scores).
5. **Droits** : lecture seule de son propre agenda. Aucune commande de score.
6. **Données** : une requête `getRefereeAgenda` (abonnement `onRefereeAgenda`, signal suivi d'une relecture, ADR-0010) rend les poules et
   matchs de l'arbitre du jeton : piste, heure annoncée (ADR-0079), état. L'arbitre vient du
   jeton, jamais de l'entrée : sans jeton d'arbitre, l'opération est refusée
   (`permission_denied`), compte compris. Droit déclaré : `competition:read`. Noms selon le réglage RGPD ; ni licence ni date de naissance.
7. **Notifications** : locales, créées par l'application à la réception (affectation, piste,
   heure annoncée, appel du DT). Android : service de premier plan qui garde la connexion.
8. **Hors ligne** : dernier agenda gardé sur le téléphone, avec l'heure de dernière mise à jour.

## Conséquences

- Lots : (a) appariement et `getRefereeAgenda` côté poste ; (b) application Android ; (c) appel
  du DT vers un arbitre ; (d) iOS.
- L'épinglage du certificat et la connexion en arrière-plan demandent du code natif.
- Nouveau build en CI, clé de signature Android à conserver.
- Nouveau type de jeton et filtre par arbitre sur 8065 : ADR-0020, ADR-0029 et ADR-0060 amendées
  avec cette ADR (effet au lot (a)). Schéma du jeton (migration) : à préciser dans ce lot.
- `mobile/` est une couche d'interface : ADR-0002 à amender avant le lot (b).
- Le serveur 8065 doit être démarré pendant la compétition.
- **iOS** : sans APNs, l'application fermée ou en arrière-plan ne reçoit rien, sauf avec
  _Local Push Connectivity_ (autorisation spéciale d'Apple, réseaux Wi-Fi déclarés).

## Alternatives écartées

- **PWA** : certificat auto-signé, pas de notification application fermée sans service push.
- **Natif Kotlin et Swift** : deux bases de code, contrat et règles à réécrire.
- **Flutter, React Native** : mêmes limites d'arrière-plan, et ni les composants web ni (Flutter)
  le domaine TypeScript ne sont repris.
- **Serveur distant 8066** : une épreuve à la fois.
