/**
 * BPM - Escrime - Mode Club (#1872) : pistes, poule et combats en cours.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Link2, Trophy } from 'lucide-react';
import type { ClubBout, ClubMember, ClubSession } from '../../../../shared/types/club';
import { Weapon } from '../../../../shared/types';
import type { ClubPoolPair } from '../../../../shared/domain/clubPool/clubPool';
import { isRemoteScorable } from '../../../../shared/utils/clubWeapon';
import { useTranslation } from '../../../hooks/useTranslation';
import { Button } from '../../common/Button';
import { ClubFoldSection } from '../ClubFoldSection';
import { clubWeaponLabel } from '../ClubWeaponSelect';
import { FreeStrip } from './FreeStrip';
import { LiveBout } from './LiveBout';
import type { ClubApi, RemoteState, RunAction } from './sessionUtils';

interface StripsSectionProps {
  api: ClubApi;
  run: RunAction;
  current: ClubSession;
  members: ClubMember[];
  candidates: ClubMember[];
  live: ClubBout[];
  strips: number[];
  remote: RemoteState;
  boutWeaponChoice: Weapon | '';
  setBoutWeaponChoice: (weapon: Weapon | '') => void;
  poolQueue: ClubPoolPair[];
  setPoolQueue: (queue: ClubPoolPair[]) => void;
  setPoolOpen: (open: boolean) => void;
  setLinksStrip: (strip: number) => void;
  name: (id: string | null) => string;
  pushToTablet: (boutId: string) => Promise<void>;
}

export const StripsSection: React.FC<StripsSectionProps> = ({
  api,
  run,
  current,
  members,
  candidates,
  live,
  strips,
  remote,
  boutWeaponChoice,
  setBoutWeaponChoice,
  poolQueue,
  setPoolQueue,
  setPoolOpen,
  setLinksStrip,
  name,
  pushToTablet,
}) => {
  const { t } = useTranslation();
  // Armes de compétition de la séance ; l'arme principale est celle d'un combat par défaut
  const boutWeapons = current.weapons.filter(isRemoteScorable);
  const boutWeapon: Weapon | undefined =
    boutWeapons.length > 1
      ? (boutWeapons.find(w => w === boutWeaponChoice) ?? boutWeapons[0])
      : undefined;

  return (
    <ClubFoldSection id="club-strips" tone="orange" title={t('clubSession.strips')}>
      {boutWeapons.length > 1 && (
        <label className="form-label club-bout-weapon">
          {t('clubSession.bout_weapon')}
          <select
            className="form-input"
            value={boutWeapon ?? ''}
            onChange={e => setBoutWeaponChoice(e.target.value as Weapon | '')}
          >
            {boutWeapons.map(w => (
              <option key={w} value={w}>
                {clubWeaponLabel(w, t)}
              </option>
            ))}
          </select>
        </label>
      )}
      {candidates.length < 2 && live.length === 0 && (
        <p className="club-muted">
          {members.length === 0 ? t('club.no_members_desc') : t('clubSession.need_two')}
        </p>
      )}
      <div className="club-row">
        <Button
          icon={<Trophy size={15} aria-hidden="true" />}
          disabled={candidates.length < 2}
          onClick={() => setPoolOpen(true)}
        >
          {t('clubSession.pool_button')}
        </Button>
        {poolQueue.length > 0 && (
          <>
            <span className="club-muted">
              {t('clubSession.pool_remaining', { count: poolQueue.length })}
            </span>
            <Button size="sm" variant="ghost" onClick={() => setPoolQueue([])}>
              {t('clubSession.pool_stop')}
            </Button>
          </>
        )}
      </div>
      <ul className="club-strips">
        {strips.map(n => {
          const bout = live.find(b => b.strip === n);
          return (
            <li key={n} className="club-strip">
              <span className="club-strip-label">{t('clubSession.strip_n', { n })}</span>
              <Button
                size="sm"
                variant="ghost"
                icon={<Link2 size={14} aria-hidden="true" />}
                disabled={!remote.active || !remote.url}
                aria-label={t('clubStrip.open', { n })}
                title={remote.active ? t('clubStrip.open', { n }) : t('clubStrip.needs_remote')}
                onClick={() => setLinksStrip(n)}
              />
              {bout ? (
                <LiveBout
                  key={bout.id}
                  bout={bout}
                  name={name}
                  onFinish={(a, b) =>
                    void run(() => api.finishBout(bout.id, { scoreA: a, scoreB: b }))
                  }
                  onCancel={() =>
                    void run(async () => {
                      await api.cancelBout(bout.id);
                      await api.releaseBout(bout.id);
                    })
                  }
                />
              ) : (
                <FreeStrip
                  candidates={candidates}
                  strip={n}
                  onLaunch={(a, b) =>
                    void run(async () => {
                      const created = await api.createBout({
                        sessionId: current.id,
                        memberAId: a,
                        memberBId: b,
                        strip: n,
                        ...(boutWeapon ? { weapon: boutWeapon } : {}),
                      });
                      await api.startBout(created.id);
                      await pushToTablet(created.id);
                    })
                  }
                />
              )}
            </li>
          );
        })}
      </ul>
    </ClubFoldSection>
  );
};
