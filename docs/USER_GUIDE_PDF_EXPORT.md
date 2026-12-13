# Guide d'Export PDF - BPM - Escrime

> Une fois la compétition terminée, voir aussi [Après la compétition : résultats, publication, archivage](APRES_LA_COMPETITION.md).

## Vue d'ensemble

BPM - Escrime génère des documents PDF pour les compétitions d'escrime : feuilles de poule, tableau, classement, résultats, liste d'appel. Ils sont conçus pour l'impression et le partage.

## Documents disponibles

### Feuilles de poule
- Format paysage A4, une poule par page.
- Le numéro de piste est affiché dans l'en-tête de la feuille dès qu'il est connu. Quand la saisie distante est active, un QR code mène à la page de l'arbitre de la piste.
- Une poule : dans la vue de la poule, icône d'impression (**Imprimer la feuille de poule**).
- Les poules du tour : bouton **Imprimer** de la barre des poules, ou **Ctrl+P** sur l'écran des poules. La fenêtre d'impression montre l'aperçu et le champ **Poules** :
  - vide (**Toutes les poules**) : toutes les feuilles ;
  - `1-2;4-5` : les poules 1, 2, 4 et 5 ;
  - **Nouvelles ou modifiées** : celles qui n'ont pas encore été imprimées, ou qui ont changé depuis.
- Le champ est prérempli selon l'avancement : poules encore à tirer, et seulement les nouvelles ou modifiées si une partie est déjà imprimée.
- **Imprimer** envoie à l'imprimante ; **Enregistrer en PDF** produit un seul PDF des poules choisies.

### Tableau
- Dans l'onglet **Tableau**, deux boutons ; chacun ouvre la fenêtre d'impression, avec aperçu, **Imprimer** et **Enregistrer en PDF** :
  - **Imprimer les feuilles de match** (ou **Ctrl+P** sur l'écran du tableau) : choix des tours, tableaux de classement compris. Les tours cochés suivent l'avancement : tours dont un match reste à tirer, nouveaux ou modifiés depuis l'impression. L'option **Seulement les feuilles nouvelles ou modifiées depuis l'impression** est cochée quand une partie est déjà imprimée ;
  - **Imprimer l'arbre entier** : tableau principal, match pour la 3ᵉ place et tableaux de classement, au format **A4** ou **A3** (paysage). En A4, un tableau de 32 et plus est découpé en plusieurs pages ; en A3, à partir de 64.

### Nom des fichiers PDF
Le nom proposé dit ce que contient le fichier : `Poules_Tour-1_<épreuve>.pdf` (`Poules-1-2-4_Tour-1_<épreuve>.pdf` pour une partie des poules), `Feuilles_Tableau-de-32_T32-T8_<épreuve>.pdf`, `Arbre_Tableau-de-32_<épreuve>.pdf`. Un tableau séparé (par exemple par sexe) ajoute son groupe.

## Suivi des impressions

En mode « déconnecté » (sans tablettes ni appareils de piste), les feuilles partent sur papier. Une pastille en haut à droite des boutons d'impression indique ce qui a déjà été imprimé (ou exporté en PDF) :

- point bleu **Nouveau** : rien n'est imprimé, ou il y a de nouvelles feuilles (par exemple un tour du tableau dont les tireurs viennent d'être connus) ;
- **✓ Imprimé** (vert) : toutes les feuilles sont imprimées et à jour ;
- **⚠ Modifié** (orange) : une feuille a été imprimée, puis modifiée (tireur déplacé, arbitre ou piste changés).

Chaque poule porte la même pastille sur son icône d'impression ; chaque poule et chaque tour du tableau, dans la fenêtre d'impression. Seul ce qui sort (impression ou PDF) est marqué : fermer la fenêtre ou l'aperçu ne marque rien. Au survol, l'infobulle donne l'heure, papier ou PDF, et le poste. Rejouer les poules ou le tableau efface les marques : les nouvelles feuilles sont « Nouveau ». Les impressions sont visibles depuis tous les postes de l'épreuve. Le PV de tirage n'est pas suivi.

### Résultats
- Dans l'onglet **Résultats** : **PDF classement**, **PDF complet sans signature** et **PDF complet avec signatures** (poules et tableaux d'élimination directe, avec ou sans les signatures des combattants).
- Le **Centre d'export** propose aussi **Imprimer** pour les poules : même fenêtre d'impression, avec **Enregistrer en PDF**.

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
- **Origine du classement** (Classement) : texte tiré de la formule, imprimé sous le classement final et sous le classement général des poules. Il dit comment les places sont calculées : tableau, puis éliminés en poules sur le tour seul ou sur le cumul des tours ; pour le classement général, la clôture du dernier tour joué, puis les éliminés des tours d'avant. Masquez-le ou déplacez-le comme les autres éléments.
- **Colonnes** (Poules et Tableau) : cochez les colonnes à imprimer et rangez-les par glisser-déposer ou avec les flèches. La colonne **Touches** imprime 1 … score maximum en face de chaque tireur, à cocher pendant le match (individuel seulement, absente si le score maximum est illimité). Sans choix, les feuilles gardent leurs colonnes habituelles ; au tableau, le club passe sous le nom s'il n'est pas choisi en colonne.
- **Réinitialiser** revient aux réglages d'origine ; **Exporter JSON** et **Importer JSON** copient un modèle d'un poste à l'autre.

Pour économiser l'encre, activez **Économie d'encre** dans **Paramètres**, section **Documents & PDF** : les fonds colorés disparaissent des impressions et des PDF.

## Dépannage

Aperçu impossible, imprimante absente, poule qui déborde de la page, fichier PDF qui ne s'enregistre pas : voir [L'impression ou le PDF ne fonctionne pas](../TROUBLESHOOTING.md#limpression-ou-le-pdf-ne-fonctionne-pas).

Un PDF vide ou incomplet vient le plus souvent d'une section désactivée dans **Personnaliser les PDF**, ou d'une poule ou d'un tableau sans match saisi.

## Aide

Le menu **Aide** contient **Documentation** et **Signaler un bug / Suggestion** (**Ctrl+Maj+I**).
