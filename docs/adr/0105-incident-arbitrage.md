# ADR-0105 — Incident d'arbitrage : motif transmis au DT, interruption tenue par le serveur

- **Statut** : Proposée
- **Date** : 2026-12-23
- **Tickets** : #2501 (suite de la PR #2676), lié à #2535

## Contexte

Aux armes conventionnelles, le bouton « Incident » de la tablette suspend le combat (médical,
matériel, autre). Trois manques :

- l'appel du DT ([ADR-0059](0059-appels-dt-multi-poste.md)) part sans motif : `reason` ne connaît
  que `black_card` et `abandon` ;
- l'écran d'arène ignore l'interruption ;
- l'interruption n'existe que dans la page de la tablette : un rafraîchissement la perd.

L'appel médical (#2535) a sa propre proposition, l'[ADR-0063](0063-appel-medical.md).

## Décision

1. **Motif de l'appel.** On ajoute `material` et `other` à `DtCallReason`. La notification du DT
   affiche le motif. Le registre, les opérations et les droits de l'ADR-0059 ne changent pas. Le
   motif médical n'est pas traité ici : il relève de l'ADR-0063.
2. **Interruption tenue par le serveur distant.** On garde dans l'arène
   `interruption: { motive: 'material' | 'other' | null } | null`, en mémoire : ni base, ni
   migration, ni événement du journal. Elle est posée par `arena_control` `dt_call` avec un motif
   d'interruption (`motive: null` pour l'incident médical), et levée par une nouvelle action
   `arena_control` `resume_incident`, ou quand le combat change ou se termine. L'acquittement par le
   DT ne la lève pas : la reprise appartient à l'arbitre.
3. **Diffusion.** On ajoute à l'état d'arène envoyé aux écrans un booléen `interrupted`, sans motif.
   Dans cet état, le motif n'est envoyé qu'à la tablette arbitre authentifiée ; le DT le reçoit par
   l'appel (point 1). L'écran d'arène affiche « Combat interrompu ».
4. **Rafraîchissement.** On rétablit à la reconnexion de la tablette le bandeau et le motif depuis
   l'état reçu (sans motif : « Combat interrompu »). Le chronomètre reste arrêté.

## Conséquences

- Un redémarrage du serveur distant oublie les interruptions. Les appels du DT, tenus par le moteur,
  restent jusqu'à son propre redémarrage (ADR-0059).
- L'acceptation de l'ADR-0063 devra dire comment son appel médical pose cette interruption.
- Textes nouveaux dans les 10 langues.

## Alternatives écartées

- **Traiter le motif médical ici** : ferait deux modèles de l'appel médical (ADR-0063).
- **Envoyer le motif à tous les écrans** : inutile au public, et un motif peut être sensible.
- **Mémoriser l'incident dans la tablette (`localStorage`)** : l'écran d'arène resterait ignorant,
  et une autre tablette de la piste aussi.
- **Événement du journal et table** : une interruption n'est pas un fait du résultat.
