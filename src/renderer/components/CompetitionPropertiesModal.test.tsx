// @vitest-environment jsdom
/**
 * Tests de composant - CompetitionPropertiesModal (menu vertical par onglets, #1505)
 * BPM - Escrime
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
// Onglet Formule des Propriétés, réglage formulaPreview désactivé (activé par défaut depuis
// #2397) : éditeur de la formule v2 depuis #2350 (ADR-0032 et ADR-0036 amendées le 2026-11-30)
const preview = vi.hoisted(() => ({ on: false }));
vi.mock('../hooks/useFormulaPreview', () => ({ useFormulaPreview: () => preview.on }));
// Réglages relus après la commande de formule (ADR-0036, PR 3)
const { fresh } = vi.hoisted(() => ({ fresh: { hasDirectElimination: false, poolRounds: 1 } }));
vi.mock('../api/competitionMapping', () => ({
  loadCompetition: vi.fn(async () => ({ settings: fresh })),
}));
import CompetitionPropertiesModal from './CompetitionPropertiesModal';
import { Weapon, Gender, Category, type Competition } from '../../shared/types';
import { stationElectron } from '../testUtils/stationBridge';
import { PlatformProvider } from '../platform/PlatformContext';
import { fakeDesktop, fakePlatform } from '../../shared/platform/testing';
import { ApiError } from '../../shared/api/client';
import { ToastProvider } from './Toast';
import { BpmClientProvider } from '../api/BpmClientContext';
import type { BpmClient } from '../../shared/api/client';
import { createDefaultCustomFormula } from '../../shared/utils/tournamentTemplates';
import { formulaFromCustom, legacyFormulaOf } from '../../shared/domain/formula/formulaV2';
import { buildDefaultCompetitionSettings } from '../../shared/domain/formula/defaults';

const competition = {
  id: 'c1',
  title: 'Open',
  date: new Date('2026-01-10'),
  weapon: Weapon.EPEE,
  gender: Gender.MALE,
  category: Category.SENIOR,
  settings: { hasDirectElimination: true },
} as unknown as Competition;

const renderModal = (onSave = vi.fn()) =>
  render(
    <CompetitionPropertiesModal competition={competition} onSave={onSave} onClose={vi.fn()} />
  );

const formulaTab = () =>
  fireEvent.click(screen.getByRole('tab', { name: 'Formule de compétition' }));
const save = () => fireEvent.submit(document.querySelector('form') as HTMLFormElement);

describe('CompetitionPropertiesModal', () => {
  it('affiche 3 onglets verticaux, sans « Configuration » (#2013)', () => {
    renderModal();
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual([
      'Informations générales',
      'Formule de compétition',
      'Arbitrage',
    ]);
    expect(document.querySelector('#title')).not.toBeNull();
    expect(document.querySelector('#poolMaxScore')).toBeNull();
  });

  it.each([
    ['general', 'Informations générales'],
    ['formula', 'Formule de compétition'],
    ['refereeing', 'Arbitrage'],
  ] as const)('initialTab %s : ouverte sur l’onglet « %s » (menu Actions, #2541)', (tab, label) => {
    render(
      <CompetitionPropertiesModal
        competition={competition}
        initialTab={tab}
        onSave={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent(label);
  });

  it('initialTab formula en aperçu de formule : Informations générales (#2541)', () => {
    preview.on = true;
    try {
      render(
        <CompetitionPropertiesModal
          competition={competition}
          initialTab="formula"
          onSave={vi.fn()}
          onClose={vi.fn()}
        />
      );
      expect(screen.getByRole('tab', { selected: true })).toHaveTextContent(
        'Informations générales'
      );
    } finally {
      preview.on = false;
    }
  });

  it('onglet Formule (aperçu désactivé) : éditeur de la formule v2, quelle que soit l’arme (ADR-0036, PR 3)', () => {
    renderModal();
    formulaTab();
    expect(screen.getByTestId('formula-step-pool-0')).toBeInTheDocument();
    expect(screen.getByTestId('formula-step-tableau')).toBeInTheDocument();
  });

  it('épreuve fille d’une scission : répartition par rang admise au premier tour (docs/adr/0081)', () => {
    const settings = buildDefaultCompetitionSettings({
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
    });
    const f = legacyFormulaOf({ weapon: Weapon.EPEE, category: Category.SENIOR, settings });
    const formula = {
      ...f,
      phases: f.phases.map((p, i) => (i === 0 ? { ...p, distribution: 'byRank' as const } : p)),
    };
    const of = (extra: object) =>
      ({ ...competition, settings: { ...settings, formula, ...extra } }) as unknown as Competition;
    const { unmount } = render(
      <CompetitionPropertiesModal competition={of({})} onSave={vi.fn()} onClose={vi.fn()} />
    );
    formulaTab();
    expect(screen.getByTestId('formula-remark-pool-0')).toBeInTheDocument();
    unmount();
    render(
      <CompetitionPropertiesModal
        competition={of({ splitFromCompetitionId: 'mere' })}
        onSave={vi.fn()}
        onClose={vi.fn()}
      />
    );
    formulaTab();
    expect(screen.queryByTestId('formula-remark-pool-0')).toBeNull();
    fireEvent.click(screen.getByTestId('formula-step-pool-0'));
    const select = document.getElementById('pool-0-distribution') as HTMLSelectElement;
    expect([...select.options].map(o => o.value)).toContain('byRank');
  });

  it('formule modifiée : commande de formule, puis réglages relus enregistrés (ADR-0036, PR 3)', async () => {
    const call = vi.fn().mockResolvedValue({});
    const onSave = vi.fn();
    render(
      <BpmClientProvider
        client={
          {
            call,
            query: vi.fn(async () => ({})),
            subscribe: vi.fn(() => () => {}),
          } as unknown as BpmClient
        }
      >
        <CompetitionPropertiesModal competition={competition} onSave={onSave} onClose={vi.fn()} />
      </BpmClientProvider>
    );
    formulaTab();
    fireEvent.click(screen.getByTestId('formula-remove-tableau'));
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(call).toHaveBeenCalledWith('updateCompetitionFormula', {
      competitionId: 'c1',
      operations: [{ op: 'removePhase', phase: 'tableau' }],
    });
    // Réglages relus après la commande : la formule enregistrée par le moteur fait foi
    expect(onSave.mock.calls[0][0].settings).toMatchObject(fresh);
    expect(onSave.mock.calls[0][0].settings.customFormula).toBeUndefined();
  });

  it('formule inchangée : aucune commande de formule', async () => {
    const call = vi.fn().mockResolvedValue({});
    const onSave = vi.fn();
    render(
      <BpmClientProvider
        client={
          {
            call,
            query: vi.fn(async () => ({})),
            subscribe: vi.fn(() => () => {}),
          } as unknown as BpmClient
        }
      >
        <CompetitionPropertiesModal competition={competition} onSave={onSave} onClose={vi.fn()} />
      </BpmClientProvider>
    );
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(call).not.toHaveBeenCalled();
  });

  it('passer de seniors à M13 ouvre le relevé : « Mettre à jour » applique 4 / 8 dans la formule', async () => {
    const call = vi.fn().mockResolvedValue({});
    const onSave = vi.fn();
    render(
      <BpmClientProvider
        client={
          {
            call,
            query: vi.fn(async () => ({})),
            subscribe: vi.fn(() => () => {}),
          } as unknown as BpmClient
        }
      >
        <CompetitionPropertiesModal competition={competition} onSave={onSave} onClose={vi.fn()} />
      </BpmClientProvider>
    );
    expect(screen.queryByTestId('coherence-category-alert')).toBeNull();
    fireEvent.change(document.querySelector('#category') as HTMLSelectElement, {
      target: { value: Category.U13 },
    });
    expect(screen.getByTestId('coherence-category-alert')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Mettre à jour'));
    expect(screen.queryByTestId('coherence-category-alert')).toBeNull();
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const ops = call.mock.calls.find(c => c[0] === 'updateCompetitionFormula')![1].operations;
    expect(ops).toEqual(
      expect.arrayContaining([
        { op: 'setPhase', phase: 'pool-0', settings: expect.objectContaining({ maxScore: 4 }) },
        { op: 'setPhase', phase: 'tableau', settings: expect.objectContaining({ maxScore: 8 }) },
      ])
    );
  });

  it('« Garder » conserve les touches et masque l’alerte', async () => {
    const call = vi.fn().mockResolvedValue({});
    const onSave = vi.fn();
    render(
      <BpmClientProvider
        client={
          {
            call,
            query: vi.fn(async () => ({})),
            subscribe: vi.fn(() => () => {}),
          } as unknown as BpmClient
        }
      >
        <CompetitionPropertiesModal competition={competition} onSave={onSave} onClose={vi.fn()} />
      </BpmClientProvider>
    );
    fireEvent.change(document.querySelector('#category') as HTMLSelectElement, {
      target: { value: Category.U13 },
    });
    fireEvent.click(screen.getByText('Garder'));
    expect(screen.queryByTestId('coherence-category-alert')).toBeNull();
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(call).not.toHaveBeenCalled();
  });

  it('signature des matchs de tableau dans Arbitrage : cochée par défaut, décochable', () => {
    const onSave = vi.fn();
    renderModal(onSave);
    fireEvent.click(screen.getByRole('tab', { name: 'Arbitrage' }));
    fireEvent.click(screen.getByLabelText(/sign/i, { selector: 'input' }));
    save();
    expect(onSave.mock.calls[0][0].settings.signTableauMatches).toBe(false);
  });

  describe('rôles des arbitres (docs/adr/0084 §4, §9)', () => {
    const withClient = (
      comp: Competition,
      call = vi.fn().mockResolvedValue({}),
      onSave = vi.fn()
    ) => {
      render(
        <BpmClientProvider
          client={
            {
              call,
              query: vi.fn(async () => ({})),
              subscribe: vi.fn(() => () => {}),
            } as unknown as BpmClient
          }
        >
          <CompetitionPropertiesModal competition={comp} onSave={onSave} onClose={vi.fn()} />
        </BpmClientProvider>
      );
      fireEvent.click(screen.getByRole('tab', { name: 'Arbitrage' }));
      return { call, onSave };
    };

    it('plus de plafond d’arbitres à l’écran, même en mode expert', () => {
      withClient({
        ...competition,
        settings: { hasDirectElimination: true, expertMode: true },
      } as unknown as Competition);
      expect(document.querySelector('#maxRefereesPerPool')).toBeNull();
      expect(document.querySelector('#maxRefereesPerMatch')).toBeNull();
    });

    it('assistant en poules et tours de départ : écrits par setRefereeingSettings, champs modifiés seulement', async () => {
      const { call, onSave } = withClient(competition);
      fireEvent.click(screen.getByLabelText('Assistant en poules'));
      fireEvent.change(screen.getByLabelText('Assistant au tableau, à partir du tour'), {
        target: { value: '16' },
      });
      fireEvent.change(screen.getByLabelText('Arbitre vidéo au tableau, à partir du tour'), {
        target: { value: 'all' },
      });
      save();
      await waitFor(() => expect(onSave).toHaveBeenCalled());
      const roleCalls = call.mock.calls.filter(c => c[0] === 'setRefereeingSettings');
      expect(roleCalls).toHaveLength(1);
      expect(roleCalls[0][1]).toEqual({
        competitionId: 'c1',
        roles: {
          assistant: { pools: true, fromRound: 16 },
          video: { fromRound: 1024 },
        },
      });
    });

    it('rien changé : aucune commande de réglage, et jamais de maxReferees écrit', async () => {
      const legacy = {
        ...competition,
        settings: { hasDirectElimination: true, expertMode: true, maxRefereesPerPool: 3 },
      } as unknown as Competition;
      const { call, onSave } = withClient(legacy);
      save();
      await waitFor(() => expect(onSave).toHaveBeenCalled());
      expect(call.mock.calls.filter(c => c[0] === 'setRefereeingSettings')).toHaveLength(0);
      const saved = onSave.mock.calls[0][0].settings;
      expect(saved.maxRefereesPerMatch).toBeUndefined();
      expect(saved.maxRefereesPerPool).toBe(3);
    });

    it('maxRefereesPerMatch de l’ancien réglage relu : « Tout le tableau » proposé pour l’assistant', () => {
      withClient({
        ...competition,
        settings: { hasDirectElimination: true, maxRefereesPerMatch: 2 },
      } as unknown as Competition);
      expect(screen.getByLabelText('Assistant au tableau, à partir du tour')).toHaveValue('all');
      expect(screen.getByLabelText('Arbitre vidéo au tableau, à partir du tour')).toHaveValue(
        'never'
      );
    });

    it('à la création (sans identifiant) : les rôles partent avec les réglages de l’épreuve', async () => {
      const { call, onSave } = withClient({ ...competition, id: '' } as Competition);
      fireEvent.change(screen.getByLabelText('Assistant au tableau, à partir du tour'), {
        target: { value: '8' },
      });
      save();
      await waitFor(() => expect(onSave).toHaveBeenCalled());
      expect(call.mock.calls.filter(c => c[0] === 'setRefereeingSettings')).toHaveLength(0);
      expect(onSave.mock.calls[0][0].settings.refereeing).toEqual({
        roles: { assistant: { fromRound: 8 } },
      });
    });
  });

  it('enregistre les valeurs saisies dans les autres onglets', async () => {
    const onSave = vi.fn();
    renderModal(onSave);
    fireEvent.click(screen.getByRole('tab', { name: 'Arbitrage' }));
    fireEvent.click(screen.getByLabelText(/sign/i, { selector: 'input' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Informations générales' }));
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].settings.signTableauMatches).toBe(false);
  });

  describe('dossier propre de l’épreuve sur ce poste (docs/adr/0030)', () => {
    const backup = {
      getCompetitionDir: vi.fn(async () => ({ dir: '/srv/ancien' as string | null })),
      setCompetitionDir: vi.fn(async (_id: string, dir: string) => ({ dir })),
      resetCompetitionDir: vi.fn(async () => ({ dir: null })),
    };
    const renderWith = (desktop: ReturnType<typeof fakeDesktop> | false, onSave = vi.fn()) => {
      (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({ backup });
      return render(
        <ToastProvider>
          <PlatformProvider platform={fakePlatform({ desktop })}>
            <CompetitionPropertiesModal
              competition={competition}
              onSave={onSave}
              onClose={vi.fn()}
            />
          </PlatformProvider>
        </ToastProvider>
      );
    };

    it('lu sur le poste, choisi puis enregistré par la commande, retiré ; pas dans l’épreuve', async () => {
      const desktop = fakeDesktop({ pickDirectory: vi.fn(async () => '/media/usb/Open') });
      const onSave = vi.fn();
      renderWith(desktop, onSave);
      const shown = await screen.findByTestId('competition-backup-dir');
      await waitFor(() => expect(shown).toHaveTextContent('/srv/ancien'));
      expect(backup.getCompetitionDir).toHaveBeenCalledWith('c1');
      fireEvent.click(screen.getByText('Choisir le dossier…'));
      await waitFor(() => expect(shown).toHaveTextContent('/media/usb/Open'));
      expect(backup.setCompetitionDir).toHaveBeenCalledWith('c1', '/media/usb/Open');
      fireEvent.click(screen.getByText('Retirer le dossier dédié'));
      await waitFor(() => expect(backup.resetCompetitionDir).toHaveBeenCalledWith('c1'));
      await waitFor(() => expect(shown).not.toHaveTextContent('/media/usb/Open'));
      save();
      expect(onSave.mock.calls[0][0].settings).not.toHaveProperty('backupDir');
      delete (window as { electronAPI?: unknown }).electronAPI;
    });

    describe.each([
      ['dir_not_found', 'Dossier introuvable : /media/usb/Open'],
      ['station_refused', "Impossible d'écrire dans ce dossier : /media/usb/Open"],
      ['competition_not_found', "Le dossier n'a pas pu être enregistré"],
    ] as const)('refus %s (#2260)', (code, message) => {
      it("toast d'erreur, dossier affiché inchangé", async () => {
        backup.setCompetitionDir.mockRejectedValueOnce(new ApiError(code, 'refusé'));
        const desktop = fakeDesktop({ pickDirectory: vi.fn(async () => '/media/usb/Open') });
        renderWith(desktop);
        const shown = await screen.findByTestId('competition-backup-dir');
        await waitFor(() => expect(shown).toHaveTextContent('/srv/ancien'));
        fireEvent.click(screen.getByText('Choisir le dossier…'));
        expect(await screen.findByRole('alert')).toHaveTextContent(message);
        expect(shown).toHaveTextContent('/srv/ancien');
        expect(shown).not.toHaveTextContent('/media/usb/Open');
        delete (window as { electronAPI?: unknown }).electronAPI;
      });
    });

    it("succès : pas de toast d'erreur", async () => {
      const desktop = fakeDesktop({ pickDirectory: vi.fn(async () => '/media/usb/Open') });
      renderWith(desktop);
      const shown = await screen.findByTestId('competition-backup-dir');
      fireEvent.click(screen.getByText('Choisir le dossier…'));
      await waitFor(() => expect(shown).toHaveTextContent('/media/usb/Open'));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      delete (window as { electronAPI?: unknown }).electronAPI;
    });

    it('à la création (épreuve sans identifiant) : section absente, rien n’est lu', () => {
      (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({ backup });
      backup.getCompetitionDir.mockClear();
      render(
        <PlatformProvider platform={fakePlatform({ desktop: true })}>
          <CompetitionPropertiesModal
            competition={{ ...competition, id: '' }}
            onSave={vi.fn()}
            onClose={vi.fn()}
          />
        </PlatformProvider>
      );
      expect(screen.queryByTestId('competition-backup-dir')).not.toBeInTheDocument();
      expect(backup.getCompetitionDir).not.toHaveBeenCalled();
      delete (window as { electronAPI?: unknown }).electronAPI;
    });

    it('sans bureau : section absente, enregistrement possible', () => {
      const onSave = vi.fn();
      renderWith(false, onSave);
      expect(screen.queryByTestId('competition-backup-dir')).not.toBeInTheDocument();
      expect(screen.queryByText('Choisir le dossier…')).not.toBeInTheDocument();
      save();
      expect(onSave).toHaveBeenCalledTimes(1);
      delete (window as { electronAPI?: unknown }).electronAPI;
    });
  });

  it('arme « Autre » avec sa seule formule enregistrée : enregistrer ne renvoie pas d’ancien format (ADR-0036, 2026-11-30)', () => {
    const v1 = createDefaultCustomFormula();
    const other = {
      ...competition,
      weapon: Weapon.CUSTOM,
      settings: { hasDirectElimination: true, formula: formulaFromCustom(v1) },
    } as unknown as Competition;
    const onSave = vi.fn();
    render(<CompetitionPropertiesModal competition={other} onSave={onSave} onClose={vi.fn()} />);
    fireEvent.change(document.querySelector('#title') as HTMLInputElement, {
      target: { value: 'Open 2' },
    });
    save();
    expect(onSave).toHaveBeenCalled();
    const saved = onSave.mock.calls[0][0].settings;
    expect(saved.customFormula).toBeUndefined();
    expect(saved.formula).toEqual(other.settings!.formula);
  });

  it('Sabre Laser créé avec sa formule, sans Tour Quest : enregistrer ne renvoie pas de questConfig (ADR-0036, 2026-11-30)', () => {
    const settings = {
      ...buildDefaultCompetitionSettings({ weapon: Weapon.LASER, category: Category.SENIOR }),
    } as Record<string, unknown>;
    delete settings.questConfig;
    const laser = {
      ...competition,
      weapon: Weapon.LASER,
      settings: {
        ...settings,
        formula: legacyFormulaOf({ weapon: Weapon.LASER, category: Category.SENIOR, settings }),
      },
    } as unknown as Competition;
    const onSave = vi.fn();
    render(<CompetitionPropertiesModal competition={laser} onSave={onSave} onClose={vi.fn()} />);
    fireEvent.change(document.querySelector('#title') as HTMLInputElement, {
      target: { value: 'Open 2' },
    });
    save();
    const saved = onSave.mock.calls[0][0].settings;
    expect(saved.questConfig).toBeUndefined();
    expect(saved.formula).toEqual(laser.settings!.formula);
  });

  it('Sabre Laser avec Tour Quest dans la formule : enregistrer garde ses réglages (contrainte d’adversaire) (ADR-0036, PR 2 et 3)', () => {
    const settings = {
      ...buildDefaultCompetitionSettings({ weapon: Weapon.LASER, category: Category.SENIOR }),
    } as Record<string, unknown>;
    delete settings.questConfig;
    const base = legacyFormulaOf({ weapon: Weapon.LASER, category: Category.SENIOR, settings });
    const formula = {
      ...base,
      phases: [
        ...base.phases.filter(p => p.kind === 'pool'),
        {
          kind: 'quest' as const,
          id: 'q',
          config: {
            enabled: true,
            hasPreliminaryPools: true,
            qualifiersCount: 8,
            opponentConstraint: 'club' as const,
            numberOfArenas: 4,
          },
        },
        ...base.phases.filter(p => p.kind !== 'pool'),
      ],
    };
    const laser = {
      ...competition,
      weapon: Weapon.LASER,
      settings: { ...settings, formula },
    } as unknown as Competition;
    const onSave = vi.fn();
    render(<CompetitionPropertiesModal competition={laser} onSave={onSave} onClose={vi.fn()} />);
    save();
    // Onglet sur la formule v2 (PR 3) : rien n'est réécrit, la brique garde ses réglages
    const saved = onSave.mock.calls[0][0].settings;
    expect(saved.questConfig).toBeUndefined();
    expect(
      saved.formula.phases.find((p: { kind: string }) => p.kind === 'quest').config
    ).toMatchObject({
      opponentConstraint: 'club',
      numberOfArenas: 4,
    });
  });

  const renderWithClient = (comp: Competition, onSave = vi.fn()) => {
    const call = vi.fn().mockResolvedValue({});
    render(
      <BpmClientProvider
        client={
          {
            call,
            query: vi.fn(async () => ({})),
            subscribe: vi.fn(() => () => {}),
          } as unknown as BpmClient
        }
      >
        <CompetitionPropertiesModal competition={comp} onSave={onSave} onClose={vi.fn()} />
      </BpmClientProvider>
    );
    return { call, onSave };
  };

  it('arme « Autre » : onglet Formule sur l’éditeur v2, commande de formule, jamais l’ancien format (ADR-0036, PR 3)', async () => {
    const other = {
      ...competition,
      weapon: Weapon.CUSTOM,
      settings: {
        hasDirectElimination: true,
        formula: formulaFromCustom(createDefaultCustomFormula()),
      },
    } as unknown as Competition;
    const { call, onSave } = renderWithClient(other);
    formulaTab();
    expect(screen.getByTestId('formula-step-pool-0')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('formula-remove-tableau'));
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(call).toHaveBeenCalledWith('updateCompetitionFormula', {
      competitionId: 'c1',
      operations: [{ op: 'removePhase', phase: 'tableau' }],
    });
    expect(onSave.mock.calls[0][0].settings.customFormula).toBeUndefined();
  });

  it('à la création (épreuve sans identifiant) : formule modifiée envoyée avec ses réglages, sans commande', async () => {
    const { call, onSave } = renderWithClient({ ...competition, id: '' } as Competition);
    formulaTab();
    fireEvent.click(screen.getByTestId('formula-remove-tableau'));
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(call).not.toHaveBeenCalled();
    const saved = onSave.mock.calls[0][0].settings;
    expect(saved.formula.phases.map((p: { kind: string }) => p.kind)).toEqual(['pool']);
    expect(saved.hasDirectElimination).toBe(false);
  });

  it('arme changée en même temps que la formule : pas de commande de formule (le changement d’arme la retire)', async () => {
    const { call, onSave } = renderWithClient(competition);
    formulaTab();
    fireEvent.click(screen.getByTestId('formula-remove-tableau'));
    fireEvent.click(screen.getByRole('tab', { name: 'Informations générales' }));
    fireEvent.change(document.querySelector('#weapon') as HTMLSelectElement, {
      target: { value: Weapon.FOIL },
    });
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(call).not.toHaveBeenCalledWith('updateCompetitionFormula', expect.anything());
    expect(onSave.mock.calls[0][0].weapon).toBe(Weapon.FOIL);
  });
});
