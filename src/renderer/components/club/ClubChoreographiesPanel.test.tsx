// @vitest-environment jsdom
/** Bibliothèque et éditeur de chorégraphies (#2164, docs/adr/0027) */
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyChoreography } from '../../../shared/domain/choreography';
import { ClubChoreographiesPanel } from './ClubChoreographiesPanel';

const record = {
  id: 'h1',
  clubId: 'c1',
  title: 'Duel',
  discipline: 'laserChoreography' as const,
  weapon: 'L' as const,
  revision: 3,
  createdAt: '',
  updatedAt: '',
  document: emptyChoreography('Duel'),
};
const api = {
  listChoreographies: vi.fn(async () => [record]),
  getChoreographyVocabulary: vi.fn(async () => ({
    clubId: 'c1',
    terms: [{ kind: 'technique' as const, label: 'Botte du club', level: 'advanced' as const }],
    revision: 2,
  })),
  updateChoreographyVocabulary: vi.fn(async () => ({ clubId: 'c1', terms: [], revision: 3 })),
  importChoreographyVocabulary: vi.fn(async () => ({ clubId: 'c1', terms: [], revision: 3 })),
  getChoreography: vi.fn(async () => record),
  updateChoreography: vi.fn(async () => ({ ...record, revision: 4 })),
  importChoreography: vi.fn(async () => record),
  createChoreography: vi.fn(async () => record),
  exportChoreography: vi.fn(async () => ({ fileName: 'Duel.chore', content: 'w6l0w6k=' })),
};
const platform = vi.hoisted(() => ({
  openBinaryFile: vi.fn(async () => ({
    name: 'Été.BPCHOREO',
    bytes: new TextEncoder().encode('été'),
  })),
  saveFile: vi.fn(async () => true),
  capabilities: { printToPdf: true },
}));
vi.mock('../../platform/PlatformContext', () => ({ defaultPlatform: platform }));

const pdf = vi.hoisted(() => ({ exportChoreographyToPDF: vi.fn(async () => {}) }));
vi.mock('../../../shared/utils/pdfExport/choreographyPdf', () => pdf);
vi.mock('../../api/clubApi', () => ({ useClubApi: () => api }));
vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('../Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
const confirm = vi.hoisted(() => vi.fn(async () => false));
vi.mock('../ConfirmDialog', () => ({ useConfirm: () => ({ confirm }) }));

afterEach(cleanup);

describe('chorégraphies', () => {
  it('ouvre, saisit combattants et action, enregistre avec la révision lue', async () => {
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('actions.edit'));
    // Onglet du club : liste filtrée sur ce club
    expect(api.listChoreographies).toHaveBeenCalledWith('c1');
    fireEvent.click(await screen.findByText('choreo.add_fighter'));
    fireEvent.click(screen.getByText('choreo.type_phrase'));
    fireEvent.click(screen.getByText('choreo.add_action'));
    expect(
      screen.getByLabelText('1 · choreo.fighter 1 · choreo.rightHand').getAttribute('list')
    ).toBe('choreo-techniques');
    expect(document.querySelectorAll('#choreo-techniques option').length).toBeGreaterThan(10);
    fireEvent.change(screen.getByLabelText('1 · choreo.fighter 1 · choreo.rightHand'), {
      target: { value: 'Estoc' },
    });
    fireEvent.click(screen.getByText('actions.save'));
    await waitFor(() => expect(api.updateChoreography).toHaveBeenCalled());
    const [id, doc, revision] = api.updateChoreography.mock.calls[0] as unknown as [
      string,
      ReturnType<typeof emptyChoreography>,
      number,
    ];
    expect([id, revision]).toEqual(['h1', 3]);
    expect(doc.sequences[0].actions[0].moves[0].rightHand.technique).toBe('Estoc');
  });

  it('importe par contenu, format selon l’extension', async () => {
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(screen.getByText('choreo.import'));
    await waitFor(() =>
      expect(api.importChoreography).toHaveBeenCalledWith('c1', 'bpchoreo', 'w6l0w6k=', 'Été')
    );
  });

  it('importe un .chore en Windows-1252, envoyé en UTF-8', async () => {
    platform.openBinaryFile.mockResolvedValueOnce({
      name: 'a.chore',
      bytes: Uint8Array.from([0xe9]),
    });
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(screen.getByText('choreo.import'));
    await waitFor(() =>
      expect(api.importChoreography).toHaveBeenCalledWith('c1', 'chore', 'w6k=', 'a')
    );
  });

  it('exporte le contenu rendu par le moteur', async () => {
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('.chore'));
    await waitFor(() =>
      expect(platform.saveFile).toHaveBeenCalledWith(
        expect.objectContaining({
          suggestedName: 'Duel.chore',
          content: Uint8Array.from([0xc3, 0xa9, 0x74, 0xc3, 0xa9]),
        })
      )
    );
    expect(api.exportChoreography).toHaveBeenCalledWith('h1', 'chore');
  });

  it('bouton .xlsx : escrime artistique seulement', async () => {
    render(<ClubChoreographiesPanel clubId="c1" />);
    await screen.findByText('.chore');
    expect(screen.queryByText('.xlsx')).toBeNull();
    cleanup();
    api.listChoreographies.mockResolvedValueOnce([
      { ...record, discipline: 'artistic' as unknown as typeof record.discipline },
    ]);
    render(<ClubChoreographiesPanel clubId="c1" />);
    expect(await screen.findByText('.xlsx')).toBeTruthy();
  });

  it('export .xlsx : avertissement des pertes, rien sans confirmation', async () => {
    api.listChoreographies.mockResolvedValue([
      { ...record, discipline: 'artistic' as unknown as typeof record.discipline },
    ]);
    api.exportChoreography.mockClear();
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('.xlsx'));
    await waitFor(() =>
      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'choreo.xlsx_warning' })
      )
    );
    expect(api.exportChoreography).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(true);
    fireEvent.click(await screen.findByText('.xlsx'));
    await waitFor(() => expect(api.exportChoreography).toHaveBeenCalledWith('h1', 'xlsx'));
    api.listChoreographies.mockResolvedValue([record]);
  });

  it('PDF du document complet', async () => {
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('PDF'));
    await waitFor(() => expect(pdf.exportChoreographyToPDF).toHaveBeenCalledWith(record.document));
  });

  it('navigateur sans PDF : bouton masqué (ADR-0021)', async () => {
    platform.capabilities.printToPdf = false;
    render(<ClubChoreographiesPanel clubId="c1" />);
    await screen.findByText('.chore');
    expect(screen.queryByText('PDF')).toBeNull();
    platform.capabilities.printToPdf = true;
  });

  it('propose les termes FFE en escrime artistique, ASL en sabre laser', async () => {
    const { container } = render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('actions.edit'));
    const values = () =>
      [...container.querySelectorAll('#choreo-techniques option')].map(o =>
        o.getAttribute('value')
      );
    fireEvent.change(await screen.findByLabelText('choreo.discipline'), {
      target: { value: 'artistic' },
    });
    expect(values()).toContain('Coup de pointe');
    expect(values()).not.toContain('Halo');
    fireEvent.change(screen.getByLabelText('choreo.discipline'), {
      target: { value: 'laserChoreography' },
    });
    expect(values()).toContain('Halo');
  });

  it('avertissements affichés, texte libre et enregistrement jamais bloqués', async () => {
    api.updateChoreography.mockClear();
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('actions.edit'));
    fireEvent.change(await screen.findByLabelText('choreo.discipline'), {
      target: { value: 'laserTechnical' },
    });
    fireEvent.click(screen.getByText('choreo.add_fighter'));
    fireEvent.click(screen.getByText('choreo.type_cell'));
    fireEvent.click(screen.getByText('choreo.add_action'));
    expect(screen.getByText('choreo.warn_cells_count')).toBeTruthy();
    expect(screen.getByText('choreo.warn_salute_start')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('1 · choreo.fighter 1 · choreo.rightHand'), {
      target: { value: 'Botte inventée' },
    });
    fireEvent.click(screen.getByText('actions.save'));
    await waitFor(() => expect(api.updateChoreography).toHaveBeenCalled());
    const [, doc] = api.updateChoreography.mock.calls[0] as unknown as [
      string,
      ReturnType<typeof emptyChoreography>,
    ];
    expect(doc.sequences[0].actions[0].moves[0].rightHand.technique).toBe('Botte inventée');
  });

  it('vocabulaire du club : proposé, niveau repris, enregistré avec la révision lue', async () => {
    api.updateChoreography.mockClear();
    render(<ClubChoreographiesPanel clubId="c1" />);
    await screen.findByText('choreo.vocabulary');
    fireEvent.click(screen.getByText('actions.save'));
    await waitFor(() =>
      expect(api.updateChoreographyVocabulary).toHaveBeenCalledWith('c1', expect.any(Array), 2)
    );
    fireEvent.click(screen.getByText('actions.edit'));
    fireEvent.click(await screen.findByText('choreo.add_fighter'));
    fireEvent.click(screen.getByText('choreo.type_phrase'));
    fireEvent.click(screen.getByText('choreo.add_action'));
    expect(document.querySelector('#choreo-techniques option')!.getAttribute('value')).toBe(
      'Botte du club'
    );
    fireEvent.change(screen.getByLabelText('1 · choreo.fighter 1 · choreo.rightHand'), {
      target: { value: 'Botte du club' },
    });
    const level = screen.getByLabelText('1 · choreo.fighter 1 · choreo.level') as HTMLSelectElement;
    expect(level.value).toBe('advanced');
  });

  it('mouvement imposé : coché, référence saisie, puis retiré', async () => {
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('actions.edit'));
    fireEvent.click(await screen.findByText('choreo.add_fighter'));
    fireEvent.click(screen.getByText('choreo.type_phrase'));
    fireEvent.click(screen.getByText('choreo.add_action'));
    const flag = screen.getByLabelText('1 · choreo.fighter 1 · choreo.imposed');
    fireEvent.click(flag);
    const form = screen.getByLabelText('1 · choreo.fighter 1 · choreo.imposed_form');
    fireEvent.change(form, { target: { value: 'Forme 2' } });
    expect((form as HTMLInputElement).value).toBe('Forme 2');
    fireEvent.click(flag);
    expect(screen.queryByLabelText('1 · choreo.fighter 1 · choreo.imposed_form')).toBeNull();
  });

  it('difficulté proposée, retenue seulement si choisie ; programme et forme (docs/adr/0125 § 9)', async () => {
    api.updateChoreography.mockClear();
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('actions.edit'));
    const save = async (calls: number) => {
      fireEvent.click(screen.getAllByText('actions.save')[0]);
      await waitFor(() => expect(api.updateChoreography).toHaveBeenCalledTimes(calls));
      const [, doc] = api.updateChoreography.mock.calls[calls - 1] as unknown as [string, unknown];
      return JSON.parse(JSON.stringify(doc)).sequences;
    };
    fireEvent.click(await screen.findByText('choreo.type_phrase'));
    fireEvent.click(screen.getByText('choreo.type_cell'));
    const difficulty = screen.getByLabelText('1 · artistic.difficulty');
    expect(difficulty).toHaveProperty('value', '');
    expect(screen.getByText('choreo.difficulty_proposed')).toBeTruthy();
    const plain = { description: '', actions: [] };
    expect(await save(1)).toEqual([
      { type: 'phrase', ...plain },
      { type: 'cell', ...plain },
    ]);
    fireEvent.change(difficulty, { target: { value: 'compound' } });
    fireEvent.change(screen.getByLabelText('2 · choreo.imposed_form'), { target: { value: 'F4' } });
    // Programme : escrime artistique seulement
    expect(screen.queryByLabelText('1 · artistic.program')).toBeNull();
    fireEvent.change(screen.getByDisplayValue('choreo.discipline_laserChoreography'), {
      target: { value: 'artistic' },
    });
    fireEvent.change(screen.getByLabelText('1 · artistic.program'), { target: { value: 'free' } });
    expect(await save(2)).toEqual([
      { type: 'phrase', ...plain, difficulty: 'compound', program: 'free' },
      { type: 'cell', ...plain, form: 'F4' },
    ]);
  });

  it('plateau : taille et côté du public enregistrés ; frappe incomplète ignorée', async () => {
    api.updateChoreography.mockClear();
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('actions.edit'));
    const width = (await screen.findByLabelText('choreo.stage_width')) as HTMLInputElement;
    fireEvent.change(width, { target: { value: '12' } });
    fireEvent.change(width, { target: { value: '1200' } });
    fireEvent.change(screen.getByLabelText('choreo.stage_depth'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('choreo.stage_audience'), {
      target: { value: 'left' },
    });
    fireEvent.click(screen.getAllByText('actions.save')[0]);
    await waitFor(() => expect(api.updateChoreography).toHaveBeenCalled());
    expect(JSON.stringify(api.updateChoreography.mock.calls[0])).toContain(
      '"stage":{"widthCm":1200,"depthCm":600,"audience":"left"}'
    );
  });

  it('outil autonome : toute la bibliothèque, vocabulaire du poste, création sans club', async () => {
    api.listChoreographies.mockClear();
    api.createChoreography.mockClear();
    render(<ClubChoreographiesPanel clubId={null} />);
    await screen.findByText('actions.edit');
    expect(api.listChoreographies).toHaveBeenCalledWith(undefined);
    expect(api.getChoreographyVocabulary).toHaveBeenCalledWith(null);
    fireEvent.click(screen.getByText('choreo.add'));
    await waitFor(() =>
      expect(api.createChoreography).toHaveBeenCalledWith(null, expect.any(Object))
    );
  });

  it('exemple au hasard : une nouvelle fiche avec des phrases, rien d’écrasé', async () => {
    api.createChoreography.mockClear();
    api.updateChoreography?.mockClear();
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('choreo.example'));
    await waitFor(() => expect(api.createChoreography).toHaveBeenCalledTimes(1));
    const [club, doc] = api.createChoreography.mock.calls[0] as unknown as [
      string,
      { title: string; sequences: unknown[] },
    ];
    expect(club).toBe('c1');
    expect(doc.title).toBe('choreo.example_title');
    expect(doc.sequences).toHaveLength(4);
    expect(api.updateChoreography).not.toHaveBeenCalled();
  });

  it('vocabulaire : régler un geste existant, le voir, l’enregistrer avec le terme', async () => {
    api.updateChoreographyVocabulary.mockClear();
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('choreo.vocabulary_add'));
    const selects = screen.getAllByRole('combobox', { name: /choreo\.gesture$/ });
    const select = selects[selects.length - 1];
    const n = select.getAttribute('aria-label')!.split(' · ')[0];
    fireEvent.change(screen.getByLabelText(`${n} · choreo.vocabulary_label`), {
      target: { value: 'Botte maison' },
    });
    fireEvent.change(select, { target: { value: 'Estoc' } });
    fireEvent.change(screen.getByLabelText(`${n} · choreo.gesture_height`), {
      target: { value: '900' },
    });
    fireEvent.click(screen.getByLabelText(`${n} · choreo.gesture_side`));
    fireEvent.click(screen.getByLabelText('choreo.gesture_preview'));
    expect(screen.getByText('choreo.stage_title')).toBeTruthy();
    fireEvent.click(screen.getByText('actions.save'));
    await waitFor(() => expect(api.updateChoreographyVocabulary).toHaveBeenCalled());
    const terms = (api.updateChoreographyVocabulary.mock.calls[0] as unknown[])[1] as {
      label: string;
      gesture?: unknown;
    }[];
    expect(terms.find(x => x.label === 'Botte maison')!.gesture).toEqual({
      base: 'Estoc',
      height: 60,
      side: -1,
      sense: 1,
      amplitude: 1,
    });
  });

  it('vocabulaire : placer les temps à la main', async () => {
    api.updateChoreographyVocabulary.mockClear();
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('choreo.vocabulary_add'));
    const selects = screen.getAllByRole('combobox', { name: /choreo\.gesture$/ });
    const select = selects[selects.length - 1];
    const n = select.getAttribute('aria-label')!.split(' · ')[0];
    fireEvent.change(screen.getByLabelText(`${n} · choreo.vocabulary_label`), {
      target: { value: 'Botte placée' },
    });
    fireEvent.change(select, { target: { value: 'Estoc' } });
    fireEvent.click(screen.getByText('choreo.gesture_keys'));
    fireEvent.click(screen.getByText('choreo.gesture_key_add'));
    const id = `${n} · 3`;
    fireEvent.change(
      screen.getByLabelText(`${id} · choreo.gesture_key_hand · choreo.gesture_mark_height`),
      { target: { value: 'head' } }
    );
    fireEvent.change(screen.getByLabelText(`${id} · choreo.gesture_torso_crouch`), {
      target: { value: 'deep' },
    });
    fireEvent.click(screen.getByText('actions.save'));
    await waitFor(() => expect(api.updateChoreographyVocabulary).toHaveBeenCalled());
    const terms = (api.updateChoreographyVocabulary.mock.calls[0] as unknown[])[1] as {
      label: string;
      gesture?: { keys?: { at: number; tip: unknown; crouch?: string }[] };
    }[];
    const keys = terms.find(x => x.label === 'Botte placée')!.gesture!.keys!;
    expect(keys.map(k => k.at)).toEqual([25, 50, 75]);
    expect(keys[1].tip).toBe('target');
    expect(keys[2].tip).not.toBe('target');
    expect(keys[2].crouch).toBe('deep');
  });

  it('vocabulaire : placer un déplacement à la main', async () => {
    api.updateChoreographyVocabulary.mockClear();
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('choreo.vocabulary_add'));
    const kinds = screen.getAllByRole('combobox', { name: /choreo\.vocabulary_kind/ });
    fireEvent.change(kinds[kinds.length - 1], { target: { value: 'footwork' } });
    const selects = screen.getAllByRole('combobox', { name: /choreo\.gesture$/ });
    const select = selects[selects.length - 1];
    const n = select.getAttribute('aria-label')!.split(' · ')[0];
    fireEvent.change(screen.getByLabelText(`${n} · choreo.vocabulary_label`), {
      target: { value: 'Pas maison' },
    });
    fireEvent.change(select, { target: { value: 'Marche' } });
    fireEvent.click(screen.getByText('choreo.gesture_keys'));
    fireEvent.change(screen.getByLabelText(`${n} · 1 · choreo.gesture_step_turn`), {
      target: { value: 'half' },
    });
    // Le déplacement repris finit à 100 : un temps s'ajoute avant la fin
    fireEvent.click(screen.getByText('choreo.gesture_key_add'));
    fireEvent.click(screen.getByText('actions.save'));
    await waitFor(() => expect(api.updateChoreographyVocabulary).toHaveBeenCalled());
    const terms = (api.updateChoreographyVocabulary.mock.calls[0] as unknown[])[1] as {
      label: string;
      gesture?: { steps?: { at: number; turn: string }[] };
    }[];
    const steps = terms.find(x => x.label === 'Pas maison')!.gesture!.steps!;
    expect(steps.map(s => s.at)).toEqual([50, 75, 100]);
    expect(steps[0].turn).toBe('half');
  });

  it('enregistrer une chorégraphie garde la copie des gestes employés', async () => {
    // Le panneau peut relire plusieurs fois : la valeur vaut pour tout le test
    const previous = api.getChoreographyVocabulary.getMockImplementation()!;
    api.getChoreographyVocabulary.mockResolvedValue({
      clubId: 'c1',
      revision: 1,
      terms: [
        {
          kind: 'technique',
          label: 'Botte maison',
          gesture: { base: 'Estoc', height: 0, side: 1, sense: 1, amplitude: 1 },
        },
      ],
    } as never);
    api.updateChoreography.mockClear();
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('actions.edit'));
    fireEvent.click(await screen.findByText('choreo.add_fighter'));
    fireEvent.click(screen.getByText('choreo.type_phrase'));
    fireEvent.click(screen.getByText('choreo.add_action'));
    fireEvent.change(screen.getByLabelText('1 · choreo.fighter 1 · choreo.rightHand'), {
      target: { value: 'Botte maison' },
    });
    fireEvent.click(screen.getByText('actions.save'));
    await waitFor(() => expect(api.updateChoreography).toHaveBeenCalled());
    const doc = (api.updateChoreography.mock.calls[0] as unknown[])[1] as {
      gestures?: { label: string }[];
    };
    expect(doc.gestures!.map(g => g.label)).toEqual(['Botte maison']);
    api.getChoreographyVocabulary.mockImplementation(previous);
  });
});
