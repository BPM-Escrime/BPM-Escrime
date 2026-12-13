/**
 * BPM - Escrime - Encadré « Origine du classement » sous le classement final (#2740)
 * Lignes du domaine (`rankingOrigin`, tirées de la formule) mises en phrases par les mêmes clés
 * `pdf.ranking_origin_*` que l'élément du modèle PDF « Classement ».
 * Licensed under GPL-3.0
 */
import React from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import type { RankingOriginLine } from '../../../shared/domain/ranking/rankingOrigin';
import {
  rankingOriginTexts,
  rankingOriginTitle,
  type OriginTranslator,
} from '../../../shared/utils/rankingOriginText';

const STYLES = {
  box: {
    marginTop: '1rem',
    padding: '0.75rem 1rem',
    border: '1px solid var(--color-border)',
    borderRadius: '8px',
    background: 'var(--color-raised)',
    fontSize: '0.875rem',
    color: 'var(--color-text-muted)',
  },
  title: { fontWeight: 600, marginBottom: '0.25rem', color: 'var(--color-text)' },
  list: { margin: 0, paddingLeft: '1.25rem' },
} satisfies Record<string, React.CSSProperties>;

interface RankingOriginNoteProps {
  lines: readonly RankingOriginLine[];
}

const RankingOriginNote: React.FC<RankingOriginNoteProps> = ({ lines }) => {
  const { t } = useTranslation();
  if (lines.length === 0) return null;
  const tr: OriginTranslator = (key, _fr, params) => t(`pdf.${key}`, params);
  const title = rankingOriginTitle(tr);
  return (
    <section style={STYLES.box} aria-label={title} data-testid="ranking-origin">
      <div style={STYLES.title}>{title}</div>
      <ul style={STYLES.list}>
        {rankingOriginTexts(lines, tr).map((text, i) => (
          <li key={i}>{text}</li>
        ))}
      </ul>
    </section>
  );
};

export default RankingOriginNote;
