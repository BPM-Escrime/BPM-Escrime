# ADR-0091 — Escrime artistique : fichiers de résultats (CSV, JSON), portée validée ou publiée

- **Statut** : Acceptée (2026-12-17, validation déléguée par le mainteneur : « j'autorise la validation d'ADR », message du 2026-12-17 qui lance l'épique #2302 ; lot demandé par le mainteneur : « Continue ») ; amendée le 2026-12-17 par l'[ADR-0097](0097-escrime-artistique-comptes-juges.md) (§ 5 : un compte du réseau n'obtient pas de fichier hors portée `published` ; validée par le mainteneur : « ADR autorisé ») ; amendée le 2026-12-17 (§8 : feuilles PDF livrées par [ADR-0092](0092-escrime-artistique-feuilles-pdf.md), sous la même validation d'ADR déléguée) ; amendée une seconde fois le 2026-12-17 (§8 : écran public livré par [ADR-0093](0093-escrime-artistique-affichage-public.md), sous la même validation d'ADR déléguée) ; amendée le 2027-01-01 (§ 5 et § 8 : bulletins dans le rapport et en PDF, [ADR-0127](0127-conduite-epreuve-artistique.md) § 14, amendement B11, lot C11 ; validée par l'utilisateur : « Valide tout ») ; confirmée le 2027-01-02 (§ 5 : ajouts de la feuille `ballot`, lot C11 ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-02 (§ 5, § 7 et Conséquences : classeur, liste des tireurs et `.bpm`, [ADR-0128](0128-exports-ecran-public-artistique.md) § 3 et § 4, amendements D1 et D2, lot E4 ; validée par l'utilisateur : « Valide tout », ADR-0128, D0 à D9) ; amendée le 2027-01-02 (§ 8 : la fiche de prestation n'est plus hors lot, ADR-0128 § 7, lot E5 ; validée par l'utilisateur : « Amender »)
- **Date** : 2026-12-17
- **Tickets** : EA-13 #2316 (classements, exports, affichage public : première tranche, fichiers CSV et JSON) ; épique #2302 ; s'appuie sur [ADR-0087](0087-escrime-artistique-domaine-profils.md), [ADR-0088](0088-escrime-artistique-journal-contrat.md), [ADR-0090](0090-escrime-artistique-deliberation-cartons.md), [ADR-0021](0021-services-plateforme.md), [ADR-0022](0022-fonctions-du-poste-contrat.md)

## Contexte

Le classement artistique n'existait qu'à l'écran. EA-13 demande des exports qui permettent de
reconstruire chaque note finale, un classement qui ne mélange pas des épreuves différentes, et un
public qui ne voit jamais une note non publiée. Le XML sportif de la FIE ne sait pas représenter ce
format : il n'est pas utilisé.

## Décision

1. **Rapport pur** `src/shared/domain/artistic/resultsReport.ts` (ADR-0002, ADR-0087) : un état rejoué
   du journal et une portée donnent des lignes déjà classées (rang, N1 et N2 moyens, pénalités,
   note finale, départage, notes de chaque juge par programme). Aucun calcul dans l'écran ni dans
   l'export : le rapport appelle `standingsOf`.
2. **Portée** : `validated` (défaut) = prestations validées et publiées ; `published` = prestations
   publiées seulement. La portée filtre les prestations **avant** le classement : les rangs sont
   ceux des prestations de la portée, reclassées entre elles ; aucune note ni aucun rang d'une
   prestation hors portée ne figure dans le fichier. Une prestation en cours, retirée, exclue ou
   annulée n'est jamais dans un fichier.
3. **Pénalités** : les lignes portent les décisions effectivement appliquées (ADR-0087 : décisions
   validées), jamais des propositions ni des signalements (ADR-0090).
4. **Une épreuve, un classement** : le rapport est celui d'une épreuve (son profil, donc sa
   discipline et son arme) ; deux épreuves ne fusionnent jamais leur classement.
5. **Requête** `getArtisticResultsFile` (ADR-0008, ADR-0022 ; `competition:read`) : `competitionId`,
   `format` (`csv` : une ligne par prestation ; `csv_detail` : une ligne par juge et programme ;
   `xlsx` et `xlsx_detail` : mêmes lignes, en classeur _(Amendé le 2027-01-02 : ajout,
   [ADR-0128](0128-exports-ecran-public-artistique.md) § 4)_ ;
   `json` : rapport complet, bulletins compris _(Amendé le 2027-01-01 : remplace « rapport complet »)_ ; _amendé le 2026-12-17, ADR-0097 : complet pour le poste local et la Direction technique, notes par juge limitées au juge lié pour un compte du réseau_) et `scope` optionnelle. Elle rend un fichier `{ fileName, content }` en
   base64, enregistré côté écran par `usePlatform()` (ADR-0021) ; jamais un chemin. Format inconnu :
   `invalid_input` (catalogue existant).
   _(Amendé le 2026-12-17, ADR-0097)_ Un compte du réseau (acteur `station`) hors Direction technique
   n'obtient le fichier que pour la portée `published` ; sinon `permission_denied`. Poste local et
   Direction : inchangé.
6. **CSV** : séparateur `;`, UTF-8 avec BOM, fin de ligne CRLF ; une cellule texte commençant par `=`,
   `+`, `-`, `@` ou une tabulation est précédée d'une apostrophe (injection de formule). Les
   valeurs sont celles du calcul, sans arrondi ni zéro de remplacement : une note absente est une
   cellule vide (ADR-0087). Les
   participants sont nommés par le moteur à partir de l'épreuve ; le domaine ne reçoit que des
   identifiants.
7. **Interface** : choix de la portée, fichiers de résultats, liste des tireurs (`.txt`, `.fff`) et `.bpm`,
   près du classement. _(Amendé le 2027-01-02 : remplace « choix de la portée et trois boutons d'export
   près du classement. », [ADR-0128](0128-exports-ecran-public-artistique.md) § 3)_ Aucune règle dans
   l'écran.
8. **Hors lot** : PDF du rapport d'assesseurs _(Amendé le 2027-01-02 : remplace « PDF de la fiche de prestation et du rapport d'assesseurs » ; la fiche est livrée, ADR-0128 § 7)_ _(Amendé le 2027-01-01 : remplace « PDF de la fiche de prestation, des bulletins et du rapport d'assesseurs » : les bulletins sont livrés, ADR-0092 § 3)_ _(Amendé le 2026-12-17 : remplace « PDF (fiche de prestation, bulletins, rapport d'assesseurs, procès-verbal de délibération, classement final) » : le procès-verbal de délibération et le classement final sont livrés par ADR-0092)_, reconstruction automatique d'un fichier à partir d'un autre,
   cas de référence EA-01 en test d'acceptation _(Amendé le 2026-12-17 : remplace « écran public et action de publication (aujourd'hui `published` est un état de la prestation) » : l'écran public est livré par ADR-0093, la publication reste l'état `published`)_.

## Conséquences

- Aucune migration ; aucun événement nouveau ; journaux existants inchangés.
- Coût : 1 requête, 1 module pur, 5 formats _(Amendé le 2027-01-02 : remplace « 3 formats »)_.
- Limite : le JSON d'un export du poste contient les noms des participants ; il est destiné au DT, pas
  à la publication (la portée « publiée » ne change que les prestations, pas les noms).

## Alternatives écartées

- XML FIE sportif : ne représente pas ce format.
- Classement global filtré après coup : un rang laisserait deviner une prestation non publiée.
