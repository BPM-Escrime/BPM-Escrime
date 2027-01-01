/**
 * BPM - Escrime - Jury de l'onglet Appairage (docs/adr/0127 § 8) : juges en place, nommés et présents,
 * et liens d'un juge à un compte (docs/adr/0097 § 5) ou à un arbitre. Écran du poste seulement.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useState } from 'react';
import { useBpmClient } from '../../api/BpmClientContext';
import { useTranslation } from '../../hooks/useTranslation';
import type { ArtisticStateDTO } from '../../hooks/useArtisticState';
import { silentPresidentOf } from '../../../shared/domain/artistic/participants';

const PRESENCE_MS = 5000;

/** Jurés dont la tablette est connectée : relu tant que l'onglet est ouvert, aucun avis au journal */
function useConnectedJudges(competitionId: string): readonly string[] {
  const client = useBpmClient();
  const [ids, setIds] = useState<readonly string[]>([]);
  useEffect(() => {
    let alive = true;
    const read = () =>
      client
        .query('getArtisticJuryAccessStatus', { competitionId })
        .then(s => alive && setIds(s?.connectedJudgeIds ?? []))
        // Lecture refusée : présence inconnue, aucun juré dit connecté
        .catch(() => alive && setIds([]));
    void read();
    const timer = setInterval(() => void read(), PRESENCE_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [client, competitionId]);
  return ids;
}

export const ArtisticJuryMembers: React.FC<{
  competitionId: string;
  jury: NonNullable<ArtisticStateDTO['jury']>;
  /** Arbitre et compte liés au juge, à afficher à côté de lui */
  detailsOf: (judgeId: string) => string[];
}> = ({ competitionId, jury, detailsOf }) => {
  const { t } = useTranslation();
  const connected = useConnectedJudges(competitionId);
  const silent = silentPresidentOf(jury);
  const presence = (judgeId: string) =>
    connected.includes(judgeId) && (
      <>
        {' '}
        <span className="badge badge-success">{t('remote.connected')}</span>
      </>
    );
  return (
    <ul className="artistic-chips">
      {silent && (
        <li className="is-president">
          {t('artistic.president_silent')}
          {presence(silent)}
        </li>
      )}
      {jury.judgeIds.map(j => (
        <li key={j} className={j === jury.presidentId ? 'is-president' : undefined}>
          {j}
          {j === jury.presidentId && <small> ({t('artistic.president')})</small>}
          {detailsOf(j).map(text => (
            <small key={text}> — {text}</small>
          ))}
          {presence(j)}
        </li>
      ))}
    </ul>
  );
};

/** Un choix par juge, chacun pris par un seul juge */
export const JudgeLinkFields: React.FC<{
  legend: string;
  hint: string;
  label: string;
  noneLabel: string;
  judgeIds: readonly string[];
  options: readonly { id: string; text: string }[];
  links: Readonly<Record<string, string>>;
  onChange: (links: Record<string, string>) => void;
}> = ({ legend, hint, label, noneLabel, judgeIds, options, links, onChange }) => {
  if (options.length === 0) return null;
  const setLink = (judgeId: string, id: string) => {
    const next = { ...links };
    if (id) next[judgeId] = id;
    else delete next[judgeId];
    onChange(next);
  };
  return (
    <fieldset className="artistic-links">
      <legend>{legend}</legend>
      <p className="artistic-hint">{hint}</p>
      {judgeIds.map(j => (
        <label key={j} className="artistic-field artistic-field--inline">
          <span className="artistic-field-label">{j}</span>
          <select
            value={links[j] ?? ''}
            onChange={e => setLink(j, e.target.value)}
            aria-label={`${label} ${j}`}
          >
            <option value="">{noneLabel}</option>
            {options.map(o => (
              <option
                key={o.id}
                value={o.id}
                disabled={judgeIds.some(other => other !== j && links[other] === o.id)}
              >
                {o.text}
              </option>
            ))}
          </select>
        </label>
      ))}
    </fieldset>
  );
};
