# ADR-0105 — Incident d'arbitrage : motif transmis au DT, interruption tenue par le serveur

- **Statut** : Proposée (validée sur le fond le 2026-12-23 ; « Acceptée » avec le lot de code)
- **Date** : 2026-12-23
- **Tickets** : #2501 (suite de la PR #2676), lié à #2535

## Contexte

Aux armes conventionnelles, le bouton « Incident » de la tablette suspend le combat (médical,
matériel, autre). Trois manques :

- l'appel du DT ([ADR-0059](0059-appels-dt-multi-poste.md)) part sans motif : `reason` ne connaît
  que `black_card` et `abandon` ; le motif est seulement journalisé ;
- l'écran d'arène ignore l'interruption ;
- l'interruption n'existe que dans la page de la tablette : un rafraîchissement la perd.

## Décision

1. **Motif de l'appel.** On ajoute `medical`, `material` et `other` à `DtCallReason`. La notification du
   DT affiche le motif. Le registre, les opérations et les droits de l'ADR-0059 ne changent pas.
2. **Interruption tenue par le serveur distant.** On garde dans l’arène `interruption: { motive } | null`,
   en mémoire : ni base, ni migration, ni nouvel événement du journal (la trace est l'appel déjà
   journalisé). Elle est posée par `arena_control` `dt_call` avec un motif d'interruption, et levée
   par une nouvelle action `arena_control` `resume_incident`, ou quand le combat change ou se
   termine. L'acquittement par le DT ne la lève pas : la reprise appartient à l'arbitre.
3. **Diffusion.** On ajoute à l’état d’arène envoyé aux écrans un booléen `interrupted`, sans motif.
   Dans cet état, le motif n’est envoyé qu’à la tablette arbitre authentifiée : il peut relever de la
   santé ([RGPD](../RGPD_TECHNIQUE.md)). Le DT le reçoit par l’appel (point 1). L’écran d’arène
   affiche « Combat interrompu ».
4. **Rafraîchissement.** On rétablit à la reconnexion de la tablette le bandeau et le motif depuis
   l'état reçu. Le chronomètre reste arrêté.

## Conséquences

- Un redémarrage du serveur distant oublie les interruptions, comme les appels du DT.
- Textes nouveaux dans les 10 langues.
- Hors périmètre : le chronomètre de pause médicale et son suivi (#2535).

## Alternatives écartées

- **Envoyer le motif à tous les écrans** : affiche une information de santé au public.
- **Mémoriser l'incident dans la tablette (`localStorage`)** : l'écran d'arène resterait ignorant,
  et une autre tablette de la piste aussi.
- **Événement du journal et table** : une interruption n'est pas un fait du résultat.
