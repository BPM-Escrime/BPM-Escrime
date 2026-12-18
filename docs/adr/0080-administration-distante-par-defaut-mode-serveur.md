# ADR-0080 — Administration distante active par défaut en mode serveur (`--server`)

- **Statut** : Acceptée (merge de la PR #2867, 2026-12-18, par le mainteneur) ; avant : Proposée ; questions ouvertes tranchées le 2026-12-17 (le mainteneur a délégué la décision à Claude : « Rédige et décide pour moi », #2776) ; acceptée au merge de sa PR (revue du mainteneur, sans auto-merge). Les amendements de ADR-0029 et ADR-0060 qu'elle demande sont écrits dans la même PR, validés par le mainteneur (option A, 2026-12-15) ; ils prennent effet avec le lot de code de cette ADR, lot 1 en revue (#2776) : garde réseau, HTTP sur la boucle locale, verrou, journal. Réponses aux questions ouvertes au § « Réponses aux questions ouvertes » ; amendée le 2026-12-18 (ajout du verrou d'ADR-0029 § « Comptes » aux amendements ; texte « Proposition » du chapeau retiré, état du lot mis à jour ; point 2 et réponse 2 : saisie du sous-réseau à l'assistant renvoyée au lot suivant, repli sur les interfaces privées actives (validé par le mainteneur avant le push du lot 1) ; validé par le mainteneur après la rédaction du code du lot 1 et avant son push)
- **Date** : 2026-12-15
- **Tickets** : #2776 (épique Raspberry Pi, choix 1 des décisions à prendre), #2578 (mode serveur), #2526 (RBAC granulaire), #2457 (paquet systemd)
- **Amende** : [ADR-0029](0029-multi-poste-roles-bail.md) § « Sécurité du lien » (HTTP hors `--server` seulement) et § « Comptes » (verrou de `--server`, réponse 4) _(Amendé le 2026-12-18, validé par le mainteneur après la rédaction du code du lot 1 et avant son push : remplace « § « Sécurité du lien » (HTTP hors `--server` seulement) » par « § « Sécurité du lien » (HTTP hors `--server` seulement) et § « Comptes » (verrou de `--server`, réponse 4) »)_ et [ADR-0060](0060-mode-serveur-application-web.md) § « `--server` » (`--server-http`, boucle locale seulement). Chaque phrase amendée porte sa date dans l'ADR concernée.

## Contexte

L'épique #2776 veut un Raspberry Pi sans écran ni clavier, administrable depuis un navigateur. Aujourd'hui :

- `--server` (ADR-0060) allume le serveur du poste (`src/main/station/stationServer.ts`, port 8065) pour l'exécution, sans écrire `station-server.json`. Le serveur est donc déjà actif en `--server`, sans réglage.
- Sur le poste de bureau, le serveur est désactivé par défaut et ne s'active que depuis **Paramètres → Mode Client-Serveur** (ADR-0029 § « Mode Client-Serveur »). Ce défaut reste inchangé.
- Les opérations `remote:admin` restent « jamais servies sur le réseau » hors `--server` (ADR-0023, ADR-0059). Cette ADR ne les touche pas.
- Le serveur distant par épreuve (8066, `remoteScoreServer.ts`) n'est pas concerné.
- État du code à la date de cette ADR : `--server-http` sert HTTP sur toutes les interfaces (`stationServer.ts`, hôte `0.0.0.0` par défaut) ; HTTP est permis pour le poste client (ADR-0029). Sur une cible branchée à un réseau de salle, cela expose mot de passe et données en clair. Ce point est à corriger par le lot de code.

Ce qui manque pour l'image Raspberry Pi n'est donc pas l'activation, déjà acquise en `--server`, mais le périmètre réseau et le transport.

## Décision

_Les amendements de ADR-0029 et ADR-0060 sont validés par le mainteneur. (Amendé le 2026-12-18 : remplace « Proposition ; les amendements de ADR-0029 et ADR-0060 sont validés par le mainteneur. » ; ADR acceptée par le merge de la PR #2867.)_

1. **En `--server`, le serveur du poste reste actif**, comme aujourd'hui (ADR-0060). Le comportement de lecture de `station-server.json` en `--server` n'est pas modifié par cette ADR. Le poste de bureau garde « désactivé par défaut » (ADR-0029, inchangé).
2. **Périmètre réseau en `--server`** (lot de code à livrer) :
   - écoute sur la boucle locale et sur les plages privées du réseau local ; jamais sur une adresse publique ;
   - toute requête d'une adresse hors du réseau local configuré est refusée, même avec un jeton valide ;
   - le sous-réseau est celui des interfaces privées actives au démarrage (question 2) ; la saisie d'un sous-réseau à l'assistant de premier démarrage (#2776, IP fixe recommandée) vient avec cet assistant, lot suivant. _(Amendé le 2026-12-18 : remplace « le sous-réseau est celui saisi à l'assistant de premier démarrage (#2776, IP fixe recommandée) ; à défaut, celui de l'interface active au démarrage (question 2). » ; amendement validé par le mainteneur le 2026-12-18 avant le push du lot 1 (choix « Amender ADR-0080 : saisie au lot suivant », #2776).)_
3. **HTTPS obligatoire en `--server` hors boucle locale**. HTTP n'est servi que sur `127.0.0.1`, avec le lot de code (amendements ADR-0029 et ADR-0060, validés). Le certificat est propre à l'appareil (`certManager.ts`).
4. **Limitation des tentatives de connexion** : après 5 échecs consécutifs, verrouillage de 15 minutes par couple compte + adresse, remis à zéro au succès (valeurs fixes, réponse 4 du § « Réponses »). Les limites de `remote/auth.ts` sont réutilisées, à vérifier au lot de code.
5. **Droits inchangés** : les opérations `remote:admin` restent accessibles au seul rôle `admin` en `--server` (ADR-0060). Aucune permission ne devient accordable à un rôle personnalisé ou par attribution (ADR-0054). Le contrôle se fait par `decideAccess`.
6. **Journal** : chaque démarrage `--server` écrit une ligne dans le journal ordinaire de l'application (logger, `src/shared/services/logger.ts`), avec le réseau d'écoute retenu. Le journal de sécurité de ADR-0054 § 8 (refus et changements de comptes) n'est pas étendu : ADR-0054 reste inchangée.

## Conséquences

- Amendements écrits dans cette PR, prenant effet avec le lot de code :
  - ADR-0060, Statut et § « `--server` » : `--server-http` ne sert HTTP que sur la boucle locale.
  - ADR-0029, Statut et § « Sécurité du lien » : HTTP reste permis hors `--server` ; en `--server`, seulement sur la boucle locale. § « Comptes » : verrou fixe de 5 échecs / 15 minutes en `--server` (réponse 4). _(Amendé le 2026-12-18, même validation : ajoute cette phrase.)_
  - Aucun amendement d'ADR-0054 : le démarrage `--server` va au logger, pas au journal de sécurité (point 6).
- Aucune phrase d'ADR-0029 ou d'ADR-0060 sur « Désactivé par défaut » ou « Paramètres → Mode Client-Serveur » n'est modifiée : elle reste vraie hors `--server`.
- Le défaut est une exposition sur le réseau de la salle dès le branchement. Le risque est borné par les points 2 à 4 ; la fenêtre entre le premier démarrage et le changement de mot de passe reste couverte par ADR-0075 (image Pi).
- Les tests qui prouvent chaque point (écoute, refus hors réseau, refus HTTP hors boucle locale, verrou après N échecs, absence d'`remote:admin` pour un rôle non `admin`) sont écrits avec le lot de code, avant le push de ce lot.
- Pas d'exposition sur Internet : hors périmètre (#2776). Pas de relais, pas de redirection de port.
- Doc à aligner avec le lot de code (hors ADR) : `src/main/cliArgs.ts` (commentaire « HTTP au lieu de HTTPS ») et `docs/MODE_SERVEUR.md` (« HTTP au lieu de HTTPS »).

## Alternatives écartées

- **Activer le serveur par défaut partout, y compris sur le poste de bureau** : change l'usage d'un poste avec écran et ouvre le réseau sans demande. Écarté : ADR-0029 garde la main au poste qui a l'écran.
- **Activation seulement sur l'image Raspberry Pi** : même code, deux comportements à maintenir. Écarté.
- **Réglage à faire au premier démarrage par un écran ou un SSH** : contraire au critère « aucune autre action sur le Pi » (#2776). Écarté.
- **Accès administrateur par jeton de premier accès** : déjà écarté par ADR-0075.

## Réponses aux questions ouvertes (2026-12-17)

Décidées par Claude sur délégation du mainteneur (« Rédige et décide pour moi »). Le mainteneur les valide en revue de la PR ; il peut les renverser avant le lot de code.

1. **Portée du défaut** : option A. `--server` générique et image Pi se comportent pareil. Raison : une seule logique à tester et à maintenir.
2. **Sous-réseau autorisé** : option A. Saisi à l'assistant de premier démarrage. À défaut (assistant pas encore passé), repli sur les sous-réseaux des interfaces privées actives au démarrage, jamais sur « tout ». _(Amendé le 2026-12-18 : remplace « repli sur le sous-réseau de l'interface active au démarrage » ; validé par le mainteneur avant le push du lot 1, choix « Amender ADR-0080 : saisie au lot suivant », #2776.)_ Raison : l'IP fixe recommandée rend la saisie fiable ; le repli évite un poste fermé.
3. ~~HTTP sur la boucle locale~~ : tranché par les amendements (HTTP sur `127.0.0.1` seulement en `--server`).
4. **Seuil de verrouillage** : 5 échecs consécutifs, verrou de 15 minutes, par couple compte + adresse, remis à zéro au succès. Valeurs fixes, non réglables au premier lot.
5. **Serveur distant 8066** : confirmé hors de cette ADR. Réglages par épreuve inchangés.

## Modèle de suivi

- Lot de code après acceptation : garde du réseau (point 2) ; HTTPS hors boucle locale (point 3) ; verrou (point 4) ; ligne de journal au démarrage (point 6) ; tests de la liste du § « Conséquences ».
