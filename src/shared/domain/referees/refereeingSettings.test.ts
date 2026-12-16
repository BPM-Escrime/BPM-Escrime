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

  it('compatibilité : maxRefereesPerMatch ≥ 2 relu (tout le tableau), jamais de vidéo', () => {
    const match = resolveRefereeRoles(undefined, { maxRefereesPerMatch: 3 });
    expect(match).toEqual({
      assistant: { pools: false, fromRound: WHOLE_TABLEAU },
      video: { fromRound: null },
    });
    expect(WHOLE_TABLEAU).toBe('all');
    // Tout le tableau : de la finale au plus grand tour
    expect(extraRolesForRound(match, 2)).toEqual(['A']);
    expect(extraRolesForRound(match, 1024)).toEqual(['A']);
    expect(resolveRefereeRoles(undefined, { maxRefereesPerMatch: 1 })).toEqual(NO_EXTRA_ROLES);
  });

  it('maxRefereesPerPool n’est plus lu (amendement du 2026-12-16)', () => {
    const settings = { maxRefereesPerPool: 3, maxRefereesPerMatch: 1 };
    expect(resolveRefereeing(undefined, settings).roles).toEqual(NO_EXTRA_ROLES);
  });

  it('le réglage enregistré l’emporte : fromRound null (jamais) ou une taille', () => {
    const legacy = { maxRefereesPerMatch: 3 };
    expect(resolveRefereeing({ roles: { assistant: { fromRound: null } } }, legacy).roles).toEqual(
      NO_EXTRA_ROLES
    );
    expect(resolveRefereeRoles({ assistant: { fromRound: 8 } }, legacy).assistant.fromRound).toBe(
      8
    );
    // fromRound absent : l'ancien réglage reste relu
    expect(resolveRefereeRoles({ video: { fromRound: 4 } }, legacy).assistant.fromRound).toBe(
      WHOLE_TABLEAU
    );
  });

  it('à partir du tour fromRound : ce tour et les suivants (plus petits)', () => {
    const r = resolveRefereeRoles({ assistant: { fromRound: 8 }, video: { fromRound: 4 } });
    expect(extraRolesForRound(r, 16)).toEqual([]);
    expect(extraRolesForRound(r, 8)).toEqual(['A']);
    expect(extraRolesForRound(r, 4)).toEqual(['A', 'V']);
    expect(extraRolesForRound(r, 2)).toEqual(['A', 'V']);
  });

  it('fusion : rôles champ par champ, jamais de valeur de compatibilité écrite', () => {
    expect(mergeRefereeing(undefined, { roles: { video: { fromRound: 4 } } })).toEqual({
      roles: { video: { fromRound: 4 } },
    });
    expect(
      mergeRefereeing(
        { roles: { assistant: { pools: true, fromRound: 8 } } },
        { roles: { assistant: { fromRound: null } } }
      )
    ).toEqual({ roles: { assistant: { pools: true, fromRound: null } } });
  });
});
