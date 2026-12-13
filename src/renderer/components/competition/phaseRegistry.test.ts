import { describe, it, expect, vi, afterEach } from 'vitest';
import { registerPhases, getPhaseTargets, selectPhase, selectNextPhase } from './phaseRegistry';

describe('phaseRegistry', () => {
  let off: (() => void) | null = null;
  afterEach(() => off?.());

  it('liste les phases accessibles hors phase courante, avec leur position', () => {
    const select = vi.fn();
    off = registerPhases({
      phases: [
        { id: 'checkin', label: 'Appel', disabled: false },
        { id: 'pools', label: 'Poules', disabled: false },
        { id: 'tableau', label: 'Tableau', disabled: true },
      ],
      currentId: 'checkin',
      select,
    });
    expect(getPhaseTargets()).toEqual([{ id: 'pools', label: 'Poules', position: 2 }]);
    selectPhase('pools');
    expect(select).toHaveBeenCalledWith('pools');
  });

  it('se vide au retrait', () => {
    registerPhases({ phases: [], currentId: '', select: vi.fn() })();
    expect(getPhaseTargets()).toEqual([]);
  });

  it('Phase suivante du menu : saute les phases inaccessibles, rien après la dernière', () => {
    const select = vi.fn();
    const phases = [
      { id: 'checkin', label: 'Appel', disabled: false },
      { id: 'pools', label: 'Poules', disabled: true },
      { id: 'ranking', label: 'Classement', disabled: false },
    ];
    off = registerPhases({ phases, currentId: 'checkin', select });
    selectNextPhase();
    expect(select).toHaveBeenCalledWith('ranking');
    off();
    select.mockClear();
    off = registerPhases({ phases, currentId: 'ranking', select });
    selectNextPhase();
    expect(select).not.toHaveBeenCalled();
  });

  it('Phase suivante sans épreuve ouverte : sans effet', () => {
    expect(() => selectNextPhase()).not.toThrow();
  });
});
