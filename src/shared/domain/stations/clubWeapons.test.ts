import { describe, expect, it } from 'vitest';
import { clubWeaponRefusal, filterClubData, CLUB_WEAPON_IDS } from './clubWeapons';
import {
  canAssign,
  effectiveAccountV2,
  visibleClubWeapons,
  visibleCompetitions,
  type StationAccountV2,
} from './accountsV2';
import { acceptsScope, PERMISSIONS, scopeCovers, type PermissionId } from './permissions';
import { ScopeSchema } from '../../api/contractStationAccounts';

const account = (over: Partial<StationAccountV2>): StationAccountV2 => ({
  id: 'a1',
  role: 'clubManager',
  roleIds: ['clubManager'],
  competitionIds: [],
  ...over,
});
const E = new Set(['E']);

describe('portée « weapon » (ADR-0054 § 3)', () => {
  it('seules club:read et club:write l’acceptent', () => {
    for (const p of Object.keys(PERMISSIONS) as PermissionId[]) {
      expect(acceptsScope(p, 'weapon')).toBe(p === 'club:read' || p === 'club:write');
    }
  });
  it('la portée station couvre toute arme', () => {
    expect(scopeCovers({ type: 'station' }, { competitionId: 'c', weaponCode: 'E' })).toBe(true);
    expect(scopeCovers({ type: 'weapon', id: 'E' }, { competitionId: 'c', weaponCode: 'E' })).toBe(
      true
    );
    expect(scopeCovers({ type: 'weapon', id: 'E' }, { competitionId: 'c', weaponCode: 'F' })).toBe(
      false
    );
  });
  it('l’identifiant est un code d’arme du Club', () => {
    for (const id of CLUB_WEAPON_IDS) {
      expect(ScopeSchema.safeParse({ type: 'weapon', id }).success).toBe(true);
    }
    expect(ScopeSchema.safeParse({ type: 'weapon', id: 'X' }).success).toBe(false);
  });
  it('station + weapon : toutes les armes', () => {
    const a = account({
      scopes: [{ type: 'station' }, { type: 'weapon', id: 'E' }],
    });
    expect(visibleClubWeapons(a)).toBe('all');
  });
  it('un retrait explicite l’emporte (arme, puis poste)', () => {
    const base = {
      scopes: [
        { type: 'weapon' as const, id: 'E' },
        { type: 'weapon' as const, id: 'F' },
      ],
    };
    const a = account({
      ...base,
      directGrants: [
        {
          id: 'd',
          at: '2026-12-16',
          by: 'x',
          kind: 'revoke',
          permission: 'club:read',
          scope: { type: 'weapon', id: 'F' },
        },
        {
          id: 'd',
          at: '2026-12-16',
          by: 'x',
          kind: 'revoke',
          permission: 'club:write',
          scope: { type: 'weapon', id: 'F' },
        },
      ],
    });
    expect(visibleClubWeapons(a)).toEqual(new Set(['E']));
    const b = account({
      ...base,
      directGrants: [
        {
          id: 'd',
          at: '2026-12-16',
          by: 'x',
          kind: 'revoke',
          permission: 'club:read',
          scope: { type: 'station' },
        },
      ],
    });
    expect(visibleClubWeapons(b)).toEqual(new Set());
  });
});

describe('clubWeaponRefusal', () => {
  it('écritures dans ses armes seulement ; arme obligatoire à la création', () => {
    expect(clubWeaponRefusal('createClubBout', { weapon: 'F' }, E)).toBe(true);
    expect(clubWeaponRefusal('createClubBout', {}, E)).toBe(true);
    expect(clubWeaponRefusal('createClubBout', { weapon: 'E' }, E)).toBe(false);
    expect(clubWeaponRefusal('addClubItem', { details: { weapon: 'S' } }, E)).toBe(true);
  });
  it('opérations sur tout le club, catalogues, prêts et retours refusés', () => {
    for (const n of [
      'deleteClubBrand',
      'importClubItems',
      'importClubExercises',
      'setClubInventoryLock',
      'listClubLoans',
      'listClubMemberFeedback',
      // Import de compétition (ADR-0100) : toute la salle, refusé à un compte limité à des armes
      'updateClubDetails', // réglage de la pondération des compétitions (ADR-0100)
      'getClubCompetitionImportPreview',
      'importClubCompetition',
      'listClubCompetitionImports',
      'deleteClubCompetitionImport',
    ]) {
      expect(clubWeaponRefusal(n, {}, E)).toBe(true);
      expect(clubWeaponRefusal(n, {}, 'all')).toBe(false);
    }
  });
});

describe('filterClubData', () => {
  const rows = [{ weapon: 'E' }, { weapon: 'F' }, {}, { weapons: ['S', 'E'] }];
  it('combats et matériels : arme du compte et sans arme', () => {
    for (const n of [
      'listClubBouts',
      'listClubItems',
      'listClubSessions',
      'listClubCoaches',
      'listClubExercises',
    ]) {
      expect(filterClubData(n, rows, E)).toEqual([{ weapon: 'E' }, {}, { weapons: ['S', 'E'] }]);
    }
  });
  it('opérations non filtrées et compte « all » : inchangées', () => {
    expect(filterClubData('listClubLoans', rows, E)).toBe(rows);
    expect(filterClubData('listClubBouts', rows, 'all')).toBe(rows);
  });
});

describe('portées d’arme et épreuves (ADR-0029)', () => {
  it('épreuve + arme : la portée d’arme ne limite pas la visibilité des épreuves', () => {
    const a = account({
      role: 'assistant',
      roleIds: ['assistant'],
      customPermissions: ['club:write'],
      scopes: [
        { type: 'competition', id: 'c1' },
        { type: 'weapon', id: 'E' },
      ],
    });
    expect(visibleCompetitions(a)).toEqual(new Set(['c1']));
    expect(visibleClubWeapons(a, 'club:write')).toEqual(new Set(['E']));
  });
  it('créer un maître d’armes ou un exercice exige une arme visible', () => {
    expect(clubWeaponRefusal('registerClubCoach', { details: {} }, E)).toBe(true);
    expect(clubWeaponRefusal('createClubExercise', { details: { weapons: ['F'] } }, E)).toBe(true);
    expect(clubWeaponRefusal('createClubExercise', { details: { weapons: ['E'] } }, E)).toBe(false);
  });
});

describe('retrait par permission et anti-escalade', () => {
  const rev = (permission: 'club:read' | 'club:write', id: string) => ({
    id: `d-${permission}-${id}`,
    at: '2026-12-16',
    by: 'x',
    kind: 'revoke' as const,
    permission,
    scope: { type: 'weapon' as const, id },
  });
  it('retirer club:write sur une arme garde la lecture de cette arme', () => {
    const a = account({
      scopes: [
        { type: 'weapon', id: 'E' },
        { type: 'weapon', id: 'F' },
      ],
      directGrants: [rev('club:write', 'F')],
    });
    expect(visibleClubWeapons(a)).toEqual(new Set(['E', 'F']));
    expect(visibleClubWeapons(a, 'club:write')).toEqual(new Set(['E']));
  });
  it('un gestionnaire limité à une arme n’attribue pas club:read sur tout le poste', () => {
    const manager = effectiveAccountV2(account({ scopes: [{ type: 'weapon', id: 'E' }] }));
    expect(canAssign(manager, ['club:read'], [{ type: 'station' }])).toBe(false);
    const all = effectiveAccountV2(account({}));
    expect(canAssign(all, ['club:read'], [{ type: 'station' }])).toBe(true);
  });
  it('un rôle personnalisé reçoit club:write sur une arme', () => {
    const a = account({
      role: 'assistant',
      roleIds: ['assistant'],
      customPermissions: ['club:write'],
      scopes: [{ type: 'weapon', id: 'S' }],
    });
    expect(effectiveAccountV2(a).grants).toContainEqual({
      permission: 'club:write',
      scope: { type: 'weapon', id: 'S' },
    });
  });
});
