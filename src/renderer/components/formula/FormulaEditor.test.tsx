// @vitest-environment jsdom
/**
 * Interface unique de la formule (#2013 étape B1, docs/adr/0032) : frise, « ＋ », création
 * repliée, Organisation ▸ Formule.
 */

import { rapieresFormula } from '../../../shared/domain/formula/rapieresFormula';
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React, { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('../../hooks/useFormulaPreview', () => ({ useFormulaPreview: () => true }));
// Mode expert de l'éditeur (ADR-0041) : préférence du poste, allumée par défaut dans ces tests
const prefs = vi.hoisted(() => ({ expert: true, saved: [] as boolean[] }));
vi.mock('../../hooks/useFormulaExpert', async () => {
  const { useState } = await import('react');
  return {
    useFormulaExpert: () => {
      const [expert, setLocal] = useState(prefs.expert);
      return {
        expert,
        setExpert: (v: boolean) => {
          prefs.saved.push(v);
          setLocal(v);
        },
      };
    },
  };
});

import { FormulaEditor } from './FormulaEditor';
import { WikiHelpProvider } from '../../contexts/WikiHelpContext';
import { formulaSettingsUpdate } from './CompetitionFormulaModal';
import NewCompetitionModal from '../NewCompetitionModal';
import { Category, CompetitionSettings, Gender, Weapon } from '../../../shared/types';
import {
  formulaOf,
  phaseSettings,
  type FormulaV2,
  type SplitPhase,
} from '../../../shared/domain/formula/formulaV2';
import { formulaNeedsExpert } from '../../../shared/domain/formula/formulaExpert';
import { createDefaultCustomFormula } from '../../../shared/utils/tournamentTemplates';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';

let last: FormulaV2 | null = null;
const Harness: React.FC<{ weapon: Weapon }> = ({ weapon }) => {
  const [formula, setFormula] = useState<FormulaV2>(() =>
    formulaOf({
      weapon,
      category: Category.SENIOR,
      settings:
        weapon === Weapon.CUSTOM
          ? { customFormula: createDefaultCustomFormula() }
          : (buildDefaultCompetitionSettings({
              weapon,
              category: Category.SENIOR,
            }) as CompetitionSettings),
    })
  );
  last = formula;
  return (
    <FormulaEditor
      weapon={weapon}
      category={Category.SENIOR}
      formula={formula}
      onChange={setFormula}
    />
  );
};

describe('FormulaEditor (formule v2)', () => {
  it('frise : appel, poules, tableau, classement ; pas de « + Classement »', () => {
    render(<Harness weapon={Weapon.EPEE} />);
    expect(screen.getByTestId('formula-step-pool-0')).toBeInTheDocument();
    expect(screen.getByTestId('formula-step-tableau')).toBeInTheDocument();
    expect(screen.getByText('properties.phase_final_ranking')).toBeInTheDocument();
    expect(screen.queryByText('formulaBuilder.cls_btn')).toBeNull();
    expect(screen.queryByText('properties.add_pool_round')).toBeNull();
    // Rien après le tableau : pas de « ＋ » en fin de frise
    expect(screen.queryByTestId('formula-plus-2')).toBeNull();
  });

  it('pistes par poule (poule dédoublée, docs/adr/0074 §1) : 1 retire le réglage, borné par la taille', () => {
    render(<Harness weapon={Weapon.EPEE} />);
    fireEvent.click(screen.getByTestId('formula-step-pool-0'));
    const field = document.getElementById('pool-0-strips')!;
    expect(field).toHaveValue(1);
    fireEvent.change(field, { target: { value: '2' } });
    expect(phaseSettings(last!, { kind: 'pool', round: 0 }).stripsPerPool).toBe(2);
    fireEvent.change(field, { target: { value: '9' } });
    const max = Math.max(
      1,
      Math.min(4, Math.floor(phaseSettings(last!, { kind: 'pool', round: 0 }).sizeMin / 2))
    );
    expect(phaseSettings(last!, { kind: 'pool', round: 0 }).stripsPerPool).toBe(max);
    fireEvent.change(field, { target: { value: '1' } });
    expect(phaseSettings(last!, { kind: 'pool', round: 0 }).stripsPerPool).toBeUndefined();
  });

  it('simulation : effectif modifiable', () => {
    render(<Harness weapon={Weapon.EPEE} />);
    expect(screen.getByTestId('formula-simulation')).toHaveTextContent('formulaSim.title');
    fireEvent.change(screen.getByLabelText('formulaEditor.sim_fencers'), {
      target: { value: '48' },
    });
    expect(screen.getByLabelText('formulaEditor.sim_fencers')).toHaveValue(48);
  });

  it('« ＋ » insère un tour ; le tour 2 se règle seul (touches, répartition)', () => {
    render(<Harness weapon={Weapon.EPEE} />);
    fireEvent.click(screen.getByTestId('formula-plus-1'));
    expect(screen.queryByTestId('formula-add-tableau-1')).toBeNull();
    fireEvent.click(screen.getByTestId('formula-add-pool-1'));
    expect(screen.getByTestId('formula-step-pool-1')).toBeInTheDocument();
    fireEvent.change(document.getElementById('pool-1-score')!, { target: { value: '4' } });
    fireEvent.change(document.getElementById('pool-1-seeding')!, {
      target: { value: 'cumulative' },
    });
    expect(phaseSettings(last!, { kind: 'pool', round: 0 }).maxScore).toBe(5);
    expect(phaseSettings(last!, { kind: 'pool', round: 1 })).toMatchObject({
      maxScore: 4,
      seeding: 'cumulative',
    });
    // Le tour 1 n'a pas de réglage de répartition (rien avant lui)
    fireEvent.click(screen.getByTestId('formula-step-pool-0'));
    expect(document.getElementById('pool-0-seeding')).toBeNull();
  });

  it('classement du tour 2 par cumul : réglé sur le tour 2, retiré par « tour seul » (#2735)', () => {
    render(<Harness weapon={Weapon.EPEE} />);
    fireEvent.click(screen.getByTestId('formula-plus-1'));
    fireEvent.click(screen.getByTestId('formula-add-pool-1'));
    fireEvent.change(document.getElementById('pool-1-ranking')!, {
      target: { value: 'cumulative' },
    });
    expect(phaseSettings(last!, { kind: 'pool', round: 1 }).ranking).toBe('cumulative');
    fireEvent.change(document.getElementById('pool-1-ranking')!, { target: { value: 'round' } });
    expect(phaseSettings(last!, { kind: 'pool', round: 1 }).ranking).toBeUndefined();
    // Le tour 1 n'a pas de réglage de classement (rien à cumuler)
    fireEvent.click(screen.getByTestId('formula-step-pool-0'));
    expect(document.getElementById('pool-0-ranking')).toBeNull();
  });

  it('retirer le tableau rend le « ＋ » de fin de frise', () => {
    render(<Harness weapon={Weapon.EPEE} />);
    fireEvent.click(screen.getByTestId('formula-remove-tableau'));
    expect(screen.queryByTestId('formula-step-tableau')).toBeNull();
    fireEvent.click(screen.getByTestId('formula-plus-1'));
    fireEvent.click(screen.getByTestId('formula-add-tableau-1'));
    expect(screen.getByTestId('formula-step-tableau')).toBeInTheDocument();
  });

  it('dernier tour avant le tableau (épée) : qualification complète (#2013 R1)', () => {
    render(<Harness weapon={Weapon.EPEE} />);
    expect(screen.getByText('formulaPhase.advancement')).toBeInTheDocument();
    expect(screen.getByText('advancement.mode_percentage')).toBeInTheDocument();
  });

  it('tableau arrêté à N : un tour de poules s’ajoute après le tableau (ADR-0037)', () => {
    render(<Harness weapon={Weapon.EPEE} />);
    fireEvent.click(screen.getByTestId('formula-step-tableau'));
    fireEvent.change(screen.getByLabelText('formulaEditor.stop_at'), { target: { value: '8' } });
    expect(last?.phases.map(p => p.kind)).toEqual(['pool', 'tableau', 'pool']);
    expect(screen.getByTestId('formula-step-pool-1')).toBeInTheDocument();
    // Jusqu'à la finale : le tour d'après disparaît
    fireEvent.change(screen.getByLabelText('formulaEditor.stop_at'), { target: { value: '0' } });
    expect(last?.phases.map(p => p.kind)).toEqual(['pool', 'tableau']);
  });

  it('scission (ADR-0039) : ajoutée par le « ＋ » après les poules, panneau des branches', () => {
    render(<Harness weapon={Weapon.EPEE} />);
    fireEvent.click(screen.getByTestId('formula-remove-tableau'));
    fireEvent.click(screen.getByTestId('formula-plus-1'));
    fireEvent.click(screen.getByTestId('formula-add-split-1'));
    expect(last?.phases.map(p => p.kind)).toEqual(['pool', 'split']);
    expect(screen.getByTestId('formula-split')).toBeInTheDocument();
    // Critères : sexe, catégorie, rang, manuelle (étape E3)
    const criterion = screen.getByLabelText('formulaEditor.split_criterion');
    expect([...criterion.querySelectorAll('option')].map(o => o.value)).toEqual([
      'gender',
      'category',
      'rank',
      'manual',
    ]);
    // Rang : part de la branche A, la dernière prend le reste
    fireEvent.change(screen.getByTestId('split-take-0'), { target: { value: '4' } });
    expect(screen.getByText('formulaEditor.split_rest')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('split-take-mode-0'), {
      target: { value: 'percentage' },
    });
    fireEvent.change(screen.getByTestId('split-take-0'), { target: { value: '25' } });
    const split = () => last!.phases.find(p => p.kind === 'split') as SplitPhase;
    expect(split().branches.map(b => b.take)).toEqual([
      { mode: 'percentage', percentage: 25 },
      undefined,
    ]);
    // Libellé et modèle de branche
    fireEvent.change(
      screen.getByLabelText('formulaEditor.split_label', { selector: '#split-label-1' }),
      {
        target: { value: 'N2' },
      }
    );
    fireEvent.change(document.getElementById('split-preset-1')!, {
      target: { value: 'pools_tableau' },
    });
    expect(split().branches[1].label).toBe('N2');
    expect(split().branches[1].phases.map(p => p.kind)).toEqual(['pool', 'tableau']);
    expect(screen.queryByTestId('split-issues')).toBeNull();
    // Simulation : la scission apparaît, effectif par branche (25 % puis le reste)
    const sim = screen.getByTestId('sim-split');
    expect(sim).toHaveTextContent('formulaSim.split');
    expect(sim.querySelectorAll('.sim-phase-detail')).toHaveLength(2);
  });

  it('scission : sexe, catégories, ajout et retrait de branche, problèmes affichés', () => {
    render(<Harness weapon={Weapon.EPEE} />);
    fireEvent.click(screen.getByTestId('formula-remove-tableau'));
    fireEvent.click(screen.getByTestId('formula-plus-1'));
    fireEvent.click(screen.getByTestId('formula-add-split-1'));
    const split = () => last!.phases.find(p => p.kind === 'split') as SplitPhase;
    fireEvent.change(screen.getByLabelText('formulaEditor.split_criterion'), {
      target: { value: 'gender' },
    });
    expect(split().branches.map(b => b.gender)).toEqual([Gender.MALE, Gender.FEMALE]);
    fireEvent.change(screen.getByLabelText('formulaEditor.split_criterion'), {
      target: { value: 'category' },
    });
    // Catégories à cocher : tant qu'une branche n'en a pas, le problème s'affiche
    expect(screen.getByTestId('split-issues')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('split-category-0-V1'));
    fireEvent.click(screen.getByTestId('split-category-1-V2'));
    fireEvent.click(screen.getByTestId('split-category-1-V3'));
    expect(split().branches.map(b => b.categories)).toEqual([
      [Category.V1],
      [Category.V2, Category.V3],
    ]);
    expect(screen.queryByTestId('split-issues')).toBeNull();
    // Deux branches au moins : pas de retrait ; une troisième se retire
    expect(screen.queryByTestId('split-remove-0')).toBeNull();
    fireEvent.click(screen.getByTestId('split-add-branch'));
    expect(split().branches).toHaveLength(3);
    fireEvent.click(screen.getByTestId('split-remove-2'));
    expect(split().branches).toHaveLength(2);
  });

  it('scission manuelle (étape E3) : critère, libellés et modèles éditables', () => {
    render(<Harness weapon={Weapon.EPEE} />);
    fireEvent.click(screen.getByTestId('formula-remove-tableau'));
    fireEvent.click(screen.getByTestId('formula-plus-1'));
    fireEvent.click(screen.getByTestId('formula-add-split-1'));
    const split = () => last!.phases.find(p => p.kind === 'split') as SplitPhase;
    const criterion = screen.getByLabelText('formulaEditor.split_criterion');
    expect(criterion).not.toBeDisabled();
    fireEvent.change(criterion, { target: { value: 'manual' } });
    expect(split().criterion).toBe('manual');
    expect(screen.getByTestId('split-manual-hint')).toBeInTheDocument();
    expect(split().branches.some(b => b.take)).toBe(false);
    fireEvent.change(document.getElementById('split-label-0')!, { target: { value: 'N1' } });
    fireEvent.change(document.getElementById('split-preset-1')!, {
      target: { value: 'pools_tableau' },
    });
    expect(split().branches.map(b => [b.label, b.phases.map(p => p.kind)])).toEqual([
      ['N1', ['tableau']],
      ['Tableau B', ['pool', 'tableau']],
    ]);
    // Ni sexe ni case « rester dans l'épreuve » en manuelle
    expect(screen.queryByTestId('split-stay')).toBeNull();
    fireEvent.click(screen.getByTestId('split-add-branch'));
    expect(split().branches).toHaveLength(3);
    expect(screen.queryByTestId('split-issues')).toBeNull();
  });

  it('scission par sexe : « Rester dans l’épreuve » pour toute la scission, jamais une branche', () => {
    render(<Harness weapon={Weapon.EPEE} />);
    fireEvent.click(screen.getByTestId('formula-remove-tableau'));
    fireEvent.click(screen.getByTestId('formula-plus-1'));
    fireEvent.click(screen.getByTestId('formula-add-split-1'));
    const split = () => last!.phases.find(p => p.kind === 'split') as SplitPhase;
    expect(screen.queryByTestId('split-stay')).toBeNull();
    fireEvent.change(screen.getByLabelText('formulaEditor.split_criterion'), {
      target: { value: 'gender' },
    });
    // Une seule case, pour les deux branches
    expect(screen.queryByTestId('split-stay-0')).toBeNull();
    fireEvent.click(screen.getByTestId('split-stay'));
    expect(split().branches.map(b => !!b.stayInCompetition)).toEqual([true, true]);
    expect(screen.queryByTestId('split-issues')).toBeNull();
    // Branches restées : leur tableau se règle dans l'éditeur
    expect(screen.getByTestId('split-kept-tableau')).toBeInTheDocument();
    // Modèle « Poules puis tableau » sur une branche : la case disparaît, toutes partent en fille
    fireEvent.change(document.getElementById('split-preset-0')!, {
      target: { value: 'pools_tableau' },
    });
    expect(screen.queryByTestId('split-stay')).toBeNull();
    expect(split().branches.some(b => b.stayInCompetition)).toBe(false);
    // Retour au tableau, case cochée, puis troisième branche : plus de forme couplée
    fireEvent.change(document.getElementById('split-preset-0')!, { target: { value: 'tableau' } });
    fireEvent.click(screen.getByTestId('split-stay'));
    fireEvent.click(screen.getByTestId('split-add-branch'));
    expect(screen.queryByTestId('split-stay')).toBeNull();
    expect(split().branches.some(b => b.stayInCompetition)).toBe(false);
    // Décochée : toutes les branches partent
    fireEvent.click(screen.getByTestId('split-remove-2'));
    fireEvent.click(screen.getByTestId('split-stay'));
    fireEvent.click(screen.getByTestId('split-stay'));
    expect(split().branches.some(b => b.stayInCompetition)).toBe(false);
    // Critère rang : plus de branche restée
    fireEvent.click(screen.getByTestId('split-stay'));
    fireEvent.change(screen.getByLabelText('formulaEditor.split_criterion'), {
      target: { value: 'rank' },
    });
    expect(split().branches.some(b => b.stayInCompetition)).toBe(false);
  });

  it('compétition couplée : scission par sexe restée, tableau réglé pour les deux branches', () => {
    render(<Harness weapon={Weapon.EPEE} />);
    fireEvent.click(screen.getByText('properties.formula_general'));
    fireEvent.change(document.getElementById('formula-editor-coupled')!, {
      target: { value: 'gender' },
    });
    const split = () => last!.phases.find(p => p.kind === 'split') as SplitPhase;
    expect(split().branches.map(b => [b.label, b.stayInCompetition])).toEqual([
      ['Hommes', true],
      ['Dames', true],
    ]);
    fireEvent.click(screen.getByTestId('formula-step-split'));
    expect(screen.getByTestId('split-stay')).toBeChecked();
    fireEvent.change(screen.getByLabelText('properties.table_max_score'), {
      target: { value: '10' },
    });
    expect(split().branches.map(b => (b.phases[0] as { maxScore: number }).maxScore)).toEqual([
      10, 10,
    ]);
    fireEvent.change(document.getElementById('formula-editor-coupled')!, {
      target: { value: '' },
    });
    expect(last!.phases.map(p => p.kind)).toEqual(['pool', 'tableau']);
    expect(phaseSettings(last!, { kind: 'tableau' })?.maxScore).toBe(10);
  });

  it('arme « Autre » : règles, barème, qualification complète', () => {
    render(<Harness weapon={Weapon.CUSTOM} />);
    expect(screen.getByLabelText('formula.rule_set')).toBeInTheDocument();
    expect(screen.getByText('formulaPhase.advancement')).toBeInTheDocument();
    expect(screen.getAllByText('formulaPhase.scoring').length).toBeGreaterThan(0);
    expect(screen.getAllByText('properties.phase_final_ranking')).toHaveLength(1);
  });
});

describe('Organisation ▸ Formule : réglages affichés après enregistrement', () => {
  it('formule v2 et réglages plats du 1er tour', () => {
    const settings = buildDefaultCompetitionSettings({
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
    }) as CompetitionSettings;
    const f = formulaOf({ weapon: Weapon.EPEE, category: Category.SENIOR, settings });
    const out = formulaSettingsUpdate({ weapon: Weapon.EPEE, settings }, f);
    expect(out.formula).toBe(f);
    expect(out.poolRounds).toBe(1);
    expect(out.defaultTableMaxScore).toBe(15);
  });
});

/** Ouvre la liste du sélecteur de modèle et choisit l'entrée d'identifiant `id` ('' : « Libre ») */
const pickTemplate = (id: string) => {
  fireEvent.click(screen.getByTestId('formula-template-toggle'));
  fireEvent.click(document.querySelector(`[role="option"][data-value="${id}"]`)!);
};

describe('Création : formule repliée (aperçu)', () => {
  const setup = () => {
    const onCreate = vi.fn();
    const { container } = render(<NewCompetitionModal onCreate={onCreate} onClose={vi.fn()} />);
    return { onCreate, submit: () => fireEvent.submit(container.querySelector('form')!) };
  };

  it('« À la carte » devient « Autre »', () => {
    setup();
    expect(screen.getByRole('option', { name: 'weapons.other' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'newCompetition.custom' })).toBeNull();
  });

  it('sans personnaliser : mêmes réglages qu’aujourd’hui, plus l’origine standard', () => {
    const { onCreate, submit } = setup();
    expect(screen.getByTestId('formula-state')).toHaveTextContent('formulaEditor.state_standard');
    expect(screen.getByTestId('formula-template-select')).toHaveAttribute(
      'data-value',
      'bpm/E/SEN/ind/standard'
    );
    submit();
    const expected = buildDefaultCompetitionSettings({
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
    });
    expect(onCreate.mock.calls[0][0].settings).toEqual({
      ...expected,
      formulaOrigin: { templateId: 'bpm/E/SEN/ind/standard' },
    });
  });

  it('changer de catégorie présélectionne le standard de la nouvelle catégorie', () => {
    setup();
    fireEvent.change(document.getElementById('new-competition-category')!, {
      target: { value: Category.U13 },
    });
    expect(screen.getByTestId('formula-template-select')).toHaveAttribute(
      'data-value',
      'bpm/E/U13/ind/standard'
    );
    expect(screen.getByTestId('formula-summary')).toHaveTextContent('formulaEditor.summary_pools');
  });

  it('choisir un autre modèle fourni : appliqué et enregistré avec son origine', () => {
    const { onCreate, submit } = setup();
    pickTemplate('bpm/E/SEN/ind/two_rounds');
    expect(screen.getByTestId('formula-state')).toHaveTextContent('formulaEditor.state_standard');
    submit();
    const settings = onCreate.mock.calls[0][0].settings;
    expect(settings.poolRounds).toBe(2);
    expect(settings.formulaOrigin).toEqual({ templateId: 'bpm/E/SEN/ind/two_rounds' });
  });

  it('arme « Autre » : le modèle Tournoi des rapières est une formule en briques, sans mode spécial', () => {
    const { onCreate, submit } = setup();
    fireEvent.change(document.getElementById('new-competition-weapon')!, {
      target: { value: Weapon.CUSTOM },
    });
    pickTemplate('bpm/C/rapieres');
    submit();
    const settings = onCreate.mock.calls[0][0].settings;
    expect(settings.specialMode).toBeUndefined();
    expect(settings.formulaOrigin).toEqual({ templateId: 'bpm/C/rapieres' });
    // Briques (docs/adr/0043, F4e) : tour en vagues par niveau, binômes, filtres, départage
    expect(settings.formula.phases[0]).toMatchObject({
      boutOrder: 'waves',
      distribution: 'byLevel',
    });
    expect(settings.formula.general).toMatchObject({
      entry: { kind: 'team', size: 2 },
      rankingFilters: ['category', 'gender', 'level', 'handicap'],
      tieBreakByVictory: true,
    });
    expect(settings.poolBoutOrder).toBe('waves');
  });

  it('personnalisée : le tour ajouté est enregistré', () => {
    const { onCreate, submit } = setup();
    fireEvent.click(screen.getByTestId('formula-plus-1'));
    fireEvent.click(screen.getByTestId('formula-add-pool-1'));
    expect(screen.getByTestId('formula-state')).toHaveTextContent('formulaTemplates.state_adapted');
    submit();
    const settings = onCreate.mock.calls[0][0].settings;
    expect(settings.poolRounds).toBe(2);
    expect(settings.hasDirectElimination).toBe(true);
  });

  it('« Revenir au modèle » annule la personnalisation', () => {
    const { onCreate, submit } = setup();
    fireEvent.click(screen.getByTestId('formula-plus-1'));
    fireEvent.click(screen.getByTestId('formula-add-pool-1'));
    fireEvent.click(screen.getByText('formulaTemplates.reset'));
    submit();
    expect(onCreate.mock.calls[0][0].settings.poolRounds).toBe(1);
  });

  it('arme « Autre » : formule enregistrée sans « Classement final »', () => {
    const { onCreate, submit } = setup();
    fireEvent.change(document.getElementById('new-competition-weapon')!, {
      target: { value: Weapon.CUSTOM },
    });
    submit();
    const settings = onCreate.mock.calls[0][0].settings;
    expect(settings.customFormula.phases.map((p: { type: string }) => p.type)).toEqual([
      'pool_round',
      'direct_elimination',
    ]);
  });
});

describe('FormulaEditor : qualification « têtes de poule, puis suivants » (docs/adr/0043, F4b)', () => {
  const select = (container: HTMLElement) =>
    container.querySelector<HTMLSelectElement>('.advancement-mode-select')!;
  const options = (container: HTMLElement) =>
    Array.from(select(container).options).map(o => o.value);

  /** Éditeur d'une épreuve ; `rapieres` : formule des rapières (arme « Autre », briques) */
  const Editor: React.FC<{ weapon: Weapon; rapieres?: boolean }> = ({ weapon, rapieres }) => {
    const [formula, setFormula] = useState<FormulaV2>(() =>
      rapieres
        ? rapieresFormula()
        : formulaOf({
            weapon,
            category: Category.SENIOR,
            settings:
              weapon === Weapon.CUSTOM
                ? { customFormula: createDefaultCustomFormula() }
                : (buildDefaultCompetitionSettings({
                    weapon,
                    category: Category.SENIOR,
                  }) as CompetitionSettings),
          })
    );
    last = formula;
    return (
      <FormulaEditor
        weapon={weapon}
        category={Category.SENIOR}
        formula={formula}
        onChange={setFormula}
      />
    );
  };

  it('mode expert : option proposée avant un tableau, 4 qualifiés par défaut', () => {
    prefs.expert = true;
    const { container } = render(<Editor weapon={Weapon.EPEE} />);
    expect(options(container)).toContain('pool_heads');
    fireEvent.change(select(container), { target: { value: 'pool_heads' } });
    expect(phaseSettings(last!, { kind: 'pool', round: 0 }).qualification).toEqual({
      mode: 'pool_heads',
      count: 4,
    });
    expect(screen.getByTestId('advancement-count')).toHaveValue(4);
    fireEvent.change(screen.getByTestId('advancement-count'), { target: { value: '8' } });
    expect(phaseSettings(last!, { kind: 'pool', round: 0 }).qualification.count).toBe(8);
  });

  it('niveau simple : option absente (réglage expert)', () => {
    prefs.expert = false;
    const { container } = render(<Editor weapon={Weapon.EPEE} />);
    expect(options(container)).not.toContain('pool_heads');
    prefs.expert = true;
  });

  it('formule des rapières : briques expertes, mode expert rallumé ; tous qualifiés ou têtes de poule (ADR-0043)', () => {
    prefs.expert = false;
    const { container } = render(<Editor weapon={Weapon.CUSTOM} rapieres />);
    expect(screen.getByTestId('formula-expert-toggle')).toBeChecked();
    expect(screen.getByTestId('formula-expert-toggle')).toBeDisabled();
    expect(options(container)).toEqual(expect.arrayContaining(['all', 'pool_heads']));
    expect(select(container)).not.toBeDisabled();
    // Départage par la victoire : réglage général de l'arme « Autre »
    expect(screen.getByTestId('formula-editor-tie-break')).toBeChecked();
    fireEvent.click(screen.getByTestId('formula-editor-tie-break'));
    expect(last!.general.tieBreakByVictory).toBeUndefined();
    prefs.expert = true;
  });
});

describe('FormulaEditor : entrée en équipes et répartition par niveau (docs/adr/0043, F4c)', () => {
  const Editor: React.FC = () => {
    const [formula, setFormula] = useState<FormulaV2>(() =>
      formulaOf({
        weapon: Weapon.EPEE,
        category: Category.SENIOR,
        settings: buildDefaultCompetitionSettings({
          weapon: Weapon.EPEE,
          category: Category.SENIOR,
        }) as CompetitionSettings,
      })
    );
    last = formula;
    return (
      <FormulaEditor
        weapon={Weapon.EPEE}
        category={Category.SENIOR}
        formula={formula}
        onChange={setFormula}
      />
    );
  };

  it('entrée individuelle par défaut ; équipes de 2 avec les libellés par défaut', () => {
    prefs.expert = true;
    render(<Editor />);
    const kind = screen.getByLabelText('formulaEditor.entry');
    expect(kind).toHaveValue('individual');
    expect(last!.general.entry).toBeUndefined();
    fireEvent.change(kind, { target: { value: 'team' } });
    expect(last!.general.entry).toEqual({
      kind: 'team',
      size: 2,
      levels: ['beginner', 'intermediate', 'expert'],
    });
    expect(formulaNeedsExpert(last!)).toBe(true);
  });

  it('libellés des niveaux modifiables ; retour à l’individuelle retire le réglage', () => {
    prefs.expert = true;
    render(<Editor />);
    fireEvent.change(screen.getByLabelText('formulaEditor.entry'), { target: { value: 'team' } });
    fireEvent.change(screen.getByLabelText('formulaEditor.entry_levels'), {
      target: { value: 'Loisir, Compétition' },
    });
    expect(last!.general.entry).toEqual({
      kind: 'team',
      size: 2,
      levels: ['Loisir', 'Compétition'],
    });
    fireEvent.change(screen.getByLabelText('formulaEditor.entry'), {
      target: { value: 'individual' },
    });
    expect(last!.general.entry).toBeUndefined();
    expect('entry' in last!.general).toBe(false);
  });

  it('répartition : serpentin par défaut, par niveau réglable (réglage expert)', () => {
    prefs.expert = true;
    const { container } = render(<Editor />);
    const distribution = container.querySelector<HTMLSelectElement>('select[id$="-distribution"]')!;
    expect(distribution).toHaveValue('serpentine');
    fireEvent.change(distribution, { target: { value: 'byLevel' } });
    expect(phaseSettings(last!, { kind: 'pool', round: 0 }).distribution).toBe('byLevel');
    expect(formulaNeedsExpert(last!)).toBe(true);
    fireEvent.change(distribution, { target: { value: 'serpentine' } });
    expect(phaseSettings(last!, { kind: 'pool', round: 0 }).distribution).toBeUndefined();
  });

  it('niveau simple : ni entrée en équipes ni répartition', () => {
    prefs.expert = false;
    const { container } = render(<Editor />);
    expect(screen.queryByLabelText('formulaEditor.entry')).toBeNull();
    expect(container.querySelector('select[id$="-distribution"]')).toBeNull();
    prefs.expert = true;
  });
});

describe('FormulaEditor : filtres du classement final (docs/adr/0043, F4d)', () => {
  const Editor: React.FC<{ gender?: Gender }> = ({ gender }) => {
    const [formula, setFormula] = useState<FormulaV2>(() =>
      formulaOf({
        weapon: Weapon.EPEE,
        category: Category.SENIOR,
        settings: buildDefaultCompetitionSettings({
          weapon: Weapon.EPEE,
          category: Category.SENIOR,
        }) as CompetitionSettings,
      })
    );
    last = formula;
    return (
      <FormulaEditor
        weapon={Weapon.EPEE}
        category={Category.SENIOR}
        gender={gender}
        formula={formula}
        onChange={setFormula}
      />
    );
  };

  it('aucun filtre par défaut ; critères cochés dans l’ordre canonique (réglage expert)', () => {
    prefs.expert = true;
    render(<Editor />);
    const box = (key: string) => screen.getByLabelText(`rankingFilters.${key}`);
    expect(last!.general.rankingFilters).toBeUndefined();
    expect(formulaNeedsExpert(last!)).toBe(false);
    fireEvent.click(box('handicap'));
    fireEvent.click(box('category'));
    expect(last!.general.rankingFilters).toEqual(['category', 'handicap']);
    expect(formulaNeedsExpert(last!)).toBe(true);
    expect(box('category')).toBeChecked();
    expect(box('gender')).not.toBeChecked();
  });

  it('tout décocher retire le réglage', () => {
    prefs.expert = true;
    render(<Editor />);
    fireEvent.click(screen.getByLabelText('rankingFilters.level'));
    expect(last!.general.rankingFilters).toEqual(['level']);
    fireEvent.click(screen.getByLabelText('rankingFilters.level'));
    expect(last!.general.rankingFilters).toBeUndefined();
    expect('rankingFilters' in last!.general).toBe(false);
  });

  it('niveau simple : pas de filtres du classement', () => {
    prefs.expert = false;
    render(<Editor />);
    expect(screen.queryByLabelText('rankingFilters.category')).toBeNull();
    expect(screen.queryByTestId('formula-editor-ranking-filters')).toBeNull();
    prefs.expert = true;
  });

  it('niveau simple, épreuve mixte : le filtre sexe seul, sans rallumer le mode expert', () => {
    prefs.expert = false;
    render(<Editor gender={Gender.MIXED} />);
    expect(screen.queryByLabelText('rankingFilters.category')).toBeNull();
    fireEvent.click(screen.getByLabelText('rankingFilters.gender'));
    expect(last!.general.rankingFilters).toEqual(['gender']);
    expect(formulaNeedsExpert(last!)).toBe(false);
    // Toujours au niveau simple : les autres critères restent cachés
    expect(screen.queryByLabelText('rankingFilters.category')).toBeNull();
    fireEvent.click(screen.getByLabelText('rankingFilters.gender'));
    expect('rankingFilters' in last!.general).toBe(false);
    prefs.expert = true;
  });

  it('niveau simple, épreuve non mixte : pas de filtre sexe', () => {
    prefs.expert = false;
    render(<Editor gender={Gender.FEMALE} />);
    expect(screen.queryByTestId('formula-editor-ranking-filters')).toBeNull();
    prefs.expert = true;
  });
});

describe('FormulaEditor : aide intégrée (#2013 F5)', () => {
  const withHelp = (open: (t: { article: string; anchor?: string }) => void) =>
    render(
      <WikiHelpProvider value={open}>
        <Harness weapon={Weapon.EPEE} />
      </WikiHelpProvider>
    );

  it('un « ? » par phase affichée, vers la section de sa brique', () => {
    const open = vi.fn();
    withHelp(open);
    fireEvent.click(screen.getByTestId('formula-help-pools'));
    expect(open).toHaveBeenLastCalledWith({ article: 'formula-bricks', anchor: 'pools' });
    fireEvent.click(screen.getByTestId('formula-step-tableau'));
    fireEvent.click(screen.getByTestId('formula-help-tableau'));
    expect(open).toHaveBeenLastCalledWith({ article: 'formula-bricks', anchor: 'tableau' });
    // Un seul lien de brique à la fois : celui de la phase sélectionnée
    expect(screen.queryByTestId('formula-help-pools')).toBeNull();
  });

  it('tableau arrêté : la section du tableau arrêté', () => {
    const open = vi.fn();
    withHelp(open);
    fireEvent.click(screen.getByTestId('formula-step-tableau'));
    fireEvent.change(document.getElementById('tableau-stop-at')!, { target: { value: '8' } });
    fireEvent.click(screen.getByTestId('formula-step-tableau'));
    fireEvent.click(screen.getByTestId('formula-help-stopped-tableau'));
    expect(open).toHaveBeenLastCalledWith({
      article: 'formula-bricks',
      anchor: 'stopped-tableau',
    });
  });

  it('mode expert : lien vers sa section ; sans fournisseur du wiki, aucun lien', () => {
    const open = vi.fn();
    const { unmount } = withHelp(open);
    fireEvent.click(screen.getByTestId('formula-help-expert'));
    expect(open).toHaveBeenLastCalledWith({ article: 'formula-bricks', anchor: 'expert' });
    unmount();
    render(<Harness weapon={Weapon.EPEE} />);
    expect(document.querySelector('.formula-help-link')).toBeNull();
  });
});

describe('FormulaEditor : poules de niveau par rang (docs/adr/0081)', () => {
  /** Deux tours de poules puis le tableau ; `fromSplit` : épreuve fille d'une scission */
  const Editor: React.FC<{ fromSplit?: boolean }> = ({ fromSplit }) => {
    const [formula, setFormula] = useState<FormulaV2>(() => {
      const f = formulaOf({
        weapon: Weapon.EPEE,
        category: Category.SENIOR,
        settings: buildDefaultCompetitionSettings({
          weapon: Weapon.EPEE,
          category: Category.SENIOR,
        }) as CompetitionSettings,
      });
      const first = f.phases[0];
      return { ...f, phases: [first, { ...first, id: 'second' }, ...f.phases.slice(1)] };
    });
    last = formula;
    return (
      <FormulaEditor
        weapon={Weapon.EPEE}
        category={Category.SENIOR}
        formula={formula}
        onChange={setFormula}
        fromSplit={fromSplit}
      />
    );
  };
  const select = (key: string) =>
    document.getElementById(`${key}-distribution`) as HTMLSelectElement;
  const values = (s: HTMLSelectElement) => [...s.options].map(o => o.value);

  it('option « par rang » au 2ᵉ tour seulement ; réglage expert ; retour au serpentin', () => {
    prefs.expert = true;
    render(<Editor />);
    fireEvent.click(screen.getByTestId('formula-step-pool-0'));
    expect(values(select('pool-0'))).toEqual(['serpentine', 'byLevel']);
    fireEvent.click(screen.getByTestId('formula-step-pool-1'));
    expect(values(select('pool-1'))).toEqual(['serpentine', 'byLevel', 'byRank']);
    fireEvent.change(select('pool-1'), { target: { value: 'byRank' } });
    expect(phaseSettings(last!, { kind: 'pool', round: 1 }).distribution).toBe('byRank');
    expect(phaseSettings(last!, { kind: 'pool', round: 0 }).distribution).toBeUndefined();
    expect(formulaNeedsExpert(last!)).toBe(true);
    fireEvent.change(select('pool-1'), { target: { value: 'serpentine' } });
    expect(phaseSettings(last!, { kind: 'pool', round: 1 }).distribution).toBeUndefined();
  });

  it('épreuve fille d’une scission : « par rang » au premier tour, sans remarque', () => {
    prefs.expert = true;
    render(<Editor fromSplit />);
    fireEvent.click(screen.getByTestId('formula-step-pool-0'));
    expect(values(select('pool-0'))).toEqual(['serpentine', 'byLevel', 'byRank']);
    fireEvent.change(select('pool-0'), { target: { value: 'byRank' } });
    expect(phaseSettings(last!, { kind: 'pool', round: 0 }).distribution).toBe('byRank');
    expect(screen.queryByText(/premier tour/)).toBeNull();
  });
});

describe('FormulaEditor : abandon d’un tireur issu d’une phase antérieure (docs/adr/0083)', () => {
  /** Deux tours de poules puis le tableau */
  const Editor: React.FC<{ team?: boolean }> = ({ team }) => {
    const [formula, setFormula] = useState<FormulaV2>(() => {
      const f = formulaOf({
        weapon: Weapon.EPEE,
        category: Category.SENIOR,
        settings: buildDefaultCompetitionSettings({
          weapon: Weapon.EPEE,
          category: Category.SENIOR,
        }) as CompetitionSettings,
      });
      const first = f.phases[0];
      return { ...f, phases: [first, { ...first, id: 'second' }, ...f.phases.slice(1)] };
    });
    last = formula;
    return (
      <FormulaEditor
        weapon={Weapon.EPEE}
        category={Category.SENIOR}
        formula={formula}
        onChange={setFormula}
        {...(team ? { isTeamEvent: true, teamFormat: 'fie-relay' as const } : {})}
      />
    );
  };
  const box = (key: string) =>
    screen.queryByTestId(`${key}-abandon-last`) as HTMLInputElement | null;

  it('case au 2ᵉ tour seulement (mode expert) ; cochée : réglage posé ; décochée : retiré', () => {
    prefs.expert = true;
    render(<Editor />);
    fireEvent.click(screen.getByTestId('formula-step-pool-0'));
    expect(box('pool-0')).toBeNull();
    fireEvent.click(screen.getByTestId('formula-step-pool-1'));
    expect(box('pool-1')!.checked).toBe(false);
    fireEvent.click(box('pool-1')!);
    expect(phaseSettings(last!, { kind: 'pool', round: 1 }).abandonLast).toBe(true);
    expect(phaseSettings(last!, { kind: 'pool', round: 0 }).abandonLast).toBeUndefined();
    expect(formulaNeedsExpert(last!)).toBe(true);
    fireEvent.click(box('pool-1')!);
    expect(phaseSettings(last!, { kind: 'pool', round: 1 }).abandonLast).toBeUndefined();
  });

  it('hors mode expert : pas de case', () => {
    prefs.expert = false;
    render(<Editor />);
    fireEvent.click(screen.getByTestId('formula-step-pool-1'));
    expect(screen.queryByTestId('pool-1-expert')).toBeNull();
    expect(box('pool-1')).toBeNull();
  });

  it('épreuve en relais : pas de case, même en mode expert', () => {
    prefs.expert = true;
    render(<Editor team />);
    fireEvent.click(screen.getByTestId('formula-step-pool-1'));
    expect(screen.getByTestId('pool-1-expert')).toBeTruthy();
    expect(box('pool-1')).toBeNull();
  });
});
