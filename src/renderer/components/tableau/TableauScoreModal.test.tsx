// @vitest-environment jsdom
/**
 * Tests de composant - TableauScoreModal
 * BPM - Escrime
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { act, render, screen, fireEvent } from '@testing-library/react';
vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));

import TableauScoreModal from './TableauScoreModal';

const match = {
  id: 'm1',
  round: 8,
  fencerA: { id: 'a', lastName: 'Dupont', firstName: 'Jean' },
  fencerB: { id: 'b', lastName: 'Martin', firstName: 'Marie' },
} as any;

const setup = (over: Partial<Record<string, any>> = {}) => {
  const props = {
    match,
    editScoreA: '',
    setEditScoreA: vi.fn(),
    editScoreB: '',
    setEditScoreB: vi.fn(),
    maxScore: 15,
    isUnlimitedScore: false,
    modalRef: React.createRef<HTMLDivElement>(),
    onClose: vi.fn(),
    onSubmit: vi.fn(),
    onSpecialStatus: vi.fn(),
    getRoundName: (r: number) => `Tour ${r}`,
    ...over,
  };
  const utils = render(<TableauScoreModal {...(props as any)} />);
  return { props, utils };
};

describe('TableauScoreModal', () => {
  it('affiche le nom du tour et les tireurs', () => {
    setup();
    expect(screen.getByText('Tour 8 - Saisie rapide')).toBeInTheDocument();
    expect(screen.getByText(/Dupont/)).toBeInTheDocument();
    expect(screen.getByText(/Martin/)).toBeInTheDocument();
  });

  it('premier appelé à gauche, second à droite (#2970)', () => {
    const { props, utils } = setup();
    const [left, right] = Array.from(utils.baseElement.querySelectorAll('input[type="number"]'));
    fireEvent.change(left, { target: { value: '15' } });
    fireEvent.change(right, { target: { value: '7' } });
    expect(props.setEditScoreA).toHaveBeenCalledWith('15');
    expect(props.setEditScoreB).toHaveBeenCalledWith('7');
  });

  it('gaucher en second appelé : reste à droite (#2970)', () => {
    const { props, utils } = setup({
      match: { ...match, fencerB: { ...match.fencerB, handedness: 'L' } },
    } as never);
    const inputs = utils.baseElement.querySelectorAll('input[type="number"]');
    fireEvent.change(inputs[1], { target: { value: '7' } });
    expect(props.setEditScoreB).toHaveBeenCalledWith('7');
  });

  it('Valider déclenche onSubmit', () => {
    const { props } = setup();
    fireEvent.click(screen.getByText('Valider'));
    expect(props.onSubmit).toHaveBeenCalledTimes(1);
  });

  it('saisie complète au clavier : score A, Tab, score B, Entrée valide (#1542)', () => {
    const { props, utils } = setup();
    const [a, b] = Array.from(
      utils.baseElement.querySelectorAll<HTMLInputElement>('input[type="number"]')
    );
    expect(a).toHaveFocus();
    fireEvent.change(a, { target: { value: '15' } });
    fireEvent.keyDown(a, { key: 'Tab' });
    expect(b).toHaveFocus();
    fireEvent.change(b, { target: { value: '12' } });
    fireEvent.keyDown(b, { key: 'Tab', shiftKey: true });
    expect(a).toHaveFocus();
    fireEvent.keyDown(a, { key: 'Tab' });
    fireEvent.keyDown(b, { key: 'Enter' });
    // Gauche = premier appelé (A), droite = second appelé (B) (#2970)
    expect(props.setEditScoreA).toHaveBeenCalledWith('15');
    expect(props.setEditScoreB).toHaveBeenCalledWith('12');
    expect(props.onSubmit).toHaveBeenCalledTimes(1);
  });

  it('bouton Médical : croix rouge médicale (#1256)', () => {
    setup();
    const btn = screen.getByText('Médical').closest('button')!;
    expect(btn.querySelector('[data-testid="medical-cross-icon"]')).not.toBeNull();
  });

  it('Échap ferme la modale', () => {
    const { props } = setup();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('le clic hors de la fenêtre ne ferme pas (#1115)', () => {
    const { props, utils } = setup();
    fireEvent.click(utils.baseElement.querySelector('.modal-overlay') as Element);
    expect(props.onClose).not.toHaveBeenCalled();
  });

  describe('égalité Sabre Laser', () => {
    const laserSetup = (over: Partial<Record<string, any>> = {}) =>
      setup({ tieBreakByVictory: true, editScoreA: '10', editScoreB: '10', ...over });

    it('hors Laser : aucun bouton V ni tirage au sort, même en égalité', () => {
      setup({ tieBreakByVictory: false, editScoreA: '10', editScoreB: '10' });
      expect(screen.queryByText(/V · /)).toBeNull();
      expect(screen.queryByText('Tirage au sort')).toBeNull();
    });

    it('Laser sans égalité : pas de bloc vainqueur', () => {
      setup({ tieBreakByVictory: true, editScoreA: '10', editScoreB: '9' });
      expect(screen.queryByText(/V · /)).toBeNull();
    });

    it('Laser sans score saisi : pas de bloc vainqueur', () => {
      setup({ tieBreakByVictory: true, editScoreA: '', editScoreB: '' });
      expect(screen.queryByText(/V · /)).toBeNull();
    });

    it('bouton V affiché à côté de chaque score, même sans égalité', () => {
      laserSetup({ editScoreA: '', editScoreB: '' });
      expect(screen.getByRole('button', { name: 'V · Dupont' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'V · Martin' })).toBeTruthy();
      expect(screen.queryByPlaceholderText(/V4-4/)).toBeNull();
    });

    it('égalité : V manuel pour chaque tireur', () => {
      const onVictoryChange = vi.fn();
      laserSetup({ onVictoryChange });
      fireEvent.click(screen.getByRole('button', { name: 'V · Dupont' }));
      expect(onVictoryChange).toHaveBeenCalledWith('A');
      fireEvent.click(screen.getByRole('button', { name: 'V · Martin' }));
      expect(onVictoryChange).toHaveBeenCalledWith('B');
    });

    it('V déjà actif : un second clic le retire', () => {
      const onVictoryChange = vi.fn();
      laserSetup({ victoryA: true, onVictoryChange });
      fireEvent.click(screen.getByRole('button', { name: 'V · Dupont' }));
      expect(onVictoryChange).toHaveBeenCalledWith(null);
    });

    it('tirage au sort : le résultat désigne le vainqueur', () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      try {
        const onVictoryChange = vi.fn();
        laserSetup({ onVictoryChange });
        fireEvent.click(screen.getByRole('button', { name: /Tirage au sort/ }));
        act(() => {
          vi.advanceTimersByTime(3700);
        });
        fireEvent.click(screen.getByText('Continuer'));
        expect(onVictoryChange).toHaveBeenCalledTimes(1);
        expect(['A', 'B']).toContain(onVictoryChange.mock.calls[0][0]);
      } finally {
        vi.useRealTimers();
      }
    });
  });
  describe('saisie du W+chiffre (#3098)', () => {
    const inputsOf = (el: HTMLElement) =>
      Array.from(el.querySelectorAll<HTMLInputElement>('input[type="number"]'));

    it('W puis 1, 2 : score 12', () => {
      const { props, utils } = setup();
      const [left] = inputsOf(utils.baseElement);
      for (const key of ['w', '1', '2']) fireEvent.keyDown(left, { key });
      expect(props.setEditScoreA).toHaveBeenLastCalledWith('12');
    });

    it('W sur le score le plus bas : validation refusée', () => {
      const { props, utils } = setup({ editScoreA: '4', editScoreB: '10' });
      const [left] = inputsOf(utils.baseElement);
      for (const key of ['w', '4']) fireEvent.keyDown(left, { key });
      fireEvent.click(screen.getByText('Valider'));
      expect(props.onSubmit).not.toHaveBeenCalled();
    });

    it('score retapé après W : validation acceptée', () => {
      const { props, utils } = setup({ editScoreA: '4', editScoreB: '10' });
      const [left] = inputsOf(utils.baseElement);
      for (const key of ['w', '4']) fireEvent.keyDown(left, { key });
      fireEvent.keyDown(left, { key: 'Enter' });
      fireEvent.keyDown(left, { key: '4' });
      fireEvent.click(screen.getByText('Valider'));
      expect(props.onSubmit).toHaveBeenCalledTimes(1);
    });
  });

  describe('saisie du V (victoire au score maximum)', () => {
    const inputsOf = (el: HTMLElement) =>
      Array.from(el.querySelectorAll<HTMLInputElement>('input[type="number"]'));

    it('V dans une case : score maximum (15 touches)', () => {
      const { props, utils } = setup();
      const [left, right] = inputsOf(utils.baseElement);
      fireEvent.keyDown(right, { key: 'V' });
      expect(props.setEditScoreB).toHaveBeenCalledWith('15');
      fireEvent.keyDown(left, { key: 'v' });
      expect(props.setEditScoreA).toHaveBeenCalledWith('15');
    });

    it('V suit le score maximum de la formule', () => {
      const { props, utils } = setup({ maxScore: 10 });
      fireEvent.keyDown(inputsOf(utils.baseElement)[0], { key: 'V' });
      expect(props.setEditScoreA).toHaveBeenCalledWith('10');
    });

    it('rappel « V = 15 » sous les cases', () => {
      setup();
      expect(screen.getByText(/V = 15/)).toBeInTheDocument();
    });

    it('sans score maximum (Sabre Laser) : V désigne le vainqueur, jamais un score', () => {
      const onVictoryChange = vi.fn();
      const { props, utils } = setup({
        isUnlimitedScore: true,
        maxScore: 0,
        tieBreakByVictory: true,
        onVictoryChange,
      });
      fireEvent.keyDown(inputsOf(utils.baseElement)[0], { key: 'V' });
      expect(props.setEditScoreA).not.toHaveBeenCalled();
      expect(onVictoryChange).toHaveBeenCalledWith('A');
    });

    it('sans score maximum ni départage par V : V ignoré', () => {
      const { props, utils } = setup({ isUnlimitedScore: true, maxScore: 0 });
      fireEvent.keyDown(inputsOf(utils.baseElement)[0], { key: 'V' });
      expect(props.setEditScoreA).not.toHaveBeenCalled();
      expect(props.setEditScoreB).not.toHaveBeenCalled();
    });
  });
});
