# ADR-0058 — Barème des zones du corps : un clic sur une zone marque une touche A / B / C

- **Statut** : Acceptée (2026-12-02, validée par le mainteneur) ; amendée le 2026-12-22 (pas de manche du sabre en épée, fleuret, sabre, #2559 ; validée par le mainteneur)
- **Date** : 2026-12-02
- **Tickets** : #2530 (mode « zone » Entraînement et Club) ; complète [ADR-0055](0055-zones-du-corps-par-touche.md), soumise à [ADR-0002](0002-couches-et-dependances.md)

## Contexte

L'[ADR-0055](0055-zones-du-corps-par-touche.md) compte les zones du corps touchées, sans points,
et renvoie le barème à une ADR ultérieure. En saisie distante (Mode Club, entraînement), le mode
« Zone du corps » remplace les boutons +1 / +3 / +5 : un clic sur une zone ne marquait donc aucun
point. Huit boutons par tireur, c'est aussi trop pour l'arbitre.

## Décision

- **Un clic sur une zone du corps marque une touche**, puis compte la zone. La touche suit le même
  chemin que les boutons de points de la tablette (`addScore` : verrou de l'appareil de piste,
  contrôles, mort subite, salve, envoi). Une touche refusée ne compte pas de zone.
- **Table** (`BODY_ZONE_TOUCH`, `src/shared/domain/club/bodyZones.ts`) : main `M`, manche du
  sabre `H` → zone **A** ; bras `B`, jambe `J` → zone **B** ; tronc `R`, tête `T` → zone **C**.
  Codes retirés de la saisie (avant-bras `A`, cuisse `C`, pied `P`) → **B**.
- **Points** (`bodyZoneSlot`) : zone A, B, C → palier +1, +3, +5 de la tablette ; les points réels
  sont ceux du barème du combat pour ce palier. Olympique sans barème (épée, fleuret, sabre) :
  toute zone vaut le palier +1.
- **Saisie simplifiée** : boutons par tireur dans l'ordre bras, jambe, main, manche du sabre,
  tronc, tête (`BODY_ZONE_INPUT_CODES`) : six au Sabre Laser et aux autres armes, cinq en épée,
  fleuret et sabre, sans la manche du sabre (`bodyZoneInputCodes`). _(Amendé le 2026-12-22,
  #2559, validé par le mainteneur : remplace « six boutons par tireur, dans l'ordre bras, jambe,
  main, manche du sabre, tronc, tête (`BODY_ZONE_INPUT_CODES`). »)_ Avant-bras, cuisse et pied ne sont plus proposés ; la fiche
  d'un membre ne les montre que s'ils ont été touchés.
- La tablette (`src/remote/js/refereeBodyZones.js`, script servi sans module) garde une copie de la
  table et du palier pour les zones saisies, et refuse les autres codes ; un test vérifie que,
  sur les zones de chaque arme, elle est égale aux fonctions du domaine. _(Amendé le 2026-12-22 :
  remplace « pour les six zones saisies » et « sur ces six zones ».)_
- Pas de migration : `corps_a` / `corps_b` gardent leur format (une lettre par touche).

## Conséquences

- Le score d'un combat saisi par zones est le même que par les boutons +1 / +3 / +5.
- Les combats antérieurs gardent leurs lettres `A`, `C`, `P`, comptées dans les statistiques.
- Le simulateur de club ne tire plus que les zones saisies.

## Alternatives écartées

- **Barème configurable par zone** : plus de réglages, sans besoin exprimé.
- **Supprimer `A`, `C`, `P` de l'alphabet** : perdrait les zones des combats déjà enregistrés.
- **Garder « Sabre » et « Manche du sabre »** : deux boutons pour la même touche ; l'utilisateur a
  gardé le manche.
