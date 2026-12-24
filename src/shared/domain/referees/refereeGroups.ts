/**
 * BPM - Escrime - Résolution commune (docs/adr/0114) : faute d'arbitres, chacun enchaîne les
 * poules d'une seule épreuve. Choisit l'épreuve de chaque arbitre pour pourvoir le plus de
 * créneaux (séparation et évaluation, bornée). Règle pure, indépendante de l'ordre des entrées.
 * Licensed under GPL-3.0
 */

export interface CoverSlot {
  id: string;
  group: string;
}

/** Nœuds explorés au plus : au-delà, le meilleur partage trouvé est gardé */
const MAX_NODES = 50_000;

export function shareReferees(
  slots: readonly CoverSlot[],
  refereeIds: readonly string[],
  compatible: (refereeId: string, slotId: string) => boolean
): Map<string, string> {
  const refs = refereeIds
    .map(id => {
      const byGroup = new Map<string, string[]>();
      for (const s of slots)
        if (compatible(id, s.id)) byGroup.set(s.group, [...(byGroup.get(s.group) ?? []), s.id]);
      return { id, byGroup: [...byGroup].sort(([a], [b]) => a.localeCompare(b)) };
    })
    .filter(r => r.byGroup.length > 0)
    // Les moins polyvalents d'abord
    .sort((a, b) => a.byGroup.length - b.byGroup.length || a.id.localeCompare(b.id));

  const covered = new Map<string, number>();
  const chosen: Array<[string, string]> = [];
  let best = new Map<string, string>();
  let bestCount = -1;
  let nodes = 0;

  const visit = (i: number) => {
    if (bestCount === slots.length || ++nodes > MAX_NODES) return;
    const reachable = new Set(covered.keys());
    for (const r of refs.slice(i))
      for (const [, ids] of r.byGroup) for (const id of ids) reachable.add(id);
    if (reachable.size <= bestCount) return;
    if (i === refs.length) {
      bestCount = covered.size;
      best = new Map(chosen);
      return;
    }
    const gain = (ids: string[]) => ids.filter(id => !covered.has(id)).length;
    const options = [...refs[i].byGroup].sort((a, b) => gain(b[1]) - gain(a[1]));
    for (const [group, ids] of options) {
      // Sans apport : l'arbitre reste libre de son épreuve
      const useful = gain(ids) > 0;
      if (useful) chosen.push([refs[i].id, group]);
      for (const id of ids) covered.set(id, (covered.get(id) ?? 0) + 1);
      visit(i + 1);
      for (const id of ids) {
        const n = covered.get(id)! - 1;
        if (n) covered.set(id, n);
        else covered.delete(id);
      }
      if (useful) chosen.pop();
      if (!useful) break;
    }
  };
  visit(0);
  return best;
}
