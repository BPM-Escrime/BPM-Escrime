# ADR-0109 — Console web : la taille d'un message Socket.IO suit la limite des fichiers du contrat

- **Statut** : Proposée. Option choisie par Claude sur délégation du mainteneur (« fais des choix pour moi », #2776) ; acceptée au merge de sa PR (revue du mainteneur, sans auto-merge)
- **Date** : 2026-12-24
- **Tickets** : #2776 (limite (a) d'[ADR-0107](0107-sauvegarde-a-la-demande-serveur-pi.md) § 5 : un `.bpm` de plus de 750 Ko environ ne passerait pas depuis le navigateur)
- **Complète** : [ADR-0021](0021-services-plateforme.md), [ADR-0022](0022-fonctions-du-poste-contrat.md) (fichiers de données du contrat, contenu base64), [ADR-0060](0060-mode-serveur-application-web.md) (console web), [ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md) (accès réseau et comptes). N'amende aucune phrase d'ADR acceptée

## Contexte

Le contrat accepte des fichiers de données jusqu'à `MAX_DATA_FILE_BYTES` = 100 Mio, en base64 (`src/shared/api/contractFiles.ts`) : ouverture d'un `.bpm` ou `.bpm` chiffré, import d'archive de tireurs, photos ZIP, sauvegarde `.bpclub`, tableur du Mode Club. Le serveur de la console web (`stationServer.ts`) crée pourtant son Socket.IO avec `maxHttpBufferSize: 1e6` : un message entrant de plus de 1 Mo est refusé et la connexion coupée. Un fichier de plus de 750 Ko environ n'atteint donc jamais le contrat depuis un navigateur, alors que le bureau (IPC) le passe. Seuls les messages **entrants** sont concernés : un fichier rendu par le serveur n'est pas borné par cette option.

L'accès est déjà borné avant le premier message : réseau autorisé refusé dès la connexion TCP et origine vérifiée à la poignée de main (ADR-0080), compte et jeton ensuite.

## Décision

1. **La limite de message du serveur de la console (`stationServer.ts`) est dérivée de la limite du contrat** : taille base64 maximale d'un fichier (`ceil(MAX_DATA_FILE_BYTES / 3) × 4`) plus une marge de 64 Kio pour l'enveloppe (nom d'opération, mot de passe, identifiants). Une seule constante exportée du contrat, pas de second nombre à tenir à jour. Ce que le contrat accepte, le transport le porte.
2. **Les autres serveurs ne changent pas** : tablettes et écrans (`serverSetup.ts`, 1 Mo) et affichages publics (`publicDisplayServer.ts`, 100 Ko) n'échangent aucun fichier de données.
3. **Aucun changement du contrat, des codes d'erreur ni des écrans** ; pas de transport par morceaux (une opération de plus, un état de téléversement à garder, pour un besoin que la limite alignée couvre).
4. **Charge** : un message de cette taille n'est tamponné qu'en mémoire, un à la fois par connexion ; le jeton et le réseau autorisé de l'ADR-0080 restent la barrière. Un poste de 2 Go (Pi 4) tient un tel message ; le risque d'un poste du réseau autorisé qui en enverrait de gros est accepté, comme pour tout service du réseau local, et n'est pas aggravé hors de ce réseau.
5. **Documentation** : docs/SERVEUR_RASPBERRY_PI.md (la limite de 750 Ko disparaît ; un fichier de plus de 100 Mio reste refusé par le contrat).

## Alternatives écartées

- **Téléversement par morceaux** : écarté : nouveau protocole et état serveur pour un gain nul tant que le contrat plafonne à 100 Mio.
- **Limite plus basse que le contrat** (par exemple 16 Mio) : écartée : deux plafonds incohérents, et un refus brutal (connexion coupée) au lieu du refus propre du contrat.
- **Ne rien changer** : écarté : le critère « sur un Pi neuf » d'ADR-0107 § 5 échoue dès qu'une base dépasse 750 Ko.

## Conséquences

- Ouvrir un `.bpm` ou importer un fichier de taille réaliste depuis le navigateur fonctionne comme sur le bureau, jusqu'à 100 Mio.
- Au-delà de la limite du contrat, le refus vient du contrat (`invalid_input`), pas d'une coupure de connexion : la limite du transport suit toujours celle du contrat.
- Tests exigés avec le code : la limite du serveur de la console égale la formule dérivée de `MAX_DATA_FILE_BYTES` (lue sur l'instance Socket.IO) ; un message de plus de 1 Mo mais sous la limite arrive jusqu'à la commande (par un vrai client Socket.IO) ; un message au-delà de la limite est refusé ; les serveurs des tablettes et des affichages publics gardent leur limite.
