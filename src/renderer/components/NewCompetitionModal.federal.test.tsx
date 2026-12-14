// @vitest-environment jsdom
/**
 * Nouvelle compétition, import d'un XML fédéral (docs/adr/0047, « Écran ») : le modèle le mieux
 * classé est choisi par défaut, avec sa raison et le badge « À valider » ; le DT peut en
 * choisir un autre, ou une formule libre ; le retour au standard quand le contexte change (Q21) vaut aussi pour la
 * proposition fédérale.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, string>) => (p?.value ? `${k}(${p.value})` : k),
  }),
}));
// Nouvelle interface de formule (sélecteur de modèle, ADR-0032) activée
vi.mock('../hooks/useFormulaPreview', () => ({ useFormulaPreview: () => true }));

import NewCompetitionModal from './NewCompetitionModal';
import { Gender } from '../../shared/types';

function mockFederalFiles(fileName: string, files: Array<{ name: string; content: string }>) {
  (window as unknown as { electronAPI: unknown }).electronAPI = {
    dialog: {
      openFile: vi.fn().mockResolvedValue({ filePath: fileName, bytes: new Uint8Array([1]) }),
    },
    api: {
      invoke: vi.fn(async (name: string) =>
        name === 'listFederalFiles' ? { ok: true, data: files } : { ok: true, data: null }
      ),
    },
  };
}

const xml = (attrs: string) =>
  `<BaseCompetitionIndividuelle Date="20.06.2027" Annee="2025 - 2026" TitreLong="CdF N2" ${attrs} ID="123456"><Tireurs>` +
  [1, 2, 3, 4, 5, 6, 7, 8]
    .map(i => `<Tireur Nom="NOM${i}" Prenom="P${i}" Licence="90000${i}" Sexe="F" Club="C${i}"/>`)
    .join('') +
  '</Tireurs><Arbitres/></BaseCompetitionIndividuelle>';

async function importXml(attrs: string) {
  mockFederalFiles('CDF.xml', [{ name: 'CDF.xml', content: xml(attrs) }]);
  const onCreate = vi.fn();
  const { container } = render(<NewCompetitionModal onCreate={onCreate} onClose={vi.fn()} />);
  fireEvent.click(screen.getByText('federalImport.choose'));
  await waitFor(() =>
    expect(screen.getByPlaceholderText('newCompetition.title_ph')).toHaveValue('CdF N2')
  );
  return { onCreate, container };
}

const N2_DAMES = 'ffe-2025-2026/fleuret-ind-m17-m20-n2-dames';

/** Ouvre la liste du sélecteur de modèle et choisit l'entrée d'identifiant `id` ('' : « Libre ») */
const pickTemplate = (id: string) => {
  fireEvent.click(screen.getByTestId('formula-template-toggle'));
  fireEvent.click(document.querySelector(`[role="option"][data-value="${id}"]`)!);
};

describe('NewCompetitionModal : modèle proposé à l’import fédéral (docs/adr/0047)', () => {
  it('le mieux classé est choisi par défaut, avec sa raison et le badge « À valider »', async () => {
    const { onCreate, container } = await importXml(
      'Categorie="M17" Domaine="N" Sexe="F" Arme="F" Championnat="N2"'
    );
    await waitFor(() =>
      expect(screen.getByTestId('formula-template-select')).toHaveAttribute('data-value', N2_DAMES)
    );
    expect(screen.getByTestId('formula-to-validate')).toBeInTheDocument();
    expect(screen.getByTestId('formula-reason')).toHaveTextContent(
      'formulaTemplates.reason_championship(N2) · formulaTemplates.reason_domain_N · formulaTemplates.reason_gender_F'
    );

    fireEvent.submit(container.querySelector('form')!);
    const data = onCreate.mock.calls[0][0];
    expect(data.gender).toBe(Gender.FEMALE);
    expect(data.settings.formulaOrigin).toEqual({ templateId: N2_DAMES, season: '2025-2026' });
    // Formule du modèle : poules de 7 ou 6, 80 % qualifiés (21.3)
    expect(data.settings.formula.phases[0]).toMatchObject({
      kind: 'pool',
      sizeMin: 6,
      sizeMax: 7,
      qualification: { mode: 'percentage', percentage: 80 },
    });
  });

  it('simulation : effectif du fichier importé (8 tireurs), pas 32 (#2677)', async () => {
    await importXml('Categorie="M17" Domaine="N" Sexe="F" Arme="F" Championnat="N2"');
    await waitFor(() => expect(screen.getByLabelText('formulaEditor.sim_fencers')).toHaveValue(8));
  });

  it('simulation : effectif de l’XML d’un zip (#2677)', async () => {
    mockFederalFiles('CDF.zip', [
      { name: 'CDF.xml', content: xml('Categorie="M17" Domaine="N" Sexe="F" Arme="F"') },
    ]);
    render(<NewCompetitionModal onCreate={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText('formulaEditor.sim_fencers')).toHaveValue(32);
    fireEvent.click(screen.getByText('federalImport.choose'));
    await waitFor(() => expect(screen.getByLabelText('formulaEditor.sim_fencers')).toHaveValue(8));
  });

  it('le DT peut en choisir un autre', async () => {
    const { onCreate, container } = await importXml(
      'Categorie="M17" Domaine="N" Sexe="F" Arme="F" Championnat="N2"'
    );
    await waitFor(() =>
      expect(screen.getByTestId('formula-template-select')).toHaveAttribute('data-value', N2_DAMES)
    );
    pickTemplate('bpm/F/U17/ind/standard');
    expect(screen.queryByTestId('formula-to-validate')).toBeNull();
    fireEvent.submit(container.querySelector('form')!);
    expect(onCreate.mock.calls[0][0].settings.formulaOrigin.templateId).toBe(
      'bpm/F/U17/ind/standard'
    );
  });

  it('le DT peut choisir une formule libre : épreuve créée sans formulaOrigin', async () => {
    const { onCreate, container } = await importXml(
      'Categorie="M17" Domaine="N" Sexe="F" Arme="F" Championnat="N2"'
    );
    await waitFor(() =>
      expect(screen.getByTestId('formula-template-select')).toHaveAttribute('data-value', N2_DAMES)
    );
    pickTemplate('');
    expect(screen.getByTestId('formula-template-select')).toHaveAttribute('data-value', '');
    expect(screen.getByTestId('formula-state')).toHaveTextContent('formulaTemplates.state_free');
    expect(screen.queryByTestId('formula-to-validate')).toBeNull();
    fireEvent.submit(container.querySelector('form')!);
    const data = onCreate.mock.calls[0][0];
    expect(data.settings.formulaOrigin).toBeUndefined();
    expect(data.gender).toBe(Gender.FEMALE);
  });

  it('contexte changé (sexe) : retour au standard (Q21)', async () => {
    await importXml('Categorie="M17" Domaine="N" Sexe="F" Arme="F" Championnat="N2"');
    await waitFor(() =>
      expect(screen.getByTestId('formula-template-select')).toHaveAttribute('data-value', N2_DAMES)
    );
    fireEvent.click(screen.getByText('federalImport.unlock'));
    fireEvent.change(document.getElementById('new-competition-gender')!, {
      target: { value: Gender.MALE },
    });
    await waitFor(() =>
      expect(screen.getByTestId('formula-template-select')).toHaveAttribute(
        'data-value',
        'bpm/F/U17/ind/standard'
      )
    );
  });
});
