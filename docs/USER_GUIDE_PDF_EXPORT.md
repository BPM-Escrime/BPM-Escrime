# Guide d'Export PDF - BPM - Escrime

> Une fois la compétition terminée, voir aussi [Après la compétition : résultats, publication, archivage](APRES_LA_COMPETITION.md).

## Vue d'ensemble

BPM - Escrime génère des documents PDF pour les compétitions d'escrime : feuilles de poule, tableau, classement, résultats, liste d'appel. Ils sont conçus pour l'impression et le partage.

## Documents disponibles

### Feuilles de poule
- Format paysage A4, une poule par page.
- Le numéro de piste est affiché dans l'en-tête de la feuille dès qu'il est connu. Quand la saisie distante est active, un QR code mène à la page de l'arbitre de la piste.
- Une poule : dans la vue de la poule, icône d'impression (**Imprimer la feuille de poule**, **Ctrl+P**).
- Toutes les poules : **Imprimer toutes les feuilles de poules**, ou **Exporter toutes les poules en PDF** pour un seul PDF (bouton affiché quand l'épreuve compte plus d'une poule).

### Tableau
- Dans l'onglet **Tableau** : **Imprimer**, **Export PDF** et **Arbre PDF**.

### Résultats
- Dans l'onglet **Résultats** : **PDF classement**, **PDF complet sans signature** et **PDF complet avec signatures** (poules et tableaux d'élimination directe, avec ou sans les signatures des combattants).
- Le **Centre d'export** propose aussi **Export PDF** et **Imprimer** pour les poules.

### Liste d'appel
- Dans l'onglet **Appel**, menu **Exporter ▾**, puis **Exporter PDF (appel)**.

## Fenêtre d'impression

**Imprimer** ouvre un aperçu avec les réglages **Imprimante**, **Copies**, **Pages** (toutes, ou par exemple 1-3, 5), **Orientation** (**Selon le document**, **Portrait**, **Paysage**), **Papier**, **Couleur** ou **Noir et blanc**, **Recto-verso**, **Marges** et **Échelle (%)**. Les boutons sont **Imprimer**, **Enregistrer en PDF** et **Boîte de dialogue système…**. Le recto-verso et certains formats dépendent du pilote de l'imprimante.

## Personnaliser l'apparence

**Paramètres**, section **Documents & PDF**, **Exports PDF**, bouton **Personnaliser les PDF** : la fenêtre **Personnaliser les exports PDF** règle séparément les documents **Poules**, **Tableau** et **Classement**.

- **Titre personnalisé** : laissez vide pour le titre automatique.
- **Logo** : importez ou supprimez le logo du document.
- **Couleurs** : **Couleur principale**, **Couleur accent**, **Couleur victoire**.
- **Sections** : activez ou masquez les éléments du document (en-tête, nom de la compétition, grille des scores, matchs à jouer, résultats, cartons, pied de page…).
- **Colonnes** (Poules et Tableau) : cochez les colonnes à imprimer et rangez-les par glisser-déposer ou avec les flèches. La colonne **Touches** imprime 1 … score maximum en face de chaque tireur, à cocher pendant le match (individuel seulement, absente si le score maximum est illimité). Sans choix, les feuilles gardent leurs colonnes habituelles ; au tableau, le club passe sous le nom s'il n'est pas choisi en colonne.
- **Réinitialiser** revient aux réglages d'origine ; **Exporter JSON** et **Importer JSON** copient un modèle d'un poste à l'autre.

Pour économiser l'encre, activez **Économie d'encre** dans **Paramètres**, section **Documents & PDF** : les fonds colorés disparaissent des impressions et des PDF.

## Dépannage

Aperçu impossible, imprimante absente, poule qui déborde de la page, fichier PDF qui ne s'enregistre pas : voir [L'impression ou le PDF ne fonctionne pas](../TROUBLESHOOTING.md#limpression-ou-le-pdf-ne-fonctionne-pas).

Un PDF vide ou incomplet vient le plus souvent d'une section désactivée dans **Personnaliser les PDF**, ou d'une poule ou d'un tableau sans match saisi.

## Aide

Le menu **Aide** contient **Documentation** et **Signaler un bug / Suggestion** (**Ctrl+Maj+I**).
