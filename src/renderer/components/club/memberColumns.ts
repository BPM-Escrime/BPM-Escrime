/**
 * BPM - Escrime - Mode Club (membres) : colonnes affichables du tableau (#2918).
 * Nom, prénom et actions toujours affichés ; choix mémorisé sur le poste.
 * Licensed under GPL-3.0
 */

export const MEMBER_COLUMNS = [
  'photo',
  'nickname',
  'birth',
  'category',
  'handedness',
  'license',
  'cardCode',
] as const;

export type MemberColumn = (typeof MEMBER_COLUMNS)[number];

export const MEMBER_COLUMN_LABEL: Record<MemberColumn, string> = {
  photo: 'club.photo',
  nickname: 'club.nickname',
  birth: 'fencerList.col_birth',
  category: 'clubAge.category',
  handedness: 'fencerList.col_handedness',
  license: 'fencer.license',
  cardCode: 'club.card_code',
};

export const MEMBER_COLUMNS_KEY = 'bp_club_member_columns';

export function loadMemberColumns(): Set<MemberColumn> {
  try {
    const raw = localStorage.getItem(MEMBER_COLUMNS_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed))
        return new Set(MEMBER_COLUMNS.filter(c => (parsed as unknown[]).includes(c)));
    }
  } catch {
    /* stockage indisponible */
  }
  return new Set(MEMBER_COLUMNS);
}

export function saveMemberColumns(cols: ReadonlySet<MemberColumn>): void {
  try {
    localStorage.setItem(
      MEMBER_COLUMNS_KEY,
      JSON.stringify(MEMBER_COLUMNS.filter(c => cols.has(c)))
    );
  } catch {
    /* stockage indisponible */
  }
}
