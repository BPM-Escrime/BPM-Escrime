// @vitest-environment jsdom
/**
 * Organisation ▸ Formule d'une épreuve issue d'un modèle fédéral (docs/adr/0047, « Écran ») :
 * badge « À valider » sur la formule de l'épreuve, raison lue dans son en-tête fédéral, badge
 * Standard / Adaptée / Libre inchangé.
 */
import '@testing-library/jest-dom';
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, string>) => (p?.value ? `${k}(${p.value})` : k),
  }),
}));
vi.mock('../../api/BpmClientContext', () => ({
  useBpmClient: () => ({ call: vi.fn(), query: vi.fn() }),
}));
vi.mock('../Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import { CompetitionFormulaModal } from './CompetitionFormulaModal';
import { Category, Competition, CompetitionSettings, Gender, Weapon } from '../../../shared/types';
import { providedTemplates } from '../../../shared/domain/formula/presets/bpmTemplates';
import { templateToSettings } from '../../../shared/domain/formula/formulaTemplate';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';

const ZONE = 'fie-2026-2027/ind-mixte-b-zone';

const competition = (federal?: CompetitionSettings['federal']): Competition => {
  const base = buildDefaultCompetitionSettings({
    weapon: Weapon.EPEE,
    category: Category.SENIOR,
  }) as CompetitionSettings;
  const tpl = providedTemplates().find(t => t.id === ZONE)!;
  return {
    id: 'c1',
    title: 'Championnats de zone',
    weapon: Weapon.EPEE,
    category: Category.SENIOR,
    gender: Gender.FEMALE,
    fencerCount: 0,
    settings: {
      ...base,
      ...templateToSettings(tpl, Weapon.EPEE, base),
      ...(federal ? { federal } : {}),
    },
  } as unknown as Competition;
};

describe('Organisation ▸ Formule : modèle fédéral (docs/adr/0047)', () => {
  it('badge « À valider » et raison de l’en-tête fédéral ; état Standard', () => {
    render(
      <CompetitionFormulaModal
        competition={competition({ domain: 'I', championship: 'Championnats de zone' })}
        onApplied={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId('formula-template-select')).toHaveAttribute('data-value', ZONE);
    expect(screen.getByTestId('formula-to-validate')).toBeInTheDocument();
    expect(screen.getByTestId('formula-state')).toHaveTextContent('formulaEditor.state_standard');
    expect(screen.getByTestId('formula-reason')).toHaveTextContent(
      'formulaTemplates.reason_championship(Championnats de zone) · formulaTemplates.reason_domain_I'
    );
  });

  it('sans en-tête fédéral : badge « À valider », référence sans raison', () => {
    render(
      <CompetitionFormulaModal competition={competition()} onApplied={vi.fn()} onClose={vi.fn()} />
    );
    expect(screen.getByTestId('formula-to-validate')).toBeInTheDocument();
    const reason = screen.getByTestId('formula-reason');
    expect(reason).not.toHaveTextContent('formulaTemplates.reason_label');
    expect(reason).toHaveTextContent('o.89-o.94');
  });
});
