/**
 * BPM - Escrime - Règlements génériques proposés à la création d'une épreuve (docs/adr/0125 § 6,
 * docs/adr/0088) : officiels, puis règlements personnalisés du poste, et seulement ceux que
 * l'application sait noter de bout en bout (`scorable`, dit par le moteur).
 * Licensed under GPL-3.0
 */
import React, { useEffect, useState } from 'react';
import { useBpmClient } from '../../api/BpmClientContext';
import { useStationApi } from '../../api/stationApi';
import { useTranslation } from '../../hooks/useTranslation';

interface CreationRules {
  readonly id: string;
  readonly name: string;
  /** Kata et chorégraphie : épreuve au sabre laser (docs/adr/0088) */
  readonly laser: boolean;
  /** Personnalisé seulement */
  readonly revision?: number;
}

/** Liste lue à l'ouverture ; un poste ou un droit absent ne retire que les entrées concernées. */
export function useCreationRules(): readonly CreationRules[] {
  const client = useBpmClient();
  const station = useStationApi().rules;
  const [rules, setRules] = useState<readonly CreationRules[]>([]);
  useEffect(() => {
    let alive = true;
    const officials = async (): Promise<CreationRules[]> =>
      (await client.query('listArtisticProfiles', {}))
        .filter(p => p.criteria !== undefined)
        .map(p => ({ id: p.id, name: p.label, laser: p.discipline !== 'classical' }));
    const personal = async (): Promise<CreationRules[]> =>
      (await station.list())
        .filter(p => !p.builtin && p.scorable)
        .map(p => ({
          id: p.id,
          name: p.name,
          laser: p.mode !== 'classical',
          revision: p.revision ?? 1,
        }));
    void Promise.allSettled([officials(), personal()]).then(lists => {
      if (alive) setRules(lists.flatMap(l => (l.status === 'fulfilled' ? l.value : [])));
    });
    return () => {
      alive = false;
    };
  }, [client, station]);
  return rules;
}

export const ArtisticRulesOptions: React.FC<{ rules: readonly CreationRules[] }> = ({ rules }) => {
  const { t } = useTranslation();
  if (rules.length === 0) return null;
  return (
    <optgroup label={t('rulesProfiles.title')}>
      {rules.map(r => (
        <option key={r.id} value={r.id}>
          {r.revision === undefined
            ? `${r.name} — ${t('rulesProfiles.official')}`
            : `${r.name} — ${t('rulesProfiles.revision', { n: r.revision })}`}
        </option>
      ))}
    </optgroup>
  );
};
