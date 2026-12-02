// @vitest-environment jsdom
/**
 * Sélecteur de modèle (docs/adr/0047, « Écran ») : badge « À valider » d'un modèle fédéral, qui
 * reste utilisable ; raison de la proposition ; badge Standard / Adaptée / Libre inchangé.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, string>) =>
      k === 'formulaTemplates.name_pools_only'
        ? 'Poules seules'
        : p?.value
          ? `${k}(${p.value})`
          : k,
  }),
}));

import { FormulaTemplatePicker, reasonsText } from './FormulaTemplatePicker';
import { providedTemplates } from '../../../shared/domain/formula/presets/bpmTemplates';
import { Category, Gender, Weapon } from '../../../shared/types';
import type { FormulaTemplate } from '../../../shared/domain/formula/formulaTemplate';
import type { TemplateReason } from '../../../shared/domain/formula/templateSelection';

const all = providedTemplates();
const fie = all.find(t => t.id === 'fie-2026-2027/ind-mixte-b-zone')!;
const std = all.find(t => t.id === 'bpm/E/SEN/ind/standard')!;
const reasons: TemplateReason[] = [
  { criterion: 'championship', value: 'Championnats de zone' },
  { criterion: 'domain', value: 'I' },
  { criterion: 'gender', value: Gender.FEMALE },
  { criterion: 'team', value: false },
  { criterion: 'category', value: Category.SENIOR },
  { criterion: 'weapon', value: Weapon.EPEE },
];

const renderPicker = (selectedId: string, onSelect = vi.fn()) =>
  render(
    <FormulaTemplatePicker
      templates={[std, fie]}
      selectedId={selectedId}
      onSelect={onSelect}
      state="standard"
      deviations={[]}
      reasons={{ [fie.id]: reasons }}
    />
  );

describe('FormulaTemplatePicker : modèle fédéral (docs/adr/0047)', () => {
  it('modèle « à valider » : badge, raison et référence ; le badge Standard reste', () => {
    renderPicker(fie.id);
    expect(screen.getByTestId('formula-to-validate')).toHaveTextContent(
      'formulaTemplates.to_validate'
    );
    expect(screen.getByTestId('formula-state')).toHaveTextContent('formulaEditor.state_standard');
    const reason = screen.getByTestId('formula-reason');
    expect(reason).toHaveTextContent('formulaTemplates.reason_label');
    expect(reason).toHaveTextContent(
      'formulaTemplates.reason_championship(Championnats de zone) · formulaTemplates.reason_domain_I · formulaTemplates.reason_gender_F'
    );
    expect(reason).toHaveTextContent('o.89-o.94');
  });

  it('option de la liste marquée « à valider », modèle utilisable', () => {
    const onSelect = vi.fn();
    renderPicker(std.id, onSelect);
    expect(screen.queryByTestId('formula-to-validate')).toBeNull();
    openList();
    const option = screen.getByRole('option', { name: /mixte b/i });
    expect(option.textContent).toContain('formulaTemplates.to_validate');
    // Raisons de la proposition dans la liste
    expect(option).toHaveTextContent('formulaTemplates.reason_championship(Championnats de zone)');
    fireEvent.click(option);
    expect(onSelect).toHaveBeenCalledWith(fie);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('modèle « bpm » : ni badge « à valider » ni raison', () => {
    renderPicker(std.id);
    expect(screen.queryByTestId('formula-to-validate')).toBeNull();
    expect(screen.queryByTestId('formula-reason')).toBeNull();
  });

  it('raison en clair : catégorie, arme, type, validé, saison', () => {
    const t = (k: string, p?: Record<string, string | number>) =>
      p?.value ? `${k}(${p.value})` : k;
    expect(
      reasonsText(
        [
          { criterion: 'team', value: true },
          { criterion: 'category', value: Category.U17 },
          { criterion: 'weapon', value: Weapon.FOIL },
          { criterion: 'entries', min: 6 },
          { criterion: 'validated' },
          { criterion: 'season', value: '2026-2027' },
        ],
        t
      )
    ).toBe(
      'formulaTemplates.reason_team · categories.U17 · weapons.foil · formulaTemplates.reason_entries · formulaTemplates.reason_validated · formulaTemplates.reason_season(2026-2027)'
    );
  });
});

const personal: FormulaTemplate = {
  id: 'personal/mon-modele',
  source: 'personal',
  name: 'Mon modèle de ligue',
  body: std.body,
};
const pools = all.find(t => t.code === 'pools_only' && t.id.startsWith('bpm/E/SEN/ind'))!;

const input = () => screen.getByRole('combobox') as HTMLInputElement;
const openList = () => fireEvent.click(screen.getByTestId('formula-template-toggle'));
const optionNames = () => screen.queryAllByRole('option').map(o => o.getAttribute('data-value'));

const renderCombo = (extra: Partial<React.ComponentProps<typeof FormulaTemplatePicker>> = {}) => {
  const onSelect = vi.fn();
  const onSelectFree = vi.fn();
  render(
    <FormulaTemplatePicker
      templates={[std, pools, fie, personal]}
      selectedId={std.id}
      onSelect={onSelect}
      onSelectFree={onSelectFree}
      state="standard"
      deviations={[]}
      reasons={{ [fie.id]: reasons }}
      {...extra}
    />
  );
  return { onSelect, onSelectFree };
};

describe('FormulaTemplatePicker : un seul champ, recherche et liste déroulante', () => {
  it("fermé : le champ montre le nom du choix courant, sans liste ; pas d'ancien champ de recherche", () => {
    renderCombo();
    expect(input()).toHaveValue('formulaTemplates.name_standard');
    expect(input()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
  });

  it('chevron : toute la liste, groupes fournis puis personnels, « Libre » en tête', () => {
    renderCombo();
    openList();
    expect(input()).toHaveAttribute('aria-expanded', 'true');
    expect(input()).toHaveAttribute('aria-controls', screen.getByRole('listbox').id);
    expect(optionNames()).toEqual(['', std.id, pools.id, fie.id, personal.id]);
    expect(screen.getByText('formulaTemplates.provided')).toBeInTheDocument();
    expect(screen.getByText('formulaTemplates.personal')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /formulaTemplates.name_standard/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  it('taper « Poule » filtre la liste ; vider remet toute la liste', () => {
    renderCombo();
    // « Poules seules » d'abord, puis le modèle FIE dont la référence parle de poules (ordre reçu)
    fireEvent.change(input(), { target: { value: 'poule' } });
    expect(optionNames()).toEqual([pools.id, fie.id]);
    fireEvent.change(input(), { target: { value: 'Poules SEULES' } });
    expect(optionNames()).toEqual([pools.id]);
    fireEvent.change(input(), { target: { value: '' } });
    expect(optionNames()).toEqual(['', std.id, pools.id, fie.id, personal.id]);
  });

  it('le filtre porte aussi sur le nom saisi, la source, la saison et la référence, sans casse ni accents', () => {
    renderCombo();
    fireEvent.change(input(), { target: { value: 'MODELE LIGUE' } });
    expect(optionNames()).toEqual([personal.id]);
    fireEvent.change(input(), { target: { value: 'fie' } });
    expect(optionNames()).toEqual([fie.id]);
    fireEvent.change(input(), { target: { value: fie.season! } });
    expect(optionNames()).toContain(fie.id);
    fireEvent.change(input(), { target: { value: 'o.89' } });
    expect(optionNames()).toEqual([fie.id]);
    fireEvent.change(input(), { target: { value: 'inexistant' } });
    expect(optionNames()).toEqual([]);
    expect(screen.getByText('formulaTemplates.none')).toBeInTheDocument();
  });

  it('clavier : flèche bas ouvre, ↑/↓ naviguent, Entrée choisit et ferme sur le nom', () => {
    const { onSelect } = renderCombo({ selectedId: std.id });
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    // Ouverture sur le choix courant, puis un cran vers le bas
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    expect(input()).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[2].id);
    fireEvent.keyDown(input(), { key: 'ArrowUp' });
    fireEvent.keyDown(input(), { key: 'ArrowUp' });
    expect(input()).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[0].id);
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(pools);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('taper puis Entrée choisit le premier résultat', () => {
    const { onSelect } = renderCombo();
    fireEvent.change(input(), { target: { value: 'poule' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(pools);
  });

  it('Entrée ne soumet jamais le formulaire englobant', () => {
    renderCombo();
    const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input().dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });

  it('Échap ferme et rend le nom du choix courant ; texte libre jamais validé', () => {
    const { onSelect, onSelectFree } = renderCombo();
    fireEvent.change(input(), { target: { value: 'texte libre' } });
    expect(input()).toHaveValue('texte libre');
    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(input()).toHaveValue('formulaTemplates.name_standard');
    expect(onSelect).not.toHaveBeenCalled();
    expect(onSelectFree).not.toHaveBeenCalled();
  });

  it('Entrée sans résultat : rien n’est choisi', () => {
    const { onSelect, onSelectFree } = renderCombo();
    fireEvent.change(input(), { target: { value: 'zzz' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(onSelect).not.toHaveBeenCalled();
    expect(onSelectFree).not.toHaveBeenCalled();
  });

  it('Tab et clic hors du champ ferment la liste', () => {
    renderCombo();
    openList();
    fireEvent.keyDown(input(), { key: 'Tab' });
    expect(screen.queryByRole('listbox')).toBeNull();
    openList();
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.blur(input(), { relatedTarget: document.body });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(input()).toHaveValue('formulaTemplates.name_standard');
  });

  it('le chevron referme une liste ouverte', () => {
    renderCombo();
    openList();
    openList();
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('« Libre » sélectionnable', () => {
    const { onSelectFree, onSelect } = renderCombo();
    openList();
    fireEvent.click(screen.getByRole('option', { name: 'formulaTemplates.state_free' }));
    expect(onSelectFree).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('sans modèle choisi : le champ montre « Libre », option « Libre » marquée choisie', () => {
    renderCombo({ selectedId: null, state: 'free' });
    expect(input()).toHaveValue('formulaTemplates.state_free');
    openList();
    expect(screen.getByRole('option', { name: 'formulaTemplates.state_free' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByTestId('formula-state')).toHaveTextContent('formulaTemplates.state_free');
  });

  it('modèle choisi sans onSelectFree : pas d’option « Libre »', () => {
    renderCombo({ onSelectFree: undefined });
    openList();
    expect(optionNames()).toEqual([std.id, pools.id, fie.id, personal.id]);
  });

  it('badge « À valider » et raisons de la proposition visibles dans la liste', () => {
    renderCombo();
    openList();
    const option = screen.getByRole('option', { name: /mixte b/i });
    expect(option).toHaveTextContent('formulaTemplates.to_validate');
    expect(option).toHaveTextContent(
      'formulaTemplates.reason_championship(Championnats de zone) · formulaTemplates.reason_domain_I · formulaTemplates.reason_gender_F'
    );
    // Un modèle sans raison ni validation : ni badge ni raison
    const plain = screen.getByRole('option', { name: /formulaTemplates.name_standard/ });
    expect(plain).not.toHaveTextContent('formulaTemplates.to_validate');
  });
});
