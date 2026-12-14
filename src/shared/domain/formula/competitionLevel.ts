/**
 * BPM - Escrime - Niveau de l'épreuve (docs/adr/0047, amendée le 2026-12-11, #2677)
 * Ensemble des domaines possibles de l'épreuve (I, N, R, L, C), d'après le premier indice connu :
 * `Domaine` de l'en-tête, sinon `Niveau` (code GREG, `federal.level`), sinon le titre. Un indice
 * qui ne dit rien (`X`, titre sans motif) n'est pas connu : on passe au suivant. Domaine pur.
 * Licensed under GPL-3.0
 */

import type { FederalCompetitionInfo } from '../../types';

/** Domaine d'une épreuve : international, national, régional, ligue, entre clubs */
export type CompetitionDomain = 'I' | 'N' | 'R' | 'L' | 'C';

const DOMAINS: readonly CompetitionDomain[] = ['I', 'N', 'R', 'L', 'C'];

/** Code GREG de l'attribut `Niveau` → domaines ; `X` (« Autre ») ne dit rien */
const GREG_DOMAINS: Record<string, readonly CompetitionDomain[]> = {
  IE: ['I'],
  A: ['I'],
  F: ['N'],
  CN: ['N'],
  Z: ['R'],
  L: ['L'],
};

/**
 * Motifs du titre, par groupe, dans l'ordre de priorité : le premier groupe trouvé l'emporte.
 * Mots entiers, sans casse ni accents ; « (e) » se lit comme un mot à part.
 */
const TITLE_GROUPS: readonly { domains: readonly CompetitionDomain[]; re: RegExp }[] = [
  {
    domains: ['I'],
    re: / (internationale?|coupe du monde|championnats? du monde|championnats? d europe) /,
  },
  { domains: ['N'], re: / (nationale?|circuit national|championnats? de france) / },
  {
    domains: ['R', 'L', 'C'],
    re: / (regionale?|departementale?|interdepartementale?|ligue|cid|er\d+) /,
  },
];

const fold = (s: string) =>
  ` ${s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;

/** Domaines lus dans un titre ; undefined : aucun motif */
export function levelFromTitle(title: string | undefined): CompetitionDomain[] | undefined {
  if (!title?.trim()) return undefined;
  const text = fold(title);
  const group = TITLE_GROUPS.find(g => g.re.test(text));
  return group ? [...group.domains] : undefined;
}

/**
 * Niveau de l'épreuve : ensemble des domaines possibles, d'après le premier indice connu
 * (`Domaine`, puis `Niveau`, puis titre : `title`, puis `TitreLong`) ; undefined : niveau inconnu
 */
export function competitionLevel(
  federal: FederalCompetitionInfo | null | undefined,
  title?: string
): CompetitionDomain[] | undefined {
  const domain = federal?.domain?.trim().toUpperCase() as CompetitionDomain | undefined;
  if (domain && DOMAINS.includes(domain)) return [domain];
  const greg = GREG_DOMAINS[federal?.level?.trim().toUpperCase() ?? ''];
  if (greg) return [...greg];
  return levelFromTitle(title) ?? levelFromTitle(federal?.title);
}
