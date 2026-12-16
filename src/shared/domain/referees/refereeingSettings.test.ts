import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REFEREEING,
  extraRolesForRound,
  mergeRefereeing,
  NO_EXTRA_ROLES,
  resolveRefereeing,
  resolveRefereeRoles,
  WHOLE_TABLEAU,
} from './refereeingSettings';

describe('réglages d’affectation des arbitres (ADR-0014)', () => {
  it('sans réglage : neutralité de club seule, charge équilibrée', () => {
    expect(resolveRefereeing(undefined)).toEqual(DEFAULT_REFEREEING);
    expect(DEFAULT_REFEREEING.neutrality).toEqual({
      club: true,
      nationality: false,
      region: false,
    });
  });

  it('réglage partiel : complété par les défauts', () => {
    const r = resolveRefereeing({ neutrality: { nationality: true }, balance: false });
    expect(r.neutrality).toEqual({ club: true, nationality: true, region: false });
    expect(r.balance).toBe(false);
    expect(r.maxConsecutiveMatches).toBe(3);
  });

  it('fusion : la neutralité se modifie champ par champ, le reste est conservé', () => {
    const merged = mergeRefereeing(
      { neutrality: { club: false, region: true }, minRestTimeMinutes: 20 },
      { neutrality: { nationality: true } }
    );
    expect(merged).toEqual({
      neutrality: { club: false, region: true, nationality: true },
      minRestTimeMinutes: 20,
    });
  });
});

describe('réglage des rôles (ADR-0084 §4)', () => {
  it('absent : ni assistant ni vidéo', () => {
    expect(resolveRefereeRoles(undefined)).toEqual(NO_EXTRA_ROLES);
    expect(resolveRefereeing(undefined).roles).toEqual(NO_EXTRA_ROLES);
    expect(NO_EXTRA_ROLES).toEqual({
      assistant: { pools: false, fromRound: null },
      video: { fromRound: null },
    });
  });

  it('enregistré : complété champ par champ (absent : jamais)', () => {
    expect(resolveRefereeRoles({ video: { fromRound: 4 } })).toEqual({
      assistant: { pools: false, fromRound: null },
      video: { fromRound: 4 },
    });
  });

  it('compatibilité : maxRefereesPerPool / maxRefereesPerMatch ≥ 2 relus, jamais de vidéo', () => {
    expect(resolveRefereeRoles(undefined, { maxRefereesPerPool: 2 })).toEqual({
      assistant: { pools: true, fromRound: null },
      video: { fromRound: null },
    });
    const match = resolveRefereeRoles(undefined, { maxRefereesPerMatch: 3 });
    expect(match.assistant).toEqual({ pools: false, fromRound: WHOLE_TABLEAU });
    // Tout le tableau : de la finale au plus grand tour
    expect(extraRolesForRound(match, 2)).toEqual(['A']);
    expect(extraRolesForRound(match, 512)).toEqual(['A']);
    expect(
      resolveRefereeRoles(undefined, { maxRefereesPerPool: 1, maxRefereesPerMatch: 1 })
    ).toEqual(NO_EXTRA_ROLES);
  });

  it('le réglage des rôles remplace les anciens réglages', () => {
    expect(
      resolveRefereeing(
        { roles: { assistant: { pools: false } } },
        { maxRefereesPerPool: 3, maxRefereesPerMatch: 3 }
      ).roles
    ).toEqual(NO_EXTRA_ROLES);
  });

  it('à partir du tour fromRound : ce tour et les suivants (plus petits)', () => {
    const r = resolveRefereeRoles({ assistant: { fromRound: 8 }, video: { fromRound: 4 } });
    expect(extraRolesForRound(r, 16)).toEqual([]);
    expect(extraRolesForRound(r, 8)).toEqual(['A']);
    expect(extraRolesForRound(r, 4)).toEqual(['A', 'V']);
    expect(extraRolesForRound(r, 2)).toEqual(['A', 'V']);
  });

  it('fusion : rôles champ par champ ; premiers rôles partis de la compatibilité', () => {
    expect(
      mergeRefereeing(undefined, { roles: { video: { fromRound: 4 } } }, { maxRefereesPerPool: 2 })
    ).toEqual({
      roles: { assistant: { pools: true, fromRound: null }, video: { fromRound: 4 } },
    });
    expect(
      mergeRefereeing(
        { roles: { assistant: { pools: true, fromRound: 8 } } },
        { roles: { assistant: { fromRound: null } } }
      )
    ).toEqual({ roles: { assistant: { pools: true, fromRound: null }, video: {} } });
  });
});
