/**
 * BPM - Escrime - Battre la mesure (docs/adr/0123) : à la répétition, une frappe du clavier à chaque
 * action écrit les durées.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { beatDurations, type Choreography } from '../../../shared/domain/choreography';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';

export const ChoreographyBeat: React.FC<{
  doc: Choreography;
  onBeaten: (doc: Choreography) => void;
  now?: () => number;
}> = ({ doc, onBeaten, now = () => performance.now() }) => {
  const { t } = useTranslation();
  const [marks, setMarks] = useState<number[]>();
  const total = doc.sequences.reduce((n, s) => n + s.actions.length, 0);
  if (!total) return null;
  if (!marks)
    return (
      <Button variant="secondary" onClick={() => setMarks([])}>
        {t('choreo.beat')}
      </Button>
    );

  const finish = (beaten: number[]) => {
    if (beaten.length > 1) onBeaten(beatDurations(doc, beaten));
    setMarks(undefined);
  };
  const tap = () => {
    const beaten = [...marks, now()];
    if (beaten.length > total) finish(beaten);
    else setMarks(beaten);
  };

  return (
    <div className="club-row">
      <span>{t('choreo.beat_hint')}</span>
      <Button
        variant="primary"
        autoFocus
        // Touche tenue : une seule frappe
        onKeyDown={e => e.repeat && e.preventDefault()}
        onClick={tap}
      >
        {t('choreo.beat_tap', { n: Math.max(1, marks.length), total })}
      </Button>
      <Button variant="secondary" disabled={marks.length < 2} onClick={() => finish(marks)}>
        {t('choreo.beat_keep')}
      </Button>
      <Button variant="secondary" onClick={() => setMarks(undefined)}>
        {t('actions.cancel')}
      </Button>
    </div>
  );
};
