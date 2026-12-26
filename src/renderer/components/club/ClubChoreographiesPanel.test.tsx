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
  openFile: vi.fn(async () => ({ name: 'Été.BPCHOREO', content: 'été' })),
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
vi.mock('../ConfirmDialog', () => ({ useConfirm: () => ({ confirm: vi.fn() }) }));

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
      expect(api.importChoreography).toHaveBeenCalledWith('c1', 'bpchoreo', 'w6l0w6k=')
    );
  });

  it('exporte le contenu rendu par le moteur', async () => {
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('.chore'));
    await waitFor(() =>
      expect(platform.saveFile).toHaveBeenCalledWith(
        expect.objectContaining({ suggestedName: 'Duel.chore', content: 'été' })
      )
    );
    expect(api.exportChoreography).toHaveBeenCalledWith('h1', 'chore');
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
});
