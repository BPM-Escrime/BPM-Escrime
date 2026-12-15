# ADR-0080 — Administration distante active par défaut en mode serveur (`--server`)

- **Statut** : Proposée (brouillon, non validée par le mainteneur). Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge). Les options du § « Questions ouvertes » attendent sa réponse.
- **Date** : 2026-12-15
- **Tickets** : #2776 (épique Raspberry Pi, choix 1 des décisions à prendre), #2578 (mode serveur), #2526 (RBAC granulaire), #2457 (paquet systemd)
- **Amende** : rien pour l'instant. Les amendements prévus sont listés en « Conséquences ».

## Contexte

L'épique #2776 veut un Raspberry Pi sans écran ni clavier, administrable depuis un navigateur. Aujourd'hui, l'administration distante n'est pas active sans réglage humain :

- Le serveur du mode Client-Serveur (`src/main/station/stationServer.ts`, port 8065) est **désactivé par défaut** sur le poste de bureau (`<userData>/station-server.json`, ADR-0060 § « Contexte » et « Mode Client-Serveur »). Il ne s'active que dans **Paramètres**.
- En `--server`, le même serveur sert l'application web et le compte `admin` du réseau peut appeler les opérations `remote:admin` (serveur distant, Mode Club, appareils), ADR-0060 § « Conséquences ».
- Les opérations `remote:admin` restent « jamais servies sur le réseau » hors `--server` (ADR-0023, ADR-0059). Ce point ne change pas.
- Le serveur distant par épreuve (8066, `remoteScoreServer.ts`) est lancé par épreuve et filtre ses paquets par `publicDto.ts` (ADR-0060, « Application web sur le serveur distant »). Il n'est pas concerné par cette ADR.
- Les réglages de l'accès réseau (liaison, HTTPS, port) sont ceux du poste (`station-server.json`) : ADR-0060 § « Mode Client-Serveur ».

Sur une cible sans écran, aucun réglage local n'est possible. Il faut donc un défaut sûr, écrit dans le code, et non un réglage à faire sur place.

## Décision

*Proposition, à valider par le mainteneur.*

1. **En `--server`, le serveur du poste (8065) est actif au démarrage**, sans réglage. Si `station-server.json` est absent, le défaut est « activé » en `--server` seulement. Le poste de bureau garde « désactivé » (ADR-0060 inchangée hors `--server`). Un fichier présent est respecté : un administrateur peut désactiver le serveur.
2. **Périmètre réseau par défaut** :
   - écoute sur les interfaces du réseau local (loopback et plages privées) ; jamais sur une adresse publique ;
   - toute requête d'une adresse hors du réseau local configuré est refusée, même avec un jeton valide ;
   - le sous-réseau est celui de l'assistant de premier démarrage (#2776, IP fixe recommandée) ; à défaut, celui de l'interface active au démarrage (option B, question 2).
3. **HTTPS obligatoire** pour toute connexion d'un compte. HTTP est refusé, sauf la boucle locale (option C, question 3). Le certificat est propre à l'appareil (`certManager.ts`).
4. **Limitation des tentatives de connexion** : après N échecs (valeur proposée : 5), verrouillage temporaire du compte ou de l'adresse (durée proposée : 15 min). Les limites de `remote/auth.ts` sont réutilisées, à vérifier au lot de code.
5. **Droits inchangés** : les opérations `remote:admin` restent accessibles au seul rôle `admin` en `--server` (ADR-0060). Aucune permission ne devient accordable à un rôle personnalisé ou par attribution (ADR-0054). Le contrôle se fait par `decideAccess`.
6. **Journal** : l'activation par défaut est écrite une fois dans le journal de sécurité (ADR-0054) au premier démarrage, avec le réseau d'écoute retenu.

## Conséquences

- Phrases qui devront être amendées au lot de code (aucune écrite ici) :
  - ADR-0060, § « Mode Client-Serveur » : « Désactivé par défaut » devient « Désactivé par défaut hors `--server` ; actif par défaut en `--server` (ADR-0080) ».
  - ADR-0060, § « Points de vigilance » : le compte `admin` du réseau reste la seule voie d'administration distante ; le cas « serveur actif sans réglage » est ajouté.
- Le défaut est une exposition sur le réseau de la salle dès le branchement. Le risque est borné par les points 2 à 4 ; la fenêtre entre le premier démarrage et le changement de mot de passe reste couverte par ADR-0075 (image Pi).
- Un test de conformité doit prouver chaque point : écoute, refus hors réseau, refus HTTP, verrou après N échecs, absence d'`remote:admin` pour un rôle non `admin`. Il sera écrit avec le lot de code, avant le push de ce lot (règle de `/adr-check`).
- Pas d'exposition sur Internet : hors périmètre (#2776). Pas de relais, pas de redirection de port.

## Alternatives écartées

- **Activer le serveur par défaut partout, y compris sur le poste de bureau** : change l'usage actuel d'un poste avec écran et ouvre le réseau sans demande. Écarté : ADR-0029 garde la main au poste qui a l'écran.
- **Activation seulement sur l'image Raspberry Pi** : même code, deux comportements à maintenir. Écarté au profit de l'option A.
- **Réglage à faire au premier démarrage par un écran ou un SSH** : contraire au critère « aucune autre action sur le Pi » (#2776). Écarté.
- **Accès administrateur par jeton de premier accès** : déjà écarté par ADR-0075.

## Questions ouvertes (réponse du mainteneur attendue avant code)

1. **Portée du défaut** :
   - A (recommandée) : `--server` générique et image Pi, même comportement ;
   - B : image Pi seulement.
2. **Sous-réseau autorisé** :
   - A : saisi à l'assistant de premier démarrage (recommandée) ;
   - B : déduit de l'interface active au démarrage, sans saisie.
3. **HTTP sur la boucle locale** (`127.0.0.1`) :
   - A : autorisé (recommandée, pour les outils locaux) ;
   - B : refusé partout.
4. **Seuil de verrouillage** : valeur proposée 5 échecs / 15 min. Confirmer ou donner d'autres valeurs.
5. **Serveur distant 8066** : confirmer qu'il reste hors de cette ADR (réglages par épreuve inchangés).

## Modèle de suivi

- Lot de code après acceptation : `station-server.json` absent en `--server` = activé ; garde du réseau ; HTTPS obligatoire ; verrou ; journal de l'activation ; tests de la liste du point « Conséquences ».
