// @vitest-environment jsdom
/**
 * AppTabBar (#1897) : accueil, onglet Club, onglets de compétition, réordonnancement.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p?.name ? `${k}|${String(p.name)}` : k),
  }),
}));
import { AppTabBar } from './AppTabBar';
import type { OpenCompetition } from '../../hooks/useAppState';
import fr from '../../locales/fr.json';

const comp = (id: string, title: string) =>
  ({
    competition: { id, title, phases: [], currentPhaseIndex: 0 },
    isDirty: false,
  }) as unknown as OpenCompetition;

describe('AppTabBar', () => {
  it('affiche les onglets et relaie les actions', () => {
    const props = {
      view: 'competition',
      activeTabId: 'a',
      openCompetitions: [comp('a', 'Open A'), comp('b', 'Open B')],
      setOpenCompetitions: vi.fn(),
      clubTabOpen: true,
      clubIcon: () => <span />,
      clubName: 'CE Gratien',
      onHome: vi.fn(),
      onOpenClub: vi.fn(),
      onCloseClub: vi.fn(),
      onSwitchTab: vi.fn(),
      onCloseTab: vi.fn(),
    };
    render(<AppTabBar {...props} />);
    fireEvent.click(screen.getByText('Open B'));
    expect(props.onSwitchTab).toHaveBeenCalledWith('b');
    fireEvent.click(screen.getByText('app.home'));
    expect(props.onHome).toHaveBeenCalled();
    fireEvent.click(screen.getByText('CE Gratien'));
    expect(props.onOpenClub).toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('app.club_close'));
    expect(props.onCloseClub).toHaveBeenCalled();
    fireEvent.click(screen.getAllByLabelText('app.close_tab')[0]);
    expect(props.onCloseTab).toHaveBeenCalledWith('a', expect.anything());
  });

  it('glisser-déposer : réordonne les onglets', () => {
    const setOpenCompetitions = vi.fn();
    const list = [comp('a', 'Open A'), comp('b', 'Open B')];
    render(
      <AppTabBar
        view="competition"
        activeTabId="a"
        openCompetitions={list}
        setOpenCompetitions={setOpenCompetitions}
        clubTabOpen={false}
        clubIcon={() => null}
        onHome={vi.fn()}
        onOpenClub={vi.fn()}
        onCloseClub={vi.fn()}
        onSwitchTab={vi.fn()}
        onCloseTab={vi.fn()}
      />
    );
    const tabA = screen.getByText('Open A').closest('.tab')!;
    const tabB = screen.getByText('Open B').closest('.tab')!;
    fireEvent.dragStart(tabA);
    fireEvent.drop(tabB);
    const update = setOpenCompetitions.mock.calls[0][0] as (
      p: OpenCompetition[]
    ) => OpenCompetition[];
    expect(update(list).map(o => o.competition.id)).toEqual(['b', 'a']);
  });

  it('bouton Détacher à gauche de la croix, sans changer d’onglet', () => {
    const onDetachTab = vi.fn();
    const onSwitchTab = vi.fn();
    render(
      <AppTabBar
        view="competition"
        activeTabId="a"
        openCompetitions={[comp('a', 'Open A')]}
        setOpenCompetitions={vi.fn()}
        clubTabOpen={false}
        clubIcon={() => <span />}
        onHome={vi.fn()}
        onOpenClub={vi.fn()}
        onCloseClub={vi.fn()}
        onSwitchTab={onSwitchTab}
        onCloseTab={vi.fn()}
        onDetachTab={onDetachTab}
      />
    );
    const detach = screen.getByLabelText('app.detach_tab');
    const close = screen.getByLabelText('app.close_tab');
    expect(detach.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(detach);
    expect(onDetachTab).toHaveBeenCalledWith('a');
    expect(onSwitchTab).not.toHaveBeenCalled();
  });

  it('sans onDetachTab : pas de bouton Détacher', () => {
    render(
      <AppTabBar
        view="competition"
        activeTabId="a"
        openCompetitions={[comp('a', 'Open A')]}
        setOpenCompetitions={vi.fn()}
        clubTabOpen={false}
        clubIcon={() => <span />}
        onHome={vi.fn()}
        onOpenClub={vi.fn()}
        onCloseClub={vi.fn()}
        onSwitchTab={vi.fn()}
        onCloseTab={vi.fn()}
      />
    );
    expect(screen.queryByLabelText('app.detach_tab')).toBeNull();
  });

  it('onglet Salle : « Salle · nom », actif, détacher et fermer sans changer de vue (#2706)', () => {
    expect((fr as { dayRoom: { tab_name: string } }).dayRoom.tab_name).toBe('Salle · {{name}}');
    const props = {
      onOpenDay: vi.fn(),
      onCloseDay: vi.fn(),
      onDetachDay: vi.fn(),
    };
    render(
      <AppTabBar
        view="day"
        activeTabId={null}
        openCompetitions={[]}
        setOpenCompetitions={vi.fn()}
        clubTabOpen={false}
        clubIcon={() => null}
        onHome={vi.fn()}
        onOpenClub={vi.fn()}
        onCloseClub={vi.fn()}
        onSwitchTab={vi.fn()}
        onCloseTab={vi.fn()}
        dayTab={{ id: 'd1', name: 'Samedi' }}
        {...props}
      />
    );
    const tab = screen.getByText('dayRoom.tab_name|Samedi');
    expect(tab.closest('button')).toHaveAttribute('aria-current', 'page');
    fireEvent.click(tab);
    expect(props.onOpenDay).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText('app.detach_tab'));
    fireEvent.click(screen.getByLabelText('dayRoom.close_tab'));
    expect(props.onDetachDay).toHaveBeenCalled();
    expect(props.onCloseDay).toHaveBeenCalled();
    expect(props.onOpenDay).toHaveBeenCalledTimes(1);
  });
});
