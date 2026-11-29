/**
 * Réglage général `teamEntryRanking` de la formule (ADR-0044 amendée le 2026-11-28) : bpm
 * (absent), ffe ou entered ; opérations, contrôles (invalid_settings), lecture.
 */
import { describe, expect, it } from 'vitest';
import { Category, CompetitionSettings, Weapon } from '../../types';
import { buildDefaultCompetitionSettings } from '../../utils/defaultCompetitionSettings';
import { formulaOf, type FormulaV2 } from './formulaV2';
import { applyOperationsV2, formulaV2Issues } from './formulaV2Operations';
import { operationsBetweenV2 } from './formulaV2Diff';
import { FormulaOperationError } from './formulaOperations';
import { teamEntryRuleOf } from '../teams/teamMatchRule';

let n = 0;
const id = () => `id-${++n}`;
const settings = buildDefaultCompetitionSettings({
  weapon: Weapon.EPEE,
  category: Category.SENIOR,
}) as CompetitionSettings;
const ctx = { weapon: Weapon.EPEE, category: Category.SENIOR, settings };
const base = (): FormulaV2 => formulaOf(ctx);
const teamRule = { starters: 3, reserves: 1, relayStep: 5, relayOrder: 'fie' as const };

describe('general.teamEntryRanking (ADR-0044 amendée le 2026-11-28)', () => {
  it('setGeneral règle ffe ou entered ; bpm ou null retire la clé (absent : bpm)', () => {
    for (const rule of ['ffe', 'entered'] as const) {
      const f = applyOperationsV2(
        ctx,
        [{ op: 'setGeneral', settings: { teamEntryRanking: rule } }],
        id
      );
      expect(f.general.teamEntryRanking).toBe(rule);
    }
    const ffe = {
      ...ctx,
      settings: {
        ...settings,
        formula: { ...base(), general: { ...base().general, teamEntryRanking: 'ffe' as const } },
      },
    };
    for (const v of ['bpm', null]) {
      const f = applyOperationsV2(
        ffe,
        [{ op: 'setGeneral', settings: { teamEntryRanking: v } }],
        id
      );
      expect(f.general).not.toHaveProperty('teamEntryRanking');
    }
  });

  it('valeur inconnue refusée (opération, et remarque de la formule)', () => {
    expect(() =>
      applyOperationsV2(ctx, [{ op: 'setGeneral', settings: { teamEntryRanking: 'fie' } }], id)
    ).toThrow(FormulaOperationError);
    const bad = { ...base(), general: { ...base().general, teamEntryRanking: 'x' as never } };
    expect(formulaV2Issues(bad, { weapon: Weapon.EPEE }).map(r => r.code)).toContain(
      'invalid_team_entry_ranking'
    );
    const ok = { ...base(), general: { ...base().general, teamEntryRanking: 'ffe' as const } };
    expect(formulaV2Issues(ok, { weapon: Weapon.EPEE }).map(r => r.code)).not.toContain(
      'invalid_team_entry_ranking'
    );
  });

  it('opérations de l’éditeur : setGeneral', () => {
    const ffe = { ...base(), general: { ...base().general, teamEntryRanking: 'ffe' as const } };
    expect(operationsBetweenV2(base(), ffe)).toEqual([
      { op: 'setGeneral', settings: { teamEntryRanking: 'ffe' } },
    ]);
    expect(operationsBetweenV2(ffe, base())).toEqual([
      { op: 'setGeneral', settings: { teamEntryRanking: null } },
    ]);
  });

  it('lecture : formule d’équipe seulement ; absent ou sans formule d’équipe : bpm', () => {
    const team = (general: Partial<FormulaV2['general']>) => ({
      isTeamEvent: true,
      settings: { ...settings, formula: { ...base(), general: { ...base().general, ...general } } },
    });
    expect(teamEntryRuleOf({ isTeamEvent: true, settings })).toBe('bpm');
    expect(teamEntryRuleOf(team({ teamMatch: teamRule }))).toBe('bpm');
    expect(teamEntryRuleOf(team({ teamMatch: teamRule, teamEntryRanking: 'ffe' }))).toBe('ffe');
    expect(teamEntryRuleOf(team({ teamMatch: teamRule, teamEntryRanking: 'entered' }))).toBe(
      'entered'
    );
    // Sans règle de rencontre : formule « individuelle », règle de G0
    expect(teamEntryRuleOf(team({ teamEntryRanking: 'ffe' }))).toBe('bpm');
  });
});
