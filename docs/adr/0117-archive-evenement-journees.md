# ADR-0117 : Archive `.bpm` d'un événement (journées choisies)

- **Statut** : Acceptée (2026-12-25, validée par le mainteneur avant le code ; précisée le même jour après contrôle — chorégraphies exclues, salle par défaut emportée, indisponibilités gardées — sous la délégation de décision du mainteneur) ; amendée le 2026-12-25 par l'[ADR-0119](0119-epreuve-sur-plusieurs-journees.md) (§2 : épreuve répartie sur des journées ; validé par le mainteneur le 2026-12-25 (« Valider et merger », PR #3018), à effet avec le lot qui la livre)
- **Ticket** : #2707
- **Complète** : [ADR-0021](0021-services-plateforme.md), [ADR-0022](0022-fonctions-du-poste-contrat.md), [ADR-0108](0108-archive-bpm-reglages-du-poste.md)

## Contexte

Un `.bpm` contient une épreuve, ou toute la base. Il manque l'événement : les journées choisies et
tout ce qui les fait tourner.

## Décision

1. **Format** : le même `.bpm`, plus une table `bpm_event_manifest` (version, journées) présente
   dans le seul fichier. Pas de migration ; une version antérieure l'ignore.
2. **Périmètre** : les journées choisies ; toutes leurs épreuves avec tireurs, poules, tableaux,
   scores, signatures et journal ; arbitres de ces journées, pointage, plan publié,
   indisponibilités, règles de pistes ; salles référencées et leurs appareils. Exclus :
   `app_settings` (comptes, mots de passe, jetons, historique des durées) et Mode Club (ADR-0108),
   chorégraphies comprises (ADR-0027). Une journée sans salle désignée emporte la salle par défaut,
   qu'elle désigne dans le fichier. _(Amendé le 2026-12-25, [ADR-0119](0119-epreuve-sur-plusieurs-journees.md) §8 : exporter une journée d'une épreuve répartie emporte toutes ses journées, la première comprise.)_
3. **Contrat** : `getEventFile { dayIds }` et `getEncryptedEventFile { dayIds, password }`, droit
   `station:admin`, contenu base64. L'ouverture reste `openCompetitionFile` (Fichier → Ouvrir
   compris), qui reconnaît le manifeste.
4. **Ouverture d'un fichier d'événement**, en une transaction :
   - épreuve ou journée de même identifiant : remplacée ;
   - épreuve du poste rattachée à une de ces journées et absente du fichier : gardée, rattachée ;
   - arbitre de journée du poste absent du fichier : gardé, sauf même licence qu'un arbitre du
     fichier (celui du fichier l'emporte, les liens des épreuves du poste sont reportés sur lui) ; les indisponibilités d'un arbitre
     gardé le sont aussi, les autres indisponibilités de la journée sont celles du fichier ;
   - salle déjà présente (même identifiant) : celle du poste est gardée, pistes et appareils
     compris ; salle absente : ajoutée, sans devenir salle par défaut s'il en existe une.
5. **Hors de ce lot** : modèle de week-end, choix des photos (elles suivent les tireurs, comme
   aujourd'hui), durées de match du poste, marquage « à confirmer » des adresses d'appareils.

## Conséquences

- L'ouverture d'un `.bpm` d'une épreuve ou de la base entière ne change pas.
- Le fichier contient des données personnelles : chiffrement proposé à l'export.
