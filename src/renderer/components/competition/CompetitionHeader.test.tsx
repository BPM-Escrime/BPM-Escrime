// @vitest-environment jsdom
/**
 * Tests du bandeau compétition : bouton « Saisie distante / Piste » (#1414)
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import CompetitionHeader from './CompetitionHeader';
import type { Competition } from '../../../shared/types';

const competition = {
  id: 'c1',
  title: 'Open',
  date: '2026-11-07',
  location: 'Lyon',
  weapon: 'E',
  category: 'SENIOR',
  gender: 'MIXED',
  color: '#1a7f37',
} as unknown as Competition;

const noop = () => {};

function renderHeader(onOpenRemote?: () => void, currentPhase: 'checkin' | 'remote' = 'checkin') {
  return render(
    <CompetitionHeader
      competition={competition}
      language="fr"
      t={(k: string) => k}
      matchProgress={null}
      showConfetti={false}
      showActionsMenu={false}
      setShowActionsMenu={noop}
      actionsMenuRef={{ current: null }}
      currentPhase={currentPhase}
      pools={[]}
      tableauMatches={[]}
      fencersCount={0}
      checkedInCount={0}
      setShowFencerComparison={noop}
      setShowAnalytics={noop}
      setShowSeasonRanking={noop}
      setShowQRCode={noop}
      setShowPresentation={noop}
      setShowKiosk={noop}
      setShowKioskDisplay={noop}
      onOpenProperties={noop}
      setShowExportCenter={noop}
      onOpenRemote={onOpenRemote}
    />
  );
}

type MenuProps = Partial<React.ComponentProps<typeof CompetitionHeader>>;

function renderMenu(props: MenuProps = {}) {
  return render(
    <CompetitionHeader
      competition={competition}
      language="fr"
      t={(k: string) => k}
      matchProgress={null}
      showConfetti={false}
      showActionsMenu={true}
      setShowActionsMenu={noop}
      actionsMenuRef={{ current: null }}
      currentPhase="checkin"
      pools={[]}
      tableauMatches={[]}
      fencersCount={0}
      checkedInCount={0}
      setShowFencerComparison={noop}
      setShowAnalytics={noop}
      setShowSeasonRanking={noop}
      setShowQRCode={noop}
      setShowPresentation={noop}
      setShowKiosk={noop}
      setShowKioskDisplay={noop}
      onOpenProperties={noop}
      setShowExportCenter={noop}
      {...props}
    />
  );
}

describe('CompetitionHeader - menu Actions (#2541)', () => {
  it('bouton libellé « Actions », menu annoncé, plus de bouton Propriétés isolé', () => {
    renderHeader();
    const trigger = screen.getByRole('button', { name: 'competitionHeader.actions' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'competitionHeader.properties' })).toBeNull();
  });

  it('clic : bascule l’ouverture du menu', () => {
    const setShow = vi.fn();
    renderMenu({ showActionsMenu: false, setShowActionsMenu: setShow });
    fireEvent.click(screen.getByRole('button', { name: 'competitionHeader.actions' }));
    expect(setShow).toHaveBeenCalledTimes(1);
  });

  it('groupe Épreuve en tête : Informations générales, Formule, Arbitrage, sur leur onglet', () => {
    const onOpen = vi.fn();
    const setShow = vi.fn();
    renderMenu({ onOpenProperties: onOpen, setShowActionsMenu: setShow });
    const items = screen.getAllByRole('menuitem').map(i => i.textContent?.trim());
    expect(items.slice(0, 3)).toEqual([
      'properties.general_info',
      'properties.formula',
      'properties.refereeing',
    ]);
    fireEvent.click(screen.getByRole('menuitem', { name: 'properties.general_info' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'properties.formula' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'properties.refereeing' }));
    expect(onOpen.mock.calls).toEqual([['general'], ['formula'], ['refereeing']]);
    expect(setShow).toHaveBeenCalledWith(false);
  });

  it('aperçu de formule : pas d’entrée Formule', () => {
    renderMenu({ formulaPreview: true });
    expect(screen.queryByRole('menuitem', { name: 'properties.formula' })).toBeNull();
  });

  it('groupes titrés ; groupe Écrans absent sans poule ni tableau', () => {
    renderMenu();
    expect(screen.getAllByRole('group').map(g => g.getAttribute('aria-labelledby'))).toEqual([
      'comp-actions-competition',
      'comp-actions-share',
      'comp-actions-analysis',
    ]);
    expect(
      screen.getByRole('group', { name: 'competitionHeader.group_competition' })
    ).toBeInTheDocument();
  });

  it('poules en cours : groupe Écrans avec présentation, kiosque et écran public', () => {
    renderMenu({ currentPhase: 'pools', pools: [{ matches: [] }] });
    const screens = screen.getByRole('group', { name: 'competitionHeader.group_screens' });
    expect(screens).toHaveTextContent('competitionHeader.presentation');
    expect(screens).toHaveTextContent('competitionHeader.kiosk_mode');
    expect(screens).toHaveTextContent('competitionHeader.kiosk_public');
  });

  it('Saison Quest seulement au sabre laser', () => {
    renderMenu();
    expect(screen.queryByRole('menuitem', { name: 'competitionHeader.season_quest' })).toBeNull();
    cleanup();
    renderMenu({ competition: { ...competition, weapon: 'L' } as Competition });
    expect(
      screen.getByRole('menuitem', { name: 'competitionHeader.season_quest' })
    ).toBeInTheDocument();
  });

  it('clavier : focus sur la 1re entrée, flèches circulaires, Échap ferme et rend le focus', () => {
    const setShow = vi.fn();
    renderMenu({ setShowActionsMenu: setShow });
    const items = screen.getAllByRole('menuitem');
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(items[1]).toHaveFocus();
    fireEvent.keyDown(items[1], { key: 'ArrowUp' });
    fireEvent.keyDown(items[0], { key: 'ArrowUp' });
    expect(items[items.length - 1]).toHaveFocus();
    fireEvent.keyDown(items[items.length - 1], { key: 'Home' });
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(items[0], { key: 'Escape' });
    expect(setShow).toHaveBeenCalledWith(false);
    expect(screen.getByRole('button', { name: 'competitionHeader.actions' })).toHaveFocus();
  });
});

describe('CompetitionHeader - bouton saisie distante', () => {
  it('affiche le bouton et ouvre la saisie distante au clic', () => {
    const onOpenRemote = vi.fn();
    renderHeader(onOpenRemote);
    fireEvent.click(screen.getByText('competitionHeader.remote_button'));
    expect(onOpenRemote).toHaveBeenCalledTimes(1);
  });

  it('reste surligné (aria-current) quand la vue saisie distante est active', () => {
    renderHeader(vi.fn(), 'remote');
    expect(screen.getByText('competitionHeader.remote_button').closest('button')).toHaveAttribute(
      'aria-current',
      'page'
    );
  });

  it('non surligné hors de la vue saisie distante', () => {
    renderHeader(vi.fn());
    expect(
      screen.getByText('competitionHeader.remote_button').closest('button')
    ).not.toHaveAttribute('aria-current');
  });

  it('sans gestionnaire : pas de bouton', () => {
    renderHeader();
    expect(screen.queryByText('competitionHeader.remote_button')).toBeNull();
  });
});

describe('CompetitionHeader - publication GREG dans le menu (#2471)', () => {
  const renderGreg = (gregAutoOn: boolean, onGregAutoChange?: (on: boolean) => void) =>
    renderMenu({ gregAutoOn, onGregAutoChange });

  it('case à cocher de menu, état lu par aria-checked, bascule au clic', () => {
    const onChange = vi.fn();
    renderGreg(false, onChange);
    const item = screen.getByRole('menuitemcheckbox', { name: /exportCenter.greg_auto_title/ });
    expect(item).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(item);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('activée : aria-checked vrai, clic la coupe', () => {
    const onChange = vi.fn();
    renderGreg(true, onChange);
    const item = screen.getByRole('menuitemcheckbox');
    expect(item).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(item);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('sans gestionnaire : pas d’entrée GREG', () => {
    renderGreg(false);
    expect(screen.queryByRole('menuitemcheckbox')).toBeNull();
  });

  it('poste client (#2721) : entrée inactive avec sa raison, OFF, clic sans effet', () => {
    const onChange = vi.fn();
    renderMenu({ gregAutoOn: true, onGregAutoChange: onChange, publishOnServerOnly: true });
    const item = screen.getByRole('menuitemcheckbox');
    expect(item).toHaveAttribute('aria-disabled', 'true');
    expect(item).toHaveAttribute('aria-checked', 'false');
    expect(item).toHaveTextContent('OFF');
    expect(item).toHaveAccessibleDescription('client.publish_on_server');
    fireEvent.click(item);
    expect(onChange).not.toHaveBeenCalled();
  });
});
