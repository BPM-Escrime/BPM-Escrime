/**
 * Noms du règlement sur la feuille « bulletin » (docs/adr/0092 § 5) : libellés propres du règlement
 * personnalisé, sinon traduits ; cellule suivante lue de l'ordre déclaré.
 */
import { describe, expect, it } from 'vitest';
import { ballotLabelsOf } from './ballotLabels';

const t = (k: string, p?: Record<string, string | number>) => (p?.n ? `${k}:${p.n}` : k);
const cell = (id: string, label?: string) => ({ id, label, passCount: 1, points: 1 });
const labels = (profile: object, performances: object[] = []) =>
  ballotLabelsOf(t, profile as never, performances as never);

describe('ballotLabelsOf', () => {
  it('profil publié : libellés traduits', () => {
    const l = labels({});
    expect(l.criterion('story')).toBe('artistic.criterion_story');
    expect(l.difficulty('advanced')).toBe('artistic.difficulty_advanced');
    expect(l.fault('form')).toBe('artistic.deduction_form');
    expect(l.element('p1', 'p1')).toBeUndefined();
  });

  it('règlement personnalisé : ses libellés, de chaque grille', () => {
    const l = labels({
      criteria: [{ id: 'a', label: 'Récit' }],
      phraseCriteria: [{ id: 'b', label: 'Jeu' }],
      difficultyLabels: { simple: 'Facile', complex: 'Moyen', advanced: 'Dur' },
      kata: {
        cells: [cell('c1', 'Garde')],
        criteria: [{ id: 'c', label: 'Élan' }],
        deductions: [{ id: 'form', label: 'Forme fausse', points: 1 }],
      },
    });
    expect(['a', 'b', 'c'].map(l.criterion)).toEqual(['Récit', 'Jeu', 'Élan']);
    expect(l.difficulty('advanced')).toBe('Dur');
    expect(l.cell('c1')).toBe('Garde');
    expect(l.fault('form')).toBe('Forme fausse');
  });

  it('élément annoncé : type, cellules et valeur de base de cette prestation', () => {
    const elements = [{ elementId: 'e1', type: 'full_cell', cells: [4], baseValue: 2 }];
    const l = labels({}, [{ performanceId: 'p1', elements }]);
    expect(l.element('p1', 'e1')).toBe('e1 · artistic.element_full_cell — artistic.cell:4 (2)');
    expect(l.element('p2', 'e1')).toBeUndefined();
  });

  it('Kata : cellule suivante dans l’ordre déclaré, aucune après la dernière', () => {
    const kata = { cells: [cell('c1'), cell('c2')], criteria: [], deductions: [] };
    const declared = { cells: [{ form: 'F2', connected: true }, { form: 'F1' }] };
    const l = labels({ kata }, [{ performanceId: 'p1', elements: [], declared }]);
    expect(l.nextCell('p1', 'c2')).toBe('artistic.cell:1 (F1)');
    expect(l.nextCell('p1', 'c1')).toBeUndefined();
  });
});
