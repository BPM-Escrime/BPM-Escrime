# ADR-0080 — Administration distante active par défaut en mode serveur (`--server`)

- **Statut** : Proposée (brouillon). Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge). Les amendements de ADR-0029 et ADR-0060 qu'elle demande sont écrits dans la même PR, validés par le mainteneur (option A, 2026-12-15). Questions ouvertes ci-dessous.
- **Date** : 2026-12-15
- **Tickets** : #2776 (épique Raspberry Pi, choix 1 des décisions à prendre), #2578 (mode serveur), #2526 (RBAC granulaire), #2457 (paquet systemd)
- **Amende** : [ADR-0029](0029-multi-poste-roles-bail.md) § « Sécurité du lien » (HTTP hors `--server` seulement) et [ADR-0060](0060-mode-serveur-application-web.md) (`--server-http`, boucle locale seulement). Chaque phrase amendée porte sa date dans l'ADR concernée.

## Contexte

L'épique #2776 veut un Raspberry Pi sans écran ni clavier, administrable depuis un navigateur. Aujourd'hui :

- `--server` (ADR-0060) allume le serveur du poste (`src/main/station/stationServer.ts`, port 8065) pour l'exécution, sans écrire `station-server.json`. Le serveur est donc déjà actif en `--server`, sans réglage.
- Sur le poste de bureau, le serveur est désactivé par défaut et ne s'active que depuis **Paramètres → Mode Client-Serveur** (ADR-0029 § « Mode Client-Serveur », ADR-0060 § « Contexte »). Ce défaut reste inchangé.
- Les opérations `remote:admin` restent « jamais servies sur le réseau » hors `--server` (ADR-0023, ADR-0059). Cette ADR ne les touche pas.
- Le serveur distant par épreuve (8066, `remoteScoreServer.ts`) n'est pas concerné.
- En `--server`, HTTP est aujourd'hui permis (`--server-http`, ADR-0060 ; « HTTP reste permis » pour le poste client, ADR-0029). Sur une cible connectée à un réseau de salle, cela expose mot de passe et données en clair.

Ce qui manque donc pour l'image Raspberry Pi n'est pas l'activation, déjà acquise en `--server`, mais le périmètre réseau et le transport.

## Décision

*Proposition, validée par le mainteneur pour les amendements ci-dessus.*

1. **En `--server`, le serveur du poste reste actif sans réglage**, comme aujourd'hui (ADR-0060). `station-server.json` n'est ni lu ni écrit en `--server`. Le poste de bureau garde « désactivé par défaut » (ADR-0029, inchangé).
2. **Périmètre réseau en `--server`** :
   - écoute sur la boucle locale et sur les plages privées du réseau local ; jamais sur une adresse publique ;
   - toute requête d'une adresse hors du réseau local configuré est refusée, même avec un jeton valide ;
   - le sous-réseau est celui saisi à l'assistant de premier démarrage (#2776, IP fixe recommandée) ; à défaut, celui de l'interface active au démarrage (question 2).
3. **HTTPS obligatoire en `--server` hors boucle locale**. HTTP n'est servi que sur `127.0.0.1` (amendements ADR-0029 et ADR-0060). Le certificat est propre à l'appareil (`certManager.ts`).
4. **Limitation des tentatives de connexion** : après N échecs (valeur proposée : 5), verrouillage temporaire du compte ou de l'adresse (durée proposée : 15 min). Les limites de `remote/auth.ts` sont réutilisées, à vérifier au lot de code.
5. **Droits inchangés** : les opérations `remote:admin` restent accessibles au seul rôle `admin` en `--server` (ADR-0060). Aucune permission ne devient accordable à un rôle personnalisé ou par attribution (ADR-0054). Le contrôle se fait par `decideAccess`.
6. **Journal** : chaque démarrage `--server` écrit une ligne dans le journal de sécurité (ADR-0054) avec le réseau d'écoute retenu.

## Conséquences

- Amendements écrits dans cette PR :
  - ADR-0060, Statut et § « `--server` » : `--server-http` ne sert HTTP que sur la boucle locale.
  - ADR-0029, Statut et § « Sécurité du lien » : HTTP reste permis hors `--server` ; en `--server`, seulement sur la boucle locale.
- Aucune phrase d'ADR-0029 ou d'ADR-0060 sur « Désactivé par défaut » ou « Paramètres → Mode Client-Serveur » n'est modifiée : elle reste vraie hors `--server`.
- Le défaut est une exposition sur le réseau de la salle dès le branchement. Le risque est borné par les points 2 à 4 ; la fenêtre entre le premier démarrage et le changement de mot de passe reste couverte par ADR-0075 (image Pi).
- Les tests qui prouvent chaque point (écoute, refus hors réseau, refus HTTP hors boucle locale, verrou après N échecs, absence d'`remote:admin` pour un rôle non `admin`) sont écrits avec le lot de code, avant le push de ce lot.
- Pas d'exposition sur Internet : hors périmètre (#2776). Pas de relais, pas de redirection de port.

## Alternatives écartées

- **Activer le serveur par défaut partout, y compris sur le poste de bureau** : change l'usage d'un poste avec écran et ouvre le réseau sans demande. Écarté : ADR-0029 garde la main au poste qui a l'écran.
- **Activation seulement sur l'image Raspberry Pi** : même code, deux comportements à maintenir. Écarté.
- **Réglage à faire au premier démarrage par un écran ou un SSH** : contraire au critère « aucune autre action sur le Pi » (#2776). Écarté.
- **Accès administrateur par jeton de premier accès** : déjà écarté par ADR-0075.

## Questions ouvertes (réponse du mainteneur attendue avant code)

1. **Portée du défaut** :
   - A (recommandée) : `--server` générique et image Pi, même comportement ;
   - B : image Pi seulement.
2. **Sous-réseau autorisé** :
   - A : saisi à l'assistant de premier démarrage (recommandée) ;
   - B : déduit de l'interface active au démarrage, sans saisie.
3. **HTTP sur la boucle locale** : écrit dans les amendements (autorisé, point 3). Confirmer.
4. **Seuil de verrouillage** : valeur proposée 5 échecs / 15 min. Confirmer ou donner d'autres valeurs.
5. **Serveur distant 8066** : confirmer qu'il reste hors de cette ADR (réglages par épreuve inchangés).

## Modèle de suivi

- Lot de code après acceptation : garde du réseau (point 2) ; HTTPS hors boucle locale (point 3) ; verrou (point 4) ; ligne de journal au démarrage (point 6) ; tests de la liste du § « Conséquences ».
