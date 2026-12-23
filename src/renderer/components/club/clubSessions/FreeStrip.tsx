/**
 * BPM - Escrime - Mode Club (#1872) : piste libre, appariement manuel.
 * Licensed under GPL-3.0
 */

import React, { useState } from 'react';
import { Play, Shuffle } from 'lucide-react';
import type { ClubMember } from '../../../../shared/types/club';
import { useTranslation } from '../../../hooks/useTranslation';
import { Button } from '../../common/Button';

/** Piste libre : appariement manuel parmi les présents */
export const FreeStrip: React.FC<{
  candidates: ClubMember[];
  strip: number;
  onLaunch: (a: string, b: string) => void;
}> = ({ candidates, strip, onLaunch }) => {
  const { t } = useTranslation();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const options = (exclude: string) =>
    candidates
      .filter(m => m.id !== exclude)
      .map(m => (
        <option key={m.id} value={m.id}>
          {m.lastName} {m.firstName}
        </option>
      ));
  // Aucun présent pointé : le menu le dit au lieu de rester vide
  const none = candidates.length === 0;
  const placeholder = t(none ? 'clubSession.no_attendee' : 'clubSession.choose_fencer');
  // Tirage au sort : deux pointés distincts remplissent les menus (lancement manuel ensuite)
  const draw = () => {
    if (candidates.length < 2) return;
    const i = Math.floor(Math.random() * candidates.length);
    let j = Math.floor(Math.random() * (candidates.length - 1));
    if (j >= i) j += 1;
    setA(candidates[i].id);
    setB(candidates[j].id);
  };
  return (
    <div className="club-bout-free">
      <select
        className="form-input"
        value={a}
        disabled={none}
        aria-label={t('clubSession.fencer_n', { n: 1, strip })}
        onChange={e => setA(e.target.value)}
      >
        <option value="">{placeholder}</option>
        {options(b)}
      </select>
      <span className="club-vs">VS</span>
      <select
        className="form-input"
        value={b}
        disabled={none}
        aria-label={t('clubSession.fencer_n', { n: 2, strip })}
        onChange={e => setB(e.target.value)}
      >
        <option value="">{placeholder}</option>
        {options(a)}
      </select>
      <Button
        variant="ghost"
        size="sm"
        icon={<Shuffle size={14} aria-hidden="true" />}
        disabled={candidates.length < 2}
        onClick={draw}
      >
        {t('clubSession.random_draw')}
      </Button>
      <Button
        variant="primary"
        size="sm"
        icon={<Play size={14} aria-hidden="true" />}
        disabled={!a || !b}
        onClick={() => onLaunch(a, b)}
      >
        {t('clubSession.launch')}
      </Button>
    </div>
  );
};
