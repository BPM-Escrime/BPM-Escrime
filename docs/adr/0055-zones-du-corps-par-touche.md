# ADR-0055 — Zone du corps par touche : compteurs par zone en Entraînement et en Club

- **Statut** : Acceptée (au merge de la PR #2531, revue du mainteneur) ; amendée le 2026-12-02
  (code `H`, zones retirées de la saisie, barème renvoyé à l'ADR-0058, validé par le mainteneur)
- **Date** : 2026-12-01
- **Tickets** : #2530 (mode « zone » Entraînement et Club) ; complète [ADR-0031](0031-zones-de-touche-combats-club.md), soumise à [ADR-0011](0011-migrations-schema-3-0.md)

## Contexte

Le Mode Club et le serveur d'entraînement ne comptent que le score au touché. Le besoin : savoir,
pour chaque tireur et chaque période, combien de touches ont été portées au bras, à la jambe, à la
main, etc. Les zones sont des zones du corps humain ; leur barème de points est celui de
l'[ADR-0058](0058-bareme-zones-du-corps.md). _(Amendé le 2026-12-02 : remplace « Les zones sont
des zones du corps humain, indépendantes de tout barème de points. »)_

Faits dans le code :

- ADR-0031 enregistre sur `club_bouts` deux colonnes `zones_a` / `zones_b` (migration 51), avec
  l'alphabet A / B / C du Sabre Laser (zones de touche des lames, 1, 3 et 5 pts). Cet alphabet
  ne convient pas aux zones du corps : il ne peut pas être réutilisé.
- Les zones du Sabre Laser sont des zones de cible, pas des zones du corps. Elles restent telles
  quelles.
- La dernière migration est la 55 (ADR-0044) ; la prochaine est la 56.
- Le serveur d'entraînement n'a pas de dépôt en base (`src/database/repos` ne le contient pas) :
  ses combats ne sont écrits que par le Mode Club, une fois le combat clos (`onClubRemoteFinish`).
  Les statistiques d'entraînement sont donc à définir (voir Conséquences).

## Décision

- **Migration 56** : deux colonnes nullables sur `club_bouts`, `corps_a TEXT` et `corps_b TEXT`.
  Chacune contient les zones du corps des touches portées par le membre A (resp. B), dans l'ordre,
  une lettre par touche. `NULL` : zones inconnues (saisie manuelle, combat antérieur, mode
  sans zones).
- **Alphabet fermé**, neuf codes : `B` bras, `A` avant-bras, `M` main, `J` jambe, `C` cuisse,
  `P` pied, `T` tête, `R` tronc, `H` manche du sabre. Toute autre lettre est écartée. Au plus 200
  lettres par côté. `A`, `C` et `P` ne sont plus proposés à la saisie (ADR-0058) : ils restent
  lus pour les combats déjà enregistrés. _(Amendé le 2026-12-02 : remplace « Alphabet fermé, huit
  codes : `B` bras, `A` avant-bras, `M` main, `J` jambe, `C` cuisse, `P` pied, `T` tête, `R`
  tronc. Toute autre lettre est écartée. Au plus 200 lettres par côté. »)_
- Les zones du corps sont des compteurs. Aucun point n'est attaché à une zone dans cette ADR :
  le barème est celui de l'[ADR-0058](0058-bareme-zones-du-corps.md) (un clic sur une zone marque
  une touche A / B / C). Les compteurs eux-mêmes ne changent ni le score, ni le vainqueur, ni
  l'indice. _(Amendé le 2026-12-02 : remplace « Les zones du corps ne modifient ni le score, ni le
  vainqueur, ni l'indice : ce sont des compteurs. Aucun point n'est attaché à une zone dans cette
  ADR ; un barème optionnel viendra dans une ADR ultérieure. »)_
- Les zones de la tablette sont passées à `finishClubBout` / `onClubRemoteFinish` dans un champ
  optionnel `corpsA` / `corpsB`. Une saisie sans ce champ conserve les zones déjà enregistrées.
- Pas de nouvelle opération du contrat. `ClubBout` expose `corpsA` / `corpsB`, et
  `computeMemberStats` (fonction pure, `src/shared/domain/club`) calcule `corpsScored` et
  `corpsReceived` : un compte par code, pour la période choisie.
- **Entraînement** : les touches de chaque combat sont conservées dans le même format, en
  attendant un dépôt propre au serveur d'entraînement. Le choix du stockage (fichier de séance ou
  base) est à trancher à l'implémentation, avec une note de revue ; il ne change pas le format.
- Sauvegardes `.bpclub` et synchronisation : copie générique des colonnes, rien à changer.
  Purge RGPD : la ligne part avec le membre, comme aujourd'hui.

## Conséquences

- La fiche d'un membre affiche, par période, les touches portées et reçues par zone du corps,
  dès qu'une zone est connue.
- Les combats antérieurs restent sans zones : les compteurs ne sont pas rétro-remplis.
- Deux alphabets coexistent sur `club_bouts` (`zones_a` pour la cible du Sabre Laser, `corps_a`
  pour le corps humain). Le nom des colonnes doit rester explicite dans le code et la doc.
- Reste à faire (lot) : saisie sur la tablette arbitre (`src/remote/referee.html`), affichage
  dans le détail tireur, libellés traduits (`src/renderer/locales/*.json`, `src/remote/i18n/*.js`),
  et `docs/I18N.md` régénéré avec `npm run docs:i18n`.

## Alternatives écartées

- **Étendre l'alphabet de `zones_a`** (A/B/C plus les zones du corps) : mélange deux notions
  (cible de lame, zone du corps) dans une même colonne, et casse les statistiques Sabre Laser.
- **Table `club_bout_touches`** : plus lourde (purges, sauvegardes, synchro) pour un besoin de
  comptage. Même raison que dans ADR-0031.
- **Points par zone dès maintenant** : demande un barème à valider ; hors périmètre de cette ADR,
  traité par l'[ADR-0058](0058-bareme-zones-du-corps.md). _(Amendé le 2026-12-02 : remplace
  « Points par zone dès maintenant : demande un barème à valider ; hors périmètre de cette ADR. »)_
