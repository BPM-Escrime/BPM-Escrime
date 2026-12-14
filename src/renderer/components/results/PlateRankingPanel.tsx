/**
 * BPM - Escrime - Classement de la consolante sous le classement officiel (docs/adr/0078)
 * Classement à part, servi par le moteur (getCompetitionState, `plateRanking`) : il ne change
 * ni le classement officiel ni les exports fédéraux. PDF « Consolante » par le gabarit des
 * résultats.
 * Licensed under GPL-3.0
 */
import React from 'react';
import { FileDown } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import type { Fencer } from '../../../shared/types';
import { Icon } from '../common/Icon';

type PlateRankRow = { rank: number; fencer: Fencer };

const STYLES = {
  box: {
    marginTop: '1.5rem',
    padding: '0.75rem 1rem',
    border: '1px solid var(--color-border)',
    borderRadius: '8px',
    background: 'var(--color-raised)',
  },
  head: { display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' },
  title: { margin: 0, fontSize: '1rem', fontWeight: 600 },
  note: { margin: '0 0 0.5rem', fontSize: '0.8125rem', color: 'var(--color-text-muted)' },
  table: { width: '100%', borderCollapse: 'collapse' as const, fontSize: '0.875rem' },
  cell: { padding: '0.25rem 0.5rem', borderBottom: '1px solid var(--color-border)' },
  rank: { padding: '0.25rem 0.5rem', width: '3rem', fontWeight: 600 },
} satisfies Record<string, React.CSSProperties>;

interface PlateRankingPanelProps {
  ranking: PlateRankRow[];
  /** Export PDF du classement de la consolante */
  onExportPdf?: () => void;
}

const PlateRankingPanel: React.FC<PlateRankingPanelProps> = ({ ranking, onExportPdf }) => {
  const { t } = useTranslation();
  if (ranking.length === 0) return null;
  const title = t('plate.ranking_title');
  return (
    <section style={STYLES.box} aria-label={title} data-testid="plate-ranking">
      <div style={STYLES.head}>
        <h3 style={STYLES.title}>{title}</h3>
        {onExportPdf && (
          <button type="button" onClick={onExportPdf} data-testid="plate-ranking-pdf">
            <Icon icon={FileDown} /> {t('plate.export_pdf')}
          </button>
        )}
      </div>
      <p style={STYLES.note}>{t('plate.ranking_note')}</p>
      <table style={STYLES.table}>
        <thead>
          <tr>
            <th scope="col" style={STYLES.rank}>
              {t('resultsView.rank')}
            </th>
            <th scope="col" style={STYLES.cell}>
              {t('resultsView.fencer')}
            </th>
            <th scope="col" style={STYLES.cell}>
              {t('resultsView.club')}
            </th>
          </tr>
        </thead>
        <tbody>
          {ranking.map(r => (
            <tr key={r.fencer.id}>
              <td style={STYLES.rank}>{r.rank}</td>
              <td style={STYLES.cell}>
                {r.fencer.firstName} {r.fencer.lastName}
              </td>
              <td style={STYLES.cell}>{r.fencer.club || '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
};

export default PlateRankingPanel;
