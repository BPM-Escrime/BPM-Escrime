/**
 * BPM - Escrime - Mode Club (docs/adr/0100) : rapprochement des tireurs d'un `.bpm` de compétition
 * avec les membres du club. Règle pure (docs/adr/0002) : aucune base, aucun fichier.
 * Licence d'abord, sinon nom et prénom normalisés (casse, accents, ordre), l'année de naissance
 * départage. Un cas ambigu n'est jamais résolu seul ; un inconnu reste hors club.
 * Licensed under GPL-3.0
 */

/** Tireur d'une épreuve du `.bpm` */
export interface ImportFencer {
  id: string;
  firstName: string;
  lastName: string;
  license?: string;
  /** Année de naissance, si connue */
  birthYear?: number;
  club?: string;
}

/** Membre du club candidat au rapprochement */
export interface ImportMember {
  id: string;
  firstName: string;
  lastName: string;
  license?: string;
  birthYear?: number;
}

export type FencerMatchStatus = 'matched' | 'ambiguous' | 'unknown';

export interface FencerMatch {
  fencerId: string;
  /** Clé stable du tireur d'un fichier à l'autre (`fencerKey`) */
  key: string;
  status: FencerMatchStatus;
  /** Membre retenu (status « matched ») */
  memberId?: string;
  /** Rapprochement trouvé par la licence ou par le nom */
  by?: 'license' | 'name' | 'saved';
  /** Membres possibles (status « ambiguous ») */
  candidateIds?: string[];
  /** Choix de l'utilisateur retenu pour ce tireur : ignoré (aucun membre) */
  ignored?: boolean;
}

/** Choix gardés d'un import à l'autre : clé du tireur → membre (null : tireur ignoré) */
export type SavedMappings = Readonly<Record<string, string | null>>;

/** Casse, accents, ponctuation et espaces écartés ; « Jean-Luc  Éric » → « jean luc eric » */
export function normalizeName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Licence sans espace ni ponctuation, en majuscules ; undefined si vide */
export function normalizeLicense(s: string | undefined): string | undefined {
  const v = (s ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return v || undefined;
}

/** Mots du nom complet, triés : l'ordre nom / prénom ne compte pas */
function nameTokens(firstName: string, lastName: string): string {
  return normalizeName(`${firstName} ${lastName}`).split(' ').filter(Boolean).sort().join(' ');
}

/** Clé stable d'un tireur d'un fichier à l'autre : licence, sinon nom normalisé et année */
export function fencerKey(
  f: Pick<ImportFencer, 'firstName' | 'lastName' | 'license' | 'birthYear'>
): string {
  const lic = normalizeLicense(f.license);
  if (lic) return `lic:${lic}`;
  return `name:${nameTokens(f.firstName, f.lastName)}:${f.birthYear ?? ''}`;
}

/** Rapproche un tireur des membres : licence, puis nom, l'année de naissance départage */
export function matchFencer(
  fencer: ImportFencer,
  members: readonly ImportMember[],
  saved: SavedMappings = {}
): FencerMatch {
  const key = fencerKey(fencer);
  // Choix déjà fait par l'utilisateur : repris tel quel s'il vise un membre qui existe encore
  if (Object.prototype.hasOwnProperty.call(saved, key)) {
    const memberId = saved[key];
    if (memberId === null) return { fencerId: fencer.id, key, status: 'unknown', ignored: true };
    if (members.some(m => m.id === memberId)) {
      return { fencerId: fencer.id, key, status: 'matched', memberId, by: 'saved' };
    }
  }
  const lic = normalizeLicense(fencer.license);
  if (lic) {
    const byLicense = members.filter(m => normalizeLicense(m.license) === lic);
    if (byLicense.length === 1) {
      return {
        fencerId: fencer.id,
        key,
        status: 'matched',
        memberId: byLicense[0].id,
        by: 'license',
      };
    }
    if (byLicense.length > 1) {
      return {
        fencerId: fencer.id,
        key,
        status: 'ambiguous',
        candidateIds: byLicense.map(m => m.id),
      };
    }
  }
  const tokens = nameTokens(fencer.firstName, fencer.lastName);
  if (!tokens) return { fencerId: fencer.id, key, status: 'unknown' };
  let byName = members.filter(m => nameTokens(m.firstName, m.lastName) === tokens);
  // Année de naissance : écarte les membres d'une autre année quand les deux sont connues
  if (fencer.birthYear !== undefined) {
    const year = fencer.birthYear;
    byName = byName.filter(m => m.birthYear === undefined || m.birthYear === year);
  }
  // Licence connue des deux côtés et différente : ce n'est pas la même personne
  if (lic) {
    byName = byName.filter(m => {
      const ml = normalizeLicense(m.license);
      return ml === undefined || ml === lic;
    });
  }
  if (byName.length === 1) {
    return { fencerId: fencer.id, key, status: 'matched', memberId: byName[0].id, by: 'name' };
  }
  if (byName.length > 1) {
    return { fencerId: fencer.id, key, status: 'ambiguous', candidateIds: byName.map(m => m.id) };
  }
  return { fencerId: fencer.id, key, status: 'unknown' };
}

/** Rapproche tous les tireurs ; un membre n'est rapproché qu'à un seul tireur du fichier */
export function matchFencers(
  fencers: readonly ImportFencer[],
  members: readonly ImportMember[],
  saved: SavedMappings = {}
): FencerMatch[] {
  const out = fencers.map(f => matchFencer(f, members, saved));
  // Deux tireurs du fichier sur le même membre : les deux deviennent ambigus
  const byMember = new Map<string, number[]>();
  out.forEach((m, i) => {
    if (m.status === 'matched' && m.memberId && m.by !== 'saved') {
      byMember.set(m.memberId, [...(byMember.get(m.memberId) ?? []), i]);
    }
  });
  for (const [memberId, idx] of byMember) {
    if (idx.length < 2) continue;
    for (const i of idx) {
      out[i] = {
        fencerId: out[i].fencerId,
        key: out[i].key,
        status: 'ambiguous',
        candidateIds: [memberId],
      };
    }
  }
  return out;
}
