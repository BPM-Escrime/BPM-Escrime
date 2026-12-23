/**
 * BPM - Escrime - Mode Club (#1872) : combat en cours sur une piste.
 * Licensed under GPL-3.0
 */

import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { ClubBout } from '../../../../shared/types/club';
import { useTranslation } from '../../../hooks/useTranslation';
import { Button } from '../../common/Button';

/** Combat en cours sur une piste : saisie du score par le maître d'armes */
export const LiveBout: React.FC<{
  bout: ClubBout;
  name: (id: string | null) => string;
  onFinish: (scoreA: number, scoreB: number) => void;
  onCancel: () => void;
}> = ({ bout, name, onFinish, onCancel }) => {
  const { t } = useTranslation();
  const [a, setA] = useState(bout.scoreA);
  const [b, setB] = useState(bout.scoreB);
  return (
    <div className="club-bout-live">
      <label className="club-bout-side">
        <span className="font-medium">{name(bout.memberAId)}</span>
        <input
          className="form-input club-score-input"
          type="number"
          min={0}
          max={99}
          value={a}
          onChange={e => setA(Number(e.target.value))}
        />
      </label>
      <span className="club-vs">VS</span>
      <label className="club-bout-side">
        <span className="font-medium">{name(bout.memberBId)}</span>
        <input
          className="form-input club-score-input"
          type="number"
          min={0}
          max={99}
          value={b}
          onChange={e => setB(Number(e.target.value))}
        />
      </label>
      <Button variant="success" size="sm" onClick={() => onFinish(a, b)}>
        {t('clubSession.finish')}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        icon={<X size={14} aria-hidden="true" />}
        aria-label={t('clubSession.cancel_bout')}
        title={t('clubSession.cancel_bout')}
        onClick={onCancel}
      />
    </div>
  );
};
