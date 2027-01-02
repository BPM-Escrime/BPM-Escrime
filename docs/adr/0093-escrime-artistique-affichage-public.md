# ADR-0093 — Escrime artistique : affichage public (prestation en cours, suivante, résultats publiés)

- **Statut** : Acceptée (2026-12-17, validation déléguée par le mainteneur : « j'autorise la validation d'ADR », message du 2026-12-17 qui lance l'épique #2302 ; lot demandé par le mainteneur : « Fais tout ») ; amendée le 2027-01-01 (§ 1 : passage en cours et passage suivant d'un règlement à deux programmes, [ADR-0127](0127-conduite-epreuve-artistique.md) § 6, amendement B3, lot C10 ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-02 (§ 1 : dernière note, catégorie, note maximale ; § 5, § 6 et Limite : écran de projecteur ; [ADR-0128](0128-exports-ecran-public-artistique.md) § 9 à § 11, amendements D7 et D8, lot E3 ; validée par l'utilisateur : « Valide tout », ADR-0128, D0 à D9) ; amendée le 2027-01-02 (§ 2 : ordre de passage tant qu'un résultat publié est provisoire, lot E3 ; validée par l'utilisateur : « Valide ») ; amendée le 2027-01-02 (Conséquences : coût avec la page d'écran, ADR-0128 D7 ; validée par l'utilisateur : « Valide tout »)
- **Date** : 2026-12-17
- **Tickets** : EA-13 #2316 (troisième tranche : écran public) ; épique #2302 ; s'appuie sur [ADR-0087](0087-escrime-artistique-domaine-profils.md), [ADR-0088](0088-escrime-artistique-journal-contrat.md), [ADR-0091](0091-escrime-artistique-fichiers-resultats.md), [ADR-0092](0092-escrime-artistique-feuilles-pdf.md)

## Contexte

EA-13 demande un écran public : titre, club, participants, prestation en cours, prochaine prestation
et résultat publié, sans note confidentielle ni non validée. La publication d'une prestation est
l'état `published` (`changeArtisticPerformanceStatus`, après `validated`) : c'est l'action de
publication, distincte de la clôture interne (`validated`).

## Décision

1. **Vue pure** `publicViewOf(state)` (`src/shared/domain/artistic/publicView.ts`, ADR-0002) :
   `current` = première prestation, par ordre de passage, appelée, prête, en cours ou interrompue ;
   à deux programmes, celle dont un passage est appelé, en cours ou interrompu
   _(Amendé le 2027-01-01 : ajout ; [ADR-0127](0127-conduite-epreuve-artistique.md) § 6)_ ;
   `next` = première prestation prévue ; à deux programmes, premier passage non appelé
   _(Amendé le 2027-01-01 : ajout)_ ; `results` = rapport de portée `published` (ADR-0091 §2),
   reclassé entre prestations publiées ; `revealed` = dernière prestation publiée, jusqu'au
   prochain départ ; catégorie de chaque prestation ; note maximale du règlement. Aucune autre
   donnée n'en sort. _(Amendé le 2027-01-02 : remplace « reclassé entre prestations publiées.
   Aucune autre donnée n'en sort. » ; [ADR-0128](0128-exports-ecran-public-artistique.md) § 10, § 11)_
2. **Résultat provisoire** : une prestation publiée dont le résultat est provisoire (règle non
   confirmée, ADR-0087) figure dans la liste sans note, avec l'indicateur `provisional` que la
   page affiche à la place de la note ; le public ne voit jamais un résultat provisoire chiffré.
   Un rang définitif compterait aussi les prestations provisoires : tant qu'une prestation publiée
   est provisoire, aucune ligne ne porte de rang public. La liste suit alors l'ordre de
   passage : un tri par note cachée trahirait le rang _(Amendé le 2027-01-02 : ajout)_.
3. **Confidentialité** : la vue ne contient ni bulletin, ni identifiant ou nom de juge, ni signalement,
   ni carton non tranché, ni note d'une prestation non publiée, ni identifiant de profil ; la vue du domaine garde l'identifiant de prestation (clé de rang et d'ordre), que la route retire avant toute sortie. Les cartons ne sortent que dans la
   note finale (déjà déduite des décisions).
4. **Route** `GET /api/competitions/:competitionId/artistic-public` du serveur distant : lecture
   seule du journal (événements artistiques), identifiant au format strict, `artistic: false` pour
   une épreuve sans profil artistique, 404 si l'épreuve n'existe pas. Les participants sont des
   objets `{ lastName, firstName, club }` : le filtre de données publiques du serveur (naissance,
   licence retirées ; masquage des noms RGPD, #1882) s'applique comme sur les autres pages. Pas de
   canal `ipcMain` ni d'écriture.
5. **Page** : `results.html` (`/competition/:id/results`) affiche cette vue quand l'épreuve est
   artistique, rafraîchie par la même interrogation que les autres épreuves ; libellés
   `results.artistic_*` des dix langues, toute donnée dynamique est posée par `textContent` (jamais interprétée comme HTML), à défaut par `escHtml` ;
   et `/competition/:id/ecran`, page de projecteur _(Amendé le 2027-01-02 : ajout ;
   [ADR-0128](0128-exports-ecran-public-artistique.md) § 9)_.
6. **Hors lot** : kiosque, notification de passage, cas de référence EA-01. _(Amendé le 2027-01-02 :
   remplace « kiosque et projecteur dédiés, notification de passage, cas de référence EA-01. »)_

## Conséquences

- Aucune migration ; aucun événement nouveau ; aucune écriture.
- Coût : 2 modules purs, 2 routes, 1 page, 16 clés ×10 langues _(Amendé le 2027-01-02 : remplace « 1 module pur, 1 route, 8 clés ×10 langues »)_.
- Limite : la vue se rafraîchit par interrogation, 30 s sur `results.html`, 5 s sur l'écran ; jamais
  par diffusion. _(Amendé le 2027-01-02 : remplace « la vue se rafraîchit par interrogation (30 s),
  pas par diffusion. »)_

## Alternatives écartées

- Réutiliser `getArtisticState` : porte les bulletins et les juges.
- Publier le résultat provisoire avec un avertissement : le critère d'acceptation interdit tout résultat provisoire au public.
