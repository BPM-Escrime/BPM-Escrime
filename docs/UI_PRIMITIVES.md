# Primitives d'interface (renderer)

Référence des composants communs de `src/renderer/components/common/`. Issue de suivi : [BPM-Escrime/BPM-Escrime#1529](https://github.com/BPM-Escrime/BPM-Escrime/issues/1529).

## Button

Fichier : `common/Button.tsx` · styles : `styles/design.css` (variantes, tailles) et `styles/buttons.css` (icône seule, chargement).

| Prop | Valeurs | Rôle |
|---|---|---|
| `variant` | `primary` (défaut `secondary`), `secondary`, `danger`, `success`, `warning`, `ghost` | Intention de l'action |
| `size` | `sm`, `md`, `lg` | Taille (sans prop : taille par défaut) |
| `icon` | nœud React | Icône placée avant le libellé |
| `loading` | booléen | Action en cours : bouton désactivé, `aria-busy`, spinner. Le libellé reste affiché |
| `disabledReason` | texte traduit, ou `false` | Bouton inactif qui dit pourquoi (#2638) : voir ci-dessous |

Icône seule : sans enfants, le bouton prend la classe `btn-icon-only` et **doit** recevoir un `aria-label` (vérifié par le type).

Le type `button` est implicite (pas de soumission de formulaire par accident).

```tsx
<Button variant="primary" loading={saving}>Enregistrer</Button>
<Button variant="ghost" icon={<X size={16} />} aria-label={t('actions.close')} />
```

### Bouton désactivé : dire pourquoi

Un bouton inactif parce qu'une condition manque reçoit `disabledReason` (texte traduit, groupe `disabledReason.*` des locales), pas `disabled` :

```tsx
<Button disabledReason={pools.length === 0 && t('disabledReason.no_pool')} onClick={launch}>
  Lancer les poules
</Button>
```

- le bouton porte `aria-disabled` et reste dans la tabulation (l'attribut `disabled` l'en sortirait) ;
- la raison est sa description (`aria-describedby`, lue par un lecteur d'écran) et s'affiche en infobulle au survol comme au focus ;
- le clic est absorbé, envoi de formulaire compris ; l'aspect est celui de `:disabled` (classe `is-reason-disabled`).

`disabled` seul reste réservé à l'action en cours (`loading`, `busy`). Hors `.btn` : `ReasonButton` (`common/ReasonButton.tsx`, un `<button>` nu) et `TipButton` (`Tooltip.tsx`, bouton à icône) acceptent la même prop ; l'aspect inactif se déclare sur `.is-reason-disabled` à côté de la règle `:disabled` de la classe.

Contrôle : l'audit `e2e/electron/a11y.spec.ts` compte, écran par écran, les boutons désactivés sans raison lisible (règle `bpm-disabled-reason` de `e2e/a11y-baseline.json`, en cliquet).

## Garde-fou

`npm run check:quality` compte les `className` JSX qui écrivent la classe `btn` à la main (compteur `rawBtn`). La référence ne peut que baisser : migrer un bouton vers `<Button>` fait diminuer le compteur, le réintroduire le fait échouer.

Pour lister les occurrences restantes :

```bash
node scripts/check-quality-ratchet.js --list rawBtn
```

## Points de rupture et matrices (#1541)

Points de rupture communs : 1024, 1280, 1440, 1920 px (fenêtre minimale 1024). Les règles à 768 / 700 / 480 px ne servent qu'aux tablettes et restent sous la fenêtre minimale.
Matrices et tableaux larges : conteneur `.table-scroll` (tables) ou `.pool-matrix-scroll` (matrice de poule) : défilement contrôlé, en-têtes et première colonne collants.
